// DEV-ONLY preview: the REAL page (GET from jeb_sl.js) in Chromium, with its POSTs answered by the REAL Suitelet
// code through test/harness.js (fixture data instead of NetSuite). Exercises paste, file drop, the grid, the
// checks and posting; writes screenshots + PASS/FAIL lines to preview/out/. Needs Playwright.
// Run: npm run preview
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createSuitelet } = require('../test/harness');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const findings = [];
const check = (ok, msg) => { findings.push(`${ok ? 'PASS' : 'FAIL'} ${msg}`); };

const URL_ = 'https://netsuite.test/app/site/hosting/scriptlet.nl?script=1&deploy=1';
const SHELL = (inner) => `<!doctype html><html><head><meta charset="utf-8"><title>JE Builder preview</title>
<style>body{margin:0;background:#eef1f4;font-family:system-ui} .ns{background:#2f3c48;color:#fff;padding:10px 16px;font-weight:600} .pg{padding:12px 16px}</style></head>
<body><div class="ns">NetSuite (stand-in header)</div><div class="pg"><h1 style="font-size:20px;margin:4px 0 8px">Journal Entry Builder</h1>${inner}</div></body></html>`;

const GOOD = [
  ['Account', 'Debit', 'Credit', 'Memo', 'Department', 'Profit Center', 'Location', 'Mode', 'Name'],
  ['6100 Fuel Expense', '1,234.56', '', 'Nov fuel accrual', 'Operations', 'OTR', 'West', 'Truckload', ''],
  ['6100', '410.00', '', 'Nov fuel accrual - CAT', 'D200', 'Caterpillar', 'Normal', 'Truckload', ''],
  ['2000', '', '1,644.56', 'Pilot Fuel Nov', '', '', '', '', 'Pilot Fuel'],
];
const BAD = [
  GOOD[0],
  ['6100', '1,234.56', '', 'Nov fuel accrual', '', 'OTR', 'West', '', ''],
  ['6200', '25.00', '', 'old tolls', 'Shop', 'OTR', 'West', '', ''],
  ['1900', '', '1,000.00', 'IC', '', '', '', '', ''],
  ['2100', '', '250.00', 'accrual', '', '', '', '', ''],
];
const tsv = (t) => t.map((r) => r.join('\t')).join('\r\n') + '\r\n';

