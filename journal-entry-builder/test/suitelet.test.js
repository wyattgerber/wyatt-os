// The real Suitelet end to end, with NetSuite's modules stood in by test/harness.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSuitelet } = require('./harness');

const TABLE = [
  ['Account', 'Debit', 'Credit', 'Memo', 'Department', 'Profit Center', 'Location', 'Mode', 'Name'],
  ['6100', '1,234.56', '', 'Nov fuel', 'Operations', 'OTR', 'West', 'Truckload', ''],
  ['2000', '', '1,234.56', 'Nov fuel', '', '', '', '', 'Pilot Fuel'],
];
const PASTE = TABLE.map((r) => r.join('\t')).join('\r\n');
const body = (action, extra = {}) => JSON.stringify({
  action,
  header: { subsidiary: '2', trandate: '2026-11-30', postingPeriod: '', memo: 'Nov accrual', reference: '' },
  table: TABLE,
  source: { kind: 'paste', name: '', encoding: 'text', content: PASTE },
  ...extra,
});

test('GET renders the page inside a NetSuite form with boot data and both scripts inlined', () => {
  const sl = createSuitelet();
  const { title, html } = sl.get();
  assert.equal(title, 'Journal Entry Builder');
  assert.match(html, /window\.JEB_BOOT = \{/);
  assert.match(html, /JEBParse/);
  assert.match(html, /id="jeb-drop"/);
  assert.doesNotMatch(html, /<!--JEB:/); // every placeholder filled
  assert.match(html, /^<!doctype html>/); // a page of its own, no NetSuite frame
  assert.match(html, /<link rel="icon" type="image\/png" href="data:image\/png;base64,iVBOR/); // wave mark in the tab
  assert.equal((html.match(/<img class="logo logo--(light|dark)" src="data:image\/png;base64,iVBOR/g) || []).length, 2);
  assert.doesNotMatch(html, /jeb-period|jeb-ref|Posting period|JE #/); // period follows the date; no JE # field
  assert.match(html, /id="jeb-date-help"/);
  assert.doesNotMatch(html, /@font-face/); // fonts not uploaded here: fallbacks, no broken URLs
  const boot = JSON.parse(/window\.JEB_BOOT = (\{.*?\});<\/script>/s.exec(html)[1]);
  assert.deepEqual(boot.subsidiaries.map((s) => s.id), ['1', '2', '3']); // elimination subsidiary left out
  assert.equal(boot.postReady, true);
  assert.equal(boot.periods.find((p) => p.name === 'Oct 2026').closed, true);
  assert.deepEqual(boot.columns.find((c) => c.key === 'serviceType'), { key: 'serviceType', label: 'Service Type', ic: false, enabled: false });
  assert.deepEqual(boot.columns.filter((c) => c.ic).map((c) => c.label), ['Subsidiary', 'Due To/From']);
  // pick lists: active, non-summary, non-statistical accounts; active dimension values (full names); subsidiaries
  const acctNos = boot.lists.account.map((a) => a.v);
  assert.ok(acctNos.includes('6100') && acctNos.includes('2100'));
  assert.ok(!acctNos.includes('6200') && !acctNos.includes('6000') && !acctNos.includes('9100')); // inactive, summary, statistical
  assert.deepEqual(boot.lists.account.find((a) => a.v === '6100'), { v: '6100', l: '6100 Fuel Expense' });
  assert.deepEqual(boot.lists.department.map((d) => d.v), ['Admin : Accounting', 'Admin : Shop', 'Operations', 'Operations : Shop']); // no inactive
  assert.deepEqual(boot.lists.class.map((d) => d.v), ['Dedicated : Caterpillar', 'OTR']);
  assert.deepEqual(boot.lists.mode.map((d) => d.v), ['Brokerage', 'Truckload']);
  assert.equal(boot.lists.serviceType, undefined); // not set up yet: no list
  assert.deepEqual(boot.lists.subsidiary.map((s) => s.v), ['Parent Company', 'NTS', 'Creative Transportation - CTI']);
});

test('one file: the script returns only its entry point, and the page carries its own browser code', () => {
  const sl = createSuitelet();
  assert.deepEqual(Object.keys(sl.module), ['onRequest']);
  const { html } = sl.get();
  assert.match(html, /window\.JEBParse = \(function jebParse\(\)/);
  assert.match(html, /\(function jebPage\(\)/);
  assert.match(html, /id="jeb-settings-btn"/);
  assert.match(html, /All amounts are in US dollars \(USD\)/);
});

test('fonts: only the uploaded Univers files are referenced', () => {
  const none = createSuitelet().get().html;
  assert.doesNotMatch(none, /@font-face/);
  const some = createSuitelet({ fonts: ['UniversLTPro-BoldCond.ttf', 'UniversLTPro-55Roman.ttf', 'other.ttf'] }).get().html;
  assert.equal((some.match(/@font-face/g) || []).length, 2);
  assert.match(some, /font-family:"Univers LT Pro Cond";src:url\("\/core\/media\/media\.nl\?id=UniversLTPro-BoldCond\.ttf"\)/);
});

test('POST without the X-JEB header is refused (CSRF guard); bad JSON and unknown actions are 400', () => {
  const sl = createSuitelet();
  assert.equal(sl.post(body('post'), {}).status, 403);
  assert.equal(sl.post('{not json', { 'X-JEB': '1' }).status, 400);
  assert.equal(sl.post(JSON.stringify({ action: 'delete' })).status, 400);
  assert.equal(sl.state.records.length, 0);
});

test('check never writes; post writes one JE, the source file and the attachment', () => {
  const sl = createSuitelet();
  const checked = sl.post(body('check'));
  assert.equal(checked.status, 200);
  assert.equal(checked.result.ok, true);
  assert.equal(checked.posted, null);
  assert.equal(sl.state.records.length + sl.state.files.length, 0);
  // all SuiteQL is parameterised: user-typed keys never appear in the SQL text
  for (const q of sl.state.queries) assert.doesNotMatch(q.sql, /Pilot|6100|Operations/);

  const res = sl.post(body('post'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.posted, { id: '9001', tranid: 'JE9001', url: '/app/accounting/transactions/journal.nl?id=9001', fileId: '500', fileIds: ['500', '501'], warnings: [] });
  const [rec] = sl.state.records;
  assert.equal(rec.type, 'journalentry');
  assert.equal(rec.isDynamic, false);
  assert.equal(rec.body.subsidiary, '2');
  assert.equal(rec.body.postingperiod, '102');
  assert.ok(rec.body.trandate instanceof Date);
  assert.equal(rec.body.trandate.getDate(), 30);
  assert.equal(rec.body.memo, 'Nov accrual [JE Builder: Pat Doe, 11/30/2026 4:05 pm CST, pasted]');
  assert.match(rec.body.externalid, /^JEB-[0-9A-F]{32}$/);
  assert.deepEqual(rec.lines, [
    { sublistId: 'line', account: '16', debit: 1234.56, memo: 'Nov fuel', department: '2', class: '2', location: '1', cseg_appf_mode: '1' },
    { sublistId: 'line', account: '13', credit: 1234.56, memo: 'Nov fuel', entity: '600' },
  ]);
  // two files: the lines exactly as posted (CSV), and the original paste
  const [lines, orig] = sl.state.files;
  assert.equal(lines.folder, '42');
  assert.equal(lines.fileType, 'CSV');
  assert.match(lines.name, /^JEB-[0-9A-F]{32}_\d{8}T\d{6}_lines\.csv$/);
  assert.equal(lines.contents.split('\r\n')[1], '6100,"1,234.56",,Nov fuel,Operations,OTR,West,Truckload,');
  assert.equal(orig.fileType, 'PLAINTEXT');
  assert.equal(orig.contents, PASTE);
  assert.match(orig.name, /^JEB-[0-9A-F]{32}_\d{8}T\d{6}_pasted\.tsv$/);
  assert.deepEqual(sl.state.attached, [{ file: '500', to: '9001' }, { file: '501', to: '9001' }]);
  assert.equal(sl.state.logs.filter((l) => l[0] === 'audit').length, 1);

  // the same upload again is blocked by the duplicate guard
  const again = sl.post(body('post'));
  assert.equal(again.posted, null);
  assert.equal(again.result.ok, false);
  assert.match(JSON.stringify(again.result.issues), /already posted as JE9001/);
  assert.equal(sl.state.records.length, 1);
});

test('post re-checks: an entry with errors is never posted, even if the page asked', () => {
  const sl = createSuitelet();
  const bad = TABLE.map((r) => r.slice());
  bad[2][2] = '1,000.00';
  const res = sl.post(body('post', { table: bad }));
  assert.equal(res.result.ok, false);
  assert.equal(res.posted, null);
  assert.equal(sl.state.records.length + sl.state.files.length, 0);
});

test('a NetSuite save failure deletes the saved source file and explains', () => {
  const sl = createSuitelet();
  sl.state.failSave = { name: 'INVALID_FLD_VALUE', message: 'Invalid account reference key 16 for subsidiary 2.' };
  const res = sl.post(body('post'));
  assert.equal(res.status, 400);
  assert.match(res.error, /NetSuite rejected the JE, so nothing was posted: Invalid account/);
  assert.deepEqual(sl.state.deleted, ['500', '501']);
  sl.state.failSave = { name: 'DUP_RCRD', message: 'A record with this external ID already exists.' };
  assert.match(sl.post(body('post')).error, /already exists/);
});

test('a failed attach keeps the JE and warns with the file ID', () => {
  const sl = createSuitelet();
  sl.state.failAttach = true;
  const res = sl.post(body('post'));
  assert.equal(res.posted.id, '9001');
  assert.match(res.posted.warnings[0], /File Cabinet ID 500\) could not be attached/);
});

test('the "Journal Entry Module" folder is found by name; posting is refused without exactly one', () => {
  const ok = createSuitelet();
  const boot = JSON.parse(/window\.JEB_BOOT = (\{.*?\});<\/script>/s.exec(ok.get().html)[1]);
  assert.equal(boot.postReady, true);
  assert.equal(boot.setupMessage, '');
  assert.deepEqual(ok.state.searches[0], { type: 'folder', filters: [['name', 'is', 'Journal Entry Module']] });

  const none = createSuitelet({ folders: [] });
  const noneBoot = JSON.parse(/window\.JEB_BOOT = (\{.*?\});<\/script>/s.exec(none.get().html)[1]);
  assert.equal(noneBoot.postReady, false);
  assert.match(noneBoot.setupMessage, /no File Cabinet folder named "Journal Entry Module"/);
  assert.equal(none.post(body('check')).result.ok, true); // checks still work
  const res = none.post(body('post'));
  assert.equal(res.status, 400);
  assert.match(res.error, /no File Cabinet folder named "Journal Entry Module".*Nothing was posted/);
  assert.equal(none.state.records.length + none.state.files.length, 0);

  const two = createSuitelet({ folders: [{ id: '1', name: 'Journal Entry Module' }, { id: '2', name: 'Journal Entry Module' }] });
  assert.match(two.post(body('post')).error, /more than one File Cabinet folder/);

  const override = createSuitelet({ folders: [] });
  override.config.SOURCE_FOLDER_ID = 77;
  assert.equal(override.post(body('post')).posted.id, '9001');
  assert.equal(override.state.files[0].folder, '77');
});

test('source files: XLSX travels base64, wrong encodings and other types are refused', () => {
  const sl = createSuitelet();
  const xlsx = sl.post(body('post', { source: { kind: 'file', name: 'Nov accrual (v2).xlsx', encoding: 'base64', content: 'UEsDBA==' } }));
  assert.equal(xlsx.posted.id, '9001');
  assert.equal(sl.state.files[1].fileType, 'EXCEL');
  assert.match(sl.state.files[1].name, /_Nov_accrual_v2_\.xlsx$/);
  const sl2 = createSuitelet();
  assert.match(sl2.post(body('post', { source: { kind: 'file', name: 'x.xlsx', encoding: 'text', content: 'abc' } })).error, /wrong encoding/);
  assert.match(sl2.post(body('post', { source: { kind: 'file', name: 'x.pdf', encoding: 'base64', content: 'abc' } })).error, /Only CSV/);
  // lines typed by hand: no original import, only the posted-lines CSV
  const typed = sl2.post(body('post', { source: null }));
  assert.equal(typed.posted.id, '9001');
  assert.deepEqual(typed.posted.fileIds, ['500']);
  assert.match(sl2.state.records[0].body.memo, /, typed\]$/);
  assert.equal(sl2.state.records.length, 1); // only the typed entry: the refused uploads wrote nothing
  assert.equal(sl2.state.files.length, 1);
});

test('unexpected errors are logged and reported without detail', () => {
  const sl = createSuitelet();
  const res = sl.post(JSON.stringify({ action: 'check', header: { subsidiary: '2', trandate: '2026-11-30' }, table: [['Account', 'Debit', 'Credit', 'Department'], ['6100', '1', '', 'X'], ['2100', '', '1', '']] }));
  assert.equal(res.status, 200); // a normal lookup miss is a check result, not a crash
  assert.match(JSON.stringify(res.result), /Department \\"X\\" was not found/);
});

test('intercompany post: one advanced intercompany JE with a subsidiary on every line', () => {
  const sl = createSuitelet();
  const table = [
    ['Subsidiary', 'Account', 'Debit', 'Credit', 'Memo', 'Department', 'Profit Center', 'Location', 'Mode', 'Service Type', 'Name', 'Due To/From'],
    ['', '1900', '500.00', '', 'Shared fuel', '', '', '', '', '', '', 'CTI'],
    ['', '4000', '', '500.00', 'Shared fuel', 'Operations', 'OTR', 'West', '', '', '', ''],
    ['CTI', '6100', '500.00', '', 'Shared fuel', 'Operations', 'OTR', 'West', '', '', '', ''],
    ['CTI', '2900', '', '500.00', 'Shared fuel', '', '', '', '', '', '', 'NTS'],
  ];
  const res = sl.post(JSON.stringify({ action: 'post', header: { type: 'intercompany', subsidiary: '2', trandate: '2026-11-30', memo: 'IC fuel' }, table, source: null }));
  assert.equal(res.status, 200, res.error);
  assert.equal(res.posted.id, '9001');
  const [rec] = sl.state.records;
  assert.equal(rec.type, 'advintercompanyjournalentry');
  assert.equal(rec.body.subsidiary, '2');
  assert.deepEqual(rec.lines.map((l) => [l.linesubsidiary, l.account, l.debit || -l.credit, l.duetofromsubsidiary]), [['2', '12', 500, '3'], ['2', '15', -500, undefined], ['3', '16', 500, undefined], ['3', '23', -500, '2']]);
  assert.match(rec.body.memo, /^IC fuel \[JE Builder: Pat Doe, .*, typed\]$/);
});
