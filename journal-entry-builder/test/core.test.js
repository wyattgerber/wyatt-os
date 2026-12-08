const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createSuitelet } = require('./harness');
const { fixtureResolver } = require('./fixtures');

const { lib } = createSuitelet();
const core = lib.core;
const config = lib.CONFIG;
const hash = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

const HEAD = ['Account', 'Debit', 'Credit', 'Memo', 'Department', 'Profit Center', 'Location', 'Mode', 'Name'];
const GOOD = [
  HEAD,
  ['6100', '1,234.56', '', 'Nov fuel accrual', 'Operations', 'OTR', 'West', 'Truckload', ''],
  ['2100 Accrued Expenses', '', '1,234.56', 'Nov fuel accrual', '', '', '', '', ''],
];

function run(table, header = {}, opts = {}) {
  const body = { header: { subsidiary: '2', trandate: '2026-11-30', postingPeriod: '', memo: '', reference: '', ...header }, table, source: { kind: 'paste' } };
  const input = core.normalizeInput(body, config);
  const resolver = opts.resolver || fixtureResolver(opts.posted);
  return { result: core.checkEntry(input, resolver, { config, hash }), resolver };
}
const errorsOf = (r) => r.issues.concat(...r.lines.map((l) => l.issues)).filter((x) => x.level === 'error').map((x) => x.message);
const lineErrors = (r, row) => r.lines.find((l) => l.row === row).issues.filter((x) => x.level === 'error').map((x) => x.message);

test('parseAmount reads what Excel and CSVs contain, exactly, in cents', () => {
  const ok = { '1,234.56': 123456, '$1,234.56': 123456, '(1,234.56)': -123456, '-1234.5': -123450, '1234.56-': -123456, '0.1': 10, '.5': 50, '1234': 123400, '12.300': 1230, ' 7 ': 700, '$(5.00)': -500, '-$5': -500, 'USD 1,234.56': 123456, '1,234.56 USD': 123456, 'usd(5.00)': -500 };
  for (const [s, c] of Object.entries(ok)) assert.equal(core.parseAmount(s).cents, c, s);
  for (const s of ['', '-', ' ']) assert.equal(core.parseAmount(s).blank, true, JSON.stringify(s));
  for (const s of ['abc', '1.234', '12,34.00', '1e5', '1.2.3', '#REF!', '99999999999999']) assert.ok(core.parseAmount(s).error, s);
});

test('formatCents and accountKey', () => {
  assert.equal(core.formatCents(123456789), '1,234,567.89');
  assert.equal(core.formatCents(-5), '-0.05');
  assert.equal(core.formatCents(0), '0.00');
  assert.equal(core.accountKey('6100'), '6100');
  assert.equal(core.accountKey('6100 Fuel Expense'), '6100');
  assert.equal(core.accountKey('6100 - Fuel'), '6100');
  assert.equal(core.accountKey('6000 Operating : 6100 Fuel'), '6100');
  assert.equal(core.accountKey('  1040-A Cash'), '1040-A');
});

test('a clean paste passes, totals in cents, one lookup per kind', () => {
  const { result, resolver } = run(GOOD);
  assert.deepEqual(errorsOf(result), []);
  assert.equal(result.ok, true);
  assert.equal(result.totals.debit, '1,234.56');
  assert.equal(result.totals.creditCents, 123456);
  assert.equal(result.header.period.name, 'Nov 2026');
  assert.equal(result.header.subsidiary.name, 'Parent Company : NTS');
  assert.match(result.header.externalId, /^JEB-[0-9A-F]{32}$/);
  assert.deepEqual(result.lines[0].dims.class, { id: '2', name: 'OTR' });
  assert.equal(result.lines[1].account.id, '14');
  assert.equal(result.lines[0].row, 2);
  assert.deepEqual(resolver.calls, { accounts: 1, dimension: 4, entities: 0 });
});

test('the same lines hash to the same external ID however they arrived; any change gives a new one', () => {
  const a = run(GOOD).result.header.externalId;
  const reordered = [['Debit', 'Credit', 'Account', 'Memo', 'Dept', 'Class', 'Loc', 'Mode'], ['$1,234.56', '', '6100 Fuel', 'Nov fuel accrual', 'D200', 'OTR', 'West', 'Truckload'], ['', '1234.56', '2100', 'Nov fuel accrual', '', '', '', '']];
  assert.equal(run(reordered).result.header.externalId, a);
  assert.notEqual(run(GOOD, { trandate: '2026-11-29' }).result.header.externalId, a);
  assert.notEqual(run(GOOD, { subsidiary: '1' }).result.header.externalId, a);
});

