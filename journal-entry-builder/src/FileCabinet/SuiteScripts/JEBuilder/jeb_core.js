/**
 * JE Builder core: column mapping, amounts, lookups by stable key, every pre-posting check, and the record plan.
 * Pure JavaScript with no N/ modules, so the same code runs in NetSuite and in the Node tests / preview.
 * NetSuite access goes through a `resolver` (jeb_lookup.js in NetSuite, fixtures in tests).
 *
 * Money is integer cents held in Number (exact up to $90 trillion); amounts are parsed from text, never via floats.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], function () {
  'use strict';

  const MAX_AMOUNT_CENTS = 1e13; // $100 billion: anything bigger is a paste mistake
  const MAX_COLUMNS = 40;
  const MAX_CELL = 1000;
  const MAX_MEMO = 999; // NetSuite memo length (header and line)
  const STAMP_RESERVE = 160; // room kept in the header memo for the "uploaded by" stamp
  const REFERENCE_RE = /^[A-Za-z0-9._\-\/ ]{1,40}$/;

  class BadInput extends Error {}

  // ---------------------------------------------------------------- money

  /** Text from Excel/CSV to integer cents. Accepts 1,234.56  $1,234.56  (1,234.56)  -1234.5  1234.56-  and blank / "-". */
  function parseAmount(raw) {
    let s = String(raw == null ? '' : raw).replace(/[\s\u00a0]/g, '');
    if (s === '' || s === '-' || s === '\u2013' || s === '\u2014') return { cents: 0, blank: true };
    let neg = false;
    // Peel signs and wrappers in any order Excel produces: -$5  $-5  ($5)  $(5)  5-
    for (let guard = 0; guard < 4; guard++) {
      const before = s;
      s = s.replace(/^\$/, '');
      if (/^\(.*\)$/.test(s)) { neg = !neg; s = s.slice(1, -1); }
      if (/^-/.test(s)) { neg = !neg; s = s.slice(1); } else if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }
      if (s === before) break;
    }
    if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(s) || s === '' || s === '.') return { error: `"${String(raw).trim().slice(0, 30)}" is not an amount.` };
    s = s.replace(/,/g, '');
    const [whole, frac = ''] = s.split('.');
    if (frac.length > 2 && /[^0]/.test(frac.slice(2))) return { error: `${String(raw).trim()} has more than 2 decimal places.` };
    const cents = Number((whole || '0') + frac.slice(0, 2).padEnd(2, '0'));
    if (!Number.isSafeInteger(cents) || cents >= MAX_AMOUNT_CENTS) return { error: `${String(raw).trim().slice(0, 30)} is too large.` };
    return { cents: neg && cents !== 0 ? -cents : cents };
  }

  /** Cents to "1,234.56" / "-1,234.56". */
  function formatCents(c) {
    const neg = c < 0;
    const abs = Math.abs(c);
    const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${neg ? '-' : ''}${whole}.${String(abs % 100).padStart(2, '0')}`;
  }

  // ---------------------------------------------------------------- columns

  const BASE_ALIASES = {
    account: ['account', 'acct', 'account #', 'account number', 'account no', 'acct #', 'acct no', 'gl account', 'gl', 'gl #'],
    debit: ['debit', 'debits', 'dr', 'debit amount'],
    credit: ['credit', 'credits', 'cr', 'credit amount'],
    amount: ['amount', 'net amount', 'net'],
    memo: ['memo', 'line memo', 'description', 'desc'],
    name: ['name', 'entity', 'customer', 'vendor', 'customer/vendor', 'counterparty'],
  };
  const DIM_ALIASES = {
    department: ['dept', 'department'],
    class: ['class', 'profit center', 'profitcenter', 'profit ctr'],
    location: ['loc', 'location'],
    mode: ['mode'],
    serviceType: ['service type', 'servicetype', 'service'],
  };

  const normHeader = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9#/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

  function aliasMap(config) {
    const map = new Map();
    for (const [key, list] of Object.entries(BASE_ALIASES)) for (const a of list) map.set(a, key);
    for (const d of config.DIMENSIONS) {
      for (const a of (DIM_ALIASES[d.key] || []).concat([normHeader(d.label), normHeader(d.key)])) map.set(a, d.key);
    }
    return map;
  }

  /** Column keys in the order a header-less paste is read. */
  function defaultColumns(config) {
    return ['account', 'debit', 'credit', 'memo'].concat(config.DIMENSIONS.map((d) => d.key), ['name']);
  }

  /** Decides whether row 1 is a header and which column holds what. */
  function mapColumns(table, config) {
    const issues = [];
    const first = table[0] || [];
    const aliases = aliasMap(config);
    const keys = first.map((c) => aliases.get(normHeader(c)) || null);
    const hasHeader = keys.some((k) => k === 'account' || k === 'debit' || k === 'credit' || k === 'amount');
    let columns;
    if (hasHeader) {
      columns = keys;
      const seen = {};
      keys.forEach((k, i) => {
        if (!k) {
          if (String(first[i] || '').trim()) issues.push(warn(null, null, `Column "${String(first[i]).trim().slice(0, 40)}" is not used.`));
          return;
        }
        if (seen[k] !== undefined) issues.push(err(null, k, `Two columns are both read as ${labelOf(k, config)} ("${first[seen[k]]}" and "${first[i]}").`));
        seen[k] = i;
      });
    } else {
      const width = table.reduce((m, r) => Math.max(m, r.length), 0);
      columns = defaultColumns(config).slice(0, width);
      if (width > columns.length) issues.push(warn(null, null, `No header row: columns after ${labelOf('name', config)} are not used.`));
    }
    const has = (k) => columns.includes(k);
    if (!has('account')) issues.push(err(null, 'account', 'No Account column. Add a header row with Account, Debit, Credit (see the template).'));
    if (has('amount') && (has('debit') || has('credit'))) issues.push(err(null, 'amount', 'Use either an Amount column or Debit/Credit columns, not both.'));
    if (!has('amount') && !(has('debit') || has('credit'))) issues.push(err(null, 'debit', 'No Debit/Credit (or Amount) column.'));
    return { hasHeader, columns, issues };
  }

  function labelOf(key, config) {
    const d = config.DIMENSIONS.find((x) => x.key === key);
    if (d) return d.label;
    return { account: 'Account', debit: 'Debit', credit: 'Credit', amount: 'Amount', memo: 'Memo', name: 'Name' }[key] || key;
  }

  // ---------------------------------------------------------------- matching by stable key

  const fold = (s) => String(s == null ? '' : s).trim().replace(/\s*:\s*/g, ' : ').replace(/\s+/g, ' ').toLowerCase();

  /**
   * Finds one record for what the user typed. Tries external ID, then full name ("Parent : Child"), then name.
   * The first tier with any match decides; two matches in that tier is ambiguous (never a guess).
   */
  function matchRecord(records, typed, fields) {
    const k = fold(typed);
    for (const f of fields) {
      const hits = records.filter((r) => r[f] != null && r[f] !== '' && fold(r[f]) === k);
      if (hits.length === 1) return { record: hits[0] };
      if (hits.length > 1) return { many: hits };
    }
    return { none: true };
  }

  /** "6100", "6100 Fuel Expense", "6100 - Fuel", "6000 Parent : 6100 Child" -> "6100". */
  function accountKey(typed) {
    let s = String(typed == null ? '' : typed).trim();
    if (s.includes(':')) s = s.slice(s.lastIndexOf(':') + 1).trim();
    const m = /^([A-Za-z0-9._-]+?)(?:\s*-\s+|\s+|$)/.exec(s);
    return m ? m[1] : s;
  }

  const describe = (r) => r.fullname || r.name || r.entityid || r.id;
  const listSome = (hits) => hits.slice(0, 3).map(describe).join('; ') + (hits.length > 3 ? ` and ${hits.length - 3} more` : '');

  // ---------------------------------------------------------------- issues

  function err(row, field, message) { return { level: 'error', row, field, message }; }
  function warn(row, field, message) { return { level: 'warning', row, field, message }; }

  // ---------------------------------------------------------------- input shape

  function cleanText(v, max, what) {
    if (v == null) return '';
    if (typeof v !== 'string' && typeof v !== 'number') throw new BadInput(`${what} must be text.`);
    const s = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
    if (s.length > max) throw new BadInput(`${what} is longer than ${max} characters.`);
    return s;
  }

  /** Validates the request body shape. Throws BadInput (HTTP 400) on anything unexpected. */
  function normalizeInput(body, config) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadInput('Bad request.');
    const h = body.header;
    if (!h || typeof h !== 'object' || Array.isArray(h)) throw new BadInput('Missing header.');
    const table = body.table;
    if (!Array.isArray(table)) throw new BadInput('Missing lines.');
    if (table.length > config.MAX_LINES + 1) throw new BadInput(`Too many rows: the limit is ${config.MAX_LINES} lines per JE.`);
    const rows = table.map((r, i) => {
      if (!Array.isArray(r)) throw new BadInput(`Row ${i + 1} is not a row.`);
      if (r.length > MAX_COLUMNS) throw new BadInput(`Row ${i + 1} has more than ${MAX_COLUMNS} columns.`);
      return r.map((c, j) => cleanText(c, MAX_CELL, `Row ${i + 1} column ${j + 1}`));
    });
    const src = body.source && typeof body.source === 'object' ? body.source : {};
    return {
      header: {
        subsidiary: cleanText(h.subsidiary, 20, 'Subsidiary'),
        trandate: cleanText(h.trandate, 10, 'Date'),
        postingPeriod: cleanText(h.postingPeriod, 20, 'Posting period'),
        memo: cleanText(h.memo, MAX_MEMO - STAMP_RESERVE, 'Memo'),
        reference: cleanText(h.reference, 40, 'JE #'),
      },
      table: rows,
      source: { kind: ['paste', 'file'].includes(src.kind) ? src.kind : 'paste', name: cleanText(src.name, 120, 'File name') },
    };
  }

  const isIsoDate = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  };

  // ---------------------------------------------------------------- the checks

  /**
   * Runs every check. Nothing here writes to NetSuite.
   * @param input   normalizeInput() output
   * @param resolver { subsidiaries(), periods(), accounts(numbers), dimension(dim), entities(keys), findByExternalId(id) }
   * @param ctx     { config, hash(text) -> hex string }
   * @returns { ok, header, lines, issues, totals, counts, columns }
   */
  function checkEntry(input, resolver, ctx) {
    const config = ctx.config;
    const issues = [];
    const out = { header: {}, lines: [], issues, columns: [] };

    // ---- header
    const subs = resolver.subsidiaries();
    const sub = subs.find((s) => String(s.id) === input.header.subsidiary);
    if (!input.header.subsidiary) issues.push(err(null, 'subsidiary', 'Pick a subsidiary.'));
    else if (!sub) issues.push(err(null, 'subsidiary', 'That subsidiary was not found.'));
    else if (sub.isinactive) issues.push(err(null, 'subsidiary', `${sub.name} is inactive.`));
    else if (sub.iselimination) issues.push(err(null, 'subsidiary', `${sub.name} is an elimination subsidiary; post to an operating subsidiary.`));
    if (sub) out.header.subsidiary = { id: String(sub.id), name: sub.fullname || sub.name };

    const trandate = input.header.trandate;
    if (!trandate) issues.push(err(null, 'trandate', 'Enter the JE date.'));
    else if (!isIsoDate(trandate)) issues.push(err(null, 'trandate', `"${trandate}" is not a date.`));
    out.header.trandate = trandate;

    const periods = resolver.periods();
    let period = null;
    if (input.header.postingPeriod) {
      period = periods.find((p) => String(p.id) === input.header.postingPeriod) || null;
      if (!period) issues.push(err(null, 'postingPeriod', 'That posting period was not found.'));
    } else if (isIsoDate(trandate)) {
      period = periods.find((p) => !p.isadjust && p.startdate <= trandate && trandate <= p.enddate) || null;
      if (!period) issues.push(err(null, 'postingPeriod', `No accounting period covers ${trandate}.`));
    }
    if (period) {
      out.header.period = { id: String(period.id), name: period.periodname };
      if (period.closed) issues.push(err(null, 'postingPeriod', `${period.periodname} is closed.`));
      else if (period.alllocked) issues.push(err(null, 'postingPeriod', `${period.periodname} is locked for all transactions.`));
      if (period.isinactive) issues.push(err(null, 'postingPeriod', `${period.periodname} is inactive.`));
      if (isIsoDate(trandate) && !period.isadjust && (trandate < period.startdate || trandate > period.enddate)) {
        issues.push(warn(null, 'trandate', `The date ${trandate} is outside ${period.periodname}.`));
      }
    }

    out.header.memo = input.header.memo;
    const reference = input.header.reference;
    if (reference && !REFERENCE_RE.test(reference)) issues.push(err(null, 'reference', 'JE # may use letters, digits, spaces and . _ - / only (40 max).'));
    out.header.reference = reference;

    // ---- columns and raw lines
    const table = input.table;
    const mapping = mapColumns(table, config);
    issues.push(...mapping.issues);
    out.columns = mapping.columns;
    const body = mapping.hasHeader ? table.slice(1) : table;
    const firstRowNo = mapping.hasHeader ? 2 : 1;
    const raw = [];
    body.forEach((cells, i) => {
      if (cells.every((c) => c === '')) return; // blank rows are skipped
      const rec = { row: firstRowNo + i };
      mapping.columns.forEach((k, j) => { if (k) rec[k] = cells[j] || ''; });
      raw.push(rec);
    });
    if (mapping.issues.some((x) => x.level === 'error')) return finish(out, raw.map((r) => ({ row: r.row, raw: r, issues: [] })));
    if (raw.length === 0) issues.push(err(null, null, 'Paste or drop the JE lines.'));
    else if (raw.length === 1) issues.push(err(null, null, 'A journal entry needs at least two lines.'));
    if (raw.length > config.MAX_LINES) issues.push(err(null, null, `Too many lines: the limit is ${config.MAX_LINES} per JE.`));

    // ---- one batch of lookups for every distinct key
    const numbers = [...new Set(raw.map((r) => accountKey(r.account)).filter(Boolean))];
    const accounts = numbers.length ? resolver.accounts(numbers) : [];
    const dimRecords = {};
    for (const d of config.DIMENSIONS) {
      if (d.field && raw.some((r) => r[d.key])) dimRecords[d.key] = resolver.dimension(d);
    }
    const nameKeys = [...new Set(raw.map((r) => r.name).filter(Boolean))];
    const entities = nameKeys.length ? resolver.entities(nameKeys) : [];
    const ancestors = subsidiaryAncestors(subs, sub);

    // ---- each line
    const lines = raw.map((r) => checkLine(r, { config, accounts, dimRecords, entities, sub, ancestors }));
    out.lines = lines;

    // ---- balance
    const debit = lines.reduce((s, l) => s + (l.debitCents || 0), 0);
    const credit = lines.reduce((s, l) => s + (l.creditCents || 0), 0);
    out.totals = { debitCents: debit, creditCents: credit, debit: formatCents(debit), credit: formatCents(credit), difference: formatCents(debit - credit) };
    if (lines.length >= 2 && debit !== credit) {
      issues.push(err(null, 'balance', `Debits and credits do not balance: debits ${formatCents(debit)}, credits ${formatCents(credit)}, difference ${formatCents(debit - credit)}.`));
    }

    // ---- duplicate guard (only once everything else passes: the ID is built from resolved IDs)
    const anyError = issues.concat(...lines.map((l) => l.issues)).some((x) => x.level === 'error');
    if (!anyError && sub && period) {
      out.header.externalId = reference
        ? config.EXTERNAL_ID_PREFIX + reference.replace(/\s+/g, '_').toUpperCase()
        : config.EXTERNAL_ID_PREFIX + String(ctx.hash(canonical(out.header, lines, config))).slice(0, 32).toUpperCase();
      const existing = resolver.findByExternalId(out.header.externalId);
      if (existing) {
        out.header.duplicateOf = existing;
        issues.push(err(null, 'reference', reference
          ? `JE # ${reference} was already posted as ${existing.tranid || 'internal ID ' + existing.id}.`
          : `These exact lines were already posted as ${existing.tranid || 'internal ID ' + existing.id} (same subsidiary, date and lines). If this really is a second entry, give it a JE #.`));
      }
    }
    return finish(out, lines);
  }

  function finish(out, lines) {
    out.lines = lines;
    const all = out.issues.concat(...lines.map((l) => l.issues));
    out.counts = { lines: lines.length, errors: all.filter((x) => x.level === 'error').length, warnings: all.filter((x) => x.level === 'warning').length };
    out.ok = out.counts.errors === 0;
    if (!out.totals) out.totals = { debitCents: 0, creditCents: 0, debit: '0.00', credit: '0.00', difference: '0.00' };
    return out;
  }

  function subsidiaryAncestors(subs, sub) {
    const chain = new Set();
    let cur = sub;
    for (let guard = 0; cur && guard < 50; guard++) {
      chain.add(String(cur.id));
      cur = cur.parent ? subs.find((s) => String(s.id) === String(cur.parent)) : null;
    }
    return chain; // includes sub itself
  }

  function checkLine(r, env) {
    const { config } = env;
    const issues = [];
    const line = { row: r.row, raw: r, issues, memo: r.memo || '', dims: {} };
    const e = (field, msg) => issues.push(err(r.row, field, msg));

    // amounts
    if (r.amount !== undefined) {
      const a = parseAmount(r.amount);
      if (a.error) e('amount', a.error);
      else if (a.blank || a.cents === 0) e('amount', 'No amount on this line.');
      else if (a.cents > 0) line.debitCents = a.cents;
      else line.creditCents = -a.cents;
    } else {
      const d = parseAmount(r.debit);
      const c = parseAmount(r.credit);
      if (d.error) e('debit', d.error);
      if (c.error) e('credit', c.error);
      if (!d.error && !c.error) {
        if (d.cents < 0) e('debit', `Negative debit ${formatCents(d.cents)}: enter it as a credit.`);
        if (c.cents < 0) e('credit', `Negative credit ${formatCents(c.cents)}: enter it as a debit.`);
        if (d.cents > 0 && c.cents > 0) e('debit', 'A line can have a debit or a credit, not both.');
        if (d.cents === 0 && c.cents === 0) e('debit', 'No amount on this line.');
        if (d.cents > 0) line.debitCents = d.cents;
        if (c.cents > 0) line.creditCents = c.cents;
      }
    }

    if (line.memo.length > MAX_MEMO) e('memo', `Memo is ${line.memo.length} characters; NetSuite allows ${MAX_MEMO}.`);

    // account
    const typedAcct = r.account || '';
    let acct = null;
    if (!typedAcct) e('account', 'No account.');
    else {
      const key = accountKey(typedAcct);
      const hits = env.accounts.filter((a) => String(a.acctnumber).toLowerCase() === key.toLowerCase());
      if (hits.length === 0) e('account', `Account ${key} was not found.`);
      else if (hits.length > 1) e('account', `Account number ${key} matches ${hits.length} accounts: ${listSome(hits)}.`);
      else acct = hits[0];
    }
    if (acct) {
      line.account = { id: String(acct.id), number: acct.acctnumber, name: acct.name, type: acct.accttype };
      if (acct.isinactive) e('account', `Account ${acct.acctnumber} is inactive.`);
      if (acct.issummary) e('account', `Account ${acct.acctnumber} is a summary account; post to one of its sub-accounts.`);
      const blocked = config.BLOCKED_ACCOUNT_TYPES[acct.accttype];
      if (blocked) e('account', `Account ${acct.acctnumber}: ${blocked}`);
      if (env.sub && Array.isArray(acct.subsidiaries) && acct.subsidiaries.length) {
        const ids = acct.subsidiaries.map(String);
        const ok = ids.includes(String(env.sub.id)) || (acct.includechildren && ids.some((id) => env.ancestors.has(id)));
        if (!ok) e('account', `Account ${acct.acctnumber} is not available to ${env.sub.name}.`);
      }
    }

    // dimensions
    for (const d of config.DIMENSIONS) {
      const typed = r[d.key] || '';
      if (!typed) continue;
      if (!d.field) { e(d.key, `${d.label} is not set up in JE Builder yet (admin: see jeb_config.js), so this value can't be posted.`); continue; }
      const m = matchRecord(env.dimRecords[d.key] || [], typed, d.hierarchical ? ['externalid', 'fullname', 'name'] : ['externalid', 'name']);
      if (m.none) e(d.key, `${d.label} "${typed}" was not found.`);
      else if (m.many) e(d.key, `${d.label} "${typed}" matches ${m.many.length}: ${listSome(m.many)}. Use the full name or external ID.`);
      else {
        line.dims[d.key] = { id: String(m.record.id), name: describe(m.record) };
        if (m.record.isinactive) e(d.key, `${d.label} ${describe(m.record)} is inactive.`);
      }
    }
    if (acct) {
      for (const rule of config.REQUIRED_DIMENSIONS) {
        if (!rule.accountTypes.includes(acct.accttype)) continue;
        for (const key of rule.require) {
          const d = config.DIMENSIONS.find((x) => x.key === key);
          if (d && !r[key]) e(key, `${d.label} is required on account ${acct.acctnumber}.`);
        }
      }
    }

    // name (customer / vendor)
    if (r.name) {
      const m = matchRecord(env.entities, r.name, ['externalid', 'entityid', 'altname']);
      if (m.none) e('name', `Name "${r.name}" was not found as a customer or vendor.`);
      else if (m.many) e('name', `Name "${r.name}" matches ${m.many.length}: ${m.many.slice(0, 3).map((x) => `${x.entityid} (${x.kind})`).join('; ')}. Use the ID or external ID.`);
      else {
        line.entity = { id: String(m.record.id), name: m.record.entityid, kind: m.record.kind };
        if (m.record.isinactive) e('name', `${m.record.entityid} is inactive.`);
      }
    }
    if (acct) {
      const need = config.NAME_REQUIRED[acct.accttype];
      if (need && !r.name) e('name', `Account ${acct.acctnumber} needs a ${need} in Name.`);
      else if (need && line.entity && line.entity.kind !== need) e('name', `Account ${acct.acctnumber} needs a ${need}; ${line.entity.name} is a ${line.entity.kind}.`);
      if (acct.eliminate && !r.name) e('name', `Account ${acct.acctnumber} is intercompany: put the counterparty (the customer or vendor that represents the other subsidiary) in Name.`);
    }
    return line;
  }

  /** What makes two uploads "the same entry" for the duplicate guard. */
  function canonical(header, lines, config) {
    return JSON.stringify([
      header.subsidiary && header.subsidiary.id, header.trandate, header.period && header.period.id,
      lines.map((l) => [l.account && l.account.id, l.debitCents || 0, l.creditCents || 0, l.memo,
        config.DIMENSIONS.map((d) => (l.dims[d.key] ? l.dims[d.key].id : '')), l.entity ? l.entity.id : '']),
    ]);
  }

  // ---------------------------------------------------------------- record plan

  /**
   * Field values for record.create('journalentry'), from a result with ok === true.
   * stamp: { user, at, source } appended to the header memo for the audit trail.
   */
  function buildRecordPlan(result, config, stamp) {
    if (!result.ok) throw new Error('Refusing to build a record from an entry with errors.');
    const tag = `[JE Builder: ${stamp.user}, ${stamp.at}${stamp.source ? ', ' + stamp.source : ''}]`.slice(0, STAMP_RESERVE);
    const memo = (result.header.memo ? `${result.header.memo} ${tag}` : tag).slice(0, MAX_MEMO);
    const body = [
      { fieldId: 'subsidiary', value: result.header.subsidiary.id },
      { fieldId: 'trandate', value: result.header.trandate, type: 'date' },
      { fieldId: 'postingperiod', value: result.header.period.id },
      { fieldId: 'memo', value: memo },
      { fieldId: 'externalid', value: result.header.externalId },
    ];
    const lines = result.lines.map((l) => {
      const f = [{ fieldId: 'account', value: l.account.id }];
      if (l.debitCents) f.push({ fieldId: 'debit', value: l.debitCents / 100 });
      if (l.creditCents) f.push({ fieldId: 'credit', value: l.creditCents / 100 });
      if (l.memo) f.push({ fieldId: 'memo', value: l.memo });
      for (const d of config.DIMENSIONS) if (l.dims[d.key]) f.push({ fieldId: d.field, value: l.dims[d.key].id });
      if (l.entity) f.push({ fieldId: 'entity', value: l.entity.id });
      return f;
    });
    return { body, lines };
  }

  // ---------------------------------------------------------------- page

  /** Inlines the page's fonts, scripts and boot data into the HTML template (used by the Suitelet and the preview). */
  function renderPage(template, scripts, boot, fontsHtml) {
    const json = JSON.stringify(boot).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    const js = scripts.map((s) => String(s).replace(/<\/script/gi, '<\\/script')).join('\n;\n');
    return template
      .replace('<!--JEB:FONTS-->', () => fontsHtml || '')
      .replace('<!--JEB:BOOT-->', () => `<script>window.JEB_BOOT = ${json};</script>`)
      .replace('<!--JEB:SCRIPTS-->', () => `<script>\n${js}\n</script>`);
  }

  /** Columns for the page, the blank template and the grid. */
  function columnSpec(config) {
    return [
      { key: 'account', label: 'Account' }, { key: 'debit', label: 'Debit' }, { key: 'credit', label: 'Credit' }, { key: 'memo', label: 'Memo' },
    ].concat(config.DIMENSIONS.map((d) => ({ key: d.key, label: d.label, enabled: !!d.field })), [{ key: 'name', label: 'Name' }]);
  }

  return { BadInput, parseAmount, formatCents, mapColumns, accountKey, matchRecord, normalizeInput, checkEntry, buildRecordPlan, renderPage, columnSpec, isIsoDate };
});
