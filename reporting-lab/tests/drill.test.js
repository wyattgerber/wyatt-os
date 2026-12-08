// Task 3(c): drill-down helpers. tMetric and EXT_URL are lifted out of the page; the link rules (which transaction gets which
// "Open in ..." link) live in the Suitelet's getEntry(), run here through onRequest(action=entry) with mocked NetSuite.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { read, loadAmd, sliceDecl, mockLog } = require('./helpers');

const PAGE = read('nts_is_cpm_page.html');
const deq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);

// ---- EXT_URL ----
const EXT_URL = vm.runInNewContext(sliceDecl(PAGE, 'const EXT_URL = ') + '\nEXT_URL;');

test('EXT_URL: each kind opens the right outside page', () => {
    assert.equal(EXT_URL('integrity', '123'), 'https://integrity.nussbaum.com/move/123');
    assert.equal(EXT_URL('tmt', '123'), 'https://tmt.nussbaum.com/AMSApp/Orders/InvoiceDetail.aspx?OrderId=123');
    assert.equal(EXT_URL('tmtpurchase', '123'), 'https://tmt.nussbaum.com/AMSApp/Orders/PurchaseCreate.aspx?OrderId=123');
    assert.equal(EXT_URL('tmtrepair', '123'), 'https://tmt.nussbaum.com/AMSApp/Orders/RepairCreate.aspx?OrderId=123');
    assert.equal(EXT_URL('integrity', 'a b&c'), 'https://integrity.nussbaum.com/move/a%20b%26c', 'the id is URL-encoded');
});

// ---- tCell: what each KPI cell shows, picked with $ / CPM / % of Rev ----
function makeTCell(xcols, kpiShow, tx = true) {
    const src = [
        PAGE.match(/  const usd = n => .*\n/)[0], PAGE.match(/  const cpm = n => .*\n/)[0], PAGE.match(/  const pct = n => .*\n/)[0],
        'const tXLabels = () => xcols ? xcols.map(String) : [];',
        'function cellText(kind, r, v){ return [v===null||v===undefined||isNaN(v) ? "—" : "own:"+v, "", v<0]; }',
        PAGE.match(/  const tPctCol = \(\) => .*\n/)[0], PAGE.match(/  const tShow = \(\) => .*\n/)[0], PAGE.match(/  const tShowName = \(\) => .*\n/)[0],
        sliceDecl(PAGE, 'function tCell('), '({tCell, tShowName});'
    ].join('\n');
    return vm.runInNewContext(src, { xcols, isTx: () => tx, state: { kpiShow } });
}
const TOT = { kind: 'tot', vals: [1000, -200, null], cpms: [1.2346, -0.5, null], xs: [[0.25, -0.1, null]], xf: ['pct'] };
const MILES = { kind: 'miles', vals: [5000], cpms: [null] }, RATIO = { kind: 'ratio2', vals: [0.93], cpms: [null] };

test('KPI $: dollar lines show their amounts (the line\'s own figure)', () => {
    const { tCell, tShowName } = makeTCell(['% of Revenue'], 'amt');
    deq(tCell(TOT, {}, 0), { t: 'own:1000', n: null, s: null, neg: false, own: true });
    assert.equal(tShowName(), '$');
});

test('KPI CPM (the default): dollar lines show cost per mile; blank when the amount or CPM is missing', () => {
    const { tCell, tShowName } = makeTCell(['% of Revenue'], 'cpm');
    deq(tCell(TOT, {}, 0), { t: '$1.235', n: 1.2346, s: 'cpm', neg: false, own: false });
    deq(tCell(TOT, {}, 1), { t: '($0.500)', n: -0.5, s: 'cpm', neg: true, own: false });
    deq(tCell(TOT, {}, 2), { t: '—', n: null, s: 'cpm', neg: false, own: false });
    assert.equal(tShowName(), 'CPM');
});

