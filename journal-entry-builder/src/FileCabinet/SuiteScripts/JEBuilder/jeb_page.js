// JE Builder page logic (browser). Every route (paste, file) produces the same table; the Suitelet does all the
// checking and posting. This file only reads input, sends it, and shows what comes back. No innerHTML with data.
(function () {
  'use strict';
  const BOOT = window.JEB_BOOT;
  const P = window.JEBParse;
  const $ = (id) => document.getElementById(id);
  const ENDPOINT = window.JEB_ENDPOINT || window.location.href;

  const state = { table: null, source: null, result: null, seq: 0, busy: false, posted: false };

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

  function init() {
    $('jeb-notready').hidden = !!BOOT.postReady;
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
    const what = `Post a journal entry of ${r.totals.debit} (${r.counts.lines} lines) to ${r.header.subsidiary.name}, ${r.header.period.name}?`;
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
    $('jeb-panel-text').textContent = `${name} is in NetSuite for ${r.totals.debit}.${warn}`;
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
    stat('jeb-s-debit', r.totals.debit);
    stat('jeb-s-credit', r.totals.credit);
    stat('jeb-s-diff', r.totals.difference, r.totals.debitCents === r.totals.creditCents ? '' : 'bad');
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
})();
