/**
 * Journal Entry Builder: ONE file, uploaded to the File Cabinet as the Suitelet script.
 *
 *   GET   the page (paste / drop -> preview grid -> checks -> post) as a full page of its own, without NetSuite's
 *         header and menus. Open it in its own tab (see README: a shortcut set to open in a new window).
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
define(['N/file', 'N/runtime', 'N/crypto', 'N/encode', 'N/log', 'N/query', 'N/record', 'N/search', 'N/url', 'N/format'],
  function (file, runtime, crypto, encode, log, query, record, search, url, format) {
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

      // External ID stamped on every JE: PREFIX + the first 32 hex of a hash of its content (the duplicate guard).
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

      // Intercompany entries post as NetSuite Advanced Intercompany Journal Entries (feature must be on).
      // Each line carries its own subsidiary; lines on intercompany (eliminate) accounts name the other side in
      // Due To/From. CONFIRM all three ids on the first sandbox post.
      INTERCOMPANY: { recordType: 'advintercompanyjournalentry', lineSubsidiaryField: 'linesubsidiary', dueToFromField: 'duetofromsubsidiary' },

      // Standard and intercompany JEs only. Statistical accounts arrive in Phase 2.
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
        subsidiary: ['subsidiary', 'sub', 'line subsidiary'],
        dueToFrom: ['due to/from', 'due to from', 'due to/from subsidiary', 'due to/from sub', 'duetofrom', 'ic subsidiary'],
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

      /** Column keys in the order a header-less paste is read (the grid and template order). */
      function defaultColumns(config, type) {
        const std = ['account', 'debit', 'credit', 'memo'].concat(config.DIMENSIONS.map((d) => d.key), ['name']);
        return type === 'intercompany' ? ['subsidiary'].concat(std, ['dueToFrom']) : std;
      }

      /** Decides whether row 1 is a header and which column holds what. */
      function mapColumns(table, config, type) {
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
          const order = defaultColumns(config, type);
          columns = order.slice(0, width);
          if (width > columns.length) issues.push(warn(null, null, `No header row: columns after ${labelOf(order[order.length - 1], config)} are not used.`));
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
        return { account: 'Account', debit: 'Debit', credit: 'Credit', amount: 'Amount', memo: 'Memo', name: 'Name', subsidiary: 'Subsidiary', dueToFrom: 'Due To/From' }[key] || key;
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
            type: h.type === 'intercompany' ? 'intercompany' : 'standard',
            subsidiary: cleanText(h.subsidiary, 20, 'Subsidiary'),
            trandate: cleanText(h.trandate, 10, 'Date'),
            memo: cleanText(h.memo, MAX_MEMO - STAMP_RESERVE, 'Memo'),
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
        const type = input.header.type;
        out.header.type = type;

        const trandate = input.header.trandate;
        if (!trandate) issues.push(err(null, 'trandate', 'Enter the JE date.'));
        else if (!isIsoDate(trandate)) issues.push(err(null, 'trandate', `"${trandate}" is not a date.`));
        out.header.trandate = trandate;

        const periods = resolver.periods();
        // The posting period always follows the date (the monthly period that contains it; never an adjustment one).
        let period = null;
        if (isIsoDate(trandate)) {
          period = periods.find((p) => !p.isadjust && p.startdate <= trandate && trandate <= p.enddate) || null;
          if (!period) issues.push(err(null, 'trandate', `No accounting period covers ${trandate}.`));
        }
        if (period) {
          out.header.period = { id: String(period.id), name: period.periodname };
          if (period.closed) issues.push(err(null, 'trandate', `${period.periodname} is closed. Choose a date in an open period.`));
          else if (period.alllocked) issues.push(err(null, 'trandate', `${period.periodname} is locked. Choose a date in an open period.`));
          if (period.isinactive) issues.push(err(null, 'trandate', `${period.periodname} is inactive.`));
        }

        out.header.memo = input.header.memo;

        // ---- columns and raw lines
        const table = input.table;
        const mapping = mapColumns(table, config, type);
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
        out.mappingOk = !mapping.issues.some((x) => x.level === 'error');
        if (!out.mappingOk) return finish(out, raw.map((r) => ({ row: r.row, raw: r, issues: [] })));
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
        const ancestorCache = {};
        const ancestorsOf = (s) => ancestorCache[s.id] || (ancestorCache[s.id] = subsidiaryAncestors(subs, s));

        // ---- each line
        const lines = raw.map((r) => checkLine(r, { config, type, subs, accounts, dimRecords, entities, sub, ancestorsOf }));
        out.lines = lines;

        // ---- balance: the whole entry, and on an intercompany entry each subsidiary on its own
        const debit = lines.reduce((s, l) => s + (l.debitCents || 0), 0);
        const credit = lines.reduce((s, l) => s + (l.creditCents || 0), 0);
        out.totals = { debitCents: debit, creditCents: credit, debit: formatCents(debit), credit: formatCents(credit), difference: formatCents(debit - credit) };
        if (lines.length >= 2 && debit !== credit) {
          issues.push(err(null, 'balance', `Debits and credits do not balance: debits ${formatCents(debit)}, credits ${formatCents(credit)}, difference ${formatCents(debit - credit)}.`));
        }
        if (type === 'intercompany') {
          const by = new Map();
          for (const l of lines) {
            if (!l.subsidiary) continue;
            const t = by.get(l.subsidiary.id) || { id: l.subsidiary.id, name: l.subsidiary.name, debitCents: 0, creditCents: 0 };
            t.debitCents += l.debitCents || 0;
            t.creditCents += l.creditCents || 0;
            by.set(l.subsidiary.id, t);
          }
          out.totals.bySubsidiary = [...by.values()].map((t) => ({ ...t, debit: formatCents(t.debitCents), credit: formatCents(t.creditCents), difference: formatCents(t.debitCents - t.creditCents) }));
          for (const t of out.totals.bySubsidiary) {
            if (t.debitCents !== t.creditCents) issues.push(err(null, 'balance', `${t.name} does not balance on its own: debits ${t.debit}, credits ${t.credit}, difference ${t.difference}. Each subsidiary's lines must balance (use the due to/due from accounts).`));
          }
          if (lines.length >= 2 && by.size < 2 && lines.every((l) => l.subsidiary)) {
            issues.push(err(null, 'subsidiary', 'An intercompany entry needs lines in at least two subsidiaries. Fill in the Subsidiary column, or switch to Standard.'));
          }
        }

        // ---- duplicate guard (only once everything else passes: the ID is built from resolved IDs)
        const anyError = issues.concat(...lines.map((l) => l.issues)).some((x) => x.level === 'error');
        if (!anyError && sub && period) {
          out.header.externalId = config.EXTERNAL_ID_PREFIX + String(ctx.hash(canonical(out.header, lines, config))).slice(0, 32).toUpperCase();
          const existing = resolver.findByExternalId(out.header.externalId);
          if (existing) {
            out.header.duplicateOf = existing;
            issues.push(err(null, 'duplicate', `These exact lines were already posted as ${existing.tranid || 'internal ID ' + existing.id} (same subsidiaries, date and lines). If this really is a second entry, add a word to one line memo to tell them apart.`));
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

        // subsidiary of this line (intercompany), else the entry's subsidiary
        const subRec = (typed, field, label) => {
          const m = matchRecord(env.subs, typed, ['externalid', 'fullname', 'name']);
          if (m.none) { e(field, `${label} "${typed}" was not found.`); return null; }
          if (m.many) { e(field, `${label} "${typed}" matches ${m.many.length}: ${listSome(m.many)}. Use the full name.`); return null; }
          const s = m.record;
          if (s.isinactive) e(field, `${s.name} is inactive.`);
          if (s.iselimination) e(field, `${s.name} is an elimination subsidiary.`);
          return s;
        };
        let lineSub = env.sub;
        if (r.subsidiary) {
          const s = subRec(r.subsidiary, 'subsidiary', 'Subsidiary');
          if (s && env.type !== 'intercompany' && env.sub && String(s.id) !== String(env.sub.id)) {
            e('subsidiary', `This line is for ${s.name}. To post across subsidiaries, switch the entry type to Intercompany.`);
          }
          if (s && env.type === 'intercompany') lineSub = s;
        }
        if (lineSub) line.subsidiary = { id: String(lineSub.id), name: lineSub.name };
        let dueToFrom = null;
        if (r.dueToFrom) {
          if (env.type !== 'intercompany') e('dueToFrom', 'Due To/From is only for intercompany entries. Switch the entry type to Intercompany.');
          else dueToFrom = subRec(r.dueToFrom, 'dueToFrom', 'Due To/From');
          if (dueToFrom && lineSub && String(dueToFrom.id) === String(lineSub.id)) e('dueToFrom', `Due To/From must be the other subsidiary, not ${lineSub.name} itself.`);
          if (dueToFrom) line.dueToFrom = { id: String(dueToFrom.id), name: dueToFrom.name };
        }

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
          if (lineSub && Array.isArray(acct.subsidiaries) && acct.subsidiaries.length) {
            const ids = acct.subsidiaries.map(String);
            const ok = ids.includes(String(lineSub.id)) || (acct.includechildren && ids.some((id) => env.ancestorsOf(lineSub).has(id)));
            if (!ok) e('account', `Account ${acct.acctnumber} is not available to ${lineSub.name}.`);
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
          if (env.type === 'intercompany') {
            if (acct.eliminate && !r.dueToFrom) e('dueToFrom', `Account ${acct.acctnumber} is an intercompany account: put the other subsidiary in Due To/From.`);
            if (!acct.eliminate && r.dueToFrom && dueToFrom) issues.push(warn(r.row, 'dueToFrom', `Due To/From is only used on intercompany accounts, so it is left off this line (${acct.acctnumber}).`));
          } else if (acct.eliminate && !r.name) {
            e('name', `Account ${acct.acctnumber} is intercompany: put the counterparty (the customer or vendor that represents the other subsidiary) in Name, or use an Intercompany entry.`);
          }
          line.dueToFromUsed = !!(acct.eliminate && line.dueToFrom);
        }
        return line;
      }

      /** What makes two uploads "the same entry" for the duplicate guard. */
      function canonical(header, lines, config) {
        const base = [
          header.subsidiary && header.subsidiary.id, header.trandate, header.period && header.period.id,
          lines.map((l) => {
            const v = [l.account && l.account.id, l.debitCents || 0, l.creditCents || 0, l.memo,
              config.DIMENSIONS.map((d) => (l.dims[d.key] ? l.dims[d.key].id : '')), l.entity ? l.entity.id : ''];
            if (header.type === 'intercompany') v.push(l.subsidiary ? l.subsidiary.id : '', l.dueToFromUsed ? l.dueToFrom.id : '');
            return v;
          }),
        ];
        if (header.type === 'intercompany') base.unshift('intercompany'); // standard hashes stay as they were
        return JSON.stringify(base);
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
        const ic = result.header.type === 'intercompany';
        const lines = result.lines.map((l) => {
          const f = [{ fieldId: 'account', value: l.account.id }];
          if (ic) f.unshift({ fieldId: config.INTERCOMPANY.lineSubsidiaryField, value: l.subsidiary.id });
          if (l.debitCents) f.push({ fieldId: 'debit', value: l.debitCents / 100 });
          if (l.creditCents) f.push({ fieldId: 'credit', value: l.creditCents / 100 });
          if (l.memo) f.push({ fieldId: 'memo', value: l.memo });
          for (const d of config.DIMENSIONS) if (l.dims[d.key]) f.push({ fieldId: d.field, value: l.dims[d.key].id });
          if (l.entity) f.push({ fieldId: 'entity', value: l.entity.id });
          if (ic && l.dueToFromUsed) f.push({ fieldId: config.INTERCOMPANY.dueToFromField, value: l.dueToFrom.id });
          return f;
        });
        return { recordType: ic ? config.INTERCOMPANY.recordType : 'journalentry', body, lines };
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

      /** Columns for the page, the blank template and the grid, per entry type (ic: only on intercompany entries). */
      function columnSpec(config) {
        return defaultColumns(config, 'intercompany').map((key) => {
          const d = config.DIMENSIONS.find((x) => x.key === key);
          return { key, label: labelOf(key, config), ic: key === 'subsidiary' || key === 'dueToFrom', enabled: d ? !!d.field : true };
        });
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
            'SELECT id, name, fullname, parent, isinactive, iselimination, externalid FROM subsidiary ORDER BY fullname'
          ).map((r) => ({ id: String(r.id), name: r.name, fullname: r.fullname, externalid: r.externalid || null, parent: r.parent == null ? null : String(r.parent), isinactive: T(r.isinactive), iselimination: T(r.iselimination) }))),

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

          // Every account a line can use, for the Account pick list: active, not a summary, has a number.
          accountList: () => once('accountList', () => run(
            "SELECT acctnumber, accountsearchdisplayname AS name, accttype FROM account " +
            "WHERE isinactive = 'F' AND issummary = 'F' AND acctnumber IS NOT NULL ORDER BY acctnumber"
          ).map((r) => ({ acctnumber: String(r.acctnumber), name: r.name, accttype: r.accttype }))),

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
      /** The imported file or paste, exactly as it arrived (optional: lines typed by hand have none). */
      function sourceFile(src, externalId) {
        if (!src || typeof src.content !== 'string' || !src.content) return null;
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
      /** The lines exactly as checked and posted (after any edits in the grid), as CSV. */
      function linesCsv(table) {
        const q = (c) => (/[",\r\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : String(c));
        return table.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
      }

      /**
       * @param result  checkEntry() output, ok === true
       * @param table   the rows that were checked (header row first)
       * @param src     the original import as sent by the page, or nothing for lines typed by hand
       */
      function postEntry(result, table, src, user, folderId) {
        if (!result.ok) throw new PostError('The entry has errors; nothing was posted.');
        if (!folderId) throw new PostError('JE Builder has no folder for source files. Nothing was posted.');
        src = src || {};
        const warnings = [];
        const at = format.format({ value: new Date(), type: format.Type.DATETIMETZ });
        const how = src.content ? (src.kind === 'paste' ? 'pasted' : src.name) : 'typed';
        const plan = core.buildRecordPlan(result, config, { user: user.name, at, source: how });
        const recType = plan.recordType;

        // 1) files: the posted lines (always) and the original import (when there was one)
        const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
        const specs = [{ name: `${result.header.externalId}_${stamp}_lines.csv`, fileType: file.Type.CSV, contents: linesCsv(table) }];
        const original = sourceFile(src, result.header.externalId);
        if (original) specs.push(original);
        const fileIds = specs.map((sp) => file.create({ name: sp.name, fileType: sp.fileType, contents: sp.contents, folder: folderId, description: `JE Builder source, ${user.name}, ${at}` }).save());
        const fileId = fileIds[0];

        // 2) journal entry, all lines in one save: NetSuite creates it whole or not at all
        let jeId;
        try {
          const je = record.create({ type: recType, isDynamic: false });
          for (const b of plan.body) je.setValue({ fieldId: b.fieldId, value: b.type === 'date' ? isoToDate(b.value) : b.value });
          plan.lines.forEach((fields, i) => {
            for (const f2 of fields) je.setSublistValue({ sublistId: 'line', fieldId: f2.fieldId, line: i, value: f2.value });
          });
          jeId = je.save({ enableSourcing: true, ignoreMandatoryFields: false });
        } catch (e) {
          for (const id of fileIds) { try { file.delete({ id }); } catch (e2) { log.error('JE Builder: could not delete orphan source file', { fileId: id, error: String(e2) }); } }
          log.error('JE Builder: save failed', { externalId: result.header.externalId, user: user.email, name: e.name, message: e.message });
          if (e.name === 'DUP_RCRD' || /external\s*id/i.test(e.message || '')) {
            throw new PostError('A JE with this external ID already exists (it may have just been posted from another window). Nothing new was posted.');
          }
          throw new PostError(`NetSuite rejected the JE, so nothing was posted: ${e.message || e.name}`);
        }

        // 3) attach the files
        for (const id of fileIds) {
          try {
            record.attach({ record: { type: 'file', id }, to: { type: recType, id: jeId } });
          } catch (e) {
            warnings.push(`The JE was posted but a source file (File Cabinet ID ${id}) could not be attached: ${e.message || e.name}`);
          }
        }

        let tranid = '';
        try { tranid = search.lookupFields({ type: recType, id: jeId, columns: ['tranid'] }).tranid || ''; } catch (e) { /* number is cosmetic */ }
        const link = url.resolveRecord({ recordType: recType, recordId: jeId });

        log.audit('JE Builder post', {
          jeId, tranid, type: recType, externalId: result.header.externalId, user: user.email, subsidiary: result.header.subsidiary.id,
          period: result.header.period.name, lines: result.lines.length, debit: result.totals.debit, fileId,
        });
        return { id: String(jeId), tranid, url: link, fileId: String(fileId), fileIds: fileIds.map(String), warnings };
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
      const START_ROWS = 4;

      // rows: the editable grid, one { cells: { key: text }, ui } per line. It is the single source of truth:
      // typing, pasting and importing all change rows, and every check sends rows to the server.
      const state = { type: 'standard', rows: [], source: null, result: null, seq: 0, busy: false, posted: false };
      /** Every amount is USD. "1,234.56" -> "$1,234.56", "-9.56" -> "-$9.56". */
      const usd = (s) => (String(s).startsWith('-') ? '-$' + String(s).slice(1) : '$' + s);

      // ---------------------------------------------------------------- helpers

      function el(tag, props, children) {
        const n = document.createElement(tag);
        if (props) for (const [k, v] of Object.entries(props)) {
          if (v == null) continue;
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

      function money(cents) {
        if (!cents) return '';
        const s = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return `${s}.${String(cents % 100).padStart(2, '0')}`;
      }

      /** Status is a word (ERROR / WARNING / OK), not a red band. */
      function tag(level) {
        return el('span', { class: `tag ${level}`, text: level === 'error' ? 'Error' : level === 'warning' ? 'Warning' : 'OK' });
      }

      const columns = () => BOOT.columns.filter((c) => state.type === 'intercompany' || !c.ic);
      const blankRow = () => ({ cells: {} });
      const isBlank = (row) => BOOT.columns.every((c) => !String(row.cells[c.key] || '').trim());
      const filledCount = () => state.rows.filter((r) => !isBlank(r)).length;
      const isTyping = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

      // ---------------------------------------------------------------- settings: light / dark
      // The choice is remembered in this browser only (a convenience; the page works the same without it).

      const THEME_KEY = 'jeb.theme';
      function savedTheme() {
        try { const t = window.localStorage.getItem(THEME_KEY); return t === 'dark' || t === 'light' ? t : null; } catch (e) { return null; }
      }
      function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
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

      // ---------------------------------------------------------------- start

      function init() {
        setupSettings();
        $('jeb-notready').hidden = !!BOOT.postReady;
        if (BOOT.setupMessage) $('jeb-notready').textContent = `${BOOT.setupMessage} You can still check entries.`;
        const sub = $('jeb-sub');
        sub.append(el('option', { value: '', text: 'Choose\u2026' }));
        for (const s of BOOT.subsidiaries) sub.append(el('option', { value: s.id, text: s.name }));
        if (BOOT.subsidiaries.length === 1) sub.value = BOOT.subsidiaries[0].id;

        $('jeb-date').value = todayIso();
        for (const id of ['jeb-sub', 'jeb-date', 'jeb-memo']) {
          $(id).addEventListener(id === 'jeb-memo' ? 'input' : 'change', () => { updateDateStatus(); updatePlaceholders(); scheduleCheck(); });
        }
        for (const r of document.querySelectorAll('#jeb input[name="jeb-type"]')) r.addEventListener('change', () => setType(r.value));
        buildPickLists();
        updateDateStatus();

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
        $('jeb-add').addEventListener('click', () => addLine(true));
        $('jeb-recheck').addEventListener('click', () => check());
        $('jeb-clear').addEventListener('click', () => clearAll(true));
        $('jeb-post').addEventListener('click', post);
        $('jeb-new').addEventListener('click', () => clearAll(false));

        state.rows = Array.from({ length: START_ROWS }, blankRow);
        buildGrid();
        render();
      }

      /** Standard or intercompany. Intercompany adds the Subsidiary and Due To/From columns. */
      function setType(type) {
        if (state.posted) return;
        state.type = type === 'intercompany' ? 'intercompany' : 'standard';
        for (const r of document.querySelectorAll('#jeb input[name="jeb-type"]')) r.checked = r.value === state.type;
        $('jeb-sub-label').textContent = state.type === 'intercompany' ? 'Originating subsidiary' : 'Subsidiary';
        $('jeb-type-help').textContent = state.type === 'intercompany'
          ? 'Each line names its subsidiary (blank = the originating one). Each subsidiary must balance; intercompany accounts need Due To/From.'
          : 'All lines post to one subsidiary.';
        buildGrid();
        scheduleCheck(true);
      }

      /** The posting period follows the date. A date in a closed (or missing) period is flagged right away. */
      function updateDateStatus() {
        const input = $('jeb-date');
        const help = $('jeb-date-help');
        const d = input.value;
        const p = d ? BOOT.periods.find((x) => !x.adjust && x.start <= d && d <= x.end) : null;
        let bad = '';
        if (!d) bad = 'Enter the JE date.';
        else if (!p) bad = 'No accounting period covers this date.';
        else if (p.closed) bad = `${p.name} is closed. Choose a date in an open period.`;
        input.setAttribute('aria-invalid', bad ? 'true' : 'false');
        help.className = bad ? 'help help--error' : 'help';
        help.textContent = bad || `Posts to ${p.name}.`;
      }

      // ---------------------------------------------------------------- import (paste anywhere, drop, choose a file)

      function onPaste(e) {
        const text = e.clipboardData && e.clipboardData.getData('text/plain');
        if (!text) return;
        e.preventDefault();
        const table = P.parseDelimited(text, P.detectDelimiter(text));
        importTable(table, { kind: 'paste', name: '', encoding: 'text', content: text }, 'Pasted');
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
          await importTable(table, source, `Loaded ${name}`);
        } catch (err) {
          showBanner(err.message || String(err));
        }
      }

      function toBase64(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
      }

      /** The server reads the columns (header names, or the template order), then the lines land in the grid to edit. */
      async function importTable(table, source, label) {
        if (state.posted) clearAll(false);
        if (!table.length) { showBanner('Nothing to read: the pasted range or file is empty.'); return; }
        if (table.length > BOOT.maxLines + 1) { showBanner(`That is ${table.length} rows; the limit is ${BOOT.maxLines} lines per journal entry.`); return; }
        const n = filledCount();
        if (n && !window.confirm(`Replace the ${n} line${n === 1 ? '' : 's'} in the grid with the imported ones?`)) return;
        const seq = ++state.seq;
        setBusy('Reading\u2026');
        let data;
        try {
          data = await call('check', table, { kind: source.kind, name: source.name });
        } catch (e) {
          if (seq === state.seq) { setBusy(''); showBanner(e.message); }
          return;
        }
        if (seq !== state.seq) return;
        setBusy('');
        const r = data.result;
        if (!r.mappingOk) {
          showBanner('Those columns could not be read: ' + r.issues.filter((x) => x.level === 'error').map((x) => x.message).join(' '));
          return;
        }
        hideBanner();
        state.rows = r.lines.map((l) => ({ cells: cellsFromLine(l) }));
        while (state.rows.length < 2) state.rows.push(blankRow());
        state.source = source;
        const notes = r.issues.filter((x) => x.level === 'warning' && x.row == null).map((x) => ' ' + x.message).join('');
        const needsIc = state.type !== 'intercompany' && state.rows.some((row) => row.cells.subsidiary || row.cells.dueToFrom);
        $('jeb-src').textContent = `${label}: ${r.lines.length} line${r.lines.length === 1 ? '' : 's'}. Edit anything below before you post.${notes}` +
          (needsIc ? ' The lines name subsidiaries, so the entry type is now Intercompany.' : '');
        if (needsIc) setType('intercompany');
        else { buildGrid(); check(); }
      }

      function cellsFromLine(l) {
        const raw = l.raw || {};
        const c = {};
        for (const col of BOOT.columns) if (raw[col.key] !== undefined && raw[col.key] !== '') c[col.key] = raw[col.key];
        if (raw.amount !== undefined) { // a signed Amount column becomes Debit / Credit
          if (l.debitCents) c.debit = money(l.debitCents);
          else if (l.creditCents) c.credit = money(l.creditCents);
          else c.debit = raw.amount;
        }
        return c;
      }

      function downloadTemplate() {
        const cols = columns().map((c) => c.label); // every column for this entry type, Service Type included
        const blob = new Blob([cols.join(',') + '\r\n'], { type: 'text/csv' });
        const a = el('a', { href: URL.createObjectURL(blob), download: state.type === 'intercompany' ? 'je-builder-intercompany-template.csv' : 'je-builder-template.csv' });
        document.body.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }

      // ---------------------------------------------------------------- the grid (type, paste, edit)

      const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

      /**
       * One shared <datalist> per list. A cell that has one shows a drop-down you can scroll through, or type to
       * narrow it (like Excel data validation). Anything typed is still checked, so a value not on the list is flagged.
       */
      const listFor = (key) => (key === 'dueToFrom' ? 'subsidiary' : key);
      function buildPickLists() {
        const lists = BOOT.lists || {};
        for (const [key, items] of Object.entries(lists)) {
          if (!items || !items.length) continue;
          const dl = el('datalist', { id: `jeb-list-${key}` });
          dl.append(...items.map((it) => el('option', { value: it.v, label: it.l || null })));
          $('jeb').append(dl);
        }
      }

      function buildGrid() {
        const cols = columns();
        const grid = $('jeb-grid');
        // Column widths as shares of the table, so every column fits without sideways scrolling.
        const WEIGHT = { subsidiary: 1.3, account: 1.15, debit: 0.95, credit: 0.95, memo: 1.45, department: 1.3, name: 1.15, dueToFrom: 1.3 };
        const fixed = { no: 3.2, status: 5, del: 2.8 }; // percent
        const totalW = cols.reduce((t, c) => t + (WEIGHT[c.key] || 1), 0);
        const share = 100 - fixed.no - fixed.status - fixed.del;
        const pct = (n) => `${n.toFixed(2)}%`;
        const colgroup = el('colgroup', null, [el('col', { style: `width:${pct(fixed.no)}` }), el('col', { style: `width:${pct(fixed.status)}` })]
          .concat(cols.map((c) => el('col', { style: `width:${pct(share * (WEIGHT[c.key] || 1) / totalW)}` })), [el('col', { style: `width:${pct(fixed.del)}` })]));
        const old = grid.querySelector('colgroup');
        if (old) old.remove();
        grid.insertBefore(colgroup, grid.tHead);
        grid.tHead.replaceChildren(el('tr', null, [el('th', { class: 'c-no', text: 'Line' }), el('th', { text: 'Status' })]
          .concat(cols.map((c) => el('th', { class: `c-${c.key}${c.key === 'debit' || c.key === 'credit' ? ' num' : ''}`, text: c.label })), [el('th', null, [el('span', { class: 'sr', text: 'Remove' })])])));
        const body = [];
        state.rows.forEach((row, i) => {
          const ui = { cells: {}, inputs: {}, hints: {} };
          row.ui = ui;
          ui.no = el('td', { class: 'rowno', text: String(i + 1) });
          ui.status = el('td', { class: 'status' });
          const tds = cols.map((c) => {
            const input = el('input', {
              type: 'text', class: `cell c-${c.key}`, value: row.cells[c.key] || '', 'aria-label': `Line ${i + 1} ${c.label}`,
              inputmode: c.key === 'debit' || c.key === 'credit' ? 'decimal' : null, autocomplete: 'off', spellcheck: 'false',
            });
            input.value = row.cells[c.key] || '';
            if (BOOT.lists && BOOT.lists[listFor(c.key)] && BOOT.lists[listFor(c.key)].length) {
              input.setAttribute('list', `jeb-list-${listFor(c.key)}`);
              input.classList.add('picklist');
            }
            if (state.posted) input.disabled = true;
            input.addEventListener('input', () => { row.cells[c.key] = input.value; scheduleCheck(); });
            input.addEventListener('paste', (e) => onCellPaste(e, row, c.key));
            input.addEventListener('keydown', (e) => onCellKey(e, row, c.key));
            const hint = el('span', { class: 'sub' });
            ui.inputs[c.key] = input;
            ui.hints[c.key] = hint;
            const td = el('td', { class: `c-${c.key}` }, [input, hint]);
            ui.cells[c.key] = td;
            return td;
          });
          const del = el('button', { type: 'button', class: 'iconbtn iconbtn--sm', title: 'Remove this line', 'aria-label': `Remove line ${i + 1}` });
          del.innerHTML = X_ICON; // static icon markup, no data
          del.disabled = state.posted;
          del.addEventListener('click', () => removeLine(row));
          ui.tr = el('tr', { class: 'line' }, [ui.no, ui.status].concat(tds, [el('td', { class: 'c-del' }, [del])]));
          ui.issues = el('div', { class: 'issues' });
          ui.issueTr = el('tr', { class: 'issue-row', hidden: '' }, [el('td', { colspan: String(cols.length + 3) }, [ui.issues])]);
          body.push(ui.tr, ui.issueTr);
        });
        grid.tBodies[0].replaceChildren(...body);
        grid.tFoot.replaceChildren(el('tr', null, [el('td', { text: 'Total', colspan: '2' })].concat(cols.map((c) =>
          el('td', { class: c.key === 'debit' || c.key === 'credit' ? 'num' : '', id: c.key === 'debit' ? 'jeb-f-debit' : c.key === 'credit' ? 'jeb-f-credit' : null })), [el('td')])));
        $('jeb-add').disabled = state.posted;
        updatePlaceholders();
        render();
      }

      /** On an intercompany entry a blank Subsidiary cell means the originating subsidiary: show it as a placeholder. */
      function updatePlaceholders() {
        const sel = $('jeb-sub');
        const name = sel.value ? sel.options[sel.selectedIndex].text : '';
        for (const row of state.rows) if (row.ui && row.ui.inputs.subsidiary) row.ui.inputs.subsidiary.placeholder = name;
      }

      function addLine(focus) {
        if (state.posted) return null;
        const row = blankRow();
        state.rows.push(row);
        buildGrid();
        if (focus) row.ui.inputs[columns()[0].key].focus();
        return row;
      }

      function removeLine(row) {
        if (state.posted) return;
        state.rows = state.rows.filter((r) => r !== row);
        if (!state.rows.length) state.rows.push(blankRow());
        buildGrid();
        scheduleCheck(true);
      }

      /** Enter moves down a line (adding one at the bottom), like Excel. */
      function onCellKey(e, row, key) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        let i = state.rows.indexOf(row) + 1;
        if (i >= state.rows.length) addLine(false);
        state.rows[i].ui.inputs[key].focus();
      }

      /**
       * Pasting several cells into the grid fills them from that cell, right and down, adding lines as needed.
       * A paste that starts with a header row (Account, Debit, ...) is an import instead.
       */
      function onCellPaste(e, row, key) {
        const text = e.clipboardData && e.clipboardData.getData('text/plain');
        if (!text || !/[\t\r\n]/.test(text.replace(/[\r\n]+$/, ''))) return; // one value: a normal paste
        e.preventDefault();
        const table = P.parseDelimited(text, '\t');
        const labels = BOOT.columns.map((c) => c.label.toLowerCase());
        if (table.length && table[0].some((c) => /^(account|acct|debit|credit|amount)$/i.test(c.trim())) && table[0].some((c) => labels.includes(c.trim().toLowerCase()))) {
          importTable(table, { kind: 'paste', name: '', encoding: 'text', content: text }, 'Pasted');
          return;
        }
        const cols = columns();
        const startCol = cols.findIndex((c) => c.key === key);
        let i = state.rows.indexOf(row);
        for (const cells of table) {
          if (i >= state.rows.length) state.rows.push(blankRow());
          cells.forEach((v, j) => { const c = cols[startCol + j]; if (c) state.rows[i].cells[c.key] = v; });
          i++;
        }
        buildGrid();
        scheduleCheck(true);
      }

      function clearAll(ask) {
        const n = filledCount();
        if (ask && n && !state.posted && !window.confirm(`Clear all ${n} line${n === 1 ? '' : 's'}?`)) return;
        Object.assign(state, { rows: Array.from({ length: START_ROWS }, blankRow), source: null, result: null, posted: false });
        state.seq++;
        $('jeb-src').textContent = '';
        for (const r of document.querySelectorAll('#jeb input[name="jeb-type"]')) r.disabled = false;
        hideBanner();
        buildGrid();
        state.rows[0].ui.inputs[columns()[0].key].focus();
      }

      // ---------------------------------------------------------------- server calls

      function headerValues() {
        return { type: state.type, subsidiary: $('jeb-sub').value, trandate: $('jeb-date').value, memo: $('jeb-memo').value };
      }

      /** The grid as the server reads it: a header row, then one row per grid line (blank lines are skipped there). */
      function gridTable() {
        const cols = columns();
        return [cols.map((c) => c.label)].concat(state.rows.map((r) => cols.map((c) => String(r.cells[c.key] || '').trim())));
      }

      async function call(action, table, source) {
        const body = { action, header: headerValues(), table, source: source || null };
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
      function scheduleCheck(soon) {
        if (state.posted) return;
        clearTimeout(timer);
        timer = setTimeout(check, soon ? 50 : 500);
      }

      async function check() {
        if (state.posted) return;
        clearTimeout(timer);
        const seq = ++state.seq;
        if (!filledCount()) { state.result = null; render(); return; }
        setBusy('Checking\u2026');
        try {
          const src = state.source ? { kind: state.source.kind, name: state.source.name } : null;
          const data = await call('check', gridTable(), src);
          if (seq !== state.seq) return; // a newer check is running
          state.result = data.result;
          hideBanner();
          render();
        } catch (e) {
          if (seq !== state.seq) return;
          state.result = null;
          showBanner(e.message);
          render();
        } finally {
          if (seq === state.seq) setBusy('');
        }
      }

      async function post() {
        const r = state.result;
        if (!r || !r.ok || state.busy || state.posted) return;
        const kind = r.header.type === 'intercompany' ? 'an intercompany journal entry' : 'a journal entry';
        if (!window.confirm(`Post ${kind} of ${usd(r.totals.debit)} USD (${r.counts.lines} lines) from ${r.header.subsidiary.name}, ${r.header.period.name}?`)) return;
        const seq = ++state.seq;
        setBusy('Posting\u2026');
        try {
          const data = await call('post', gridTable(), state.source);
          if (seq !== state.seq) return;
          state.result = data.result;
          if (data.posted) {
            state.posted = true;
            for (const t of document.querySelectorAll('#jeb input[name="jeb-type"]')) t.disabled = true;
            buildGrid(); // read-only now
            showPosted(data.posted, r);
          } else {
            showBanner('Nothing was posted: the entry no longer passes every check (see below).');
            render();
          }
        } catch (e) {
          if (seq !== state.seq) return;
          showBanner(e.message);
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

      // ---------------------------------------------------------------- rendering (updates the grid in place)

      function showBanner(message) {
        const b = $('jeb-banner');
        b.replaceChildren(tag('error'), el('span', { text: message }));
        b.hidden = false;
        $('jeb-panel').hidden = true;
      }
      function hideBanner() { $('jeb-banner').hidden = true; $('jeb-panel').hidden = true; }

      function showPosted(posted, r) {
        const what = r.header.type === 'intercompany' ? 'intercompany journal' : 'journal';
        const name = posted.tranid ? `The ${what} ${posted.tranid}` : `The ${what} (internal ID ${posted.id})`;
        const warn = posted.warnings && posted.warnings.length ? ' ' + posted.warnings.join(' ') : ' We attached the lines as posted' + (state.source ? ' and your original import.' : '.');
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

      function render() {
        const r = state.result;
        const msgs = $('jeb-msgs');
        msgs.replaceChildren();
        const totals = r ? r.totals : { debit: '0.00', credit: '0.00', difference: '0.00', debitCents: 0, creditCents: 0 };
        stat('jeb-s-lines', String(r ? r.counts.lines : filledCount()));
        stat('jeb-s-debit', usd(totals.debit));
        stat('jeb-s-credit', usd(totals.credit));
        stat('jeb-s-diff', usd(totals.difference), totals.debitCents === totals.creditCents ? '' : 'bad');
        stat('jeb-s-errors', String(r ? r.counts.errors : 0), r && r.counts.errors ? 'bad' : '');
        stat('jeb-s-warnings', String(r ? r.counts.warnings : 0));
        if ($('jeb-f-debit')) $('jeb-f-debit').textContent = r ? totals.debit : '';
        if ($('jeb-f-credit')) $('jeb-f-credit').textContent = r ? totals.credit : '';

        // per-subsidiary totals on an intercompany entry
        const bysub = $('jeb-bysub');
        const list = r && r.totals.bySubsidiary ? r.totals.bySubsidiary : [];
        bysub.hidden = !list.length;
        bysub.replaceChildren(...list.map((t) => el('span', { class: 'chip' + (t.debitCents === t.creditCents ? '' : ' bad') }, [
          el('b', { text: t.name }), ` Dr ${usd(t.debit)} \u00b7 Cr ${usd(t.credit)}`])));

        if (r) for (const i of r.issues) msgs.append(el('li', { class: i.level }, [tag(i.level), el('span', { text: i.message })]));
        if (r && r.ok && !state.posted) msgs.append(el('li', { class: 'ok' }, [tag('ok'), el('span', { text: BOOT.postReady ? 'Every check passed. Review the lines, then post.' : 'Every check passed. Posting is off until setup is finished.' })]));

        // each grid row: status, flagged cells, what each value matched, and its problems (grid line i = server row i + 2)
        const byRow = new Map(r ? r.lines.map((l) => [l.row, l]) : []);
        state.rows.forEach((row, i) => {
          const ui = row.ui;
          if (!ui) return;
          const l = byRow.get(i + 2);
          const issues = l ? l.issues : [];
          const level = !l ? '' : issues.some((x) => x.level === 'error') ? 'error' : issues.length ? 'warning' : 'ok';
          ui.status.replaceChildren(...(level ? [tag(level)] : []));
          const bad = new Set(issues.filter((x) => x.level === 'error').map((x) => x.field));
          if (bad.has('amount')) { bad.add('debit'); bad.add('credit'); }
          for (const [key, td] of Object.entries(ui.cells)) {
            td.classList.toggle('bad', bad.has(key));
            ui.inputs[key].setAttribute('aria-invalid', bad.has(key) ? 'true' : 'false');
            const h = l ? hintFor(key, l, row.cells[key]) : '';
            ui.hints[key].textContent = h;
            if (h) ui.hints[key].title = h; else ui.hints[key].removeAttribute('title');
            ui.inputs[key].title = ui.inputs[key].value || '';
          }
          ui.issues.replaceChildren(...issues.map((x) => el('div', null, [tag(x.level), el('span', { text: x.message })])));
          if (issues.length) ui.issueTr.removeAttribute('hidden'); else ui.issueTr.setAttribute('hidden', '');
          ui.tr.classList.toggle('has-error', level === 'error');
          ui.tr.classList.toggle('has-issues', issues.length > 0);
        });
        updatePostButton();
      }

      /** What a typed value resolved to, shown under the cell when it adds something. */
      function hintFor(key, l, typed) {
        const same = (a) => a && String(typed || '').trim().toLowerCase() === String(a).toLowerCase();
        let v = '';
        if (key === 'account' && l.account) v = l.account.name;
        else if (key === 'name' && l.entity) v = `${l.entity.name} (${l.entity.kind})`;
        else if (key === 'subsidiary' && l.subsidiary && typed) v = l.subsidiary.name;
        else if (key === 'dueToFrom' && l.dueToFrom) v = l.dueToFrom.name;
        else if (l.dims && l.dims[key]) v = l.dims[key].name;
        return same(v) ? '' : v;
      }

      init();
    }

    // ============================================================== logos
    // The official Nussbaum files from the design system (Logos group), scaled down proportionally, never redrawn:
    // the full-color logo for light mode, the reversed logo for dark mode, and the wave mark for the browser tab
    // (flattened onto white so its arcs stay white in light and dark browsers; they are transparent in the file).
    const ASSETS = {
      logoLight: 'data:image/png;base64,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',
      logoDark: 'data:image/png;base64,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',
      favicon: 'data:image/png;base64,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',
    };

    // ============================================================== PAGE_HTML
    const PAGE_HTML = `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Journal Entry Builder</title>
<link rel="icon" type="image/png" href="${ASSETS.favicon}">
<!-- Nussbaum design system (internal: Internal Blue allowed sparingly). Univers LT Pro loads from the module
     folder when the fonts are uploaded; otherwise the fallbacks. -->
<script>try { if (window.localStorage.getItem('jeb.theme') === 'dark') document.documentElement.setAttribute('data-theme', 'dark'); } catch (e) {}</script>
<!--JEB:FONTS-->
<style>
  :root {
    --nb-white:#ffffff; --nb-black:#000008; --nb-red:#ee3124; --nb-red-hover:#c8271c; --nb-red-press:#a51e14;
    --nb-gray-5:#e9e9ea; --nb-gray-10:#d8d9db; --nb-gray-20:#bbbfc1; --nb-gray-50:#6f767a; --nb-gray-70:#474f53; --nb-gray-90:#1b2428;
    --nb-gray-30:#a0a4a8; --nb-gray-40:#878d90; --nb-gray-80:#323a3e;
    --nb-blue:#1e5a78; --nb-blue-50:#8eacbb; --nb-blue-10:#e3ebee;
    /* theme roles (light): --err is red text that stays AA on this theme's grounds */
    --ground:var(--nb-white); --err:var(--nb-red-hover); --info-bg:var(--nb-blue-10); --info-fg:var(--nb-blue); --ok-fg:var(--nb-blue);
    color-scheme:light;
    --bg-1:var(--nb-white); --bg-2:var(--nb-gray-5); --bg-3:var(--nb-gray-10); --bg-accent:var(--nb-red);
    --fg-1:var(--nb-gray-90); --fg-2:var(--nb-gray-70); --fg-3:var(--nb-gray-50); --fg-inverse:var(--nb-white); --fg-accent:var(--nb-red);
    --accent-hover:var(--nb-red-hover); --accent-press:var(--nb-red-press);
    --border-subtle:var(--nb-gray-20); --border-control:var(--nb-gray-50); --border-strong:var(--nb-black); --focus-ring:var(--nb-red);
    --font-display:"Univers LT Pro Cond", "Arial Narrow", sans-serif; --font-body:"Univers LT Pro", "Helvetica Neue", Arial, sans-serif;
    --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px; --space-5:24px; --space-6:32px; --space-7:48px; --space-8:64px;
    --radius-1:2px; --radius-2:4px; --ease:cubic-bezier(0,0,.2,1);
  }
  /* Dark theme (Nussbaum dark tokens) */
  :root[data-theme="dark"] {
    color-scheme:dark;
    --ground:var(--nb-black); --err:var(--nb-red); --info-bg:var(--nb-blue); --info-fg:var(--nb-white); --ok-fg:var(--nb-blue-50);
    --bg-1:var(--nb-black); --bg-2:var(--nb-gray-90); --bg-3:var(--nb-gray-80);
    --fg-1:var(--nb-white); --fg-2:var(--nb-gray-10); --fg-3:var(--nb-gray-30);
    --border-subtle:var(--nb-gray-70); --border-control:var(--nb-gray-40); --border-strong:var(--nb-white);
  }
  html, body { margin:0; background:var(--ground); }
  body { border-top:4px solid var(--nb-red); min-height:100vh; }
  /* everything sits in one centered column */
  #jeb { max-width:1840px; margin:0 auto; padding:0 var(--space-5) var(--space-8);
    color:var(--fg-1); font-family:var(--font-body); font-weight:400; font-size:16px; line-height:1.6; }
  body, #jeb .card, #jeb input, #jeb select, #jeb th, #jeb td { transition:background-color 220ms var(--ease), color 220ms var(--ease), border-color 220ms var(--ease); }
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

  /* masthead: logo, title, settings (like the Reporting Lab) */
  #jeb .masthead { display:flex; align-items:center; gap:var(--space-6); padding:var(--space-6) 0; position:relative; }
  #jeb .logo { height:60px; width:auto; display:block; }
  #jeb .logo--dark { display:none; }
  :root[data-theme="dark"] #jeb .logo--light { display:none; }
  :root[data-theme="dark"] #jeb .logo--dark { display:block; }
  #jeb .titles { flex:1; min-width:0; }
  #jeb .apptitle { font-family:var(--font-display); font-weight:700; text-transform:uppercase; font-size:40px; line-height:1.02; margin:0; color:var(--fg-1); }
  #jeb .subtitle { margin:var(--space-1) 0 0; color:var(--fg-2); font-size:15px; }
  #jeb input[aria-invalid="true"] { border:2px solid var(--err); }
  #jeb .help--error { color:var(--err); font-weight:700; }
  #jeb .iconbtn { display:inline-flex; align-items:center; justify-content:center; width:44px; height:44px; padding:0; border:1px solid var(--border-control); border-radius:var(--radius-1);
    background:var(--bg-1); color:var(--fg-2); cursor:pointer; transition:background-color 150ms var(--ease), color 150ms var(--ease); }
  #jeb .iconbtn:hover, #jeb .iconbtn[aria-expanded="true"] { background:var(--bg-3); color:var(--fg-1); }
  #jeb .iconbtn svg, #jeb .menu svg { width:20px; height:20px; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; }
  #jeb .menu { position:absolute; right:0; top:calc(100% - var(--space-4)); z-index:20; min-width:220px; background:var(--bg-1); border:1px solid var(--border-subtle);
    border-radius:var(--radius-2); box-shadow:0 4px 12px rgba(0,0,8,.08); padding:var(--space-3); }
  #jeb .menu fieldset { border:0; margin:0; padding:0; }
  #jeb .menu legend { padding:0; margin-bottom:var(--space-2); }
  #jeb .menu label { display:flex; align-items:center; gap:var(--space-3); padding:var(--space-2) var(--space-3); border-radius:var(--radius-1); cursor:pointer; color:var(--fg-1); }
  #jeb .menu label:hover { background:var(--bg-3); }
  #jeb .menu input[type="radio"] { width:16px; height:16px; min-height:0; margin:0; accent-color:var(--nb-red); }
  #jeb .menu .opt-label { flex:1; }

  /* entry type: a segmented switch (like the Reporting Lab's view switch) */
  #jeb .typebar { display:flex; flex-wrap:wrap; align-items:center; gap:var(--space-2) var(--space-4); margin-bottom:var(--space-4); }
  #jeb .typebar .help { margin:0; min-height:0; }
  #jeb .seg { display:inline-flex; border:1px solid var(--border-control); border-radius:var(--radius-1); overflow:hidden; }
  #jeb .seg label { position:relative; cursor:pointer; }
  #jeb .seg input { position:absolute; opacity:0; width:1px; height:1px; min-height:0; }
  #jeb .seg span { display:block; padding:10px var(--space-5); font-family:var(--font-display); font-weight:700; font-size:14px; letter-spacing:.06em; text-transform:uppercase; color:var(--fg-2); }
  #jeb .seg label + label span { border-left:1px solid var(--border-control); }
  #jeb .seg input:checked + span { background:var(--fg-1); color:var(--bg-1); }
  #jeb .seg input:focus-visible + span { outline:2px solid var(--focus-ring); outline-offset:-4px; }
  #jeb .seg input:disabled + span { opacity:.6; cursor:not-allowed; }

  /* the editable grid */
  /* the grid fits the page: fixed layout, columns share the width (see the colgroup), cells fill their column */
  #jeb table.grid { table-layout:fixed; width:100%; border-collapse:separate; border-spacing:0; }
  #jeb table.grid th { padding:var(--space-2) 4px; font-size:12px; letter-spacing:.04em; line-height:1.2; white-space:normal; vertical-align:bottom; }
  #jeb table.grid td { padding:6px 4px; }
  #jeb table.grid tfoot td { padding:var(--space-2) 4px; white-space:nowrap; overflow:hidden; }
  #jeb table.grid td.rowno { padding-top:14px; padding-right:6px; color:var(--fg-3); text-align:right; }
  #jeb table.grid td.status { padding-top:14px; }
  #jeb table.grid td.status .tag, #jeb table.grid .issues .tag { letter-spacing:.08em; }
  #jeb input.cell { display:block; width:100%; min-width:0; min-height:34px; padding:5px 6px; font-size:14px; }
  #jeb input.c-debit, #jeb input.c-credit { text-align:right; font-variant-numeric:tabular-nums; }
  #jeb input.picklist { padding-right:2px; }
  #jeb input.picklist::-webkit-calendar-picker-indicator { opacity:.55; cursor:pointer; margin-left:0; }
  #jeb input.picklist:hover::-webkit-calendar-picker-indicator, #jeb input.picklist:focus::-webkit-calendar-picker-indicator { opacity:1; }
  @media (max-width: 900px) { #jeb table.grid { min-width:900px; } } /* phones: scroll rather than crush */
  #jeb input.cell:disabled { background:var(--bg-2); color:var(--fg-2); border-color:transparent; }
  #jeb table.grid td.bad input.cell { border:2px solid var(--err); }
  #jeb table.grid td .sub { margin-top:2px; max-width:100%; white-space:nowrap; font-size:12px; }
  #jeb table.grid td.c-del { padding:7px 2px 0; text-align:center; }
  #jeb .iconbtn--sm { width:28px; height:28px; border-color:transparent; background:transparent; }
  #jeb .iconbtn--sm svg { width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; }
  #jeb .iconbtn--sm:disabled { opacity:.3; cursor:not-allowed; }
  #jeb .gridactions { display:flex; flex-wrap:wrap; align-items:center; gap:var(--space-4); margin-top:var(--space-3); }
  #jeb .gridactions .help { margin:0; min-height:0; }
  #jeb .bysub { display:flex; flex-wrap:wrap; gap:var(--space-2); margin:0 0 var(--space-3); }
  #jeb .chip { border:1px solid var(--border-subtle); border-radius:var(--radius-1); padding:var(--space-1) var(--space-3); font-size:14px; color:var(--fg-2); background:var(--bg-1); }
  #jeb .chip b { color:var(--fg-1); font-family:var(--font-display); font-weight:700; margin-right:var(--space-1); }
  #jeb .chip.bad { border-color:var(--err); }
  #jeb .chip.bad b { color:var(--err); }
  #jeb .panel-actions { display:flex; flex-wrap:wrap; gap:var(--space-3); }
  #jeb .btn--onred { background:transparent; color:var(--fg-inverse); border:2px solid var(--fg-inverse); }
  #jeb .btn--onred:hover { background:rgba(255,255,255,.12); }

  @media (max-width: 760px) {
    #jeb .masthead { flex-wrap:wrap; gap:var(--space-4); }
    #jeb .logo { height:44px; }
    #jeb .apptitle { font-size:28px; }
    #jeb .titles { order:3; flex-basis:100%; }
  }
  @media (max-width: 640px) {
    #jeb .card { padding:var(--space-4); }
    #jeb .fields .wide { grid-column:auto; }
    #jeb .panel .headline { font-size:28px; }
  }
</style>
</head>
<body>

<div id="jeb">
  <header class="masthead">
    <img class="logo logo--light" src="${ASSETS.logoLight}" alt="Nussbaum" height="60">
    <img class="logo logo--dark" src="${ASSETS.logoDark}" alt="Nussbaum" height="60">
    <div class="titles">
      <h1 class="apptitle">Journal Entry Builder</h1>
      <p class="subtitle">Paste, check and post journal entries. All amounts are in US dollars (USD).</p>
    </div>
    <button type="button" class="iconbtn" id="jeb-settings-btn" aria-haspopup="true" aria-expanded="false" aria-controls="jeb-settings" title="Settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg><span class="sr">Settings</span></button>
    <div class="menu" id="jeb-settings" hidden>
      <fieldset>
        <legend class="label">Appearance</legend>
        <label><input type="radio" name="jeb-theme" value="light"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg><span class="opt-label">Light</span></label>
        <label><input type="radio" name="jeb-theme" value="dark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><span class="opt-label">Dark</span></label>
      </fieldset>
    </div>
  </header>
  <div id="jeb-notready" class="info" hidden>Posting is off until the module folder is set up. You can still check entries.</div>

  <section class="card" aria-labelledby="jeb-h-header">
    <p class="overline">Step 1</p>
    <h2 class="headline" id="jeb-h-header">Entry</h2>
    <div class="typebar">
      <div class="seg" role="radiogroup" aria-label="Entry type">
        <label><input type="radio" name="jeb-type" value="standard" checked><span>Standard</span></label>
        <label><input type="radio" name="jeb-type" value="intercompany"><span>Intercompany</span></label>
      </div>
      <p class="help" id="jeb-type-help">All lines post to one subsidiary.</p>
    </div>
    <div class="fields">
      <div class="field"><label class="label" for="jeb-sub" id="jeb-sub-label">Subsidiary</label><select id="jeb-sub"></select></div>
      <div class="field"><label class="label" for="jeb-date">Date</label><input id="jeb-date" type="date" aria-describedby="jeb-date-help"><div class="help" id="jeb-date-help" aria-live="polite"></div></div>
      <div class="field wide"><label class="label" for="jeb-memo">Memo <span class="opt">(optional)</span></label><input id="jeb-memo" maxlength="800"></div>
    </div>
  </section>

  <section class="card" aria-labelledby="jeb-h-lines">
    <p class="overline">Step 2</p>
    <h2 class="headline" id="jeb-h-lines">Lines</h2>
    <div id="jeb-drop" tabindex="0" role="button" aria-describedby="jeb-drop-help">
      <div class="title">Paste from Excel, drop a file, or type below</div>
      <p id="jeb-drop-help">Copy your lines in Excel (with the header row), click here and press Ctrl+V. You can also drop a CSV or XLSX file here, <a href="#" id="jeb-browse">choose a file</a>, or type straight into the grid. Imported lines can be edited before you post. <a href="#" id="jeb-template">Download the blank template</a>.</p>
    </div>
    <input id="jeb-file" type="file" accept=".csv,.tsv,.txt,.xlsx" class="sr" tabindex="-1" aria-hidden="true">
    <div id="jeb-src" class="src" aria-live="polite"></div>
  </section>

  <section id="jeb-panel" class="panel" hidden role="status" aria-live="polite">
    <h2 class="headline">Posted.</h2>
    <p id="jeb-panel-text"></p>
    <div class="panel-actions">
      <a id="jeb-panel-link" class="btn" href="#" target="_blank" rel="noopener">Open the journal</a>
      <button type="button" class="btn btn--onred" id="jeb-new">Start a new entry</button>
    </div>
  </section>
  <div id="jeb-banner" class="problem" hidden role="alert"></div>

  <section id="jeb-preview" aria-labelledby="jeb-h-preview">
    <div class="card bar">
      <h2 id="jeb-h-preview" class="sr">Step 3: check, edit and post</h2>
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
    <div id="jeb-bysub" class="bysub" hidden aria-label="Totals by subsidiary"></div>
    <ul id="jeb-msgs" class="msgs"></ul>
    <div class="gridwrap"><table id="jeb-grid" class="grid"><thead></thead><tbody></tbody><tfoot></tfoot></table></div>
    <div class="gridactions"><button type="button" class="btn btn--secondary" id="jeb-add">Add line</button><span class="help">Account and dimension boxes have a drop-down list: click the arrow to scroll through it, or start typing to narrow it. Paste a block of cells into any cell to fill it across and down. Enter moves to the next line.</span></div>
  </section>
</div>

<!--JEB:BOOT-->
<!--JEB:SCRIPTS-->
</body>
</html>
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

    /**
     * Pick lists for the grid (like Excel data validation): every postable account and every active value of each
     * dimension that is set up, plus subsidiaries for intercompany lines. Values are what the checks match on.
     */
    function pickLists(resolver) {
      const lists = {};
      lists.account = resolver.accountList()
        .filter((a) => !config.BLOCKED_ACCOUNT_TYPES[a.accttype])
        .map((a) => ({ v: a.acctnumber, l: a.name && a.name !== a.acctnumber ? a.name : '' }));
      for (const d of config.DIMENSIONS) {
        if (!d.field) continue;
        lists[d.key] = resolver.dimension(d).filter((r) => !r.isinactive)
          .map((r) => ({ v: d.hierarchical ? (r.fullname || r.name) : r.name, l: '' }))
          .sort((a, b) => a.v.localeCompare(b.v, 'en', { numeric: true, sensitivity: 'base' }));
      }
      lists.subsidiary = resolver.subsidiaries().filter((s) => !s.isinactive && !s.iselimination)
        .map((s) => ({ v: s.name, l: s.fullname && s.fullname !== s.name ? s.fullname : '' }));
      return lists;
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
        lists: pickLists(resolver),
      };
      // The browser code lives in this file as real functions; their source text is copied into the page.
      const scripts = [`window.JEBParse = (${jebParse.toString()})();`, `(${jebPage.toString()})();`];
      const html = core.renderPage(PAGE_HTML, scripts, boot, fontFaces(mod.id));
      // A whole page of its own: no NetSuite header or menus around it.
      context.response.setHeader({ name: 'Content-Type', value: 'text/html; charset=utf-8' });
      context.response.write(html);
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
        const posted = jebPost.postEntry(result, input.table, body.source, user, folder.id);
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
