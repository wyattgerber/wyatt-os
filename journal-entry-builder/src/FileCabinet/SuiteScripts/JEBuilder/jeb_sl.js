/**
 * Journal Entry Builder: ONE file, uploaded to the File Cabinet as the Suitelet script.
 *
 *   GET   the page (paste / drop -> preview grid -> checks -> post), inside the normal NetSuite frame.
 *   POST  JSON { action: 'check' | 'post', header, table, source } -> JSON.
 *         'check' never writes. 'post' re-runs every check in the same request and posts only if all pass.
 *
 * Sections, top to bottom:
 *   CONFIG        the only part an admin edits (source folder, dimensions, rules)
 *   core          every rule: columns, amounts, matching by stable key, all checks, the record plan (pure JS)
 *   lookup        read-only SuiteQL behind the checks (bound parameters only)
 *   post          source file -> journal entry (one save) -> attach
 *   jebParse      BROWSER code: paste / CSV / XLSX parsing, no libraries   } written into the page with
 *   jebPage       BROWSER code: the page logic                              } Function.prototype.toString,
 *   PAGE_HTML     the page markup and styles (Nussbaum design system)       } so they stay real code here
 *   Suitelet      onRequest
 *
 * Runs as the signed-in user's role (leave "Execute As Role" blank), so NetSuite's own permissions apply and
 * the JE's Created By is the real person.
 *
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/ui/serverWidget', 'N/file', 'N/runtime', 'N/crypto', 'N/encode', 'N/log', 'N/query', 'N/record', 'N/search', 'N/url', 'N/format'],
  function (serverWidget, file, runtime, crypto, encode, log, query, record, search, url, format) {
    'use strict';

    // ============================================================== CONFIG
    // Items marked CONFIRM are assumptions that have not been checked against the account yet.
    const CONFIG = {
      // The File Cabinet folder for this module, found by its NAME (no internal ID needed). Each upload's source
      // file is saved here and attached to its JE, and the optional Univers fonts are read from here.
      // Posting is off until exactly one folder with this name exists: every JE must carry its source file.
      MODULE_FOLDER: 'Journal Entry Module',

      // Optional: save source files in a different folder instead (its internal ID, e.g. a restricted subfolder).
      SOURCE_FOLDER_ID: null,

      // Every amount is US dollars: lines are posted in the subsidiary's currency, which is USD for all of ours.
      CURRENCY: 'USD',

      // External IDs stamped on every JE: PREFIX + user JE # (sanitised) or PREFIX + first 32 hex of a content hash.
      EXTERNAL_ID_PREFIX: 'JEB-',

      MAX_LINES: 1000,
      MAX_SOURCE_BYTES: 5 * 1024 * 1024,

      // Line dimensions, in column order. `field` is the journal line field id; `table` is the SuiteQL list table
      // used to resolve names / external IDs to internal IDs. A dimension with field: null is switched off: a
      // non-blank value in its column is an error, so data is never silently dropped.
      DIMENSIONS: [
        { key: 'department', label: 'Department', field: 'department', table: 'department', hierarchical: true },
        { key: 'class', label: 'Profit Center', field: 'class', table: 'classification', hierarchical: true },
        { key: 'location', label: 'Location', field: 'location', table: 'location', hierarchical: true },
        // Field id validated read-only by the Excel add-in; the value table name is CONFIRM.
        { key: 'mode', label: 'Mode', field: 'cseg_appf_mode', table: 'customrecord_cseg_appf_mode', hierarchical: false },
        // CONFIRM: run netsuite-excel/scripts/Probe-Segments.ps1, then set field (cseg_...) and table
        // (customrecord_cseg_...). Until then a Service Type value is an error.
        { key: 'serviceType', label: 'Service Type', field: null, table: null, hierarchical: false },
      ],

      // Which dimensions each account type must have on its line. Types are SuiteQL account.accttype codes.
      // CONFIRM with the controller: these are a starting point, not the company policy.
      REQUIRED_DIMENSIONS: [
        { accountTypes: ['Income', 'OthIncome', 'COGS', 'Expense', 'OthExpense'], require: ['department', 'class', 'location'] },
        // Example once confirmed: { accountTypes: ['Income', 'COGS'], require: ['mode', 'serviceType'] },
      ],

      // Account types that need a customer / vendor in the Name column (NetSuite rejects these lines otherwise).
      NAME_REQUIRED: { AcctRec: 'customer', AcctPay: 'vendor' },

      // Phase 1 posts standard JEs only. Statistical accounts arrive in Phase 2.
      BLOCKED_ACCOUNT_TYPES: { Stat: 'Statistical accounts need a Statistical JE (Phase 2).' },
    };
    const config = CONFIG;

    // ============================================================== core
    // Pure JavaScript with no N/ modules. Money is integer cents held in Number (exact up to $90 trillion);
    // amounts are parsed from text, never via floats. All amounts are USD.
    const core = (function () {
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
        let s = String(raw == null ? '' : raw).replace(/[\s\u00a0]/g, '').replace(/^USD|USD$/i, '');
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
          if (!d.field) { e(d.key, `${d.label} is not set up in JE Builder yet (admin: see CONFIG at the top of jeb_sl.js), so this value can't be posted.`); continue; }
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
    })();

    // ============================================================== lookup (read-only SuiteQL)
    // Column names marked CONFIRM have not been run against the account yet (see README, "Unverified").
    const lookup = (function () {
      'use strict';

      const T = (v) => v === 'T' || v === true;
      const CHUNK = 500; // bound parameters per IN list

      function run(sql, params) {
        return query.runSuiteQL({ query: sql, params: params || [] }).asMappedResults();
      }

      function runChunked(sqlFor, values) {
        const out = [];
        for (let i = 0; i < values.length; i += CHUNK) {
          const part = values.slice(i, i + CHUNK);
          const { sql, params } = sqlFor(part.map(() => '?').join(', '), part);
          out.push(...run(sql, params));
        }
        return out;
      }

      function createResolver() {
        const memo = {};
        const once = (k, fn) => (k in memo ? memo[k] : (memo[k] = fn()));

        return {
          subsidiaries: () => once('subs', () => run(
            'SELECT id, name, fullname, parent, isinactive, iselimination FROM subsidiary ORDER BY fullname'
          ).map((r) => ({ id: String(r.id), name: r.name, fullname: r.fullname, parent: r.parent == null ? null : String(r.parent), isinactive: T(r.isinactive), iselimination: T(r.iselimination) }))),

          // Monthly and adjustment periods only. Dates as ISO text so they compare as strings.
          periods: () => once('periods', () => run(
            "SELECT id, periodname, TO_CHAR(startdate, 'YYYY-MM-DD') AS startdate, TO_CHAR(enddate, 'YYYY-MM-DD') AS enddate, " +
            'closed, alllocked, isadjust, isinactive FROM accountingperiod ' +
            "WHERE isquarter = 'F' AND isyear = 'F' ORDER BY startdate, isadjust, id"
          ).map((r) => ({ id: String(r.id), periodname: r.periodname, startdate: r.startdate, enddate: r.enddate, closed: T(r.closed), alllocked: T(r.alllocked), isadjust: T(r.isadjust), isinactive: T(r.isinactive) }))),

          // CONFIRM: account.eliminate, account.includechildren, and the accountsubsidiarymap table.
          accounts: (numbers) => {
            const upper = numbers.map((n) => String(n).toUpperCase());
            const rows = runChunked((ph, vals) => ({
              sql: 'SELECT id, acctnumber, accountsearchdisplayname AS name, accttype, isinactive, issummary, eliminate, includechildren ' +
                   `FROM account WHERE UPPER(acctnumber) IN (${ph})`,
              params: vals,
            }), upper);
            const ids = rows.map((r) => String(r.id));
            const map = {};
            if (ids.length) {
              runChunked((ph, vals) => ({ sql: `SELECT account, subsidiary FROM accountsubsidiarymap WHERE account IN (${ph})`, params: vals }), ids)
                .forEach((m) => { (map[String(m.account)] = map[String(m.account)] || []).push(String(m.subsidiary)); });
            }
            return rows.map((r) => ({
              id: String(r.id), acctnumber: r.acctnumber, name: r.name, accttype: r.accttype,
              isinactive: T(r.isinactive), issummary: T(r.issummary), eliminate: T(r.eliminate), includechildren: T(r.includechildren),
              subsidiaries: map[String(r.id)] || [],
            }));
          },

          // Whole value list of one dimension (these lists are short). Custom segment value records have no fullname.
          dimension: (dim) => once('dim:' + dim.key, () => {
            if (!/^[a-z_][a-z0-9_]*$/i.test(dim.table)) throw new Error('Bad dimension table in CONFIG: ' + dim.table);
            const cols = dim.hierarchical ? 'id, name, fullname, externalid, isinactive' : 'id, name, externalid, isinactive';
            return run(`SELECT ${cols} FROM ${dim.table}`).map((r) => ({ id: String(r.id), name: r.name, fullname: r.fullname || null, externalid: r.externalid || null, isinactive: T(r.isinactive) }));
          }),

          // Customers and vendors whose ID, name or external ID is one of the keys. CONFIRM: customer.altname / vendor.altname.
          entities: (keys) => {
            const upper = keys.map((k) => String(k).trim().toUpperCase());
            const pick = (table, kind) => runChunked((ph, vals) => ({
              sql: `SELECT id, entityid, altname, externalid, isinactive FROM ${table} ` +
                   `WHERE UPPER(entityid) IN (${ph}) OR UPPER(altname) IN (${ph}) OR UPPER(externalid) IN (${ph})`,
              params: vals.concat(vals, vals),
            }), upper).map((r) => ({ id: String(r.id), entityid: r.entityid, altname: r.altname, externalid: r.externalid || null, isinactive: T(r.isinactive), kind }));
            return pick('customer', 'customer').concat(pick('vendor', 'vendor'));
          },

          // Any transaction already carrying this external ID. CONFIRM: transaction.externalid.
          findByExternalId: (externalId) => {
            const r = run('SELECT id, tranid FROM transaction WHERE externalid = ?', [externalId]);
            return r.length ? { id: String(r[0].id), tranid: r[0].tranid } : null;
          },
        };
      }

      return { createResolver };
    })();

    // ============================================================== post
    // Order: file first, JE second. If the JE save fails the file is deleted again, so nothing is left behind.
    // If only the attach fails, the JE stands and the caller gets a warning with the file's ID.
    const jebPost = (function () {
      'use strict';

      class PostError extends Error {}

      const FILE_TYPES = {
        csv: { type: file.Type.CSV, base64: false },
        tsv: { type: file.Type.PLAINTEXT, base64: false },
        txt: { type: file.Type.PLAINTEXT, base64: false },
        xlsx: { type: file.Type.EXCEL, base64: true },
      };

      /** The uploaded source as sent by the page: { kind: 'paste'|'file', name, encoding: 'text'|'base64', content }. */
      function sourceFile(src, externalId) {
        if (!src || typeof src.content !== 'string' || !src.content) throw new PostError('The source data is missing, so it cannot be attached. Paste or drop it again.');
        const ext = src.kind === 'paste' ? 'tsv' : String(src.name || '').toLowerCase().split('.').pop();
        const ft = FILE_TYPES[ext];
        if (!ft) throw new PostError('Only CSV, TSV, TXT and XLSX files can be posted.');
        if ((src.encoding === 'base64') !== ft.base64) throw new PostError('The source file arrived in the wrong encoding. Drop it again.');
        const bytes = ft.base64 ? Math.floor(src.content.length * 3 / 4) : src.content.length;
        if (bytes > config.MAX_SOURCE_BYTES) throw new PostError('The source file is too large to attach.');
        const base = src.kind === 'paste' ? 'pasted.tsv' : String(src.name).replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
        const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
        return { name: `${externalId}_${stamp}_${base}`, fileType: ft.type, contents: src.content };
      }

      function isoToDate(iso) {
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(y, m - 1, d);
      }

      /**
       * @param result  checkEntry() output, ok === true
       * @param src     source as sent by the page
       * @param user    { id, name, email }
       * @returns { id, tranid, url, fileId, warnings: [] }
       */
      function postEntry(result, src, user, folderId) {
        if (!result.ok) throw new PostError('The entry has errors; nothing was posted.');
        if (!folderId) throw new PostError('JE Builder has no folder for source files. Nothing was posted.');
        const warnings = [];
        const at = format.format({ value: new Date(), type: format.Type.DATETIMETZ });
        const plan = core.buildRecordPlan(result, config, { user: user.name, at, source: src.kind === 'paste' ? 'pasted' : src.name });

        // 1) source file
        const spec = sourceFile(src, result.header.externalId);
        const f = file.create({ name: spec.name, fileType: spec.fileType, contents: spec.contents, folder: folderId, description: `JE Builder source, ${user.name}, ${at}` });
        const fileId = f.save();

        // 2) journal entry, all lines in one save: NetSuite creates it whole or not at all
        let jeId;
        try {
          const je = record.create({ type: record.Type.JOURNAL_ENTRY, isDynamic: false });
          for (const b of plan.body) je.setValue({ fieldId: b.fieldId, value: b.type === 'date' ? isoToDate(b.value) : b.value });
          plan.lines.forEach((fields, i) => {
            for (const f2 of fields) je.setSublistValue({ sublistId: 'line', fieldId: f2.fieldId, line: i, value: f2.value });
          });
          jeId = je.save({ enableSourcing: true, ignoreMandatoryFields: false });
        } catch (e) {
          try { file.delete({ id: fileId }); } catch (e2) { log.error('JE Builder: could not delete orphan source file', { fileId, error: String(e2) }); }
          log.error('JE Builder: save failed', { externalId: result.header.externalId, user: user.email, name: e.name, message: e.message });
          if (e.name === 'DUP_RCRD' || /external\s*id/i.test(e.message || '')) {
            throw new PostError('A JE with this external ID already exists (it may have just been posted from another window). Nothing new was posted.');
          }
          throw new PostError(`NetSuite rejected the JE, so nothing was posted: ${e.message || e.name}`);
        }

        // 3) attach the source file
        try {
          record.attach({ record: { type: 'file', id: fileId }, to: { type: record.Type.JOURNAL_ENTRY, id: jeId } });
        } catch (e) {
          warnings.push(`The JE was posted but the source file (File Cabinet ID ${fileId}) could not be attached: ${e.message || e.name}`);
        }

        let tranid = '';
        try { tranid = search.lookupFields({ type: search.Type.JOURNAL_ENTRY, id: jeId, columns: ['tranid'] }).tranid || ''; } catch (e) { /* number is cosmetic */ }
        const link = url.resolveRecord({ recordType: record.Type.JOURNAL_ENTRY, recordId: jeId });

        log.audit('JE Builder post', {
          jeId, tranid, externalId: result.header.externalId, user: user.email, subsidiary: result.header.subsidiary.id,
          period: result.header.period.name, lines: result.lines.length, debit: result.totals.debit, fileId,
        });
        return { id: String(jeId), tranid, url: link, fileId: String(fileId), warnings };
      }

      return { postEntry, PostError };
    })();

    // ============================================================== jebParse (BROWSER)
    // Self-contained: it must not use anything outside itself, because its source text is copied into the page.
    // Pasted Excel ranges (tab-separated), CSV/TSV files, and XLSX files (a zip of XML, read by hand and inflated
    // with the browser's DecompressionStream). Returns tables: arrays of rows of cell strings.
    function jebParse() {
      'use strict';

      /** RFC 4180-style parser for any one-character delimiter. Handles quotes, "" escapes, CRLF, newlines in quotes. */
      function parseDelimited(text, delim) {
        const s = String(text || '').replace(/^\ufeff/, '');
        const rows = [];
        let row = [];
        let cell = '';
        let quoted = false;
        let atStart = true;
        for (let i = 0; i < s.length; i++) {
          const ch = s[i];
          if (quoted) {
            if (ch === '"') {
              if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
            } else cell += ch;
            continue;
          }
          if (ch === '"' && atStart) { quoted = true; atStart = false; continue; }
          if (ch === delim) { row.push(cell); cell = ''; atStart = true; continue; }
          if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && s[i + 1] === '\n') i++;
            row.push(cell); rows.push(row); row = []; cell = ''; atStart = true;
            continue;
          }
          cell += ch;
          atStart = false;
        }
        if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
        return trimTable(rows);
      }

      /** Tab when the first line has a tab (Excel paste, .tsv), otherwise comma. */
      function detectDelimiter(text) {
        const first = String(text || '').split(/\r?\n/, 1)[0];
        return first.includes('\t') ? '\t' : ',';
      }

      /** Trims cells and drops trailing empty rows/columns (Excel pastes often carry them). */
      function trimTable(rows) {
        const out = rows.map((r) => r.map((c) => String(c == null ? '' : c).trim()));
        while (out.length && out[out.length - 1].every((c) => c === '')) out.pop();
        for (const r of out) while (r.length && r[r.length - 1] === '') r.pop();
        return out;
      }

      // ---------------------------------------------------------------- zip

      function u16(b, o) { return b[o] | (b[o + 1] << 8); }
      function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

      /** { name: { method, offset, size } } from the central directory. */
      function zipEntries(bytes) {
        let eocd = -1;
        for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
          if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error('This is not an .xlsx file (no zip directory found).');
        const count = u16(bytes, eocd + 10);
        let p = u32(bytes, eocd + 16);
        const dec = new TextDecoder();
        const entries = {};
        for (let n = 0; n < count; n++) {
          if (u32(bytes, p) !== 0x02014b50) throw new Error('The .xlsx file is damaged.');
          const method = u16(bytes, p + 10);
          const size = u32(bytes, p + 20);
          const nameLen = u16(bytes, p + 28);
          const extraLen = u16(bytes, p + 30);
          const commentLen = u16(bytes, p + 32);
          const local = u32(bytes, p + 42);
          const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
          entries[name] = { method, size, local };
          p += 46 + nameLen + extraLen + commentLen;
        }
        return entries;
      }

      async function zipRead(bytes, entries, name) {
        const e = entries[name];
        if (!e) return null;
        if (u32(bytes, e.local) !== 0x04034b50) throw new Error('The .xlsx file is damaged.');
        const start = e.local + 30 + u16(bytes, e.local + 26) + u16(bytes, e.local + 28);
        const data = bytes.subarray(start, start + e.size);
        let out;
        if (e.method === 0) out = data;
        else if (e.method === 8) {
          const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          out = new Uint8Array(await new Response(stream).arrayBuffer());
        } else throw new Error('The .xlsx file uses an unsupported compression.');
        return new TextDecoder().decode(out);
      }

      // ---------------------------------------------------------------- xlsx

      const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      function unxml(s) {
        return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, k) => {
          if (k[0] === '#') return String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
          return ENT[k.toLowerCase()];
        });
      }
      const attr = (attrs, name) => { const m = new RegExp('\\b' + name + '="([^"]*)"').exec(attrs); return m ? unxml(m[1]) : null; };
      /** All <t> text inside a fragment (plain or rich-text runs; phonetic runs skipped). */
      const textOf = (xml) => unxml((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>[\s\S]*?<\/t>|<t\b[^>]*\/>/g) || []).map((t) => t.replace(/^<t\b[^>]*>|<\/t>$|^<t\b[^>]*\/>$/g, '')).join(''));

      function colIndex(ref) {
        const letters = /^[A-Z]+/.exec(ref || '');
        if (!letters) return null;
        let n = 0;
        for (const ch of letters[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
        return n - 1;
      }

      /** Excel number text to what a person sees in the cell: 15 significant digits (removes float noise). */
      function numberText(v) {
        const n = Number(v);
        if (!Number.isFinite(n)) return v;
        const s = String(Number(n.toPrecision(15)));
        if (!/e/i.test(s)) return s;
        return n.toFixed(Math.min(20, Math.max(0, 15 - Math.floor(Math.log10(Math.abs(n)) + 1)))).replace(/\.?0+$/, '');
      }

      /** First worksheet of an .xlsx as a table. Accepts an ArrayBuffer or Uint8Array. */
      async function readXlsx(buffer) {
        const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
        const entries = zipEntries(bytes);
        const workbook = await zipRead(bytes, entries, 'xl/workbook.xml');
        if (!workbook) throw new Error('This file has no workbook in it. Save it from Excel as .xlsx.');
        let sheetPath = 'xl/worksheets/sheet1.xml';
        const first = /<sheet\b([^>]*)\/?>/.exec(workbook);
        const rels = await zipRead(bytes, entries, 'xl/_rels/workbook.xml.rels');
        if (first && rels) {
          const rid = attr(first[1], 'r:id');
          for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
            if (attr(m[1], 'Id') === rid) {
              const target = attr(m[1], 'Target');
              sheetPath = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
            }
          }
        }
        const sheet = await zipRead(bytes, entries, sheetPath);
        if (!sheet) throw new Error('Could not find the first worksheet in this file.');
        const sstXml = await zipRead(bytes, entries, 'xl/sharedStrings.xml');
        const shared = sstXml ? (sstXml.match(/<si\b[^>]*>[\s\S]*?<\/si>|<si\b[^>]*\/>/g) || []).map(textOf) : [];

        const rows = [];
        for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
          const rAttr = rm[1] || rm[3] || '';
          const rIdx = (Number(attr(rAttr, 'r')) || rows.length + 1) - 1;
          const row = [];
          let nextCol = 0;
          for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
            const a = cm[1];
            const inner = cm[2] || '';
            const ci = colIndex(attr(a, 'r'));
            const col = ci == null ? nextCol : ci;
            nextCol = col + 1;
            const t = attr(a, 't') || 'n';
            const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
            const v = vm ? unxml(vm[1]) : '';
            let val = '';
            if (t === 's') val = shared[Number(v)] || '';
            else if (t === 'inlineStr') val = textOf(inner);
            else if (t === 'b') val = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
            else if (t === 'n') val = v === '' ? '' : numberText(v);
            else val = v; // str, e
            row[col] = val;
          }
          rows[rIdx] = Array.from(row, (x) => (x == null ? '' : x));
        }
        return trimTable(Array.from(rows, (r) => r || []));
      }

      return { parseDelimited, detectDelimiter, readXlsx, trimTable };
    }

    // ============================================================== jebPage (BROWSER)
    // Self-contained, like jebParse. Every route (paste, file) produces the same table; the Suitelet does all the
    // checking and posting. This only reads input, sends it, and shows what comes back. No innerHTML with data.
    function jebPage() {
      'use strict';
      const BOOT = window.JEB_BOOT;
      const P = window.JEBParse;
      const $ = (id) => document.getElementById(id);
      const ENDPOINT = window.JEB_ENDPOINT || window.location.href;

      const state = { table: null, source: null, result: null, seq: 0, busy: false, posted: false };
      /** Every amount is USD. "1,234.56" -> "$1,234.56", "-9.56" -> "-$9.56". */
      const usd = (s) => (String(s).startsWith('-') ? '-$' + String(s).slice(1) : '$' + s);

      // ---------------------------------------------------------------- setup

      function el(tag, props, children) {
        const n = document.createElement(tag);
        if (props) for (const [k, v] of Object.entries(props)) {
          if (k === 'text') n.textContent = v;
          else if (k === 'class') n.className = v;
          else n.setAttribute(k, v);
        }
        for (const c of children || []) if (c != null) n.append(c);
        return n;
      }

      function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }

      // ---------------------------------------------------------------- settings: light / dark
      // The choice is remembered in this browser only (a convenience; the page works the same without it).

      const THEME_KEY = 'jeb.theme';
      function savedTheme() {
        try { const t = window.localStorage.getItem(THEME_KEY); return t === 'dark' || t === 'light' ? t : null; } catch (e) { return null; }
      }
      function applyTheme(theme) {
        $('jeb').setAttribute('data-theme', theme);
        for (const r of document.querySelectorAll('#jeb input[name="jeb-theme"]')) r.checked = r.value === theme;
      }
      function setupSettings() {
        applyTheme(savedTheme() || 'light');
        const btn = $('jeb-settings-btn');
        const menu = $('jeb-settings');
        const open = (on) => {
          menu.hidden = !on;
          btn.setAttribute('aria-expanded', String(on));
          if (on) { const c = menu.querySelector('input:checked'); if (c) c.focus(); }
        };
        btn.addEventListener('click', (e) => { e.stopPropagation(); open(menu.hidden); });
        menu.addEventListener('click', (e) => e.stopPropagation());
        document.addEventListener('click', () => { if (!menu.hidden) open(false); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { open(false); btn.focus(); } });
        for (const r of menu.querySelectorAll('input[name="jeb-theme"]')) {
          r.addEventListener('change', () => {
            applyTheme(r.value);
            try { window.localStorage.setItem(THEME_KEY, r.value); } catch (e) { /* private window: not remembered */ }
          });
        }
      }

      function init() {
        setupSettings();
        $('jeb-notready').hidden = !!BOOT.postReady;
        if (BOOT.setupMessage) $('jeb-notready').textContent = `${BOOT.setupMessage} You can still check entries.`;
        const sub = $('jeb-sub');
        sub.append(el('option', { value: '', text: 'Choose\u2026' }));
        for (const s of BOOT.subsidiaries) sub.append(el('option', { value: s.id, text: s.name }));
        if (BOOT.subsidiaries.length === 1) sub.value = BOOT.subsidiaries[0].id;

        $('jeb-date').value = todayIso();
        const per = $('jeb-period');
        per.append(el('option', { value: '', text: 'From the date' }));
        const recent = BOOT.periods.slice().sort((a, b) => (b.start + (b.adjust ? '1' : '0')).localeCompare(a.start + (a.adjust ? '1' : '0')));
        for (const p of recent) per.append(el('option', { value: p.id, text: p.name + (p.closed ? ' (closed)' : '') }));

        for (const id of ['jeb-sub', 'jeb-date', 'jeb-period', 'jeb-ref', 'jeb-memo']) {
          $(id).addEventListener(id === 'jeb-ref' || id === 'jeb-memo' ? 'input' : 'change', () => { updatePeriodHint(); scheduleCheck(); });
        }
        updatePeriodHint();

        const drop = $('jeb-drop');
        drop.addEventListener('click', (e) => { if (e.target.tagName !== 'A') drop.focus(); });
        drop.addEventListener('paste', onPaste);
        document.addEventListener('paste', (e) => { if (!isTyping(e.target)) onPaste(e); });
        drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('over'));
        drop.addEventListener('drop', (e) => {
          e.preventDefault();
          drop.classList.remove('over');
          if (e.dataTransfer.files && e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
        });
        $('jeb-browse').addEventListener('click', (e) => { e.preventDefault(); $('jeb-file').click(); });
        $('jeb-file').addEventListener('change', (e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ''; });
        $('jeb-template').addEventListener('click', (e) => { e.preventDefault(); downloadTemplate(); });
        $('jeb-recheck').addEventListener('click', () => check());
        $('jeb-clear').addEventListener('click', clearAll);
        $('jeb-post').addEventListener('click', post);
      }

      const isTyping = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

      function updatePeriodHint() {
        const hint = $('jeb-period-hint');
        if ($('jeb-period').value) { hint.textContent = ''; return; }
        const d = $('jeb-date').value;
        const p = BOOT.periods.find((x) => !x.adjust && x.start <= d && d <= x.end);
        hint.textContent = p ? `\u2192 ${p.name}${p.closed ? ' (closed)' : ''}` : d ? 'No period covers this date.' : '';
      }

      // ---------------------------------------------------------------- input routes

      function onPaste(e) {
        const text = e.clipboardData && e.clipboardData.getData('text/plain');
        if (!text) return;
        e.preventDefault();
        const table = P.parseDelimited(text, P.detectDelimiter(text));
        load(table, { kind: 'paste', name: '', encoding: 'text', content: text }, `Pasted ${countLabel(table)}.`);
      }

      async function onFile(f) {
        const name = f.name || 'upload';
        const ext = name.toLowerCase().split('.').pop();
        try {
          if (f.size > BOOT.maxSourceBytes) throw new Error(`${name} is larger than ${Math.round(BOOT.maxSourceBytes / 1048576)} MB.`);
          if (ext === 'xls') throw new Error('Old .xls files are not supported. In Excel, Save As .xlsx or CSV.');
          let table;
          let source;
          if (ext === 'xlsx') {
            const buf = await f.arrayBuffer();
            table = await P.readXlsx(buf);
            source = { kind: 'file', name, encoding: 'base64', content: toBase64(new Uint8Array(buf)) };
          } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
            const text = await f.text();
            table = P.parseDelimited(text, ext === 'csv' ? ',' : P.detectDelimiter(text));
            source = { kind: 'file', name, encoding: 'text', content: text };
          } else throw new Error(`${name}: use a .csv, .tsv, .txt or .xlsx file.`);
          load(table, source, `Loaded ${name}: ${countLabel(table)}.`);
        } catch (err) {
          showBanner('err', err.message || String(err));
        }
      }

      function toBase64(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
      }

      const countLabel = (t) => `${t.length} row${t.length === 1 ? '' : 's'}`;

      function load(table, source, message) {
        if (!table.length) { showBanner('err', 'Nothing to read: the pasted range or file is empty.'); return; }
        if (table.length > BOOT.maxLines + 1) { showBanner('err', `That is ${table.length} rows; the limit is ${BOOT.maxLines} lines per journal entry.`); return; }
        state.table = table;
        state.source = source;
        state.posted = false;
        state.result = null;
        hideBanner();
        $('jeb-src').textContent = message;
        $('jeb-preview').hidden = false;
        renderGridPending();
        check();
      }

      function clearAll() {
        Object.assign(state, { table: null, source: null, result: null, posted: false });
        state.seq++;
        $('jeb-src').textContent = '';
        $('jeb-preview').hidden = true;
        hideBanner();
        $('jeb-drop').focus();
      }

      function downloadTemplate() {
        const cols = BOOT.columns.filter((c) => c.enabled !== false).map((c) => c.label);
        const blob = new Blob([cols.join(',') + '\r\n'], { type: 'text/csv' });
        const a = el('a', { href: URL.createObjectURL(blob), download: 'je-builder-template.csv' });
        document.body.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }

      // ---------------------------------------------------------------- server calls

      function headerValues() {
        return {
          subsidiary: $('jeb-sub').value, trandate: $('jeb-date').value, postingPeriod: $('jeb-period').value,
          memo: $('jeb-memo').value, reference: $('jeb-ref').value,
        };
      }

      async function call(action, withContent) {
        const src = state.source || {};
        const body = {
          action, header: headerValues(), table: state.table,
          source: withContent ? src : { kind: src.kind, name: src.name },
        };
        let res;
        try {
          res = await fetch(ENDPOINT, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-JEB': '1' }, body: JSON.stringify(body) });
        } catch (e) {
          throw new Error('Could not reach NetSuite. Check your connection and try again.');
        }
        const text = await res.text();
        let data;
        try { data = JSON.parse(text); } catch (e) {
          throw new Error(/login|sign in/i.test(text) ? 'Your NetSuite session ended. Reload the page and sign in again.' : `NetSuite answered unexpectedly (HTTP ${res.status}).`);
        }
        if (data.status !== 200) throw new Error(data.error || `Request failed (${data.status}).`);
        return data;
      }

      let timer = null;
      function scheduleCheck() {
        if (!state.table || state.posted) return;
        clearTimeout(timer);
        timer = setTimeout(check, 400);
      }

      async function check() {
        if (!state.table || state.posted) return;
        const seq = ++state.seq;
        setBusy('Checking\u2026');
        try {
          const data = await call('check', false);
          if (seq !== state.seq) return; // a newer check is running
          state.result = data.result;
          render();
        } catch (e) {
          if (seq !== state.seq) return;
          state.result = null;
          showBanner('err', e.message);
          render();
        } finally {
          if (seq === state.seq) setBusy('');
        }
      }

      async function post() {
        const r = state.result;
        if (!r || !r.ok || state.busy || state.posted) return;
        const what = `Post a journal entry of ${usd(r.totals.debit)} USD (${r.counts.lines} lines) to ${r.header.subsidiary.name}, ${r.header.period.name}?`;
        if (!window.confirm(what)) return;
        const seq = ++state.seq;
        setBusy('Posting\u2026');
        try {
          const data = await call('post', true);
          if (seq !== state.seq) return;
          state.result = data.result;
          if (data.posted) {
            state.posted = true;
            showPosted(data.posted, r);
          } else {
            showBanner('err', 'Nothing was posted: the entry no longer passes every check (see below).');
          }
          render();
        } catch (e) {
          if (seq !== state.seq) return;
          showBanner('err', e.message);
          render();
        } finally {
          if (seq === state.seq) setBusy('');
        }
      }

      function setBusy(text) {
        state.busy = !!text;
        $('jeb-busy').textContent = text;
        updatePostButton();
      }

      function updatePostButton() {
        const r = state.result;
        $('jeb-post').disabled = !(r && r.ok && BOOT.postReady && !state.busy && !state.posted);
        $('jeb-recheck').disabled = state.busy || state.posted;
      }

      // ---------------------------------------------------------------- rendering

      /** Status is a word (ERROR / WARNING / OK), not a red band. */
      function tag(level) {
        return el('span', { class: `tag ${level}`, text: level === 'error' ? 'Error' : level === 'warning' ? 'Warning' : 'OK' });
      }

      function showBanner(kind, message) {
        const b = $('jeb-banner');
        b.replaceChildren(tag('error'), el('span', { text: message }));
        b.hidden = false;
        $('jeb-panel').hidden = true;
      }
      function hideBanner() { $('jeb-banner').hidden = true; $('jeb-panel').hidden = true; }

      function showPosted(posted, r) {
        const name = posted.tranid ? `Journal ${posted.tranid}` : `The journal (internal ID ${posted.id})`;
        const warn = posted.warnings && posted.warnings.length ? ' ' + posted.warnings.join(' ') : ' We attached your source data to it.';
        $('jeb-panel-text').textContent = `${name} is in NetSuite for ${usd(r.totals.debit)}.${warn}`;
        $('jeb-panel-link').href = posted.url;
        $('jeb-banner').hidden = true;
        $('jeb-panel').hidden = false;
      }

      function stat(id, value, cls) {
        const s = $(id);
        s.querySelector('b').textContent = value;
        s.className = 'stat' + (cls ? ' ' + cls : '');
      }

      function renderGridPending() {
        const grid = $('jeb-grid');
        grid.tHead.replaceChildren();
        grid.tFoot.replaceChildren();
        grid.tBodies[0].replaceChildren(el('tr', null, [el('td', { class: 'empty', text: 'Checking\u2026' })]));
        $('jeb-msgs').replaceChildren();
      }

      function render() {
        const r = state.result;
        const grid = $('jeb-grid');
        const msgs = $('jeb-msgs');
        msgs.replaceChildren();
        if (!r) { updatePostButton(); return; }

        stat('jeb-s-lines', String(r.counts.lines));
        stat('jeb-s-debit', usd(r.totals.debit));
        stat('jeb-s-credit', usd(r.totals.credit));
        stat('jeb-s-diff', usd(r.totals.difference), r.totals.debitCents === r.totals.creditCents ? '' : 'bad');
        stat('jeb-s-errors', String(r.counts.errors), r.counts.errors ? 'bad' : '');
        stat('jeb-s-warnings', String(r.counts.warnings));
        const ph = $('jeb-period-hint');
        if (!$('jeb-period').value && r.header.period) ph.textContent = `\u2192 ${r.header.period.name}`;

        for (const i of r.issues) msgs.append(el('li', { class: i.level }, [tag(i.level), el('span', { text: i.message })]));
        if (r.ok && !state.posted) msgs.append(el('li', { class: 'ok' }, [tag('ok'), el('span', { text: BOOT.postReady ? 'Every check passed. Review the lines, then post.' : 'Every check passed. Posting is off until setup is finished.' })]));

        // columns present in the data, in the standard order
        const present = new Set(r.columns.filter(Boolean));
        if (present.has('amount')) { present.add('debit'); present.add('credit'); }
        const cols = BOOT.columns.filter((c) => present.has(c.key) || c.key === 'debit' || c.key === 'credit' || c.key === 'account');

        // Row | Status | data columns. Problems go on their own full-width line under the row, so they are never
        // scrolled out of sight on a wide entry.
        const span = String(cols.length + 2);
        grid.tHead.replaceChildren(el('tr', null, [el('th', { text: 'Row' }), el('th', { text: 'Status' })]
          .concat(cols.map((c) => el('th', { class: c.key === 'debit' || c.key === 'credit' ? 'num' : '', text: c.label })))));

        const body = [];
        for (const l of r.lines) {
          const bad = new Set(l.issues.filter((x) => x.level === 'error').map((x) => x.field));
          if (bad.has('amount')) { bad.add('debit'); bad.add('credit'); }
          const level = l.issues.some((x) => x.level === 'error') ? 'error' : l.issues.length ? 'warning' : 'ok';
          body.push(el('tr', { class: `line ${level === 'error' ? 'has-error' : ''} ${l.issues.length ? 'has-issues' : ''}` },
            [el('td', { class: 'rowno', text: String(l.row) }), el('td', null, [tag(level)])].concat(cols.map((c) => cell(c.key, l, bad.has(c.key))))));
          if (l.issues.length) {
            body.push(el('tr', { class: 'issue-row' }, [el('td', { colspan: span }, [el('div', { class: 'issues' },
              l.issues.map((x) => el('div', null, [tag(x.level), el('span', { text: x.message })])))])]));
          }
        }
        grid.tBodies[0].replaceChildren(...(body.length ? body : [el('tr', null, [el('td', { class: 'empty', colspan: span, text: 'No lines.' })])]));

        grid.tFoot.replaceChildren(el('tr', null, [el('td', { text: 'Total' }), el('td')].concat(cols.map((c) =>
          el('td', { class: c.key === 'debit' || c.key === 'credit' ? 'num' : '', text: c.key === 'debit' ? r.totals.debit : c.key === 'credit' ? r.totals.credit : '' })))));
        updatePostButton();
      }

      function money(cents) {
        if (!cents) return '';
        const s = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return `${s}.${String(cents % 100).padStart(2, '0')}`;
      }

      function cell(key, l, bad) {
        const raw = l.raw || {};
        const cls = (bad ? 'bad ' : key === 'account' ? 'strong ' : '') + (key === 'debit' || key === 'credit' ? 'num' : key === 'memo' ? 'memo' : '');
        if (key === 'account') {
          const same = l.account && String(raw.account || '').trim().toLowerCase() === String(l.account.name).toLowerCase();
          return el('td', { class: cls }, [el('span', { class: 'v', text: raw.account || '' }), l.account && !same ? el('span', { class: 'sub', text: l.account.name }) : null]);
        }
        if (key === 'debit' || key === 'credit') {
          const cents = key === 'debit' ? l.debitCents : l.creditCents;
          const text = cents ? money(cents) : raw.amount !== undefined ? '' : raw[key] || '';
          return el('td', { class: cls, text: bad && !cents ? (raw.amount !== undefined ? raw.amount : raw[key] || '') : text });
        }
        if (key === 'name') {
          return el('td', { class: cls }, [el('span', { class: 'v', text: raw.name || '' }), l.entity ? el('span', { class: 'sub', text: l.entity.kind }) : null]);
        }
        if (key === 'memo') return el('td', { class: cls, text: raw.memo || '' });
        const d = l.dims && l.dims[key];
        return el('td', { class: cls }, [el('span', { class: 'v', text: raw[key] || '' }), d && d.name !== raw[key] ? el('span', { class: 'sub', text: d.name }) : null]);
      }

      init();
    }

    // ============================================================== PAGE_HTML
    const PAGE_HTML = `<!-- JE Builder page, Nussbaum design system (internal: Internal Blue allowed sparingly). Rendered by jeb_sl.js
     inside a NetSuite form (INLINEHTML); every style is scoped to #jeb so NetSuite's own CSS is untouched.
     Univers LT Pro loads from the File Cabinet when the fonts are uploaded (see README); otherwise the fallbacks. -->
<!--JEB:FONTS-->
<style>
  #jeb {
    --nb-white:#ffffff; --nb-black:#000008; --nb-red:#ee3124; --nb-red-hover:#c8271c; --nb-red-press:#a51e14;
    --nb-gray-5:#e9e9ea; --nb-gray-10:#d8d9db; --nb-gray-20:#bbbfc1; --nb-gray-50:#6f767a; --nb-gray-70:#474f53; --nb-gray-90:#1b2428;
    --nb-gray-30:#a0a4a8; --nb-gray-40:#878d90; --nb-gray-80:#323a3e;
    --nb-blue:#1e5a78; --nb-blue-50:#8eacbb; --nb-blue-10:#e3ebee;
    /* theme roles (light): --err is red text that stays AA on this theme's grounds */
    --ground:transparent; --err:var(--nb-red-hover); --info-bg:var(--nb-blue-10); --info-fg:var(--nb-blue); --ok-fg:var(--nb-blue);
    color-scheme:light;
    --bg-1:var(--nb-white); --bg-2:var(--nb-gray-5); --bg-3:var(--nb-gray-10); --bg-accent:var(--nb-red);
    --fg-1:var(--nb-gray-90); --fg-2:var(--nb-gray-70); --fg-3:var(--nb-gray-50); --fg-inverse:var(--nb-white); --fg-accent:var(--nb-red);
    --accent-hover:var(--nb-red-hover); --accent-press:var(--nb-red-press);
    --border-subtle:var(--nb-gray-20); --border-control:var(--nb-gray-50); --border-strong:var(--nb-black); --focus-ring:var(--nb-red);
    --font-display:"Univers LT Pro Cond", "Arial Narrow", sans-serif; --font-body:"Univers LT Pro", "Helvetica Neue", Arial, sans-serif;
    --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px; --space-5:24px; --space-6:32px; --space-7:48px; --space-8:64px;
    --radius-1:2px; --radius-2:4px; --ease:cubic-bezier(0,0,.2,1);
    color:var(--fg-1); background:var(--ground); font-family:var(--font-body); font-weight:400; font-size:16px; line-height:1.6;
    max-width:1440px; margin:var(--space-2) 0 var(--space-7);
  }
  /* Dark theme (Nussbaum dark tokens). NetSuite's own header stays light; this page becomes a black panel. */
  #jeb[data-theme="dark"] {
    color-scheme:dark;
    --ground:var(--nb-black); --err:var(--nb-red); --info-bg:var(--nb-blue); --info-fg:var(--nb-white); --ok-fg:var(--nb-blue-50);
    --bg-1:var(--nb-black); --bg-2:var(--nb-gray-90); --bg-3:var(--nb-gray-80);
    --fg-1:var(--nb-white); --fg-2:var(--nb-gray-10); --fg-3:var(--nb-gray-30);
    --border-subtle:var(--nb-gray-70); --border-control:var(--nb-gray-40); --border-strong:var(--nb-white);
    padding:var(--space-4); border-radius:var(--radius-2);
  }
  #jeb, #jeb .card, #jeb input, #jeb select, #jeb th, #jeb td { transition:background-color 220ms var(--ease), color 220ms var(--ease), border-color 220ms var(--ease); }
  #jeb *, #jeb *::before, #jeb *::after { box-sizing:border-box; }
  #jeb [hidden] { display:none !important; }
  #jeb .sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }

  /* type */
  #jeb .overline { font-family:var(--font-display); font-weight:700; font-size:12px; line-height:1.3; letter-spacing:.18em; text-transform:uppercase; color:var(--fg-accent); margin:0; }
  #jeb .headline { font-family:var(--font-display); font-weight:700; text-transform:uppercase; line-height:1.1; color:var(--fg-1); margin:var(--space-1) 0 var(--space-4); font-size:22px; }
  #jeb .help { font-size:13px; line-height:1.45; font-weight:400; color:var(--fg-3); margin-top:var(--space-1); min-height:19px; }
  #jeb a { color:var(--fg-1); text-decoration:underline; text-decoration-color:var(--nb-red); text-underline-offset:3px; }
  #jeb a:hover { color:var(--err); }
  #jeb :focus-visible { outline:2px solid var(--focus-ring); outline-offset:2px; }

  /* card */
  #jeb .card { background:var(--bg-1); border:1px solid var(--border-subtle); border-radius:var(--radius-2); padding:var(--space-5) var(--space-6); margin-bottom:var(--space-4); }

  /* fields */
  #jeb .fields { display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:var(--space-4) var(--space-5); }
  #jeb .fields .wide { grid-column:span 2; }
  #jeb .field { display:flex; flex-direction:column; }
  #jeb .label { font-family:var(--font-display); font-weight:400; font-size:14px; line-height:1.3; letter-spacing:.06em; text-transform:uppercase; color:var(--fg-2); margin-bottom:var(--space-2); }
  #jeb .label .opt { text-transform:none; letter-spacing:0; color:var(--fg-3); font-family:var(--font-body); font-size:13px; }
  #jeb input, #jeb select { font-family:var(--font-body); font-weight:400; font-size:16px; line-height:1.4; color:var(--fg-1); background:var(--bg-1);
    padding:10px var(--space-3); border:1px solid var(--border-control); border-radius:var(--radius-1); width:100%; min-height:44px; }
  #jeb input::placeholder { color:var(--fg-3); }
  #jeb input:hover, #jeb select:hover { border-color:var(--fg-2); }
  #jeb input:focus, #jeb select:focus { outline:2px solid var(--focus-ring); outline-offset:2px; }

  /* drop zone */
  #jeb #jeb-drop { border:2px dashed var(--border-control); border-radius:var(--radius-2); padding:var(--space-6) var(--space-5); background:var(--bg-1); cursor:pointer;
    transition:background-color 150ms var(--ease), border-color 150ms var(--ease); }
  #jeb #jeb-drop:hover { background:var(--bg-2); }
  #jeb #jeb-drop.over { border-color:var(--info-fg); background:var(--info-bg); }
  #jeb #jeb-drop.over .title, #jeb #jeb-drop.over p { color:var(--info-fg); }
  #jeb #jeb-drop .title { font-family:var(--font-display); font-weight:700; font-size:18px; text-transform:uppercase; line-height:1.1; color:var(--fg-1); }
  #jeb #jeb-drop p { margin:var(--space-2) 0 0; color:var(--fg-2); font-size:15px; }
  #jeb .src { margin-top:var(--space-3); font-size:13px; color:var(--fg-3); font-weight:400; }

  /* buttons */
  #jeb .btn { display:inline-flex; align-items:center; gap:var(--space-2); padding:var(--space-3) var(--space-5); border:1px solid transparent; border-radius:var(--radius-1);
    font-family:var(--font-display); font-weight:700; font-size:14px; line-height:1; letter-spacing:.06em; text-transform:uppercase; cursor:pointer; text-decoration:none; min-height:44px;
    transition:background-color 150ms var(--ease), color 150ms var(--ease), transform 150ms var(--ease); }
  #jeb .btn:active { transform:scale(.98); }
  #jeb .btn--primary { background:var(--bg-accent); color:var(--fg-inverse); }
  #jeb .btn--primary:hover { background:var(--accent-hover); }
  #jeb .btn--primary:active { background:var(--accent-press); }
  #jeb .btn--secondary { background:transparent; color:var(--fg-1); border:2px solid var(--border-strong); padding:calc(var(--space-3) - 1px) calc(var(--space-5) - 1px); }
  #jeb .btn--secondary:hover { background:var(--bg-3); }
  #jeb .btn--ghost { background:transparent; color:var(--fg-1); padding-left:var(--space-2); padding-right:var(--space-2); }
  #jeb .btn--ghost:hover { color:var(--err); }
  #jeb .btn[disabled] { background:var(--bg-3); color:var(--fg-3); border-color:transparent; cursor:not-allowed; transform:none; }

  /* summary bar */
  #jeb .bar { display:flex; flex-wrap:wrap; align-items:center; gap:var(--space-3) var(--space-5); position:sticky; top:0; z-index:5; padding:var(--space-4) var(--space-5); }
  #jeb .stat { display:flex; flex-direction:column; line-height:1.2; }
  #jeb .stat span { font-family:var(--font-display); font-size:13px; letter-spacing:.06em; text-transform:uppercase; color:var(--fg-2); }
  #jeb .stat b { font-family:var(--font-display); font-weight:700; font-size:20px; font-variant-numeric:tabular-nums; color:var(--fg-1); }
  #jeb .stat.bad b { color:var(--err); }
  #jeb .bar .spacer { flex:1; }
  #jeb .bar .actions { display:flex; flex-wrap:wrap; gap:var(--space-2); align-items:center; }
  #jeb #jeb-busy { font-size:13px; color:var(--fg-3); font-weight:400; }

  /* messages: a word says the status; red is reserved for the word, not the band */
  #jeb .msgs { list-style:none; margin:0 0 var(--space-4); padding:0; }
  #jeb .msgs li { display:flex; gap:var(--space-3); align-items:baseline; padding:var(--space-3) var(--space-4); background:var(--bg-1); border:1px solid var(--border-subtle); border-radius:var(--radius-2); margin-bottom:var(--space-2); font-weight:400; font-size:15px; }
  #jeb .msgs li.ok { background:var(--info-bg); border-color:transparent; color:var(--info-fg); }
  #jeb .tag { flex:none; font-family:var(--font-display); font-weight:700; font-size:12px; letter-spacing:.18em; text-transform:uppercase; }
  #jeb .tag.error { color:var(--err); }
  #jeb .tag.warning { color:var(--fg-2); }
  #jeb .tag.ok { color:var(--ok-fg); }
  #jeb .msgs li.ok .tag.ok { color:var(--info-fg); }

  /* setup notice and failures */
  #jeb .info { background:var(--info-bg); color:var(--info-fg); padding:var(--space-3) var(--space-4); border-radius:var(--radius-2); margin-bottom:var(--space-4); font-weight:400; }
  #jeb .problem { display:flex; gap:var(--space-3); align-items:baseline; background:var(--bg-1); border:2px solid var(--border-strong); border-radius:var(--radius-2); padding:var(--space-3) var(--space-4); margin-bottom:var(--space-4); font-weight:400; }

  /* posted: the one red statement panel on the page */
  #jeb .panel { background:var(--bg-accent); color:var(--fg-inverse); padding:var(--space-6) var(--space-6); margin-bottom:var(--space-4); }
  #jeb .panel .headline { color:var(--fg-inverse); font-size:40px; margin:0; }
  #jeb .panel p { margin:var(--space-3) 0 var(--space-5); font-size:18px; font-weight:400; max-width:60ch; }
  #jeb .panel .btn { background:var(--nb-white); color:var(--nb-black); text-decoration:none; }
  #jeb .panel .btn:hover { background:var(--nb-gray-5); }
  #jeb .panel .btn:focus-visible { outline-color:var(--nb-white); }

  /* table */
  #jeb .gridwrap { overflow:auto; max-height:65vh; border:1px solid var(--border-subtle); border-radius:var(--radius-2); background:var(--bg-1); }
  #jeb table { width:100%; border-collapse:collapse; font-family:var(--font-body); font-size:15px; line-height:1.5; font-weight:400; color:var(--fg-2); }
  #jeb th { position:sticky; top:0; z-index:1; background:var(--bg-2); color:var(--fg-1); text-align:left; font-family:var(--font-display); font-weight:400; font-size:13px;
    letter-spacing:.06em; text-transform:uppercase; padding:var(--space-2) var(--space-4); border-bottom:2px solid var(--border-strong); white-space:nowrap; }
  #jeb td { padding:var(--space-3) var(--space-4); border-bottom:1px solid var(--border-subtle); vertical-align:top; white-space:nowrap; }
  #jeb tbody tr:hover td { background:var(--bg-3); }
  #jeb .num { text-align:right; font-variant-numeric:tabular-nums; }
  #jeb td.strong { color:var(--fg-1); font-family:var(--font-display); font-weight:700; font-size:16px; }
  #jeb td .sub { display:block; color:var(--fg-3); font-size:13px; max-width:260px; overflow:hidden; text-overflow:ellipsis; }
  #jeb td.bad { color:var(--err); font-family:var(--font-display); font-weight:700; font-size:16px; }
  #jeb td.bad > .v, #jeb td.bad.num { text-decoration:underline wavy var(--err); text-underline-offset:4px; }
  #jeb td.memo { white-space:normal; min-width:160px; max-width:300px; }
  #jeb td .sub { font-weight:400; }
  #jeb tr.has-issues td { border-bottom:0; }
  #jeb tr.issue-row td { padding-top:0; white-space:normal; }
  #jeb tr.issue-row:hover td, #jeb tr.line:hover + tr.issue-row td { background:var(--bg-3); }
  #jeb .issues { position:sticky; left:var(--space-4); max-width:min(900px, calc(100vw - 96px)); padding-left:calc(var(--space-4) * 2 + 3ch); color:var(--fg-1); }
  #jeb .issues div { display:flex; gap:var(--space-3); align-items:baseline; }
  #jeb .issues div + div { margin-top:var(--space-1); }
  #jeb tfoot td { font-family:var(--font-display); font-weight:700; font-size:16px; color:var(--fg-1); background:var(--bg-2); border-top:2px solid var(--border-strong); }
  #jeb .empty { padding:var(--space-6); color:var(--fg-3); }

  /* top bar: USD note on the left, settings on the right */
  #jeb .top { display:flex; align-items:center; justify-content:space-between; gap:var(--space-4); margin-bottom:var(--space-3); position:relative; }
  #jeb .top .note { font-size:13px; color:var(--fg-3); }
  #jeb .iconbtn { display:inline-flex; align-items:center; justify-content:center; width:44px; height:44px; padding:0; border:1px solid var(--border-control); border-radius:var(--radius-1);
    background:var(--bg-1); color:var(--fg-2); cursor:pointer; transition:background-color 150ms var(--ease), color 150ms var(--ease); }
  #jeb .iconbtn:hover, #jeb .iconbtn[aria-expanded="true"] { background:var(--bg-3); color:var(--fg-1); }
  #jeb .iconbtn svg, #jeb .menu svg { width:20px; height:20px; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; }
  #jeb .menu { position:absolute; right:0; top:calc(100% + var(--space-2)); z-index:20; min-width:220px; background:var(--bg-1); border:1px solid var(--border-subtle);
    border-radius:var(--radius-2); box-shadow:0 4px 12px rgba(0,0,8,.08); padding:var(--space-3); }
  #jeb .menu fieldset { border:0; margin:0; padding:0; }
  #jeb .menu legend { padding:0; margin-bottom:var(--space-2); }
  #jeb .menu label { display:flex; align-items:center; gap:var(--space-3); padding:var(--space-2) var(--space-3); border-radius:var(--radius-1); cursor:pointer; color:var(--fg-1); }
  #jeb .menu label:hover { background:var(--bg-3); }
  #jeb .menu input[type="radio"] { width:16px; height:16px; min-height:0; margin:0; accent-color:var(--nb-red); }
  #jeb .menu .opt-label { flex:1; }

  @media (max-width: 640px) {
    #jeb .card { padding:var(--space-4); }
    #jeb .fields .wide { grid-column:auto; }
    #jeb .panel .headline { font-size:28px; }
  }
</style>

<div id="jeb" data-theme="light">
  <div class="top">
    <span class="note">All amounts are in US dollars (USD).</span>
    <button type="button" class="iconbtn" id="jeb-settings-btn" aria-haspopup="true" aria-expanded="false" aria-controls="jeb-settings" title="Settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg><span class="sr">Settings</span></button>
    <div class="menu" id="jeb-settings" hidden>
      <fieldset>
        <legend class="label">Appearance</legend>
        <label><input type="radio" name="jeb-theme" value="light"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg><span class="opt-label">Light</span></label>
        <label><input type="radio" name="jeb-theme" value="dark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><span class="opt-label">Dark</span></label>
      </fieldset>
    </div>
  </div>
  <div id="jeb-notready" class="info" hidden>Posting is off until the module folder is set up. You can still check entries.</div>

  <section class="card" aria-labelledby="jeb-h-header">
    <p class="overline">Step 1</p>
    <h2 class="headline" id="jeb-h-header">Entry</h2>
    <div class="fields">
      <div class="field"><label class="label" for="jeb-sub">Subsidiary</label><select id="jeb-sub"></select></div>
      <div class="field"><label class="label" for="jeb-date">Date</label><input id="jeb-date" type="date"></div>
      <div class="field"><label class="label" for="jeb-period">Posting period</label><select id="jeb-period"></select><div class="help" id="jeb-period-hint"></div></div>
      <div class="field"><label class="label" for="jeb-ref">JE # <span class="opt">(optional)</span></label><input id="jeb-ref" maxlength="40" placeholder="e.g. ACCR-2026-11-03"><div class="help">We block a second post with the same JE #.</div></div>
      <div class="field wide"><label class="label" for="jeb-memo">Memo <span class="opt">(optional)</span></label><input id="jeb-memo" maxlength="800"></div>
    </div>
  </section>

  <section class="card" aria-labelledby="jeb-h-lines">
    <p class="overline">Step 2</p>
    <h2 class="headline" id="jeb-h-lines">Lines</h2>
    <div id="jeb-drop" tabindex="0" role="button" aria-describedby="jeb-drop-help">
      <div class="title">Paste from Excel</div>
      <p id="jeb-drop-help">Copy your lines in Excel, click here and press Ctrl+V. You can also drop a CSV or XLSX file here or <a href="#" id="jeb-browse">choose a file</a>. Start with a header row (Account, Debit, Credit, Memo &hellip;) or <a href="#" id="jeb-template">download the blank template</a>.</p>
    </div>
    <input id="jeb-file" type="file" accept=".csv,.tsv,.txt,.xlsx" class="sr" tabindex="-1" aria-hidden="true">
    <div id="jeb-src" class="src" aria-live="polite"></div>
  </section>

  <section id="jeb-panel" class="panel" hidden role="status" aria-live="polite">
    <h2 class="headline">Posted.</h2>
    <p id="jeb-panel-text"></p>
    <a id="jeb-panel-link" class="btn" href="#" target="_blank" rel="noopener">Open the journal</a>
  </section>
  <div id="jeb-banner" class="problem" hidden role="alert"></div>

  <section id="jeb-preview" hidden aria-labelledby="jeb-h-preview">
    <div class="card bar">
      <h2 id="jeb-h-preview" class="sr">Step 3: check and post</h2>
      <div class="stat" id="jeb-s-lines"><span>Lines</span><b>0</b></div>
      <div class="stat" id="jeb-s-debit"><span>Debits</span><b>$0.00</b></div>
      <div class="stat" id="jeb-s-credit"><span>Credits</span><b>$0.00</b></div>
      <div class="stat" id="jeb-s-diff"><span>Difference</span><b>$0.00</b></div>
      <div class="stat" id="jeb-s-errors"><span>Errors</span><b>0</b></div>
      <div class="stat" id="jeb-s-warnings"><span>Warnings</span><b>0</b></div>
      <span class="spacer"></span>
      <div class="actions">
        <span id="jeb-busy" aria-live="polite"></span>
        <button type="button" class="btn btn--ghost" id="jeb-clear">Clear</button>
        <button type="button" class="btn btn--secondary" id="jeb-recheck">Check again</button>
        <button type="button" class="btn btn--primary" id="jeb-post" disabled>Post journal entry</button>
      </div>
    </div>
    <ul id="jeb-msgs" class="msgs"></ul>
    <div class="gridwrap"><table id="jeb-grid"><thead></thead><tbody></tbody><tfoot></tfoot></table></div>
  </section>
</div>

<!--JEB:BOOT-->
<!--JEB:SCRIPTS-->
`;

    // ============================================================== Suitelet
    const MAX_BODY = 8 * 1024 * 1024; // the source file travels base64 with the post

    function sha256Hex(text) {
      const h = crypto.createHash({ algorithm: crypto.HashAlg.SHA256 });
      h.update({ input: text, inputEncoding: encode.Encoding.UTF_8 });
      return h.digest({ outputEncoding: encode.Encoding.HEX });
    }

    // Univers LT Pro (Nussbaum design system), licensed for internal use: uploaded to the File Cabinet, never to the repo.
    // Three files cover the page: condensed and bold condensed for headings, labels and figures, Roman for text.
    const FONTS = [
      ['Univers LT Pro Cond', 'UniversLTPro-Condensed.ttf', 400], ['Univers LT Pro Cond', 'UniversLTPro-BoldCond.ttf', 700],
      ['Univers LT Pro', 'UniversLTPro-55Roman.ttf', 400],
    ];
    /** The module folder's internal ID, found by name: { id } or { error } (none, or more than one, with that name). */
    function moduleFolder() {
      const hits = search.create({ type: search.Type.FOLDER, filters: [['name', 'is', config.MODULE_FOLDER]], columns: ['internalid'] })
        .run().getRange({ start: 0, end: 2 });
      if (hits.length === 1) return { id: String(hits[0].id) };
      return { error: hits.length
        ? `Posting is off: more than one File Cabinet folder is named "${config.MODULE_FOLDER}". Rename one, or set SOURCE_FOLDER_ID at the top of the script.`
        : `Posting is off: there is no File Cabinet folder named "${config.MODULE_FOLDER}" that you can see.` };
    }

    /** Where source files go: SOURCE_FOLDER_ID when set, else the module folder. */
    function sourceFolder(mod) {
      return config.SOURCE_FOLDER_ID ? { id: String(config.SOURCE_FOLDER_ID) } : mod;
    }

    /** @font-face rules for whichever Univers files are in the module folder (none: fallback fonts). */
    function fontFaces(folderId) {
      if (!folderId) return '';
      try {
        const nameFilter = [];
        FONTS.forEach(([, name], i) => { if (i) nameFilter.push('OR'); nameFilter.push(['name', 'is', name]); });
        const urls = {};
        search.create({ type: 'file', filters: [['folder', 'anyof', folderId], 'AND', nameFilter], columns: ['name', 'url'] })
          .run().each((r) => { urls[r.getValue('name')] = r.getValue('url'); return true; });
        const rules = FONTS.filter(([, name]) => urls[name]).map(([family, name, weight]) =>
          `@font-face{font-family:"${family}";src:url("${urls[name]}") format("truetype");font-weight:${weight};font-style:normal;font-display:swap}`);
        return rules.length ? `<style>${rules.join('')}</style>` : '';
      } catch (e) {
        return ''; // fonts are optional
      }
    }

    function currentUser() {
      const u = runtime.getCurrentUser();
      return { id: String(u.id), name: u.name, email: u.email };
    }

    function header(headers, name) {
      const k = Object.keys(headers || {}).find((x) => x.toLowerCase() === name.toLowerCase());
      return k ? headers[k] : undefined;
    }

    function sendJson(response, status, body) {
      response.setHeader({ name: 'Content-Type', value: 'application/json; charset=utf-8' });
      response.setHeader({ name: 'Cache-Control', value: 'no-store' });
      // Suitelets cannot set the HTTP status; the page reads `status` from the body.
      response.write(JSON.stringify(Object.assign({ status }, body)));
    }

    function page(context) {
      const resolver = lookup.createResolver();
      const mod = moduleFolder();
      const src = sourceFolder(mod);
      const boot = {
        user: currentUser().name,
        columns: core.columnSpec(config),
        subsidiaries: resolver.subsidiaries().filter((s) => !s.isinactive && !s.iselimination).map((s) => ({ id: s.id, name: s.fullname || s.name })),
        periods: resolver.periods().filter((p) => !p.isinactive).map((p) => ({ id: p.id, name: p.periodname, start: p.startdate, end: p.enddate, closed: p.closed || p.alllocked, adjust: p.isadjust })),
        maxLines: config.MAX_LINES,
        maxSourceBytes: config.MAX_SOURCE_BYTES,
        postReady: !!src.id,
        setupMessage: src.error || '',
      };
      // The browser code lives in this file as real functions; their source text is copied into the page.
      const scripts = [`window.JEBParse = (${jebParse.toString()})();`, `(${jebPage.toString()})();`];
      const html = core.renderPage(PAGE_HTML, scripts, boot, fontFaces(mod.id));
      const form = serverWidget.createForm({ title: 'Journal Entry Builder' });
      form.addField({ id: 'custpage_jeb', type: serverWidget.FieldType.INLINEHTML, label: ' ' }).defaultValue = html;
      context.response.writePage(form);
    }

    function api(context) {
      const req = context.request;
      // Custom header: a cross-site form cannot send it, so this blocks CSRF posts riding on the NetSuite session.
      if (header(req.headers, 'X-JEB') !== '1') return sendJson(context.response, 403, { error: 'Forbidden.' });
      const raw = req.body || '';
      if (raw.length > MAX_BODY) return sendJson(context.response, 413, { error: 'The upload is too large.' });
      let body;
      try { body = JSON.parse(raw); } catch (e) { return sendJson(context.response, 400, { error: 'Bad request.' }); }
      const action = body && body.action;
      if (action !== 'check' && action !== 'post') return sendJson(context.response, 400, { error: 'Unknown action.' });

      const user = currentUser();
      try {
        const input = core.normalizeInput(body, config);
        const result = core.checkEntry(input, lookup.createResolver(), { config, hash: sha256Hex });
        if (action === 'check' || !result.ok) return sendJson(context.response, 200, { result, posted: null });
        const folder = sourceFolder(moduleFolder());
        if (!folder.id) throw new jebPost.PostError(`${folder.error} Nothing was posted.`);
        const posted = jebPost.postEntry(result, body.source, user, folder.id);
        return sendJson(context.response, 200, { result, posted });
      } catch (e) {
        if (e instanceof core.BadInput || e instanceof jebPost.PostError) return sendJson(context.response, 400, { error: e.message });
        log.error('JE Builder: unexpected error', { action, user: user.email, name: e.name, message: e.message, stack: e.stack });
        return sendJson(context.response, 500, { error: 'Something went wrong in JE Builder. Nothing was posted. Details are in the script log.' });
      }
    }

    function onRequest(context) {
      if (context.request.method === 'GET') return page(context);
      if (context.request.method === 'POST') return api(context);
      return sendJson(context.response, 405, { error: 'Method not allowed.' });
    }

    // Test hook: only the Node test harness defines JEB_TEST. In NetSuite it is undefined and this does nothing.
    if (typeof JEB_TEST === 'object' && JEB_TEST) JEB_TEST.lib = { CONFIG, core, lookup, jebPost, jebParse, jebPage, PAGE_HTML };

    return { onRequest };
  });