test('duplicate guard: an external ID that already exists blocks posting', () => {
  const id = run(GOOD).result.header.externalId;
  const { result } = run(GOOD, {}, { posted: { [id]: { id: '9001', tranid: 'JE1234' } } });
  assert.equal(result.ok, false);
  assert.match(errorsOf(result).join(), /already posted as JE1234/);
  // a different header memo is still the same entry; a different line memo is not
  assert.equal(run(GOOD, { memo: 'other words' }).result.header.externalId, id);
  const t = GOOD.map((r) => r.slice());
  t[1][3] = 'Nov fuel accrual (2nd)';
  assert.notEqual(run(t).result.header.externalId, id);
  // a JE # or posting period sent by an old page is ignored
  assert.equal(run(GOOD, { reference: 'X', postingPeriod: '101' }).result.header.externalId, id);
});

test('out of balance is an error with the difference', () => {
  const t = GOOD.map((r) => r.slice());
  t[2][2] = '1,234.50';
  const { result } = run(t);
  assert.equal(result.ok, false);
  assert.match(errorsOf(result).join(), /difference 0\.06/);
  assert.equal(result.totals.difference, '0.06');
  assert.equal(result.header.externalId, undefined);
});

test('the posting period always follows the date; a closed or missing period flags the date', () => {
  const nov = run(GOOD, { trandate: '2026-11-30' }).result;
  assert.equal(nov.header.period.name, 'Nov 2026');
  const closed = run(GOOD, { trandate: '2026-10-15' }).result;
  assert.equal(closed.ok, false);
  const issue = closed.issues.find((x) => /Oct 2026 is closed/.test(x.message));
  assert.equal(issue.field, 'trandate'); // the page highlights the date field
  // 31 Dec is in both Dec 2026 and the Dec adjustment period: the monthly period wins
  assert.equal(run(GOOD, { trandate: '2026-12-31' }).result.header.period.name, 'Dec 2026');
  assert.match(errorsOf(run(GOOD, { trandate: '2027-02-01' }).result).join(), /No accounting period covers/);
  assert.match(errorsOf(run(GOOD, { trandate: '2026-02-30' }).result).join(), /is not a date/);
  assert.match(errorsOf(run(GOOD, { trandate: '' }).result).join(), /Enter the JE date/);
});

test('subsidiary must be chosen, active, and not an elimination subsidiary', () => {
  assert.match(errorsOf(run(GOOD, { subsidiary: '' }).result).join(), /Pick a subsidiary/);
  assert.match(errorsOf(run(GOOD, { subsidiary: '9' }).result).join(), /elimination subsidiary/);
  assert.match(errorsOf(run(GOOD, { subsidiary: '77' }).result).join(), /not found/);
});

test('account problems: missing, inactive, summary, statistical, ambiguous, wrong subsidiary', () => {
  const t = [HEAD,
    ['9999', '1', '', '', '', '', '', '', ''],
    ['6200', '1', '', '', 'Operations', 'OTR', 'West', '', ''],
    ['6000', '1', '', '', 'Operations', 'OTR', 'West', '', ''],
    ['9100', '1', '', '', '', '', '', '', ''],
    ['6300', '1', '', '', 'Operations', 'OTR', 'West', '', ''],
    ['1050', '', '5', '', '', '', '', '', ''],
  ];
  const { result } = run(t);
  assert.match(lineErrors(result, 2).join(), /Account 9999 was not found/);
  assert.match(lineErrors(result, 3).join(), /6200 is inactive/);
  assert.match(lineErrors(result, 4).join(), /summary account/);
  assert.match(lineErrors(result, 5).join(), /Statistical JE/);
  assert.match(lineErrors(result, 6).join(), /matches 2 accounts/);
  assert.match(lineErrors(result, 7).join(), /not available to NTS/);
  // 1050 belongs to CTI only; includechildren on the parent's accounts lets NTS use 1040 etc.
  const cti = run([HEAD, ['1050', '5', '', '', '', '', '', '', ''], ['1040', '', '5', '', '', '', '', '', '']], { subsidiary: '3' }).result;
  assert.deepEqual(errorsOf(cti), []);
});

test('amount problems are reported on their line', () => {
  const t = [HEAD,
    ['1040', '5', '5', '', '', '', '', '', ''],
    ['1040', '-5', '', '', '', '', '', '', ''],
    ['1040', '', '', 'no amount', '', '', '', '', ''],
    ['1040', 'abc', '', '', '', '', '', '', ''],
    ['1040', '1.234', '', '', '', '', '', '', ''],
  ];
  const { result } = run(t);
  assert.match(lineErrors(result, 2).join(), /not both/);
  assert.match(lineErrors(result, 3).join(), /enter it as a credit/);
  assert.match(lineErrors(result, 4).join(), /No amount/);
  assert.match(lineErrors(result, 5).join(), /not an amount/);
  assert.match(lineErrors(result, 6).join(), /more than 2 decimal/);
});