test('KPI % of Rev: dollar lines show their share of revenue', () => {
    const { tCell, tShowName } = makeTCell(['% of Revenue'], 'pct');
    deq(tCell(TOT, {}, 0), { t: '25.0%', n: 0.25, s: 'pct', neg: false, own: false });
    deq(tCell(TOT, {}, 2), { t: '—', n: null, s: 'pct', neg: false, own: false });
    assert.equal(tShowName(), '% of Revenue');
});

test('KPI: miles, ratios, balances and counts show their own figure whatever is picked', () => {
    for (const mode of ['amt', 'cpm', 'pct']) {
        const { tCell } = makeTCell(['% of Revenue'], mode);
        assert.equal(tCell(MILES, {}, 0).t, 'own:5000', mode);
        assert.equal(tCell(RATIO, {}, 0).t, 'own:0.93', mode);
    }
});

test('KPI: a layout with no % of Revenue column shows $ when % of Rev is picked; other reports always show their own figures', () => {
    assert.equal(makeTCell(null, 'pct').tShowName(), '$');
    assert.equal(makeTCell(['Per Working Day'], 'pct').tCell(TOT, {}, 0).t, 'own:1000', 'Per Working Day is never used');
    assert.equal(makeTCell(['% of Revenue'], 'cpm', false).tCell(TOT, {}, 0).t, 'own:1000');
});

test('KPI report: $ / CPM / % of Rev sits left of Use Old OR, KPI only, CPM pressed; no + rows or extra expand step', () => {
    assert.match(PAGE, /<div class="kpishow kpi-only"[^>]*>.*data-kshow="amt" aria-pressed="false"[^>]*>\$<\/button>.*data-kshow="cpm" aria-pressed="true"[^>]*>CPM<\/button>.*data-kshow="pct" aria-pressed="false"[^>]*>% of Rev<\/button><\/div><\/div>\s*<label class="sw sw-inline or-only"/);
    assert.match(PAGE, /oldOR: false, kpiShow: 'cpm',/);
    assert.match(PAGE, /body:not\(\.kpi\) \.kpi-only\{display:none !important\}/);
    assert.doesNotMatch(PAGE, /data-mtog|tOpenRow|tMetric|perDay|Per Working Day'\]/);
    assert.match(PAGE, /const nMax = \(\) => 2;/);
    assert.match(PAGE, /nest:'all', xcols:\['% of Revenue'\], fullMonths:true, T:true, tx:true\}/);
});

test('KPI choice travels with a schedule; schedules saved before it send $', () => {
    assert.match(PAGE, /filters, oldOR:!!state\.oldOR, kpiShow:state\.kpiShow\};/);
    assert.match(PAGE, /state\.kpiShow=\['amt','cpm','pct'\]\.indexOf\(V\.kpiShow\)>=0 \? V\.kpiShow : 'amt';/);
});
function deqRows(x) { return JSON.parse(JSON.stringify(x)); }

// ---- link rules through the Suitelet ----
function entryFor(tx) {
    const query = { runSuiteQLPaged({ query: sql }) {
        let rows;
        if (/SELECT t\.tranid AS num/.test(sql)) rows = [{ num: 'X1', ttype: tx.type, tdate: '1/1/2026', memo: '' }];
        else if (/FROM transactionaccountingline/.test(sql)) rows = [];
        else if (/custbody_url_reference_id/.test(sql)) { if (tx.noFields) throw new Error('Field not found'); rows = [{ oid: tx.oid, ttype: tx.type, itype: tx.itype }]; }
        else if (/SELECT t\.type AS ttype/.test(sql)) rows = [{ ttype: tx.type }];
        else throw new Error('unexpected SQL: ' + sql.slice(0, 60));
        return { pageRanges: [{ index: 0 }], fetch: () => ({ data: { asMappedResults: () => rows } }) };
    } };
    const resolved = [];
    const url = { resolveScript: o => { resolved.push(o); return 'https://ext/vendorlookup?script=' + o.scriptId + '&deploy=' + o.deploymentId + '&b=' + o.params.b; } };
    const sl = loadAmd('nts_is_cpm_sl.js', { 'N/query': query, 'N/search': {}, 'N/file': {}, 'N/render': {}, 'N/url': url, 'N/runtime': {},
        'N/log': mockLog(), 'N/format': {}, 'N/record': {}, 'N/email': {}, 'N/task': {} });
    let out = '';
    sl.onRequest({ request: { method: 'GET', parameters: { action: 'entry', id: '55' } }, response: { setHeader() {}, write: s => { out += s; } } });
    const j = JSON.parse(out);
    assert.equal(j.ok, true, j.message);
    return { ext: j.ext, orderId: j.orderId, lookup: j.lookup, resolved };
}

