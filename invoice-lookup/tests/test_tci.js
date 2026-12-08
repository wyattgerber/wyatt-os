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
      if (/^SELECT id, name, description FROM file WHERE description LIKE \? AND description LIKE \? ORDER BY id/.test(q)) {
        rows = Object.keys(files).map(Number).sort((a, b) => a - b).filter(id => like(files[id].description, params[0]) && like(files[id].description, params[1])).map(id => ({ id, name: files[id].name, description: files[id].description }));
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
    'N/https': {
      createSecureString({ input }) { return { secure: input }; },
      get(x) { st.gets.push(x); if (!o.api) throw new Error('no api'); return o.api(x); }
    },
    'N/runtime': { getCurrentScript: () => ({ getRemainingUsage: () => st.usage }) },
    'N/log': { audit: (x) => st.logs.push(x), error: (x) => st.logs.push(Object.assign({ error: true }, x)), debug: () => {} }
  };
  const mod = load(path.join(DIR, 'nts_tci_invoice_match_ss.js'), { modules }, o.patch);
  mod.execute();
  st.desc = id => files[id].description;
  st.parse = id => parse(files[id].description);
  return st;
}
const LOOKUP_ON = s => s.replace("var TMT_LOOKUP_URL = '';", "var TMT_LOOKUP_URL = 'https://api.example/tmt/VendorInvoice?$filter=InvoiceNumber eq \\'{invoice}\\'';");
const waiting = (id, inv, order) => ({ id, name: (order || 'TCI-' + inv.replace(/:/g, '-')) + '__' + inv.replace(/:/g, '') + '.pdf',
  description: 'NTSINV|PENDING|ORDER=' + (order || 'TCI-' + inv.replace(/:/g, '-')) + '|INV=' + inv + '|BY=TCI email' });