test('required dimensions follow the account type', () => {
  const t = [HEAD, ['6100', '10', '', '', '', 'OTR', '', '', ''], ['1040', '', '10', '', '', '', '', '', '']];
  const { result } = run(t);
  const e = lineErrors(result, 2).join(' | ');
  assert.match(e, /Department is required on account 6100/);
  assert.match(e, /Location is required on account 6100/);
  assert.doesNotMatch(e, /Profit Center is required/);
  assert.deepEqual(lineErrors(result, 3), []);
});

test('dimensions resolve by external ID, full name or name; ambiguity and inactivity are errors', () => {
  const t = [HEAD,
    ['6100', '1', '', '', 'D100', 'PC-CAT', 'HQ', 'brokerage', ''],
    ['6100', '1', '', '', 'Operations : Shop', 'Dedicated:Caterpillar', 'west', '', ''],
    ['6100', '1', '', '', 'Shop', 'OTR', 'West', '', ''],
    ['6100', '1', '', '', 'Closed Dept', 'Nope', 'West', '', ''],
    ['2100', '', '4', '', '', '', '', '', ''],
  ];
  const { result } = run(t);
  assert.deepEqual(lineErrors(result, 2), []);
  assert.deepEqual(result.lines[0].dims.department, { id: '1', name: 'Admin : Accounting' });
  assert.equal(result.lines[0].dims.mode.id, '2');
  assert.deepEqual(lineErrors(result, 3), []);
  assert.equal(result.lines[1].dims.department.id, '3');
  assert.equal(result.lines[1].dims.class.id, '1');
  assert.match(lineErrors(result, 4).join(), /Department "Shop" matches 2/);
  assert.match(lineErrors(result, 5).join(), /Closed Dept is inactive/);
  assert.match(lineErrors(result, 5).join(), /Profit Center "Nope" was not found/);
});

test('a dimension that is not set up yet refuses its values instead of dropping them', () => {
  const t = [['Account', 'Debit', 'Credit', 'Service Type'], ['1040', '1', '', 'Dry Van'], ['1040', '', '1', '']];
  const { result } = run(t);
  assert.match(lineErrors(result, 2).join(), /Service Type is not set up/);
  assert.deepEqual(lineErrors(result, 3), []);
});

test('AR/AP need the right kind of Name; intercompany lines need a counterparty', () => {
  const t = [HEAD,
    ['1210', '10', '', '', '', '', '', '', ''],
    ['1210', '10', '', '', '', '', '', '', 'Pilot Fuel'],
    ['1210', '10', '', '', '', '', '', '', 'CUST-100'],
    ['2000', '', '10', '', '', '', '', '', 'V200 Pilot Fuel'],
    ['1900', '10', '', '', '', '', '', '', ''],
    ['1900', '', '10', '', '', '', '', '', 'IC-CTI'],
    ['1040', '', '20', '', '', '', '', '', 'Nobody'],
  ];
  const { result, resolver } = run(t);
  assert.match(lineErrors(result, 2).join(), /needs a customer in Name/);
  assert.match(lineErrors(result, 3).join(), /needs a customer; V200 Pilot Fuel is a vendor/);
  assert.deepEqual(lineErrors(result, 4), []);
  assert.equal(result.lines[2].entity.id, '500');
  assert.deepEqual(lineErrors(result, 5), []);
  assert.match(lineErrors(result, 6).join(), /intercompany: put the counterparty/);
  assert.deepEqual(lineErrors(result, 7), []);
  assert.match(lineErrors(result, 8).join(), /Name "Nobody" was not found/);
  assert.equal(resolver.calls.entities, 1);
});