(async () => {
  const sl = createSuitelet();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.route('https://netsuite.test/**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ contentType: 'text/html', body: SHELL(sl.get().html) });
    const res = sl.post(req.postData() || '', req.headers());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(res) });
  });

  const paste = (text) => page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    document.getElementById('jeb-drop').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
  const idle = () => page.waitForFunction(() => document.getElementById('jeb-busy').textContent === '');
  const text = (sel) => page.locator(sel).innerText();

  await page.goto(URL_);
  await page.selectOption('#jeb-sub', '2');
  await page.fill('#jeb-date', '2026-11-30');
  await page.dispatchEvent('#jeb-date', 'change');
  check((await text('#jeb-period-hint')).includes('Nov 2026'), 'Period hint follows the date (Nov 2026)');
  await page.screenshot({ path: path.join(OUT, '1-empty.png'), fullPage: true });

  // 1) paste with problems
  await paste(tsv(BAD));
  await idle();
  const errCount = await text('#jeb-s-errors b');
  check(Number(errCount) >= 4, `Bad paste: ${errCount} errors shown`);
  const issuesText = await text('#jeb-grid tbody');
  for (const m of ['Department is required on account 6100', '6200 is inactive', 'Department "Shop" matches 2', 'intercompany: put the counterparty']) {
    check(issuesText.includes(m), `Grid shows: ${m}`);
  }
  check((await text('#jeb-msgs')).includes('do not balance'), 'Out-of-balance message shown');
  check(await page.locator('#jeb-post').isDisabled(), 'Post button disabled while there are errors');
  check(await page.locator('#jeb-grid tbody tr.has-error').count() === 3, 'Three rows flagged (the 2100 line is fine)');
  check(await page.locator('#jeb-grid .tag.error').count() >= 4, 'Status shown as the word ERROR, not a red row');
  check((await text('#jeb-grid tbody')).includes('Account 6200 is inactive'), 'Problems shown on their own line under the row');
  await page.screenshot({ path: path.join(OUT, '2-errors.png'), fullPage: true });

  // 2) clean paste
  await paste(tsv(GOOD));
  await idle();
  check((await text('#jeb-s-errors b')) === '0', 'Clean paste: 0 errors');
  check((await text('#jeb-s-debit b')) === '$1,644.56' && (await text('#jeb-s-diff b')) === '$0.00', 'Totals $1,644.56 / difference $0.00');
  check((await text('#jeb-grid tbody')).includes('Dedicated : Caterpillar'), 'Resolved names shown under typed values');
  check(!(await page.locator('#jeb-post').isDisabled()), 'Post button enabled');
  await page.screenshot({ path: path.join(OUT, '3-ready.png'), fullPage: true });

  // 3) changing the header re-checks (closed period)
  await page.selectOption('#jeb-period', '101');
  await page.waitForFunction(() => document.getElementById('jeb-msgs').textContent.includes('closed'));
  check(await page.locator('#jeb-post').isDisabled(), 'Choosing closed Oct 2026 re-checks and blocks posting');
  await page.selectOption('#jeb-period', '');
  await page.waitForFunction(() => !document.getElementById('jeb-post').disabled);

  // 4) post
  await page.click('#jeb-post');
  await page.waitForSelector('#jeb-panel:not([hidden])');
  const banner = await text('#jeb-panel');
  check(/Journal JE9001 is in NetSuite for \$1,644\.56/.test(banner), `Posted panel: "${banner.replace(/\s+/g, ' ').trim()}"`);
  check((await page.getAttribute('#jeb-panel-link', 'href')).includes('id=9001'), 'Panel links to the new journal');
  check(sl.state.records.length === 1 && sl.state.attached.length === 1, 'One JE saved, source file attached');
  check(await page.locator('#jeb-post').isDisabled(), 'Post button disabled after posting');
  await page.screenshot({ path: path.join(OUT, '4-posted.png'), fullPage: true });

  // 5) same lines again from an XLSX file: duplicate guard
  const xlsx = path.join(__dirname, '..', 'test', 'data', 'je-lines.xlsx');
  await page.setInputFiles('#jeb-file', xlsx);
  await page.waitForFunction(() => document.getElementById('jeb-src').textContent.includes('xlsx'));
  await idle();
  check((await text('#jeb-src')).includes('je-lines.xlsx: 5 rows'), 'XLSX file loaded through the file picker');
  const xErr = await text('#jeb-grid tbody');
  check(xErr.includes('2100 Accrued Expenses'), 'XLSX rows in the grid');
  await page.screenshot({ path: path.join(OUT, '5-xlsx.png'), fullPage: true });

  await paste(tsv(GOOD));
  await idle();
  check((await text('#jeb-msgs')).includes('already posted as JE9001'), 'Re-pasting the posted lines is blocked as a duplicate');
  check(await page.locator('#jeb-post').isDisabled(), 'Duplicate: post disabled');
  await page.screenshot({ path: path.join(OUT, '6-duplicate.png'), fullPage: true });

  // 6) settings: dark mode, remembered across a reload, Escape closes the menu
  check(await page.getAttribute('#jeb', 'data-theme') === 'light', 'Starts in light mode');
  await page.click('#jeb-settings-btn');
  check(await page.locator('#jeb-settings').isVisible(), 'Settings icon opens the menu');
  await page.screenshot({ path: path.join(OUT, '7-settings.png'), clip: { x: 760, y: 40, width: 520, height: 260 } });
  await page.check('#jeb input[name="jeb-theme"][value="dark"]');
  check(await page.getAttribute('#jeb', 'data-theme') === 'dark', 'Choosing Dark switches the page to dark');
  await page.waitForTimeout(400); // let the 220 ms theme fade finish
  const bg = await page.evaluate(() => getComputedStyle(document.getElementById('jeb')).backgroundColor);
  check(bg === 'rgb(0, 0, 8)', `Dark ground is Nussbaum rich black (${bg})`);
  await page.keyboard.press('Escape');
  check(!(await page.locator('#jeb-settings').isVisible()), 'Escape closes the menu');
  await page.screenshot({ path: path.join(OUT, '7-dark.png'), fullPage: true });
  await page.reload();
  check(await page.getAttribute('#jeb', 'data-theme') === 'dark', 'Dark mode is remembered after a reload');
  await page.click('#jeb-settings-btn');
  await page.check('#jeb input[name="jeb-theme"][value="light"]');
  await page.mouse.click(5, 300);
  check(!(await page.locator('#jeb-settings').isVisible()) && await page.getAttribute('#jeb', 'data-theme') === 'light', 'Back to light; clicking outside closes the menu');

  // 7) phone width: no sideways page scroll outside the grid
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflow <= 0, `Narrow window: page does not scroll sideways (overflow ${overflow}px)`);
  await page.screenshot({ path: path.join(OUT, '8-narrow.png'), fullPage: true });

  check(errors.length === 0, `No page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'findings.txt'), findings.join('\n') + '\n');
  console.log(findings.join('\n'));
  process.exitCode = findings.some((f) => f.startsWith('FAIL')) ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
