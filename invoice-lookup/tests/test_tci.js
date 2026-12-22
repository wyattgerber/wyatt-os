/**
 * Mock checks for the TCI invoice email capture:
 *   nts_tci_invoice_capture_ec.js (Email Capture plug-in, SuiteScript 1.0)
 *   nts_tci_invoice_match_ss.js   (Scheduled script, 2.1)
 *   and the parts of nts_vendor_doc_match_ue.js / nts_vendor_doc_lookup_sl.js that leave TCI PDFs to it.
 * Usage: node tests/test_tci.js <folder with the scripts>
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeEnv, load, request } = require('./mock');

const DIR = process.argv[2] || path.join(__dirname, '..');
let pass = 0, fail = 0;
function check(name, ok, extra) { if (ok) pass++; else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } }

const PDF64 = Buffer.from('%PDF-1.4\n% TCI test invoice\n').toString('base64');
const SUBJECT = 'Truck Centers, Inc. Invoice F181019237:01 for NUSSBAUM TRANSPORTATION SERVICES';
const FWD_BODY = 'From: autosend@truckcentersinc.com\nSent: Saturday\nSubject: ' + SUBJECT + '\n\nAttached is your invoice number F181019237:01.';

// =====================================================================
// 1. Capture plug-in (SuiteScript 1.0)
// =====================================================================
function capture(opts) {
  opts = opts || {};
  const st = { saved: [], logs: [], sent: [], searches: [] };
  const existingNames = opts.existingNames || [];
  class Filter { constructor(name, join, op, values) { Object.assign(this, { name, join, op, values: [].concat(values) }); } }
  function hit(id) { return { getId: () => id }; }
  const g = {
    nlobjSearchFilter: Filter,
    nlapiLogExecution: (level, title, details) => st.logs.push({ level, title, details }),
    nlapiGetContext: () => ({ getEnvironment: () => opts.env || 'PRODUCTION' }),
    nlapiSearchRecord(type, id, filters) {
      st.searches.push({ type, filters });
      const f = {}; (filters || []).forEach(x => { f[x.name] = x.values; });
      if (type === 'folder' && f.externalid) {
        if (opts.extThrows) throw new Error('externalid not a valid filter');
        return opts.noExt ? null : [hit(777)];
      }
      if (type === 'folder' && f.name) {
        if (opts.noPath) return null;
        const map = { SuiteScripts: 1, 'AP Invoice Lookup': 2, 'Pending Vendor Invoices': 3 };
        return map[f.name[0]] ? [hit(map[f.name[0]])] : null;
      }
      if (type === 'file') return existingNames.indexOf(f.name[0]) >= 0 ? [hit(1)] : null;
      if (type === 'employee') return opts.noEmployee ? [] : [hit(5)];
      return null;
    },
    nlapiCreateFile(name, type, value) {
      return { name, type, value, folder: null, description: '', setFolder(x) { this.folder = x; }, setDescription(x) { this.description = x; } };
    },
    nlapiSubmitFile(f) { if (opts.submitThrows) throw new Error('INSUFFICIENT_PERMISSION'); st.saved.push(f); return 9000 + st.saved.length; },
    nlapiSendEmail(author, to, subject, body, cc, bcc, rec, files) { st.sent.push({ author, to, subject, body, files }); }
  };
  let src = fs.readFileSync(path.join(DIR, 'nts_tci_invoice_capture_ec.js'), 'utf8');
  if (opts.patch) src = opts.patch(src);
  const ctx = vm.createContext(Object.assign({ Math, String, Number, Array, Error, RegExp, Date, JSON }, g));
  vm.runInContext(src, ctx);
  const email = {
    getSubject: () => opts.subject === undefined ? 'FW: ' + SUBJECT : opts.subject,
    getFrom: () => ({ getEmail: () => opts.from || 'ShopAP@nussbaum.com', getName: () => 'Shop Accounts Payable' }),
    getTextBody: () => opts.body === undefined ? FWD_BODY : opts.body,
    getHtmlBody: () => '',
    getAttachments: () => (opts.attachments || [{ name: 'F18101923701.pdf', type: 'PDF', value: PDF64 }]).map(a => ({ getName: () => a.name, getType: () => a.type, getValue: () => a.value }))
  };
  ctx.process(email);
  return st;
}

{
  const st = capture();
  check('forwarded TCI email: one PDF saved', st.saved.length === 1, st.saved.length);
  const f = st.saved[0] || {};
  check('saved in the pending folder (by External ID)', f.folder === 777);
  check('name has the stand-in order #', f.name === 'TCI-F181019237-01__F18101923701.pdf', f.name);
  check('description', f.description === 'NTSINV|PENDING|ORDER=TCI-F181019237-01|INV=F181019237:01|BY=TCI email', f.description);
  check('content passed through as given', f.value === PDF64 && f.type === 'PDF');
  check('logged', st.logs.some(l => l.title === 'tci invoice captured' && /F181019237:01/.test(l.details)));
}
{
  const st = capture({ from: 'autosend@truckcentersinc.com', subject: SUBJECT, body: 'Attached is your invoice.' });
  check('redirected straight from TCI: saved', st.saved.length === 1);
}
{
  const st = capture({ attachments: [{ name: 'image001.png', type: 'PNGIMAGE', value: 'iVBOR' }, { name: 'F18101923701.pdf', type: 'PDF', value: PDF64 }, { name: 'F18101923702.PDF', type: 'MISCBINARY', value: PDF64 }] });
  check('logos skipped, every PDF saved', st.saved.length === 2 && st.saved.every(f => /\.pdf$/i.test(f.name)));
}
{
  const st = capture({ from: 'someone@example.com' });
  check('other sender ignored', st.saved.length === 0 && st.logs.some(l => l.title === 'tci email ignored' && /ALLOWED_SENDERS/.test(l.details)));
}
{
  const sb = capture({ from: 'Wyatt.Gerber@nussbaum.com', env: 'SANDBOX' });
  check('sandbox: test sender accepted', sb.saved.length === 1);
  const pr = capture({ from: 'wyatt.gerber@nussbaum.com', env: 'PRODUCTION' });
  check('production: test sender still refused', pr.saved.length === 0 && pr.logs.some(l => /ALLOWED_SENDERS/.test(l.details)));
}
{
  const st = capture({ body: 'Please see attached.' });
  check('Shop AP email without TCI in it ignored', st.saved.length === 0 && st.logs.some(l => /No mention of truckcentersinc.com/.test(l.details)));
}
{
  const st = capture({ subject: 'FW: Statement for November' });
  check('not a TCI invoice subject: ignored', st.saved.length === 0 && st.logs.some(l => /Not a TCI invoice subject/.test(l.details)));
}
{
  const st = capture({ attachments: [] });
  check('no PDF: logged as an error', st.saved.length === 0 && st.logs.some(l => l.title === 'tci email has no pdf'));
}
{
  const st = capture({ existingNames: ['TCI-F181019237-01__F18101923701.pdf', 'TCI-F181019237-01__F18101923701 (2).pdf'] });
  check('name taken: (3)', st.saved[0] && st.saved[0].name === 'TCI-F181019237-01__F18101923701 (3).pdf', st.saved[0] && st.saved[0].name);
}
{
  const st = capture({ extThrows: true });
  check('External ID search refused: found by path', st.saved[0] && st.saved[0].folder === 3);
}
{
  const st = capture({ noExt: true, noPath: true });
  check('no folder: error logged, nothing saved', st.saved.length === 0 && st.logs.some(l => l.title === 'tci invoice capture failed' && /PENDING_FOLDER_PATH/.test(l.details)));
  check('no folder, no alert sender set: no email', st.sent.length === 0);
}
{
  const st = capture({ submitThrows: true, patch: s => s.replace("var ALERT_FROM_EMPLOYEE_EMAIL = '';", "var ALERT_FROM_EMPLOYEE_EMAIL = 'ap.automation@nussbaum.com';") });
  const m = st.sent[0] || {};
  check('save failed: alert emailed with the PDF', st.sent.length === 1 && m.to === 'shopap@nussbaum.com' && m.author === 5 && m.files && m.files.length === 1 && m.files[0].value === PDF64, m);
  check('alert says which invoice', /F181019237:01/.test(m.subject) && /INSUFFICIENT_PERMISSION/.test(m.body));
}
{
  const st = capture({ submitThrows: true, noEmployee: true, patch: s => s.replace("var ALERT_FROM_EMPLOYEE_EMAIL = '';", "var ALERT_FROM_EMPLOYEE_EMAIL = 'nobody@nussbaum.com';") });
  check('alert sender not an employee: logged, no email', st.sent.length === 0 && st.logs.some(l => l.title === 'tci alert not sent'));
}
{
  const big = 'A'.repeat(14 * 1024 * 1024);
  const st = capture({ attachments: [{ name: 'huge.pdf', type: 'PDF', value: big }] });
  check('over 10 MB: refused', st.saved.length === 0 && st.logs.some(l => /over 10 MB/.test(l.details)));
}

// =====================================================================
// 2. Scheduled script (2.1)
// =====================================================================
function matcher(o) {
  o = o || {};
  const files = {};       // id -> { name, description, folder }
  (o.files || []).forEach(f => { files[f.id] = Object.assign({ folder: 777 }, f); });
  const bills = o.bills || [];
  const st = { logs: [], attached: [], gets: [], files, usage: o.usage || 10000 };
  function parse(d) { const p = String(d).split('|'); const r = { state: p[1] }; p.slice(2).forEach(x => { const i = x.indexOf('='); if (i > 0) r[x.slice(0, i).toLowerCase()] = x.slice(i + 1); }); return r; }
  const like = (s, pat) => new RegExp('^' + pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 's').test(s);
  const compact = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const modules = {
    'N/query': { runSuiteQL({ query: q, params }) {
      let rows = [];
      if (/^SELECT id, description FROM file WHERE description LIKE \? AND description LIKE \? ORDER BY id/.test(q)) {
        rows = Object.keys(files).map(Number).sort((a, b) => a - b).filter(id => like(files[id].description, params[0]) && like(files[id].description, params[1])).map(id => ({ id, description: files[id].description }));
      } else if (/FROM file WHERE description LIKE \? AND id < \?/.test(q)) {
        rows = Object.keys(files).map(Number).filter(id => id < params[1] && like(files[id].description, params[0])).map(id => ({ id, description: files[id].description }));
      } else if (/FROM file WHERE description LIKE \? AND id <> \?/.test(q)) {
        rows = Object.keys(files).map(Number).filter(id => id !== params[1] && like(files[id].description, params[0])).map(id => ({ id, description: files[id].description }));
      } else if (/REGEXP_REPLACE/.test(q)) {
        st.invQuery = q;
        rows = bills.filter(b => b.refs.some(r => compact(r) === params[0])).map(b => ({ id: b.id, tranid: b.tranid }));
      } else if (/UPPER\(t\.tranid\) = \?/.test(q)) {
        rows = bills.filter(b => b.tranid.toUpperCase() === params[0]).map(b => ({ id: b.id, tranid: b.tranid, ref0: b.refs[0] || null, ref1: b.refs[1] || null }));
      } else if (/SELECT id FROM file WHERE folder = \? AND name = \?/.test(q)) {
        rows = Object.keys(files).filter(id => files[id].name === params[1]).map(id => ({ id }));
      } else throw new Error('unexpected query ' + q);
      return { asMappedResults: () => rows };
    } },
    'N/record': { Type: { VENDOR_BILL: 'vendorbill' }, attach(x) { if (o.attachThrows) throw new Error('no permission'); st.attached.push({ file: x.record.id, bill: x.to.id }); } },
    'N/file': { load({ id }) { const f = files[id]; return { id, name: f.name, folder: f.folder, description: f.description, save() { files[id].name = this.name; files[id].description = this.description; return id; } }; } },
    'N/runtime': { getCurrentScript: () => ({ getRemainingUsage: () => st.usage }) },
    'N/log': { audit: (x) => st.logs.push(x), error: (x) => st.logs.push(Object.assign({ error: true }, x)), debug: () => {} }
  };
  const mod = load(path.join(DIR, 'nts_tci_invoice_match_ss.js'), { modules }, o.patch);
  mod.execute();
  st.desc = id => files[id].description;
  st.parse = id => parse(files[id].description);
  return st;
}
const waiting = (id, inv) => ({ id, name: 'TCI-' + inv.replace(/:/g, '-') + '__' + inv.replace(/:/g, '') + '.pdf',
  description: 'NTSINV|PENDING|ORDER=TCI-' + inv.replace(/:/g, '-') + '|INV=' + inv + '|BY=TCI email' });

{
  const st = matcher({ files: [waiting(101, 'F181019237:01')], bills: [{ id: 2601, tranid: 'EPO-00020820', refs: ['F181019237:01'] }] });
  check('bill already there: attached by invoice #', st.attached.length === 1 && st.attached[0].bill === 2601);
  const d = st.parse(101);
  check('marked matched, order # becomes the bill\'s', d.state === 'MATCHED' && d.order === 'EPO-00020820' && d.bill === '2601' && d.inv === 'F181019237:01' && /^\d{4}-\d\d-\d\d$/.test(d.at), st.desc(101));
  check('looks in Invoice # (TMT), last 365 days', /custbody_tmt_invoice_number/.test(st.invQuery) && /t\.trandate >= SYSDATE - 365/.test(st.invQuery));
}
{
  const st = matcher({ files: [waiting(101, 'F181019237:01')], bills: [{ id: 2601, tranid: 'EPO-1', refs: ['F18101923701'] }] });
  check('invoice # compared without punctuation', st.attached.length === 1);
}
{
  const st = matcher({ files: [waiting(101, 'F181019237:01'), waiting(102, 'F181019237:01')] });
  check('second copy of an invoice: DUPLICATE', st.parse(102).state === 'DUPLICATE' && st.parse(101).state === 'PENDING');
}
{
  const st = matcher({ files: [waiting(103, 'F181019239:01')], bills: [{ id: 2603, tranid: 'EPO-2', refs: ['F181019238:01'] }] });
  check('no bill with that invoice # yet: keeps waiting', st.attached.length === 0 && st.desc(103) === waiting(103, 'F181019239:01').description);
}
{
  const st = matcher({ files: [waiting(108, 'F181019237:01')], bills: [{ id: 2608, tranid: 'A', refs: ['F181019237:01'] }, { id: 2609, tranid: 'B', refs: ['F181019237-01'] }] });
  check('invoice # on two bills: needs review, not attached', st.attached.length === 0 && st.logs.some(l => l.title === 'tci invoice needs review'));
}
{
  const st = matcher({ files: [waiting(112, 'F181019237:01')], bills: [{ id: 2610, tranid: 'EPO-3', refs: ['F181019237:01'] }], attachThrows: true });
  check('attach fails: stays waiting, logged', st.parse(112).state === 'PENDING' && st.logs.some(l => l.error && l.title === 'tci match failed'));
}
{
  const st = matcher({ files: [waiting(113, 'F1:01'), waiting(114, 'F2:01')], usage: 100 });
  check('low governance: stops, logged', st.logs.some(l => l.title === 'tci match stopped early'));
}
{
  const plain = { id: 115, name: 'EPO-1__x.pdf', description: 'NTSINV|PENDING|ORDER=EPO-1|BY=Someone' };
  const st = matcher({ files: [plain], bills: [{ id: 2611, tranid: 'EPO-1', refs: [] }] });
  check('ordinary uploads are not touched by this script', st.attached.length === 0 && st.desc(115) === plain.description);
}

// =====================================================================
// 3. The bill-save script: TCI PDFs by invoice #, never by order #
// =====================================================================
function billSave(o) {
  const docs = o.docs, attached = [], saved = {}, logs = [], queries = [];
  const like = (str, pat) => new RegExp('^' + pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 's').test(str);
  const modules = {
    'N/query': { runSuiteQL: ({ query: q, params }) => {
      queries.push(q);
      let rows = [];
      if (/FROM file WHERE description LIKE \? AND description LIKE \?/.test(q)) rows = docs.filter(d => like(d.description, params[0]) && like(d.description, params[1]));
      else if (/FROM file WHERE description LIKE \?/.test(q)) rows = docs.filter(d => like(d.description, params[0]));
      else if (/REGEXP_REPLACE/.test(q)) rows = (o.otherBills || []).filter(b => b.inv.replace(/[^A-Z0-9]/g, '') === params[1] && b.id !== params[0]);
      else if (/UPPER\(tranid\) = \?/.test(q)) rows = [];
      else if (/^SELECT tranid FROM transaction WHERE id = \?/.test(q)) rows = [{ tranid: 'EPO-00020713' }];
      return { asMappedResults: () => rows };
    } },
    'N/record': { Type: { VENDOR_BILL: 'vendorbill' }, attach: x => attached.push(x.record.id) },
    'N/file': { load: ({ id }) => ({ id, description: '', save() { saved[id] = this.description; } }) },
    'N/log': { audit: x => logs.push(x), error: x => logs.push(x), debug: x => logs.push(x) }
  };
  const ue = load(path.join(DIR, 'nts_vendor_doc_match_ue.js'), { modules });
  const vals = { tranid: o.tranid || 'EPO-00020820', custbody_tmt_invoice_number: o.inv };
  const oldVals = { tranid: o.oldTranid || vals.tranid, custbody_tmt_invoice_number: o.oldInv };
  const xedit = o.type === 'xedit';
  const newVals = xedit ? (o.changed || {}) : vals;   // an inline edit only carries the fields that changed
  ue.afterSubmit({ type: o.type || 'create', UserEventType: { CREATE: 'create', EDIT: 'edit', XEDIT: 'xedit' },
    newRecord: { id: 3001, getValue: ({ fieldId }) => newVals[fieldId], getFields: () => Object.keys(newVals) },
    oldRecord: { getValue: ({ fieldId }) => oldVals[fieldId] } });
  return { attached, saved, logs, queries };
}
const TCI_DOCS = [
  { id: 201, description: 'NTSINV|PENDING|ORDER=TCI-F181019537-01|INV=F181019537:01|BY=TCI email' },
  { id: 202, description: 'NTSINV|PENDING|ORDER=TCI-F181019538-01|INV=F181019538:01|BY=TCI email' },
  { id: 203, description: 'NTSINV|PENDING|ORDER=EPO-00020820|BY=Some Person' }
];
{
  const r = billSave({ docs: TCI_DOCS, inv: 'F181019537:01' });
  check('TMT bill saved: its TCI PDF attached at once (plus the ordinary upload for its order #)', JSON.stringify(r.attached.sort()) === '[201,203]', r.attached);
  check('...TCI PDF marked matched with the bill\'s order #', /^NTSINV\|MATCHED\|ORDER=EPO-00020820\|INV=F181019537:01\|BY=TCI email\|BILL=3001\|AT=\d{4}-\d\d-\d\d$/.test(r.saved[201] || ''), r.saved[201]);
  check('...the other TCI invoice stays waiting', r.attached.indexOf(202) < 0);
}
{
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), inv: 'f18101953701' });
  check('invoice # compared without punctuation or case', JSON.stringify(r.attached) === '[201]', r.attached);
}
{
  const r = billSave({ docs: [{ id: 204, description: 'NTSINV|PENDING|ORDER=EPO-00020820|INV=F181019999:01|BY=TCI email' }], inv: '' });
  check('TCI PDF never attached by order # alone', r.attached.length === 0);
}
{
  const r = billSave({ docs: TCI_DOCS, inv: 'F181019537:01', type: 'edit', oldInv: 'F181019537:01' });
  check('edit without a new invoice # (or order #): nothing to do', r.attached.length === 0);
}
{
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), inv: 'F181019537:01', type: 'edit', oldInv: '' });
  check('invoice # added on an edit: attached', JSON.stringify(r.attached) === '[201]', r.attached);
}
{
  // Invoice # (TMT) typed straight into the field on the bill's view page (inline edit).
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), type: 'xedit', changed: { custbody_tmt_invoice_number: 'F181019537:01' }, oldInv: '' });
  check('inline edit of Invoice # (TMT): attached', JSON.stringify(r.attached) === '[201]', r.attached);
  check('...with the bill\'s PO # read from the bill', /^NTSINV\|MATCHED\|ORDER=EPO-00020713\|INV=F181019537:01\|/.test(r.saved[201] || ''), r.saved[201]);
}
{
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), type: 'xedit', changed: { memo: 'x' }, oldInv: 'F181019537:01' });
  check('inline edit of another field: nothing to do', r.attached.length === 0);
}
{
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), inv: 'F181019537:01', type: 'edit', oldInv: '' });
  const run = r.logs.find(l => l.title === 'vendor doc match run') || {};
  check('every save writes a debug line with the invoice # before and after', /^Bill 3001 edit: PO # EPO-00020820, invoice # "" -> "F181019537:01"$/.test(run.details || ''), run.details);
}
{
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), inv: 'F181019999:01' });
  check('no PDF waiting for that invoice #: says so in the debug log', r.attached.length === 0 && r.logs.some(l => l.title === 'vendor doc invoice check'));
}
{
  const r = billSave({ docs: TCI_DOCS.slice(0, 2), inv: 'F181019537:01', otherBills: [{ id: 3002, inv: 'F181019537:01' }] });
  check('invoice # also on another bill: left for a person', r.attached.length === 0 && r.logs.some(l => l.title === 'vendor doc invoice skipped'));
}

// =====================================================================
// 4. The lookup's Missing Invoices tab
// =====================================================================
{
  const secret = /var COOKIE_SECRET = '([^']*)';/.exec(fs.readFileSync(path.join(DIR, 'nts_vendor_doc_lookup_sl.js'), 'utf8'))[1];
  const docs = [
    { id: 301, name: 'TCI-F181019237-01__F18101923701.pdf', createddate: '12/08/2026', description: 'NTSINV|PENDING|ORDER=TCI-F181019237-01|INV=F181019237:01|BY=TCI email' },
    { id: 302, name: 'EPO-00012345__x.pdf', createddate: '12/08/2026', description: 'NTSINV|PENDING|ORDER=EPO-00012345|INV=F181019239:01|BY=TCI email' }
  ];
  const e = makeEnv({ cookieSecret: secret, docs });
  const m = load(path.join(DIR, 'nts_vendor_doc_lookup_sl.js'), e);
  const q = request(m, e, { tab: 'queue' }).body;
  check('queue: a TCI PDF is not attached on visit by its order #', e.attached.length === 0, e.attached);
  check('queue: TCI PDF says it attaches when TMT sends the bill', /TCI invoice F181019237:01: attaches when TMT sends the bill\./.test(q));
  check('queue: no doubled full stop', !/\.\. TCI/.test(q));
  const s = request(m, e, { s: 'F181019237' }).body;
  check('search finds a TCI PDF by its invoice #', s.indexOf('TCI-F181019237-01__F18101923701.pdf') > 0);
}

console.log('tci checks: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