{
  const st = matcher({ files: [waiting(101, 'F181019237:01')], bills: [{ id: 2601, tranid: 'ERO-00006626', refs: ['F18101923701'] }] });
  check('by invoice #: attached (F181019237:01 = F18101923701)', st.attached.length === 1 && st.attached[0].bill === 2601);
  const d = st.parse(101);
  check('by invoice #: marked matched with the bill\'s order #', d.state === 'MATCHED' && d.order === 'ERO-00006626' && d.bill === '2601' && d.inv === 'F181019237:01' && /^\d{4}-\d\d-\d\d$/.test(d.at), st.desc(101));
  check('by invoice #: bills limited to the last 365 days', /t\.trandate >= SYSDATE - 365/.test(st.invQuery));
  check('lookup off: TMT not asked', st.gets.length === 0);
}
{
  const st = matcher({ files: [waiting(101, 'F181019237:01'), waiting(102, 'F181019237:01')] });
  check('second copy of an invoice: DUPLICATE', st.parse(102).state === 'DUPLICATE' && st.parse(101).state === 'PENDING');
}
{
  const st = matcher({ files: [waiting(101, 'F181019237:01')] });
  check('lookup off, no bill: keeps waiting', st.desc(101) === waiting(101, 'F181019237:01').description && st.attached.length === 0);
}
{
  const st = matcher({ patch: LOOKUP_ON, files: [waiting(103, 'F181019239:01')],
    bills: [{ id: 2603, tranid: 'ERO-00006604', refs: [] }],
    api: () => ({ code: 200, body: JSON.stringify({ value: [{ InvoiceNumber: 'F181019239:01', PoNumber: 'ero-00006604' }] }) }) });
  const g = st.gets[0] || {};
  check('lookup: asks TMT for the invoice', /InvoiceNumber eq 'F181019239%3A01'/.test(g.url), g.url);
  check('lookup: key from the API Secret, never in the file', g.headers && g.headers['X-API-Key'] && g.headers['X-API-Key'].secure === '{custsecret_nts_tmt_po_lookup}');
  check('lookup: PO found, file renamed, attached to the PO\'s bill', st.attached.length === 1 && st.attached[0].bill === 2603 && st.files[103].name === 'ERO-00006604__F18101923901.pdf', st.files[103].name);
  check('lookup: matched description', st.parse(103).state === 'MATCHED' && st.parse(103).order === 'ERO-00006604');
  check('lookup: logged', st.logs.some(l => l.title === 'tci po found'));
}
{
  // ERO-00006626 has two TCI invoices; one bill with no invoice # on it: cannot tell, both wait.
  const st = matcher({ patch: LOOKUP_ON, files: [waiting(104, 'F181019237:01'), waiting(105, 'F181019238:01')],
    bills: [{ id: 2604, tranid: 'ERO-00006626', refs: [] }],
    api: () => ({ code: 200, body: JSON.stringify({ value: [{ PoNumber: 'ERO-00006626' }] }) }) });
  check('two invoices on one PO, bill without invoice #: neither attached', st.attached.length === 0);
  check('...both now carry the PO #', st.parse(104).order === 'ERO-00006626' && st.parse(105).order === 'ERO-00006626' && st.parse(104).state === 'PENDING');
}
{
  const st = matcher({ patch: LOOKUP_ON, files: [waiting(106, 'F181019238:01')],
    bills: [{ id: 2605, tranid: 'ERO-00006626', refs: ['F18101923701'] }],
    api: () => ({ code: 200, body: JSON.stringify({ value: [{ PoNumber: 'ERO-00006626' }] }) }) });
  check('PO\'s bill carries a different invoice #: not attached', st.attached.length === 0 && st.parse(106).state === 'PENDING');
}
{
  const st = matcher({ files: [waiting(107, 'F181019238:01', 'ERO-00006626')], bills: [{ id: 2606, tranid: 'ERO-00006626', refs: [] }, { id: 2607, tranid: 'ERO-00006626', refs: [] }] });
  check('two bills share the PO: not attached', st.attached.length === 0);
}
{
  const st = matcher({ files: [waiting(108, 'F181019237:01')], bills: [{ id: 2608, tranid: 'A', refs: ['F181019237:01'] }, { id: 2609, tranid: 'B', refs: ['F181019237-01'] }] });
  check('invoice # on two bills: needs review, not attached', st.attached.length === 0 && st.logs.some(l => l.title === 'tci invoice needs review'));
}
{
  const st = matcher({ patch: LOOKUP_ON, files: [waiting(109, 'F181019239:01')], api: () => ({ code: 500, body: '' }) });
  check('TMT error: logged, file untouched', st.logs.some(l => l.error && l.title === 'tci match failed' && /answered 500/.test(l.details)) && st.desc(109) === waiting(109, 'F181019239:01').description);
}
{
  const st = matcher({ patch: LOOKUP_ON, files: [waiting(110, 'F181019239:01')], api: () => ({ code: 200, body: JSON.stringify({ value: [{ PoNumber: 'ERO-1' }, { PoNumber: 'ERO-2' }] }) }) });
  check('TMT gives two POs: left alone, logged', st.parse(110).order === 'TCI-F181019239-01' && st.logs.some(l => l.title === 'tci po lookup ambiguous'));
}
{
  const st = matcher({ patch: LOOKUP_ON, files: [waiting(111, 'F181019239:01')], api: () => ({ code: 200, body: JSON.stringify({ value: [] }) }) });
  check('TMT does not know it yet: keeps waiting', st.parse(111).order === 'TCI-F181019239-01' && st.parse(111).state === 'PENDING');
}
{
  const st = matcher({ files: [waiting(112, 'F181019237:01')], bills: [{ id: 2610, tranid: 'ERO-00006626', refs: ['F181019237:01'] }], attachThrows: true });
  check('attach fails: stays waiting', st.parse(112).state === 'PENDING' && st.logs.some(l => l.error));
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
// 3. The bill-save script leaves TCI PDFs alone
// =====================================================================
{
  const docs = [
    { id: 201, description: 'NTSINV|PENDING|ORDER=ERO-00006626|INV=F181019237:01|BY=TCI email' },
    { id: 202, description: 'NTSINV|PENDING|ORDER=ERO-00006626|BY=Some Person' }
  ];
  const attached = [];
  const modules = {
    'N/query': { runSuiteQL: ({ query: q }) => ({ asMappedResults: () => /FROM file/.test(q) ? docs : [] }) },
    'N/record': { Type: { VENDOR_BILL: 'vendorbill' }, attach: x => attached.push(x.record.id) },
    'N/file': { load: ({ id }) => ({ id, save() {} }) },
    'N/log': { audit() {}, error() {}, debug() {} }
  };
  const ue = load(path.join(DIR, 'nts_vendor_doc_match_ue.js'), { modules });
  const ctx = { type: 'create', UserEventType: { CREATE: 'create', EDIT: 'edit' }, newRecord: { id: 3001, getValue: () => 'ERO-00006626' } };
  ue.afterSubmit(ctx);
  check('bill save: ordinary PDF attached, TCI PDF left for the scheduled script', JSON.stringify(attached) === '[202]', attached);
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
  check('queue: TCI PDF with its bill is not attached on visit', e.attached.length === 0, e.attached);
  check('queue: says it attaches by itself', /Invoice found\. It attaches within 15 minutes\. TCI invoice F181019239:01\./.test(q));
  check('queue: TCI PDF still waiting for its PO says so', /TCI invoice F181019237:01, PO # not known yet\./.test(q));
  const s = request(m, e, { s: 'F181019237' }).body;
  check('search finds a TCI PDF by its invoice #', s.indexOf('TCI-F181019237-01__F18101923701.pdf') > 0);
}

console.log('tci checks: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
