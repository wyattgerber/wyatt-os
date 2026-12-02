// Runs the real Suitelet (jeb_sl.js -> jeb_lookup / jeb_post / jeb_core) in Node with stand-ins for NetSuite's
// N/ modules. SuiteQL is answered from fixtures.js in the shapes NetSuite returns ('T'/'F' flags, string ids).
// Used by test/suitelet.test.js and preview/run.js. Records what would have been written to NetSuite.
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { load, DIR } = require('./amd');
const fx = require('./fixtures');

const TF = (b) => (b ? 'T' : 'F');

function fakeQuery(state) {
  const rowsFor = (sql, params) => {
    state.queries.push({ sql, params });
    const P = params.map((p) => String(p).toUpperCase());
    if (/FROM subsidiary/.test(sql)) return fx.SUBSIDIARIES.map((s) => ({ ...s, isinactive: TF(s.isinactive), iselimination: TF(s.iselimination) }));
    if (/FROM accountingperiod/.test(sql)) return fx.PERIODS.map((p) => ({ ...p, closed: TF(p.closed), alllocked: TF(p.alllocked), isadjust: TF(p.isadjust), isinactive: TF(p.isinactive) }));
    if (/FROM account WHERE/.test(sql)) return fx.ACCOUNTS.filter((a) => P.includes(a.acctnumber.toUpperCase()))
      .map((a) => ({ id: a.id, acctnumber: a.acctnumber, name: a.name, accttype: a.accttype, isinactive: TF(a.isinactive), issummary: TF(a.issummary), eliminate: TF(a.eliminate), includechildren: TF(a.includechildren) }));
    if (/FROM accountsubsidiarymap/.test(sql)) return fx.ACCOUNTS.filter((a) => params.includes(a.id)).flatMap((a) => a.subsidiaries.map((s) => ({ account: a.id, subsidiary: s })));
    const dim = { department: 'department', classification: 'class', location: 'location', customrecord_cseg_appf_mode: 'mode' };
    const m = /FROM (\w+)\s*$/.exec(sql);
    if (m && dim[m[1]]) return fx.DIMENSIONS[dim[m[1]]].map((d) => ({ ...d, isinactive: TF(d.isinactive) }));
    const ent = /FROM (customer|vendor) /.exec(sql);
    if (ent) return fx.ENTITIES.filter((e) => e.kind === ent[1] && [e.entityid, e.altname, e.externalid].some((v) => v && P.includes(v.toUpperCase())))
      .map((e) => ({ id: e.id, entityid: e.entityid, altname: e.altname, externalid: e.externalid, isinactive: TF(e.isinactive) }));
    if (/FROM transaction WHERE externalid/.test(sql)) return state.posted[params[0]] ? [state.posted[params[0]]] : [];
    throw new Error('Unexpected SuiteQL in test: ' + sql);
  };
  return { runSuiteQL: ({ query, params }) => ({ asMappedResults: () => rowsFor(query, params || []) }) };
}

function createSuitelet(opts = {}) {
  const state = { queries: [], files: [], deleted: [], records: [], attached: [], logs: [], posted: {}, nextId: 9001, failSave: null, failAttach: false };
  const stubs = {
    'N/query': fakeQuery(state),
    'N/ui/serverWidget': {
      FieldType: { INLINEHTML: 'inlinehtml' },
      createForm: ({ title }) => { const form = { title, fields: [] }; form.addField = (f) => { const fld = { ...f }; form.fields.push(fld); return fld; }; return form; },
    },
    'N/file': {
      Type: { CSV: 'CSV', PLAINTEXT: 'PLAINTEXT', EXCEL: 'EXCEL' },
      load: ({ id }) => {
        const f = path.join(DIR, id.replace('SuiteScripts/JEBuilder/', ''));
        if (!fs.existsSync(f)) { const e = new Error('That record does not exist.'); e.name = 'RCRD_DSNT_EXIST'; throw e; }
        return { url: `/core/media/media.nl?id=${encodeURIComponent(id)}`, getContents: () => fs.readFileSync(f, 'utf8') };
      },
      create: (spec) => ({ save: () => { const id = String(500 + state.files.length); state.files.push({ id, ...spec }); return id; } }),
      delete: ({ id }) => state.deleted.push(String(id)),
    },
    'N/runtime': { getCurrentUser: () => ({ id: 7, name: 'Pat Doe', email: 'pat@example.com' }) },
    'N/crypto': {
      HashAlg: { SHA256: 'SHA256' },
      createHash: () => { const h = nodeCrypto.createHash('sha256'); return { update: ({ input }) => h.update(input, 'utf8'), digest: () => h.digest('hex').toUpperCase() }; },
    },
    'N/encode': { Encoding: { UTF_8: 'UTF_8', HEX: 'HEX' } },
    'N/log': { audit: (t, d) => state.logs.push(['audit', t, d]), error: (t, d) => state.logs.push(['error', t, d]), debug() {} },
    'N/record': {
      Type: { JOURNAL_ENTRY: 'journalentry' },
      create: ({ type, isDynamic }) => {
        const rec = { type, isDynamic, body: {}, lines: [] };
        return {
          setValue: ({ fieldId, value }) => { rec.body[fieldId] = value; },
          setSublistValue: ({ sublistId, fieldId, line, value }) => { (rec.lines[line] = rec.lines[line] || { sublistId })[fieldId] = value; },
          save: () => {
            if (state.failSave) { const e = new Error(state.failSave.message); e.name = state.failSave.name; throw e; }
            rec.id = String(state.nextId++);
            state.records.push(rec);
            state.posted[rec.body.externalid] = { id: rec.id, tranid: 'JE' + rec.id };
            return rec.id;
          },
        };
      },
      attach: ({ record, to }) => { if (state.failAttach) throw new Error('attach refused'); state.attached.push({ file: record.id, to: to.id }); },
    },
    'N/search': { Type: { JOURNAL_ENTRY: 'journalentry' }, lookupFields: ({ id }) => ({ tranid: 'JE' + id }) },
    'N/url': { resolveRecord: ({ recordId }) => `/app/accounting/transactions/journal.nl?id=${recordId}` },
    'N/format': { Type: { DATETIMETZ: 'datetimetz' }, format: () => '11/30/2026 4:05 pm CST' },
  };
  const cache = {};
  const config = { ...load('jeb_config', stubs, {}) };
  if (opts.folder !== null) config.SOURCE_FOLDER_ID = opts.folder || '42';
  cache.jeb_config = config;
  const sl = load('jeb_sl', stubs, cache);

  /** GET: returns the HTML the form would show. */
  function get() {
    let page;
    sl.onRequest({ request: { method: 'GET', headers: {} }, response: { writePage: (f) => { page = f; } } });
    return { title: page.title, html: page.fields[0].defaultValue };
  }
  /** POST: returns the parsed JSON body. */
  function post(bodyText, headers = { 'x-jeb': '1' }) {
    const out = { headers: {}, text: '' };
    sl.onRequest({
      request: { method: 'POST', headers, body: bodyText },
      response: { setHeader: ({ name, value }) => { out.headers[name] = value; }, write: (t) => { out.text += t; } },
    });
    return JSON.parse(out.text);
  }
  return { get, post, state, config };
}

module.exports = { createSuitelet };