test('columns: header-less paste uses the template order; signed Amount column; bad headers explained', () => {
  const noHeader = run([['6100', '10', '', 'x', 'Operations', 'OTR', 'West'], ['2100', '', '10', 'x']]).result;
  assert.equal(noHeader.ok, true);
  assert.equal(noHeader.lines[0].row, 1);
  const amount = run([['Acct', 'Amount', 'Dept', 'Class', 'Location'], ['6100', '10.00', 'Operations', 'OTR', 'West'], ['2100', '(10.00)', '', '', '']]).result;
  assert.equal(amount.ok, true);
  assert.equal(amount.lines[1].creditCents, 1000);
  const both = run([['Account', 'Amount', 'Debit'], ['1040', '1', '']]).result;
  assert.match(errorsOf(both).join(), /either an Amount column or Debit\/Credit/);
  const dup = run([['Account', 'Debit', 'Dr', 'Credit'], ['1040', '1', '', '']]).result;
  assert.match(errorsOf(dup).join(), /Two columns are both read as Debit/);
  const extra = run([['Account', 'Debit', 'Credit', 'Approver'], ['1040', '1', '', 'Pat'], ['1040', '', '1', '']]).result;
  assert.match(extra.issues.map((x) => x.message).join(), /Column "Approver" is not used/);
  assert.equal(extra.ok, true);
  const blankRows = run([HEAD, ['', '', ''], GOOD[1], ['', ''], GOOD[2]]).result;
  assert.equal(blankRows.ok, true);
  assert.deepEqual(blankRows.lines.map((l) => l.row), [3, 5]);
  assert.match(errorsOf(run([HEAD, GOOD[1]]).result).join(), /at least two lines/);
  assert.match(errorsOf(run([HEAD]).result).join(), /Paste or drop/);
});

test('normalizeInput rejects malformed requests', () => {
  const base = { header: {}, table: [] };
  assert.throws(() => core.normalizeInput(null, config), core.BadInput);
  assert.throws(() => core.normalizeInput({ table: [] }, config), core.BadInput);
  assert.throws(() => core.normalizeInput({ header: {}, table: 'x' }, config), core.BadInput);
  assert.throws(() => core.normalizeInput({ header: {}, table: [['a', {}]] }, config), core.BadInput);
  assert.throws(() => core.normalizeInput({ header: {}, table: Array(config.MAX_LINES + 2).fill(['1']) }, config), /Too many rows/);
  assert.throws(() => core.normalizeInput({ header: { memo: 'x'.repeat(900) }, table: [] }, config), /Memo is longer/);
  assert.equal(core.normalizeInput({ ...base, table: [['a\u0000b']] }, config).table[0][0], 'ab');
});

test('record plan: header, lines with custom segments and entity, memo stamp', () => {
  const t = [HEAD, ['6100', '1,234.56', '', 'fuel', 'Operations', 'OTR', 'West', 'Truckload', ''], ['2000', '', '1,234.56', '', '', '', '', '', 'Pilot Fuel']];
  const { result } = run(t, { memo: 'Nov accrual' });
  assert.equal(result.ok, true);
  const plan = core.buildRecordPlan(result, config, { user: 'Pat Doe', at: '11/30/2026 4:05 pm CST', source: 'pasted' });
  const body = Object.fromEntries(plan.body.map((b) => [b.fieldId, b.value]));
  assert.equal(body.subsidiary, '2');
  assert.equal(body.postingperiod, '102');
  assert.equal(body.trandate, '2026-11-30');
  assert.equal(body.memo, 'Nov accrual [JE Builder: Pat Doe, 11/30/2026 4:05 pm CST, pasted]');
  assert.equal(body.externalid, result.header.externalId);
  assert.deepEqual(plan.lines[0], [
    { fieldId: 'account', value: '16' }, { fieldId: 'debit', value: 1234.56 }, { fieldId: 'memo', value: 'fuel' },
    { fieldId: 'department', value: '2' }, { fieldId: 'class', value: '2' }, { fieldId: 'location', value: '1' }, { fieldId: 'cseg_appf_mode', value: '1' },
  ]);
  assert.deepEqual(plan.lines[1], [{ fieldId: 'account', value: '13' }, { fieldId: 'credit', value: 1234.56 }, { fieldId: 'entity', value: '600' }]);
  const bad = run([HEAD, GOOD[1]]).result;
  assert.throws(() => core.buildRecordPlan(bad, config, { user: 'x', at: 'y' }), /Refusing/);
});

test('renderPage inlines scripts and boot data without letting data close the script tag', () => {
  const html = core.renderPage('<div></div><!--JEB:BOOT--><!--JEB:SCRIPTS-->', ['var a = "</script>";', 'var b = "$&";'], { name: '</script><b>' });
  assert.equal((html.match(/<\/script>/g) || []).length, 2);
  assert.match(html, /\\u003c\/script>\\u003cb>/);
  assert.match(html, /var b = "\$&";/);
});

// ---------------------------------------------------------------- intercompany

