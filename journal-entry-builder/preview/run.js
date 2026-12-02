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
    if (req.method() === 'GET') return route.fulfill({ contentType: 'text/html', body: sl.get().html }); // the page exactly as the Suitelet writes it
    const res = sl.post(req.postData() || '', req.headers());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(res) });
  });

  const paste = (text) => page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    document.getElementById('jeb-drop').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
  const idle = () => page.waitForFunction(() => document.getElementById('jeb-busy').textContent === '');
  // an import is two calls (read the columns, then check the grid), and typing waits 500 ms before checking
  const settled = async () => { await page.waitForTimeout(700); await idle(); };
  const cell = (line, label) => page.locator(`input[aria-label="Line ${line} ${label}"]`);
  const pasteInto = (line, label, t) => page.evaluate(([sel, txt]) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', txt);
    document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [`input[aria-label="Line ${line} ${label}"]`, t]);
  const text = (sel) => page.locator(sel).innerText();

  await page.goto(URL_);
  await page.selectOption('#jeb-sub', '2');
  await page.fill('#jeb-date', '2026-11-30');
  await page.dispatchEvent('#jeb-date', 'change');
  check((await text('#jeb-date-help')) === 'Posts to Nov 2026.', 'The date shows its posting period (Nov 2026)');
  check(await page.locator('#jeb-period, #jeb-ref').count() === 0, 'No posting period or JE # fields');
  check(await page.title() === 'Journal Entry Builder', 'Tab title: Journal Entry Builder');
  check(await page.evaluate(() => document.querySelector('link[rel=icon]').href.startsWith('data:image/png')), 'Nussbaum wave mark is the tab icon');
  const favPx = await page.evaluate(() => new Promise((res) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(img, 0, 0); res([[2, 2], [35, 20]].map(([a, b]) => Array.from(x.getImageData(a, b, 1, 1).data))); };
    img.src = document.querySelector('link[rel=icon]').href;
  }));
  check(favPx[0][0] > 200 && favPx[0][1] < 80 && favPx[1].slice(0, 3).every((v) => v > 230) && favPx[1][3] === 255,
    `Tab icon: red square with solid white arcs in any browser theme (corner ${favPx[0]}, arc ${favPx[1]})`);
  check(await page.locator('#jeb-grid input[aria-label="Line 1 Account"]').count() === 1, 'An empty grid is ready for typing on arrival');
  check(await page.locator('img.logo--light').isVisible(), 'Nussbaum logo shown in the header');
  const box = await page.locator('#jeb').boundingBox();
  check(Math.abs(box.x - (page.viewportSize().width - box.x - box.width)) <= 1, 'Content is centered on the page');
  await page.screenshot({ path: path.join(OUT, '1-empty.png'), fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#jeb-template')]);
  const tpl = fs.readFileSync(await dl.path(), 'utf8').trim();
  check(tpl === 'Account,Debit,Credit,Memo,Department,Profit Center,Location,Mode,Service Type,Name', `Template columns: ${tpl}`);

  // 1) paste with problems
  await paste(tsv(BAD));
  await settled();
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
  await settled();
  check((await text('#jeb-s-errors b')) === '0', 'Clean paste: 0 errors');
  check((await text('#jeb-s-debit b')) === '$1,644.56' && (await text('#jeb-s-diff b')) === '$0.00', 'Totals $1,644.56 / difference $0.00');
  check((await text('#jeb-grid tbody')).includes('Dedicated : Caterpillar'), 'Resolved names shown under typed values');
  check(!(await page.locator('#jeb-post').isDisabled()), 'Post button enabled');
  await page.screenshot({ path: path.join(OUT, '3-ready.png'), fullPage: true });

  // 3) a date in a closed period is flagged at once, and the re-check blocks posting
  await page.fill('#jeb-date', '2026-10-15');
  await page.dispatchEvent('#jeb-date', 'change');
  check(await page.getAttribute('#jeb-date', 'aria-invalid') === 'true', 'Date in closed Oct 2026 is flagged');
  check((await text('#jeb-date-help')).includes('Oct 2026 is closed'), 'Date help says Oct 2026 is closed');
  await page.waitForFunction(() => document.getElementById('jeb-msgs').textContent.includes('closed'));
  check(await page.locator('#jeb-post').isDisabled(), 'Closed period blocks posting');
  await page.screenshot({ path: path.join(OUT, '3b-closed-date.png'), clip: { x: 0, y: 0, width: 1280, height: 420 } });
  await page.fill('#jeb-date', '2026-11-30');
  await page.dispatchEvent('#jeb-date', 'change');
  check(await page.getAttribute('#jeb-date', 'aria-invalid') === 'false', 'Back to an open date: flag cleared');
  await page.waitForFunction(() => !document.getElementById('jeb-post').disabled);

  // 4) post
  await page.click('#jeb-post');
  await page.waitForSelector('#jeb-panel:not([hidden])');
  const banner = await text('#jeb-panel');
  check(/journal JE9001 is in NetSuite for \$1,644\.56/.test(banner), `Posted panel: "${banner.replace(/\s+/g, ' ').trim()}"`);
  check((await page.getAttribute('#jeb-panel-link', 'href')).includes('id=9001'), 'Panel links to the new journal');
  check(sl.state.records.length === 1 && sl.state.attached.length === 2, 'One JE saved; the posted lines and the original paste attached');
  check(await cell(1, 'Account').isDisabled(), 'After posting the grid is read-only');
  check(await page.locator('#jeb-post').isDisabled(), 'Post button disabled after posting');
  await page.screenshot({ path: path.join(OUT, '4-posted.png'), fullPage: true });

  // 5) same lines again from an XLSX file: duplicate guard
  const xlsx = path.join(__dirname, '..', 'test', 'data', 'je-lines.xlsx');
  await page.setInputFiles('#jeb-file', xlsx);
  await page.waitForFunction(() => document.getElementById('jeb-src').textContent.includes('xlsx'));
  await settled();
  check((await text('#jeb-src')).includes('je-lines.xlsx: 4 lines'), 'XLSX file loaded through the file picker');
  check(await cell(2, 'Account').inputValue() === '2100 Accrued Expenses' && await cell(1, 'Memo').inputValue() === 'Fuel "accrual", Nov', 'XLSX values are editable cells in the grid');
  const xErr = await text('#jeb-grid tbody');
  check(xErr.includes('2100 Accrued Expenses'), 'XLSX rows in the grid');
  await page.screenshot({ path: path.join(OUT, '5-xlsx.png'), fullPage: true });

  await paste(tsv(GOOD));
  await settled();
  check((await text('#jeb-msgs')).includes('already posted as JE9001'), 'Re-pasting the posted lines is blocked as a duplicate');
  check(await page.locator('#jeb-post').isDisabled(), 'Duplicate: post disabled');
  await page.screenshot({ path: path.join(OUT, '6-duplicate.png'), fullPage: true });

  // 5b) edit after import: change a line memo and the entry is no longer a duplicate
  await cell(3, 'Memo').fill('Pilot Fuel Nov - corrected');
  await settled();
  check(!(await text('#jeb-msgs')).includes('already posted'), 'Editing an imported line re-checks it (no longer a duplicate)');
  check(!(await page.locator('#jeb-post').isDisabled()), 'Edited entry can be posted');
  await cell(1, 'Debit').fill('1,234.50');
  await settled();
  check((await text('#jeb-s-diff b')) === '$-0.06'.replace('$-', '-$') && await page.locator('#jeb-grid td.c-debit.bad').count() === 0, 'Changing an amount updates the totals and difference live');
  await cell(1, 'Debit').fill('1,234.56');
  await settled();

  // 5c) manual entry: clear, type two lines, Enter adds a line, Add line adds another, remove a line
  await page.click('#jeb-clear');
  await settled();
  check(await page.locator('#jeb-grid tr.line').count() === 4 && await cell(1, 'Account').inputValue() === '', 'Clear leaves an empty grid');
  await cell(1, 'Account').fill('6100');
  await cell(1, 'Debit').fill('250');
  await cell(1, 'Department').fill('Operations');
  await cell(1, 'Profit Center').fill('OTR');
  await cell(1, 'Location').fill('West');
  await cell(2, 'Account').fill('2100');
  await cell(2, 'Credit').fill('250');
  await settled();
  check(await cell(1, 'Account').getAttribute('list') === 'jeb-list-account' && await page.locator('#jeb-list-account option').count() > 5, 'Account box has a drop-down list of accounts');
  check(await page.locator('#jeb-list-account option[value="6100"]').getAttribute('label') === '6100 Fuel Expense', 'Account list shows number and name');
  check(await cell(1, 'Department').getAttribute('list') === 'jeb-list-department' && await page.locator('#jeb-list-department option[value="Operations : Shop"]').count() === 1, 'Department box lists departments by full name');
  check(await cell(1, 'Mode').getAttribute('list') === 'jeb-list-mode' && await cell(1, 'Memo').getAttribute('list') === null, 'Dimensions have lists; Memo does not');
  check(await cell(1, 'Service Type').getAttribute('list') === null, 'Service Type has no list until it is set up');
  await cell(3, 'Department').fill('Operations : Shop'); // a value picked from the list resolves cleanly
  await settled();
  check(!(await text('#jeb-grid tbody')).includes('matches 2'), 'A full name from the list is never ambiguous');
  await cell(3, 'Department').fill('');
  await settled();
  check((await text('#jeb-s-errors b')) === '0' && (await text('#jeb-s-debit b')) === '$250.00', 'Typed lines are checked: 0 errors, $250.00');
  check(await page.evaluate(() => { const w = document.querySelector('#jeb .gridwrap'); return w.scrollWidth <= w.clientWidth; }), 'Standard grid with resolved names fits at 1280px without scrolling sideways');
  check((await text('#jeb-grid tbody')).includes('6100 Fuel Expense'), 'Typed account shows the account it matched');
  await cell(4, 'Memo').press('Enter');
  check(await page.locator('#jeb-grid tr.line').count() === 5 && await page.evaluate(() => document.activeElement.getAttribute('aria-label')) === 'Line 5 Memo', 'Enter on the last line adds a line and moves down');
  await page.click('#jeb-add');
  check(await page.locator('#jeb-grid tr.line').count() === 6, 'Add line adds a line');
  await page.click('#jeb-grid tr.line:nth-of-type(1) ~ tr.line button[aria-label="Remove line 6"]');
  check(await page.locator('#jeb-grid tr.line').count() === 5, 'A line can be removed');
  await page.screenshot({ path: path.join(OUT, '6b-manual.png'), fullPage: true });

  // 5d) paste a block of cells into one cell: fills across and down
  await pasteInto(3, 'Account', '1040\t\t10.00\tcash\r\n1040\t10.00\t\tcash\r\n');
  await settled();
  check(await cell(3, 'Credit').inputValue() === '10.00' && await cell(4, 'Debit').inputValue() === '10.00' && await cell(4, 'Memo').inputValue() === 'cash', 'A pasted block fills the grid from that cell');
  check((await text('#jeb-s-lines b')) === '4' && (await text('#jeb-s-errors b')) === '0', 'Pasted block is checked with the typed lines');
  await page.click('#jeb-post');
  await page.waitForSelector('#jeb-panel:not([hidden])');
  check(sl.state.records.length === 2 && sl.state.records[1].lines.length === 4, 'Typed + pasted entry posts (4 lines)');
  check(/_lines\.csv$/.test(sl.state.files.at(-1).name) && sl.state.files.at(-1).contents.includes('6100,250,,,Operations,OTR,West'), 'The posted lines are attached as a CSV (no original file for typed lines)');

  // 5e) intercompany on the same page
  await page.click('#jeb-new');
  await page.click('#jeb .seg label:has(input[value="intercompany"])');
  await idle();
  const heads = await page.locator('#jeb-grid thead th').allInnerTexts();
  check(heads.includes('SUBSIDIARY') && heads.includes('DUE TO/FROM'), `Intercompany adds the Subsidiary and Due To/From columns (${heads.filter(Boolean).join(', ')})`);
  check((await page.locator('#jeb-sub-label').innerText()).toUpperCase() === 'ORIGINATING SUBSIDIARY', 'Subsidiary becomes Originating subsidiary');
  check(await cell(1, 'Subsidiary').getAttribute('list') === 'jeb-list-subsidiary' && await cell(1, 'Due To/From').getAttribute('list') === 'jeb-list-subsidiary', 'Subsidiary and Due To/From have the subsidiary list');
  check(await cell(1, 'Subsidiary').getAttribute('placeholder') === 'Parent Company : NTS', 'A blank line subsidiary shows the originating one');
  // no sideways scrolling: intercompany (the widest grid) at a laptop and a wide monitor
  const noHScroll = () => page.evaluate(() => { const w = document.querySelector('#jeb .gridwrap'); return w.scrollWidth - w.clientWidth; });
  for (const width of [1280, 1440, 1830]) {
    await page.setViewportSize({ width, height: 900 });
    const over = await noHScroll();
    check(over <= 0, `Intercompany grid fits at ${width}px wide without scrolling sideways (overflow ${over}px)`);
  }
  await page.setViewportSize({ width: 1830, height: 900 });
  await page.screenshot({ path: path.join(OUT, '6e-intercompany-wide.png') , fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#jeb-template')]);
  const tpl2 = fs.readFileSync(await dl2.path(), 'utf8').trim();
  check(tpl2 === 'Subsidiary,Account,Debit,Credit,Memo,Department,Profit Center,Location,Mode,Service Type,Name,Due To/From', `Intercompany template: ${tpl2}`);
  const IC = [
    ['', '1900', '500.00', '', 'Shared fuel', '', '', '', '', '', '', 'CTI'],
    ['', '4000', '', '400.00', 'Shared fuel', 'Operations', 'OTR', 'West', '', '', '', ''],
    ['CTI', '6100', '500.00', '', 'Shared fuel', 'Operations', 'OTR', 'West', '', '', '', ''],
    ['CTI', '2900', '', '600.00', 'Shared fuel', '', '', '', '', '', '', 'NTS'],
  ];
  await pasteInto(1, 'Subsidiary', tsv(IC));
  await settled();
  check((await text('#jeb-msgs')).includes('NTS does not balance on its own'), 'Each subsidiary must balance on its own');
  check(await page.locator('#jeb-bysub .chip.bad').count() === 2, 'Per-subsidiary totals flag both sides');
  await page.screenshot({ path: path.join(OUT, '6c-intercompany-errors.png'), fullPage: true });
  await cell(2, 'Credit').fill('500.00');
  await cell(4, 'Credit').fill('500.00');
  await settled();
  check((await text('#jeb-s-errors b')) === '0' && await page.locator('#jeb-bysub .chip').count() === 2 && await page.locator('#jeb-bysub .chip.bad').count() === 0, 'Fixed in the grid: both subsidiaries balance');
  await page.screenshot({ path: path.join(OUT, '6d-intercompany-ready.png'), fullPage: true });
  await page.click('#jeb-post');
  await page.waitForSelector('#jeb-panel:not([hidden])');
  const icRec = sl.state.records.at(-1);
  check(icRec.type === 'advintercompanyjournalentry' && icRec.lines.map((l) => l.linesubsidiary).join() === '2,2,3,3', 'Posted as an advanced intercompany JE with a subsidiary on every line');
  check((await text('#jeb-panel')).includes('intercompany journal JE9003'), 'Panel names the intercompany journal');
  await page.click('#jeb-new');
  await page.click('#jeb .seg label:has(input[value="standard"])');
  await paste(tsv(GOOD));
  await settled();

  // 6) settings: dark mode, remembered across a reload, Escape closes the menu
  check(await page.getAttribute('html', 'data-theme') === 'light', 'Starts in light mode');
  await page.click('#jeb-settings-btn');
  check(await page.locator('#jeb-settings').isVisible(), 'Settings icon opens the menu');
  await page.screenshot({ path: path.join(OUT, '7-settings.png'), clip: { x: 640, y: 0, width: 640, height: 340 } });
  await page.check('#jeb input[name="jeb-theme"][value="dark"]');
  check(await page.getAttribute('html', 'data-theme') === 'dark', 'Choosing Dark switches the page to dark');
  await page.waitForTimeout(400); // let the 220 ms theme fade finish
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(bg === 'rgb(0, 0, 8)', `Dark ground is Nussbaum rich black (${bg})`);
  await page.keyboard.press('Escape');
  check(!(await page.locator('#jeb-settings').isVisible()), 'Escape closes the menu');
  await page.screenshot({ path: path.join(OUT, '7-dark.png'), fullPage: true });
  await page.reload();
  check(await page.getAttribute('html', 'data-theme') === 'dark', 'Dark mode is remembered after a reload');
  await page.click('#jeb-settings-btn');
  await page.check('#jeb input[name="jeb-theme"][value="light"]');
  await page.mouse.click(5, 300);
  check(!(await page.locator('#jeb-settings').isVisible()) && await page.getAttribute('html', 'data-theme') === 'light', 'Back to light; clicking outside closes the menu');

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