const CASES = [
    // [what, transaction, expected ext, expected order id]
    ['AR Sales invoice -> Integrity', { type: 'CustInvc', oid: '881', itype: 'Sales' }, 'integrity', '881'],
    ['AR Service/Repairs invoice -> TMT invoice page', { type: 'CustInvc', oid: '881', itype: 'Service/Repairs' }, 'tmt', '881'],
    ['AR "Service / Repair" spelling also -> TMT', { type: 'CustInvc', oid: '881', itype: 'service / repair' }, 'tmt', '881'],
    ['AR invoice with blank type -> no link', { type: 'CustInvc', oid: '881', itype: '' }, '', ''],
    ['AR invoice of another type -> no link', { type: 'CustInvc', oid: '881', itype: 'Fuel' }, '', ''],
    ['AP bill -> TMT purchase page', { type: 'VendBill', oid: '77', itype: '' }, 'tmtpurchase', '77'],
    ['Journal -> TMT repair page', { type: 'Journal', oid: '66', itype: 'Sales' }, 'tmtrepair', '66'],
    ['Other transaction type -> no link', { type: 'CustPymt', oid: '55', itype: 'Sales' }, '', ''],
    ['Order id that is not a number -> no link', { type: 'CustInvc', oid: 'ABC', itype: 'Sales' }, '', ''],
    ['No order id -> no link', { type: 'VendBill', oid: null, itype: '' }, '', ''],
    ['Account without the body fields -> entry still loads, no link', { type: 'CustInvc', noFields: true }, '', '']
];
for (const [what, tx, ext, oid] of CASES) {
    test('link rule: ' + what, () => {
        const r = entryFor(tx);
        assert.equal(r.ext, ext);
        assert.equal(r.orderId, oid);
    });
}

test('AP bills, and only AP bills, get "Open in Vendor Lookup" (by text Script ID and Deployment ID, external URL)', () => {
    const bill = entryFor({ type: 'VendBill', oid: null });
    assert.equal(bill.lookup, 'https://ext/vendorlookup?script=customscript_vendor_invoice_lookup&deploy=customdeploy_vendor_invoice_lookup&b=55');
    deq(bill.resolved[0], { scriptId: 'customscript_vendor_invoice_lookup', deploymentId: 'customdeploy_vendor_invoice_lookup', returnExternalUrl: true, params: { b: 55 } });
    for (const type of ['CustInvc', 'Journal', 'CustPymt']) assert.equal(entryFor({ type, oid: '1', itype: 'Sales' }).lookup, '', type);
});

test('page: the TMT/Integrity link label and the Vendor Lookup link are drawn from ext / lookup', () => {
    assert.match(PAGE, /e\.orderId \? '<a href="'\+EXT_URL\(e\.ext, e\.orderId\)\+'"[^]*?Open in '\+\(e\.ext==='integrity' \? 'Integrity' : 'TMT'\)/);
    assert.match(PAGE, /e\.lookup \? '<a href="'\+esc\(e\.lookup\)\+'"[^]*?Open in Vendor Lookup/);
});