const IC_HEAD = ['Subsidiary', 'Account', 'Debit', 'Credit', 'Memo', 'Department', 'Profit Center', 'Location', 'Name', 'Due To/From'];
const IC = [
  IC_HEAD,
  ['', '1900', '500.00', '', 'Shared fuel', '', '', '', '', 'Creative Transportation - CTI'],
  ['', '4000', '', '500.00', 'Shared fuel', 'Operations', 'OTR', 'West', '', ''],
  ['Creative Transportation - CTI', '6100', '500.00', '', 'Shared fuel', 'Operations', 'OTR', 'West', '', ''],
  ['CTI', '2900', '', '500.00', 'Shared fuel', '', '', '', '', 'NTS'],
];
const ic = (table, header = {}, opts) => run(table, { type: 'intercompany', ...header }, opts);

test('intercompany: lines per subsidiary, each balanced, Due To/From on intercompany accounts, posts as an advanced ICJE', () => {
  const { result } = ic(IC);
  assert.deepEqual(errorsOf(result), []);
  assert.equal(result.header.type, 'intercompany');
  assert.deepEqual(result.lines.map((l) => l.subsidiary.id), ['2', '2', '3', '3']); // blank = originating (NTS)
  assert.deepEqual(result.totals.bySubsidiary.map((t) => [t.name, t.debit, t.credit]), [['NTS', '500.00', '500.00'], ['Creative Transportation - CTI', '500.00', '500.00']]);
  const plan = core.buildRecordPlan(result, config, { user: 'Pat', at: 'now' });
  assert.equal(plan.recordType, 'advintercompanyjournalentry');
  assert.deepEqual(plan.lines[0].slice(0, 2), [{ fieldId: 'linesubsidiary', value: '2' }, { fieldId: 'account', value: '12' }]);
  assert.deepEqual(plan.lines[0].at(-1), { fieldId: 'duetofromsubsidiary', value: '3' });
  assert.deepEqual(plan.lines[3].at(-1), { fieldId: 'duetofromsubsidiary', value: '2' });
  assert.ok(!plan.lines[1].some((f) => f.fieldId === 'duetofromsubsidiary')); // revenue line: no due to/from
  // the same lines as a standard entry are a different entry (and are refused there)
  assert.notEqual(result.header.externalId, run(IC).result.header.externalId);
});

test('intercompany: a subsidiary that does not balance on its own is an error, even when the total balances', () => {
  const t = IC.map((r) => r.slice());
  t[2][3] = '400.00'; // NTS credit 400
  t[4][3] = '600.00'; // CTI credit 600
  const { result } = ic(t);
  assert.equal(result.totals.difference, '0.00');
  const e = errorsOf(result).join(' | ');
  assert.match(e, /NTS does not balance on its own: debits 500\.00, credits 400\.00, difference 100\.00/);
  assert.match(e, /Creative Transportation - CTI does not balance on its own/);
});

test('intercompany: Due To/From rules, unknown subsidiaries, and at least two subsidiaries', () => {
  const t = IC.map((r) => r.slice());
  t[1][9] = '';            // intercompany account without Due To/From
  t[4][9] = 'CTI';         // Due To/From = its own subsidiary
  t[3][0] = 'Nowhere Inc'; // unknown line subsidiary
  const { result } = ic(t);
  assert.match(lineErrors(result, 2).join(), /put the other subsidiary in Due To\/From/);
  assert.match(lineErrors(result, 5).join(), /must be the other subsidiary/);
  assert.match(lineErrors(result, 4).join(), /Subsidiary "Nowhere Inc" was not found/);
  const elim = ic([IC_HEAD, ['Elimination', '6100', '1', '', '', 'Operations', 'OTR', 'West', '', ''], ['', '2100', '', '1', '', '', '', '', '', '']]).result;
  assert.match(lineErrors(elim, 2).join(), /elimination subsidiary/);
  const oneSub = ic([IC_HEAD, ['', '6100', '1', '', '', 'Operations', 'OTR', 'West', '', ''], ['', '2100', '', '1', '', '', '', '', '', '']]).result;
  assert.match(errorsOf(oneSub).join(), /needs lines in at least two subsidiaries/);
});

test('standard entries refuse other subsidiaries and Due To/From, and point to Intercompany', () => {
  const { result } = run(IC);
  assert.match(lineErrors(result, 4).join(), /This line is for Creative Transportation - CTI\. To post across subsidiaries, switch the entry type to Intercompany/);
  assert.match(lineErrors(result, 2).join(), /Due To\/From is only for intercompany entries/);
  // the entry's own subsidiary named on a line is fine
  const same = run([['Subsidiary', 'Account', 'Debit', 'Credit'], ['NTS', '1040', '5', ''], ['', '1040', '', '5']]).result;
  assert.deepEqual(errorsOf(same), []);
});
