/**
 * Nussbaum Reporting Lab — the report engine, without a browser.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 *
 * GENERATED from nts_is_cpm_page.html by build_engine.py: do not edit by hand. It is the page's own calculation and
 * export code, so a scheduled report is built exactly as the page builds it. The Scheduled Script (nts_is_cpm_sched.js)
 * loads this module, hands it a host that answers the data requests, and collects the Excel and PDF it makes.
 * Upload it to the File Cabinet beside the page and the Scheduled Script, and upload a new copy whenever the page changes.
 */
define([], function(){
'use strict';
return function createEngine(HOST){

  // ---- the edges of the engine: stand-ins for what a browser provides ----
  var Blob = function(parts, opts){ this.parts = parts || []; this.type = (opts && opts.type) || ''; };
  Blob.prototype.toBytes = function(){
    var chunks = [], n = 0, i, p, b;
    for(i=0;i<this.parts.length;i++){ p=this.parts[i]; b = (typeof p === 'string') ? utf8(p) : (p instanceof Uint8Array ? p : new Uint8Array(p)); chunks.push(b); n += b.length; }
    var out = new Uint8Array(n), o = 0; for(i=0;i<chunks.length;i++){ out.set(chunks[i], o); o += chunks[i].length; } return out;
  };
  function utf8(str){
    var out = [], i, c;
    for(i=0;i<str.length;i++){
      c = str.charCodeAt(i);
      if(c >= 0xD800 && c <= 0xDBFF && i+1 < str.length){ c = 0x10000 + ((c - 0xD800) << 10) + (str.charCodeAt(++i) - 0xDC00); }
      if(c < 0x80) out.push(c);
      else if(c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if(c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }
  var TextEncoder = function(){}; TextEncoder.prototype.encode = utf8;
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function bytesToB64(bytes){
    var s = '', i, a, b, c;
    for(i=0;i<bytes.length;i+=3){
      a = bytes[i]; b = i+1 < bytes.length ? bytes[i+1] : 0; c = i+2 < bytes.length ? bytes[i+2] : 0;
      s += B64.charAt(a >> 2) + B64.charAt(((a & 3) << 4) | (b >> 4)) + (i+1 < bytes.length ? B64.charAt(((b & 15) << 2) | (c >> 6)) : '=') + (i+2 < bytes.length ? B64.charAt(c & 63) : '=');
    }
    return s;
  }
  function b64ToBytes(str){
    str = String(str).replace(/[^A-Za-z0-9+\/]/g, '');
    var out = [], i, a, b, c, d;
    for(i=0;i<str.length;i+=4){
      a = B64.indexOf(str.charAt(i)); b = B64.indexOf(str.charAt(i+1)); c = i+2 < str.length ? B64.indexOf(str.charAt(i+2)) : -1; d = i+3 < str.length ? B64.indexOf(str.charAt(i+3)) : -1;
      out.push((a << 2) | (b >> 4)); if(c >= 0) out.push(((b & 15) << 4) | (c >> 2)); if(d >= 0) out.push(((c & 3) << 6) | d);
    }
    return new Uint8Array(out);
  }
  var btoa = function(bin){ var u = new Uint8Array(bin.length), i; for(i=0;i<bin.length;i++) u[i] = bin.charCodeAt(i) & 255; return bytesToB64(u); };
  var URLSearchParams = function(init){
    this.pairs = [];
    if(typeof init === 'string'){ init.replace(/^\?/, '').split('&').forEach(function(kv){ if(!kv) return; var p = kv.split('='); this.pairs.push([decodeURIComponent(p[0]), decodeURIComponent((p[1] || '').replace(/\+/g, ' '))]); }, this); }
    else if(init){ Object.keys(init).forEach(function(k){ this.pairs.push([k, String(init[k])]); }, this); }
  };
  URLSearchParams.prototype.get = function(k){ for(var i=0;i<this.pairs.length;i++) if(this.pairs[i][0] === k) return this.pairs[i][1]; return null; };
  URLSearchParams.prototype.toString = function(){ return this.pairs.map(function(p){ return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]); }).join('&'); };
  var URL = {createObjectURL: function(){ return ''; }, revokeObjectURL: function(){}};
  var localStorage = (function(){ var m = {}; return {getItem: function(k){ return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function(k, v){ m[k] = String(v); }, removeItem: function(k){ delete m[k]; }}; })();
  // timers: the page defers some work (more balances, counts); drain() runs it all, one after another, until nothing is left
  var __timers = [];
  var setTimeout = function(fn){ __timers.push(fn); return __timers.length; };
  var clearTimeout = function(){};
  var requestAnimationFrame = function(fn){ __timers.push(fn); return __timers.length; };
  function drain(){ var n = 0, f; while(__timers.length && n < 20000){ f = __timers.shift(); try{ f(); }catch(e){ if(HOST.error) HOST.error(e); } n++; } }
  // the controls: every id the page asks for is an inert stand-in that accepts what the page writes to it
  function El(){ this.dataset = {}; this.style = {}; this.children = []; this.childNodes = []; this.options = []; this.value = ''; this.innerHTML = ''; this.textContent = ''; this.innerText = ''; this.className = '';
    this.id = ''; this.title = ''; this.href = ''; this.src = ''; this.type = ''; this.checked = false; this.hidden = false; this.disabled = false; this.open = false; this.scrollTop = 0; this.scrollHeight = 0;
    this.clientWidth = 1000; this.clientHeight = 600; this.offsetWidth = 1000; this.offsetHeight = 600; this.length = 0;
    var self = this; this.classList = {add: function(){}, remove: function(){}, toggle: function(){}, contains: function(){ return false; }}; this.parentNode = self; this.parentElement = self; }
  ['querySelector', 'closest', 'getElementById', 'createElement', 'appendChild', 'insertBefore', 'cloneNode', 'removeChild', 'createElementNS'].forEach(function(m){ El.prototype[m] = function(){ return new El(); }; });
  ['addEventListener', 'removeEventListener', 'setAttribute', 'removeAttribute', 'focus', 'blur', 'click', 'select', 'remove', 'scrollIntoView', 'setSelectionRange', 'insertAdjacentHTML', 'dispatchEvent', 'append', 'prepend', 'replaceChildren', 'observe', 'disconnect', 'scrollTo'].forEach(function(m){ El.prototype[m] = function(){}; });
  El.prototype.querySelectorAll = function(){ return []; };
  El.prototype.getAttribute = function(){ return null; };
  El.prototype.contains = function(){ return false; };
  El.prototype.matches = function(){ return false; };
  El.prototype.getBoundingClientRect = function(){ return {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0}; };
  var __els = {};
  var document = new El();
  document.getElementById = function(id){ return __els[id] || (__els[id] = new El()); };
  document.body = new El(); document.documentElement = new El(); document.head = new El(); document.addEventListener = function(){};
  var window = {addEventListener: function(){}, removeEventListener: function(){}, innerWidth: 1400, innerHeight: 900, scrollX: 0, scrollY: 0, matchMedia: function(){ return {matches: false, addListener: function(){}}; }, getComputedStyle: function(){ return {}; }};
  var getComputedStyle = window.getComputedStyle, matchMedia = window.matchMedia;
  var location = {search: '', href: '', pathname: ''};
  var history = {replaceState: function(){}, pushState: function(){}};
  var navigator = {userAgent: 'headless'};
  var confirm = function(){ return false; }, alert = function(){};
  var MutationObserver = function(){}; MutationObserver.prototype.observe = function(){}; MutationObserver.prototype.disconnect = function(){};
  var ResizeObserver = MutationObserver, IntersectionObserver = MutationObserver;
  var Image = function(){}; var Event = function(){}; var DOMParser = function(){};
  var fetch = function(url, opts){ return HOST.fetch(url, opts, {Blob: Blob, b64ToBytes: b64ToBytes}); };
  // the page formats numbers for en-US; a server may not know locales, so say how
  (function(){
    var fmt = function(n, opts){
      var minF = opts && opts.minimumFractionDigits !== undefined ? opts.minimumFractionDigits : 0;
      var maxF = opts && opts.maximumFractionDigits !== undefined ? opts.maximumFractionDigits : Math.max(minF, 3);
      if(!isFinite(n)) return String(n);
      var neg = n < 0 || (n === 0 && 1 / n < 0 && false), v = Math.abs(n), f = Math.pow(10, maxF);
      v = Math.round(v * f) / f;
      var s = v.toFixed(maxF), p = s.split('.'), ip = p[0], fp = p[1] || '';
      while(fp.length > minF && fp.charAt(fp.length - 1) === '0') fp = fp.slice(0, -1);
      ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return (neg && (parseFloat(s) !== 0) ? '-' : '') + ip + (fp ? '.' + fp : '');
    };
    Number.prototype.toLocaleString = function(loc, opts){ return fmt(Number(this), opts); };
  })();
  if(!Array.prototype.flatMap) Array.prototype.flatMap = function(f, t){ return Array.prototype.concat.apply([], this.map(f, t)); };
  if(!Array.prototype.flat) Array.prototype.flat = function(){ return Array.prototype.concat.apply([], this); };
  if(!Object.fromEntries) Object.fromEntries = function(it){ var o = {}; it.forEach(function(kv){ o[kv[0]] = kv[1]; }); return o; };
  if(!String.prototype.padStart) String.prototype.padStart = function(n, c){ var s = String(this); c = c === undefined ? ' ' : String(c); while(s.length < n) s = c + s; return s; };
  if(!String.prototype.padEnd) String.prototype.padEnd = function(n, c){ var s = String(this); c = c === undefined ? ' ' : String(c); while(s.length < n) s += c; return s; };


// Minimal, dependency-free .xlsx writer. Produces a genuine Office Open XML workbook packed in an
// uncompressed (STORE) zip, so Excel opens it without the "format doesn't match" warning that
// SpreadsheetML .xls files trigger. No library to upload to the File Cabinet.
//
// sheets: [{ name, widths:[...], freeze:{cols, rows}, rows:[[cell, ...], ...] }]
// cell:   null | string | number | { v, s }   where s is a style key below
var XLSX = (() => {
  const STYLE_KEYS = ['default', 'bold', 'amt', 'cpm', 'amtBold', 'cpmBold', 'title', 'muted', 'pct', 'head', 'pct2', 'num2', 'cbold'];
  const STYLE_INDEX = {}; STYLE_KEYS.forEach((k, i) => { STYLE_INDEX[k] = i; });

  const STYLES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="4">' +
      '<numFmt numFmtId="164" formatCode="#,##0;(#,##0);&quot;-&quot;"/>' +
      '<numFmt numFmtId="165" formatCode="$0.000;($0.000);&quot;-&quot;"/>' +
      '<numFmt numFmtId="166" formatCode="0.0%"/>' +
      '<numFmt numFmtId="167" formatCode="0.00%"/>' +
    '</numFmts>' +
    '<fonts count="5">' +
      '<font><sz val="10"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="14"/><name val="Calibri"/></font>' +
      '<font><sz val="10"/><color rgb="FF6E7379"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><color rgb="FF6E7379"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="2"><border/><border><bottom style="thin"><color rgb="FF171A1C"/></bottom></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="13">' +
      '<xf numFmtId="0"   fontId="0" fillId="0" borderId="0" xfId="0"/>' +                         // default
      '<xf numFmtId="0"   fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +             // bold
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +     // amt
      '<xf numFmtId="165" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' + // cpm
      '<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' + // amtBold
      '<xf numFmtId="165" fontId="4" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' + // cpmBold
      '<xf numFmtId="0"   fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +             // title
      '<xf numFmtId="0"   fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +             // muted
      '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +     // pct
      '<xf numFmtId="0"   fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1">' +
        '<alignment horizontal="center"/></xf>' +                                                    // head
      '<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +     // pct2
      '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +     // num2
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" wrapText="1"/></xf>' +     // cbold: a centered bold heading
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
                            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const colName = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; };

  function sheetXml(sh) {
    let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
    if (sh.freeze && (sh.freeze.cols || sh.freeze.rows)) {
      const c = sh.freeze.cols || 0, r = sh.freeze.rows || 0;
      x += '<sheetViews><sheetView workbookViewId="0"><pane' +
        (c ? ' xSplit="' + c + '"' : '') + (r ? ' ySplit="' + r + '"' : '') +
        ' topLeftCell="' + colName(c) + (r + 1) + '" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>';
    }
    if (sh.widths && sh.widths.length) {
      x += '<cols>' + sh.widths.map((w, i) =>
        '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>';
    }
    x += '<sheetData>';
    sh.rows.forEach((row, ri) => {
      x += '<row r="' + (ri + 1) + '">';
      (row || []).forEach((cell, ci) => {
        if (cell === null || cell === undefined || cell === '') return;
        const c = (typeof cell === 'object') ? cell : { v: cell };
        if (c.v === null || c.v === undefined || c.v === '') return;
        const ref = colName(ci) + (ri + 1);
        const s = STYLE_INDEX[c.s || 'default'] || 0;
        if (typeof c.v === 'number' && isFinite(c.v)) {
          x += '<c r="' + ref + '" s="' + s + '"><v>' + c.v + '</v></c>';
        } else {
          x += '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(c.v) + '</t></is></c>';
        }
      });
      x += '</row>';
    });
    x += '</sheetData>';
    if (sh.merges && sh.merges.length) {
      x += '<mergeCells count="' + sh.merges.length + '">' +
        sh.merges.map(m => '<mergeCell ref="' + colName(m.c1) + (m.r1 + 1) + ':' + colName(m.c2) + (m.r2 + 1) + '"/>').join('') +
        '</mergeCells>';
    }
    if (sh.image) x += '<drawing r:id="rId1"/>';
    return x + '</worksheet>';
  }

  function build(sheets) {
    const names = sheets.map((s, i) => (s.name || ('Sheet' + (i + 1))).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31));
    const files = [];
    files.push(['[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Default Extension="png" ContentType="image/png"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((s, i) => s.image ? '<Override PartName="/xl/drawings/drawing' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : '').join('') +
      sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) +
        '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') +
      '</Types>']);
    files.push(['_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>']);
    files.push(['xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map((n, i) => '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') +
      '</sheets></workbook>']);
    files.push(['xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
        (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (sheets.length + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>']);
    files.push(['xl/styles.xml', STYLES_XML]);
    sheets.forEach((s, i) => {
      files.push(['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s)]);
      if (!s.image) return;
      const n = i + 1, cx = Math.round(s.image.w * 9525), cy = Math.round(s.image.h * 9525);
      files.push(['xl/worksheets/_rels/sheet' + n + '.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + n + '.xml"/></Relationships>']);
      files.push(['xl/drawings/_rels/drawing' + n + '.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image' + n + '.png"/></Relationships>']);
      files.push(['xl/drawings/drawing' + n + '.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + '<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + (s.image.row || 0) + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="' + cx + '" cy="' + cy + '"/>'
        + '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Graph"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
        + '<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>']);
      files.push(['xl/media/image' + n + '.png', s.image.bytes]);
    });
    return zip(files);
  }

  // ---- STORE-only zip ----
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

  function zip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    files.forEach(([name, content]) => {
      const nameB = enc.encode(name), data = (typeof content === 'string') ? enc.encode(content) : content, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nameB, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true);
      ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true); ch.setUint16(28, nameB.length, true);
      ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nameB);
      offset += 30 + nameB.length + data.length;
    });
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let o = 0; all.forEach(p => { out.set(p, o); o += p.length; });
    return out;
  }

  return { build };
})();




var __api=(function(){
  "use strict";
  const ENDPOINT = "NTS";
  const I = {chev:'<svg class="ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>', right:'<svg class="ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'};     // small icons for the nested-column arrows
  const GROUPS = ["Revenue","Variable expenses","Fixed expenses","Other income and expense","Income taxes","(unused)","ESOP related expenses"];
  // Account Groups added to the list in NetSuite arrive as definitions {code, name, kind, bucket} from the server,
  // so a new group never needs a change to this file. Codes below 100 are the built-in groups.
  const GDEF = {}, GNAME = {};      // GNAME: built-in group code -> its name exactly as spelled in the Account Groups list
  const groupKind = g => g<10 ? 'is' : g<100 ? 'bs' : (GDEF[g] ? GDEF[g].kind : 'is');
  const byName = (a,b) => a.name.localeCompare(b.name);
  const dynIS = () => Object.values(GDEF).filter(d=>d.kind==='is').sort(byName).map(d=>d.code);
  const dynBS = bucket => Object.values(GDEF).filter(d=>d.kind==='bs' && d.bucket===bucket).sort(byName).map(d=>d.code);
  function mergeGroupDefs(defs, names){ Object.assign(GNAME, names||{}); (defs||[]).forEach(d=>{ GDEF[d.code]=d; if(open[d.code]===undefined) open[d.code]=true; }); }
  // statement order: new groups sit after fixed expenses; taxes and ESOP sit below net operating income
  const sectionOrder = () => [0,1,2,...dynIS(),3];
  const $ = id => document.getElementById(id);
  // Dashboard mode (?dash=1, from the dashboard portlet): the statement only, as of the last closed month, fully collapsed,
  // showing the report this person last picked in the portlet (remembered in this browser).
  const DASH = new URLSearchParams(location.search).get('dash')==='1';
  const DASH_KEY = 'nts_is_dash_report';
  if(DASH) document.documentElement.classList.add('dash');

  let META = null, DATA = null, BSDATA = null;
  const state = {
    subs: new Set(), cols: [], preset: 'monthend', kind: 'is', asOf: null, basedOn: '', levels: {view:1, analyze:1}, layoutId: null, page: 0, qOpen: false, qOpenYr: {}, nLevel: 1,
    mode: 'view', sens: 'normal', oldOR: false, kpiPct: false,      // kpiPct: the KPI report shows % of Revenue under each period instead of CPM
    // dimension filters: Set of selected ids; 0 means untagged / no value
    pcs: null, deps: null, locs: null, mods: null, svcs: null
  };
  const open = {0:true,1:true,2:true,3:true,4:true,5:true,6:true,10:true,11:true,12:true,13:true,14:true,15:true,
                16:true,17:true,18:true,19:true,20:true,21:true,22:true,23:true,24:true,25:true,26:true};   // Analyze: which sections are expanded
  const isBS = () => state.kind==='bs';
  // How many statement rows carry a figure; the scheduled script uses it to stop an empty report being emailed.
  // null = cannot tell (balance sheet, pivot, or nothing drawn yet), which the caller treats as "not empty".
  function dataRows(){
    if(isBS() || isPivot() || !STMT_ROWS || !STMT_ROWS.length) return null;
    let n=0; STMT_ROWS.forEach(r=>{ if(r && Array.isArray(r.vals) && r.vals.some(v=>typeof v==='number' && isFinite(v) && v!==0)) n++; });
    return n;
  }
  const subsKey = () => [...state.subs].sort((a,b)=>a-b).join(',');
  // How much of the statement is showing, stepped with Expand and Collapse:
  //   0 = section totals only · 1 = parent accounts and accounts without children · 2 = children under their parents
  // Every report opens at 1, in View and in Analyze, with every section open. Accounts mode always shows everything.
  const level = () => state.levels[state.mode];
  const rollupOn = () => level() < 2;                                         // children hidden: one line per top-level account
  // true = every section open · null = every section closed · false = follow each section's own arrow (Analyze)
  const expandAllNow = () => state.mode==='view' ? (level()>=1 ? true : null) : false;
  const isOpenSection = (expandAll, g) => expandAll===true || (expandAll!==null && !!open[g]);
  const nMax = () => (isLayout() && curLayout() && curLayout().tx) ? 3 : 2;       // KPI: one more step opens CPM (or % of Revenue) under every period
  function syncStepper(){
    if(isPivot()){ $('stepIn').disabled=true; $('stepOut').disabled=true; $('stepper').title='A pivot shows what you dragged in'; return; }
    if(lNest() && curLayout().nest==='all'){
      const R=visibleCols(), anyKids=R.some(r=>r.hasKids);
      $('stepIn').disabled = !anyKids || state.nLevel>=nMax(); $('stepOut').disabled = !anyKids || state.nLevel<=0;
      $('stepper').title = ['Showing years only','Showing quarters under each year','Showing the months too','Showing the months, with '+tMetricName()+' under every row'][state.nLevel];
      return;
    }
    if(lNest()){
      const R=visibleCols(), anyKids=R.some(r=>r.hasKids), allOpen=state.qOpen && !Object.values(state.qOpenYr).some(v=>v===false);
      $('stepIn').disabled = !anyKids || allOpen; $('stepOut').disabled = !anyKids || (!state.qOpen && !Object.values(state.qOpenYr).some(v=>v===true));
      $('stepper').title = state.qOpen ? 'Showing the quarters under each year' : 'Showing years only';
      return;
    }
    const L=level();
    $('stepIn').disabled = L>=2; $('stepOut').disabled = L<=0;
    $('stepper').title = ['Showing section totals only','Showing parent accounts and accounts without children','Showing every account, children under their parents'][L];
  }
  // a report that is opened starts at the middle level, whatever the last one was left at
  function resetExpansion(){ state.nLevel=1; state.qOpen=false; state.qOpenYr={}; state.tOpen={}; state.levels={view:1, analyze:1}; Object.keys(open).forEach(k=>{ open[k]=true; });
    if(DASH){ state.nLevel=0; state.levels={view:0, analyze:0}; }      // the dashboard opens fully collapsed: section totals only
  }
  function stepLevel(d){
    if(lNest()){ if(curLayout().nest==='all') state.nLevel=Math.max(0,Math.min(nMax(),state.nLevel+d)); else state.qOpen = d>0; state.qOpenYr={}; state.tOpen={}; renderAll(); return; }
    const m=state.mode;
    const was=state.levels[m], now=Math.max(0,Math.min(2,was+d)); if(now===was) return;
    state.levels[m]=now;
    // in Analyze, going between 0 and 1 opens or closes every section; between 1 and 2 only the children come and go
    if(m==='analyze' && (was===0 || now===0)) Object.keys(open).forEach(k=>{ open[k]= now>=1; });
    renderAll();
  }

  // ---------- formatting ----------
  const usd = n => (n<0?"(":"")+Math.abs(Math.round(n)).toLocaleString('en-US')+(n<0?")":"");
  const cpm = n => (n<0?"(":"")+"$"+Math.abs(n).toFixed(3)+(n<0?")":"");
  const pct = n => (n*100).toFixed(1)+"%";
  let PDF_FIT = false;                             // Fit to page: shrink the type so each page of the report prints on one sheet
  let PDF_ORIENT = 'landscape';                    // the page the PDF is printed on: landscape or portrait (portrait fits fewer columns on a page)
  const portraitPdf = () => PDF_ORIENT==='portrait';
  // columns per page: portrait pages are shared out evenly (five columns become three and two, not four and one)
  // columns per page. Fit to page puts every column of a statement on its own sheet, however many there are (the type shrinks to suit);
  // portrait pages are shared out evenly (five columns become three and two, not four and one).
  const perPdfPage = (n, per) => PDF_FIT ? Math.max(1, n) : (portraitPdf() && n>per ? Math.ceil(n/Math.ceil(n/per)) : per);
  const pct2 = n => (n*100).toFixed(2)+"%";
  const isOrLabel = s => /\bOR\b/.test(String(s||'')) || /operating ratio/i.test(String(s||''));       // lines that are the operating ratio, whatever report they sit in                                 // the operating ratio is shown to the 100ths
  const esc = s => String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  let statusTimer=null;
  const status = (msg, err) => { if(HOST.status) HOST.status(msg, err);
    const s=$('status'); clearTimeout(statusTimer);
    s.textContent=msg||''; s.className='status'+(err?' err':'');
    if(msg && !err) statusTimer=setTimeout(()=>{ s.textContent=''; }, 6000);
  };

  // ---------- server ----------
  function call(action, params){
    const qs = new URLSearchParams(Object.assign({action}, params||{})).toString();
    const res = fetch(ENDPOINT + (ENDPOINT.indexOf('?')>=0?'&':'?') + qs, {credentials:'same-origin'});
    const text = res.text();
    let body; try { body = JSON.parse(text); } catch(e){ throw new Error('The server returned something unexpected (HTTP '+res.status+').'); }
    if(!body.ok) throw new Error(body.message || 'The request failed.');
    return body;
  }

  // ---------- lookups ----------
  const byId = list => { const m={}; (list||[]).forEach(x=>{ m[x.id]=x; }); return m; };
  let SUB, CLS, DEP, LOC, MOD, SVC;
  function depthOf(map, id){ let d=0; for(let x=map[id]; x && x.parent && map[x.parent]; x=map[x.parent]) d++; return d; }
  function descendants(map, id){
    const out=[id]; const kids={};
    Object.values(map).forEach(x=>{ (kids[x.parent]=kids[x.parent]||[]).push(x.id); });
    for(let i=0;i<out.length;i++) (kids[out[i]]||[]).forEach(k=>out.push(k));
    return out;
  }
  function treeOrder(list){
    const map=byId(list), kids={};
    list.forEach(x=>{ const p = map[x.parent] ? x.parent : 0; (kids[p]=kids[p]||[]).push(x); });
    Object.values(kids).forEach(a=>a.sort((p,q)=>p.name.localeCompare(q.name)));
    const out=[]; const walk=(p,d)=>(kids[p]||[]).forEach(x=>{ out.push({x,d}); walk(x.id,d+1); });
    walk(0,0); return out;
  }

  // ---------- filter definitions ----------
  // server: changing it refetches. options(): [{id,label,depth,untag,note}]
  const FILTERS = [
    { key:'subs', label:'Subsidiaries', server:true, cascade:true,
      options:()=>treeOrder(META.subsidiaries).map(({x,d})=>({id:x.id,label:x.name,depth:d,note:x.elim?'elimination':''})) },
    'sep',
    { key:'pcs', label:'Profit center', untagged:true, untagLabel:'No profit center', options:()=>pcOptions() },
    { key:'deps', label:'Department', untagged:true, options:()=>dimOpts(3,DEP) },
    { key:'locs', label:'Location', untagged:true, options:()=>dimOpts(4,LOC) },
    { key:'mods', label:'Mode', untagged:true, options:()=>dimOpts(5,MOD) },
    { key:'svcs', label:'Service type', untagged:true, options:()=>dimOpts(6,SVC) }
  ];
  const DIM_COL = {pcs:2, deps:3, locs:4, mods:5, svcs:6};

  function present(col){ const s=new Set(); DATA.rows.forEach(r=>s.add(r[col])); DATA.miles.forEach(m=>{ if(col===2) s.add(m[1]); }); return [...s]; }
  function dimOpts(col,map){ return present(col).filter(Boolean).map(id=>({id,label:map[id]?map[id].name:('#'+id)}))
                                    .sort((a,b)=>a.label.localeCompare(b.label)); }
  function pcParent(cls){ return (CLS[cls] && CLS[cls].parent && CLS[cls]) ? CLS[cls].parent : 0; }
  // The profit center list is a tree: a group row (virt: it only stands for the profit centers under it, so it is never
  // an id in the selection unless it has postings of its own: then its own id rides along with its members) with its
  // members indented beneath. Profit centers with no group sit at the left edge.
  function pcOptions(){
    const have=new Set(present(2).filter(Boolean)), keepIds=new Set(have);
    have.forEach(id=>{ for(let x=CLS[id]; x && x.parent && CLS[x.parent]; x=CLS[x.parent]) keepIds.add(x.parent); });
    const list=(META.classes||[]).filter(x=>keepIds.has(x.id)), out=[];
    treeOrder(list).forEach(({x,d})=>{
      const fam=descendants(CLS,x.id).filter(c=>have.has(c));              // the group's profit centers, and the group itself if it has postings
      if(fam.some(c=>c!==x.id)) out.push({id:x.id, label:x.name, depth:d, virt:true, members:fam, self:have.has(x.id)});
      else out.push({id:x.id, label:x.name, depth:d});
    });
    have.forEach(id=>{ if(!CLS[id]) out.push({id, label:'#'+id, depth:0}); });         // tagged to a class the list doesn't carry
    return out;
  }
  function allIds(f){ const ids=f.options().filter(o=>!o.virt || o.self).map(o=>o.id); if(f.untagged) ids.push(0); return ids; }

  // ---------- dropdown rendering ----------
  function summary(f){
    const sel = state[f.key], total = allIds(f).length;
    if(!sel || sel.size===total) return 'All';
    if(sel.size===0) return 'None';
    const lab = id => id===0 ? (f.untagLabel||'Untagged') : ((f.options().find(o=>o.id===id)||{}).label||id);
    if(f.key==='periods'){
      const full = yearsInOrder().find(y=>{ const m=META.periods.filter(p=>p.year===y.id); return y.id && m.length===sel.size && m.every(p=>sel.has(p.id)); });
      if(full) return full.name;
      const ordered = META.periods.filter(p=>sel.has(p.id)).reverse();
      return ordered.length<=3 ? ordered.map(p=>p.name).join(', ') : ordered[0].name+' – '+ordered[ordered.length-1].name+' ('+ordered.length+')';
    }
    if(f.key==='pcs'){
      const g=f.options().find(o=>o.virt && o.members.length===sel.size && o.members.every(m=>sel.has(m)));
      if(g) return g.label;
    }
    return sel.size<=2 ? [...sel].map(lab).join(', ') : sel.size+' of '+total;
  }

  function renderFilters(){
    // the server-side filter (subsidiaries) sits in the report bar beside Columns; the rest stay in their own row
    const main=[], host=[];
    FILTERS.forEach((f,fi)=>{
      if(f==='sep') return;
      const sel = state[f.key];
      const cap = f.cap ? f.cap() : 0;
      const atCap = cap && sel.size>=cap;
      let opts = '';
      if(f.untagged) opts += '<label class="untag"><input type="checkbox" data-f="'+fi+'" data-v="0"'+(sel.has(0)?' checked':'')+'>'+(f.untagLabel||'Untagged')+'</label>';
      if(f.key==='periods'){ opts += periodOptions(fi, sel, atCap); }
      else f.options().forEach(o=>{
        if(o.virt){                                   // a group: ticked when every member is, partly ticked when some are
          const n=o.members.filter(m=>sel.has(m)).length;
          opts += '<label class="pgrp" style="padding-left:'+(14+(o.depth||0)*16)+'px">'
               + '<input type="checkbox" data-f="'+fi+'" data-g="'+o.id+'"'+(n===o.members.length?' checked':'')+(n && n<o.members.length?' data-partial="1"':'')+'>'
               + esc(o.label)+'</label>';
          return;
        }
        const on = sel.has(o.id), dis = atCap && !on;
        opts += '<label'+(dis?' class="disabled"':'')+' style="padding-left:'+(14+(o.depth||0)*16)+'px">'
             + '<input type="checkbox" data-f="'+fi+'" data-v="'+o.id+'"'+(on?' checked':'')+(dis?' disabled':'')+'>'
             + esc(o.label)+(o.note?' <span class="note">'+esc(o.note)+'</span>':'')+'</label>';
      });
      (f.server?host:main).push('<div class="dd'+(f.server?' server':'')+'" data-f="'+fi+'">'
        + '<button type="button" aria-haspopup="true" aria-expanded="false"><span class="lab">'+f.label+'</span>'
        + '<span class="val">'+esc(summary(f))+'</span></button>'
        + '<div class="panel" hidden><div class="acts">'
        + (f.cap ? '' : '<button type="button" data-all="'+fi+'">Select all</button>')
        + '<button type="button" data-none="'+fi+'">Clear</button>'
        + (f.cap ? '<span class="cap">up to '+cap+'</span>' : '')
        + '</div>'+opts+'</div></div>');
    });
    const anyOn = FILTERS.some(f=>f!=='sep' && state[f.key] && state[f.key].size!==allIds(f).length) || state.sens!=='normal';      // the subsidiaries and the sensitivity count too
    $('resetHost').innerHTML='<button type="button" class="btn sm ghost fresh" id="resetFilters"'+(anyOn?'':' disabled')+' title="'+(anyOn?'Set every filter, subsidiaries included, and the sensitivity back to their starting values':'No filters are set')+'">Reset filters</button>';
    $('filters').innerHTML=main.join(''); $('subsHost').innerHTML=host.join('');
    markPartial();
  }

  // Period list grouped under fiscal years. A year row selects every month in it; if that would
  // pass the period cap, the year replaces the current selection.
  function yearsInOrder(){
    const ys = (META.years||[]).filter(y=>META.periods.some(p=>p.year===y.id))
      .slice().sort((a,b)=> a.start < b.start ? 1 : -1);          // newest fiscal year first
    if(META.periods.some(p=>!p.year)) ys.push({id:0, name:'Other periods'});
    return ys;
  }
  function periodOptions(fi, sel, atCap){
    let h='';
    yearsInOrder().forEach(y=>{
      const months = META.periods.filter(p=>p.year===y.id);
      const n = months.filter(p=>sel.has(p.id)).length;
      if(y.id) h += '<label class="year"><input type="checkbox" data-f="'+fi+'" data-year="'+y.id+'"'
        + (n===months.length?' checked':'') + (n>0&&n<months.length?' data-partial="1"':'') + '>'
        + esc(y.name) + ' <span class="note">'+months.length+' periods</span></label>';
      months.forEach(p=>{
        const on=sel.has(p.id), dis=atCap&&!on;
        h += '<label'+(dis?' class="disabled"':'')+' style="padding-left:'+(y.id?34:14)+'px">'
          + '<input type="checkbox" data-f="'+fi+'" data-v="'+p.id+'"'+(on?' checked':'')+(dis?' disabled':'')+'>'
          + esc(p.name)+(p.closed?' <span class="note">closed</span>':'')+'</label>';
      });
    });
    return h;
  }
  function markPartial(){
    document.querySelectorAll('input[data-partial="1"]').forEach(i=>{ i.indeterminate=true; });
  }

  let openSnapshot = null;
  function closeAll(){
    document.querySelectorAll('.dd[data-open="true"]').forEach(dd=>{
      dd.dataset.open='false'; dd.querySelector('.panel').hidden=true;
      dd.querySelector('button').setAttribute('aria-expanded','false');
      const f = FILTERS[+dd.dataset.f];
      if(f.server && openSnapshot && openSnapshot.key===f.key && openSnapshot.val !== [...state[f.key]].sort().join(',')) loadData();
    });
    openSnapshot = null;
  }

  // ---------- data loading ----------
  function loadData(){
    if(isBS()) return loadBS();
    const periods = neededPeriods(), subs = [...state.subs];
    if(!subs.length){ status('Pick at least one subsidiary.', true); return; }
    if(!periods.length){ status('None of these columns covers a period that exists in NetSuite.', true); return; }
    $('body').classList.add('loading'); $('exportBtn').disabled=true;
    status('Loading '+periods.length+' month'+(periods.length>1?'s':'')+'…');
    try{
      const t0 = performance.now();
      DATA = call('data', {periods:periods.join(','), subs:subs.join(',')});
      DATA.subsKey = subsKey(); mergeGroupDefs(DATA.groupDefs, DATA.groupNames);
      REVCACHE=null;
      // reset dimension filters to everything present in the new data
      FILTERS.forEach(f=>{ if(f!=='sep' && !f.server) state[f.key] = new Set(allIds(f)); });
      const info = DATA.rows.length.toLocaleString()+' summary rows · '+DATA.accounts.length+' accounts on the statement · loaded in '
        + ((performance.now()-t0)/1000).toFixed(1)+'s';
      status('');   // warnings now show in Review; nothing persistent under the header
      $('exportBtn').disabled=false;
      renderFilters(); renderAll();
    } catch(e){
      status(e.message, true);
    } finally {
      $('body').classList.remove('loading');
    }
  }


  function loadBS(){
    const periods = neededPeriods(), subs = [...state.subs];
    if(!subs.length){ status('Pick at least one subsidiary.', true); return; }
    if(!periods.length){ status('None of these columns covers a period that exists in NetSuite.', true); return; }
    $('body').classList.add('loading'); $('exportBtn').disabled=true;
    status('Loading balances…');
    try{
      BSDATA = call('bsdata', {periods:periods.join(','), subs:subs.join(',')});
      BSDATA.subsKey = subsKey(); mergeGroupDefs(BSDATA.groupDefs, BSDATA.groupNames);
      status(''); $('exportBtn').disabled=false;
      renderAll();
    } catch(e){
      status(e.message, true);
    } finally {
      $('body').classList.remove('loading');
    }
  }

  // ---------- aggregation ----------
  // Location, mode and service type describe the operation, so narrowing them prorates miles.
  // Department classifies cost, not miles, so it never shrinks the denominator.
  // Department, location, mode or service type narrowed? Then a profit center's miles count only where some of
  // its lines survive the filter. With none narrowed, its miles count whether or not it has dollars that month.
  function dimsNarrowed(){
    if(typeof DIMFREEZE!=='undefined' && DIMFREEZE!==null) return DIMFREEZE;
    return ['deps','locs','mods','svcs'].some(k=>{ const f=FILTERS.find(x=>x.key===k); return state[k].size !== allIds(f).length; });
  }
  function opsNarrowed(){
    if(typeof OPSFREEZE!=='undefined' && OPSFREEZE!==null) return OPSFREEZE;
    return ['locs','mods','svcs'].some(k=>{ const f=FILTERS.find(x=>x.key===k); return state[k].size !== allIds(f).length; });
  }
  function keep(r, ignoreDept){
    if(!state.pcs.has(r[2])) return false;
    for(const k of ['deps','locs','mods','svcs']){
      if(ignoreDept && k==='deps') continue;
      if(!state[k].has(r[DIM_COL[k]])) return false;
    }
    return true;
  }
  // Operating ratio = (operating expenses − fuel surcharge revenue) ÷ (revenue − fuel surcharge revenue).
  // Fuel surcharge revenue is account 4100.
  const FSC_ACCOUNT = '4100';
  // "Use Old OR": (linehaul + accessorial revenue − net operating income) ÷ (linehaul + accessorial revenue). Linehaul is 4130, accessorial 4080.
  const OLD_OR_ROOTS = ['4130','4080'];
  // those two accounts and everything beneath them in the chart (child accounts, inactive ones too: they still hold old postings)
  let _oldOrCache=null;
  function oldOrAccounts(){
    const list=(typeof CH!=='undefined' && CH && CH.list) ? CH.list : [], key=list.length;
    if(_oldOrCache && _oldOrCache.k===key) return _oldOrCache.v;
    const kids={}; list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const out=new Set(OLD_OR_ROOTS), walk=a=>{ out.add(a.num); (kids[a.id]||[]).forEach(walk); };
    OLD_OR_ROOTS.forEach(n=>{ const a=list.find(x=>x.num===n); if(a) walk(a); });
    _oldOrCache={k:key, v:[...out]}; return _oldOrCache.v;
  }
  const oldOr = (lh, rev, exp) => lh ? (lh-(rev-exp))/lh : null;
  const sign = g => g===0 ? -1 : 1;    // revenue shown positive; everything else debit-positive

  // restrict: optional Set of profit center ids — used to build one section per profit center
  function compute(restrict, page){
    const NP = DATA.periods.length, A = DATA.accounts;
    const z = () => new Float64Array(NP);
    const byAcct = A.map(z), grp = {}; [0,1,2,3,4,5,6,...dynIS()].forEach(c=>{ grp[c]=z(); });
    const pcRev={}, pcAll={}, pcExp={}, pcOps={}, pcOn=new Set(), pcLive={}, pcFsc={}, pcLha={};
    const isFsc = A.map(a=>a[0]===FSC_ACCOUNT), fsc = z();
    const oldAcc = new Set(oldOrAccounts()), isLha = A.map(a=>oldAcc.has(a[0])), lha = z();      // linehaul + accessorial revenue, for the old operating ratio
    const bump=(o,k,p,v)=>{ (o[k]=o[k]||z())[p]+=v; };
    DATA.rows.forEach(r=>{
      const g=A[r[1]][2], v=r[7]*sign(g);
      if(g===0){
        bump(pcAll,r[2],r[0],v);
        if(keep(r,true)) bump(pcOps,r[2],r[0],v);     // revenue kept by everything except department
      }
      if(!keep(r) || (restrict && !restrict.has(r[2]))) return;
      pcOn.add(r[2]); bump(pcLive,r[2],r[0],1);
      byAcct[r[1]][r[0]]+=v; (grp[g]||(grp[g]=z()))[r[0]]+=v;
      if(isFsc[r[1]]){ fsc[r[0]]+=v; bump(pcFsc,r[2],r[0],v); }
      if(isLha[r[1]]){ lha[r[0]]+=v; bump(pcLha,r[2],r[0],v); }
      if(g===0) bump(pcRev,r[2],r[0],v); else if(g!==4 && g!==6) bump(pcExp,r[2],r[0],v);
    });
    // A profit center's miles count when any of its lines survive the filters in that period,
    // prorated by revenue share only when location, mode or service type is narrowed.
    const narrowed = opsNarrowed(), dimFiltered = dimsNarrowed();
    const miles=z(), pcMiles={};
    DATA.miles.forEach(([p,c,v])=>{
      if(!state.pcs.has(c)) return;
      if(restrict && !restrict.has(c)) return;
      if(dimFiltered && !(pcLive[c] && pcLive[c][p])) return;
      let share=1;
      if(narrowed){ const all=pcAll[c]?pcAll[c][p]:0, kept=pcOps[c]?pcOps[c][p]:0; share = all ? Math.max(0,Math.min(1,kept/all)) : 1; }
      bump(pcMiles,c,p,v*share); miles[p]+=v*share;
    });
    const exp=z(), noi=z(), ni=z(), nia=z(), dyn=dynIS();
    for(let p=0;p<NP;p++){
      exp[p]=grp[1][p]+grp[2][p]+grp[3][p];
      dyn.forEach(c=>{ exp[p]+=grp[c][p]; });          // a new group is an expense-style section
      noi[p]=grp[0][p]-exp[p];
      ni[p]=noi[p]-grp[4][p];          // before ESOP
      nia[p]=ni[p]-grp[6][p];          // after ESOP
    }
    const hasEsop = grp[6].some(v=>Math.abs(v)>=0.5);
    // EBITDAE, as the statement has always defined it: net income after ESOP expenses, plus interest (net), income taxes, depreciation and
    // amortization and all ESOP related expenses, plus operating lease expense on trucks and trailers, less ESOP cash compensation and less cash payments for SARs.
    const ebitdae=z(), nIdx={}; A.forEach((a,i)=>{ nIdx[a[0]]=i; });
    const sumN=(nums,p)=>nums.reduce((s,n)=>s+(nIdx[n]!==undefined ? byAcct[nIdx[n]][p] : 0), 0);
    const sarsOk = DATA.sars && !dimsNarrowed() && state.pcs.size===allIds(FILTERS.find(f=>f.key==='pcs')).length;     // a company-level figure: left out when the view is narrowed
    for(let p=0;p<NP;p++){
      ebitdae[p]=nia[p]+sumN(QS_INT,p)+grp[4][p]+sumN(QS_DA,p)+grp[6][p]+sumN(EB_LEASE,p)-sumN(EB_ESOP_CASH,p)-(sarsOk ? (DATA.sars[p]||0) : 0);
    }
    const out={NP,byAcct,grp,miles,exp,noi,ni,nia,ebitdae,hasEsop,pcRev,pcExp,pcMiles,pcOn,narrowed,fsc,pcFsc,lha,pcLha};
    if(isLayout()){        // a layout: one page, and the company's miles whatever the filters (as the old report did)
      out.page = page!==undefined ? page : (state.page||0);
      const cm=z(); DATA.miles.forEach(m=>{ cm[m[0]]+=m[2]; }); out.miles=cm;
    }
    return out;
  }

  // ======================================================================================
  // Columns
  //
  // A column is either a bucket of months — month, quarter, fiscal year, year to date, range
  // total, monthly average — or a comparison of two bucket columns (difference, % change).
  // compute() totals by month; project() turns those month totals into column values.
  // ======================================================================================
  const MAX_COLUMNS = 100;
  const COLTYPES = [
    ['month',  'Month'],
    ['quarter','Quarter'],
    ['year',   'Fiscal year'],
    ['ytd',    'Year to date'],
    ['range',  'Range total'],
    ['avg',    'Monthly average'],
    ['diff',   'Difference'],
    ['pchg',   '% change']
  ];
  // [id, name shown, group]. The ids are what saved state and the code refer to; only the names changed.
  const PRESET_GROUPS = ['Month End','Other Reports'];
  const PRESETS = [
    ['p12',       'Income Statement (12 Month)',    'Month End'],
    ['monthend',  'Income Statement',               'Month End'],
    ['bs',        'Balance Sheet',                  'Month End'],
    ['yoy_month', 'Year Over Year — Month',         'Other Reports'],
    ['yoy_ytd',   'Year Over Year — Year to Date',  'Other Reports'],
    ['fy_months', 'Fiscal Year by Month',           'Other Reports'],
    ['fys',       'Fiscal Years',                   'Other Reports'],
    ['quarters',  'Quarters This Fiscal Year',      'Other Reports']
  ];
  const isCompare = t => t==='diff' || t==='pchg';
  let UID = 1;
  let PER = {}, PYM = {}, YEAR = {}, QTR = {};

  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const ym = iso => iso.slice(0,7);
  const ymShift = (iso, n) => { const y=+iso.slice(0,4), m=+iso.slice(5,7)-1+n; const d=new Date(y, m, 1);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); };
  const ymLabel = s => MON[+s.slice(5,7)-1]+' '+s.slice(0,4);
  const today = () => new Date().toISOString().slice(0,10);

  // The whole income and expense chart of accounts, as the server sent it.
  let CH={byId:{}, list:[], bsList:[]};          // list: income statement accounts; bsList: balance sheet accounts
  function indexChart(){
    const all=(META.chart||[]).slice().sort((a,b)=>String(a.num).localeCompare(String(b.num),undefined,{numeric:true}));
    CH={byId:{}, list:all.filter(a=>!a.bs), bsList:all.filter(a=>a.bs)};
    all.forEach(a=>{ CH.byId[a.id]=a; });
  }
  function indexPeriods(){
    PER={}; PYM={}; YEAR={}; QTR={};
    META.periods.forEach(p=>{ PER[p.id]=p; PYM[ym(p.start)]=p; });
    (META.years||[]).forEach(y=>{ YEAR[y.id]=y; });
    (META.quarters||[]).forEach(q=>{ QTR[q.id]=q; });
  }
  // the month n months away from a given month; returns {id|null, ym, name}
  function monthAt(fromId, n){
    const target = ymShift(PER[fromId].start, n), p = PYM[target];
    return p ? {id:p.id, ym:target, name:p.name} : {id:null, ym:target, name:ymLabel(target)};
  }
  const monthsAsc = () => META.periods.slice().sort((a,b)=> a.start<b.start?-1:1);
  const yearsAsc = () => (META.years||[]).slice().sort((a,b)=> a.start<b.start?-1:1);
  const quartersAsc = () => (META.quarters||[]).slice().sort((a,b)=> a.start<b.start?-1:1);

  // the month we are in; failing that the latest month that has started, then any month
  function defaultAsOf(){
    const t=today(), cur=META.periods.find(p=>p.start<=t && p.end && t<=p.end);
    if(cur) return cur.id;
    const started=META.periods.filter(p=>p.start<=t).sort((a,b)=>a.start<b.start?1:-1);
    return (started[0]||META.periods[0]||{}).id;
  }

  // the last month marked closed in NetSuite; if none is, the month before this one
  function lastClosedAsOf(){
    const t=today(), closed=META.periods.filter(p=>p.closed && p.start<=t).sort((a,b)=>a.start<b.start?1:-1);
    if(closed[0]) return closed[0].id;
    const before=META.periods.filter(p=>p.end && p.end<t).sort((a,b)=>a.start<b.start?1:-1);
    return (before[0] || {}).id || defaultAsOf();
  }

  // Which statement a report is. A balance sheet's "month" columns hold the balance at that month end.
  function kindOfPreset(key){
    if(key==='bs') return 'bs';
    if(String(key).indexOf('layout:')===0) return 'layout';
    if(String(key).indexOf('saved:')===0){ const r=savedById(key); return r && r.def && r.def.kind==='bs' ? 'bs' : 'is'; }
    return key==='custom' ? state.kind : 'is';
  }
  const dateLabel = p => { const [y,m,d]=p.end.split('-').map(Number); return MON[m-1]+' '+d+', '+y; };
  // ---- presets ----
  function buildPreset(key, asOf){
    const P=PER[asOf]; if(!P) return [];
    if(String(key).indexOf('saved:')===0){ const r=savedById(key); return r && r.def ? fromTemplate(r.def.cols, asOf) : []; }
    const mk = o => Object.assign({uid:UID++}, o);
    const m = n => { const x=monthAt(asOf,n); return mk({type:'month', period:x.id, ym:x.ym}); };
    const ytd = n => { const x=monthAt(asOf,n); return mk({type:'ytd', asOf:x.id, ym:x.ym}); };
    const cmp = (type,a,b) => mk({type, a:a.uid, b:b.uid});
    if(String(key).indexOf('layout:')===0){
      const lr=layoutById(String(key).slice(7)), dl=defaultLayout(String(key).slice(7));
      if(lr && lr.def && lr.def.cols) return fromTemplate(lr.def.cols, asOf);
      if(dl && dl.cols) return buildPreset(dl.cols, asOf);
      return [m(0), m(-12), ytd(0), ytd(-12), ytd(-24)];   // month, last year's month, three years to date
    }
    const ys = yearsAsc(), yi = ys.findIndex(y=>y.id===P.year);
    switch(key){
      case 'monthend': return [m(0), m(-12), ytd(0), ytd(-12), ytd(-24)];
      case 'bs': return [m(0)];                  // the balance at the As of month end
      case 'p12': {
        const cols=[]; for(let n=0;n>=-11;n--) cols.push(m(n));          // most recent month first
        const f=monthAt(asOf,-11);
        cols.push(mk({type:'range', from:f.id, fromYm:f.ym, to:asOf, toYm:ym(P.start), name:'12-month total'}));
        cols.push(mk({type:'avg',   from:f.id, fromYm:f.ym, to:asOf, toYm:ym(P.start), name:'Monthly average'}));
        return cols;
      }
      case 'yoy_month': { const a=m(0), b=m(-12); return [a, b, cmp('diff',a,b), cmp('pchg',a,b)]; }
      case 'yoy_ytd':   { const a=ytd(0), b=ytd(-12); return [a, b, cmp('diff',a,b), cmp('pchg',a,b)]; }
      case 'fy_months': {
        const cols=monthsAsc().filter(p=>p.year===P.year && p.start<=P.start).reverse()
          .map(p=>mk({type:'month', period:p.id, ym:ym(p.start)})).slice(0, MAX_COLUMNS-1);
        cols.push(mk({type:'ytd', asOf, ym:ym(P.start)}));
        return cols;
      }
      case 'kpi': {          // the year to date, then each year: quarters newest first, each with its months beneath it
        const cols=[mk({type:'ytd', asOf, ym:ym(P.start)})];
        const addQ = (yr, now) => quartersAsc().filter(q=>META.periods.some(p=>p.quarter===q.id && p.year===yr) && (!now || q.start<=P.start)).reverse().forEach(q=>{
          cols.push(mk({type:'quarter', quarter:q.id}));
          monthsAsc().filter(p=>p.quarter===q.id && (!now || p.start<=P.start)).reverse().forEach(p=>cols.push(mk({type:'month', period:p.id, ym:ym(p.start)})));
        });
        addQ(P.year, true);
        ys.filter((y,i)=>yi>=0 && i<yi).slice(-4).reverse().forEach(y=>{ cols.push(mk({type:'year', year:y.id})); addQ(y.id, false); });
        return cols;
      }
      case 'roa': {          // this fiscal year: the year to date, then each quarter so far (newest first) with its months so far beneath it
        const cols=[mk({type:'ytd', asOf, ym:ym(P.start)})];
        quartersAsc().filter(q=>q.start<=P.start && META.periods.some(p=>p.quarter===q.id && p.year===P.year)).reverse().forEach(q=>{
          cols.push(mk({type:'quarter', quarter:q.id}));
          monthsAsc().filter(p=>p.quarter===q.id && p.start<=P.start).reverse().forEach(p=>cols.push(mk({type:'month', period:p.id, ym:ym(p.start)})));
        });
        return cols;
      }
      case 'ann': {          // this year to date and its quarters, then every completed fiscal year NetSuite has, each followed by its quarters: newest on the left
        const qOf = yr => quartersAsc().filter(q=>META.periods.some(p=>p.quarter===q.id && p.year===yr)).map(q=>mk({type:'quarter', quarter:q.id}));
        const cols=[mk({type:'ytd', asOf, ym:ym(P.start)})];                       // most recent on the left: this year to date, then its quarters newest first
        cols.push(...qOf(P.year).reverse());
        ys.filter((y,i)=>yi>=0 && i<yi).slice(-19).reverse().forEach(y=>{ cols.push(mk({type:'year', year:y.id})); cols.push(...qOf(y.id).reverse()); });
        return cols;
      }
      case 'qsum': {          // every quarter of this fiscal year and the two before it, oldest first
        const yrs=new Set([P.year-2, P.year-1, P.year]);
        return quartersAsc().filter(q=>META.periods.some(p=>p.quarter===q.id && yrs.has(p.year))).map(q=>mk({type:'quarter', quarter:q.id}));
      }
      case 'fin': {
        const cols=ys.filter((y,i)=>yi>=0 && i<yi).slice(-8).map(y=>mk({type:'year', year:y.id}));
        quartersAsc().filter(q=>META.periods.some(p=>p.quarter===q.id && p.year===P.year)).forEach(q=>cols.push(mk({type:'quarter', quarter:q.id})));
        cols.push(mk({type:'ytd', asOf, ym:ym(P.start)}));
        return cols;
      }
      case 'fys': return ys.slice(Math.max(0,yi-2), yi+1).reverse().map(y=>mk({type:'year', year:y.id}));
      case 'quarters': {
        const cols=quartersAsc().filter(q=>q.start<=P.start && META.periods.some(p=>p.quarter===q.id && p.year===P.year))
          .reverse().map(q=>mk({type:'quarter', quarter:q.id}));
        cols.push(mk({type:'ytd', asOf, ym:ym(P.start)}));
        return cols;
      }
    }
    return [];
  }

  // ---- resolution: spec -> {label, sub, kind, months[], empty} ----
  function rangeMonths(fromYm, toYm){
    const lo = fromYm<=toYm?fromYm:toYm, hi = fromYm<=toYm?toYm:fromYm;
    return monthsAsc().filter(p=>{ const k=ym(p.start); return k>=lo && k<=hi; }).map(p=>p.id);
  }
  function rangeLabel(fromYm, toYm){
    if(fromYm===toYm) return ymLabel(fromYm);
    return fromYm.slice(0,4)===toYm.slice(0,4)
      ? MON[+fromYm.slice(5,7)-1]+'–'+ymLabel(toYm)
      : ymLabel(fromYm)+' – '+ymLabel(toYm);
  }
  function resolve(spec, byUid){
    let months=[], label='', kind='sum';
    switch(spec.type){
      case 'month':   months = spec.period ? [spec.period] : [];
                      label = spec.period ? (isBS() ? dateLabel(PER[spec.period]) : PER[spec.period].name) : ymLabel(spec.ym); break;
      case 'quarter': months = META.periods.filter(p=>p.quarter===spec.quarter).map(p=>p.id);
                      label = QTR[spec.quarter] ? QTR[spec.quarter].name : 'Quarter'; break;
      case 'year': {
        // a fiscal year runs to the As of month at most, so the current year reads "through" it
        const y=YEAR[spec.year], all=monthsAsc().filter(p=>p.year===spec.year);
        const cut = PER[state.asOf] ? PER[state.asOf].start : today();
        const done=all.filter(p=>p.start<=cut);
        months = done.map(p=>p.id);
        label = (y?y.name:'Fiscal year') + (done.length && done.length<all.length ? ' (through '+done[done.length-1].name+')' : '');
        break;
      }
      case 'ytd': {
        const p = spec.asOf && PER[spec.asOf];
        if(p) months = monthsAsc().filter(x=>x.year===p.year && x.start<=p.start).map(x=>x.id);
        label = 'YTD '+(p ? p.name : ymLabel(spec.ym));
        break;
      }
      case 'range': case 'avg':
        months = rangeMonths(spec.fromYm, spec.toYm);
        label = spec.name || ((spec.type==='avg'?'Avg ':'')+rangeLabel(spec.fromYm, spec.toYm));
        kind = spec.type==='avg' ? 'avg' : 'sum';
        break;
      case 'diff': case 'pchg': {
        const a=byUid[spec.a], b=byUid[spec.b];
        const la = a ? resolve(a,byUid).label : '?', lb = b ? resolve(b,byUid).label : '?';
        return {spec, kind:spec.type, label: (spec.type==='pchg' ? '% change: ' : 'Change: ')+la+' vs '+lb,
                sub: spec.type==='diff' ? ['Change','CPM'] : ['% change',''],
                a:spec.a, b:spec.b};
      }
    }
    return {spec, kind, label, months, empty: !months.length, sub:['Amount','CPM']};
  }
  // A layout can nest quarter columns under the year (or year to date) column of the same fiscal year, ahead of them in the list.
  // They roll up and unroll with the Collapse and Expand buttons, or one year at a time from its own arrow.
  const lNest  = () => isLayout() && !!(curLayout() && curLayout().nest);
  const lNoCpm = () => isLayout() && !!(curLayout() && curLayout().noCpm);
  // A report can ask for big, centered column headings with the month spelled out (the KPI report): September 2026, not Sep 2026
  const bigHeads = () => isLayout() && !!(curLayout() && curLayout().fullMonths);
  const MONTHS_FULL = {Jan:'January',Feb:'February',Mar:'March',Apr:'April',Jun:'June',Jul:'July',Aug:'August',Sep:'September',Oct:'October',Nov:'November',Dec:'December'};
  const colName = s => bigHeads() ? String(s==null?'':s).replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, m=>MONTHS_FULL[m]) : s;
  // Extra columns beside CPM, each headed with its text (for example % of Revenue). A row fills them from the
  // hidden calculation lines named in its xc, formatted as its xfmt says: pct, usd or num.
  const xcolLabels = () => (isLayout() && !lNoCpm() && !isT() && curLayout() && Array.isArray(curLayout().xcols)) ? curLayout().xcols.map(String) : [];
  const xText = (row,i,k) => {
    const col=row && row.xs && row.xs[k], v=col ? col[i] : null;
    if(v===null || v===undefined || isNaN(v)) return '';
    const f=row.xf && row.xf[k];
    return f==='usd' ? '$'+usd(v) : f==='num' ? Math.round(v).toLocaleString('en-US') : pct(v);
  };
  function visibleCols(){
    const R=resolvedCols(); if(!lNest()) return R;
    const fy = r => (r.months && r.months.length && PER[r.months[0]]) ? PER[r.months[0]].year : null;
    const mode=curLayout().nest;                       // true: quarters under their year; 'months': months under their quarter; 'all': both
    R.forEach((r,i)=>{
      r.nestOf=null; r.hasKids=false; r.open=false; r.nestDepth=0;
      if(mode==='months' || mode==='all'){
        if(mode==='all' && r.spec.type==='quarter'){
          const yr=fy(r);
          for(let j=i-1;j>=0;j--){ const p=R[j]; if((p.spec.type==='year'||p.spec.type==='ytd') && fy(p)===yr && yr!==null){ r.nestOf=p.spec.uid; p.hasKids=true; break; } }
          return;
        }
        if(r.spec.type!=='month' || !r.months || !r.months.length) return;
        for(let j=i-1;j>=0;j--){ const p=R[j]; if(p.spec.type==='quarter' && p.months && p.months.includes(r.months[0])){ r.nestOf=p.spec.uid; p.hasKids=true; break; } }
        return;
      }
      if(r.spec.type!=='quarter') return;
      const yr=fy(r);
      for(let j=i-1;j>=0;j--){ const p=R[j]; if((p.spec.type==='year'||p.spec.type==='ytd') && fy(p)===yr && yr!==null){ r.nestOf=p.spec.uid; p.hasKids=true; break; } }
    });
    const by={}; R.forEach(r=>{ by[r.spec.uid]=r; });
    R.forEach(r=>{ let d=0, p=r; while(p.nestOf && by[p.nestOf] && d<4){ p=by[p.nestOf]; d++; } r.nestDepth=d; });
    // each parent opens by itself, or with the Expand button: one step shows quarters, two show the months too
    R.forEach(r=>{ if(r.hasKids){ const dflt = mode==='all' ? state.nLevel>=(r.spec.type==='quarter' ? 2 : 1) : state.qOpen;
                   r.open = state.qOpenYr[r.spec.uid]!==undefined ? state.qOpenYr[r.spec.uid] : dflt; } });
    const shown = r => !r.nestOf || (by[r.nestOf] && shown(by[r.nestOf]) && by[r.nestOf].open);
    return R.filter(shown);
  }
  function resolvedCols(){
    const byUid={}; state.cols.forEach(c=>{ byUid[c.uid]=c; });
    return state.cols.map(c=>resolve(c, byUid));
  }
  // every month any column needs — what the server is asked for
  function neededPeriods(){
    const pvd = (typeof PV!=='undefined' && PV && PV.open) ? PV.def : curPivot();            // a pivot needs the months of its time periods
    if(pvd){
      const ps=new Set([state.asOf]);
      [].concat(pvd.rows||[], pvd.cols||[]).forEach(l=>{ if(l.f==='period') (l.v||[]).forEach(t=>{ try{ const sp=fromTemplate([t], state.asOf)[0], r=resolve(sp,{}); (r.months||[]).forEach(id=>ps.add(id)); }catch(e){} }); });
      return [...ps];
    }
    const s=new Set(); resolvedCols().forEach(r=>(r.months||[]).forEach(id=>s.add(id)));
    const L = isLayout() ? curLayout() : null;
    if(L && (L.lines||[]).some(l=>l.t==='ttm')){            // a trailing-12-month line reaches 11 months before its first column
      const all=monthsAsc(); let first=Infinity; all.forEach((p,i)=>{ if(s.has(p.id)) first=Math.min(first,i); });
      for(let k=Math.max(0,first-11); k<first; k++) s.add(all[k].id);
    }
    return [...s];
  }

  // ---- projection: month totals -> column values ----
  // Returns K with vec(arr) -> {v:[], c:[]} giving each column's amount and per-mile figure.
  function project(C){
    const R = visibleCols(), NC = R.length;
    const pIdx = {}; DATA.periods.forEach((p,i)=>{ pIdx[p.id]=i; });
    const pos = {}; R.forEach((r,i)=>{ pos[r.spec.uid]=i; });
    const agg = (arr, r) => {
      if(!arr || r.empty) return 0;
      let s=0; r.months.forEach(id=>{ const i=pIdx[id]; if(i!==undefined) s+=arr[i]; });
      return r.kind==='avg' ? s/r.months.length : s;
    };
    const miles = R.map(r => isCompare(r.kind) ? 0 : agg(C.miles, r));
    function vec(arr){
      const v=new Array(NC).fill(null), c=new Array(NC).fill(null);
      R.forEach((r,i)=>{ if(isCompare(r.kind) || r.empty) return; v[i]=agg(arr,r); c[i]=miles[i]? v[i]/miles[i] : null; });
      R.forEach((r,i)=>{
        if(!isCompare(r.kind)) return;
        const a=pos[r.a], b=pos[r.b]; if(a===undefined||b===undefined||v[a]===null||v[b]===null) return;
        if(r.kind==='diff'){ v[i]=v[a]-v[b]; c[i]=(c[a]!==null&&c[b]!==null)? c[a]-c[b] : null; }
        else { v[i]= v[b] ? (v[a]-v[b])/Math.abs(v[b]) : null; }
      });
      return {v,c};
    }
    // operating ratio per column; a difference column shows the change in points
    const rev=vec(C.grp[0]).v, exp=vec(C.exp).v, fsc=vec(C.fsc).v, lha=vec(C.lha).v;
    // both sides leave out fuel surcharge revenue
    const ratio = i => state.oldOR ? ((rev[i]===null || rev[i]===undefined || lha[i]===null || lha[i]===undefined) ? null : oldOr(lha[i], rev[i], exp[i])) : (rev[i]===null || rev[i]===undefined || !(rev[i]-fsc[i])) ? null : (exp[i]-fsc[i])/(rev[i]-fsc[i]);
    const or = R.map((r,i)=>{
      if(!isCompare(r.kind)) return ratio(i);
      if(r.kind==='pchg') return null;
      const a=pos[r.a], b=pos[r.b], oa=ratio(a), ob=ratio(b);
      return (oa!==null && ob!==null) ? oa-ob : null;
    });
    const milesRow = (()=>{ const v=miles.slice(), out=new Array(NC).fill(null);
      R.forEach((r,i)=>{ if(!isCompare(r.kind)) out[i]= r.empty?null:v[i]; });
      R.forEach((r,i)=>{ if(!isCompare(r.kind)) return; const a=pos[r.a], b=pos[r.b];
        if(out[a]===null||out[b]===null) return; out[i]= r.kind==='diff' ? out[a]-out[b] : (out[b]? (out[a]-out[b])/Math.abs(out[b]) : null); });
      return out; })();
    // headline column: the first that covers the As of month, otherwise the first with periods
    let head = R.findIndex(r=>!isCompare(r.kind) && !r.empty && r.months.includes(state.asOf));
    if(head<0) head = R.findIndex(r=>!isCompare(r.kind) && !r.empty);
    return {NC, R, vec, or, miles:milesRow, head, agg};
  }

  // ---- cell text, shared by screen and PDF ----
  // signed, with a rounded zero shown as a plain 0.0 rather than -0.0 or +0.0
  const signed1 = x => { const r=Math.round(x*10)/10; return (r>0?'+':'')+(r===0?0:r).toFixed(1); };
  const pts = v => signed1(v*100)+' pts';
  const signed2 = x => { const r=Math.round(x*100)/100; return (r>0?'+':'')+(r===0?0:r).toFixed(2); };
  const pts2 = v => signed2(v*100)+' pts';
  const pctSigned = v => signed1(v*100)+'%';
  function cellText(rowKind, r, v, c){
    if(v===null || v===undefined || (typeof v==='number' && isNaN(v))) return ['—', rowKind==='ratio'||rowKind==='ratio2'||rowKind==='num2'||rowKind==='miles'||rowKind==='calc'||rowKind==='rate'||r.kind==='pchg' ? '' : '—', false];
    if(rowKind==='calc') return [r.kind==='pchg' ? '—' : usd(v), '', v<0];
    if(rowKind==='rate') return [r.kind==='pchg' ? pctSigned(v) : cpm(v), '', v<0];
    if(rowKind==='num2') return [(v).toFixed(2), '', false];
    if(rowKind==='ratio2') return [r.kind==='diff' ? pts2(v) : (v*100).toFixed(2)+'%', '', false];
    if(rowKind==='ratio') return [r.kind==='diff' ? pts(v) : pct(v), '', r.kind!=='diff' && v>1];
    if(rowKind==='miles') return [r.kind==='pchg' ? pctSigned(v) : Math.round(v).toLocaleString('en-US'), '', false];
    if(r.kind==='pchg') return [pctSigned(v), '', v<0];
    return [usd(v), c!==null ? cpm(c) : '—', v<0];
  }

  // ---------- saved reports ----------
  // A saved report is a column template relative to the As of month — offsets in months, quarters
  // or fiscal years — so it rolls forward like the built-in reports. Comparisons refer to positions.
  let SAVED = [];
  const monthDiff = (a,b) => (+b.slice(0,4) - +a.slice(0,4))*12 + (+b.slice(5,7) - +a.slice(5,7));
  function toTemplate(cols, asOf){
    const base=ym(PER[asOf].start), qs=quartersAsc(), ys=yearsAsc();
    const aq=qs.findIndex(q=>q.id===PER[asOf].quarter), ay=ys.findIndex(y=>y.id===PER[asOf].year);
    const pos={}; cols.forEach((c,i)=>{ pos[c.uid]=i; });
    return cols.map(c=>{
      switch(c.type){
        case 'month': { const x={t:'month', o:monthDiff(base, c.ym)}; if(c.fixed) x.fx=c.ym; return x; }
        case 'ytd':   { const x={t:'ytd',   o:monthDiff(base, c.ym)}; if(c.fixed) x.fx=c.ym; return x; }
        case 'range': case 'avg': { const x={t:c.type, f:monthDiff(base,c.fromYm), to:monthDiff(base,c.toYm)}; if(c.name) x.name=c.name; if(c.fixed) x.fx=[c.fromYm, c.toYm]; return x; }
        case 'quarter': { const x={t:'quarter', o:qs.findIndex(q=>q.id===c.quarter)-aq}; if(c.fixed) x.fx=c.quarter; return x; }
        case 'year':    { const x={t:'year',    o:ys.findIndex(y=>y.id===c.year)-ay}; if(c.fixed) x.fx=c.year; return x; }
        default:        return {t:c.type, a:pos[c.a], b:pos[c.b]};
      }
    });
  }
  function fromTemplate(tpl, asOf){
    const P=PER[asOf]; if(!P) return [];
    const qs=quartersAsc(), ys=yearsAsc();
    const aq=qs.findIndex(q=>q.id===P.quarter), ay=ys.findIndex(y=>y.id===P.year);
    const out=tpl.map(c=>{
      const s={uid:UID++};
      // a column that carries fx was picked as a specific period: it ignores the As of month
      const at = ymv => { const q=PYM[ymv]; return {id:q?q.id:null, ym:ymv}; };
      if(c.t==='month'){ const x = c.fx ? at(c.fx) : monthAt(asOf,c.o); Object.assign(s,{type:'month', period:x.id, ym:x.ym}); if(c.fx) s.fixed=true; }
      else if(c.t==='ytd'){ const x = c.fx ? at(c.fx) : monthAt(asOf,c.o); Object.assign(s,{type:'ytd', asOf:x.id, ym:x.ym}); if(c.fx) s.fixed=true; }
      else if(c.t==='range'||c.t==='avg'){ const fx=Array.isArray(c.fx) && c.fx.length===2, f=fx ? at(c.fx[0]) : monthAt(asOf,c.f), t=fx ? at(c.fx[1]) : monthAt(asOf,c.to);
        Object.assign(s,{type:c.t, from:f.id, fromYm:f.ym, to:t.id, toYm:t.ym}); if(c.name) s.name=c.name; if(fx) s.fixed=true; }
      else if(c.t==='quarter'){ const q = c.fx ? QTR[c.fx] : qs[aq+c.o]; Object.assign(s,{type:'quarter', quarter:q?q.id:null}); if(c.fx) s.fixed=true; }
      else if(c.t==='year'){ const y = c.fx ? YEAR[c.fx] : ys[ay+c.o]; Object.assign(s,{type:'year', year:y?y.id:null}); if(c.fx) s.fixed=true; }
      else Object.assign(s,{type:c.t, a:c.a, b:c.b});
      return s;
    });
    out.forEach(s=>{ if(isCompare(s.type)){ s.a=out[s.a].uid; s.b=out[s.b].uid; } });
    return out;
  }
  const savedById = key => { const id=+String(key).replace(/^(saved|layout):/,''); return SAVED.find(r=>r.id===id); };

  function post(action, params){
    const res = fetch(ENDPOINT + (ENDPOINT.indexOf('?')>=0?'&':'?') + 'action='+action, {
      method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams(params).toString() });
    const text = res.text(); let body;
    try { body=JSON.parse(text); } catch(e){ throw new Error('The server returned something unexpected (HTTP '+res.status+').'); }
    if(!body.ok && body.error!=='EXISTS') throw new Error(body.message || 'The request failed.');
    return body;
  }
  function openSave(){
    const cur = state.preset.indexOf('saved:')===0 ? savedById(state.preset) : null;
    $('saveName').value = cur ? cur.name : (state.basedOn || ''); $('savePub').checked = !!(cur && cur.def && cur.def.pub);
    $('saveMsg').innerHTML = '<span class="dim">Only you can see a saved report unless you share it. '
      + 'Columns are kept relative to the As of month, so the report rolls forward.</span>';
    $('saveReplace').hidden=true; $('saveGo').hidden=false;
    $('saveDlg').hidden=false; $('saveName').focus(); $('saveName').select();
  }
  const closeSave = () => { $('saveDlg').hidden=true; };
  function doSave(overwrite){
    const name=$('saveName').value.trim();
    if(!name){ $('saveMsg').innerHTML='<span class="bad">Give the report a name.</span>'; return; }
    $('saveGo').disabled=$('saveReplace').disabled=true;
    try{
      const res=post('savereport', {name, def:JSON.stringify({kind:state.kind, cols:toTemplate(state.cols, state.asOf), pub:$('savePub').checked}), overwrite: overwrite?'T':'F'});
      if(!res.ok){   // EXISTS: one of the user's own reports has this name
        $('saveMsg').innerHTML='<span class="bad">You already have a report called “'+esc(name)+'”. Replace it with these columns?</span>';
        $('saveGo').hidden=true; $('saveReplace').hidden=false; return;
      }
      SAVED=res.reports; state.preset='saved:'+res.id; state.basedOn=name;
      closeSave(); renderReportBar(); $('subtitle').textContent=subtitle(); status('Saved “'+name+'”.');
    } catch(e){ $('saveMsg').innerHTML='<span class="bad">'+esc(e.message)+'</span>'; }
    finally{ $('saveGo').disabled=$('saveReplace').disabled=false; }
  }
  function doDelete(){
    const r=savedById(state.preset); if(!r) return;
    if(!window.confirm('Delete the saved report “'+r.name+'”? This removes it for everyone.')) return;
    try{
      const res=post('deletereport', {id:r.id});
      SAVED=res.reports; state.preset='custom'; state.basedOn='';
      renderReportBar(); $('subtitle').textContent=subtitle(); status('Deleted “'+r.name+'”. Its columns are still on screen as a custom report.');
    } catch(e){ status(e.message, true); }
  }
  // ---- column editor UI ----
  function presetLabel(){
    if(state.preset.indexOf('layout:')===0) return curLayoutName();
    if(state.preset.indexOf('saved:')===0){ const r=savedById(state.preset); return r ? r.name : 'Custom'; }
    const p=PRESETS.find(x=>x[0]===state.preset); return p ? p[1] : 'Custom';
  }
  // As of: a year list and a month list for that year, so neither gets long
  const periodYear = p => (String(p.name).match(/\d{4}/)||[''])[0];
  const AS_OPEN = {};
  function asOfFill(){
    const P=META.periods||[], cur=P.find(p=>p.id===state.asOf)||P[0]; if(!cur) return;
    const yr=periodYear(cur), years=[...new Set(P.map(periodYear))];
    $('asOfSel').innerHTML=P.map(p=>'<option value="'+p.id+'"'+(p.id===cur.id?' selected':'')+'>'+esc(p.name)+'</option>').join('');
    if(AS_OPEN[yr]===undefined) AS_OPEN[yr]=true;                         // the year on screen starts open
    $('asPanel').innerHTML = years.map(y=>{
      const items=P.filter(p=>periodYear(p)===y);
      return '<button type="button" class="rpt-g" data-y="'+esc(y)+'" aria-expanded="'+(AS_OPEN[y]?'true':'false')+'"><span class="ch">▸</span><span>'+esc(y||'Other')+'</span></button>'
        + (AS_OPEN[y] ? items.map(p=>'<button type="button" class="rpt-i" role="option" data-id="'+p.id+'" aria-selected="'+(p.id===cur.id?'true':'false')+'">'+esc(p.name)+'</button>').join('') : '');
    }).join('');
    $('asVal').textContent=cur.name;
  }
  function asOpen(on){
    $('asPanel').hidden=!on; $('asBtn').setAttribute('aria-expanded', on?'true':'false');
    if(on){ closeAll(); rptOpen(false); const c=(META.periods||[]).find(p=>p.id===state.asOf); if(c) AS_OPEN[periodYear(c)]=true; asOfFill(); }
  }
  function periodOptionsHtml(sel){
    return META.periods.map(p=>'<option value="'+p.id+'"'+(p.id===sel?' selected':'')+'>'+esc(p.name)+'</option>').join('');
  }
  // The report list: Month End, Shared and Personal are headings that open and close; the reports sit under them.
  // The hidden select still holds the list and the choice, so everything that reads or sets the report works as before.
  const RPT_OPEN = {};
  const SHARED_OWNER = 'Wyatt Gerber';       // the built-in shared reports are kept in the code; this is the owner shown for them
  function buildReportPanel(){
    const sel=$('presetSel'), groups=[...sel.children], cur=state.preset;
    let curText='';
    $('rptPanel').innerHTML = groups.map(g=>{
      const items=[...g.children], label=g.label||'';
      const real=items.filter(o=>!o.disabled), hasCur=real.some(o=>o.value===cur);
      if(RPT_OPEN[label]===undefined) RPT_OPEN[label]=hasCur;
      const cur0=real.find(o=>o.value===cur); if(cur0) curText=cur0.textContent;
      return '<button type="button" class="rpt-g" data-g="'+esc(label)+'" aria-expanded="'+(RPT_OPEN[label]?'true':'false')+'"><span class="ch">▸</span><span>'+esc(label)+'</span></button>'
        + (RPT_OPEN[label] ? items.map(o=>o.disabled ? '<p class="rpt-none">'+esc(o.textContent)+'</p>'
            : '<button type="button" class="rpt-i" role="option" data-k="'+esc(o.value)+'"'+(o.title ? ' title="'+esc(o.title)+'"' : label==='Shared' ? ' title="'+esc('Owner: '+SHARED_OWNER)+'"' : '')+' aria-selected="'+(o.value===cur?'true':'false')+'">'+esc(o.textContent)+'</button>').join('') : '');
    }).join('');
    $('rptVal').textContent = curText || presetLabel(); $('rptVal').title = $('rptVal').textContent;
  }
  function rptOpen(on){
    $('rptPanel').hidden=!on; $('rptBtn').setAttribute('aria-expanded', on?'true':'false');
    if(on){ closeAll(); asOpen(false); const g=[...$('presetSel').children].find(x=>[...x.children].some(o=>o.value===state.preset)); if(g) RPT_OPEN[g.label]=true; buildReportPanel(); }
  }
  function renderReportBar(){
    const opt = (k,l,t) => '<option value="'+k+'"'+(k===state.preset?' selected':'')+(t?' title="'+esc(t)+'"':'')+'>'+esc(l)+'</option>';
    // Shared: the built-in other reports and every report its owner marked Shared. Personal: your own reports that are not shared.
    const mk = r => opt((r.def.kind==='layout' || (isLayout() && state.layoutId===r.id) ? 'layout:' : 'saved:')+r.id, r.name, 'Owner: '+(r.ownerName||'unknown'));
    const isRep = r => r.def && (r.def.kind==='layout' || (r.def.cols && r.def.kind!=='flagcfg' && r.def.kind!=='schedule'));
    const sharedList = SAVED.filter(r=>isRep(r) && r.pub).map(mk).join('');
    const mineList = SAVED.filter(r=>isRep(r) && !r.pub).map(mk).join('');
    const custom = mineList
      + (state.preset==='layout:new' ? opt('layout:new', ((LDRAFT && LDRAFT.name) || 'New report')+' (not saved)') : '')
      + (state.preset==='custom' ? opt('custom','Custom (not saved)') : '');
    $('presetSel').innerHTML = PRESET_GROUPS.map(g=>'<optgroup label="'+(g==='Other Reports'?'Shared':g)+'">'+PRESETS.filter(p=>p[2]===g).map(([k,l])=>opt(k,l)
        + DEFAULT_LAYOUTS.filter(d=>d.after===k).map(d=>opt('layout:d:'+d.key, d.name)).join('')).join('')
        + (g==='Month End' ? DEFAULT_LAYOUTS.filter(d=>!d.after).slice().sort((x,y)=>(y.key==='shop')-(x.key==='shop')).map(d=>opt('layout:d:'+d.key, d.name)).join('') : g==='Other Reports' ? sharedList : '')+'</optgroup>').join('')
      + '<optgroup label="Personal">'+(custom || '<option disabled>None yet — open Builder to make one</option>')+'</optgroup>';
    buildReportPanel();
    asOfFill();
    const cur = state.preset.indexOf('saved:')===0 ? savedById(state.preset) : null;
    $('saveRep').disabled = !META.reportsReady || !state.cols.length;
    $('saveRep').title = META.reportsReady ? 'Save these columns as a personal report'
      : 'Saving needs the saved-report custom record set up in NetSuite';
    $('delRep').disabled = !(cur && cur.canDelete);
    if(isLayout()){
      const L=curLayout(), P=(L && L.pages && L.pages.length) ? L.pages : [{n:'All locations'}];
      if(state.page>=P.length) state.page=0;
      $('pageSel').innerHTML=P.map((p,i)=>'<option value="'+i+'"'+(i===state.page?' selected':'')+'>'+esc(p.n)+'</option>').join('');
      $('pageSel').parentNode.hidden = P.length<=1;           // a report with a single page has nothing to pick
      $('saveRep').disabled=true; $('delRep').disabled=true;
    }
    $('delRep').title = !cur ? 'Pick a saved report to delete it' : cur.canDelete ? 'Delete this saved report for everyone'
      : 'Only '+(cur.ownerName||'its creator')+' or an administrator can delete this report';
    $('colBtnVal').textContent = state.cols.length+' column'+(state.cols.length===1?'':'s');
    renderColPanel();
  }
  function paramHtml(type){
    const a = state.asOf, bases = resolvedCols().filter(r=>!isCompare(r.kind));
    const sel = (id,opts) => '<select id="'+id+'">'+opts+'</select>';
    const lab = (t,x) => '<label class="pf"><span>'+t+'</span>'+x+'</label>';
    switch(type){
      case 'month': return lab(isBS() ? 'As of' : 'Month', sel('pMonth', periodOptionsHtml(a)));
      case 'ytd':   return lab('Through', sel('pMonth', periodOptionsHtml(a)));
      case 'quarter': return lab('Quarter', sel('pQuarter', quartersAsc().slice().reverse()
                        .filter(q=>META.periods.some(p=>p.quarter===q.id))
                        .map(q=>'<option value="'+q.id+'"'+(PER[a]&&PER[a].quarter===q.id?' selected':'')+'>'+esc(q.name)+'</option>').join('')));
      case 'year': return lab('Fiscal year', sel('pYear', yearsAsc().slice().reverse()
                        .map(y=>'<option value="'+y.id+'"'+(PER[a]&&PER[a].year===y.id?' selected':'')+'>'+esc(y.name)+'</option>').join('')));
      case 'range': case 'avg': {
        const from = monthAt(a,-11).id || a;
        return lab('From', sel('pFrom', periodOptionsHtml(from))) + lab('To', sel('pTo', periodOptionsHtml(a)));
      }
      case 'diff': case 'pchg': {
        if(bases.length<2) return '<p class="pnote">Add at least two other columns first — a comparison is between two of them.</p>';
        const o = (pick) => bases.map((r,i)=>'<option value="'+r.spec.uid+'"'+(i===pick?' selected':'')+'>'+esc(r.label)+'</option>').join('');
        return lab('Column', sel('pA', o(0))) + lab('Compared with', sel('pB', o(1)));
      }
    }
    return '';
  }
  // A balance sheet column is a balance at a month end, or a comparison of two; sums over months make no sense.
  const colTypesNow = () => isBS() ? [['month','Balance at month end'],['diff','Difference'],['pchg','% change']] : COLTYPES;
  const typeName = k => { const t=colTypesNow().find(x=>x[0]===k) || COLTYPES.find(x=>x[0]===k); return t ? t[1] : k; };
  function renderColPanel(){
    const R = resolvedCols();
    const list = R.map((r,i)=>'<li draggable="true" data-i="'+i+'"><span class="grip" aria-hidden="true" title="Drag to reorder">⠿</span><span class="ct"><i>'+(i+1)+'</i>'+esc(typeName(r.spec.type))+'</span>'
      + '<span class="cl">'+esc(r.label)+(r.spec.fixed?' <span class="note" title="A period you picked: the As of month does not move it">fixed</span>':'')+(r.empty?' <span class="note">no periods</span>':'')+'</span>'
      + '<button type="button" data-mv="-1" data-i="'+i+'" aria-label="Move left"'+(i===0?' disabled':'')+'>←</button>'
      + '<button type="button" data-mv="1" data-i="'+i+'" aria-label="Move right"'+(i===R.length-1?' disabled':'')+'>→</button>'
      + '<button type="button" data-rm="'+i+'" aria-label="Remove">✕</button></li>').join('');
    const t = $('addType') ? $('addType').value : 'month';
    $('colPanel').innerHTML =
      '<p class="ph">Columns, left to right <span class="phn">— drag to reorder</span></p><ol class="clist" id="clist">'+(list||'<li class="note">No columns yet.</li>')+'</ol>'
      + '<p class="ph">Add a column</p><div class="addrow">'
      + '<label class="pf"><span>Type</span><select id="addType">'+colTypesNow().map(([k,l])=>'<option value="'+k+'"'+(k===t?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'
      + '<span id="addParams">'+paramHtml(t)+'</span>'
      + '<button type="button" class="btn sm" id="addCol"'+(state.cols.length>=MAX_COLUMNS?' disabled':'')+'>Add</button></div>'
      + (state.cols.length>=MAX_COLUMNS?'<p class="pnote">Up to '+MAX_COLUMNS+' columns.</p>':'')
      + '<div class="pfoot"><button type="button" class="btn sm" id="colDone">Done</button></div>';
  }
  function addColumnFromForm(){
    const t=$('addType').value, v=id=>$(id)?+$(id).value:null;
    let spec=null;
    if(t==='month'){ const p=PER[v('pMonth')]; spec={type:'month', period:p.id, ym:ym(p.start)}; }
    if(t==='ytd'){ const p=PER[v('pMonth')]; spec={type:'ytd', asOf:p.id, ym:ym(p.start)}; }
    if(t==='quarter' && v('pQuarter')) spec={type:'quarter', quarter:v('pQuarter')};
    if(t==='year' && v('pYear')) spec={type:'year', year:v('pYear')};
    if(t==='range'||t==='avg'){ const f=PER[v('pFrom')], to=PER[v('pTo')];
      spec={type:t, from:f.id, fromYm:ym(f.start), to:to.id, toYm:ym(to.start)}; }
    if((t==='diff'||t==='pchg') && v('pA') && v('pB')){
      if(v('pA')===v('pB')){ status('Pick two different columns to compare.', true); return; }
      spec={type:t, a:v('pA'), b:v('pB')};
    }
    if(!spec) return;
    if(t!=='diff' && t!=='pchg') spec.fixed=true;        // a period chosen here stays where it is when the As of month changes
    spec.uid=UID++; state.cols.push(spec); state.preset='custom'; colsDirty=true;
    renderReportBar();
  }
  let colsDirty=false;
  function closeColPanel(){
    if($('colPanel').hidden || $('colPanel').closest('#lb')) return;
    $('colPanel').hidden=true; $('colBtn').setAttribute('aria-expanded','false');
    if(colsDirty){ colsDirty=false; applyColumns(); }
  }
  // re-render if the data already on hand covers the columns; otherwise fetch what's missing
  function applyColumns(){
    renderReportBar();
    if(!state.cols.length){ status('Add at least one column.', true); return; }
    if(isBS()){
      const have=new Set((BSDATA ? BSDATA.periods : []).map(p=>p.id));
      if(BSDATA && BSDATA.subsKey===subsKey() && neededPeriods().every(id=>have.has(id))) renderAll(); else loadBS();
      return;
    }
    const have=new Set(DATA.periods.map(p=>p.id));
    if(DATA.subsKey===subsKey() && neededPeriods().every(id=>have.has(id)) && DATA.periods.length) renderAll();
    else loadData();
  }

  // Statement as plain rows — shared by the screen, Excel and PDF so they cannot disagree.
  // Each row carries vals[] and cpms[], one entry per column.
  function statementRows(C, K, expandAll, fullMode){
    if(isLayout()) return layoutRows(C, K);
    const out=[]; const A=DATA.accounts;
    const full = !!fullMode && CH.list.length>0;     // Accounts mode: every account on the report, with or without a balance
    const NP = DATA.periods.length, T = DATA.tree || {};
    const zero = new Float64Array(NP);
    const row = (kind, label, arr, extra) => {
      const p=K.vec(arr), o=Object.assign({kind, label, vals:p.v, cpms:p.c}, extra||{});
      if(full && (kind==='det'||kind==='par')) o.zero = !p.v.some(v=>v!==null && Math.abs(v)>=0.5);
      return o;
    };
    const shows = arr => K.vec(arr).v.some(v=>v!==null && Math.abs(v)>=0.5);
    const byNum = (x,y) => String(x.num||'').localeCompare(String(y.num||''), undefined, {numeric:true});
    const idxOf = {}; A.forEach((a,i)=>{ idxOf[a[4]]=i; });
    // Accounts in a section, grouped under their parent accounts at any depth. A parent row carries
    // the subtotal of everything beneath it; a parent that also posts gets its own "(direct)" line.
    const section = g => {
      const gname = g<10 ? (GNAME[g]||GROUPS[g]) : (GDEF[g] ? GDEF[g].name : 'Group '+g);
      out.push(row('sec', gname, C.grp[g], {g, ids:A.filter(a=>a[2]===g).map(a=>a[4])}));
      if(!isOpenSection(expandAll, g)) return;
      const bodyStart = out.length;
      const nodes = {}, roots = new Map();
      const node = id => {
        if(nodes[id]) return nodes[id];
        const m = full ? CH.byId[id] : null, t = (!full && T[id]) ? T[id] : null;
        return nodes[id] = {id, num: m ? m.num : (t ? t[0] : ''), name: m ? m.name : (t ? t[1] : ''), meta: CH.byId[id]||null,
                            kids:new Map(), leaf:null, own:false};
      };
      if(full){
        CH.list.forEach(a=>{
          if(a.g!==g) return;
          const li = idxOf[a.id];
          if(a.inactive && li===undefined) return;           // a retired account only shows if it has activity
          const n=node(a.id); n.own=true; n.leaf = li===undefined ? null : li;
          let cur=n, pid=a.parent, guard=0;
          while(pid && CH.byId[pid] && guard++<20){ const p=node(pid); p.kids.set(cur.id,cur); cur=p; pid=CH.byId[pid].parent; }
          roots.set(cur.id, cur);
        });
      } else {
        A.forEach((a,i)=>{
          if(a[2]!==g || !shows(C.byAcct[i])) return;
          const n=node(a[4]); n.leaf=i; n.own=true; n.num=a[0]; n.name=a[1];
          let cur=n, pid=T[a[4]]?T[a[4]][2]:0, guard=0;
          while(pid && T[pid] && guard++<20){ const p=node(pid); p.kids.set(cur.id,cur); cur=p; pid=T[pid][2]; }
          roots.set(cur.id, cur);
        });
      }
      const sumVec = n => { const t=new Float64Array(NP);
        if(n.leaf!==null) C.byAcct[n.leaf].forEach((v,p)=>{ t[p]+=v; });
        n.kids.forEach(k=>sumVec(k).forEach((v,p)=>{ t[p]+=v; })); return t; };
      const leafIds = n => { const o=[]; if(n.own) o.push(n.id); n.kids.forEach(k=>o.push(...leafIds(k))); return o; };
      // small labels in Accounts mode: summary, inactive, and a parent that isn't itself on the report
      // View and Accounts both say which lines are summary accounts and which accounts are here because their parent carries the group;
      // retired accounts and parents that aren't on the report are Accounts-mode notes
      const tagsOf = n => {
        if(!n.meta) return null;
        const m=n.meta, t=[];
        if(m.summary) t.push(['summary','']);
        if(m.inherited && n.own) t.push(['group from parent','']);
        if(full && m.inactive && n.own) t.push(['inactive','']);      // a summary parent that groups active accounts being inactive isn't news
        if(full && !n.own && m.g===null && !m.summary) t.push(['not on report','warn']);
        return t.length ? t : null;
      };
      const emit = (n, depth) => {
        const kids=[...n.kids.values()].sort(byNum);
        const vec = n.leaf!==null ? C.byAcct[n.leaf] : zero;
        // collapsed: a parent is a single line carrying everything beneath it, with no children shown
        if(!full && rollupOn() && kids.length){ out.push(row('det', n.name, sumVec(n), {num:n.num, depth, g, ids:leafIds(n), tags:tagsOf(n)})); return; }
        if(!kids.length){ out.push(row('det', n.name, vec, {num:n.num, depth, g, ids:[n.id], tags:tagsOf(n)})); return; }
        out.push(row('par', n.name, sumVec(n), {num:n.num, depth, g, ids:leafIds(n), tags:tagsOf(n)}));
        if(n.own) out.push(row('det', n.name+' (direct)', vec, {num:n.num, depth:depth+1, g, ids:[n.id]}));
        kids.forEach(k=>emit(k, depth+1));
      };
      [...roots.values()].sort(byNum).forEach(n=>emit(n,0));
      if(out.length>bodyStart) out.push(row('tot', 'Total '+gname, C.grp[g]));     // every group with accounts showing closes with its own total
    };
    sectionOrder().forEach(section);
    out.push(row('tot','Total operating expenses',C.exp));
    out.push({kind:'ratio2', label:'Operating ratio', vals:K.or, cpms:K.or.map(()=>null)});
    out.push(row('tot','Net operating income',C.noi));
    section(4);                       // income taxes: a parent below net operating income, with its accounts beneath it
    const esop = C.hasEsop || (full && CH.list.some(a=>a.g===6 && !a.inactive));
    if(!esop){ out.push(row('grand','Net income',C.ni)); return out; }
    out.push(row('tot','Net income before ESOP',C.ni));
    section(6);
    out.push(row('grand','Net income after ESOP',C.nia));
    return out;
  }
  const milesRow = K => ({kind:'miles', label:'Miles', vals:K.miles, cpms:K.miles.map(()=>null)});
  const ebitdaeRow = (C,K) => { const p=K.vec(C.ebitdae); return {kind:'tot', label:'EBITDAE', vals:p.v, cpms:p.c}; };
  const bottomRows = (C,K) => [milesRow(K), ebitdaeRow(C,K)];

  // ---------- render ----------
  // The headline figures and the profit center table describe the first non-comparison column.
  function renderReadout(C,K){
    const h=K.head;
    if(h<0){ $('readout').innerHTML=''; return; }
    const r=K.vec(C.grp[0]).v[h], e=K.vec(C.exp).v[h], f=K.vec(C.fsc).v[h]||0, m=K.miles[h]||0, lh=K.vec(C.lha).v[h]||0;
    const orv = state.oldOR ? oldOr(lh, r, e) : ((r-f) ? (e-f)/(r-f) : null);
    const items=[["Revenue","$"+usd(r)],["Miles",Math.round(m).toLocaleString('en-US')],
      ["Operating ratio",orv!==null?pct2(orv):"—",orv!==null&&orv>1],["Net operating income","$"+usd(r-e),r-e<0]];
    $('readout').innerHTML=items.map(([k,v,bad],i)=>'<div><dt>'+k+'</dt><dd'+(bad?' class="neg"':'')+'>'+v+'</dd></div>').join('');
  }

  function renderStmt(C,K){
    // View and Accounts always show every section open; Accounts also lists accounts with no balance
    const full = !!state.showAll && CH.list.length>0;
    const rows=statementRows(C,K, expandAllNow(), full);
    const any = (full || DATA.rows.some(r=>keep(r))) && K.NC>0;
    $('stmt').hidden=!any; $('emptyMsg').hidden=any;
    if(!any) return;
    if(isT()){ STMT_ROWS=rows; renderTransposed(rows,K); return; }
    const cc = r => isCompare(r.kind) ? ' ccol' : '';
    const noC = lNoCpm(), XCS = xcolLabels(), per = noC ? 1 : 2+XCS.length;
    $('stmt').classList.toggle('uniform', noC || lNest()); $('stmt').classList.toggle('bighead', bigHeads());
    $('stmtHead').innerHTML = noC
      ? '<tr class="mrow"><th></th>'+K.R.map(r=>'<th class="grp tcol'+cc(r)+(r.nestOf?' qcol':'')+(r.hasKids?' ycol':'')+'"><div class="thc">'
          + (r.hasKids ? '<button type="button" class="qtog" data-qtog="'+r.spec.uid+'" aria-expanded="'+r.open+'" aria-label="'+(r.open?'Roll up':'Show')+' the quarters of '+esc(r.label)+'">'+(r.open?I.chev:I.right)+'</button>' : '')
          + '<span>'+esc(colName(r.label))+'</span></div></th>').join('')+'</tr>'
      : '<tr class="mrow"><th></th>'+K.R.map(r=>'<th colspan="'+per+'" class="grp'+cc(r)+(r.nestOf?' qcol':'')+(r.hasKids?' ycol':'')+'"><div class="thc">'
          + (r.hasKids ? '<button type="button" class="qtog" data-qtog="'+r.spec.uid+'" aria-expanded="'+r.open+'" aria-label="'+(r.open?'Roll up':'Show')+' the quarters of '+esc(r.label)+'">'+(r.open?I.chev:I.right)+'</button>' : '')
          + '<span>'+esc(colName(r.label))+'</span></div></th>').join('')+'</tr>'+
        '<tr class="hrow"><th>Account</th>'+K.R.map(r=>'<th class="grp'+cc(r)+'">'+r.sub[0]+'</th><th class="'+cc(r).trim()+'">'+r.sub[1]+'</th>'+XCS.map(x=>'<th class="xh'+cc(r)+'">'+esc(x)+'</th>').join('')).join('')+'</tr>';
    // Amounts on account, parent and section rows drill to their transactions; CPM figures and the
    // Miles row drill to the statistical entries behind the miles. Comparison columns don't drill.
    const cells = (kind, vals, cpms, ri) => K.R.map((r,i)=>{
      let [a0,m,neg]=cellText(kind, r, vals[i], cpms[i]);
      const zr = !!(STMT_ROWS[ri] && STMT_ROWS[ri].zero);     // Accounts mode: an account with no balance shows dashes
      if(zr){ a0='—'; m='—'; neg=false; }
      const n=neg?' neg':'';
      const fl=CELLFLAGS[ri+':'+i], fres=fl && RES[fl.key];
      const a = a0;
      const mt = fl ? '<button type="button" class="fi'+(fres?' ok':'')+'" data-fk="'+ri+':'+i+'" aria-label="'
                 + (fres ? 'Resolved flag' : esc(fl.kind)+' — details')+'">'+(fres?'✓':'i')+'</button>'+m : m;
      const fc = fl ? (fres ? ' flg-ok' : ' flg') : '';
      const base = !isCompare(r.kind) && !r.empty;
      const gl = !zr && base && (kind==='sec'||kind==='par'||kind==='det') && vals[i]!==null;
      const mi = base && ((gl && cpms[i]!==null) || kind==='miles') && vals[i]!==null;
      const da = gl ? ' dr' : (kind==='miles' && mi ? ' drm' : '');
      return '<td class="grp'+(kind==='ratio'||kind==='miles'?' dim':'')+n+cc(r)+(r.nestOf?' qcol':'')+da+'" data-c="'+i+'">'+a+'</td>'
           + (noC ? '' : '<td class="cpm'+n+cc(r)+(r.nestOf?' qcol':'')+(gl && mi ? ' drm' : '')+fc+'" data-c="'+i+'">'+mt+'</td>')
           + XCS.map((_,k)=>'<td class="xcol'+cc(r)+(r.nestOf?' qcol':'')+'" data-c="'+i+'">'+xText(STMT_ROWS[ri], i, k)+'</td>').join('');
    }).join('');
    STMT_ROWS = isLayout() ? rows : rows.concat(bottomRows(C,K));
    if(state.mode==='analyze') statementFlags(K, STMT_ROWS); else CELLFLAGS={};      // variance flags belong to Analyze; View is the clean statement
    const tagHtml = t => t ? t.map(([x,k])=>' <span class="acct-tag'+(k?' '+k:'')+'">'+x+'</span>').join('') : '';
    $('stmtBody').innerHTML = STMT_ROWS.map((r,ri)=>{
      const c = cells(r.kind, r.vals, r.cpms, ri).replace(/<td /g, '<td data-ri="'+ri+'" ');
      if(r.kind==='sec') return '<tr class="sec"><td><button type="button" data-g="'+r.g+'" aria-expanded="'+(state.mode!=='analyze' ? true : !!open[r.g])+'">'+esc(r.label)+'</button></td>'+c+'</tr>';
      if(r.kind==='det' || r.kind==='par') return '<tr class="'+r.kind+(r.zero?' zero':'')+'"><td class="dn" data-ri="'+ri+'" title="Show transactions" style="padding-left:'+(18+(r.depth||0)*18)+'px"><span class="anum">'+esc(r.num)+'</span>'+esc(r.label)+tagHtml(r.tags)+finfo(r)+'</td>'+c+'</tr>';
      if(r.kind==='ratio' || (r.kind==='ratio2' && !r.lay)) return '<tr class="tot band"><td'+(r.lay?' style="padding-left:'+(10+(r.depth||0)*18)+'px"':'')+'>'+(r.lay?esc(r.label):r.label)+'</td>'+c+'</tr>';
      if(r.kind==='lhead') return '<tr class="lhead"><td style="padding-left:'+(10+(r.depth||0)*18)+'px">'+esc(r.label)+'</td><td colspan="'+(K.NC*per)+'"></td></tr>';
      if(r.kind==='blank') return '<tr class="lblank"><td colspan="'+(K.NC*per+1)+'"></td></tr>';
      if(r.kind==='calc') return '<tr class="tot band"><td style="padding-left:'+(10+(r.depth||0)*18)+'px">'+esc(r.label)+'</td>'+c+'</tr>';
      if(r.kind==='ldet') return '<tr class="det"><td style="padding-left:'+(18+(r.depth||0)*18)+'px">'+(r.num?'<span class="anum">'+esc(r.num)+'</span>':'')+esc(r.label)+tagHtml(r.tags)+finfo(r)+'</td>'+c+'</tr>';
      if(r.lay && r.kind==='tot' && r.parentStyle) return '<tr class="par lpar"><td style="padding-left:'+(10+(r.depth||0)*18)+'px">'+esc(r.label)+'</td>'+c+'</tr>';
      if(r.lay && r.kind==='tot') return '<tr class="tot"><td style="padding-left:'+(10+(r.depth||0)*18)+'px">'+esc(r.label)+'</td>'+c+'</tr>';
      if(r.lay && r.kind==='miles') return '<tr class="milesrow"><td style="padding-left:'+(10+(r.depth||0)*18)+'px">'+esc(r.label)+'</td>'+c+'</tr>';
      if(r.kind==='miles') return '<tr class="milesrow"><td>'+r.label+'</td>'+c+'</tr>';
      const cls = r.kind==='plain' ? '' : r.kind;
      return '<tr'+(cls?' class="'+cls+'"':'')+'><td>'+r.label+'</td>'+c+'</tr>';
    }).join('');
  }

  const PCCOLS=[['pc','Profit center'],['grp','Group'],['rev','Revenue'],['exp','Operating expense'],['noi','Net operating income'],
                ['or','Operating ratio'],['mi','Miles'],['rcpm','Revenue CPM'],['ccpm','Cost CPM']];
  function pcTable(C,K){
    const r = K.head>=0 ? K.R[K.head] : null;
    const a = arr => r ? K.agg(arr, r) : 0;
    return present(2).map(c=>{
      const rev=a(C.pcRev[c]), exp=a(C.pcExp[c]), mi=a(C.pcMiles[c]), fsc=a(C.pcFsc[c]), lh=a(C.pcLha[c]);
      return {id:c, pc: c ? (CLS[c]?CLS[c].name:'#'+c) : 'No profit center', grp: CLS[pcParent(c)] ? CLS[pcParent(c)].name : '',
              rev, exp, noi:rev-exp, or: state.oldOR ? (oldOr(lh,rev,exp)||0) : ((rev-fsc)?(exp-fsc)/(rev-fsc):0), mi, rcpm:mi?rev/mi:0, ccpm:mi?exp/mi:0, on:C.pcOn.has(c)};
    }).filter(x=>x.rev||x.exp||x.mi||x.on);
  }
  function subtitle(){
    const subs = META.subsidiaries.filter(s=>state.subs.has(s.id));
    const named = subs.length<=2 ? subs.map(s=>s.name).join(' + ') : subs.length+' subsidiaries';
    const p = PER[state.asOf];
    return named + ' — ' + presetLabel() + (state.preset!=='custom' && p ? ' as of '+p.name : '');
  }
  function filterSummary(){
    return FILTERS.filter(f=>f!=='sep' && !f.server && state[f.key].size!==allIds(f).length)
      .map(f=>f.label+': '+summary(f)).join(' · ');
  }
  // Every account that isn't on the statement being shown, whether or not it has postings. A summary account
  // that only groups accounts which are on the report holds nothing, so it isn't listed; a real (non-summary)
  // parent with no Account Group is, because its own postings are in none of the totals. A group that belongs
  // to the other statement doesn't put an account on this one.
  // NetSuite's own accounts (NS10, NS18, ...) are ignored here: they aren't part of the chart anyone maintains.
  const isSystemAcct = num => /^NS\d+$/i.test(String(num||''));
  function notOnReportList(){
    const bs=isBS(), list=(bs?CH.bsList:CH.list).filter(a=>!isSystemAcct(a.num)),
          src=(bs ? (BSDATA?BSDATA.excluded:[]) : (DATA.excluded||[])).filter(x=>!isSystemAcct(x.num));
    const onRep = a => a.g!==null && groupKind(a.g)===(bs?'bs':'is');
    const ex={}; src.forEach(x=>{ ex[x.id]=x; });
    const why = x => x.group ? 'Account Group "'+x.group+'" is not recognised' : 'No Account Group';
    if(!list.length){      // the chart couldn't be read: fall back to accounts that have activity
      return src.map(x=>({id:x.id, num:x.num, name:x.name, type:x.type, amounts:x.amounts, reason:why(x)}));
    }
    const hasOnReportKid=new Set();
    list.forEach(a=>{ if(!onRep(a)) return; let pid=a.parent, guard=0;
      while(pid && CH.byId[pid] && guard++<20){ hasOnReportKid.add(pid); pid=CH.byId[pid].parent; } });
    const total = x => x.amounts ? x.amounts.reduce((t,v)=>t+Math.abs(v),0) : 0;
    return list.filter(a=>{
        if(onRep(a)) return false;
        if(a.summary && hasOnReportKid.has(a.id)) return false;
        if(a.inactive && !ex[a.id]) return false;
        return true;
      }).map(a=>({id:a.id, num:a.num, name:a.name, type:a.type, amounts: ex[a.id] ? ex[a.id].amounts : null,
        reason: a.group && a.g!==null ? 'Account Group "'+a.group+'" belongs to the '+(bs?'income statement':'balance sheet')
              : a.group ? 'Account Group "'+a.group+'" is not recognised'
              : hasOnReportKid.has(a.id) ? 'No Account Group — its sub-accounts are on the report, its own postings are not'
              : 'No Account Group'}))
      .sort((p,q)=> (total(q)>=0.5)-(total(p)>=0.5) || total(q)-total(p) || String(p.num).localeCompare(String(q.num),undefined,{numeric:true}));
  }
  function renderExcluded(K){
    const bs=isBS();
    const X = notOnReportList();
    const active = X.filter(x=>x.amounts && x.amounts.some(v=>Math.abs(v)>=0.5)).length;
    $('exclWrap').hidden = !X.length;
    $('fc-excl').textContent = X.length ? X.length+' account'+(X.length===1?'':'s')+(active ? ' · '+active+' with '+(bs?'a balance':'activity') : '') : '';
    $('exclNote').textContent = bs
      ? "Balance sheet accounts that aren't on the report: they have no Account Group, or one the report doesn't recognise. Balances are at the dates shown, net debit / (credit). They are in none of the totals above, so the sheet is out of balance by their total until they are assigned. Summary accounts that only group other accounts, and NetSuite's own NS accounts, aren't listed. Set an Account Group on the account record to bring an account onto the report."
      : "Income and expense accounts that aren't on the report: they have no Account Group, or one the report doesn't recognise. Amounts are for the selected periods and subsidiaries, in none of the totals above, and ignore the dimension filters (net debit / (credit)). Summary accounts that only group other accounts, and NetSuite's own NS accounts, aren't listed. Set an Account Group on the account record to bring an account onto the report.";
    if(!X.length) return;
    $('exclHead').innerHTML='<th>Account</th><th>Type</th><th>Reason</th>'+K.R.map(r=>'<th>'+esc(r.label)+'</th>').join('');
    $('exclBody').innerHTML=X.map(x=>{
      const vals = x.amounts ? (bs ? K.vec(x.amounts) : K.vec(x.amounts).v) : null;
      return '<tr><td><span class="anum">'+esc(x.num)+'</span>'+esc(x.name)+'</td><td class="dim">'+esc(x.type)+'</td>'
        + '<td class="dim rsn">'+esc(x.reason)+'</td>'
        + K.R.map((r,i)=>{ if(!vals || vals[i]===null) return '<td class="dim">—</td>';
            const [a,,neg]=cellText('det', r, vals[i], null); return '<td class="'+(neg?'neg':'')+'">'+a+'</td>'; }).join('')+'</tr>';
    }).join('');
  }

  // ======================= BALANCE SHEET =======================
  // Each column is the balance at a month end. The headings that hold accounts directly are Account Groups
  // (17 of them); the headings above them — Current Assets, Fixed Assets and so on — are subtotals in this layout.
  const BS_NAMES = {26:'Long Term Assets',25:'Accrued Liabilities',24:'Capital Stock',23:'Retained Earnings',10:'Cash',11:'Accounts Receivable',12:'Prepaid Expenses',13:'Inventories',14:'Land and Buildings',
    15:'Revenue Equipment',16:'Other Fixed Assets',17:'Operating Right of Use Assets',18:'Deferred Charges',
    19:'Accounts Payable',20:'Other Current Liabilities',21:'Long Term Liabilities',22:"Stockholders' Equity"};
  // A new group sits in the subtotal that matches its accounts' types (the server decides, from the chart):
  //   ca/fa/oa = current, fixed, other assets; cl/ltl/eq = current liabilities, long term liabilities, equity.
  const bsName = g => g<100 ? (GNAME[g]||BS_NAMES[g]) : (GDEF[g] ? GDEF[g].name : 'Group '+g);
  const bsSide = g => g<100 ? (g>=19 && g!==26 ? -1 : 1)               // liabilities and equity read positive as credits
                     : (GDEF[g] && ['ca','fa','oa'].indexOf(GDEF[g].bucket)>=0 ? 1 : -1);
  function bsLists(){
    const CA=[10,11,12,13,...dynBS('ca')], LTA=[26], FA=[14,15,16,...dynBS('fa')], OA=[17,18,...dynBS('oa')];
    const CL=[19,20,25,...dynBS('cl')], LTL=[21,...dynBS('ltl')], EQ=[22,24,23,...dynBS('eq')];
    return {CA, LTA, FA, OA, CL, LTL, EQ, assets:[...CA,...LTA,...FA,...OA], liab:[...CL,...LTL], le:[...CL,...LTL,...EQ]};
  }
  function bsLayout(){
    const L=bsLists();
    return [
      ['head','ASSETS'],
      ['sub','Current Assets'], ...L.CA, ['tot','Total Current Assets',L.CA],
      ...L.LTA,
      ['sub','Fixed Assets'], ...L.FA, ['tot','Total Fixed Assets',L.FA],
      ['sub','Other Assets'], ...L.OA, ['tot','Total Other Assets',L.OA],
      ['grand','TOTAL ASSETS',L.assets],
      ['head','LIABILITIES'],
      ['sub','Current Liabilities'], ...L.CL, ['tot','Total Current Liabilities',L.CL],
      ...L.LTL,
      ['tot','Total Liabilities',L.liab],
      ['equity'],
      ['grand',"TOTAL LIABILITIES & STOCKHOLDERS' EQUITY",L.le]
    ];
  }

  // columns -> values. A "month" column is the balance at that month end; comparisons work as everywhere else.
  function bsProject(){
    const R = resolvedCols(), NC = R.length;
    const pIdx = {}; BSDATA.periods.forEach((p,i)=>{ pIdx[p.id]=i; });
    const pos = {}; R.forEach((r,i)=>{ pos[r.spec.uid]=i; });
    function vec(arr){
      const v=new Array(NC).fill(null);
      R.forEach((r,i)=>{ if(isCompare(r.kind) || r.empty) return; const k=pIdx[r.months[0]]; v[i]= k===undefined ? null : arr[k]; });
      R.forEach((r,i)=>{
        if(!isCompare(r.kind)) return;
        const a=pos[r.a], b=pos[r.b]; if(a===undefined||b===undefined||v[a]===null||v[b]===null) return;
        v[i] = r.kind==='diff' ? v[a]-v[b] : (v[b] ? (v[a]-v[b])/Math.abs(v[b]) : null);
      });
      return v;
    }
    let head = R.findIndex(r=>!isCompare(r.kind) && !r.empty && r.months.includes(state.asOf));
    if(head<0) head = R.findIndex(r=>!isCompare(r.kind) && !r.empty);
    return {NC, R, vec, head};
  }
  // each group's total per date, signed for display; stockholders' equity includes the two calculated earnings lines
  function bsGroupArrays(){
    const B=BSDATA, NP=B.periods.length, out={};
    const L=bsLists(); L.assets.concat(L.le).forEach(g=>{ out[g]=new Array(NP).fill(0); });
    B.accounts.forEach((a,i)=>{ const sg=bsSide(a[2]); (out[a[2]]||(out[a[2]]=new Array(NP).fill(0))); B.bal[i].forEach((v,p)=>{ out[a[2]][p]+=v*sg; }); });
    for(let p=0;p<NP;p++) out[22][p]+=B.earnings.current[p]+B.earnings.prior[p];
    return out;
  }
  // The earnings lines are calculated, not posted. The server names the accounts behind current year earnings.
  const EARN_NOTE = () => 'Current year earnings = net income from the fiscal year start through the date: '
    + ((BSDATA && BSDATA.earningsFormula) || 'accounts 4000\u20138999, except 4180').replace(/^Accounts/,'accounts')
    + '. Prior years\u2019 earnings = every income and expense account before the fiscal year start.';
  function bsRows(K, expandAll, fullMode){
    const full = !!fullMode && CH.bsList.length>0;
    const B=BSDATA, A=B.accounts, NP=B.periods.length, T=B.tree||{};
    const zero=new Array(NP).fill(0), GA=bsGroupArrays(), out=[];
    const row=(kind,label,arr,extra)=>{
      const v=K.vec(arr), o=Object.assign({kind,label,vals:v}, extra||{});
      if(full && (kind==='det'||kind==='par')) o.zero=!v.some(x=>x!==null && Math.abs(x)>=0.5);
      return o;
    };
    const shows=arr=>K.vec(arr).some(v=>v!==null && Math.abs(v)>=0.5);
    const byNum=(x,y)=>String(x.num||'').localeCompare(String(y.num||''), undefined, {numeric:true});
    const idxOf={}; A.forEach((a,i)=>{ idxOf[a[4]]=i; });
    const sum=list=>{ const t=new Array(NP).fill(0); list.forEach(g=>GA[g].forEach((v,p)=>{ t[p]+=v; })); return t; };
    const accArr=i=>{ const sg=bsSide(A[i][2]); return B.bal[i].map(v=>v*sg); };
    // the accounts of one group, nested under their parents; a group uses it under its own heading, the equity section under its own
    const groupBody=g=>{
      const nodes={}, roots=new Map();
      const node=id=>{
        if(nodes[id]) return nodes[id];
        const m = full ? CH.byId[id] : null, t = (!full && T[id]) ? T[id] : null;
        return nodes[id]={id, num:m?m.num:(t?t[0]:''), name:m?m.name:(t?t[1]:''), meta:CH.byId[id]||null, kids:new Map(), leaf:null, own:false};
      };
      if(full){
        CH.bsList.forEach(a=>{
          if(a.g!==g) return;
          const li=idxOf[a.id]; if(a.inactive && li===undefined) return;     // a retired account only shows if it has a balance
          const n=node(a.id); n.own=true; n.leaf=li===undefined?null:li;
          let cur=n, pid=a.parent, guard=0;
          while(pid && CH.byId[pid] && guard++<20){ const p=node(pid); p.kids.set(cur.id,cur); cur=p; pid=CH.byId[pid].parent; }
          roots.set(cur.id,cur);
        });
      } else {
        A.forEach((a,i)=>{
          if(a[2]!==g || !shows(accArr(i))) return;
          const n=node(a[4]); n.leaf=i; n.own=true; n.num=a[0]; n.name=a[1];
          let cur=n, pid=T[a[4]]?T[a[4]][2]:0, guard=0;
          while(pid && T[pid] && guard++<20){ const p=node(pid); p.kids.set(cur.id,cur); cur=p; pid=T[pid][2]; }
          roots.set(cur.id,cur);
        });
      }
      const sumVec=n=>{ const t=new Array(NP).fill(0);
        if(n.leaf!==null) accArr(n.leaf).forEach((v,p)=>{ t[p]+=v; });
        n.kids.forEach(k=>sumVec(k).forEach((v,p)=>{ t[p]+=v; })); return t; };
      const tagsOf=n=>{
        if(!n.meta) return null;
        const m=n.meta, t=[];
        if(m.summary) t.push(['summary','']);
        if(m.inherited && n.own) t.push(['group from parent','']);
        if(full && m.inactive && n.own) t.push(['inactive','']);
        if(full && !n.own && !(m.g!==null && groupKind(m.g)==='bs') && !m.summary) t.push(['not on report','warn']);
        return t.length ? t : null;
      };
      const leafIds=n=>{ const t=[]; if(n.leaf!==null) t.push(A[n.leaf][4]); n.kids.forEach(k=>t.push(...leafIds(k))); return t; };
      const emit=(n,depth)=>{
        const kids=[...n.kids.values()].sort(byNum);
        const vec = n.leaf!==null ? accArr(n.leaf) : zero;
        const own = n.leaf!==null ? [A[n.leaf][4]] : [];
        if(!full && rollupOn() && kids.length){ out.push(row('det', n.name, sumVec(n), {num:n.num, depth, g, ids:leafIds(n), tags:tagsOf(n)})); return; }
        if(!kids.length){ out.push(row('det', n.name, vec, {num:n.num, depth, g, ids:own, tags:tagsOf(n)})); return; }
        out.push(row('par', n.name, sumVec(n), {num:n.num, depth, g, ids:leafIds(n), tags:tagsOf(n)}));
        if(n.own) out.push(row('det', n.name+' (direct)', vec, {num:n.num, depth:depth+1, g, ids:own}));
        kids.forEach(k=>emit(k,depth+1));
      };
      [...roots.values()].sort(byNum).forEach(n=>emit(n,0));
    };
    const idsOf=gs=>A.filter(a=>gs.includes(a[2])).map(a=>a[4]);
    const group=g=>{
      out.push(row('sec', bsName(g), GA[g], {g, ids:idsOf([g])}));
      if(!isOpenSection(expandAll, g)) return;
      const start=out.length;
      groupBody(g);
      if(out.length>start) out.push(row('tot', 'Total '+bsName(g), GA[g], {g, ids:idsOf([g])}));
    };
    // Stockholders' equity is a section of its own, apart from liabilities. The Stockholders' Equity group's accounts (retained
    // earnings among them) sit directly under the heading, any other equity group follows, and the two calculated earnings
    // lines close the section before its total.
    const equity=()=>{
      const EQ=bsLists().EQ;
      const nrm=x=>String(x||'').toLowerCase().replace(/[\u2018\u2019']/g,'').replace(/\s+/g,' ').trim();
      const isRE=g=>g===23 || nrm(bsName(g))==='retained earnings';
      const capG=EQ.filter(g=>g!==22 && !isRE(g)), reG=EQ.filter(g=>g!==22 && isRE(g));
      // Capital stock: the Stockholders' Equity group's own accounts plus every equity group that isn't retained earnings.
      // Retained earnings: the retained earnings group(s) plus the two calculated earnings lines.
      const earn=B.earnings.current.map((v,p)=>v+B.earnings.prior[p]);
      const capArr=sum(capG).map((v,p)=>v+GA[22][p]-earn[p]);
      const reArr=sum(reG).map((v,p)=>v+earn[p]);
      out.push({kind:'bhead', label:"STOCKHOLDERS' EQUITY", vals:null, g:22, toggle:true});
      if(isOpenSection(expandAll, 22)){
        const s22=out.length;
        groupBody(22);
        if(out.length>s22){          // accounts in the generic equity group: give them a heading and a total of their own
          const own=GA[22].map((v,p)=>v-earn[p]);
          out.splice(s22, 0, row('sec', 'Other equity accounts', own, {g:22, ids:idsOf([22])}));
          out.push(row('tot', 'Total other equity accounts', own, {g:22, ids:idsOf([22])}));
        }
        capG.forEach(group);
      }
      // one capital group: its own total is the section total, under the group's exact name
      const capLabel = capG.length===1 ? 'Total '+bsName(capG[0]) : 'Total Capital Stock';
      const last=out[out.length-1];
      if(!(capG.length===1 && last && last.kind==='tot' && last.label===capLabel)) out.push(row('tot', capLabel, capArr));
      // Retained earnings groups read as one section, however many groups carry the name
      const reName = reG.length ? bsName(reG[0]) : 'Retained Earnings';
      if(reG.length && isOpenSection(expandAll, 22)) out.push(row('sec', reName, sum(reG), {g:reG[0], ids:idsOf(reG)}));
      if(isOpenSection(expandAll, 22)){
        if(reG.length && isOpenSection(expandAll, reG[0])) reG.forEach(groupBody);
        const calc={num:'', depth:0, g:22, calc:true, tags:[['calculated','']]};
        if(B.earnings.prior.some(v=>Math.abs(v)>=0.5)) out.push(row('det', "Prior years' earnings (not yet closed to retained earnings)", B.earnings.prior, calc));
        out.push(row('det', 'Current year earnings', B.earnings.current, calc));
        if(full) out.push({kind:'note', label:EARN_NOTE(), vals:null});      // Accounts view spells the calculation out
      }
      out.push(row('tot', 'Total '+reName, reArr));
      out.push(row('tot', "Total Stockholders' Equity", capArr.map((v,p)=>v+reArr[p])));
    };
    bsLayout().forEach(it=>{
      if(typeof it==='number') return group(it);
      if(it[0]==='equity') return equity();
      const [k,label,list]=it;
      if(k==='head' || k==='sub') out.push({kind:k==='head'?'bhead':'bsub', label, vals:null});
      else out.push(row(k, label, sum(list)));
    });
    // an unassigned account leaves the sheet out of balance by its balance: say so rather than hide it
    const L=bsLists(), ta=K.vec(sum(L.assets)), tle=K.vec(sum(L.le));
    const diff=K.R.map((r,i)=> (isCompare(r.kind) || ta[i]===null || tle[i]===null) ? null : ta[i]-tle[i]);
    if(diff.some(v=>v!==null && Math.abs(v)>=0.5)) out.push({kind:'warn', label:'Out of balance — accounts not on the report, or income/expense outside the earnings formula', vals:diff});
    return out;
  }
  function renderBS(K){
    const full = !!state.showAll && CH.bsList.length>0;
    const rows = bsRows(K, expandAllNow(), full);
    $('stmt').hidden=false; $('emptyMsg').hidden=true;
    const cc = r => isCompare(r.kind) ? ' ccol' : '';
    $('stmtHead').innerHTML =
      '<tr class="mrow"><th></th>'+K.R.map(r=>'<th class="grp'+cc(r)+'">'+esc(r.label)+'</th>').join('')+'</tr>'+
      '<tr class="hrow"><th>Account</th>'+K.R.map(r=>'<th class="grp'+cc(r)+'">'+(r.kind==='diff'?'Change':r.kind==='pchg'?'% change':'Balance')+'</th>').join('')+'</tr>';
    const tagHtml = t => t ? t.map(([x,k])=>' <span class="acct-tag'+(k?' '+k:'')+'">'+x+'</span>').join('') : '';
    BSK = K;
    const cells = (row,ri) => K.R.map((r,i)=>{
      const v = row.vals ? row.vals[i] : null;
      if(!row.vals) return '<td class="grp'+cc(r)+'"></td>';
      if(row.zero) return '<td class="grp'+cc(r)+'" data-c="'+i+'">—</td>';
      if(v===null || v===undefined || isNaN(v)) return '<td class="grp'+cc(r)+'" data-c="'+i+'">—</td>';
      const txt = r.kind==='pchg' ? pctSigned(v) : usd(v);
      const drill = row.ids && row.ids.length && !isCompare(r.kind) && !r.empty;     // click an amount for the entries behind it
      return '<td class="grp'+(v<0?' neg':'')+cc(r)+(drill?' dr':'')+'" data-c="'+i+'"'+(drill?' data-ri="'+ri+'"':'')+'>'+txt+'</td>';
    }).join('');
    STMT_ROWS = rows;
    $('stmtBody').innerHTML = rows.map((r,ri)=>{
      const c = cells(r,ri);
      if(r.kind==='bhead') return '<tr class="bhead"><td>'+(r.toggle
        ? '<button type="button" data-g="'+r.g+'" aria-expanded="'+(state.mode!=='analyze' ? true : !!open[r.g])+'">'+esc(r.label)+'</button>'
        : esc(r.label))+'</td>'+c+'</tr>';
      if(r.kind==='note') return '<tr class="note"><td colspan="'+(K.R.length+1)+'">'+esc(r.label)+'</td></tr>';
      if(r.kind==='bsub')  return '<tr class="bsub"><td>'+esc(r.label)+'</td>'+c+'</tr>';
      if(r.kind==='sec') return '<tr class="sec"><td><button type="button" data-g="'+r.g+'" aria-expanded="'+(state.mode!=='analyze' ? true : !!open[r.g])+'">'+esc(r.label)+'</button></td>'+c+'</tr>';
      if(r.kind==='det' || r.kind==='par') return '<tr class="'+r.kind+(r.zero?' zero':'')+'"><td class="bn" style="padding-left:'+(18+(r.depth||0)*18)+'px">'
        + (r.num ? '<span class="anum">'+esc(r.num)+'</span>' : '')+esc(r.label)+tagHtml(r.tags)+'</td>'+c+'</tr>';
      return '<tr class="'+(r.kind==='warn' ? 'tot warnrow' : r.kind)+'"><td>'+esc(r.label)+'</td>'+c+'</tr>';
    }).join('');
  }
  function renderBSReadout(K){
    const h=K.head; if(h<0){ $('readout').innerHTML=''; return; }
    const GA=bsGroupArrays(), NP=BSDATA.periods.length;
    const at=list=>{ const t=new Array(NP).fill(0); list.forEach(g=>GA[g].forEach((v,p)=>{ t[p]+=v; })); return K.vec(t)[h] || 0; };
    const L=bsLists(), ta=at(L.assets), tl=at(L.liab), eq=at(L.EQ);
    const items=[['As of',esc(K.R[h].label)],['Total assets','$'+usd(ta)],['Total liabilities','$'+usd(tl)],["Stockholders' equity",'$'+usd(eq)]];
    $('readout').innerHTML=items.map(([k,v,bad],i)=>'<div'+(i===0?' class="rfor"':'')+'><dt>'+k+'</dt><dd'+(bad?' class="neg"':'')+'>'+v+'</dd></div>').join('');
  }
  function renderAllBS(){
    LAST={C:null, K:null};
    if(!BSDATA) return;
    const K=bsProject(); LAST={C:null, K};
    $('subtitle').textContent=subtitle();
    renderBSReadout(K); renderBS(K); renderExcluded(K);
    $('reviewWrap').hidden=true;
    // warnings from the server (such as "no account has a balance sheet group yet"), and what the filters don't touch
    const parts=(BSDATA.warnings||[]).slice();
    if(state.showAll) parts.push(CH.bsList.length
      ? 'Every balance sheet account on the report, nested as it is in NetSuite, including accounts with no balance. Accounts that aren\'t on the report are listed at the bottom.'
      : 'The chart of accounts could not be read'+(META.chartError ? ' ('+META.chartError+')' : '')+', so only accounts with a balance are shown.');
    if(FILTERS.some(f=>f!=='sep' && !f.server && state[f.key] && state[f.key].size!==allIds(f).length))
      parts.push('Dimension filters apply to the income statement; the balance sheet shows every balance.');
    const an=$('acctNote'); an.textContent=parts.join(' '); an.hidden=!parts.length;
    an.classList.toggle('warn', !!(BSDATA.warnings||[]).length);
  }

  // ---- balance sheet exports ----
  function bsSheet(K){
    const rows=bsRows(K,true,false), sheet=[];
    const hl = K.head>=0 ? K.R[K.head].label : '';
    sheet.push([{v:'Balance sheet — '+hl,s:'title'}]);
    sheet.push([{v:subtitle(),s:'muted'}]);
    sheet.push([{v:'Balances at each date; liabilities and equity shown as credits. Current year earnings is calculated from accounts 4000\u20138999, except 4180.'
      +(rollupOn()?' · Collapsed to parent accounts':''),s:'muted'}]);
    sheet.push([{v:'Generated '+new Date().toLocaleString(),s:'muted'}]);
    sheet.push([]);
    const hr=sheet.length;
    sheet.push([{v:'Account',s:'bold'}].concat(K.R.map(r=>({v:r.label,s:'head'}))));
    rows.forEach(row=>{
      const bold=row.kind!=='det', tree=row.kind==='det'||row.kind==='par';
      const label = tree ? '    '.repeat((row.depth||0)+1)+(row.num?row.num+'  ':'')+row.label : row.label;
      const line=[{v:label,s:bold?'bold':'default'}];
      K.R.forEach((r,i)=>{
        const v=row.vals ? row.vals[i] : null;
        if(v===null || v===undefined || isNaN(v)){ line.push(null); return; }
        line.push(r.kind==='pchg' ? {v,s:'pct'} : {v:Math.round(v*100)/100, s:bold?'amtBold':'amt'});
      });
      sheet.push(line);
    });
    const X=notOnReportList();
    if(X.length){
      sheet.push([]);
      sheet.push([{v:'Accounts not on Report — net debit / (credit) at each date',s:'bold'}]);
      X.forEach(x=>{ const vals=x.amounts ? K.vec(x.amounts) : null;
        sheet.push([{v:'    '+x.num+'  '+x.name+'  ['+x.reason+']'}].concat(K.R.map((r,i)=>(!vals||vals[i]===null)?null:{v:vals[i], s:r.kind==='pchg'?'pct':'amt'}))); });
    }
    return {name:'Balance sheet', rows:sheet, freeze:{cols:1, rows:hr+1}, widths:[54].concat(K.R.map(()=>16))};
  }
  function exportBsXlsx(){
    const K=bsProject();
    download(new Blob([XLSX.build([bsSheet(K)])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), fileName()+'.xlsx');
    status('');
  }
  // Excel (detailed) on any report — the balance sheet, the income statement, saved and custom reports alike.
  function exportDetailXlsx(){ return isBS() ? exportBsDetailXlsx() : exportIsDetailXlsx(); }

  // Income statement: the statement as shown, every posting line behind each account in the columns on screen
  // (with the statement's filters), and a tie-out of the lines to each column.
  function exportIsDetailXlsx(){
    if(isPivot()){ status('Excel (detailed) is not available for a pivot report. Use Excel or PDF.', true); return; }
    const G0=EXPORT_GRAPH;                  // the graph, if one was asked for, as it was when Export was clicked
    if(!DATA) return;
    const C=compute(), K=project(C), A=DATA.accounts;
    const cols=K.R.map((r,i)=>({r,i})).filter(({r})=>!isCompare(r.kind) && !r.empty);
    if(!cols.length){ status('There are no columns to list.',true); return; }
    const months=[...new Set([].concat(...cols.map(({r})=>r.months)))];
    const pIdx={}; DATA.periods.forEach((p,i)=>{ pIdx[p.id]=i; });
    const gName=g=>g<10 ? (GNAME[g]||GROUPS[g]) : (GDEF[g] ? GDEF[g].name : 'Group '+g);
    const accts=[];
    A.forEach((a,i)=>{ const v=K.vec(C.byAcct[i]).v; if(cols.some(({i:ci})=>v[ci]!==null && Math.abs(v[ci])>=0.005)) accts.push({id:a[4], num:a[0], name:a[1], g:a[2], sg:sign(a[2]), sec:gName(a[2]), v}); });
    if(!accts.length){ status('There are no accounts to list.',true); return; }
    const subs=[...state.subs], filt=drillFilters();
    const byAcct={}, tot={}, capped=new Set();
    const btn=$('exportBtn'); btn.disabled=true;
    try{
      const CH=30; let done=0;
      const fetchSet=ids=>{
        const res=call('entries', Object.assign({periods:months.join(','), subs:subs.join(','), accounts:ids.join(',')}, filt));
        Object.keys(res.totals||{}).forEach(k=>{ tot[k]=res.totals[k]; });
        return res;
      };
      for(let i=0;i<accts.length;i+=CH){
        const ids=accts.slice(i,i+CH).map(a=>a.id);
        status('Collecting entries… '+done+' of '+accts.length+' accounts');
        const res=fetchSet(ids);
        if(res.truncated && ids.length>1){
          for(const id of ids){
            const r1=fetchSet([id]);
            (r1.rows||[]).forEach(x=>{ (byAcct[x.a]||(byAcct[x.a]=[])).push(x); });
            if(r1.truncated) capped.add(id);
            done++; status('Collecting entries… '+done+' of '+accts.length+' accounts');
          }
          continue;
        }
        (res.rows||[]).forEach(x=>{ (byAcct[x.a]||(byAcct[x.a]=[])).push(x); });
        if(res.truncated) ids.forEach(id=>capped.add(id));
        done+=ids.length;
      }
      status('Building workbook…');
      const cents=v=>Math.round(v*100)/100;
      const rows=[[{v:'Entries behind the statement — '+caption(),s:'title'}],[{v:subtitle(),s:'muted'}],
        [{v:'Every posting line behind each account in the columns shown, with the statement’s filters'+(filterSummary()?' ('+filterSummary()+')':'')+'. Debits are positive, credits negative; “Statement amount” is signed as the statement shows it (revenue positive).',s:'muted'}],
        [{v:'Generated '+new Date().toLocaleString(),s:'muted'}],[]];
      const head=['Account #','Account','Section','Date','Type','Number','Name','Memo','Period','Subsidiary','Department','Profit center','Location','Mode','Service type','Debit','Credit','Statement amount','Internal ID'];
      rows.push(head.map(v=>({v,s:'bold'})));
      const hdr=rows.length;
      const sum=[[{v:'Tie-out of entries to the statement — '+caption(),s:'title'}],[],
        ['Account #','Account','Section','Entries'].concat(...cols.map(({r})=>[r.label+' — statement', r.label+' — entries'])).concat(['Check']).map(v=>({v,s:'bold'}))];
      const ordered=accts.slice().sort((x,y)=>String(x.num).localeCompare(String(y.num),undefined,{numeric:true}));
      let nEntries=0;
      ordered.forEach(a=>{
        const list=byAcct[a.id]||[], t=tot[a.id]||{n:0};
        list.forEach(x=>{
          nEntries++;
          rows.push([a.num, a.name, a.sec, x.date, x.type, x.num||('#'+x.id), x.name, x.memo, x.period, x.sub, x.dep, x.cls, x.loc, x.md, x.svc,
                     x.amt>0?{v:x.amt,s:'amt'}:null, x.amt<0?{v:-x.amt,s:'amt'}:null, {v:cents(x.amt*a.sg),s:'amt'}, x.id]);
        });
        const line=[a.num, a.name, a.sec, t.n]; const bad=[];
        cols.forEach(({r,i:ci})=>{
          const n=r.kind==='avg' ? r.months.length : 1, stmt=cents((a.v[ci]||0)*n);
          let got=0; list.forEach(x=>{ if(r.months.includes(x.pp)) got+=x.amt*a.sg; }); got=cents(got);
          line.push({v:stmt,s:'amt'}, {v:got,s:Math.abs(got-stmt)>=0.5 && !capped.has(a.id)?'amtBold':'amt'});
          if(!capped.has(a.id) && Math.abs(got-stmt)>=0.5) bad.push(r.label);
        });
        line.push(capped.has(a.id) ? ('Listing capped at '+list.length+' of '+t.n+' entries') : (bad.length ? ('Does not tie — '+bad.join(', ')) : ''));
        sum.push(line);
      });
      const sheets=[statementSheet(C,K,'Income statement',caption()),
        {name:'Entries', rows, widths:[11,34,24,12,18,16,28,40,14,22,18,18,18,14,14,14,14,17,11], freeze:{rows:hdr, cols:2}},
        {name:'Tie-out', rows:sum, widths:[11,36,26,10].concat(...cols.map(()=>[16,16])).concat([40]), freeze:{rows:3}}];
      download(new Blob([XLSX.build(sheets)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), fileName()+'_detailed.xlsx');
      status(nEntries.toLocaleString()+' entries across '+accts.length+' accounts exported'+(capped.size?' — '+capped.size+' account'+(capped.size>1?'s were':' was')+' capped; see the Tie-out sheet.':'.'));
    } catch(err){ status('Excel (detailed) failed: '+err.message,true); }
    finally{ btn.disabled=false; }
  }

  // Excel (detailed): the balance sheet as shown, plus every posting line behind each account's balance at the
  // selected date, and a tie-out of the lines to the balance. Entries run from the start of the books through the
  // selected date, so they add up to the balance on the sheet.
  function exportBsDetailXlsx(){
    if(!BSDATA){ return; }
    const K=bsProject();
    if(K.head<0){ status('Choose a balance sheet date first.',true); return; }
    const hc=K.R[K.head], pid=hc.months[0];
    const per=BSDATA.periods.find(p=>p.id===pid);
    const hi=BSDATA.periods.findIndex(p=>p.id===pid);
    // accounts on the report, then the ones that aren't, each with its balance at the selected date
    const accts=[];
    BSDATA.accounts.forEach((a,i)=>{ accts.push({id:a[4], num:a[0], name:a[1], sec:bsName(a[2]), sg:bsSide(a[2]), bal:BSDATA.bal[i][hi]}); });
    (BSDATA.excluded||[]).filter(x=>!isSystemAcct(x.num)).forEach(x=>{
      accts.push({id:x.id, num:x.num, name:x.name, sec:'Not on report'+(x.reason?' — '+x.reason:''), sg:(x.type==='AcctPay'||x.type==='OthCurrLiab'||x.type==='LongTermLiab'||x.type==='CredCard'||x.type==='Equity'||x.type==='DeferRevenue')?-1:1,
                  bal:x.amounts?x.amounts[hi]:0});
    });
    if(!accts.length){ status('There are no accounts to list.',true); return; }
    const subs=[...state.subs];
    const byAcct={}, tot={}, capped=new Set();
    const btn=$('exportBtn'); btn.disabled=true;
    try{
      const CH=30; let done=0;
      const fetchSet=ids=>{
        const res=call('bsentries',{period:pid, subs:subs.join(','), accounts:ids.join(',')});
        Object.keys(res.totals||{}).forEach(k=>{ tot[k]=res.totals[k]; });
        return res;
      };
      for(let i=0;i<accts.length;i+=CH){
        const ids=accts.slice(i,i+CH).map(a=>a.id);
        status('Collecting entries… '+done+' of '+accts.length+' accounts');
        let res=fetchSet(ids);
        if(res.truncated && ids.length>1){           // too many lines for one request: take the accounts one at a time
          for(const id of ids){
            const r1=fetchSet([id]);
            (r1.rows||[]).forEach(x=>{ (byAcct[x.a]||(byAcct[x.a]=[])).push(x); });
            if(r1.truncated) capped.add(id);
            done++; status('Collecting entries… '+done+' of '+accts.length+' accounts');
          }
          continue;
        }
        (res.rows||[]).forEach(x=>{ (byAcct[x.a]||(byAcct[x.a]=[])).push(x); });
        if(res.truncated) ids.forEach(id=>capped.add(id));
        done+=ids.length;
      }
      status('Building workbook…');
      const cents=v=>Math.round(v*100)/100;
      const r0=[{v:'Entries behind the balance sheet — as of '+(per?per.name:hc.label),s:'title'}];
      const rows=[r0,[{v:subtitle(),s:'muted'}],
        [{v:'Every posting line from the start of the books through '+(per?per.end:'the selected date')+', consolidated as the balance sheet is. Debits are positive, credits negative; “Balance sheet amount” is signed as the sheet shows it (liabilities and equity as credits).',s:'muted'}],
        [{v:'Generated '+new Date().toLocaleString(),s:'muted'}],[]];
      const head=['Account #','Account','Section','Date','Type','Number','Name','Memo','Period','Subsidiary','Department','Class','Location','Mode','Service type','Debit','Credit','Balance sheet amount','Running balance','Internal ID'];
      rows.push(head.map(v=>({v,s:'bold'})));
      const hdr=rows.length;
      const sum=[[{v:'Tie-out of entries to the balance sheet — as of '+(per?per.name:hc.label),s:'title'}],[],
        ['Account #','Account','Section','Entries','Balance on the sheet','Sum of entries','Difference','Note'].map(v=>({v,s:'bold'}))];
      const ordered=accts.slice().sort((x,y)=>String(x.num)<String(y.num)?-1:String(x.num)>String(y.num)?1:0);
      let nEntries=0;
      ordered.forEach(a=>{
        const list=byAcct[a.id]||[]; let run=0;
        list.forEach(x=>{
          const sg=a.sg, bs=cents(x.amt*sg); run=cents(run+bs); nEntries++;
          rows.push([a.num, a.name, a.sec, x.date, x.type, x.num||('#'+x.id), x.name, x.memo, x.period, x.sub, x.dep, x.cls, x.loc, x.md, x.svc,
                     x.amt>0?{v:x.amt,s:'amt'}:null, x.amt<0?{v:-x.amt,s:'amt'}:null, {v:bs,s:'amt'}, {v:run,s:'amt'}, x.id]);
        });
        const t=tot[a.id]||{n:0,amt:0}, sumSigned=cents(t.amt*a.sg), diff=cents(a.bal*a.sg-sumSigned);
        const note = capped.has(a.id) ? ('Listing capped at '+list.length+' of '+t.n+' entries') : (Math.abs(diff)>=0.5?'Does not tie — check':'');
        sum.push([a.num, a.name, a.sec, t.n, {v:cents(a.bal*a.sg),s:'amt'}, {v:sumSigned,s:'amt'}, {v:diff,s:Math.abs(diff)>=0.5?'amtBold':'amt'}, note]);
      });
      const E=BSDATA.earnings;
      if(E && hi>=0){
        sum.push([]);
        sum.push([{v:'Calculated lines (no entries of their own)',s:'bold'}]);
        sum.push(['','Prior years’ earnings','Stockholders’ Equity','',{v:cents(E.prior[hi]),s:'amt'},null,null,'Income and expense accounts before the fiscal year start']);
        sum.push(['','Current year earnings','Stockholders’ Equity','',{v:cents(E.current[hi]),s:'amt'},null,null,((BSDATA.earningsFormula||'Accounts 4000–8999, except 4180')+'; see the income statement for the entries')]);
      }
      const sheets=[bsSheet(K),
        {name:'Entries', rows, widths:[11,34,24,12,18,16,28,40,14,22,18,18,18,14,14,14,14,17,17,11], freeze:{rows:hdr, cols:2}},
        {name:'Tie-out', rows:sum, widths:[11,36,30,10,18,18,14,48], freeze:{rows:3}}];
      download(new Blob([XLSX.build(withGraph(sheets, G0))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), fileName()+'_detailed.xlsx');
      status(nEntries.toLocaleString()+' entries across '+accts.length+' accounts exported'+(capped.size?' — '+capped.size+' account'+(capped.size>1?'s were':' was')+' capped; see the Tie-out sheet.':'.'));
    } catch(err){ status('Excel (detailed) failed: '+err.message,true); }
    finally{ btn.disabled=false; }
  }
  function exportBsPdf(){
    const K=bsProject(), rows=bsRows(K,true,false);
    const PER_PAGE=perPdfPage(K.NC, portraitPdf()?6:8), chunks=[];
    for(let s0=0;s0<K.NC;s0+=PER_PAGE) chunks.push(K.R.map((r,i)=>({r,i})).slice(s0,s0+PER_PAGE));
    const kindOut = k => k==='bhead' ? 'sec' : k==='bsub' ? 'par' : k==='warn' ? 'ratio' : k;
    const sec = { title: subtitle(), chunks: chunks.map((cols,ci)=>({
      part: chunks.length>1 ? ('Part '+(ci+1)+' of '+chunks.length) : '',
      cols: cols.map(c=>c.r.label),
      heads: cols.map(c=>({label:c.r.label, a:(c.r.kind==='diff'?'Change':c.r.kind==='pchg'?'% change':'Balance'), m:''})),
      rows: rows.map(row=>({
        kind: kindOut(row.kind),
        label: (row.kind==='det'||row.kind==='par') ? ((row.num?row.num+'  ':'')+row.label) : row.label,
        pad: String((row.kind==='det'||row.kind==='par') ? 10+(row.depth||0)*9 : 3),
        cells: cols.map(({r,i})=>{
          const v=row.vals ? row.vals[i] : null;
          if(v===null || v===undefined || isNaN(v)) return {a:'', m:'', neg:false};
          const [a,,neg]=cellText('det', r, v, null); return {a, m:'', neg};
        })
      }))
    })) };
    const doc = { orient:PDF_ORIENT, fit:PDF_FIT, fileName:fileName(), title:'Balance sheet', single:true, note:'', sections:[sec] };
    $('exportBtn').disabled=true; status('Rendering PDF…');
    try{
      const res = fetch(ENDPOINT + (ENDPOINT.indexOf('?')>=0?'&':'?') + 'action=pdf', {
        method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({payload:JSON.stringify(doc)}).toString() });
      const type = res.headers.get('Content-Type')||'';
      if(type.indexOf('pdf')<0){ const t=res.text(); let m='PDF rendering failed.'; try{ m=JSON.parse(t).message||m; }catch(x){} throw new Error(m); }
      download(res.blob(), doc.fileName+'.pdf'); status('');
    } catch(err){ status(err.message,true); }
    finally{ $('exportBtn').disabled=false; }
  }

  // ======================= Layout reports =======================
  // A layout is a saved report of kind "layout": its own lines (headings, accounts, totals, calculations,
  // miles, blanks), the accounts on each line — each optionally narrowed to one dimension value, so one
  // account can sit on a line per shop — and pages, each a set of locations. Amounts come from the same
  // data as the income statement, so columns, CPM, drill and exports all work as they do there.
  const isLayout = () => state.kind==='layout';
  let LDRAFT = null;      // the builder's working copy; the report shows it live while the builder is open
  const layoutById = id => SAVED.find(r=>r.id===+id && r.def && r.def.kind==='layout');
  function curLayout(){
    if(LDRAFT && LDRAFT.id===state.layoutId) return LDRAFT.layout;
    if(defaultLayout(state.layoutId)) return defaultLayoutResolved(state.layoutId);
    const r=layoutById(state.layoutId); return r && r.def ? r.def.layout : null;
  }
  function curLayoutName(){
    if(LDRAFT && LDRAFT.id===state.layoutId) return LDRAFT.name || 'New layout';
    const d=defaultLayout(state.layoutId); if(d) return d.name;
    const r=layoutById(state.layoutId); return r ? r.name : 'Layout';
  }
  // Built-in layouts: listed as reports, and as starting points in the builder. Pages name their locations,
  // matched to this account's locations when the layout is used.
  const DEFAULT_LAYOUTS = [
    {key:'pcis', name:'Income Statement by Profit Center', dyn:'pc', cols:'monthend', after:'monthend'},
    {key:'pc12', name:'Income Statement (12 Month) by Profit Center', dyn:'pc', cols:'p12', after:'p12'},
    {key:'fin', name:'Quarterly Comparison by Division', dyn:'fin', cols:'ann'},
    {key:'ann', name:'Annual & Quarterly Summary', dyn:'ann', cols:'ann'},
    {key:'roa', name:'ROA + OR', dyn:'roa', cols:'roa'},
    {key:'kpi', name:'KPI Summary', dyn:'kpi', cols:'kpi'},
    {key:'shop', name:'Shop Cost Center', dyn:'shop', tpl:{"lines":[],"pages":[{"n":"Shop Cost Center","locNames":["Channahon","Hudson","East","West","Roadside"]},{"n":"Hudson Shop","locNames":["West"]},{"n":"Channahon Shop","locNames":["Channahon"]},{"n":"Maintenance Shop East","locNames":["East"]},{"n":"Maintenance Roadside","locNames":["Roadside"]}]}} ];
  const defaultLayout = key => DEFAULT_LAYOUTS.find(d=>'d:'+d.key===key);
  function resolveTpl(tpl){
    const locs=META.locations||[], nm=x=>String(x||'').split(':').pop().trim().toLowerCase();
    const t=JSON.parse(JSON.stringify(tpl));
    t.pages=(t.pages||[]).map(p=>p.f||p.locs ? p : ({n:p.n, f:{locs:(p.locNames||[]).map(n=>{ const x=locs.find(o=>nm(o.name)===n.toLowerCase()); return x?x.id:null; }).filter(Boolean)}}));
    return t;
  }
  const _dl={};
  const defaultLayoutResolved = key => _dl[key] || (_dl[key] = defaultLayout(key).dyn==='pc' ? pcLayout(key==='d:pc12') : defaultLayout(key).dyn==='fin' ? finLayout() : defaultLayout(key).dyn==='qsum' ? qsumLayout() : defaultLayout(key).dyn==='ann' ? annualLayout() : defaultLayout(key).dyn==='roa' ? roaLayout() : defaultLayout(key).dyn==='kpi' ? kpiLayout() : defaultLayout(key).dyn==='shop' ? shopLayout() : resolveTpl(defaultLayout(key).tpl));
  // the income statement's own lines, with a page for all profit centers, one per profit center (with its members), and untagged
  // Quarterly Comparison by Division: revenue, share of the company's revenue, operating ratio, miles and net income,
  // a column per fiscal year (and the year to date) with its quarters nested beneath it, newest on the left;
  // a page each for System, Dedicated, Open Deck and the whole.
  function finLayout(){
    const lines=[]; let c=0; const nc=()=>++c;
    const kids={}; CH.list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const leaves=a=>{ const o=[]; if(!a.summary && !a.inactive) o.push(a.num); (kids[a.id]||[]).forEach(k=>o.push(...leaves(k))); return o; };
    const accts=g=>CH.list.filter(a=>a.g===g && !(CH.byId[a.parent] && CH.byId[a.parent].g===g)).flatMap(leaves);
    const help=(label,nums,extra)=>{ const id=nc(); lines.push(Object.assign({c:id, l:label, t:'detail', i:0, h:true, a:nums.map(n=>[n,'',null])}, extra||{})); return id; };
    const rev=help('Revenue', accts(0)), co=help('Company revenue (every profit center)', accts(0), {nf:true});
    const fsc=help('Fuel surcharge revenue', [FSC_ACCOUNT]);
    const ex=[1,2,...dynIS(),3].map(g=>help('Expenses '+g, accts(g)));
    const tax=help('Income taxes', accts(4)), esop=help('ESOP related expenses', accts(6));
    const opex=nc(); lines.push({c:opex, l:'Total operating expenses', t:'total', i:0, h:true, f:ex.map(x=>'@'+x).join('+')});
    lines.push({c:nc(), l:'Total Revenue', t:'total', i:0, f:'@'+rev});
    lines.push({c:nc(), l:'% Total', t:'calc', fmt:'pct', i:0, f:'@'+rev+'/@'+co});
    lines.push({c:nc(), l:'Operating Ratio', t:'calc', fmt:'pct', d2:true, i:0, f:'(@'+opex+'-@'+fsc+')/(@'+rev+'-@'+fsc+')'});
    lines.push({c:nc(), l:'Miles', t:'miles', i:0, pm:true});
    lines.push({c:nc(), l:'Net Income/Loss after Extraordinary Items', t:'total', i:0, f:'@'+rev+'-@'+opex+'-@'+tax+'-@'+esop});
    const pc=(label,re)=>{ const root=(META.classes||[]).find(x=>re.test(String(x.name).toLowerCase())); return {n:label, f:{pcs: root ? descendants(CLS, root.id) : [-1]}}; };
    return {lines, pages:[pc('System',/^system/), pc('Dedicated',/^dedicated/), pc('Open Deck',/open deck/), {n:'Total', f:{}}], nest:true};
  }
  // Quarterly Summary: one row per quarter (this year and the two before), with the income statement's own definitions.
  //   Operating Income = Revenue − Operating Expenses.  Revenue w/o FSC = Revenue − fuel surcharge (4100).
  //   NEW OR = (Operating Expenses − FSC) ÷ (Revenue − FSC).  Net Income = the statement's net income before ESOP (operating income less income taxes).
  //   EBITDAE = earnings before interest, income taxes, depreciation, amortization and ESOP expense.
  //   QTD ROA = quarter profit ÷ average of (assets at the start and end of the quarter, less operating right-of-use assets), × 12 ÷ months elapsed.
  const QS_DA = ['6500','6510','6540','6550','6560','6620','6630','6650','7160','7170','5040'];     // depreciation and amortization
  const EB_LEASE = ['7205','7210'];     // operating lease cost on trucks (FMV leases) and on trailers
  const EB_ESOP_CASH = ['7115'];        // ESOP cash contribution expense: stays a cost
  const QS_INT = ['4150','7500','7510','7520','7540','7550'];                                       // interest income and expense, net
  const QS_ROU = ['1650','1655','1660','1665','1670','1675','1680','1685','1690','1695'];            // operating lease right-of-use assets and their amortization
  function qsumLayout(){
    const lines=[]; let c=0; const nc=()=>++c;
    const kids={}; CH.list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const leaves=a=>{ const o=[]; if(!a.summary && !a.inactive) o.push(a.num); (kids[a.id]||[]).forEach(k=>o.push(...leaves(k))); return o; };
    const accts=g=>CH.list.filter(a=>a.g===g && !(CH.byId[a.parent] && CH.byId[a.parent].g===g)).flatMap(leaves);
    const have=n=>CH.list.some(a=>a.num===n);
    const help=(label,nums)=>{ const id=nc(); lines.push({c:id, l:label, t:'detail', i:0, h:true, a:nums.map(n=>[n,'',null])}); return id; };
    const rev=help('Revenue', accts(0)), fsc=help('Fuel surcharge revenue', [FSC_ACCOUNT].filter(have));
    const ex=[1,2,...dynIS(),3].map(g=>help('Expenses '+g, accts(g)));
    const tax=help('Income taxes', accts(4));
    const da=help('Depreciation and amortization', QS_DA.filter(have)), int=help('Interest, net', QS_INT.filter(have));
    const opex=nc(); lines.push({c:opex, l:'Operating Expenses', t:'total', i:0, f:ex.map(x=>'@'+x).join('+')});
    const R=x=>'@'+x;
    const opexLine=lines.pop();
    const add=o=>{ const x=Object.assign({c:nc(), i:0}, o); lines.push(x); return x.c; };
    add({l:'Total Revenue', t:'total', f:R(rev)});
    add({l:'Revenue w/o FSC', t:'total', f:R(rev)+'-'+R(fsc)});
    lines.push(opexLine);
    add({l:'Operating Income', t:'total', f:R(rev)+'-'+R(opex)});
    const ni=add({l:'Net Income (Before ESOP Wage and Interest Exp)', t:'total', f:R(rev)+'-'+R(opex)+'-'+R(tax)});
    add({l:'EBITDAE', t:'total', f:R(rev)+'-'+R(opex)+'+'+R(int)+'+'+R(da)});
    add({l:'Miles', t:'miles'});
    add({l:'QTD ROA', t:'roa', f:R(ni), a:QS_ROU.filter(n=>CH.bsList.some(a=>a.num===n)).map(n=>[n,'',null])});
    add({l:'NEW OR - QTD', t:'calc', fmt:'pct', d2:true, f:'('+R(opex)+'-'+R(fsc)+')/('+R(rev)+'-'+R(fsc)+')'});
    return {lines, pages:[{n:'All profit centers', f:{}}], T:true};
  }
  // Annual & Quarterly Summary: a column per fiscal year (and the year to date) with its four quarters nested beneath it.
  //   Growth compares like with like: a year against the year before, a quarter against the same quarter a year earlier.
  //   Every dollar line has its cost per mile beside it (so Revenue's is the rev per mile, FSC's the FSC per mile, Modified Gross Margin's the average margin per mile).
  //   EBIT = Net Operating Income + net interest.   ROA and OR as in the Quarterly Summary.
  //   Modified Gross Margin = revenue with FSC − fuel − driver wages − benefits − depreciation and rents − maintenance − admin.
  //   Tractors, drivers and employees are the year-end counts (statistical accounts 9030 + 9031; 9060; and 9060 + 9061); growth is against the row before.
  // Shop Cost Center: built from each account's Shop Cost Center Group (the account record's own field), so an account given a
  // group appears here on its own. Four sections (revenues, repair costs, personnel, overhead), each listing its accounts
  // under their parent accounts. A parent line is the total of everything under it; Collapse shows just those, Expand shows the
  // accounts beneath (lines marked ch). Only a section's top-level lines add into its total, so nothing counts twice.
  const SHOP_SECTIONS = [['rev','Shop Revenues','Total Shop Revenues'], ['repair','Truck & Trailer Repair Costs','Total Repair Costs'],
                         ['pers','Shop Personnel Costs','Total Shop Personnel Costs'], ['over','Shop Overhead','Total Shop Overhead']];
  function shopLayout(){
    const t=resolveTpl(defaultLayout('d:shop').tpl);
    const lines=[]; let c=0; const nc=()=>++c;
    const byNum=(x,y)=>String(x.key||'').localeCompare(String(y.key||''), undefined, {numeric:true});
    const totals={};
    SHOP_SECTIONS.forEach(([sg,title,totalLabel])=>{
      const mine=CH.list.filter(a=>a.sg===sg && !a.summary);
      if(!mine.length) return;
      // the accounts of this section in a tree: each under its parents, whatever group the parents themselves carry
      const nodes={}, roots=new Map();
      const node=id=>nodes[id]||(nodes[id]={a:CH.byId[id], kids:new Map(), own:false, key:''});
      mine.forEach(a=>{
        const n=node(a.id); n.own=true; let cur=n, pid=a.parent, guard=0;
        while(pid && CH.byId[pid] && guard++<20){ const q=node(pid); q.kids.set(cur.a.id,cur); cur=q; pid=CH.byId[pid].parent; }
        roots.set(cur.a.id,cur);
      });
      const leafNums=n=>{ const o=[]; if(n.own) o.push(n.a.num); n.kids.forEach(k=>o.push(...leafNums(k))); return o; };
      const numSort=(x,y)=>String(x).localeCompare(String(y),undefined,{numeric:true});
      const keyOf=n=>{ n.key = n.a.num || leafNums(n).sort(numSort)[0] || ''; n.kids.forEach(keyOf); };
      roots.forEach(keyOf);
      const sorted=m=>[...m.values()].sort(byNum);
      lines.push({c:nc(), l:title, t:'heading', i:0});
      const topCodes=[];
      // a line for every node: a parent counts everything beneath it; its children follow, hidden until Expand
      const tagsFor=n=>{ const t=[]; if(n.a.summary) t.push(['summary','']); if(n.own && n.a.sgi) t.push(['group from parent','']); return t.length ? t : undefined; };
      const emit=(n, depth, child)=>{
        const code=nc(), nums=leafNums(n), hasKids=n.kids.size>0;
        const L={c:code, l:(hasKids||!n.own) ? n.a.name : '', t:'detail', i:depth, a:nums.map(x=>[x,'',null]), tg:tagsFor(n)};
        if(hasKids) L.n=n.a.num||'';                       // a parent shows its own number, or none: never its only child's
        if(child) L.ch=true; else L.sx=true;
        lines.push(L);
        if(!child) topCodes.push(code);
        if(!hasKids) return;
        if(n.own) lines.push({c:nc(), l:n.a.name+' (direct)', t:'detail', i:depth+1, ch:true, a:[[n.a.num,'',null]], tg:n.a.sgi ? [['group from parent','']] : undefined});
        sorted(n.kids).forEach(k=>emit(k, depth+1, true));
      };
      sorted(roots).forEach(n=>emit(n, 1, false));
      const tc=nc(), visible = sg!=='rev' || topCodes.length>1;
      lines.push(Object.assign({c:tc, l:totalLabel, t:'total', i:0, f:topCodes.map(x=>'@'+x).join('+')}, visible ? {} : {h:true}));
      totals[sg]=tc;
    });
    if(!lines.length) lines.push({c:nc(), l:'No account has a Shop Cost Center Group yet. Set it on the account record and it appears here.', t:'heading', i:0});
    const R=x=>'@'+x, costs=['repair','pers','over'].filter(k=>totals[k]);
    if(costs.length) lines.push({c:nc(), l:'TOTAL SHOP COSTS', t:'total', i:0, f:costs.map(k=>R(totals[k])).join('+')+(totals.rev ? '-'+R(totals.rev) : '')});
    const mi=nc(); lines.push({c:mi, l:'Miles', t:'miles', i:0});
    if(totals.repair) lines.push({c:nc(), l:'Repair Cost Per 100,000 Miles', t:'calc', i:0, f:'('+R(totals.repair)+'/'+R(mi)+')*100000'});
    return {lines, pages:t.pages};
  }
  // the accounts behind the Shop Cost Center's Total Repair Costs, and the locations of its summary page
  function shopRepair(){
    const d=defaultLayout('d:shop'); if(!d) return {nums:[], locs:[]};
    const t=resolveTpl(d.tpl), pg=t.pages && t.pages[0];
    let nums=CH.list.filter(a=>a.sg==='repair' && !a.summary).map(a=>a.num);
    // Until some account has been given the Shop Cost Center Group, the KPI and annual reports keep the repair accounts they always used
    if(!nums.length) nums=['6710','6765','6725','6775','6720','6770','6745','6750','6760','6755','6805','6790','6900','6930','6960','6910','6915','6920'];
    return {nums:[...new Set(nums)], locs:(pg && pg.f && pg.f.locs) || []};
  }
  // ROA + OR: one row per month, quarter and the year to date; profit, the assets behind it, ROA (for the period and annualized), OR and the bonus factor.
  //   Assets are total assets less operating right-of-use assets. A month's average starts at the year-end balance, as the spreadsheet does;
  //   a quarter's starts at the end of the quarter before, and the year to date at the year end. Annualized ROA = ROA ÷ (months elapsed ÷ 12).
  function roaLayout(){
    const lines=[]; let c=0; const nc=()=>++c;
    const kids={}; CH.list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const leaves=a=>{ const o=[]; if(!a.summary && !a.inactive) o.push(a.num); (kids[a.id]||[]).forEach(k=>o.push(...leaves(k))); return o; };
    const accts=g=>CH.list.filter(a=>a.g===g && !(CH.byId[a.parent] && CH.byId[a.parent].g===g)).flatMap(leaves);
    const have=n=>CH.list.some(a=>a.num===n);
    const help=(label,nums)=>{ const id=nc(); lines.push({c:id, l:label, t:'detail', i:0, h:true, a:nums.map(n=>[n,'',null])}); return id; };
    const rev=help('Revenue', accts(0)), fsc=help('Fuel surcharge revenue', [FSC_ACCOUNT].filter(have));
    const ex=[1,2,...dynIS(),3].map(g=>help('Expenses '+g, accts(g)));
    const tax=help('Income taxes', accts(4));
    const opex=nc(); lines.push({c:opex, l:'Operating expenses', t:'total', i:0, h:true, f:ex.map(x=>'@'+x).join('+')});
    const add=o=>{ const x=Object.assign({c:nc(), i:0}, o); lines.push(x); return x.c; };
    const R=x=>'@'+x, rou=QS_ROU.filter(n=>CH.bsList.some(a=>a.num===n)).map(n=>[n,'',null]);
    const or='('+R(opex)+'-'+R(fsc)+')/('+R(rev)+'-'+R(fsc)+')';
    const ni=add({l:'Profit', t:'total', f:R(rev)+'-'+R(opex)+'-'+R(tax)});
    add({l:'Beginning Assets', t:'assets', m:'begin', ys:true, a:rou});
    add({l:'Ending Assets', t:'assets', m:'end', ys:true, a:rou});
    add({l:'Average Assets', t:'assets', m:'avg', ys:true, a:rou});
    add({l:'ROA', t:'roa', per:true, ys:true, d2:true, f:R(ni), a:rou});
    add({l:'Annualized ROA', t:'roa', ys:true, d2:true, f:R(ni), a:rou});
    add({l:'OR', t:'calc', fmt:'pct', d2:true, f:or});
    add({l:'OR Bonus Factor (1-OR)', t:'calc', fmt:'pct', d2:true, f:'1-'+or});
    return {lines, pages:[{n:'All profit centers', f:{}}], T:true, nest:'months'};
  }
  // KPI Summary: months roll up into quarters and quarters into years, across the top; the dollar lines each carry their cost per mile.
  //   Rolled up, dollars, miles and working days add; cost per mile, ratios and OR come from the rolled-up totals; trucks in service average.
  //   Cash, debt and equity are the balances at the end of the column. Debt to EBITDAE = debt ÷ EBITDAE for the trailing 12 months.
  // Interest-bearing debt, by account number (the same in sandbox and production): equipment notes, the line of credit and the term loans.
  // Used by the KPI Summary's Total Interest Bearing Debt row, which feeds Debt to Equity Ratio and Debt to EBITDAE Ratio.
  const KPI_DEBT = ['2700','2720','2730','2760','2790'];
  function kpiLayout(){
    const lines=[]; let c=0; const nc=()=>++c;
    const kids={}; CH.list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const leaves=a=>{ const o=[]; if(!a.summary && !a.inactive) o.push(a.num); (kids[a.id]||[]).forEach(k=>o.push(...leaves(k))); return o; };
    const accts=g=>CH.list.filter(a=>a.g===g && !(CH.byId[a.parent] && CH.byId[a.parent].g===g)).flatMap(leaves);
    const have=n=>CH.list.some(a=>a.num===n), haveBs=n=>CH.bsList.some(a=>a.num===n);
    const under=n=>{ const a=CH.list.find(x=>x.num===n); return a ? leaves(a) : []; };
    const help=(label,nums)=>{ const id=nc(); lines.push({c:id, l:label, t:'detail', i:0, h:true, a:nums.map(n=>[n,'',null])}); return id; };
    const rev=help('Revenue', accts(0)), fsc=help('Fuel surcharge revenue', [FSC_ACCOUNT].filter(have));
    const ex=[1,2,...dynIS(),3].map(g=>help('Expenses '+g, accts(g)));
    const tax=help('Income taxes', accts(4));
    const da=help('Depreciation and amortization', QS_DA.filter(have)), int=help('Interest, net', QS_INT.filter(have));
    // the same pieces the Income Statement's EBITDAE uses
    const lease=help('Operating lease cost, trucks and trailers', EB_LEASE.filter(have)), ecash=help('ESOP cash compensation', EB_ESOP_CASH.filter(have));
    const sars=nc(); lines.push({c:sars, l:'Cash payments for SARs', t:'sars', i:0, h:true});
    const fuel=help('Fuel Expense', under('6726')), drv=help('Driver Wages', under('6060')), aw=help('Admin Wages', ['6020'].filter(have));
    const ben=help('Benefits', under('6150'));
    const dep=help('Depreciation and rents', ['6500','6510'].filter(have).concat(under('6520'), under('7201'), ['7210'].filter(have), under('7189')));
    const sr=shopRepair(), maint=help('Maintenance Costs', sr.nums.filter(have));
    if(sr.locs.length) lines.find(l=>l.c===maint).lf={locs:sr.locs};
    const adm=help('Admin, Culture & Other', under('6700'));
    const lic=help('Licensing + A\\L Ins, Cargo Ins', under('6940').concat(under('6965')));
    const opex=nc(); lines.push({c:opex, l:'Operating expenses', t:'total', i:0, h:true, f:ex.map(x=>'@'+x).join('+')});
    const add=o=>{ const x=Object.assign({c:nc(), i:0}, o); lines.push(x); return x.c; };
    const R=x=>'@'+x;
    const bank=CH.bsList.filter(a=>a.type==='Bank' && !a.summary && !a.inactive).map(a=>[a.num,'',null]);
    add({l:'Revenue w\\ FSC', t:'total', f:R(rev)});
    // linehaul revenue plus accessorial revenue: the other revenue (maintenance, academy, misc) and the fuel surcharge are not in it
    const lh=help('Linehaul revenue', under('4130')), acc=help('Accessorial revenue', under('4080'));
    add({l:'LH Revenue w\\o FSC', t:'total', f:R(lh)+'+'+R(acc)});
    add({l:'Fuel Surcharge', t:'total', f:R(fsc)});
    add({l:'Revenue NET of Fuel', t:'total', f:R(rev)+'-'+R(fuel)});
    add({l:'Net Income before ESOP Expenses', t:'total', f:R(rev)+'-'+R(opex)+'-'+R(tax)});
    add({l:'Operating Income', t:'total', f:R(rev)+'-'+R(opex)});
    add({l:'Interest Expense', t:'total', f:R(int)});
    // EBITDAE as on the Income Statement: net income after ESOP + interest + taxes + depreciation and amortization + all ESOP expenses
    // + operating lease cost on trucks and trailers − ESOP cash compensation − cash payments for SARs. Taxes and ESOP expense add straight
    // back, so it comes to revenue − operating expenses + interest + D&A + lease cost − ESOP cash compensation − SARs paid.
    const eb=add({l:'EBITDAE', t:'total', f:R(rev)+'-'+R(opex)+'+'+R(int)+'+'+R(da)+'+'+R(lease)+'-'+R(ecash)+'-'+R(sars)});
    const ttm=add({l:'EBITDAE, trailing 12 months', t:'ttm', h:true, f:R(eb)});
    add({l:'Operating Ratio', t:'calc', fmt:'pct', d2:true, f:'('+R(opex)+'-'+R(fsc)+')/('+R(rev)+'-'+R(fsc)+')'});
    const eq=add({l:'Total Equity', t:'bal', k:'equity', a:[]});
    const debt=add({l:'Total Interest Bearing Debt', t:'bal', neg:true, a:KPI_DEBT.filter(haveBs).map(n=>[n,'',null])});
    add({l:'Debt to Equity Ratio', t:'calc', fmt:'num', f:R(debt)+'/'+R(eq)});
    add({l:'Debt to EBITDAE Ratio', t:'calc', fmt:'num', f:R(debt)+'/'+R(ttm)});
    add({l:'Cash Position', t:'bal', a:bank});
    const mi=add({l:'Miles', t:'miles'});
    add({l:'Trucks In Service', t:'stat', agg:'avg', a:[['9030','',null],['9031','',null]]});
    const wd=add({l:'Working Days', t:'stat', agg:'sum', a:[['9065','',null]]});
    add({l:'Fuel Expense', t:'total', f:R(fuel)});
    add({l:'Driver Wages', t:'total', f:R(drv)});
    const awl=add({l:'Admin Wages', t:'total', f:R(aw)});
    add({l:'Benefits', t:'total', f:R(ben)});
    add({l:'Depreciation and rents', t:'total', f:R(dep)});
    add({l:'Maintenance Costs', t:'total', f:R(maint)});
    add({l:'Admin, Culture & Other', t:'total', f:R(adm)});
    add({l:'Licensing + A\\L Ins, Cargo Ins', t:'total', f:R(lic)});
    const mg=add({l:'Modified Gross Margin', t:'total', f:'('+[R(rev),R(fuel),R(drv),R(ben),R(dep),R(maint),R(adm)].join('-')+')'});
    add({l:'Benefits, Vehicle, Maint and Admin & Other', t:'total', f:[R(ben),R(dep),R(maint),R(adm)].join('+')});
    const nf=lines.find(l=>l.l==='Revenue NET of Fuel').c;
    add({l:'Operating Expense', t:'total', f:R(opex)});
    const ni=lines.find(l=>l.l==='Net Income before ESOP Expenses').c;
    // % of Revenue: every dollar line over revenue (the statistical lines, ratios and balances have none). It shows instead of CPM under
    // each period when the KPI switch is on.
    const hid=(f,fmt)=>{ const x=nc(); lines.push({c:x, l:'', t:'calc', fmt, i:0, h:true, f}); return x; };
    const revW=lines.find(l=>l.l==='Revenue w\\ FSC').c;
    lines.filter(l=>l.t==='total' && !l.h && l.l!=='Operating Ratio').forEach(l=>{ l.xc=[hid(R(l.c)+'/'+R(revW),'pct')]; l.xfmt=['pct']; });
    // the ratio, the balances and the statistics close the report
    const BOTTOM=['Operating Ratio','Total Equity','Total Interest Bearing Debt','Debt to Equity Ratio','Debt to EBITDAE Ratio','Cash Position','Miles','Trucks In Service','Working Days'];
    const tail=BOTTOM.map(n=>lines.find(l=>l.l===n && !l.h)).filter(Boolean);
    const rest=lines.filter(l=>tail.indexOf(l)<0);
    return {lines:rest.concat(tail), pages:[{n:'All profit centers', f:{}}], nest:'all', xcols:['% of Revenue'], fullMonths:true, T:true, tx:true};
  }
  function annualLayout(){
    const lines=[]; let c=0; const nc=()=>++c;
    const kids={}; CH.list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const leaves=a=>{ const o=[]; if(!a.summary && !a.inactive) o.push(a.num); (kids[a.id]||[]).forEach(k=>o.push(...leaves(k))); return o; };
    const accts=g=>CH.list.filter(a=>a.g===g && !(CH.byId[a.parent] && CH.byId[a.parent].g===g)).flatMap(leaves);
    const have=n=>CH.list.some(a=>a.num===n);
    const help=(label,nums)=>{ const id=nc(); lines.push({c:id, l:label, t:'detail', i:0, h:true, a:nums.map(n=>[n,'',null])}); return id; };
    const rev=help('Revenue', accts(0)), fsc=help('Fuel surcharge revenue', [FSC_ACCOUNT].filter(have));
    const ex=[1,2,...dynIS(),3].map(g=>help('Expenses '+g, accts(g)));
    const tax=help('Income taxes', accts(4));
    const da=help('Depreciation and amortization', QS_DA.filter(have)), int=help('Interest, net', QS_INT.filter(have));
    // the Income Statement's own lines are the chart's parent accounts: everything under one of them is that line
    const under=n=>{ const a=CH.list.find(x=>x.num===n); return a ? leaves(a) : []; };
    const fuel=help('Fuel Expense', under('6726'));                                    // fuel, fuel taxes, fuel tax refund
    const drv=help('Driver Wages', under('6060'));
    const ben=help('Benefits', under('6150'));
    const dep=help('Depreciation and rents', ['6500','6510'].filter(have).concat(under('6520'), under('7201'), ['7210'].filter(have), under('7189')));   // trucks, trailers, non-revenue equipment, operating leases, vehicle rents w/o drivers
    const sr=shopRepair(), maint=help('Maintenance Costs (the shops: total repair costs)', sr.nums.filter(have));
    if(sr.locs.length) lines.find(l=>l.c===maint).lf={locs:sr.locs};                  // the shop locations, as on the Shop Cost Center report
    const adm=help('Admin, Culture & Other', under('6700'));
    const opex=nc(); lines.push({c:opex, l:'Operating expenses', t:'total', i:0, h:true, f:ex.map(x=>'@'+x).join('+')});
    const add=o=>{ const x=Object.assign({c:nc(), i:0}, o); lines.push(x); return x.c; };
    const R=x=>'@'+x;
    add({l:'Revenue w\\ FSC', t:'total', f:R(rev)});
    add({l:'Revenue w\\o FSC', t:'total', f:R(rev)+'-'+R(fsc)});
    add({l:'FSC', t:'total', f:R(fsc)});                                        // its cost per mile is the FSC per mile
    const ni=add({l:'Net Income (Before ESOP Wage and Interest Exp)', t:'total', f:R(rev)+'-'+R(opex)+'-'+R(tax)});
    add({l:'EBIT', t:'total', f:R(rev)+'-'+R(opex)+'+'+R(int)});
    add({l:'Operating Expenses', t:'total', f:R(opex)});
    add({l:'Net Operating Income', t:'total', f:R(rev)+'-'+R(opex)});
    add({l:'Interest Expense', t:'total', f:R(int)});
    add({l:'EBITDAE', t:'total', f:R(rev)+'-'+R(opex)+'+'+R(int)+'+'+R(da)});
    const mi=add({l:'Miles', t:'miles'});
    // Modified Gross Margin = revenue with FSC − fuel − driver wages − benefits − depreciation and rents − maintenance − admin; its cost per mile is the average margin per mile
    add({l:'Modified Gross Margin', t:'total', f:'('+[R(rev),R(fuel),R(drv),R(ben),R(dep),R(maint),R(adm)].join('-')+')'});
    add({l:'ROA', t:'roa', f:R(ni), a:QS_ROU.filter(n=>CH.bsList.some(a=>a.num===n)).map(n=>[n,'',null])});
    add({l:'OR', t:'calc', fmt:'pct', d2:true, f:'('+R(opex)+'-'+R(fsc)+')/('+R(rev)+'-'+R(fsc)+')'});
    const tr=add({l:'Tractor', t:'stat', a:[['9030','',null],['9031','',null]]});
    const dr=add({l:'Driver', t:'stat', a:[['9060','',null]]});
    add({l:'All Employees', t:'stat', a:[['9060','',null],['9061','',null]]});            // drivers plus office employees
    add({l:'Truck Growth', t:'growth', f:R(tr)});
    add({l:'Driver Growth', t:'growth', f:R(dr)});
    return {lines, pages:[{n:'All profit centers', f:{}}], nest:true};
  }
  function pcLayout(twelve){
    const pages=[{n:'All profit centers', f:{}}];
    // Academy is by its service type, not by profit center. With no such service type the profit center page stays.
    const lastName = x => String(x||'').split(':').pop().trim().toLowerCase();
    const acadIds = (META.services||[]).filter(l=>lastName(l.name)==='academy').map(l=>l.id);
    treeOrder(META.classes||[]).forEach(({x,d})=>{
      if(lastName(x.name)==='control') return;                                   // no page for the Control profit center
      pages.push({n:x.name, f: lastName(x.name)==='academy' && acadIds.length ? {svcs:acadIds} : {pcs:descendants(CLS,x.id)}});
    });
    if(twelve){                                                                  // the 12 month statement ends with a page for each dimension left blank
      [['No profit center','pcs'],['No department','deps'],['No location','locs'],['No mode','mods'],['No service type','svcs']].forEach(([n,k])=>pages.push({n, f:{[k]:[0]}}));
      return {lines:layoutFromIS(), pages};
    }
    // Control: what has no profit center and is not the Academy service type
    pages.push({n:'Control', f: acadIds.length ? {pcs:[0], svcs:[0].concat((META.services||[]).map(l=>l.id).filter(id=>acadIds.indexOf(id)<0))} : {pcs:[0]}});
    return {lines:layoutFromIS(), pages};
  }
  // [state key, label, drill parameter, column in DATA.rows]
  const LDIMS = [['subs','Subsidiary','subs',8],['locs','Location','loc',4],['deps','Department','dep',3],['pcs','Profit center','cls',2],['mods','Mode','mode',5],['svcs','Service type','svc',6]];
  const ldim = k => LDIMS.find(d=>d[0]===k);
  const dimSrc = k => ({subs:META.subsidiaries, locs:META.locations, deps:META.departments, pcs:META.classes, mods:META.modes, svcs:META.services}[k] || []);
  function dimList(k){
    const src=dimSrc(k);
    try{ return treeOrder(src).map(({x,d})=>({id:x.id, label:'\u2003'.repeat(d)+x.name, name:x.name})); }
    catch(e){ return src.map(x=>({id:x.id, label:x.name, name:x.name})); }
  }
  const dimName = (k,id) => { if(id===0) return '(none)'; const x=dimSrc(k).find(o=>o.id===id); return x ? x.name : '#'+id; };
  // filters: {locs:[ids], deps:[…], pcs:[…], mods:[…], svcs:[…]}; nothing listed under a dimension means every value
  const pageF = p => !p ? {} : (p.f || (p.locs && p.locs.length ? {locs:p.locs} : {}));
  function setsOf(f){ const o={}; Object.keys(f||{}).forEach(k=>{ if(ldim(k) && f[k] && f[k].length) o[k]=new Set(f[k].map(Number)); }); return o; }
  function fltParts(f){ const out=[]; LDIMS.forEach(([k,n])=>{ const v=(f&&f[k])||[]; if(v.length) out.push(n+': '+v.map(id=>dimName(k,id)).join(', ')); }); return out; }
  function fltEditorHtml(scope, i, f){
    return '<div class="lb-flt">'+LDIMS.map(([k,n])=>{
      const sel=new Set((f&&f[k])||[]), opts=dimList(k);
      if(!opts.length) return '';
      return '<details'+(sel.size?' open':'')+'><summary>'+n+(sel.size?' <b>'+sel.size+'</b>':'')+'</summary><div class="lb-locs">'
        + [{id:0,label:'(none)'}].concat(opts).map(o=>'<label><input type="checkbox" data-flt="'+scope+':'+i+':'+k+'" value="'+o.id+'"'+(sel.has(o.id)?' checked':'')+'> '+esc(o.label)+'</label>').join('')
        + '</div></details>'; }).join('')
      + '<p class="lb-hint">Tick values to keep. A dimension with nothing ticked keeps every value.</p></div>';
  }

  // ---- formulas: line codes (or @code), numbers, + - * / and brackets. A number that is a line code is that line.
  function parseFormula(src){
    const s=String(src||'').replace(/[\u2212\u2013]/g,'-').replace(/\u00d7/g,'*').replace(/\u00f7/g,'/');
    let i=0; const hasAt=s.indexOf('@')>=0;          // once a formula uses @, a plain number is just a number
    const ws=()=>{ while(i<s.length && /\s/.test(s[i])) i++; };
    const prim=()=>{ ws(); const ch=s[i];
      if(ch==='('){ i++; const e=expr(); ws(); if(s[i]!==')') throw new Error('a “(” is not closed'); i++; return e; }
      if(ch==='-'){ i++; return {op:'neg', a:prim()}; }
      if(ch==='+'){ i++; return prim(); }
      const m=/^(@?)(\d+(?:\.\d+)?)/.exec(s.slice(i));
      if(!m) throw new Error(ch===undefined ? 'it ends too soon' : 'unexpected “'+ch+'”');
      i+=m[0].length; return {num:+m[2], at:!!m[1], k:hasAt && !m[1]};
    };
    const term=()=>{ let a=prim(); for(;;){ ws(); const o=s[i]; if(o==='*'||o==='/'){ i++; a={op:o,a,b:prim()}; } else return a; } };
    const expr=()=>{ let a=term(); for(;;){ ws(); const o=s[i]; if(o==='+'||o==='-'){ i++; a={op:o,a,b:term()}; } else return a; } };
    if(!s.trim()) throw new Error('it is empty');
    const e=expr(); ws(); if(i<s.length) throw new Error('unexpected “'+s[i]+'”'); return e;
  }
  function evalF(e, ref){
    if(e.op==='neg'){ const a=evalF(e.a,ref); return a===null?null:-a; }
    if(e.op){ const a=evalF(e.a,ref), b=evalF(e.b,ref); if(a===null||b===null) return null;
      return e.op==='+'?a+b : e.op==='-'?a-b : e.op==='*'?a*b : (b?a/b:null); }
    if(e.k) return e.num;
    const r=ref(e.num, e.at); return r===undefined ? e.num : r;
  }
  function formulaError(f, codes, self){
    let e; try{ e=parseFormula(f); }catch(err){ return 'Formula problem: '+err.message; }
    const refs=[]; (function walk(x){ if(x.op){ walk(x.a); if(x.b) walk(x.b); } else refs.push(x); })(e);
    const miss=refs.filter(r=>r.at && !codes.has(r.num)).map(r=>'@'+r.num);
    if(miss.length) return 'It uses '+(miss.length>1?miss.length+' lines that were':'a line that was')+' deleted';
    if(refs.some(r=>!r.k && r.num===self && codes.has(r.num))) return 'It uses itself';
    return '';
  }

  // The operating ratio lines the app builds all read (opex − fsc) ÷ (revenue − fsc). With "Use Old OR" on, that line is worked out
  // the old way instead, from the same revenue and expense lines: (linehaul + accessorial − (revenue − opex)) ÷ (linehaul + accessorial).
  const OLD_OR_CODE = 99991;
  function orFormula(l){
    if(!state.oldOR || l.fmt!=='pct' || !isOrLabel(l.l)) return l.f;
    const m=/^\s*\(\s*@(\d+)\s*-\s*@(\d+)\s*\)\s*\/\s*\(\s*@(\d+)\s*-\s*@(\d+)\s*\)\s*$/.exec(String(l.f||''));
    return m && m[2]===m[4] ? '(@'+OLD_OR_CODE+'-(@'+m[3]+'-@'+m[1]+'))/@'+OLD_OR_CODE : l.f;
  }
  // ---- the report's rows for one page
  function layoutRows(C, K){
    const L=curLayout(), NC=K.NC, nil=()=>new Array(NC).fill(null);
    if(!L) return [];
    const A=DATA.accounts, NP=DATA.periods.length, z=()=>new Float64Array(NP);
    const page=(L.pages||[])[C.page||0], PF=setsOf(pageF(page));
    // A line that adds up several accounts opens into them when the report is Expanded: one row per account beneath it (display only,
    // so nothing counts twice). Lines that already carry their own children (the Shop Cost Center) are left as they are.
    const lines=[]; (L.lines||[]).forEach(l=>{
      lines.push(l);
      const na=(l.a||[]).length, isParent = na>=2 || (na===1 && ((l.tg||[]).some(t=>t[0]==='summary') || (l.n && l.n!==l.a[0][0])));   // several accounts, or a parent with one
      if(l.t!=='detail' || l.h || l.ch || l.sx!==undefined || !isParent) return;
      const seen=new Set();
      l.a.forEach(([num,dim,val],k)=>{ const key=num+'|'+(dim||'')+'|'+(val===null||val===undefined?'':val); if(seen.has(key)) return; seen.add(key);
        lines.push({c:'k'+l.c+'_'+k, t:'detail', i:(l.i||0)+1, l:'', n:num, a:[[num,dim,val]], ch:true, lf:l.lf, nf:l.nf}); });
    });
    if(state.oldOR) lines.push({c:OLD_OR_CODE, t:'detail', i:0, l:'Linehaul + accessorial revenue (old operating ratio)', h:true, nf:false, a:oldOrAccounts().map(n=>[n,'',null])});
    const byCode={}; lines.forEach(l=>{ byCode[l.c]=l; });
    const take={}, lv={};
    lines.forEach(l=>{ if(l.t!=='detail') return; lv[l.c]=z(); const LF=setsOf(l.lf);
      (l.a||[]).forEach(([num,dim,val])=>{ (take[num]=take[num]||[]).push({c:l.c,dim,val,LF,nf:!!l.nf}); }); });
    // miles that follow the page: its profit centers (miles carry no other dimension)
    const pageMiles=z(); DATA.miles.forEach(m=>{ if(!PF.pcs || PF.pcs.has(m[1])) pageMiles[m[0]]+=m[2]; });
    DATA.rows.forEach(r=>{
      if(!keep(r)) return;
      const acc=A[r[1]], t=take[acc[0]]; if(!t) return;
      const v=r[7]*sign(acc[2]);
      t.forEach(({c,dim,val,LF,nf})=>{
        if(!nf) for(const k in PF) if(!PF[k].has(r[ldim(k)[3]])) return;   // the page's filters, unless the line counts the whole company
        if(dim && r[ldim(dim)[3]]!==val) return;                         // the account's own narrowing
        for(const k in LF) if(!LF[k].has(r[ldim(k)[3]])) return;          // the line's filters
        lv[c][r[0]]+=v; });
    });
    const pv={}, busy=new Set();
    const perVec = code => {                       // accounts and total lines, month by month
      if(pv[code]) return pv[code];
      const l=byCode[code]; if(!l) return null;
      if(l.t==='detail') return pv[code]=lv[code];
      if(l.t==='miles') return pv[code]= l.pm ? pageMiles : C.miles;
      if(l.t==='sars'){      // cash payments for SARs: a company-level figure, left out when the view or the page is narrowed
        const ok = DATA.sars && !dimsNarrowed() && state.pcs.size===allIds(FILTERS.find(f=>f.key==='pcs')).length && !Object.keys(PF).length;
        return pv[code]= ok ? Float64Array.from(DATA.sars) : z();
      }
      if(l.t!=='total' || busy.has(code)) return null;
      let e; try{ e=parseFormula(l.f); }catch(err){ return null; }
      busy.add(code);
      const out=z();
      for(let p=0;p<NP;p++){
        const x=evalF(e,(n,at)=>{ if(!byCode[n]) return at?null:undefined; const w=perVec(n); return w?w[p]:null; });
        out[p] = x===null ? NaN : x;
      }
      busy.delete(code); return pv[code]=out;
    };
    const pos={}; K.R.forEach((r,i)=>{ pos[r.spec.uid]=i; });
    const cv={};
    const colOf = code => {                        // projected to the columns; calculations work column by column
      if(cv[code]) return cv[code];
      const l=byCode[code]; if(!l) return null;
      if(l.t==='miles') return cv[code]= l.pm ? K.vec(pageMiles).v : K.miles;
      if(l.t==='stat') return cv[code]=statVals(l);
      if(l.t==='bal') return cv[code]=balVals(l);
      if(l.t==='ttm') return cv[code]=ttmVals(l);
      if(l.t!=='calc'){ const w=perVec(code); return cv[code] = w ? K.vec(w).v : nil(); }
      if(busy.has('c'+code)) return nil();
      let e; try{ e=parseFormula(orFormula(l)); }catch(err){ return cv[code]=nil(); }
      busy.add('c'+code);
      const v=nil();
      K.R.forEach((r,i)=>{ if(isCompare(r.kind)||r.empty) return;
        const x=evalF(e,(n,at)=>{ if(!byCode[n]) return at?null:undefined; const w=colOf(n); return w?w[i]:null; });
        v[i] = (x===null || !isFinite(x)) ? null : x; });
      K.R.forEach((r,i)=>{ if(r.kind!=='diff') return; const a=pos[r.a], b=pos[r.b];
        if(a===undefined||b===undefined||v[a]===null||v[b]===null) return; v[i]=v[a]-v[b]; });
      busy.delete('c'+code); return cv[code]=v;
    };
    const idByNum={}, grpByNum={};
    (META.chart||[]).forEach(a=>{ idByNum[a.num]=a.id; });
    A.forEach(a=>{ idByNum[a[0]]=a[4]; grpByNum[a[0]]=a[2]; });
    // The balances behind a column: the assets at its start and at its end (the last month elapsed), less the right-of-use accounts.
    // A monthly column normally starts at the month end before it; with `ys` it starts at the end of the year before, as the spreadsheet does.
    const roaInfo = (r, rou, ys) => {
      if(isCompare(r.kind) || r.empty || r.spec.type==='avg' || !r.months || !r.months.length) return null;
      const asOfStart=PER[state.asOf] ? PER[state.asOf].start : '9999-12-31', all=monthsAsc();
      const ms=r.months.map(id=>PER[id]).filter(Boolean).sort((a,b)=>a.start<b.start?-1:1);
      const live=ms.filter(p=>p.start<=asOfStart); if(!live.length) return null;          // nothing has happened in this column yet
      let fi=all.findIndex(p=>p.id===ms[0].id);
      if(ys && r.spec.type==='month') fi=all.findIndex(p=>p.year===ms[0].year);
      if(fi<1) return null;
      const A0=roaAssets(all[fi-1].id, rou), A1=roaAssets(live[live.length-1].id, rou);
      if(A0===undefined || A1===undefined) return null;                                     // still loading: a dash until the balances arrive
      return {A0, A1, n:live.length};
    };
    const roaVals = l => {
      let e; try{ e=parseFormula(l.f); }catch(err){ return nil(); }
      const prof=z();
      for(let p=0;p<NP;p++){ const x=evalF(e,(n,at)=>{ if(!byCode[n]) return at?null:undefined; const w=perVec(n); return w?w[p]:null; }); prof[p]= x===null ? 0 : x; }
      const pcol=K.vec(prof).v, res=nil(), rou=(l.a||[]).map(a=>a[0]);
      K.R.forEach((r,i)=>{
        const f=roaInfo(r, rou, l.ys); if(!f) return;
        const avg=(f.A0+f.A1)/2; if(!avg || pcol[i]===null || isNaN(avg)) return;
        res[i]=pcol[i]/avg*(l.per ? 1 : 12/f.n);                                          // annualized unless asked for the period's own return
      });
      return res;
    };
    // the last month elapsed in a column: where a balance is read
    const endOf = r => {
      if(isCompare(r.kind) || r.empty || r.spec.type==='avg' || !r.months || !r.months.length) return null;
      const asOfStart=PER[state.asOf] ? PER[state.asOf].start : '9999-12-31';
      const live=r.months.map(id=>PER[id]).filter(p=>p && p.start<=asOfStart).sort((a,b)=>a.start<b.start?-1:1);
      return live.length ? live[live.length-1].id : null;
    };
    const balVals = l => {
      const res=nil(), nums=(l.a||[]).map(a=>a[0]);
      K.R.forEach((r,i)=>{
        const id=endOf(r); if(id===null) return;
        const c=ROAC[roaKey(id)]; if(!c){ roaNeed.add(id); return; }
        let v = l.k==='equity' ? c.eq : nums.reduce((t,n)=>t+(c.b[n]||0),0);
        if(l.neg) v=-v;
        if(!isNaN(v)) res[i]=v;
      });
      return res;
    };
    // the sum of a line over the 12 months ending at the column's last month
    const ttmVals = l => {
      let code=null; try{ (function walk(x){ if(x.op){ walk(x.a); if(x.b) walk(x.b); } else if(!x.k && byCode[x.num] && code===null) code=x.num; })(parseFormula(l.f)); }catch(e){}
      const w = code===null ? null : perVec(code), res=nil(); if(!w) return res;
      const order=DATA.periods.map((p,i)=>({i, start:PER[p.id]?PER[p.id].start:''})).sort((a,b)=>a.start<b.start?-1:1), at={};
      order.forEach((x,k)=>{ at[DATA.periods[x.i].id]=k; });
      K.R.forEach((r,i)=>{ const id=endOf(r); if(id===null || at[id]===undefined || at[id]<11) return;
        let t=0; for(let q=at[id]-11; q<=at[id]; q++) t+=w[order[q].i]; res[i]=t; });
      return res;
    };
    const assetVals = l => {
      const res=nil(), rou=(l.a||[]).map(a=>a[0]);
      K.R.forEach((r,i)=>{ const f=roaInfo(r, rou, l.ys); if(!f) return;
        const v = l.m==='begin' ? f.A0 : l.m==='end' ? f.A1 : (f.A0+f.A1)/2; if(!isNaN(v)) res[i]=v; });
      return res;
    };
    // a statistical count: the last month of the column that has one, never past the As of month
    const statVals = l => {
      const nums=(l.a||[]).map(a=>a[0]), res=nil(), asOfStart=PER[state.asOf] ? PER[state.asOf].start : '9999-12-31';
      K.R.forEach((r,i)=>{
        if(isCompare(r.kind) || r.empty || r.spec.type==='avg' || !r.months || !r.months.length) return;
        const live=r.months.map(id=>PER[id]).filter(p=>p && p.start<=asOfStart).sort((a,b)=>a.start<b.start?1:-1);
        const vals=live.map(p=>statAt(nums,p.id));
        if(vals.some(v=>v===undefined)) return;                                 // still loading
        const real=vals.filter(v=>Math.abs(v)>0);
        res[i] = !real.length ? null : l.agg==='sum' ? real.reduce((t,v)=>t+v,0) : l.agg==='avg' ? real.reduce((t,v)=>t+v,0)/real.length : real[0];
      });
      return res;
    };
    // growth: this column against the one before it
    const growthVals = l => {
      let code=null; try{ (function walk(x){ if(x.op){ walk(x.a); if(x.b) walk(x.b); } else if(!x.k && byCode[x.num] && code===null) code=x.num; })(parseFormula(l.f)); }catch(e){}
      const v = code===null ? nil() : colOf(code), res=nil();
      const firstYm = r => { const ms=(r.months||[]).map(id=>PER[id]).filter(Boolean).sort((a,b)=>a.start<b.start?-1:1); return ms.length ? ms[0].start.slice(0,7) : null; };
      const back = ym => (+ym.slice(0,4)-1)+ym.slice(4);                                  // the same month a year earlier
      K.R.forEach((r,i)=>{
        if(isCompare(r.kind) || r.empty) return;
        const f=firstYm(r), t=f && back(f); if(!t) return;
        const j=K.R.findIndex((q,k)=>k!==i && !isCompare(q.kind) && !q.empty && firstYm(q)===t && (q.spec.type===r.spec.type || (r.spec.type==='ytd' && q.spec.type==='year')));
        const x=v[i], y=j<0 ? null : v[j];
        if(x!==null && x!==undefined && !isNaN(x) && y!==null && y!==undefined && !isNaN(y) && y!==0) res[i]=x/y-1;
      });
      return res;
    };
    // cost per mile for a row: its amount over the page's miles (the page's profit centers), column by column
    const pmv=K.vec(pageMiles).v;
    const cpmsOf = v => {
      const c=nil();
      K.R.forEach((r,i)=>{ if(isCompare(r.kind)||r.empty) return; c[i]=(v[i]!==null && v[i]!==undefined && !isNaN(v[i]) && pmv[i]) ? v[i]/pmv[i] : null; });
      K.R.forEach((r,i)=>{ if(r.kind!=='diff') return; const a=pos[r.a], b=pos[r.b]; if(a!==undefined && b!==undefined && c[a]!==null && c[b]!==null) c[i]=c[a]-c[b]; });
      return c;
    };
    const out=[], CB=CHART_BY_NUM();
    const emitLine = l => {
      const depth=l.i||0, lab=lineLabel(l, CB);
      if(l.h) return;
      if(l.ch && rollupOn()) return;                       // a child under a parent line: shown when Expanded
      if(l.sx && level()<1) return;                        // a line inside a section: hidden when only section totals show
      if(l.t==='heading') return out.push({kind:'lhead', label:lab, depth, vals:nil(), cpms:nil(), lay:true});
      if(l.t==='blank')   return out.push({kind:'blank', label:'', depth, vals:nil(), cpms:nil(), lay:true});
      if(l.t==='miles')   return out.push(Object.assign(milesRow(K), {label:lab||'Miles', lay:true, depth}, l.pm ? {vals:K.vec(pageMiles).v} : {}));
      if(l.t==='calc')    return out.push({kind: l.fmt==='pct' ? ((l.d2 || isOrLabel(lab)) ? 'ratio2' : 'ratio') : l.fmt==='cpm' ? 'rate' : l.fmt==='num' ? 'num2' : 'calc', label:lab, depth, vals:colOf(l.c), cpms:nil(), lay:true});
      if(l.t==='stat')    return out.push({kind:'miles', label:lab, depth, vals:colOf(l.c), cpms:nil(), lay:true});
      if(l.t==='bal' || l.t==='ttm') return out.push({kind:'calc', label:lab, depth, vals:colOf(l.c), cpms:nil(), lay:true});
      if(l.t==='growth')  return out.push({kind:'ratio', label:lab, depth, vals:growthVals(l), cpms:nil(), lay:true});
      if(l.t==='roa')     return out.push({kind: l.d2 ? 'ratio2' : 'ratio', label:lab, depth, vals:roaVals(l), cpms:nil(), lay:true});
      if(l.t==='assets')  return out.push({kind:'calc', label:lab, depth, vals:assetVals(l), cpms:nil(), lay:true});
      const w=perVec(l.c), p = w ? K.vec(w) : {v:nil(), c:nil()};
      if(l.t==='total'){
        // a total sitting above the lines it adds up (Insurance over 6970 and 6995) reads as a parent account, with no rule above it
        let refs=[]; try{ (function walk(x){ if(x.op){ walk(x.a); if(x.b) walk(x.b); } else if(!x.k && byCode[x.num]) refs.push(x.num); })(parseFormula(l.f)); }catch(e){}
        const here=lines.indexOf(l), parentStyle = refs.length>0 && refs.every(c=>lines.indexOf(byCode[c])>here);
        return out.push({kind:'tot', label:lab, depth, vals:p.v, cpms:cpmsOf(p.v), lay:true, parentStyle});
      }
      // an accounts line drills when every account on it is narrowed the same way
      const as=l.a||[], ids=[...new Set(as.map(([n])=>idByNum[n]).filter(Boolean))];
      const same = as.length>0 && as.every(([,d,v])=>(d||'')===(as[0][1]||'') && v===as[0][2]);
      const g = as.length ? grpByNum[as[0][0]] : undefined;
      const fnote = fltParts(l.lf).concat(l.nf ? ['whole company, whatever the page'] : []).concat(as.filter(a=>a[1] && a[2]!==null && a[2]!==undefined)
        .map(a=>a[0]+' only for '+ldim(a[1])[1].toLowerCase()+' '+dimName(a[1],a[2]))).join(' · ');
      const own1 = l.sx!==undefined || l.ch, cnum = l.n!==undefined ? l.n : (as.length===1 ? as[0][0] : ''), ci = (!own1 && !l.tg && cnum) ? (META.chart||[]).find(a=>a.num===cnum) : null;
      const ctags = ci ? [].concat(ci.summary ? [['summary','']] : [], ci.inherited && !ci.summary ? [['group from parent','']] : []) : [];
      const row={kind: ids.length && same ? 'det' : 'ldet', tags: l.tg || (ctags.length ? ctags : null), fnote, num: l.n!==undefined ? l.n : (as.length===1 ? as[0][0] : ''), label:lab, depth, vals:p.v, cpms:cpmsOf(p.v), g: g===0?0:1, ids, lay:true};
      if(row.kind==='det'){
        // the drill lists what the line counts: page filters, line filters and the account's narrowing together
        const LF=setsOf(l.lf), eff={};
        LDIMS.forEach(([k])=>{
          let s2 = PF[k] ? new Set(PF[k]) : null;
          if(LF[k]) s2 = s2 ? new Set([...s2].filter(x=>LF[k].has(x))) : new Set(LF[k]);
          if(as[0][1]===k){ const v=as[0][2]; s2 = s2 ? (s2.has(v) ? new Set([v]) : new Set()) : new Set([v]); }
          if(s2) eff[k]=s2;
        });
        if(Object.values(eff).some(x=>!x.size)) row.kind='ldet';          // nothing can match: no drill
        else { const dims={}; Object.keys(eff).forEach(k=>{ dims[ldim(k)[2]]=[...eff[k]].join(','); }); row.dims=dims; }
      }
      if(!state.showAll && !row.vals.some((v,i)=>!isCompare(K.R[i].kind) && v!==null && !isNaN(v) && Math.abs(v)>=0.5)) return;   // no activity
      out.push(row);
    };
    lines.forEach(l=>{
      const n0=out.length; emitLine(l);
      if(Array.isArray(l.xc) && out.length>n0){            // the extra columns beside CPM take their figures from these lines
        const r=out[out.length-1]; r.xs=l.xc.map(c=>c ? colOf(c) : null); r.xf=Array.isArray(l.xfmt) ? l.xfmt : [];
      }
    });
    if(roaNeed.size) setTimeout(roaFetch,0);          // balance sheet figures the ROA line was waiting for
    if(Object.keys(statNeed).length) setTimeout(statFetch,0);
    return out;
  }
  // an ⓘ beside a built line that is filtered; hovering or focusing it says how
  const finfo = r => r.fnote ? ' <span class="finfo" tabindex="0" role="img" aria-label="Filtered: '+esc(r.fnote)+'" data-tip="'+esc(r.fnote)+'">i</span>' : '';
  function lineLabel(l, CB){
    if(l.l) return l.l;
    const a=l.a||[];
    if(l.t==='detail' && a.length===1){ const ch=(CB||CHART_BY_NUM())[a[0][0]]; return ch ? ch.name : a[0][0]; }
    return '';
  }
  // ---- return on assets (a layout line of type "roa") ----
  // ROA = column profit ÷ the average of the assets at the start and the end of the column, less operating right-of-use assets,
  // annualized (× 12 ÷ months elapsed). "Start" is the month end before the column's first month; "end" is the last month
  // elapsed (never past the As of month). Balances come from the balance sheet, consolidated for the subsidiaries selected.
  const ROAC={}, roaNeed=new Set(); let roaBusy=false;
  const roaKey = id => subsKey()+'|'+id;
  const ASSET_TYPES = new Set(['Bank','AcctRec','OthCurrAsset','FixedAsset','OthAsset','DeferExpense','UnbilledRec']);
  const isEquityCode = g => g===22 || g===23 || g===24 || (g>=100 && GDEF[g] && GDEF[g].bucket==='eq');
  const isAssetCode = g => g<19 || g===26 || (g>=100 && GDEF[g] && ['ca','fa','oa'].includes(GDEF[g].bucket));
  function roaAssets(id, rou){
    const c=ROAC[roaKey(id)];
    if(!c){ roaNeed.add(id); return undefined; }
    return c.ta - rou.reduce((t,n)=>t+(c.m[n]||0),0);
  }
  function roaFetch(){
    if(roaBusy || !roaNeed.size) return;
    roaBusy=true;
    const ids=[...roaNeed]; roaNeed.clear(); const key=subsKey();
    try{
      for(let i=0;i<ids.length;i+=24){
        const part=ids.slice(i,i+24);
        const res=call('bsdata', {periods:part.join(','), subs:[...state.subs].join(',')});
        mergeGroupDefs(res.groupDefs, res.groupNames);
        part.forEach(id=>{
          const pi=(res.periods||[]).findIndex(p=>p.id===id), m={}, b={}; let ta=0, eq=0;
          if(pi<0){ ROAC[key+'|'+id]={ta:NaN, m, b, eq:NaN}; return; }
          (res.accounts||[]).forEach((a,ai)=>{ const v=res.bal[ai][pi]||0; b[a[0]]=(b[a[0]]||0)+v;
            if(isAssetCode(a[2])){ ta+=v; m[a[0]]=(m[a[0]]||0)+v; }
            if(isEquityCode(a[2])) eq-=v; });                                           // equity is carried as credits
          (res.excluded||[]).forEach(x=>{ const v=(x.amounts&&x.amounts[pi])||0; b[x.num]=(b[x.num]||0)+v;
            if(ASSET_TYPES.has(x.type)){ ta+=v; m[x.num]=(m[x.num]||0)+v; } });
          if(res.earnings) eq += ((res.earnings.current||[])[pi]||0) + ((res.earnings.prior||[])[pi]||0);     // this year's and prior years' earnings
          ROAC[key+'|'+id]={ta, m, b, eq};
        });
      }
    }catch(e){ ids.forEach(id=>{ ROAC[key+'|'+id]={ta:NaN, m:{}, b:{}, eq:NaN}; }); }
    roaBusy=false; renderAll();
  }
  // ---- statistical counts (tractors, drivers ...): the level at the end of each column ----
  const STATC={}, statNeed={}; let statBusy=false;
  const statKey = (n,id) => subsKey()+'|'+n+'|'+id;
  function statAt(nums, id){                       // the sum of the accounts for one month, or undefined while it loads
    let t=0, miss=false;
    nums.forEach(n=>{ const v=STATC[statKey(n,id)]; if(v===undefined){ (statNeed[n]=statNeed[n]||new Set()).add(id); miss=true; } else t+=v; });
    return miss ? undefined : t;
  }
  function statFetch(){
    if(statBusy) return;
    const accts=Object.keys(statNeed); if(!accts.length) return;
    statBusy=true;
    const ids=[...new Set([].concat(...accts.map(n=>[...statNeed[n]])))], key=subsKey();
    accts.forEach(n=>{ delete statNeed[n]; });
    try{
      for(let i=0;i<ids.length;i+=40){
        const part=ids.slice(i,i+40);
        const res=call('stat', {accounts:accts.join(','), periods:part.join(','), subs:[...state.subs].join(',')});
        part.forEach(id=>accts.forEach(n=>{ STATC[key+'|'+n+'|'+id]=(res.values&&res.values[n]&&res.values[n][id])||0; }));
      }
    }catch(e){ ids.forEach(id=>accts.forEach(n=>{ STATC[key+'|'+n+'|'+id]=0; })); }
    statBusy=false; renderAll();
  }
  // "Columns down the side": a layout can show one row per column and one column per line (a table of periods)
  const isT = () => isLayout() && !!(curLayout() && curLayout().T);
  // KPI: each period row shows the amounts only; opening a row (its + button, or Expand for all) adds CPM, or % of Revenue when switched
  const isTx = () => isT() && !!(curLayout() && curLayout().tx);
  const tOpenRow = r => { const o=state.tOpen||{}; return isTx() && (r.spec.uid in o ? !!o[r.spec.uid] : state.nLevel>=3); };
  const tXLabels = () => (isTx() && Array.isArray(curLayout().xcols)) ? curLayout().xcols.map(String) : [];
  // the figures under an open period row: [label, cells] where each cell has text and the raw number for Excel
  // One figure under an open period row: CPM (the default), or % of Revenue when the KPI switch is on. A copy of the KPI report saved
  // before Per Working Day was dropped may still carry that column; it is never shown.
  const tPctCol = () => tXLabels().findIndex(l=>/^%\s*of\s*revenue$/i.test(l.trim()));
  const tMetricName = () => (state.kpiPct && tPctCol()>=0) ? '% of Revenue' : 'CPM';
  function tMetric(ms, r, i){
    const XL=tXLabels(), k=tPctCol();
    if(state.kpiPct && k>=0) return [[XL[k], ms.map(m=>{ const col=m.xs && m.xs[k], v=col ? col[i] : null, f=m.xf && m.xf[k];
        if(v===null||v===undefined||isNaN(v)) return {t:'', n:null, s:'amt'};
        return {t: f==='usd' ? '$'+usd(v) : f==='num' ? Math.round(v).toLocaleString('en-US') : pct(v), n:v, s: f==='pct' ? 'pct' : 'amt'}; })]];
    return [['CPM', ms.map(m=>{ const c=m.cpms ? m.cpms[i] : null, v=m.vals[i];
        if(m.kind!=='det' && m.kind!=='tot' && m.kind!=='ldet') return {t:'', n:null, s:'cpm'};
        const t=(c===null||c===undefined||isNaN(c)||v===null||v===undefined||isNaN(v)) ? '' : cpm(c);
        return {t, n:t===''?null:c, s:'cpm'}; })]];
  }
  function tpose(rows, K){
    const ms=rows.filter(r=>['det','ldet','tot','calc','rate','ratio','ratio2','num2','miles'].includes(r.kind) && r.vals);
    return {ms, cols:K.R.map((r,i)=>({r,i}))};
  }
  function renderTransposed(rows, K){
    const {ms,cols}=tpose(rows,K);
    $('stmtHead').innerHTML='<tr class="hrow"><th></th>'+ms.map(m=>'<th class="grp tcol">'+esc(m.label)+'</th>').join('')+'</tr>';
    $('stmtBody').innerHTML=cols.map(({r,i})=>'<tr class="det trow'+(isCompare(r.kind)?' ccol':'')+(r.nestOf?' nrow':'')+'"><td>'
      + (r.hasKids ? '<button type="button" class="qtog" data-qtog="'+r.spec.uid+'" aria-expanded="'+r.open+'" aria-label="'+(r.open?'Roll up':'Show')+' '+esc(r.label)+'">'+(r.open?I.chev:I.right)+'</button>' : '')
      + (isTx() ? '<button type="button" class="qtog mtog" data-mtog="'+r.spec.uid+'" aria-expanded="'+tOpenRow(r)+'" aria-label="'+(tOpenRow(r)?'Hide':'Show')+' '+tMetricName()+' for '+esc(r.label)+'">'+(tOpenRow(r)?'\u2212':'+')+'</button>' : '')
      + esc(r.label)+'</td>'
      + ms.map(m=>{ const [a,,neg]=cellText(m.kind, r, m.vals[i], m.cpms[i]); return '<td class="grp'+(neg?' neg':'')+'">'+a+'</td>'; }).join('')+'</tr>'
      + (tOpenRow(r) ? tMetric(ms,r,i).map(([lab,cells])=>'<tr class="det trow mrow'+(r.nestOf?' nrow':'')+'"><td>'+esc(lab)+'</td>'+cells.map(c=>'<td class="grp dim">'+c.t+'</td>').join('')+'</tr>').join('') : '')).join('');
  }
  function layoutPageName(i){ const L=curLayout(), p=L && L.pages && L.pages[i]; return p ? p.n : 'All locations'; }

  // ---------- layout builder ----------
  const LTYPES=[['heading','Heading'],['detail','Accounts'],['total','Total'],['calc','Calculation'],['miles','Miles'],['blank','Blank'],['roa','Return on assets'],['assets','Assets balance'],['bal','Balance at period end'],['ttm','Trailing 12 months'],['stat','Count'],['growth','Growth %']];
  let LB=null, LB_PEEK=()=>{};
  const CHART_BY_NUM = () => { const m={}; (META.chart||[]).forEach(a=>{ m[a.num]=a; }); return m; };
  function lbEnsure(){
    if($('lb')) return;
    const d=document.createElement('aside');
    d.id='lb'; d.className='lb'; d.hidden=true; d.setAttribute('aria-label','Layout builder');
    d.innerHTML =
      '<div class="lb-head"><input id="lbName" class="lb-name" placeholder="Layout name" maxlength="80" aria-label="Layout name">'
      + '<div class="lb-acts"><label class="lb-chk" title="Off: a personal report only you see. On: it moves to Shared, where everyone can run it and only you can change it."><input type="checkbox" id="lbPub"> Shared</label><span class="lb-dirty" id="lbDirty"></span>'
      + '<button type="button" class="btn sm ghost" id="lbPrev" title="Hide the builder and look at the report">Preview</button>'
      + '<button type="button" class="btn sm ghost" id="lbDel">Delete</button>'
      + '<button type="button" class="btn sm ghost" id="lbClose">Close</button>'
      + '<button type="button" class="btn sm" id="lbSave">Save</button></div></div>'
      + '<div class="lb-tabs" role="tablist"><button type="button" role="tab" data-tab="lines">Lines</button><button type="button" role="tab" data-tab="cols">Columns</button><button type="button" role="tab" data-tab="pages">Pages</button></div>'
      + '<div class="lb-warn" id="lbWarn" hidden></div>'
      + '<div class="lb-body" id="lbLines"></div><div class="lb-body" id="lbCols" hidden></div><div class="lb-body" id="lbPages" hidden></div>'
      + '<div class="lb-pick" id="lbPick"><div class="lb-pick-h"><span id="lbPickFor"></span>'
      + '<label class="lb-chk"><input type="checkbox" id="lbFree" checked> Only accounts not on this layout</label></div>'
      + '<input id="lbQ" class="lb-q" placeholder="Search accounts by number or name" autocomplete="off" aria-label="Search accounts">'
      + '<ul id="lbRes" class="lb-res"></ul></div>'
      + '<div class="lb-toast" id="lbToast" role="status"></div>';
    document.body.appendChild(d);
    const back=document.createElement('button'); back.type='button'; back.id='lbBack'; back.className='btn lb-back'; back.hidden=true;
    back.textContent='← Back to builder'; document.body.appendChild(back);
    const peek=on=>{ d.classList.toggle('peek',on); document.body.classList.toggle('lb-peek',on); back.hidden=!on; if(on) back.focus(); };
    $('lbPrev').addEventListener('click',()=>peek(true));
    back.addEventListener('click',()=>peek(false));
    LB_PEEK=peek;
    $('lbClose').addEventListener('click',()=>closeBuilder(false));
    $('lbSave').addEventListener('click',saveLayout);
    $('lbPub').addEventListener('change',()=>lbChanged(false));
    $('lbDel').addEventListener('click',deleteLayout);
    $('lbName').addEventListener('input',()=>{ LDRAFT.name=$('lbName').value; lbChanged(); });
    d.querySelectorAll('.lb-tabs button').forEach(b=>b.addEventListener('click',()=>{ LB.tab=b.dataset.tab; lbRender(); }));
    $('lbQ').addEventListener('input',()=>{ LB.q=$('lbQ').value; lbResults(); });
    $('lbFree').addEventListener('change',lbResults);
    lbWire();
    $('lbCols').addEventListener('change',e=>{
      if(e.target.id==='lbNest'){ const v=e.target.value; if(v==='months' || v==='all') LDRAFT.layout.nest=v; else if(v==='q') LDRAFT.layout.nest=true; else delete LDRAFT.layout.nest; lbChanged(false); return; }
      const k={lbT:'T', lbNoCpm:'noCpm'}[e.target.id]; if(!k) return;
      if(e.target.checked) LDRAFT.layout[k]=true; else delete LDRAFT.layout[k]; lbChanged(false); });
    // column edits apply straight away while the picker sits in the builder
    ['click','change','drop'].forEach(ev=>$('lbCols').addEventListener(ev,()=>setTimeout(()=>{
      if(!colsDirty || !LDRAFT) return; colsDirty=false;
      state.preset='layout:'+state.layoutId; LDRAFT.dirty=true; $('lbDirty').textContent='Unsaved changes'; applyColumns();
    },0), true));
    document.addEventListener('keydown',e=>{ if(e.key!=='Escape' || !LDRAFT || $('lb').hidden || !$('drill').hidden) return;
      if($('lb').classList.contains('peek')) LB_PEEK(false); else closeBuilder(false); });
  }
  function lbToast(msg){ const t=$('lbToast'); t.textContent=msg; t.classList.add('on'); clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove('on'),3200); }
  let lbTimer=null;
  function lbChanged(structural){
    LDRAFT.dirty=true; $('lbDirty').textContent='Unsaved changes';
    if(structural) lbRender(); else lbWarnRender();
    clearTimeout(lbTimer);
    lbTimer=setTimeout(()=>{ if(!LDRAFT) return; renderReportBar(); if(isLayout() && state.layoutId===LDRAFT.id && DATA && DATA.periods.length) renderAll(); },220);
  }
  function lbIssues(){
    const L=LDRAFT.layout, out=[], n={}, codes=new Set(L.lines.map(l=>l.c));
    L.lines.forEach(l=>{ n[l.c]=(n[l.c]||0)+1; });
    Object.keys(n).filter(c=>n[c]>1).forEach(()=>out.push('Two lines share an internal id; delete and re-add one of them.'));
    L.lines.forEach(l=>{ if(l.t==='total'||l.t==='calc'||l.t==='roa'||l.t==='growth'||l.t==='ttm'){ const e=formulaError(l.f, codes, l.c); if(e) out.push('“'+(l.l||l.c)+'”: '+e+'.'); } });
    L.lines.forEach(l=>{ (l.a||[]).forEach(a=>{ if(a[1] && (a[2]===null||a[2]===undefined)) out.push(a[0]+' on “'+(l.l||l.c)+'” needs a '+ldim(a[1])[1].toLowerCase()+'.'); }); });
    const by={};
    L.lines.forEach(l=>{ if(l.t==='detail' && !l.ch) (l.a||[]).forEach(a=>{ (by[a[0]]=by[a[0]]||[]).push({l,a}); }); });      // a ch line is the parent's own account, shown on Expand: it adds to nothing
    // two lines can share an account when some dimension keeps them apart (e.g. 4000 for one profit center, 4000 for another)
    const effOf=(l,a)=>{ const e={}; LDIMS.forEach(([k])=>{ let s2=l.lf&&l.lf[k]&&l.lf[k].length ? new Set(l.lf[k]) : null;
      if(a[1]===k && a[2]!==null && a[2]!==undefined) s2 = s2 ? new Set([...s2].filter(x=>x===a[2])) : new Set([a[2]]); if(s2) e[k]=s2; }); return e; };
    Object.keys(by).forEach(num=>{ const xs=by[num];
      for(let x=0;x<xs.length;x++) for(let y=x+1;y<xs.length;y++){
        if(xs[x].l.h || xs[y].l.h) continue;          // a hidden line only feeds formulas
        const P=effOf(xs[x].l,xs[x].a), Q=effOf(xs[y].l,xs[y].a);
        const apart = LDIMS.some(([k])=>P[k] && Q[k] && ![...P[k]].some(v=>Q[k].has(v)));
        if(!apart) out.push(num+' counts on both “'+(xs[x].l.l||xs[x].l.c)+'” and “'+(xs[y].l.l||xs[y].l.c)+'”. Give one of them a filter that keeps them apart.');
      } });
    return out;
  }
  function lbWarnRender(){
    const w=lbIssues(), el=$('lbWarn');
    el.hidden=!w.length;
    el.innerHTML = w.length ? '<b>'+w.length+' thing'+(w.length>1?'s':'')+' to check</b><ul>'+w.slice(0,8).map(x=>'<li>'+esc(x)+'</li>').join('')+(w.length>8?'<li>…and '+(w.length-8)+' more</li>':'')+'</ul>' : '';
  }
  function chipHtml(a,i,j,CB){
    const ch=CB[a[0]], nm=ch?ch.name:'not in the chart of accounts';
    const dim = a[1] ? '<em>'+esc(ldim(a[1])[1])+': '+esc(a[2]!==null&&a[2]!==undefined ? dimName(a[1],a[2]) : 'pick a value')+'</em>' : '';
    const open = LB.chip===i+':'+j ? ' open' : '';
    return '<span class="lb-chip'+open+(ch?'':' bad')+'" draggable="true" data-chip="'+i+':'+j+'" title="'+esc(a[0]+' '+nm)+' — click to narrow or move, drag to another line"><b>'+esc(a[0])+'</b> '+esc(nm)+dim
      + '<button type="button" class="lb-cx" data-cx="'+i+':'+j+'" aria-label="Remove '+esc(a[0])+'">✕</button></span>';
  }
  function chipPop(i,j){
    const L=LDRAFT.layout, a=L.lines[i].a[j], d=a[1]||'';
    const vals = d ? dimList(d) : [];
    return '<div class="lb-pop" data-pop="'+i+':'+j+'"><div class="lb-pop-h">'+esc(a[0])+'</div>'
      + '<label><span>Narrow to</span><select data-popdim="'+i+':'+j+'"><option value="">All of it (no dimension)</option>'
      + LDIMS.map(([k,n])=>'<option value="'+k+'"'+(k===d?' selected':'')+'>One '+n.toLowerCase()+'</option>').join('')+'</select></label>'
      + (d ? '<label><span>'+esc(ldim(d)[1])+'</span><select data-popval="'+i+':'+j+'"><option value="">Pick…</option>'
             + vals.map(o=>'<option value="'+o.id+'"'+(o.id===a[2]?' selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>' : '')
      + '<label><span>Move to</span><select data-popmove="'+i+':'+j+'"><option value="">This line</option>'
      + lineOptions(L.lines,-1).filter(o=>L.lines.findIndex(x=>x.c===o.c)!==i && L.lines.find(x=>x.c===o.c).t==='detail').map(o=>'<option value="'+L.lines.findIndex(x=>x.c===o.c)+'">'+esc(o.label)+'</option>').join('')+'</select></label>'
      + '<button type="button" class="btn sm ghost" data-popdone="1">Done</button></div>';
  }
  // A total or calculation as a list of terms: [op, line code] or [op, number]. Calculations run left to right.
  function termsOf(f, codes){
    if(!f || !String(f).trim()) return [];
    let e; try{ e=parseFormula(f); }catch(err){ return null; }
    const leaf=x=>!x.op ? (x.at || (!x.k && codes.has(x.num)) ? {ref:x.num} : {num:x.num}) : (x.op==='neg' && !x.a.op ? Object.assign(leaf(x.a),{neg:true}) : null);
    const flat=x=>{ if(x.op && x.op!=='neg'){ const L=flat(x.a), R=leaf(x.b); if(!L || !R || R.neg) return null; return L.concat([Object.assign({op:x.op},R)]); }
                    const l=leaf(x); if(!l) return null; return [Object.assign({op: l.neg?'-':'+'},l)]; };
    return flat(e);
  }
  function termsToF(terms, calc){
    const opnd=t=>t.ref!==undefined ? '@'+t.ref : String(t.num===undefined||t.num===''||isNaN(t.num) ? 0 : t.num);
    if(!terms.length) return '';
    let f=(terms[0].op==='-'?'-':'')+opnd(terms[0]);
    for(let k=1;k<terms.length;k++){ const t=terms[k]; f = calc && k<terms.length ? '('+f+')'+t.op+opnd(t) : f+t.op+opnd(t); }
    return calc ? f.replace(/^\((@?[\d.]+)\)/,'$1') : f;
  }
  function lineOptions(lines, self){
    // each line, named with the heading it sits under so two "Tractors" lines can be told apart
    let head=''; const out=[];
    lines.forEach(l=>{ if(l.t==='heading'){ head=l.l||''; return; } if(l.t==='blank' || l.c===self) return;
      out.push({c:l.c, label:(lineLabel(l)||'(no label)')+(head && l.t==='detail' ? ' — '+head : '')}); });
    return out;
  }
  function termsHtml(l, i, lines, codes){
    const calc=l.t==='calc', terms=termsOf(l.f, codes);
    if(terms===null){
      const nm={}; lines.forEach(x=>{ nm[x.c]=x.l||'(no label)'; });
      const readable=String(l.f||'').replace(/@(\d+)/g,(m,c)=>'['+(nm[c]||'deleted line')+']').replace(/\*/g,' × ').replace(/\//g,' ÷ ').replace(/-/g,' − ').replace(/\+/g,' + ');
      return '<div class="lb-f lb-fx"><span class="lb-feq">=</span><span class="lb-fread">'+esc(readable)+'</span></div>'
        + '<div class="lb-f"><span class="lb-feq" title="The formula itself: @ and a number is a line">ƒ</span><input data-k="f" data-i="'+i+'" value="'+esc(l.f||'')+'" spellcheck="false" aria-label="Formula"><span class="lb-ferr">'+esc(formulaError(l.f, codes, l.c))+'</span></div>';
    }
    const opts=lineOptions(lines, l.c), ops = calc ? [['+','+'],['-','−'],['*','×'],['/','÷']] : [['+','+'],['-','−']];
    const err = l.f ? formulaError(l.f, codes, l.c) : '';
    return '<div class="lb-terms">'+terms.map((t,k)=>'<div class="lb-term">'
      + '<select data-top="'+i+':'+k+'" aria-label="Operation">'+(k===0 ? [['+',calc?'':'+'],['-','−']] : ops).map(([v,n])=>'<option value="'+v+'"'+(t.op===v?' selected':'')+'>'+n+'</option>').join('')+'</select>'
      + '<select data-tref="'+i+':'+k+'" aria-label="Line or number">'+opts.map(o=>'<option value="'+o.c+'"'+(t.ref===o.c?' selected':'')+'>'+esc(o.label)+'</option>').join('')
      + (calc ? '<option value="#"'+(t.ref===undefined?' selected':'')+'>A number…</option>' : '')
      + (t.ref!==undefined && !codes.has(t.ref) ? '<option value="'+t.ref+'" selected>(deleted line)</option>' : '')+'</select>'
      + (t.ref===undefined ? '<input class="lb-num" data-tnum="'+i+':'+k+'" value="'+esc(t.num)+'" inputmode="decimal" aria-label="Number">' : '')
      + '<button type="button" class="lb-tx" data-tdel="'+i+':'+k+'" aria-label="Remove">✕</button></div>').join('')
      + '<button type="button" class="lb-add" data-tadd="'+i+'">+ '+(calc ? 'Term' : 'Line')+'</button>'
      + (calc && terms.length>1 ? '<span class="lb-hint">Worked left to right.</span>' : '')
      + (err ? '<span class="lb-ferr">'+esc(err)+'</span>' : '')+'</div>';
  }
  function setTerms(i, terms){ const l=LDRAFT.layout.lines[i]; l.f=termsToF(terms, l.t==='calc'); }
  function layoutFromIS(){
    // The Income Statement as a layout, line for line: each section lists its accounts under their parent accounts, whatever group the parents
    // themselves carry (a parent with no group of its own still heads its children, as it does on the statement). A parent line adds up
    // everything beneath it and its accounts follow, shown when the report is Expanded (lines marked ch). The bottom of the page matches too:
    // miles and EBITDAE.
    const build = deep => {
      const lines=[]; let c=0; const nc=()=>++c;
      const gname=g=>g<10 ? (GNAME[g]||GROUPS[g]) : (GDEF[g] ? GDEF[g].name : 'Group '+g);
      const numSort=(x,y)=>String(x).localeCompare(String(y),undefined,{numeric:true});
      const have=n=>CH.list.some(a=>a.num===n);
      const help=(label,nums)=>{ const id=nc(); lines.push({c:id, l:label, t:'detail', i:0, h:true, a:nums.map(n=>[n,'',null])}); return id; };
      const sec=g=>{
        const mine=CH.list.filter(a=>a.g===g && !a.summary);
        if(!mine.length) return null;
        const nodes={}, roots=new Map();
        const node=id=>nodes[id]||(nodes[id]={a:CH.byId[id], kids:new Map(), own:false, key:''});
        mine.forEach(a=>{
          const n=node(a.id); n.own=true; let cur=n, pid=a.parent, guard=0;
          while(pid && CH.byId[pid] && guard++<20){ const q=node(pid); q.kids.set(cur.a.id,cur); cur=q; pid=CH.byId[pid].parent; }
          roots.set(cur.a.id,cur);
        });
        const leafNums=n=>{ const o=[]; if(n.own) o.push(n.a.num); n.kids.forEach(k=>o.push(...leafNums(k))); return o; };
        const keyOf=n=>{ n.key = n.a.num || leafNums(n).sort(numSort)[0] || ''; n.kids.forEach(keyOf); };
        roots.forEach(keyOf);
        const sorted=m=>[...m.values()].sort((x,y)=>numSort(x.key,y.key));
        const tagsFor=n=>{ const t=[]; if(n.a.summary) t.push(['summary','']); if(n.own && n.a.inherited) t.push(['group from parent','']); return t.length ? t : undefined; };
        lines.push({c:nc(), l:gname(g), t:'heading', i:0});
        const tops=[];
        const emit=(n, depth, child)=>{
          const code=nc(), nums=leafNums(n), hasKids=n.kids.size>0;
          const L={c:code, n:hasKids ? (n.a.num||'') : n.a.num, l:n.a.name, t:'detail', i:depth, a:nums.map(x=>[x,'',null]), tg:tagsFor(n)};
          if(child) L.ch=true; else if(deep) L.sx=true;            // ch: shown when Expanded; sx: a top-level line (hidden when only section totals show, and it has its own children, so no automatic ones)
          lines.push(L);
          if(!child) tops.push(code);
          if(!hasKids || !deep) return;
          if(n.own) lines.push({c:nc(), n:n.a.num, l:n.a.name+' (direct)', t:'detail', i:depth+1, ch:true, a:[[n.a.num,'',null]], tg:n.a.inherited ? [['group from parent','']] : undefined});
          sorted(n.kids).forEach(k=>emit(k, depth+1, true));
        };
        sorted(roots).forEach(n=>emit(n, 1, false));
        const tc=nc(); lines.push({c:tc, l:'Total '+gname(g), t:'total', i:0, f:tops.map(x=>'@'+x).join('+')}); return tc;
      };
      const rev=sec(0), ex=[1,2,...dynIS(),3].map(sec).filter(Boolean);
      const top=nc(); lines.push({c:top, l:'Total operating expenses', t:'total', i:0, f:ex.map(x=>'@'+x).join('+')});
      if(rev){   // Operating ratio = (operating expenses − fuel surcharge revenue) ÷ (revenue − fuel surcharge revenue)
        const fsc=nc(); lines.push({c:fsc, n:FSC_ACCOUNT, l:'Fuel surcharge revenue (for operating ratio)', t:'detail', i:0, a:[[FSC_ACCOUNT,'',null]], h:true});
        lines.push({c:nc(), l:'Operating ratio', t:'calc', i:0, fmt:'pct', d2:true, f:'(@'+top+'-@'+fsc+')/(@'+rev+'-@'+fsc+')'});
      }
      const noi=nc(); lines.push({c:noi, l:'Net operating income', t:'total', i:0, f:(rev?'@'+rev:'0')+'-@'+top});
      const tax=sec(4), esop=sec(6);
      const ni=nc(); lines.push({c:ni, l:esop ? 'Net income before ESOP' : 'Net income', t:'total', i:0, f:'@'+noi+(tax?'-@'+tax:'')});
      let nia=ni;
      if(esop){ nia=nc(); lines.push({c:nia, l:'Net income after ESOP', t:'total', i:0, f:'@'+ni+'-@'+esop}); }
      lines.push({c:nc(), l:'', t:'blank', i:0}); lines.push({c:nc(), l:'Miles', t:'miles', i:0});
      // EBITDAE as on the statement: net income after ESOP + interest (net) + income taxes + depreciation and amortization + ESOP related
      // expenses + operating lease cost on trucks and trailers − ESOP cash compensation − cash payments for SARs
      const int=help('Interest, net', QS_INT.filter(have)), da=help('Depreciation and amortization', QS_DA.filter(have));
      const lease=help('Operating lease cost, trucks and trailers', EB_LEASE.filter(have)), ecash=help('ESOP cash compensation', EB_ESOP_CASH.filter(have));
      const sars=nc(); lines.push({c:sars, l:'Cash payments for SARs', t:'sars', i:0, h:true});
      lines.push({c:nc(), l:'EBITDAE', t:'total', i:0, f:['@'+nia,'+@'+int,tax?'+@'+tax:'','+@'+da,esop?'+@'+esop:'','+@'+lease,'-@'+ecash,'-@'+sars].join('')});
      return lines;
    };
    const deep=build(true);
    return deep.length<=380 ? deep : build(false);          // a saved layout holds up to 400 lines
  }
  function lbStartHtml(){
    const saved=SAVED.filter(r=>r.def && r.def.kind==='layout');
    const card=(k,t,sub,off)=>'<button type="button" class="lb-start'+(off?' off':'')+'"'+(off?' disabled':' data-start="'+k+'"')+'><b>'+esc(t)+'</b><span>'+esc(sub)+'</span></button>';
    return '<div class="lb-empty"><p>Start this report from</p><div class="lb-starts">'
      + '<button type="button" class="lb-start" data-start="pivot"><b>Pivot (drag and drop)</b><span>Drag accounts, dimensions, time periods and measures onto rows and columns</span></button>'
      + PRESETS.filter(p=>p[2]==='Month End').map(([k,l])=> k==='bs'
          ? card('', l, 'Balance sheet reports can’t be built here yet', true)
          : card('r:'+k, l, 'Month End report')).join('')
      + DEFAULT_LAYOUTS.map(d=>'<button type="button" class="lb-start" data-start="d:'+d.key+'"><b>'+esc(d.name)+'</b><span>Month End report · '+defaultLayoutResolved('d:'+d.key).lines.length+' lines</span></button>').join('')
      + saved.map(r=>'<button type="button" class="lb-start" data-start="s:'+r.id+'"><b>'+esc(r.name)+'</b><span>Custom report · '+((r.def.layout.lines||[]).length)+' lines</span></button>').join('')
      + '<button type="button" class="lb-start blank" data-start="blank"><b>Blank</b><span>An empty layout</span></button></div></div>';
  }
  function lbLinesHtml(){
    const L=LDRAFT.layout, lines=L.lines, CB=CHART_BY_NUM();
    if(!lines.length) return lbStartHtml();
    const codes=new Set(lines.map(l=>l.c)), dup={}; lines.forEach(l=>{ dup[l.c]=(dup[l.c]||0)+1; });
    const [pi,pj] = (LB.chip||'').split(':').map(Number);
    return lines.map((l,i)=>{
      let body='';
      if(l.t==='total'||l.t==='calc') body=termsHtml(l, i, lines, codes);
      if(l.t==='ttm') body=termsHtml(l, i, lines, codes)
        + '<p class="lb-hint" style="margin-left:30px">The line above added up over the 12 months ending with each column’s last month.</p>';
      if(l.t==='bal') body=(l.k==='equity'
          ? '<p class="lb-hint" style="margin-left:30px">Total stockholders’ equity at the end of each column, including this year’s and prior years’ earnings.</p>'
          : '<div class="lb-chips">'+(l.a||[]).map((a,j)=>'<span class="lb-chip"><b>'+esc(a[0])+'</b> '+esc(CB[a[0]]?CB[a[0]].name:'not in the chart of accounts')
              + '<button type="button" class="lb-cx" data-cx="'+i+':'+j+'" aria-label="Remove '+esc(a[0])+'">✕</button></span>').join('')
            + '<button type="button" class="lb-add" data-add="'+i+'">+ Account</button></div>')
        + '<label class="lb-opt" style="margin-left:30px"><input type="checkbox" data-opt="neg:'+i+'"'+(l.neg?' checked':'')+'> Show a credit balance as a positive amount</label>'
        + '<p class="lb-hint" style="margin-left:30px">The balance at the end of each column (its last month so far).</p>';
      if(l.t==='growth') body=termsHtml(l, i, lines, codes)
        + '<p class="lb-hint" style="margin-left:30px">The percent change of the line above against the column before it.</p>';
      if(l.t==='stat') body='<div class="lb-terms"><label class="lb-term"><span class="lb-hint" style="margin:0">Rolled up</span><select data-sagg="'+i+'"><option value=""'+(l.agg?'':' selected')+'>The last month with an entry</option><option value="avg"'+(l.agg==='avg'?' selected':'')+'>The average of the months</option><option value="sum"'+(l.agg==='sum'?' selected':'')+'>The sum of the months</option></select></label></div>'
        + '<div class="lb-chips">'+(l.a||[]).map((a,j)=>'<span class="lb-chip"><b>'+esc(a[0])+'</b> '+esc(CB[a[0]]?CB[a[0]].name:'not in the chart of accounts')
            + '<button type="button" class="lb-cx" data-cx="'+i+':'+j+'" aria-label="Remove '+esc(a[0])+'">✕</button></span>').join('')
        + '<button type="button" class="lb-add" data-add="'+i+'">+ Account</button></div>'
        + '<p class="lb-hint" style="margin-left:30px">The count at the end of each column: the last month with an entry, added across these statistical accounts.</p>';
      if(l.t==='assets') body='<div class="lb-terms"><label class="lb-term"><span class="lb-hint" style="margin:0">Show</span><select data-mopt="'+i+'"><option value="begin"'+(l.m==='begin'?' selected':'')+'>The assets at the start of the column</option><option value="end"'+(l.m==='end'?' selected':'')+'>The assets at the end of the column</option><option value="avg"'+(l.m==='avg'?' selected':'')+'>The average of the two</option></select></label></div>'
        + '<div class="lb-chips">'+(l.a||[]).map((a,j)=>'<span class="lb-chip"><b>'+esc(a[0])+'</b> '+esc(CB[a[0]]?CB[a[0]].name:'not in the chart of accounts')
            + '<button type="button" class="lb-cx" data-cx="'+i+':'+j+'" aria-label="Remove '+esc(a[0])+'">✕</button></span>').join('')
        + '<button type="button" class="lb-add" data-add="'+i+'">+ Account</button></div>'
        + '<label class="lb-opt" style="margin-left:30px"><input type="checkbox" data-opt="ys:'+i+'"'+(l.ys?' checked':'')+'> Monthly columns start at the end of the year before</label>'
        + '<p class="lb-hint" style="margin-left:30px">Total assets less these right-of-use asset accounts.</p>';
      if(l.t==='roa') body=termsHtml(l, i, lines, codes)
        + '<label class="lb-opt" style="margin-left:30px"><input type="checkbox" data-opt="d2:'+i+'"'+(l.d2?' checked':'')+'> Show two decimals</label>'
        + '<label class="lb-opt" style="margin-left:30px"><input type="checkbox" data-opt="per:'+i+'"'+(l.per?' checked':'')+'> Not annualized: the return for the column itself</label>'
        + '<label class="lb-opt" style="margin-left:30px"><input type="checkbox" data-opt="ys:'+i+'"'+(l.ys?' checked':'')+'> Monthly columns start at the end of the year before</label>'
        + '<div class="lb-chips">'+(l.a||[]).map((a,j)=>'<span class="lb-chip" title="'+esc((CB[a[0]]?CB[a[0]].name:'')+' — taken out of assets')+'"><b>'+esc(a[0])+'</b> '+esc(CB[a[0]]?CB[a[0]].name:'not in the chart of accounts')
            + '<button type="button" class="lb-cx" data-cx="'+i+':'+j+'" aria-label="Remove '+esc(a[0])+'">✕</button></span>').join('')
        + '<button type="button" class="lb-add" data-add="'+i+'">+ Account</button></div>'
        + '<p class="lb-hint" style="margin-left:30px">Annualized return on average assets. The profit above ÷ the average of the assets at the start and end of each column, less these right-of-use asset accounts, × 12 ÷ months elapsed.</p>';
      if(l.t==='miles') body='<label class="lb-opt" style="margin-left:30px"><input type="checkbox" data-opt="pm:'+i+'"'+(l.pm?' checked':'')+'> Follow the report page’s profit centers (otherwise company miles)</label>';
      if(l.t==='detail'){
        const fp=fltParts(l.lf).concat(l.nf ? ['Whole company'] : []);
        body=(fp.length ? '<div class="lb-fsums">'+fp.map(x=>'<span class="lb-fsum">'+esc(x)+'</span>').join('')+'</div>' : '')
          + (LB.flt===i ? fltEditorHtml('l', i, l.lf)
              + '<label class="lb-opt"><input type="checkbox" data-opt="nf:'+i+'"'+(l.nf?' checked':'')+'> Count the whole company: ignore the report page’s filters (for a share of the total)</label>' : '')
          + '<div class="lb-chips">'+(l.a||[]).map((a,j)=>chipHtml(a,i,j,CB)).join('')
          + '<button type="button" class="lb-add" data-add="'+i+'">+ Account</button></div>'
          + (pi===i && l.a && l.a[pj] ? chipPop(pi,pj) : '');
      }
      return '<div class="lb-card t-'+l.t+(LB.sel===i?' sel':'')+(l.h?' is-hidden':'')+'" data-card="'+i+'" style="--ind:'+(l.i||0)+'">'
        + '<div class="lb-row"><span class="lb-grip" draggable="true" data-grip="'+i+'" title="Drag to move">⠿</span>'
        + '<select class="lb-type" data-k="t" data-i="'+i+'" aria-label="Line type">'+LTYPES.map(([k,n])=>'<option value="'+k+'"'+(k===l.t?' selected':'')+'>'+n+'</option>').join('')+'</select>'
        + (l.t==='detail' && (l.n || (l.a||[]).length===1) ? '<span class="lb-anum">'+esc(l.n || l.a[0][0])+'</span>' : '')
        + (l.t==='blank' ? '<span class="lb-flex"></span>' : '<input class="lb-label" data-k="l" data-i="'+i+'" value="'+esc(l.l||'')+'" placeholder="'+esc(lineLabel(l, CB)||'Label')+'" aria-label="Label" title="'+(l.t==='detail' && (l.a||[]).length===1 ? 'Leave blank to show the account’s NetSuite name' : '')+'">')
        + '<span class="lb-tools">'+(l.t==='detail' ? '<button type="button" class="lb-fbtn'+(fltParts(l.lf).length?' on':'')+(LB.flt===i?' open':'')+'" data-lflt="'+i+'" aria-label="Filter this line" title="Filter this line by location, department, profit center, mode or service type">'
          + '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg></button>' : '')
        + (l.t==='calc' ? '<select class="lb-fmt" data-fmt="'+i+'" aria-label="Show as" title="Show the result as an amount or a percentage"><option value=""'+(l.fmt?'':' selected')+'>Amount</option><option value="pct"'+(l.fmt==='pct'?' selected':'')+'>Percent</option><option value="cpm"'+(l.fmt==='cpm'?' selected':'')+'>Dollars per mile</option></select>' : '')
        + (l.t!=='heading' && l.t!=='blank' ? '<button type="button" class="lb-hide'+(l.h?' on':'')+'" data-hide="'+i+'" aria-pressed="'+(!!l.h)+'" title="'+(l.h?'Hidden on the report; totals and calculations still use it. Click to show':'Hide on the report (totals and calculations still use it)')+'">'+(l.h?'◌':'◉')+'</button>' : '')
        + '<button type="button" data-ind="-1" data-i="'+i+'" aria-label="Outdent" title="Outdent">⇤</button>'
        + '<button type="button" data-ind="1" data-i="'+i+'" aria-label="Indent" title="Indent">⇥</button>'
        + '<button type="button" data-ins="'+i+'" aria-label="Insert a line below" title="Insert a line below">＋</button>'
        + '<button type="button" data-del="'+i+'" aria-label="Delete line" title="Delete line">✕</button></span></div>'+body+'</div>';
    }).join('') + '<button type="button" class="lb-addline" data-ins="'+(lines.length-1)+'">＋ Add a line</button>';
  }
  function lbPagesHtml(){
    const P=LDRAFT.layout.pages;
    return '<p class="lb-hint">Each page is this report for one set of filters. The first page opens by default, and Export “By page” gives one per page.</p>'
      + P.map((p,i)=>{ const fp=fltParts(pageF(p));
        return '<div class="lb-card"><div class="lb-row"><input class="lb-label" data-pk="n" data-i="'+i+'" value="'+esc(p.n)+'" placeholder="Page name" aria-label="Page name">'
        + '<span class="lb-tools">'+(i>0?'<button type="button" data-pup="'+i+'" title="Move up" aria-label="Move up">↑</button>':'')
        + '<button type="button" data-pdel="'+i+'" title="Delete page" aria-label="Delete page">✕</button></span></div>'
        + '<div class="lb-fsums">'+(fp.length ? fp.map(x=>'<span class="lb-fsum">'+esc(x)+'</span>').join('') : '<span class="lb-hint">No filters: this page covers everything.</span>')+'</div>'
        + fltEditorHtml('p', i, pageF(p))+'</div>'; }).join('')
      + '<button type="button" class="lb-addline" id="lbAddPage">＋ Add a page</button>';
  }
  function lbResults(){
    const sel=LB.sel, L=LDRAFT.layout, line=L.lines[sel];
    $('lbPickFor').innerHTML = line && (line.t==='detail' || line.t==='roa' || line.t==='stat' || line.t==='assets' || line.t==='bal') ? 'Adding to <b>'+esc(lineLabel(line)||'(no label)')+'</b> — click or drag an account' : 'Select an Accounts line, then click or drag accounts onto it';
    const used=new Set(); L.lines.forEach(l=>(l.a||[]).forEach(a=>used.add(a[0])));
    const active=new Set(DATA && DATA.accounts ? DATA.accounts.map(a=>a[0]) : []);
    const q=(LB.q||'').trim().toLowerCase(), free=$('lbFree').checked;
    const wantBs = !!(line && (line.t==='roa' || line.t==='assets' || line.t==='bal')), anyAcct = !!(line && line.t==='stat');       // a return-on-assets line takes balance sheet accounts; a count takes any
    const list=(META.chart||[]).filter(a=>(anyAcct ? true : wantBs ? a.bs : !a.bs) && !a.summary && !a.inactive && (!free || !used.has(a.num))
      && (!q || String(a.num).toLowerCase().startsWith(q) || String(a.name).toLowerCase().includes(q)))
      .sort((a,b)=>String(a.num).localeCompare(String(b.num),undefined,{numeric:true})).slice(0,80);
    $('lbRes').innerHTML = list.length ? list.map(a=>'<li draggable="true" data-acct="'+esc(a.num)+'" tabindex="0"><b>'+esc(a.num)+'</b><span>'+esc(a.name)+'</span>'
      + (active.has(a.num)?'<i title="Has activity in the loaded months">●</i>':'')+(used.has(a.num)?'<small>on layout</small>':'')+'</li>').join('')
      : '<li class="none">No accounts match.</li>';
  }
  function lbRender(){
    document.querySelectorAll('#lb .lb-tabs button').forEach(b=>b.setAttribute('aria-selected', String(b.dataset.tab===LB.tab)));
    $('lbLines').hidden = LB.tab!=='lines'; $('lbPages').hidden = LB.tab!=='pages'; $('lbCols').hidden = LB.tab!=='cols';
    $('lbPick').hidden = LB.tab!=='lines' || !LDRAFT.layout.lines.length;
    $('lb').classList.toggle('no-side', $('lbPick').hidden || !!LDRAFT.bsOnly);
    if(LB.tab==='cols'){
      const cp=$('colPanel');
      if(!$('lbCols').contains(cp)){ $('lbCols').innerHTML='<label class="lb-opt"><input type="checkbox" id="lbT"> Show the columns down the side: one row for each column, one column for each line</label>'
        + '<label class="lb-opt">Nest the columns: <select id="lbNest"><option value="">Not nested</option><option value="q">Quarters under their year</option><option value="months">Months under their quarter</option><option value="all">Months under quarters under years</option></select> (Collapse and Expand roll them up and out)</label>'
        + '<label class="lb-opt"><input type="checkbox" id="lbNoCpm"> Amounts only: leave out the cost-per-mile figures</label>'
        + '<p class="lb-hint">The columns this report shows. They are kept relative to the As of month, so the report rolls forward.</p>'; $('lbCols').appendChild(cp); }
      $('lbT').checked=!!LDRAFT.layout.T; $('lbNest').value = LDRAFT.layout.nest==='months' ? 'months' : LDRAFT.layout.nest==='all' ? 'all' : LDRAFT.layout.nest ? 'q' : ''; $('lbNoCpm').checked=!!LDRAFT.layout.noCpm;
      cp.hidden=false; renderColPanel(); lbWarnRender(); return;
    }
    const keepTop=$('lbLines').scrollTop, keepPg=$('lbPages').scrollTop;
    if(LDRAFT.bsOnly){ $('lbLines').innerHTML='<div class="lb-empty"><p>“'+esc(LDRAFT.name)+'” is a balance sheet report. Balance sheet reports can’t be built here yet, so it can only be deleted.</p></div>'; $('lbPick').hidden=true; lbWarnRender(); return; }
    if(LB.tab==='lines'){ $('lbLines').innerHTML=lbLinesHtml(); $('lbLines').scrollTop=keepTop; lbResults(); }
    else { $('lbPages').innerHTML=lbPagesHtml(); $('lbPages').scrollTop=keepPg; }
    lbWarnRender();
  }
  const nextCode = () => (LDRAFT.layout.lines.reduce((m,l)=>Math.max(m,l.c),0)||0)+1;
  function addAccount(i, num){
    const l=LDRAFT.layout.lines[i];
    if(!l || (l.t!=='detail' && l.t!=='roa' && l.t!=='stat' && l.t!=='assets' && l.t!=='bal')){ lbToast('Accounts go on an Accounts line. Select one first.'); return; }
    l.a=l.a||[];
    if(l.a.some(a=>a[0]===num && !a[1])){ lbToast(num+' is already on this line.'); return; }
    l.a.push([num,'',null]); LB.sel=i; lbChanged(true);
  }
  function lbWire(){
    const LN=$('lbLines'), PG=$('lbPages'), RS=$('lbRes');
    const L=()=>LDRAFT.layout;
    LN.addEventListener('input',e=>{
      const t=e.target, i=+t.dataset.i, k=t.dataset.k; if((!k && !t.dataset.tnum) || t.tagName==='SELECT') return;
      const l=L().lines[i]; if(!l && !t.dataset.tnum) return;
      if(k==='c'){ const n=parseInt(t.value,10); if(Number.isInteger(n) && n>=0){ l.c=n; t.classList.toggle('bad', L().lines.filter(x=>x.c===n).length>1); } else t.classList.add('bad'); }
      if(k==='l') l.l=t.value;
      if(t.dataset.tnum){ const [ti,k2]=t.dataset.tnum.split(':').map(Number), terms=termsOf(L().lines[ti].f,new Set(L().lines.map(x=>x.c)))||[];
        if(terms[k2]){ terms[k2].num=t.value.trim()==='' ? 0 : parseFloat(t.value); setTerms(ti,terms); } lbChanged(false); return; }
      if(k==='f'){ l.f=t.value; const er=t.parentNode.querySelector('.lb-ferr'); if(er) er.textContent = l.f ? formulaError(l.f, new Set(L().lines.map(x=>x.c)), l.c) : ''; }
      lbChanged(false);
    });
    const optToggle=t=>{ const [k,i]=t.dataset.opt.split(':'), l=L().lines[+i]; if(t.checked) l[k]=true; else delete l[k]; lbChanged(true); };
    const fltToggle=t=>{
      const [sc,i,k]=t.dataset.flt.split(':'), id=+t.value;
      const o = sc==='l' ? L().lines[+i] : L().pages[+i];
      const key = sc==='l' ? 'lf' : 'f';
      if(sc==='p' && !o.f){ o.f=pageF(o); delete o.locs; }
      o[key]=o[key]||{}; o[key][k]=(o[key][k]||[]).filter(x=>x!==id); if(t.checked) o[key][k].push(id);
      if(!o[key][k].length) delete o[key][k];
      lbChanged(true);
    };
    LN.addEventListener('change',e=>{
      const t=e.target;
      if(t.dataset.flt){ fltToggle(t); return; }
      if(t.dataset.opt){ optToggle(t); return; }
      if(t.dataset.sagg!==undefined){ const l=L().lines[+t.dataset.sagg]; if(t.value) l.agg=t.value; else delete l.agg; lbChanged(true); return; }
      if(t.dataset.mopt!==undefined){ L().lines[+t.dataset.mopt].m=t.value; lbChanged(true); return; }
      if(t.dataset.fmt!==undefined){ const l=L().lines[+t.dataset.fmt]; if(t.value) l.fmt=t.value; else delete l.fmt; lbChanged(true); return; }
      if(t.dataset.k==='t'){ const l=L().lines[+t.dataset.i]; l.t=t.value; if(l.t==='assets' && !l.m) l.m='end'; if((l.t==='detail'||l.t==='roa'||l.t==='stat'||l.t==='assets'||l.t==='bal') && !l.a) l.a=[]; if((l.t==='total'||l.t==='calc'||l.t==='roa'||l.t==='growth'||l.t==='ttm') && l.f===undefined) l.f=''; lbChanged(true); return; }
      if(t.dataset.popdim){ const [i,j]=t.dataset.popdim.split(':').map(Number), a=L().lines[i].a[j]; a[1]=t.value; a[2]=null; lbChanged(true); return; }
      if(t.dataset.popval){ const [i,j]=t.dataset.popval.split(':').map(Number), a=L().lines[i].a[j]; a[2]= t.value==='' ? null : +t.value; lbChanged(true); return; }
      if(t.dataset.top || t.dataset.tref){
        const [i,k]=(t.dataset.top||t.dataset.tref).split(':').map(Number), lines=L().lines, l=lines[i];
        const terms=termsOf(l.f,new Set(lines.map(x=>x.c)))||[], tm=terms[k]; if(!tm) return;
        if(t.dataset.top) tm.op=t.value;
        else if(t.value==='#'){ delete tm.ref; tm.num=0; } else { tm.ref=+t.value; delete tm.num; }
        setTerms(i,terms); lbChanged(true); return; }
      if(t.dataset.popmove && t.value!==''){ const [i,j]=t.dataset.popmove.split(':').map(Number), k=+t.value;
        const a=L().lines[i].a.splice(j,1)[0]; L().lines[k].a=L().lines[k].a||[]; L().lines[k].a.push(a); LB.chip=null; LB.sel=k;
        lbToast('Moved '+a[0]+' to “'+(L().lines[k].l||L().lines[k].c)+'”.'); lbChanged(true); }
    });
    LN.addEventListener('click',e=>{
      const t=e.target.closest('button,[data-chip],[data-card]'); if(!t) return;
      const lines=L().lines;
      if(t.dataset.start==='pivot'){ closeBuilder(true); openPivotBuilder('new'); return; }
      if(t.dataset.start){
        const k=t.dataset.start; let tp, nm='';
        if(k==='blank') tp={lines:[{c:1,l:'',t:'heading',i:0},{c:2,l:'',t:'detail',i:1,a:[]}], pages:[]};
        else if(k.indexOf('r:')===0){ const key=k.slice(2); tp={lines:layoutFromIS(), pages:[]}; nm=((PRESETS.find(p=>p[0]===key)||[])[1]||'Report')+' (copy)';
          state.cols=buildPreset(key, state.asOf); applyColumns(); }
        else if(k.indexOf('d:')===0){ const d=defaultLayout(k); tp=JSON.parse(JSON.stringify(defaultLayoutResolved(k))); nm=d.name+' (copy)';
          state.cols=buildPreset(d.cols || 'layout:'+k, state.asOf); applyColumns(); }
        else { const r=layoutById(k.slice(2)); tp=JSON.parse(JSON.stringify(r.def.layout)); nm=r.name+' (copy)';
          if(r.def.cols){ state.cols=fromTemplate(r.def.cols, state.asOf); applyColumns(); } }
        LDRAFT.layout.lines=tp.lines; LDRAFT.layout.pages=tp.pages||[];
        if(nm && !LDRAFT.name.trim()){ LDRAFT.name=nm; $('lbName').value=nm; }
        lbChanged(true); return; }
      if(t.dataset.tadd){ const i=+t.dataset.tadd, l=lines[i], codes=new Set(lines.map(x=>x.c)), terms=termsOf(l.f,codes)||[];
        const first=lineOptions(lines,l.c)[0]; terms.push(first ? {op:'+', ref:first.c} : {op:'+', num:0}); setTerms(i,terms); lbChanged(true); return; }
      if(t.dataset.tdel){ const [i,k]=t.dataset.tdel.split(':').map(Number), l=lines[i], terms=termsOf(l.f,new Set(lines.map(x=>x.c)))||[];
        terms.splice(k,1); if(terms[0] && terms[0].op!=='-') terms[0].op='+'; setTerms(i,terms); lbChanged(true); return; }
      if(t.dataset.ind){ const l=lines[+t.dataset.i]; l.i=Math.max(0,Math.min(6,(l.i||0)+(+t.dataset.ind))); lbChanged(true); return; }
      if(t.dataset.ins!==undefined){ const i=+t.dataset.ins, prev=lines[i];
        lines.splice(i+1,0,{c:nextCode(), l:'', t:'detail', i:prev?prev.i||0:0, a:[]}); LB.sel=i+1; LB.chip=null; lbChanged(true);
        setTimeout(()=>{ const x=LN.querySelector('[data-card="'+(i+1)+'"] .lb-label'); if(x){ x.focus(); x.scrollIntoView({block:'nearest',behavior:'smooth'}); } },0); return; }
      if(t.dataset.del!==undefined){ const i=+t.dataset.del, l=lines[i];
        if((l.a||[]).length && !confirm('Delete “'+(l.l||l.c)+'” and the '+l.a.length+' account(s) on it?')) return;
        lines.splice(i,1); LB.sel=-1; LB.chip=null; lbChanged(true); return; }
      if(t.dataset.add!==undefined){ LB.sel=+t.dataset.add; LB.chip=null; lbRender(); $('lbQ').focus(); return; }
      if(t.dataset.cx){ const [i,j]=t.dataset.cx.split(':').map(Number); const a=lines[i].a.splice(j,1)[0]; LB.chip=null; lbToast('Removed '+a[0]+'.'); lbChanged(true); return; }
      if(t.dataset.popdone){ LB.chip=null; lbRender(); return; }
      if(t.dataset.hide!==undefined){ const l=lines[+t.dataset.hide]; if(l.h) delete l.h; else l.h=true; lbChanged(true); return; }
      if(t.dataset.lflt!==undefined){ const i=+t.dataset.lflt; LB.flt = LB.flt===i ? null : i; LB.sel=i; lbRender(); return; }
      if(t.dataset.chip){ LB.chip = LB.chip===t.dataset.chip ? null : t.dataset.chip; LB.sel=+t.dataset.chip.split(':')[0]; lbRender(); return; }
      if(t.dataset.card!==undefined && !e.target.closest('input,select,.lb-pop')){ const i=+t.dataset.card; if(LB.sel!==i){ LB.sel=i; LB.chip=null; lbRender(); } }
    });
    LN.addEventListener('focusin',e=>{ const c=e.target.closest('[data-card]'); if(c && LB.sel!==+c.dataset.card){ LB.sel=+c.dataset.card;
      LN.querySelectorAll('.lb-card.sel').forEach(x=>x.classList.remove('sel')); c.classList.add('sel'); lbResults(); } });
    // drag and drop: lines by their grip, accounts between lines, accounts from the list onto a line
    let drag=null;
    const clear=()=>LN.querySelectorAll('.over,.over-top,.over-bot').forEach(x=>x.classList.remove('over','over-top','over-bot'));
    const start=(e,d)=>{ drag=d; e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain', d.num||'line'); }catch(_){} };
    LN.addEventListener('dragstart',e=>{
      const g=e.target.closest('[data-grip]'), c=e.target.closest('[data-chip]');
      if(g){ start(e,{type:'line', i:+g.dataset.grip}); const card=g.closest('.lb-card'); card.classList.add('dragging'); try{ e.dataTransfer.setDragImage(card,20,16); }catch(_){} }
      else if(c){ const [i,j]=c.dataset.chip.split(':').map(Number); start(e,{type:'chip', i, j}); }
    });
    RS.addEventListener('dragstart',e=>{ const li=e.target.closest('[data-acct]'); if(li) start(e,{type:'acct', num:li.dataset.acct}); });
    LN.addEventListener('dragover',e=>{
      if(!drag) return; const card=e.target.closest('.lb-card'); if(!card) return;
      const l=L().lines[+card.dataset.card];
      if(drag.type!=='line' && l.t!=='detail') return;
      e.preventDefault(); clear();
      if(drag.type==='line'){ const r=card.getBoundingClientRect(); card.classList.add(e.clientY<r.top+r.height/2 ? 'over-top' : 'over-bot'); }
      else card.classList.add('over');
    });
    LN.addEventListener('dragleave',e=>{ const card=e.target.closest('.lb-card'); if(card && !card.contains(e.relatedTarget)) card.classList.remove('over','over-top','over-bot'); });
    LN.addEventListener('drop',e=>{
      const card=e.target.closest('.lb-card'); if(!drag || !card) return; e.preventDefault();
      const k=+card.dataset.card, lines=L().lines;
      if(drag.type==='line'){
        const r=card.getBoundingClientRect(), after=e.clientY>=r.top+r.height/2;
        const [ln]=lines.splice(drag.i,1); let to=k+(after?1:0); if(drag.i<to) to--; lines.splice(to,0,ln); LB.sel=to; LB.chip=null; lbChanged(true);
      } else if(drag.type==='chip'){
        if(k!==drag.i){ const a=lines[drag.i].a.splice(drag.j,1)[0]; lines[k].a=lines[k].a||[]; lines[k].a.push(a); LB.sel=k; LB.chip=null;
          lbToast('Moved '+a[0]+' to “'+(lines[k].l||lines[k].c)+'”.'); lbChanged(true); }
      } else if(drag.type==='acct') addAccount(k, drag.num);
      drag=null; clear();
    });
    document.addEventListener('dragend',()=>{ drag=null; clear(); LN.querySelectorAll('.dragging').forEach(x=>x.classList.remove('dragging')); });
    RS.addEventListener('click',e=>{ const li=e.target.closest('[data-acct]'); if(li) addAccount(LB.sel, li.dataset.acct); });
    RS.addEventListener('keydown',e=>{ if(e.key==='Enter'){ const li=e.target.closest('[data-acct]'); if(li) addAccount(LB.sel, li.dataset.acct); } });
    // pages
    PG.addEventListener('input',e=>{ const t=e.target; if(t.dataset.pk==='n'){ L().pages[+t.dataset.i].n=t.value; lbChanged(false); } });
    PG.addEventListener('change',e=>{ const t=e.target; if(t.dataset.flt) fltToggle(t); });
    PG.addEventListener('click',e=>{ const t=e.target.closest('button'); if(!t) return; const P=L().pages;
      if(t.id==='lbAddPage'){ P.push({n:'Page '+(P.length+1), f:{}}); lbChanged(true); return; }
      if(t.dataset.pdel!==undefined){ P.splice(+t.dataset.pdel,1); if(state.page>=P.length) state.page=0; lbChanged(true); return; }
      if(t.dataset.pup!==undefined){ const i=+t.dataset.pup; [P[i-1],P[i]]=[P[i],P[i-1]]; lbChanged(true); } });
  }
  function openBuilder(id, seedKey){
    lbEnsure();
    const r = id!=null ? layoutById(id) : null;
    const legacy = (!r && id!=null) ? SAVED.find(x=>x.id===+id && x.def && x.def.kind!=='layout') : null;
    LB={tab:'lines', sel:-1, chip:null, flt:null, q:'',
        prev: r ? null : {preset:state.preset, kind:state.kind, layoutId:state.layoutId, cols:state.cols}};
    LDRAFT={ id: r ? r.id : legacy ? legacy.id : 'new', name: r ? r.name : legacy ? legacy.name : '', dirty:false,
             canDelete: r ? !!r.canDelete : legacy ? !!legacy.canDelete : false, legacy: !!legacy, bsOnly: !!(legacy && legacy.def.kind==='bs'),
             layout: r ? JSON.parse(JSON.stringify(r.def.layout)) : (legacy && legacy.def.kind!=='bs') ? {lines:layoutFromIS(), pages:[]} : {lines:[], pages:[]} };
    LDRAFT.layout.pages = LDRAFT.layout.pages || [];
    if(!r && seedKey==='is'){ LDRAFT.layout={lines:layoutFromIS(), pages:[]}; LDRAFT.name='Income Statement (copy)'; }
    else if(!r && seedKey){ const d=defaultLayout(seedKey); if(d){ LDRAFT.layout=JSON.parse(JSON.stringify(defaultLayoutResolved(seedKey))); LDRAFT.name=d.name+' (copy)'; } }
    $('lbName').value=LDRAFT.name; $('lbPub').checked=!!((r && r.def.pub) || (legacy && legacy.def.pub)); $('lbDel').hidden=!LDRAFT.canDelete; $('lbDirty').textContent=''; $('lbQ').value='';
    if(legacy && !LDRAFT.bsOnly){ state.kind='layout'; state.layoutId=legacy.id; state.preset='layout:'+legacy.id; state.page=0; applyColumns(); }
    else if(!r && !legacy){ const keepCols = seedKey && state.cols.length; state.kind='layout'; state.layoutId='new'; state.preset='layout:new'; state.page=0;
            if(!keepCols) state.cols=buildPreset('layout:new', state.asOf); resetExpansion(); applyColumns(); }
    $('lbSave').disabled=LDRAFT.bsOnly;
    lbRender();
    $('lb').hidden=false; document.body.classList.add('lb-on'); $('mBuilder').setAttribute('aria-pressed','true');
    requestAnimationFrame(()=>$('lb').classList.add('open'));
    if(!r) $('lbName').focus();
  }
  function closeBuilder(force){
    if(!LDRAFT) return;
    if(LDRAFT.dirty && !force && !confirm('Close without saving the changes to this layout?')) return;
    const prev=LB && LB.prev, wasNew=LDRAFT.id==='new' || (LDRAFT.legacy && !LDRAFT.bsOnly);
    LB_PEEK(false);
    $('lb').classList.remove('open'); document.body.classList.remove('lb-on'); $('mBuilder').setAttribute('aria-pressed','false');
    const cp=$('colPanel'); if(cp.closest('#lb')){ cp.hidden=true; $('colMenu').appendChild(cp); }
    setTimeout(()=>{ if(!LDRAFT) $('lb').hidden=true; },220);
    LDRAFT=null;
    if(wasNew && prev){ Object.assign(state,{preset:prev.preset, kind:prev.kind, layoutId:prev.layoutId, cols:prev.cols}); applyColumns(); }
    else { renderReportBar(); if(DATA && DATA.periods.length) renderAll(); }
  }
  function saveLayout(){
    const name=$('lbName').value.trim().replace(/\s+/g,' ');
    if(!name){ lbToast('Give the layout a name.'); $('lbName').focus(); return; }
    if(!LDRAFT.layout.lines.length){ lbToast('Add at least one line.'); return; }
    const issues=lbIssues();
    if(issues.length && !confirm(issues.length+' thing(s) to check are listed at the top of the builder. Save anyway?')) return;
    $('lbSave').disabled=true;
    try{
      const cols = state.layoutId===LDRAFT.id && state.cols.length ? toTemplate(state.cols, state.asOf) : undefined;
      const params={name, def:JSON.stringify({kind:'layout', layout:LDRAFT.layout, cols, pub:$('lbPub').checked})};
      if(LDRAFT.id!=='new') params.id=LDRAFT.id;
      let res=post('savereport', params);
      if(res.ok===false){ if(!confirm(res.message+' Replace it with this layout?')) return; params.overwrite='T'; res=post('savereport', params); }
      SAVED=res.reports;
      Object.assign(LDRAFT,{id:res.id, name, dirty:false, canDelete:true, legacy:false});
      if(LB) LB.prev=null;
      Object.assign(state,{layoutId:res.id, preset:'layout:'+res.id, kind:'layout'});
      $('lbDirty').textContent='Saved'; $('lbDel').hidden=false;
      renderReportBar(); if(DATA && DATA.periods.length) renderAll(); status('Saved the layout “'+name+'”.');
    } catch(e){ lbToast(e.message); }
    finally{ $('lbSave').disabled=false; }
  }
  function deleteLayout(){
    const r=SAVED.find(x=>x.id===LDRAFT.id); if(!r) return;
    if(!confirm('Delete the report “'+r.name+'”? This removes it for everyone.')) return;
    try{
      const res=post('deletereport', {id:r.id}); SAVED=res.reports;
      LDRAFT.dirty=false; LB.prev=null; closeBuilder(true);
      Object.assign(state,{preset:'monthend', kind:'is', layoutId:null}); state.cols=buildPreset('monthend', state.asOf);
      resetExpansion(); applyColumns();
      status('Deleted the report “'+r.name+'”.');
    } catch(e){ lbToast(e.message); }
  }

  // ---------- settings: dark mode ----------
  const LOGO_DARK = "data:image/png;base64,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";       // white lettering and the red wave, transparent: for black grounds
  function applyTheme(dark){
    document.documentElement.classList.toggle('dark', !!dark); const t=$('darkTog'); if(t) t.checked=!!dark;
    const lg=document.getElementById('logo'); if(!lg) return;
    if(!lg.dataset.light) lg.dataset.light=lg.getAttribute('src')||'';
    lg.src = dark ? LOGO_DARK : lg.dataset.light;
    if(dark) lg.hidden=false;          // built in, so it shows even when the File Cabinet logo is missing
  }

  function renderAll(){
    document.body.classList.toggle('bs', isBS());
    document.body.classList.toggle('kpi', isTx());                  // the KPI report: its CPM / % of Revenue switch shows
    if(isBS()) document.body.classList.remove('layout');
    syncStepper();
    if(isBS()){ $('graphWrap').hidden=true; return renderAllBS(); }
    document.body.classList.toggle('layout', isLayout());
    document.body.classList.toggle('pivot', isPivot());
    if(isPivot()){ renderPivotReport(); return; }
    $('stmt').classList.remove('uniform-pv');
    const C=compute(), K=project(C);
    LAST={C, K};
    $('subtitle').textContent=subtitle();
    if(isLayout()){
      $('readout').innerHTML=''; $('exclWrap').hidden=true; $('acctNote').hidden=true; $('reviewWrap').hidden=true;
      renderStmt(C,K); renderGraph(C,K); return;
    }
    renderReadout(C,K); renderStmt(C,K); renderExcluded(K); renderGraph(C,K);
    const an=$('acctNote'); an.classList.remove('warn');
    an.hidden = !state.showAll;
    an.textContent = CH.list.length
      ? 'Every account on the report, nested as it is in NetSuite, including accounts with no balance. Accounts that aren\'t on the report are listed at the bottom.'
      : 'The chart of accounts could not be read'+(META.chartError ? ' ('+META.chartError+')' : '')+', so only accounts with activity are shown.';
    if(state.mode==='analyze'){ $('reviewWrap').hidden=false; renderReviewBar(); runReview(); }
    else $('reviewWrap').hidden=true;
  }


  // ---------- Excel ----------
  // One statement as an Excel sheet. `heading` names the profit center scope of the sheet.
  function statementSheet(C, K, name, heading){
    const rows=statementRows(C,K,true).concat(isLayout() ? [] : bottomRows(C,K));
    if(isT()){
      const {ms,cols}=tpose(rows,K), sh=[];
      sh.push([{v:curLayoutName()+' — '+heading,s:'title'}]); sh.push([{v:subtitle(),s:'muted'}]);
      const fs0=filterSummary(); sh.push([{v:fs0?('Filters — '+fs0):'No dimension filters applied',s:'muted'}]);
      sh.push([{v:'Generated '+new Date().toLocaleString(),s:'muted'}]); sh.push([]);
      const hr0=sh.length;
      sh.push([{v:'',s:'bold'}].concat(ms.map(m=>({v:m.label,s:'head'}))));
      cols.forEach(({r,i})=>{ const line=[{v:'    '.repeat(r.nestDepth||0)+r.label,s:'bold'}];
        ms.forEach(m=>{ const v=m.vals[i];
          if(v===null || v===undefined || isNaN(v)) line.push(null);
          else if(m.kind==='ratio2') line.push({v, s:'pct2'});
          else if(m.kind==='num2') line.push({v, s:'num2'});
          else if(m.kind==='ratio' || r.kind==='pchg') line.push({v, s:'pct'});
          else if(m.kind==='miles') line.push({v:Math.round(v), s:'amt'});
          else if(m.kind==='rate') line.push({v:Math.round(v*1000)/1000, s:'cpm'});
          else line.push({v:Math.round(v*100)/100, s:'amt'}); });
        sh.push(line);
        if(tOpenRow(r)) tMetric(ms,r,i).forEach(([lab,cells])=>sh.push([{v:'    '.repeat((r.nestDepth||0)+1)+lab,s:'muted'}].concat(cells.map(c=>c.n===null ? null : {v: c.s==='cpm' ? Math.round(c.n*1000)/1000 : c.s==='pct' ? c.n : Math.round(c.n*100)/100, s:c.s})))); });
      return {name, rows:sh, freeze:{cols:1, rows:hr0+1}, widths:[24].concat(ms.map(()=>20))};
    }
    const sheet=[], merges=[];
    sheet.push([{v:(isLayout() ? curLayoutName() : 'Statement of income')+' — '+heading,s:'title'}]);
    sheet.push([{v:subtitle(),s:'muted'}]);
    const fs=filterSummary(); sheet.push([{v:(fs?('Filters — '+fs):'No dimension filters applied')
      + (rollupOn() ? ' · Collapsed to parent accounts' : ''),s:'muted'}]);
    sheet.push([{v:'Generated '+new Date().toLocaleString(),s:'muted'}]);
    sheet.push([]);
    const hr=sheet.length;
    const noC=lNoCpm();
    const XCS=xcolLabels(), per=noC ? 1 : 2+XCS.length;
    if(noC){ sheet.push([{v:'',s:'bold'}].concat(K.R.map(r=>({v:'   '.repeat(r.nestDepth||0)+r.label,s:'head'})))); }
    else {
      sheet.push([null].concat(...K.R.map(r=>[{v:'   '.repeat(r.nestDepth||0)+colName(r.label),s:'head'},null].concat(XCS.map(()=>null)))));
      K.R.forEach((_,i)=>merges.push({r1:hr,c1:1+i*per,r2:hr,c2:per+i*per}));
      sheet.push([{v:'Account',s:'bold'}].concat(...K.R.map(r=>[{v:r.sub[0],s:'cbold'},{v:r.sub[1]||null,s:'cbold'}].concat(XCS.map(x=>({v:x,s:'cbold'}))))));
    }
    rows.forEach(row=>{
      const bold = !['det','ldet','plain','blank'].includes(row.kind);
      const tree = !row.lay && (row.kind==='det' || row.kind==='par');
      const label = row.lay ? '    '.repeat(row.depth||0)+(row.num ? row.num+'  ' : '')+row.label : tree ? '    '.repeat((row.depth||0)+1)+row.num+'  '+row.label : row.label;
      const line=[{v:label,s:bold?'bold':'default'}];
      K.R.forEach((r,i)=>{
        const v=row.vals[i], c=row.cpms[i];
        const xv = XCS.map((_,k)=>{ const x=row.xs && row.xs[k] ? row.xs[k][i] : null; if(x===null || x===undefined || isNaN(x)) return null;
          const f=row.xf && row.xf[k]; return f==='usd' ? {v:Math.round(x*100)/100, s:'amt'} : f==='num' ? {v:Math.round(x), s:'amt'} : {v:x, s:'pct'}; });
        const at=line.length;
        if(v===null || v===undefined || isNaN(v)){ if(noC) line.push(null); else line.push(null,null); xv.forEach(x=>line.push(x)); return; }
        if(row.kind==='ratio2' && r.kind!=='pchg') { if(noC) line.push({v, s:'pct2'}); else line.push({v, s:'pct2'}, null); }
        else if(row.kind==='ratio' || r.kind==='pchg') { if(noC) line.push({v, s:'pct'}); else line.push({v, s:'pct'}, null); }
        else if(row.kind==='num2') { if(noC) line.push({v:Math.round(v*100)/100, s:'num2'}); else line.push({v:Math.round(v*100)/100, s:'num2'}, null); }
        else if(row.kind==='rate') { if(noC) line.push({v:Math.round(v*1000)/1000, s:'cpm'}); else line.push({v:Math.round(v*1000)/1000, s:'cpm'}, null); }
        else if(row.kind==='miles') { if(noC) line.push({v:Math.round(v), s:'amt'}); else line.push({v:Math.round(v), s:'amtBold'}, null); }
        else if(noC) line.push({v:Math.round(v*100)/100, s:bold?'amtBold':'amt'});
        else line.push({v:Math.round(v*100)/100, s:bold?'amtBold':'amt'}, c!==null?{v:c, s:bold?'cpmBold':'cpm'}:null);
        if(line.length===at+2) xv.forEach(x=>line.push(x));           // the extra columns follow the amount and CPM
      });
      sheet.push(line);
    });
    return {name, rows:sheet, merges, freeze:{cols:1, rows:hr+(noC?1:2)}, widths:[46].concat(...K.R.map(()=>noC?[14]:[14,10].concat(XCS.map(()=>16))))};
  }

  function exportXlsx(book){
    if(isBS()) return exportBsXlsx();
    if(isPivot()) return exportPivotXlsx();
    const C=compute(), K=project(C);
    const sheets=[];
    if(book){
      const used=new Set();
      const uniq=n=>{ let b=n.replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,31), x=b, i=2;
                      while(used.has(x.toLowerCase())){ const sfx=' ('+(i++)+')'; x=b.slice(0,31-sfx.length)+sfx; }
                      used.add(x.toLowerCase()); return x; };
      bookSections().forEach(sec=>{ const c=compute(sec.restrict, sec.page); sheets.push(statementSheet(c, project(c), uniq(sec.sheet), sec.title)); });
    } else {
      const first=statementSheet(C,K,isLayout() ? layoutPageName(state.page||0).slice(0,31).replace(/[\\\/\?\*\[\]:]/g,' ') : 'Income statement',caption());
      const X = isLayout() ? [] : notOnReportList();
      if(X.length){
        first.rows.push([]);
        first.rows.push([{v:'Accounts not on Report — net debit / (credit) for the selected periods',s:'bold'}]);
        X.forEach(x=>{ const p=x.amounts ? K.vec(x.amounts) : null;
          first.rows.push([{v:'    '+x.num+'  '+x.name+'  ['+x.reason+']'}]
            .concat(...K.R.map((r,i)=>[(!p || p.v[i]===null) ? null : {v:p.v[i], s: r.kind==='pchg'?'pct':'amt'}, null]))); });
      }
      sheets.push(first);
    }
    if(isLayout()){          // a built report: one sheet per page, nothing else
      download(new Blob([XLSX.build(withGraph(sheets))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), fileName()+'.xlsx');
      status('Excel workbook with '+sheets.length+' page'+(sheets.length===1?'':'s')+' downloaded.');
      return;
    }
    const pc=pcTable(C,K).sort((a,b)=>b.rev-a.rev);
    const hl = K.head>=0 ? K.R[K.head].label : '';
    const pcSheet=[[{v:'By profit center — '+hl+' — '+subtitle(),s:'bold'}],[], PCCOLS.map(([,l])=>({v:l,s:'bold'}))];
    pc.forEach(r=>pcSheet.push([r.pc,r.grp,{v:r.rev,s:'amt'},{v:r.exp,s:'amt'},{v:r.noi,s:'amt'},
      r.rev?{v:r.or,s:'pct2'}:null,{v:Math.round(r.mi),s:'amt'},r.mi?{v:r.rcpm,s:'cpm'}:null,r.mi?{v:r.ccpm,s:'cpm'}:null]));
    sheets.push({name: book ? 'Summary by profit center' : 'By profit center', rows:pcSheet, freeze:{rows:3},
                 widths:[24,20,14,16,18,12,12,13,12]});
    download(new Blob([XLSX.build(withGraph(sheets))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),
             fileName()+(book?'_by_profit_center':'')+'.xlsx');
    status(book ? ('Excel workbook with '+(sheets.length-1)+' statements downloaded.') : '');
  }

  // Sections for the profit center book: consolidated first, then the profit center tree in order —
  // a parent with members gets a rollup section, followed by a section for each member.
  // Only profit centers selected and carrying activity in the current view are included.
  function bookSections(){
    if(isLayout()){ const L=curLayout(), P=(L && L.pages && L.pages.length) ? L.pages : [{n:'All locations'}];
      return P.map((p,i)=>({title:p.n, sheet:p.n, page:i, restrict:null})); }
    const C=compute();
    const live=new Set(C.pcOn);
    Object.keys(C.pcMiles).forEach(c=>{ if(C.pcMiles[c].some(v=>v>0)) live.add(+c); });
    const out=[{title:'Consolidated', sheet:'Consolidated', restrict:null}];
    treeOrder(META.classes).forEach(({x})=>{
      const fam=descendants(CLS,x.id).filter(id=>live.has(id));
      if(!fam.length) return;
      const hasMembers = fam.some(id=>id!==x.id);
      out.push({title: x.name + (hasMembers?' — all profit centers':''),
                sheet: x.name, restrict:new Set(hasMembers?fam:[x.id]), rollup:hasMembers});
    });
    if(live.has(0)) out.push({title:'No profit center', sheet:'No profit center', restrict:new Set([0])});
    return out;
  }
  function caption(){
    if(isLayout()) return layoutPageName(state.page||0);
    const p=state.pcs, n=allIds(FILTERS.find(f=>f.key==='pcs')).length;
    return p.size===n ? 'All profit centers' : p.size<=3 ? [...p].map(i=>i? (CLS[i]?CLS[i].name:'#'+i) : 'No profit center').join(' · ') : p.size+' profit centers';
  }

  // ---------- PDF ----------
  function pdfSection(C, K, title){
    const rows=statementRows(C,K,true).concat(isLayout() ? [] : bottomRows(C,K));
    if(isT()){
      const {ms,cols}=tpose(rows,K), PER=perPdfPage(ms.length, portraitPdf()?4:5), groups=[];
      for(let s0=0;s0<ms.length;s0+=PER) groups.push(ms.slice(s0,s0+PER));
      return { title, chunks: groups.map((mm,ci)=>({
        part: groups.length>1 ? ('Part '+(ci+1)+' of '+groups.length) : '',
        cols: mm.map(m=>m.label), heads: mm.map(m=>({label:m.label, a:'', m:''})),
        rows: cols.flatMap(({r,i})=>[{ kind:'det', label:'    '.repeat(r.nestDepth||0)+r.label, pad:'3',
          cells: mm.map(m=>{ const [a,,neg]=cellText(m.kind, r, m.vals[i], m.cpms[i]); return {a, m:'', neg}; }) }]
          .concat(tOpenRow(r) ? tMetric(mm,r,i).map(([lab,cells])=>({ kind:'det', label:'    '.repeat((r.nestDepth||0)+1)+lab, pad:'3', cells: cells.map(c=>({a:c.t, m:'', neg:false})) })) : []))
      })) };
    }
    const XCS=xcolLabels();
    const PER_PAGE=perPdfPage(K.NC, PDF_FIT ? (portraitPdf() ? (lNoCpm()?10:(XCS.length>1?4:XCS.length?6:9)) : (lNoCpm()?16:(XCS.length>1?8:XCS.length?10:14))) : portraitPdf() ? (lNoCpm()?8:(XCS.length>1?3:XCS.length?4:5)) : (lNoCpm()?12:(XCS.length>1?4:XCS.length?5:7))), chunks=[];       // Fit to page: more columns across, the type shrinks to suit
    for(let s=0;s<K.NC;s+=PER_PAGE) chunks.push(K.R.map((r,i)=>({r,i})).slice(s,s+PER_PAGE));
    return { title, chunks: chunks.map((cols,ci)=>({
      part: chunks.length>1 ? ('Part '+(ci+1)+' of '+chunks.length) : '',
      cols: cols.map(c=>c.r.label), xn: XCS.length,
      heads: cols.map(c=>({label:'  '.repeat(c.r.nestDepth||0)+colName(c.r.label), a:lNoCpm()?'':c.r.sub[0], m:lNoCpm()?'':(c.r.sub[1]||''), x1:XCS[0]||'', x2:XCS[1]||''})),
      rows: rows.map(row=>({
        kind: bigHeads() ? 'tot' : row.kind==='miles' ? 'plain' : ({lhead:'sec', ldet:'det', blank:'plain', calc:'ratio', ratio2:'ratio', num2:'ratio', rate:'det'}[row.kind] || row.kind),     // the KPI report: one look for every line
        label: row.lay ? ((row.num ? row.num+'  ' : '')+row.label) : (row.kind==='det'||row.kind==='par') ? (row.num+'  '+row.label) : row.label,
        pad: String(row.lay ? 3+(row.depth||0)*9 : (row.kind==='det'||row.kind==='par') ? 10+(row.depth||0)*9 : 3),
        cells: cols.map(({r,i})=>{ if(row.kind==='lhead'||row.kind==='blank') return {a:'', m:'', neg:false};
          const [a,m,neg]=cellText(row.kind, r, row.vals[i], row.cpms[i]); return {a, m:lNoCpm()?'':m, x1:XCS.length>0 ? xText(row,i,0) : '', x2:XCS.length>1 ? xText(row,i,1) : '', neg}; })
      }))
    })) };
  }

  function exportPdf(book){
    if(isBS()) return exportBsPdf();
    if(isPivot()) return exportPivotPdf();
    const sections = book
      ? bookSections().map(sec=>{ const c=compute(sec.restrict, sec.page); return pdfSection(c, project(c), sec.title); })
      : (()=>{ const c=compute(); return [pdfSection(c, project(c), caption())]; })();
    if(sections.length===1 && (sections[0].title==='All locations' || sections[0].title==='All profit centers')) sections[0].title='';       // a single page needs no "all ..." caption
    const doc = { orient:PDF_ORIENT, fit:PDF_FIT, fileName:fileName()+(book && !isLayout() ?'_by_profit_center':''), title:isLayout() ? curLayoutName() : 'Statement of income', single: isLayout() && (isT() || lNoCpm()), graph: EXPORT_GRAPH ? {uri:EXPORT_GRAPH.uri, w:EXPORT_GRAPH.w, h:EXPORT_GRAPH.h} : undefined,   // no empty per-mile column on reports that have none
      
                  note: '', sections };
    $('exportBtn').disabled=true;
    status(book ? ('Rendering '+sections.length+' page'+(sections.length===1?'':'s')+'…') : 'Rendering PDF…');
    try{
      const res = fetch(ENDPOINT + (ENDPOINT.indexOf('?')>=0?'&':'?') + 'action=pdf', {
        method:'POST', credentials:'same-origin',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({payload:JSON.stringify(doc)}).toString()
      });
      const type = res.headers.get('Content-Type')||'';
      if(type.indexOf('pdf')<0){ const t=res.text(); let m='PDF rendering failed.'; try{ m=JSON.parse(t).message||m; }catch(x){} throw new Error(m); }
      download(res.blob(), doc.fileName+'.pdf');
      if(res.headers.get('X-Graph-Skipped')) status('PDF downloaded without the graph: saving its picture needs permission to create a file in the File Cabinet. The Excel export can still carry the graph.', true);
      else status(book ? ('PDF with '+sections.length+' page'+(sections.length===1?'':'s')+' downloaded.') : '');
    } catch(err){ status(err.message,true); }
    finally{ $('exportBtn').disabled=false; }
  }

  function fileName(){
    const p=PER[state.asOf];
    const key = state.preset==='custom' ? 'Custom' : state.preset.indexOf('saved:')===0 ? presetLabel().replace(/[^A-Za-z0-9]+/g,'_') : state.preset;
    if(isBS()) return 'Balance_Sheet'+(state.preset==='bs' ? '' : '_'+key)+(p?'_'+p.name.replace(/\s+/g,''):'');
    if(isLayout()) return curLayoutName().replace(/[^A-Za-z0-9]+/g,'_').replace(/^_|_$/g,'')+(p?'_'+p.name.replace(/\s+/g,''):'');
    return 'Income_Statement_'+key+(p?'_'+p.name.replace(/\s+/g,''):'');
  }

  function download(blob,name){ HOST.download(blob,name); }

  // ---------- events ----------
  const filterClick = e=>{
    const tog=e.target.closest('.dd>button');
    if(tog){
      const dd=tog.parentElement, was=dd.dataset.open==='true';
      closeAll();
      if(!was){
        const f=FILTERS[+dd.dataset.f];
        dd.dataset.open='true'; dd.querySelector('.panel').hidden=false; tog.setAttribute('aria-expanded','true');
        openSnapshot = {key:f.key, val:[...state[f.key]].sort().join(',')};
      }
      return;
    }
    const all=e.target.closest('[data-all]'), none=e.target.closest('[data-none]');
    if(!all && !none) return;
    const fi=+(all?all.dataset.all:none.dataset.none), f=FILTERS[fi];
    state[f.key] = all ? new Set(allIds(f)) : new Set();
    rerenderPanel(fi);
  };
  const filterChange = e=>{
    const inp=e.target.closest('input[type=checkbox]'); if(!inp) return;
    if(inp.dataset.year !== undefined){
      const fi=+inp.dataset.f, f=FILTERS[fi], sel=state[f.key], yid=+inp.dataset.year;
      const months = META.periods.filter(p=>p.year===yid).map(p=>p.id);
      const allOn = months.every(id=>sel.has(id));
      if(allOn) months.forEach(id=>sel.delete(id));
      else if(new Set([...sel, ...months]).size > META.maxPeriods){
        state[f.key] = new Set(months);
        status('That would pass '+META.maxPeriods+' periods, so the year replaced your other selections.');
      } else months.forEach(id=>sel.add(id));
      rerenderPanel(fi); return;
    }
    if(inp.dataset.g !== undefined){                // a profit center group: every profit center under it goes on or off
      const fi=+inp.dataset.f, f=FILTERS[fi], sel=state[f.key], o=f.options().find(x=>x.virt && String(x.id)===inp.dataset.g);
      if(o) o.members.forEach(id=>{ if(inp.checked) sel.add(id); else sel.delete(id); });
      rerenderPanel(fi); return;
    }
    const fi=+inp.dataset.f, f=FILTERS[fi], v=+inp.dataset.v, sel=state[f.key];
    const ids = f.cascade ? descendants(SUB, v) : [v];
    ids.forEach(id=>{ if(inp.checked) sel.add(id); else sel.delete(id); });
    rerenderPanel(fi);
  };
  ['filters','subsHost'].forEach(id=>{ $(id).addEventListener('click',filterClick); $(id).addEventListener('change',filterChange); });
  function rerenderPanel(fi){
    const f=FILTERS[fi];
    renderFilters(); markPartial();
    const dd=document.querySelector('.dd[data-f="'+fi+'"]');
    dd.dataset.open='true'; dd.querySelector('.panel').hidden=false; dd.querySelector('button').setAttribute('aria-expanded','true');
    if(!f.server) renderAll();
  }
  document.addEventListener('click',e=>{
    const rb=e.target.closest('#resetFilters');
    if(rb){ if(rb.disabled) return;
      const sf=FILTERS.find(f=>f.key==='subs'), subsChanged = !!sf && state.subs.size!==allIds(sf).length;      // the subsidiaries come from the server, so changing them reloads the figures
      FILTERS.forEach(f=>{ if(f!=='sep') state[f.key]=new Set(allIds(f)); });
      state.sens='normal'; syncSens();
      openSnapshot=null; closeAll(); renderFilters(); if(subsChanged) loadData(); else renderAll(); status('Filters reset to All.'); return; }
    if(!e.target.closest('.dd')) closeAll();
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeAll(); });
  $('stmtBody').addEventListener('click',e=>{
    const fi=e.target.closest('button.fi');
    if(fi){ openFlag(CELLFLAGS[fi.dataset.fk], fi); return; }
    const td=state.mode!=='view' ? e.target.closest('td.dr, td.drm, td.dn') : null;
    if(td && isBS()){ openBsDrill(+td.dataset.ri, +td.dataset.c); return; }
    if(td){
      const ri=+td.dataset.ri, dn=td.classList.contains('dn');
      openDrill(ri, dn ? LAST.K.head : +td.dataset.c, td.classList.contains('drm') ? 'miles' : 'gl');
      return;
    } const b=e.target.closest('button[data-g]'); if(!b || state.mode!=='analyze') return; open[+b.dataset.g]=!open[+b.dataset.g]; renderAll(); });
  const menuOpen = on => {
    $('exportPanel').hidden=!on; $('exportBtn').setAttribute('aria-expanded', String(on));
    if(on){          // the graph can only go along when it is showing (Analyze, Show graph)
      const can = graphOn(), cb=$('expGraph');
      cb.disabled=!can; $('expGraphWrap').classList.toggle('off', !can);
      cb.checked = can && state.expGraph===true;          // off until someone ticks it
      $('expGraphWrap').title = can ? 'Add the graph to the Excel workbook (its own sheet) or the first page of the PDF' : 'Turn on Show graph in Analyze to include it';
    }
  };
  $('exportBtn').addEventListener('click',e=>{ e.stopPropagation(); menuOpen($('exportPanel').hidden); });
  $('expGraph').addEventListener('change',e=>{ state.expGraph=e.target.checked; });
  try{ const o=localStorage.getItem('nts_is_pdf_orient'); if(o==='portrait'||o==='landscape') PDF_ORIENT=o; }catch(_){}
  try{ PDF_FIT = localStorage.getItem('nts_is_pdf_fit')==='1'; }catch(_){}
  // After PDF is picked: landscape or portrait, remembered for next time. Resolves true to go ahead, false if cancelled.
  function askPdfLayout(){
    return new Promise(res=>{
      const dlg=$('pdfDlg'), radios=[...document.querySelectorAll('input[name="pdfOrient"]')];
      radios.forEach(r=>{ r.checked = r.value===PDF_ORIENT; }); $('pdfFit').checked = PDF_FIT;
      dlg.hidden=false; $('pdfGo').focus();
      const done=ok=>{
        if(ok){ PDF_FIT = $('pdfFit').checked; try{ localStorage.setItem('nts_is_pdf_fit', PDF_FIT?'1':'0'); }catch(_){} const r=radios.find(x=>x.checked); PDF_ORIENT = r && r.value==='portrait' ? 'portrait' : 'landscape'; try{ localStorage.setItem('nts_is_pdf_orient', PDF_ORIENT); }catch(_){} }
        dlg.hidden=true; $('pdfGo').onclick=$('pdfCancel').onclick=dlg.onclick=null; document.removeEventListener('keydown', key); res(ok);
      };
      const key=e=>{ if(e.key==='Escape') done(false); else if(e.key==='Enter' && !e.target.closest('#pdfCancel')) done(true); };
      $('pdfGo').onclick=()=>done(true); $('pdfCancel').onclick=()=>done(false); dlg.onclick=e=>{ if(e.target===dlg) done(false); };
      document.addEventListener('keydown', key);
    });
  }
  $('exportPanel').addEventListener('click',e=>{
    const b=e.target.closest('button[data-x]'); if(!b) return;
    const wantGraph = b.dataset.x!=='schedule' && !isBS() && !$('expGraph').disabled && $('expGraph').checked;
    menuOpen(false);
    const x=b.dataset.x;
    if(x==='schedule'){ menuOpen(false); openSchedule(); return; }
    { const n=unresolvedFlagCount(); if(n>0 && !(warnUnresolved(n))) return; }       // unresolved flags: a warning before any export
    if(x==='pdf' && !(askPdfLayout())) return;
    EXPORT_GRAPH=null;
    if(wantGraph){ try{ EXPORT_GRAPH=graphPng(); } catch(err){ status(err.message,true); return; } }
    try{
      if(x==='xlsx-detail'){ exportDetailXlsx(); }
      else if(x==='xlsx'){ try{ exportXlsx(isLayout() && !isBS()); } catch(err){ status('Excel export failed: '+err.message,true); } }
      else exportPdf(isLayout() && !isBS());       // a built report exports every one of its pages
    } finally { setTimeout(()=>{ EXPORT_GRAPH=null; },0); }
  });
  document.addEventListener('click',e=>{ if(!e.target.closest('#exportMenu')) menuOpen(false); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') menuOpen(false); });

  // ---------- report bar ----------
  const presetKnown = v => !!v && (PRESETS.some(p=>p[0]===v) || (v.indexOf('layout:')===0 && !!(defaultLayout(v.slice(7)) || layoutById(v.slice(7)))) || (v.indexOf('saved:')===0 && !!savedById(v)));
  function setPreset(value){
    if(value==='custom') return;
    if(LDRAFT && !(value==='layout:'+LDRAFT.id)){ closeBuilder(false); if(LDRAFT){ renderReportBar(); return; } }
    state.preset=value; state.kind=kindOfPreset(state.preset);
    if(DASH){ try{ localStorage.setItem(DASH_KEY, value); }catch(e){} }      // the portlet remembers each person's choice
    if(isLayout()){ const k=state.preset.slice(7); state.layoutId = (k==='new' || k.indexOf('d:')===0) ? k : +k; state.page=0; }
    state.cols=buildPreset(state.preset, state.asOf);
    const r=savedById(state.preset); state.basedOn = r ? r.name : '';
    resetExpansion();
    applyColumns();
  }
  $('presetSel').addEventListener('change',e=>setPreset(e.target.value));
  $('rptBtn').addEventListener('click',e=>{ e.stopPropagation(); rptOpen($('rptPanel').hidden); });
  $('rptPanel').addEventListener('click',e=>{
    e.stopPropagation();
    const g=e.target.closest('.rpt-g'); if(g){ RPT_OPEN[g.dataset.g] = g.getAttribute('aria-expanded')!=='true'; buildReportPanel(); return; }
    const it=e.target.closest('.rpt-i'); if(!it) return;
    rptOpen(false); $('presetSel').value=it.dataset.k; setPreset(it.dataset.k);
  });
  document.addEventListener('click',e=>{ if(!$('rptPanel').hidden && !e.target.closest('#rptMenu')) rptOpen(false); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !$('rptPanel').hidden){ rptOpen(false); $('rptBtn').focus(); } });
  function setAsOf(id){
    const prev=state.asOf; state.asOf=+id; resetReview();
    const keepCols = state.preset==='custom' || (LDRAFT && state.layoutId===LDRAFT.id);    // columns being built roll with the month
    state.cols = keepCols ? fromTemplate(toTemplate(state.cols, prev), state.asOf) : buildPreset(state.preset, state.asOf);
    applyColumns();
  }
  $('asOfSel').addEventListener('change',e=>setAsOf(e.target.value));
  $('asBtn').addEventListener('click',e=>{ e.stopPropagation(); asOpen($('asPanel').hidden); });
  $('asPanel').addEventListener('click',e=>{
    e.stopPropagation();
    const g=e.target.closest('.rpt-g'); if(g){ AS_OPEN[g.dataset.y] = g.getAttribute('aria-expanded')!=='true'; asOfFill(); return; }
    const it=e.target.closest('.rpt-i'); if(!it) return;
    asOpen(false); setAsOf(it.dataset.id);
  });
  document.addEventListener('click',e=>{ if(!$('asPanel').hidden && !e.target.closest('#asOfMenu')) asOpen(false); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !$('asPanel').hidden){ asOpen(false); $('asBtn').focus(); } });
  $('stepIn').addEventListener('click',()=>stepLevel(1));
  try{ state.showAll = !DASH && localStorage.getItem('nts_is_showall')==='1'; }catch(e){}
  $('oldOR').checked=!!state.oldOR;
  $('kpiPct').checked=!!state.kpiPct;
  $('kpiPct').addEventListener('change',e=>{ state.kpiPct=e.target.checked; if(DATA && DATA.periods.length) renderAll(); });
  $('oldOR').addEventListener('change',e=>{ state.oldOR=e.target.checked;
    if(isBS()){ if(BSDATA) renderAll(); } else if(DATA && DATA.periods.length) renderAll(); });
  $('showAll').checked=!!state.showAll;
  $('showAll').addEventListener('change',e=>{ state.showAll=e.target.checked; try{ localStorage.setItem('nts_is_showall', state.showAll?'1':'0'); }catch(_){}
    if(isBS()){ if(BSDATA) renderAll(); } else if(DATA && DATA.periods.length) renderAll(); });

  // ---------- frozen headings ----------
  // The table scrolls sideways in its own box and the page scrolls it up and down, so the real heading rows
  // can't stick on their own; a copy, matched to their column widths, takes their place at the top of the window.
  function syncStickyHead(){
    const sc=document.querySelector('.scroller'), tb=$('stmt'), sh=$('stickyHead');
    if(!sc || !tb || !sh) return;
    if(tb.hidden || !tb.tHead || !sh.firstChild){ sh.hidden=true; return; }
    const r=tb.getBoundingClientRect(), hh=tb.tHead.getBoundingClientRect().height;
    const show = r.top<0 && r.bottom>hh+30;
    sh.hidden=!show; if(!show) return;
    const sr=sc.getBoundingClientRect();
    sh.style.left=sr.left+'px'; sh.style.width=sc.clientWidth+'px';
    sh.scrollLeft=sc.scrollLeft;
  }
  function buildStickyHead(){
    let sh=$('stickyHead');
    if(!sh){ sh=document.createElement('div'); sh.id='stickyHead'; sh.className='sticky-head'; sh.hidden=true; sh.setAttribute('aria-hidden','true'); document.body.appendChild(sh); }
    const tb=$('stmt');
    if(!tb || tb.hidden || !tb.tHead){ sh.innerHTML=''; sh.hidden=true; return; }
    const ths=[...tb.tHead.querySelectorAll('th')], head=tb.tHead.cloneNode(true), cths=[...head.querySelectorAll('th')];
    head.removeAttribute('id');
    ths.forEach((t,i)=>{ const w=t.getBoundingClientRect().width+'px'; Object.assign(cths[i].style,{width:w, minWidth:w, maxWidth:w, boxSizing:'border-box'}); });
    const t=document.createElement('table'); t.className='stmt'; t.style.width=tb.getBoundingClientRect().width+'px';
    t.appendChild(head); sh.innerHTML=''; sh.appendChild(t);
    syncStickyHead();
  }
  let stickyRaf=0;
  const queueSticky=()=>{ cancelAnimationFrame(stickyRaf); stickyRaf=requestAnimationFrame(buildStickyHead); };
  new MutationObserver(queueSticky).observe($('stmtHead'), {childList:true, subtree:true});
  new MutationObserver(queueSticky).observe($('stmtBody'), {childList:true});
  window.addEventListener('scroll', syncStickyHead, {passive:true});
  window.addEventListener('resize', queueSticky);
  document.querySelector('.scroller').addEventListener('scroll', syncStickyHead, {passive:true});

  // ---------- Settings › Flag sensitivity ----------
  let FS=null;
  function fsOpen(){
    $('setPanel').hidden=true;
    const c=flagCfg(), rec=(SAVED||[]).find(x=>x.def && x.def.kind==='flagcfg');
    FS={cfg:JSON.parse(JSON.stringify(c)), rec, q:''};
    let ov=$('fsOv');
    if(!ov){
      ov=document.createElement('div'); ov.id='fsOv'; ov.className='fs-ov'; ov.hidden=true;
      ov.innerHTML='<div class="fs-box" role="dialog" aria-modal="true" aria-labelledby="fsTitle"><div class="fs-head"><h2 id="fsTitle">Flag sensitivity</h2>'
        + '<button type="button" class="btnx" id="fsX" aria-label="Close">✕</button></div><div class="fs-body" id="fsBody"></div>'
        + '<div class="fs-foot"><span class="fs-who" id="fsWho"></span><button type="button" class="btn sm ghost" id="fsReset">Reset to defaults</button>'
        + '<button type="button" class="btn sm ghost" id="fsCancel">Cancel</button><button type="button" class="btn sm" id="fsSave">Save</button></div></div>';
      document.body.appendChild(ov);
      const close=()=>{ ov.hidden=true; FS=null; };
      $('fsX').addEventListener('click',close); $('fsCancel').addEventListener('click',close);
      ov.addEventListener('click',e=>{ if(e.target===ov) close(); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !ov.hidden) close(); });
      $('fsReset').addEventListener('click',()=>{ if(!confirm('Put every threshold back to the starting defaults and remove every account’s own sensitivity?')) return;
        FS.cfg=JSON.parse(JSON.stringify(FLAG_DEFAULT)); fsRender(); });
      $('fsSave').addEventListener('click',fsSave);
      $('fsBody').addEventListener('input',fsInput);
      $('fsBody').addEventListener('click',fsClick);
    }
    $('fsWho').textContent = rec ? (rec.canDelete ? '' : 'Only '+(rec.ownerName||'its creator')+' or an administrator can change these.') : 'These apply to everyone.';
    $('fsSave').disabled = !!(rec && !rec.canDelete) || !META.reportsReady;
    fsRender(); ov.hidden=false; setTimeout(()=>{ const x=$('fsBody').querySelector('input'); if(x) x.focus(); },0);
  }
  const pctIn = v => +(v*100).toFixed(4), amtIn = v => +(+v).toFixed(6);
  // the and / or before test i (0: before the dollar test, 1: before the cost per mile test) counts only if that test is ticked and an earlier one is
  const fsOpOn = (eff, i) => i===0 ? !!(eff.pct && eff.dol) : !!(eff.cpm && (eff.pct || eff.dol));
  function fsRender(){
    const c=FS.cfg, CB=CHART_BY_NUM(), q=FS.q.trim().toLowerCase();
    const row=(k,lab,t,ph)=>{
      const eff=Object.assign({pct:true, cpm:true, dol:false}, t.use || (ph && ph.use) || c.base.use), inh=!!ph, ops=t.ops || (ph ? ['',''] : ['and','and']);
      // and / or between two tests; it only matters when the test to its right is ticked and a ticked test comes before it
      const opSel=(i)=>'<select class="fs-op" data-fso="'+k+':'+i+'" aria-label="How the tests join"'+(fsOpOn(eff,i)?'':' disabled')+'>'
        + (inh?'<option value=""'+(ops[i]===''?' selected':'')+'>default</option>':'')
        + '<option value="and"'+(ops[i]==='and'?' selected':'')+'>and</option><option value="or"'+(ops[i]==='or'?' selected':'')+'>or</option></select>';
      const tick=(x,label,body)=>'<div class="fs-test"><label class="fs-ck"><input type="checkbox" data-fsu="'+k+':'+x+'"'+(eff[x]?' checked':'')+'><span>'+label+'</span></label><span class="fs-in">'+body+'</span></div>';
      return '<div class="fs-th fs-tests">'
        + tick('pct','Percent change of','<input data-fs="'+k+':pct" inputmode="decimal" value="'+(t.pct===undefined?'':pctIn(t.pct))+'"'+(ph?' placeholder="'+pctIn(ph.pct)+'"':'')+'><em>%</em>')
        + opSel(0)
        + tick('dol','Dollar change of','<em>$</em><input data-fs="'+k+':dol" inputmode="decimal" value="'+(t.dol===undefined?'':t.dol)+'"'+(ph?' placeholder="'+(ph.dol===undefined?5000:ph.dol)+'"':'')+'>')
        + opSel(1)
        + tick('cpm','Cost per mile change of','<em>$</em><input data-fs="'+k+':amt" inputmode="decimal" value="'+(t.amt===undefined?'':amtIn(t.amt))+'"'+(ph?' placeholder="'+amtIn(ph.amt)+'"':'')+'><em>/mile</em>')
        + '</div>';
    };
    const own=Object.keys(c.accts).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    const pick=q ? (META.chart||[]).filter(a=>!a.bs && !a.summary && !a.inactive && !c.accts[a.num]
        && (String(a.num).startsWith(q) || String(a.name).toLowerCase().includes(q))).slice(0,12) : [];
    $('fsBody').innerHTML =
      '<p class="lb-hint">Tick the tests that count: a percent change in the cost per mile, a change in the cost per mile in dollars, and a change in the dollars themselves. Between the tests, choose “and” or “or” to say how they combine. “And” is worked out before “or”, so a flag can need all of them, any one, or any mix. '
      + 'Each account uses its own thresholds if it has them, otherwise the default. High and Low scale those thresholds.</p>'
      + '<section><h3>Default for every account <small>(Normal)</small></h3>'+row('base','',c.base)+'</section>'
      + '<section><h3>High and Low</h3><div class="fs-th">'
      + '<label><span>High</span><input data-fs="high" inputmode="decimal" value="'+c.high+'"><em>× an account’s thresholds (smaller catches more)</em></label>'
      + '<label><span>Low</span><input data-fs="low" inputmode="decimal" value="'+c.low+'"><em>× (larger catches less)</em></label></div></section>'
      + '<section><h3>Accounts with their own sensitivity <small>'+own.length+'</small></h3>'
      + (own.length ? own.map(n=>'<div class="fs-acct"><div class="fs-an"><b>'+esc(n)+'</b> '+esc(CB[n]?CB[n].name:'(not in the chart)')
          + '<button type="button" class="lb-cx" data-fsdel="'+esc(n)+'" aria-label="Remove '+esc(n)+'">✕</button></div>'+row('a:'+n,'',c.accts[n],c.base)+'</div>').join('')
        : '<p class="lb-hint">None yet: every account uses the default. Blank boxes on an account fall back to the default.</p>')
      + '<div class="fs-add"><input id="fsQ" placeholder="Add an account by number or name" value="'+esc(FS.q)+'" autocomplete="off" aria-label="Add an account">'
      + (pick.length ? '<ul class="lb-res">'+pick.map(a=>'<li data-fsadd="'+esc(a.num)+'" tabindex="0"><b>'+esc(a.num)+'</b><span>'+esc(a.name)+'</span></li>').join('')+'</ul>' : (q?'<p class="lb-hint">No account matches.</p>':''))
      + '</div></section>';
    const fq=$('fsQ'); if(FS.focusQ){ fq.focus(); fq.setSelectionRange(fq.value.length, fq.value.length); FS.focusQ=false; }
  }
  function fsInput(e){
    const t=e.target;
    if(t.id==='fsQ'){ FS.q=t.value; FS.focusQ=true; fsRender(); return; }
    if(t.dataset.fsu){                                       // a test ticked or cleared
      const parts=t.dataset.fsu.split(':'), x=parts.pop(), who=parts.join(':'), c=FS.cfg;
      const obj = who==='base' ? c.base : (c.accts[who.slice(2)] = c.accts[who.slice(2)] || {});
      obj.use=Object.assign({pct:true, cpm:true, dol:false}, obj.use || (who==='base' ? {} : c.base.use)); obj.use[x]=t.checked;
      const box=t.closest('.fs-tests'); if(box) box.querySelectorAll('select.fs-op').forEach(s=>{ s.disabled=!fsOpOn(obj.use, +s.dataset.fso.split(':').pop()); });
      return;
    }
    if(t.dataset.fso!==undefined){                           // and / or between two tests ("" on an account: the default decides)
      const parts=t.dataset.fso.split(':'), i=+parts.pop(), who=parts.join(':'), c=FS.cfg;
      const obj = who==='base' ? c.base : (c.accts[who.slice(2)] = c.accts[who.slice(2)] || {});
      const ops = (obj.ops || (who==='base' ? ['and','and'] : ['',''])).slice(); ops[i]=t.value;
      if(who!=='base' && !ops[0] && !ops[1]) delete obj.ops; else obj.ops=ops;
      return;
    }
    const k=t.dataset.fs; if(!k) return;
    const v=t.value.trim()===''?undefined:parseFloat(t.value), c=FS.cfg;
    if(k==='high'||k==='low'){ if(v>0) c[k]=v; return; }
    const parts=k.split(':'), f=parts.pop(), who=parts.join(':');
    const obj = who==='base' ? c.base : (c.accts[who.slice(2)] = c.accts[who.slice(2)] || {});
    const val = v===undefined || isNaN(v) ? undefined : (f==='pct' ? v/100 : v);
    if(val===undefined){ if(who==='base') return; delete obj[f]; } else obj[f]=val;
  }
  function fsClick(e){
    const add=e.target.closest('[data-fsadd]'), del=e.target.closest('[data-fsdel]');
    if(add){ FS.cfg.accts[add.dataset.fsadd]={}; FS.q=''; fsRender(); return; }
    if(del){ delete FS.cfg.accts[del.dataset.fsdel]; fsRender(); }
  }
  function fsSave(){
    const c=FS.cfg;
    Object.keys(c.accts).forEach(k=>{ if(!Object.keys(c.accts[k]).length) delete c.accts[k]; });
    $('fsSave').disabled=true;
    try{
      const params={name:FLAG_REC_NAME, def:JSON.stringify({kind:'flagcfg', cfg:c})};
      if(FS.rec) params.id=FS.rec.id;
      let res=post('savereport', params);
      if(res.ok===false){ params.overwrite='T'; res=post('savereport', params); }
      SAVED=res.reports; $('fsOv').hidden=true; FS=null;
      resetReview(); renderAll(); status('Saved the flag sensitivity.');
    } catch(err){ alert(err.message); }
    finally{ $('fsSave').disabled=false; }
  }
  $('flagSetBtn').addEventListener('click',fsOpen);

  // ---------- Settings › Notes history ----------
  let NH=null;
  function nhOpen(acct){
    $('setPanel').hidden=true; $('setBtn').setAttribute('aria-expanded','false');
    if(!META.flagsReady){ status('Notes need the flag custom record set up in NetSuite.', true); return; }
    let ov=$('nhOv');
    if(!ov){
      ov=document.createElement('div'); ov.id='nhOv'; ov.className='fs-ov'; ov.hidden=true;
      ov.innerHTML='<div class="fs-box nh-box" role="dialog" aria-modal="true" aria-labelledby="nhTitle"><div class="fs-head"><h2 id="nhTitle">Notes history</h2>'
        + '<button type="button" class="btnx" id="nhX" aria-label="Close">✕</button></div>'
        + '<div class="nh-filters"><input id="nhQ" placeholder="Search account, comparison, note or person" autocomplete="off" aria-label="Search notes">'
        + '<label>From <input type="date" id="nhFrom"></label><label>To <input type="date" id="nhTo"></label>'
        + '<label class="lb-chk"><input type="checkbox" id="nhReop" checked> Include reopened</label></div>'
        + '<div class="fs-body nh-list" id="nhList"></div>'
        + '<div class="fs-foot"><span class="fs-who" id="nhCount"></span><button type="button" class="btn sm ghost" id="nhXlsx">Excel</button>'
        + '<button type="button" class="btn sm" id="nhDone">Done</button></div></div>';
      document.body.appendChild(ov);
      const close=()=>{ ov.hidden=true; };
      $('nhX').addEventListener('click',close); $('nhDone').addEventListener('click',close);
      ov.addEventListener('click',e=>{ if(e.target===ov) close(); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !ov.hidden) close(); });
      ['input','change'].forEach(ev=>ov.querySelector('.nh-filters').addEventListener(ev,nhRender));
      $('nhXlsx').addEventListener('click',nhExport);
    }
    $('nhQ').value = acct || ''; $('nhFrom').value=''; $('nhTo').value=''; $('nhReop').checked=true;
    $('nhList').innerHTML='<p class="pnote">Loading…</p>'; $('nhCount').textContent=''; ov.hidden=false; $('nhQ').focus();
    try{ NH=post('notes', {}); }catch(e){ $('nhList').innerHTML='<p class="pnote">'+esc(e.message)+'</p>'; return; }
    nhRender();
  }
  function nhFiltered(){
    if(!NH) return [];
    const q=$('nhQ').value.trim().toLowerCase(), reop=$('nhReop').checked;
    const from=$('nhFrom').value ? new Date($('nhFrom').value+'T00:00:00') : null, to=$('nhTo').value ? new Date($('nhTo').value+'T23:59:59') : null;
    return NH.notes.filter(n=>{
      if(!reop && n.reopened) return false;
      if(q && !(n.label+' '+n.comment+' '+n.by).toLowerCase().includes(q)) return false;
      if(from || to){ const d=new Date(n.on); if(!isNaN(d)){ if(from && d<from) return false; if(to && d>to) return false; } }
      return true;
    });
  }
  function nhRender(){
    const list=nhFiltered();
    $('nhCount').textContent = list.length+' note'+(list.length===1?'':'s')+(NH && NH.truncated?' (newest 1,000 loaded)':'');
    $('nhList').innerHTML = list.length ? list.map(n=>{ const t=noteParts(n);
      return '<div class="nt'+(n.reopened?' reopened':'')+'"><div class="nt-h"><b>'+esc(t.acct)+'</b><span class="nt-cmp">'+esc(t.cmp)+'</span>'
        + (n.reopened?'<span class="nt-badge">Reopened</span>':'')+'<span class="nt-m">'+esc(n.by||'')+(n.on?' · '+esc(n.on):'')+'</span></div>'
        + '<div class="nt-c">'+esc(n.comment)+'</div></div>'; }).join('')
      : '<p class="pnote">No notes match.</p>';
  }
  function nhExport(){
    const list=nhFiltered(); if(!list.length){ status('No notes to export.', true); return; }
    const rows=[[{v:'Notes history',s:'title'}],[{v:'Generated '+new Date().toLocaleString(),s:'muted'}],[],
      ['Date','Account','Comparison','Note','Written by','Status'].map(v=>({v,s:'bold'}))];
    list.forEach(n=>{ const t=noteParts(n); rows.push([n.on, t.acct, t.cmp, n.comment, n.by, n.reopened?'Reopened':'Resolved']); });
    download(new Blob([XLSX.build([{name:'Notes', rows, widths:[20,34,26,70,22,12], freeze:{rows:4}}])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'Notes_history.xlsx');
    status(list.length+' notes exported.');
  }
  $('notesBtn').addEventListener('click',()=>nhOpen(''));

  // ---------- Analyze: graph ----------
  // The report's columns along the bottom, oldest first, and the amount up the side, for the accounts the user picks.
  const GRAPH_COLORS=['#ee3124','#1e5a78','#1b2428','#b56a00','#3d7a41','#6b3fa0','#0f8a8a','#8a8f93'];
  const GRAPH_COLORS_DARK=['#ff6b5e','#6fb1d0','#e9e9ea','#f0a830','#6fcf7a','#b79bf0','#4fd1d1','#aab0b5'];
  const graphColor = i => (document.documentElement.classList.contains('dark') ? GRAPH_COLORS_DARK : GRAPH_COLORS)[i%8];
  const GR={sel:null, type:'line', metric:'amt', rows:[]};
  function graphRows(C,K){
    const seen=new Set(), out=[];
    statementRows(C,K,true,false).forEach(r=>{
      if(!r.vals || !['sec','tot','par','det','ldet','calc'].includes(r.kind)) return;
      const key=(r.num||'')+'|'+r.kind+'|'+r.label;
      if(seen.has(key)) return; seen.add(key);
      out.push({key, row:r, label:(r.num?r.num+'  ':'')+r.label, group:(r.kind==='sec'||r.kind==='tot'||r.kind==='calc')?'Totals and sections':'Accounts'});
    });
    return out;
  }
  const gFmtAxis = (v,metric) => {
    if(metric==='cpm') return (v<0?'(':'')+'$'+Math.abs(v).toFixed(2)+(v<0?')':'');
    const a=Math.abs(v), t = a>=1e6 ? (a/1e6).toFixed(a>=1e7?0:1).replace(/\.0$/,'')+'M' : a>=1e3 ? Math.round(a/1e3)+'K' : String(Math.round(a));
    return v<0 ? '('+t+')' : t;
  };
  function gNiceTicks(mn,mx,n){
    if(mx===mn){ mx=mn+1; }
    const raw=(mx-mn)/n, mag=Math.pow(10,Math.floor(Math.log10(raw))), f=raw/mag, step=(f<=1?1:f<=2?2:f<=5?5:10)*mag;
    const lo=Math.floor(mn/step)*step, hi=Math.ceil(mx/step)*step, t=[];
    for(let v=lo; v<=hi+step*1e-6; v+=step) t.push(+v.toFixed(10));
    return t;
  }
  // The chart's data: the columns it draws (oldest first), the series for the accounts picked, and how they are drawn.
  function graphModel(){
    const chosen=GR.sel.map(k=>GR.rows.find(r=>r.key===k)).filter(Boolean), K=LAST.K;
    if(!K) return null;
    // columns, oldest first; a comparison column (difference, % change) is not a point in time
    const cols=K.R.map((r,i)=>({r,i})).filter(({r})=>!isCompare(r.kind) && !r.empty && r.months && r.months.length)
      .map(c=>({...c, end:c.r.months.reduce((m,id)=>{ const st=PER[id]?PER[id].start:''; return st>m?st:m; },''), n:c.r.months.length}))
      .sort((a,b)=> a.end<b.end?-1 : a.end>b.end?1 : b.n-a.n);
    if(!chosen.length || !cols.length) return null;
    // a line only joins like with like: the most common kind of column (months over quarters over years); a bar chart shows them all
    const byKind={}; cols.forEach(c=>{ const k=c.r.spec.type; (byKind[k]=byKind[k]||[]).push(c); });
    const rank={month:3,quarter:2,year:1}, kinds=Object.keys(byKind).sort((a,b)=> byKind[b].length-byKind[a].length || (rank[b]||0)-(rank[a]||0));
    const type = GR.type==='bar' ? 'bar' : 'line';
    const shown = (type==='line' ? byKind[kinds[0]] : cols).slice(), dropped = type==='line' ? cols.length-shown.length : 0;
    const series=chosen.map(c=>({label:c.label,
      vals:shown.map(({i})=>{ const v = GR.metric==='cpm' ? c.row.cpms[i] : c.row.vals[i]; return (v===null||v===undefined||isNaN(v)) ? null : v; })}));
    return {chosen, cols:shown, series, type, dropped, kind:kinds[0], metric:GR.metric};
  }
  // print: true draws a standalone picture (explicit light colors, a title and a legend inside it) for Excel and PDF
  function graphSvg(m, W, H, print){
    const cols=m.cols, series=m.series, rot=cols.length>7, ML=64, MR=16, MT=print?34:14, MB=rot?78:46;
    const col = si => print ? GRAPH_COLORS[si%GRAPH_COLORS.length] : graphColor(si);
    const all=[].concat(...series.map(s=>s.vals)).filter(v=>v!==null);
    const ticks=gNiceTicks(Math.min(0,...(all.length?all:[0])), Math.max(0,...(all.length?all:[0])), 5), lo=ticks[0], hi=ticks[ticks.length-1];
    // the legend, inside the picture when printing: wrapped into rows, each centered
    let legendH=0, legend='';
    if(print){
      const items=series.map((sr,si)=>({sr,si,w:22+sr.label.length*6.3+16})), rows=[]; let cur=[], cw=0;
      items.forEach(it=>{ if(cw+it.w>W-ML-MR && cur.length){ rows.push(cur); cur=[]; cw=0; } cur.push(it); cw+=it.w; });
      if(cur.length) rows.push(cur);
      legendH=10+rows.length*18;
      rows.forEach((row,ri)=>{ const tw=row.reduce((t,i)=>t+i.w,0)-16, y=H+14+ri*18; let x=(W-tw)/2;
        row.forEach(it=>{ legend+='<rect x="'+x+'" y="'+(y-10)+'" width="11" height="11" rx="2" fill="'+col(it.si)+'"/><text x="'+(x+16)+'" y="'+y+'" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#1b2428">'+esc(it.sr.label)+'</text>'; x+=it.w; }); });
    }
    const totalH=H+legendH, pw=W-ML-MR, ph=H-MT-MB, gw=pw/cols.length;
    const X=j=>ML+gw*(j+.5), Y=v=>MT+ph*(1-(v-lo)/((hi-lo)||1));
    const T = print ? ' font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#474f53"' : '';
    let g='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+totalH+'" width="'+W+'" height="'+totalH+'" data-ml="'+ML+'" data-gw="'+gw+'" data-w="'+W+'"'+(print?'':' role="img" aria-label=""'+esc('Chart of '+series.map(s=>s.label).join(', ')+' by '+cols.map(c=>c.r.label).join(', '))+'"')+'>';
    if(print){
      g+='<rect x="0" y="0" width="'+W+'" height="'+totalH+'" fill="#ffffff"/>'
       + '<text x="'+ML+'" y="20" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="bold" fill="#1b2428">'+esc((isLayout()?curLayoutName():presetLabel())+' — '+(m.metric==='cpm'?'cost per mile':'amount'))+'</text>';
    }
    g+='<g class="g-grid">'+ticks.map(t=>'<line x1="'+ML+'" x2="'+(W-MR)+'" y1="'+Y(t)+'" y2="'+Y(t)+'"'+(print?' stroke="'+(t===0?'#1b2428':'#d8d9db')+'" stroke-width="'+(t===0?1.2:1)+'"':(t===0?' class="g-zero"':''))+'/>').join('')+'</g>';
    g+='<g class="g-axis">'+ticks.map(t=>'<text x="'+(ML-8)+'" y="'+(Y(t)+4)+'" text-anchor="end"'+T+'>'+esc(gFmtAxis(t,m.metric))+'</text>').join('')
      + cols.map((c,j)=> rot ? '<text transform="translate('+X(j)+' '+(H-MB+14)+') rotate(-35)" text-anchor="end"'+T+'>'+esc(c.r.label)+'</text>'
                              : '<text x="'+X(j)+'" y="'+(H-MB+20)+'" text-anchor="middle"'+T+'>'+esc(c.r.label)+'</text>').join('')+'</g>';
    const fmtV = v => m.metric==='cpm' ? cpm(v) : usd(v), tip = () => '';
    if(m.type==='bar'){
      const bw=Math.min(46, gw*.78/series.length), y0=Y(0);
      series.forEach((s,si)=>{ s.vals.forEach((v,j)=>{ if(v===null) return;
        const x=X(j)-bw*series.length/2+si*bw, y=Y(v), top=Math.min(y,y0), h=Math.max(1,Math.abs(y0-y));
        g+='<rect class="g-bar" data-s="'+si+'" data-j="'+j+'" x="'+x+'" y="'+top+'" width="'+(bw-2)+'" height="'+h+'" fill="'+col(si)+'"></rect>'; }); });
    } else {
      series.forEach((s,si)=>{
        let d='', pen=false; s.vals.forEach((v,j)=>{ if(v===null){ pen=false; return; } d+=(pen?'L':'M')+X(j)+' '+Y(v); pen=true; });
        g+='<path class="g-line" d="'+d+'" fill="none" stroke="'+col(si)+'" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
        if(!print) g+='<path class="g-hit" data-s="'+si+'" data-line="1" d="'+d+'" fill="none" stroke="transparent" stroke-width="16" stroke-linejoin="round" stroke-linecap="round"/>';
        s.vals.forEach((v,j)=>{ if(v===null) return; g+='<circle class="g-dot" '+(print?'':'data-s="'+si+'" data-j="'+j+'" ')+'cx="'+X(j)+'" cy="'+Y(v)+'" r="4" fill="'+col(si)+'"></circle>'; }); });
    }
    return {svg:g+legend+'</svg>', w:W, h:totalH};
  }
  function renderGraph(C,K){
    const wrap=$('graphWrap'), on = state.mode==='analyze' && state.showGraph && !isBS() && K && K.NC>0;
    wrap.hidden=!on; if(!on) return;
    GR.rows=graphRows(C,K);
    const valid=new Set(GR.rows.map(r=>r.key));
    if(!GR.sel || !GR.sel.some(k=>valid.has(k))){      // a first look: the first item in the list
      GR.sel = GR.rows.length ? [GR.rows[0].key] : [];
    }
    const chosen=GR.sel.map(k=>GR.rows.find(r=>r.key===k)).filter(Boolean);
    $('gPickBtn').textContent='Accounts ('+chosen.length+')';
    document.querySelectorAll('#graphWrap [data-gtype]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.gtype===GR.type)));
    $('gMetric').value=GR.metric;
    const el=$('gSvg'), m=graphModel(); GR.model=m;
    if(!m){ el.innerHTML='<p class="pnote">Pick one or more accounts to chart.</p>'; $('gLegend').innerHTML=''; return; }
    el.innerHTML=graphSvg(m, Math.max(520, el.clientWidth||900), 380, false).svg;
    $('gLegend').innerHTML=m.series.map((s,si)=>'<span class="g-key"><i style="background:'+graphColor(si)+'"></i>'+esc(s.label)+'</span>').join('')
      + (m.dropped ? '<span class="g-note">Lines join the '+esc(({month:'monthly',quarter:'quarterly',year:'yearly'})[m.kind]||m.kind)+' columns only. Choose Bar to see all '+(m.dropped+m.cols.length)+' columns.</span>' : '');
  }
  // hover: say what a bar, point or line is, right where the pointer is
  (function(){
    const box=$('gSvg'); let tip=null;
    const ensure=()=>{ if(!tip || !box.contains(tip)){ tip=document.createElement('div'); tip.className='g-tip'; tip.hidden=true; box.appendChild(tip); } return tip; };      // the chart is redrawn into this box, which clears the old tooltip: make a new one when needed
    const focus = (svg, si) => {                 // the hovered series stands out
      svg.querySelectorAll('.g-line').forEach((p,k)=>{ p.style.strokeWidth = si===null ? '' : (k===si ? '4.5' : '1.5'); p.style.opacity = si===null || k===si ? '' : '.5'; });
      svg.querySelectorAll('.g-bar').forEach(b=>{ b.style.opacity = si===null || +b.dataset.s===si ? '' : '.4'; });
    };
    const hide=()=>{ if(tip && box.contains(tip)) tip.hidden=true; const sv=box.querySelector('svg'); if(sv) focus(sv,null); };
    box.addEventListener('mouseleave',hide);
    box.addEventListener('mousemove',e=>{
      const t=e.target.closest('[data-s]'), m=GR.model; if(!t || !m){ hide(); return; }
      const svg=t.ownerSVGElement, r=svg.getBoundingClientRect(), W=+svg.dataset.w, ML=+svg.dataset.ml, gw=+svg.dataset.gw;
      const si=+t.dataset.s, s=m.series[si]; if(!s){ hide(); return; }
      let j = t.dataset.j!==undefined ? +t.dataset.j : Math.floor(((e.clientX-r.left)*(W/r.width)-ML)/gw);   // a line: the column under the pointer
      j=Math.max(0,Math.min(m.cols.length-1,j));
      const v=s.vals[j], fmt = x => m.metric==='cpm' ? cpm(x) : usd(x);
      focus(svg, si);
      const el=ensure();
      el.innerHTML='<i style="background:'+graphColor(si)+'"></i><b>'+esc(s.label)+'</b><span>'+esc(m.cols[j].r.label)+': '+(v===null?'no figure':esc(fmt(v)))+'</span>';
      el.hidden=false;
      const b=box.getBoundingClientRect();
      let x=e.clientX-b.left+14, y=e.clientY-b.top-8;
      x=Math.min(x, b.width-el.offsetWidth-6); y=Math.max(4,Math.min(y,b.height-el.offsetHeight-4));
      el.style.left=Math.max(4,x)+'px'; el.style.top=y+'px';
    });
  })();
  // the graph as a PNG, for the workbook and the PDF
  let EXPORT_GRAPH = null;
  const graphOn = () => !$('graphWrap').hidden && !!graphModel();
  function graphPng(){
    return new Promise((resolve,reject)=>{
      const m=graphModel(); if(!m){ resolve(null); return; }
      const d=graphSvg(m, 1100, 400, true), img=new Image();
      img.onload=()=>{
        const sc=2, c=document.createElement('canvas'); c.width=d.w*sc; c.height=d.h*sc;
        const x=c.getContext('2d'); x.fillStyle='#ffffff'; x.fillRect(0,0,c.width,c.height); x.drawImage(img,0,0,c.width,c.height);
        c.toBlob(b=>{ if(!b){ reject(new Error('The graph could not be drawn.')); return; }
          b.arrayBuffer().then(buf=>{ const bytes=new Uint8Array(buf); let bin=''; for(let i=0;i<bytes.length;i+=0x8000) bin+=String.fromCharCode.apply(null, bytes.subarray(i,i+0x8000));
            resolve({bytes, w:d.w, h:d.h, uri:'data:image/png;base64,'+btoa(bin)}); }); }, 'image/png');
      };
      img.onerror=()=>reject(new Error('The graph could not be drawn.'));
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.svg);
    });
  }
  // the graph goes first in a workbook, on a sheet of its own
  const withGraph = (sheets, g=EXPORT_GRAPH) => g ? [{name:'Graph', rows:[[{v:(isLayout()?curLayoutName():presetLabel())+' — graph',s:'title'}],[{v:subtitle(),s:'muted'}]], widths:[14], image:{bytes:g.bytes, w:g.w, h:g.h, row:3}}].concat(sheets) : sheets;

  function gRenderList(){
    const q=$('gQ').value.trim().toLowerCase(), sel=new Set(GR.sel||[]);
    const list=GR.rows.filter(r=>!q || r.label.toLowerCase().includes(q));
    let h='', grp='';
    list.forEach(r=>{ if(r.group!==grp){ grp=r.group; h+='<div class="g-grp">'+esc(grp)+'</div>'; }
      h+='<label class="g-row"><input type="checkbox" data-gk="'+esc(r.key)+'"'+(sel.has(r.key)?' checked':'')+'><span>'+esc(r.label)+'</span></label>'; });
    $('gList').innerHTML = h || '<p class="pnote">No accounts match.</p>';
  }
  $('showGraph').addEventListener('change',e=>{ state.showGraph=e.target.checked; if(LAST.C) renderGraph(LAST.C, LAST.K); });
  $('gPickBtn').addEventListener('click',e=>{ e.stopPropagation(); const open=$('gPanel').hidden; $('gPanel').hidden=!open; $('gPickBtn').setAttribute('aria-expanded',String(open));
    if(open){ $('gQ').value=''; gRenderList(); $('gQ').focus(); } });
  document.addEventListener('click',e=>{ if(!$('gPanel').hidden && !e.target.closest('.g-pick')){ $('gPanel').hidden=true; $('gPickBtn').setAttribute('aria-expanded','false'); } });
  $('gQ').addEventListener('input',gRenderList);
  $('gClear').addEventListener('click',()=>{ GR.sel=[]; gRenderList(); renderGraph(LAST.C,LAST.K); });
  $('gList').addEventListener('change',e=>{ const k=e.target.dataset.gk; if(!k) return;
    GR.sel=(GR.sel||[]).filter(x=>x!==k); if(e.target.checked) GR.sel.push(k);
    if(GR.sel.length>8){ GR.sel=GR.sel.slice(-8); gRenderList(); }       // eight lines is as many as read clearly
    renderGraph(LAST.C,LAST.K); });
  $('graphWrap').querySelector('.seg').addEventListener('click',e=>{ const b=e.target.closest('[data-gtype]'); if(!b) return; GR.type=b.dataset.gtype; renderGraph(LAST.C,LAST.K); });
  $('gMetric').addEventListener('change',e=>{ GR.metric=e.target.value; renderGraph(LAST.C,LAST.K); });
  window.addEventListener('resize',()=>{ if(!$('graphWrap').hidden && LAST.C) renderGraph(LAST.C,LAST.K); });
  const toggleNest = e => { const b=e.target.closest('[data-qtog]'); if(!b) return;
    const uid=+b.dataset.qtog, R=visibleCols(), r=R.find(x=>x.spec.uid===uid); const open = r ? r.open : false;
    state.qOpenYr[uid]=!open; renderAll(); };
  $('stmtHead').addEventListener('click',toggleNest);
  $('stmtBody').addEventListener('click',e=>{ const b=e.target.closest('[data-mtog]'); if(!b) return;
    const u=+b.dataset.mtog, R0=visibleCols(), r=R0.find(x=>x.spec.uid===u); if(!r) return;
    state.tOpen=state.tOpen||{}; state.tOpen[u]=!tOpenRow(r); renderAll(); });
  $('stmtBody').addEventListener('click',toggleNest);

  // ---------- comments on a variance ----------
  // Like a variance flag's note, a comment belongs to one comparison: a line, a column and the column it is compared with.
  // It follows that comparison wherever it appears, not the account. Everyone sees every comment and can add to a thread;
  // only a comment's author can delete it.
  const CMT = {by:{}, labels:{}};                       // comparison id -> its comments; comparison id -> its title
  function cmtKey(row){                                  // the line half of a comparison
    if(!row || row.kind==='blank' || row.kind==='lhead' || !row.label) return null;
    const lab=String(row.label).trim().toLowerCase();
    if(row.num) return 'a:'+row.num+(/\(direct\)\s*$/.test(lab)?':direct':'');
    return 'r:'+(isBS() ? 'bs' : isLayout() ? curLayoutName().toLowerCase() : 'is')+':'+lab;
  }
  // Which report and which page of it is on screen. Comments and flag resolutions are kept per report and page, so one page's
  // notes never show on another page or another report.
  function scopeKey(){
    if(isBS()) return 'bs';
    if(isLayout()){ let pg='0'; try{ pg=layoutPageName(state.page||0); }catch(e){} return 'L:'+state.layoutId+':'+pg; }
    return 'R:'+state.preset;
  }
  function cmtHash(k){ let a=5381, b=52711; for(let i=0;i<k.length;i++){ const c=k.charCodeAt(i); a=((a<<5)+a)^c; b=((b<<5)+b)^(c*31); }
    return ((a>>>0).toString(16).padStart(8,'0')+((b>>>0)&0xffff).toString(16).padStart(4,'0')).slice(0,12); }
  const CMT_SVG='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  let cmtBusy=false;
  function cmtLoad(hashes){
    const need=hashes.filter(h=>CMT.by[h]===undefined);
    if(!need.length || cmtBusy) return;
    cmtBusy=true;
    try{
      for(let i=0;i<need.length;i+=400){
        const part=need.slice(i,i+400), res=post('comments',{keys:JSON.stringify(part)});
        part.forEach(h=>{ CMT.by[h]=(res.comments&&res.comments[h])||[]; });
      }
    }catch(e){ need.forEach(h=>{ CMT.by[h]=[]; }); }
    cmtBusy=false; cmtDecorate(false);
  }
  // a comment button in each figure: faint until the pointer is over the line, a red count where there are comments
  function cmtDecorate(fetch){
    if(!META.flagsReady || isT()) return;
    const K = isBS() ? BSK : LAST.K; if(!K) return;
    let prev; try{ prev=rightLike(K); }catch(e){ prev=K.R.map(()=>-1); }
    const srt = a => (a||[]).map(String).sort().join(','), hashes=[];
    [...$('stmtBody').children].forEach((tr,ri)=>{
      tr.querySelectorAll('.cmt').forEach(b=>b.remove());
      const row=STMT_ROWS[ri], rk=cmtKey(row); if(!rk) return;
      tr.querySelectorAll('td.grp[data-c], td.cpm[data-c]').forEach(td=>{
        const ci=+td.dataset.c, r=K.R[ci]; if(!r || isCompare(r.kind) || r.empty) return;
        if(CELLFLAGS[ri+':'+ci]) return;                                // a flagged figure has its own note (the flag); no comment button beside it
        const j=prev[ci], b0 = j>=0 ? K.R[j] : null;                   // the column it is compared with, as the flags do
        const isCpm=td.classList.contains('cpm');                       // the amount and the cost per mile each have their own comments
        if(isCpm && (row.cpms===undefined || row.cpms[ci]===null || row.cpms[ci]===undefined)) return;
        const h=cmtHash(scopeKey()+'|'+rk+'|'+srt((r.months||[]).map(keyMon))+'|'+(b0?srt(b0.months.map(keyMon)):'')+(isCpm?'|cpm':''));
        hashes.push(h);
        CMT.labels[h]={text:(row.num?row.num+'  ':'')+row.label, sub:r.label+(b0?' against '+b0.label:'')+(isCpm?' · cost per mile':'')};
        const n=(CMT.by[h]||[]).length, btn=document.createElement('button');
        btn.type='button'; btn.className='cmt'+(n?' has':''); btn.dataset.h=h;
        btn.setAttribute('aria-label', (n ? n+' comment'+(n===1?'':'s')+' on ' : 'Comment on ')+row.label+', '+r.label);
        btn.title = n ? n+' comment'+(n===1?'':'s')+' on this comparison' : 'Comment on '+r.label+(b0?' against '+b0.label:'');
        btn.innerHTML=CMT_SVG+(n?'<span>'+n+'</span>':'');
        td.appendChild(btn);
      });
    });
    if(fetch!==false) cmtLoad([...new Set(hashes)]);
  }
  function cmtPop(){
    let p=$('cmtPop');
    if(!p){
      p=document.createElement('div'); p.id='cmtPop'; p.className='cmtpop'; p.hidden=true; p.setAttribute('role','dialog'); p.setAttribute('aria-label','Comments');
      p.innerHTML='<div class="cp-h"><b id="cpTitle"></b><button type="button" class="btnx" id="cpX" aria-label="Close">✕</button></div>'
        + '<div class="cp-list" id="cpList"></div>'
        + '<textarea id="cpText" maxlength="2000" rows="3" placeholder="Add a comment" aria-label="Add a comment"></textarea>'
        + '<div class="cp-foot"><span class="cp-hint">Seen by everyone who views this comparison.</span><button type="button" class="btn sm" id="cpAdd">Comment</button></div>'
        + '<p class="cp-msg" id="cpMsg"></p>';
      document.body.appendChild(p);
      $('cpX').addEventListener('click',()=>{ p.hidden=true; CMT.open=null; });
      $('cpAdd').addEventListener('click',cmtAdd);
      $('cpText').addEventListener('keydown',e=>{ if(e.key==='Enter' && (e.ctrlKey||e.metaKey)) cmtAdd(); });
      $('cpList').addEventListener('click',e=>{
        const d=e.target.closest('[data-del]'); if(!d) return;
        if(!confirm('Delete this comment? It disappears for everyone.')) return;
        d.disabled=true;
        try{ const res=post('deletecomment',{id:d.dataset.del}); CMT.by[CMT.open]=(res.comments&&res.comments[CMT.open])||[]; cmtRenderPop(); cmtDecorate(false); }
        catch(err){ $('cpMsg').textContent=err.message; d.disabled=false; }
      });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !p.hidden){ p.hidden=true; CMT.open=null; } });
      document.addEventListener('mousedown',e=>{ if(!p.hidden && !e.target.closest('#cmtPop,.cmt')){ p.hidden=true; CMT.open=null; } });
    }
    return p;
  }
  function cmtRenderPop(){
    const h=CMT.open; if(!h) return;
    const list=CMT.by[h]||[];
    $('cpList').innerHTML = list.length ? list.map(c=>'<div class="cm"><div class="cm-h"><b>'+esc(c.by||'Someone')+'</b><span>'+esc(c.on||'')+'</span>'
      + (c.mine ? '<button type="button" class="cm-del" data-del="'+c.id+'" title="Delete your comment">Delete</button>' : '')+'</div><div class="cm-t">'+esc(c.text)+'</div></div>').join('')
      : '<p class="cp-none">No comments yet.</p>';
    $('cpList').scrollTop=$('cpList').scrollHeight;
  }
  function cmtAdd(){
    const h=CMT.open, t=$('cpText').value.trim(); if(!h) return;
    if(!t){ $('cpMsg').textContent='Write a comment first.'; return; }
    $('cpAdd').disabled=true; $('cpMsg').textContent='';
    try{
      const L0=CMT.labels[h]||{}, res=post('addcomment',{hash:h, label:(L0.text||'')+(L0.sub?' — '+L0.sub:''), text:t});
      CMT.by[h]=(res.comments&&res.comments[h])||[]; $('cpText').value=''; cmtRenderPop(); cmtDecorate(false);
    } catch(err){ $('cpMsg').textContent=err.message; }
    finally{ $('cpAdd').disabled=false; }
  }
  $('stmtBody').addEventListener('click',e=>{
    const b=e.target.closest('.cmt'); if(!b) return;
    e.stopPropagation();
    const h=b.dataset.h, p=cmtPop(); CMT.open=h;
    const L0=CMT.labels[h]||{}; $('cpTitle').innerHTML=esc(L0.text||'Comments')+(L0.sub?'<small>'+esc(L0.sub)+'</small>':''); $('cpMsg').textContent=''; $('cpText').value='';
    p.hidden=false;
    const r=b.getBoundingClientRect(), w=Math.min(380, window.innerWidth-16);
    p.style.width=w+'px'; p.style.left=Math.max(8, Math.min(r.left+window.scrollX-8, window.scrollX+window.innerWidth-w-8))+'px'; p.style.top=(r.bottom+window.scrollY+6)+'px';
    cmtRenderPop();
    delete CMT.by[h]; cmtLoad([h]);                // read the thread afresh: someone may have added to it
    if(CMT.open===h) cmtRenderPop();
    $('cpText').focus();
  }, true);
  new MutationObserver(()=>{ clearTimeout(cmtDecorate._t); cmtDecorate._t=setTimeout(()=>cmtDecorate(),0); }).observe($('stmtBody'), {childList:true});

  // ---------- schedule an email ----------
  // A schedule is a saved record: who gets the email, when, and the view its link opens (this report, these filters,
  // the latest month). A Scheduled Script (nts_is_cpm_sched.js) sends the emails; opening the link restores the view.
  const SCH_DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const schHour = h => (h%12===0?12:h%12)+(h<12?' AM':' PM');
  function schView(){
    const filters={}; FILTERS.forEach(f=>{ if(f==='sep') return; const sel=state[f.key]; if(sel && sel.size!==allIds(f).length) filters[f.key]=[...sel]; });
    return {preset:state.preset, mode:state.mode, showAll:!!state.showAll, page:state.page||0, filters, oldOR:!!state.oldOR};
  }
  const schTime = S => { const m=/^(\d{1,2}):(\d{2})$/.exec(String(S.time||'')); const h=m?+m[1]:S.hour, mi=m?m[2]:'00'; return (h%12===0?12:h%12)+':'+mi+(h<12?' AM':' PM'); };
  const schWhen = S => (S.freq==='daily' ? 'Every day' : S.freq==='weekly' ? 'Every '+SCH_DOW[S.dow] : 'Monthly on the '+(S.dom==='last'?'last day':S.dom+(['th','st','nd','rd'][(S.dom%10<4 && (S.dom<11||S.dom>13)) ? S.dom%10 : 0]))) + ' at '+schTime(S) + ' · '+({pdf:'PDF attached',xlsx:'Excel attached',both:'PDF and Excel attached',link:'link only'}[S.attach||'link'])+(S.view && S.view.graph ? ' · graph by link' : '');
  // a schedule can be changed by its owner or an administrator, or by anyone when its owner ticked Shared; only they can delete it
  const schCanEdit = r => r.canEdit!==undefined ? !!r.canEdit : !!r.canDelete;
  function schList(){
    const mine=SAVED.filter(r=>r.def && r.def.kind==='schedule');
    if(!mine.length) return '<p class="pnote">Nothing is scheduled yet.</p>';
    return mine.map(r=>{ const S=r.def.sched;
      return '<div class="sch-row'+(S.enabled===false?' off':'')+(r.id===schEditId?' editing':'')+'"><div><b>'+esc(S.reportName||'Report')+'</b><span>'+esc(schWhen(S))+(S.enabled===false?' · paused':'')+'</span>'
        + '<span>To '+(S.emailCount!==undefined ? S.emailCount+' recipient'+(S.emailCount===1?'':'s')+' (shown to whoever can change this schedule)' : esc((S.emails||[]).join(', ')))+'</span><span>'+(S.lastSent?'Last sent '+esc(S.lastSent):'Not sent yet')+' · by '+esc(r.ownerName||'someone')+(r.def.pub?' · shared':'')+'</span></div>'
        + '<div class="sch-act"><button type="button" class="btn sm ghost" data-schtest="'+r.id+'">Send me a test</button>'
        + (schCanEdit(r) ? '<button type="button" class="btn sm ghost" data-schedit="'+r.id+'">Edit</button><button type="button" class="btn sm ghost" data-schpause="'+r.id+'">'+(S.enabled===false?'Resume':'Pause')+'</button>' : '')
        + (r.canDelete ? '<button type="button" class="btn sm ghost" data-schdel="'+r.id+'">Delete</button>' : '')+'</div></div>'; }).join('');
  }
  let schEditId=0;          // the saved schedule being edited in the form, or 0 for a new one
  function schEndEdit(resetForm){
    schEditId=0;
    if(!$('schFormH')) return;
    $('schPub').checked=false; $('schPub').disabled=false;
    $('schFormH').textContent='New schedule'; $('schSave').textContent='Schedule'; $('schCancel').hidden=true; $('schKeepW').hidden=true; $('schUseNow').checked=false;
    if(resetForm){ $('schTo').value=''; $('schFreq').value='weekly'; $('schDow').value='1'; $('schDom').value='1'; $('schTime').value='07:00'; $('schAsof').value='latest'; $('schAttach').value='pdf'; $('schMsg').value=''; $('schFreq').dispatchEvent(new Event('change')); }
  }
  function schBeginEdit(r){
    const S=r.def.sched; schEditId=r.id;
    $('schFormH').textContent='Edit schedule — '+(S.reportName||'Report'); $('schSave').textContent='Save changes'; $('schCancel').hidden=false; $('schKeepW').hidden=false; $('schUseNow').checked=false;
    $('schTo').value=(S.emails||[]).join(', '); $('schFreq').value=S.freq||'weekly'; $('schDow').value=String(S.dow==null?1:S.dow); $('schDom').value=String(S.dom==null?1:S.dom);
    $('schTime').value=/^\d{1,2}:\d{2}$/.test(String(S.time||'')) ? String(S.time).replace(/^(\d):/,'0$1:') : String(S.hour||7).padStart(2,'0')+':00';
    $('schAsof').value=S.asof||'latest'; $('schAttach').value=S.attach||'pdf'; $('schGraph').checked=!!(S.view&&S.view.graph);
    $('schPub').checked=!!r.def.pub; $('schPub').disabled=!r.canDelete;
    $('schSubj').value=S.subject||S.reportName||''; $('schMsg').value=S.message||''; $('schMsgOut').textContent='';
    $('schFreq').dispatchEvent(new Event('change')); $('schList').innerHTML=schList(); $('schTo').focus();
  }
  function openSchedule(){
    if(!META.reportsReady){ status('Scheduling needs the saved-report custom record set up in NetSuite.', true); return; }
    let ov=$('schOv');
    if(!ov){
      ov=document.createElement('div'); ov.id='schOv'; ov.className='fs-ov'; ov.hidden=true;
      ov.innerHTML='<div class="fs-box sch-box" role="dialog" aria-modal="true" aria-labelledby="schTitle"><div class="fs-head"><h2 id="schTitle">Schedule Report</h2><button type="button" class="btnx" id="schX" aria-label="Close">✕</button></div>'
        + '<div class="fs-body"><p class="lb-hint" id="schNote"></p>'
        + '<section><h3 id="schFormH">New schedule</h3><div class="sch-form">'
        + '<label class="sch-f wide"><span>Send to</span><textarea id="schTo" rows="2" placeholder="name@company.com, other@company.com"></textarea></label>'
        + '<label class="sch-f"><span>How often</span><select id="schFreq"><option value="daily">Every day</option><option value="weekly" selected>Every week</option><option value="monthly">Every month</option></select></label>'
        + '<label class="sch-f" id="schDowW"><span>On</span><select id="schDow">'+SCH_DOW.map((d,i)=>'<option value="'+i+'"'+(i===1?' selected':'')+'>'+d+'</option>').join('')+'</select></label>'
        + '<label class="sch-f" id="schDomW" hidden><span>On the <em class="sch-sub">(a short month sends on its last day)</em></span><select id="schDom">'+Array.from({length:31},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'</option>').join('')+'<option value="last">Last day</option></select></label>'
        + '<label class="sch-f"><span>At</span><input type="time" id="schTime" value="07:00" step="60"></label>'
        + '<label class="sch-f"><span>Month shown</span><select id="schAsof"><option value="latest">The latest closed month</option><option value="current">The current month</option></select></label>'
        + '<label class="sch-f"><span>Send as</span><select id="schAttach"><option value="pdf" selected>A PDF attachment</option><option value="xlsx">An Excel attachment</option><option value="both">Both attached</option><option value="link">Only a link</option></select></label>'
        + '<label class="sch-f sch-ck"><span>&nbsp;</span><span class="sch-check"><input type="checkbox" id="schGraph"> Include Graph?</span></label>'
        + '<label class="sch-f sch-ck"><span>&nbsp;</span><span class="sch-check" title="Off: only you (and administrators) can change this schedule. On: anyone can edit or pause it. Only you can delete it."><input type="checkbox" id="schPub"> Shared</span></label>'
        + '<label class="sch-f wide"><span>Subject</span><input id="schSubj" maxlength="120"></label>'
        + '<label class="sch-f wide"><span>Message</span><textarea id="schMsg" rows="2" maxlength="1000" placeholder="Optional"></textarea></label>'
        + '<label class="sch-f sch-ck wide" id="schKeepW" hidden><span>&nbsp;</span><span class="sch-check"><input type="checkbox" id="schUseNow"> Use the report and filters on screen now (otherwise they stay as scheduled)</span></label>'
        + '</div><div class="sch-foot"><span class="sch-msg" id="schMsgOut"></span><button type="button" class="btn sm ghost" id="schCancel" hidden>Cancel</button><button type="button" class="btn sm" id="schSave">Schedule</button></div></section>'
        + '<section><h3>Scheduled</h3><div id="schList"></div></section></div></div>';
      document.body.appendChild(ov);
      const close=()=>{ ov.hidden=true; };
      $('schX').addEventListener('click',close); ov.addEventListener('click',e=>{ if(e.target===ov) close(); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !ov.hidden) close(); });
      const sync=()=>{ const f=$('schFreq').value; $('schDowW').hidden=f!=='weekly'; $('schDomW').hidden=f!=='monthly'; };
      $('schFreq').addEventListener('change',sync);
      $('schCancel').addEventListener('click',()=>{ schEndEdit(true); $('schList').innerHTML=schList(); $('schMsgOut').textContent=''; });
      $('schSave').addEventListener('click',()=>{
        const emails=$('schTo').value.split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean), bad=emails.filter(e=>!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
        if(!emails.length || bad.length){ $('schMsgOut').textContent = bad.length ? 'Check this address: '+bad[0] : 'Add at least one email address.'; return; }
        const editing=schEditId ? SAVED.find(x=>x.id===schEditId) : null;
        const tm=/^(\d{1,2}):(\d{2})$/.exec($('schTime').value||'');
        if(!tm){ $('schMsgOut').textContent='Type a time, like 9:30.'; return; }
        let rn, view;
        if(editing && !$('schUseNow').checked){                          // keep the report and filters it was scheduled with
          const o=editing.def.sched; rn=o.reportName || (isLayout() ? curLayoutName() : presetLabel());
          view=Object.assign({}, o.view, {graph:$('schGraph').checked});
          if(view.graph && !(view.gsel && view.gsel.length)){ view.gsel=(GR.sel||[]).slice(0,8); view.gtype=GR.type; view.gmetric=GR.metric; }
        } else {
          rn=isLayout() ? curLayoutName() : presetLabel();
          view=schView(); view.graph=$('schGraph').checked;
          if(view.graph){ view.gsel=(GR.sel||[]).slice(0,8); view.gtype=GR.type; view.gmetric=GR.metric; }       // the graph as it is on screen now
        }
        const sched={reportName:rn, emails, freq:$('schFreq').value, dow:+$('schDow').value, dom:$('schDom').value==='last'?'last':+$('schDom').value, hour:+tm[1], time:String(tm[1]).padStart(2,'0')+':'+tm[2],
                     asof:$('schAsof').value, attach:$('schAttach').value, subject:$('schSubj').value.trim()||rn, message:$('schMsg').value.trim(),
                     enabled: editing ? editing.def.sched.enabled!==false : true, lastSent: editing ? (editing.def.sched.lastSent||'') : '', view};
        $('schSave').disabled=true; $('schMsgOut').textContent='';
        try{
          const pub = editing && !editing.canDelete ? !!editing.def.pub : $('schPub').checked;      // only the owner or an administrator changes Shared
          const res = editing ? post('savereport',{id:editing.id, name:editing.name, def:JSON.stringify({kind:'schedule', sched, pub})})
                              : post('savereport',{name:'Schedule · '+rn+' · '+Date.now().toString(36), def:JSON.stringify({kind:'schedule', sched, pub})});
          SAVED=res.reports;
          if(editing){ schEndEdit(true); $('schList').innerHTML=schList(); $('schMsgOut').textContent='Saved the changes.'; }
          else { $('schList').innerHTML=schList(); $('schTo').value=''; $('schMsgOut').textContent='Scheduled.'; }
        }catch(err){ $('schMsgOut').textContent=err.message; }
        finally{ $('schSave').disabled=false; }
      });
      $('schList').addEventListener('click',e=>{
        const t=e.target.closest('button'); if(!t) return;
        const id = +(t.dataset.schtest||t.dataset.schpause||t.dataset.schdel||t.dataset.schedit), r=SAVED.find(x=>x.id===id); if(!r) return;
        if(t.dataset.schedit){ schBeginEdit(r); return; }
        if(t.dataset.schdel && id===schEditId) schEndEdit(true);
        t.disabled=true;
        try{
          if(t.dataset.schtest){ const rr=post('schedulesend',{id}); $('schMsgOut').textContent = 'A test is being built, with its attachments, and will reach you in a minute or two.'; }
          else if(t.dataset.schpause){ const S=Object.assign({}, r.def.sched, {enabled:r.def.sched.enabled===false});
            const res=post('savereport',{id, name:r.name, def:JSON.stringify({kind:'schedule', sched:S, pub:!!r.def.pub})}); SAVED=res.reports; }
          else if(t.dataset.schdel){ if(!confirm('Delete this scheduled email?')){ t.disabled=false; return; } const res=post('deletereport',{id}); SAVED=res.reports; }
          $('schList').innerHTML=schList();
        }catch(err){ $('schMsgOut').textContent=err.message; t.disabled=false; }
      });
    }
    $('schNote').textContent='Each send makes “'+(isLayout()?curLayoutName():presetLabel())+'” fresh, with the filters you have set now, and emails it as a PDF or Excel attachment. Include Graph? adds a link that opens the report with the graph, since a graph cannot be drawn on the server.';
    schEndEdit(true);
    $('schSubj').value=isLayout()?curLayoutName():presetLabel(); $('schMsgOut').textContent=''; $('schList').innerHTML=schList();
    $('schGraph').checked = !isBS() && !isPivot() && graphOn();            // ticked when the graph is showing now; the link then opens with it
    $('schFreq').dispatchEvent(new Event('change')); ov.hidden=false; $('schTo').focus();
  }
  // a link from a scheduled email: open the report as it was scheduled
  function applySchedule(sid){
    const r=SAVED.find(x=>x.id===+sid && x.def && x.def.kind==='schedule'); if(!r) return;
    const S=r.def.sched, V=S.view||{};
    if(presetKnown(V.preset)) setPreset(V.preset);
    if(S.asof==='current'){ const t=new Date(), y=t.getFullYear(), m=t.getMonth(); const p=META.periods.find(p=>{ const d=new Date(p.start+'T00:00:00'); return d.getFullYear()===y && d.getMonth()===m; }); if(p) setAsOf(p.id); }
    else setAsOf(defaultAsOf());
    loadData();                                         // the report and the month first; the filters go on once that data is in
    let refetch=false;
    FILTERS.forEach(f=>{ if(f==='sep') return; const arr=V.filters && V.filters[f.key]; if(!Array.isArray(arr)) return;
      state[f.key]=new Set(arr); if(f.server) refetch=true; });
    if(V.filters && Array.isArray(V.filters.pcg)){                    // an older schedule: its group selection narrows the profit centers
      const g=new Set(V.filters.pcg.map(Number)), base=Array.isArray(V.filters.pcs) ? new Set(V.filters.pcs.map(Number)) : new Set(allIds(FILTERS.find(f=>f.key==='pcs')));
      state.pcs=new Set([...base].filter(c=>g.has(pcParent(c))));
    }
    state.showAll=!!V.showAll; $('showAll').checked=state.showAll;
    state.oldOR=!!V.oldOR; $('oldOR').checked=state.oldOR;
    renderFilters();
    if(V.mode && V.mode!==state.mode) setMode(V.mode, true);
    if(V.graph){                                                      // scheduled with the graph: Analyze, Show graph on, the same accounts and chart
      GR.sel = Array.isArray(V.gsel) && V.gsel.length ? V.gsel : null; if(V.gtype) GR.type=V.gtype; if(V.gmetric) GR.metric=V.gmetric;
      state.showGraph=true; $('showGraph').checked=true; if(state.mode!=='analyze') setMode('analyze', true);
    }
    if(refetch) loadData(); else renderAll();
    if(V.page){ state.page=V.page; renderAll(); }
    status('Opened from a scheduled email: '+(S.reportName||'report')+'.');
  }

  // ---------- pivot reports ----------
  // One page: drag accounts, dimensions, time periods and measures onto Rows (down) or Columns (across). Each field becomes a
  // level, nested in the order they sit; a cell is the amount, cost per mile or % of revenue for whatever its row and column name.
  // An account can sit in a list more than once. A pivot saves as a report (a layout carrying a `pivot`), so everyone can pick it.
  const PV_DIMS = {
    sub :{label:'Subsidiary',    map:()=>SUB, col:8, list:()=>META.subsidiaries.filter(x=>!x.elim)},
    pc  :{label:'Profit center', map:()=>CLS, col:2, list:()=>META.classes},
    dep :{label:'Department',    map:()=>DEP, col:3, list:()=>META.departments},
    loc :{label:'Location',      map:()=>LOC, col:4, list:()=>META.locations},
    mode:{label:'Mode',          map:()=>MOD, col:5, list:()=>META.modes},
    svc :{label:'Service type',  map:()=>SVC, col:6, list:()=>META.services}
  };
  const PV_FIELD = Object.assign({account:'Account', period:'Time period', measure:'Measure'}, Object.fromEntries(Object.keys(PV_DIMS).map(k=>[k,PV_DIMS[k].label])));
  const PV_MEASURE = {amt:'Amount', cpm:'Cost per mile', pct:'% of revenue'};
  const curPivot = () => { const L=isLayout() ? curLayout() : null; return L && L.pivot ? L.pivot : null; };
  const isPivot = () => !!curPivot();
  let PV=null, PVLAST=null;

  function pvItem(f, v){
    if(f==='account'){ const a=CHART_BY_NUM()[v]; return {f, v, label:a ? v+'  '+a.name : v+' (not in the chart)'}; }
    if(f==='measure') return {f, v, label:PV_MEASURE[v]||v};
    if(f==='period'){
      try{ const r=resolve(fromTemplate([v], state.asOf)[0], {}); return {f, v, label:r.label, months:r.months||[], avg:r.kind==='avg'}; }
      catch(e){ return {f, v, label:'Period', months:[]}; }
    }
    const it=PV_DIMS[f].map()[v]; return {f, v, label: it ? it.name : '#'+v};
  }
  const pvLevels = axis => (axis||[]).filter(l=>l.v && l.v.length).map(l=>({f:l.f, items:l.v.map(v=>pvItem(l.f,v))}));
  const pvTuples = levels => { let out=[[]]; levels.forEach(lv=>{ const n=[]; out.forEach(t=>lv.items.forEach(it=>n.push(t.concat([it])))); out=n; }); return out; };

  // the postings a pivot reads: indexed once per draw, and narrowed by the report's own filters as the statement is
  function pvEngine(){
    const A=DATA.accounts, byNum={}, rowsBy=A.map(()=>[]), rev=[], pIdx={}, kids={};
    A.forEach((a,i)=>{ byNum[a[0]]=i; });
    DATA.rows.forEach(r=>{ if(!keep(r)) return; rowsBy[r[1]].push(r); if(A[r[1]][2]===0) rev.push(r); });
    DATA.periods.forEach((p,i)=>{ pIdx[p.id]=i; });
    CH.list.forEach(a=>{ (kids[a.parent]=kids[a.parent]||[]).push(a); });
    const CB=CHART_BY_NUM(), leafCache={}, setCache={};
    const leaves = a => { const o=[]; if(!a.summary && !a.inactive) o.push(a.num); (kids[a.id]||[]).forEach(k=>o.push(...leaves(k))); return o; };
    return {A, byNum, rowsBy, rev, pIdx,
      idxOf: num => leafCache[num] || (leafCache[num]=(CB[num] ? leaves(CB[num]) : [num]).map(n=>byNum[n]).filter(i=>i!==undefined)),
      dset: (f,v) => { const k=f+':'+v; return setCache[k] || (setCache[k]=new Set(descendants(PV_DIMS[f].map(), v))); }};
  }
  const pvDimOk = (r, d) => (!d.pc||d.pc.has(r[2])) && (!d.dep||d.dep.has(r[3])) && (!d.loc||d.loc.has(r[4])) && (!d.mode||d.mode.has(r[5])) && (!d.svc||d.svc.has(r[6])) && (!d.sub||d.sub.has(r[8]));
  function pvCell(E, k){
    let amt=0;
    E.idxOf(k.acct).forEach(ai=>{ const sg=sign(E.A[ai][2]); E.rowsBy[ai].forEach(r=>{ if(k.pset.has(r[0]) && pvDimOk(r,k.dims)) amt+=r[7]*sg; }); });
    if(k.measure==='amt') return k.avg && k.pset.size ? amt/k.pset.size : amt;
    if(k.measure==='cpm'){ let mi=0; DATA.miles.forEach(m=>{ if(k.pset.has(m[0]) && (!k.dims.pc || k.dims.pc.has(m[1]))) mi+=m[2]; }); return mi>0 ? amt/mi : null; }
    let rv=0; E.rev.forEach(r=>{ if(k.pset.has(r[0]) && pvDimOk(r,k.dims)) rv+=r[7]*-1; });
    return rv ? amt/rv : null;
  }
  const pvFmt = (v, measure) => v===null||v===undefined||isNaN(v) ? '—' : measure==='cpm' ? cpm(v) : measure==='pct' ? (v*100).toFixed(1)+'%' : usd(v);
  function pvBuild(def){
    const rowLv=pvLevels(def.rows), colLv=pvLevels(def.cols);
    if(![].concat(rowLv,colLv).some(l=>l.f==='account')) return {ok:false, msg:'Drag an account onto Rows or Columns to start.'};
    const rt=pvTuples(rowLv), ct=pvTuples(colLv), E=pvEngine();
    const vals=rt.map(r=>ct.map(c=>{
      const k={acct:null, months:null, measure:'amt', dims:{}, avg:false};
      r.concat(c).forEach(it=>{ if(it.f==='account') k.acct=it.v; else if(it.f==='period'){ k.months=it.months; k.avg=it.avg; } else if(it.f==='measure') k.measure=it.v; else k.dims[it.f]=E.dset(it.f,it.v); });
      k.pset=new Set((k.months||[state.asOf]).map(id=>E.pIdx[id]).filter(i=>i!==undefined));
      return {v:pvCell(E,k), measure:k.measure};
    }));
    return {ok:true, rowLv, colLv, rt, ct, vals};
  }
  function pvHtml(m){
    const nR=m.rowLv.length||1, size=l=>l.items.length;
    const after=(lv,k)=>lv.slice(k+1).reduce((p,l)=>p*size(l),1), before=(lv,k)=>lv.slice(0,k).reduce((p,l)=>p*size(l),1);
    let head='';
    if(!m.colLv.length) head='<tr class="mrow"><th colspan="'+nR+'"></th><th class="grp tcol">Value</th></tr>';
    else m.colLv.forEach((lv,k)=>{
      head+='<tr class="mrow">'+(k===0 ? '<th class="pvcorner" colspan="'+nR+'" rowspan="'+m.colLv.length+'">'+esc(m.rowLv.map(l=>PV_FIELD[l.f]).join(' · '))+'</th>' : '');
      for(let r0=0;r0<before(m.colLv,k);r0++) lv.items.forEach(it=>{ head+='<th class="grp tcol" colspan="'+after(m.colLv,k)+'"><div class="thc"><span>'+esc(it.label)+'</span></div></th>'; });
      head+='</tr>';
    });
    let body='';
    m.rt.forEach((tup,ri)=>{
      let tr='<tr class="det">';
      if(!m.rowLv.length) tr+='<td class="rh">All</td>';
      m.rowLv.forEach((lv,j)=>{ const span=after(m.rowLv,j); if(ri%span===0) tr+='<td class="rh" rowspan="'+span+'">'+esc(tup[j].label)+'</td>'; });
      m.vals[ri].forEach(c=>{ tr+='<td class="grp'+(c.v!==null && c.v<0?' neg':'')+'">'+pvFmt(c.v,c.measure)+'</td>'; });
      body+=tr+'</tr>';
    });
    return {head, body};
  }
  function renderPivotReport(){
    $('readout').innerHTML=''; $('exclWrap').hidden=true; $('acctNote').hidden=true; $('reviewWrap').hidden=true; $('graphWrap').hidden=true;
    $('subtitle').textContent=subtitle(); LAST={C:null,K:null}; STMT_ROWS=[]; PVLAST=null;
    $('stmt').classList.add('uniform-pv');
    const m=pvBuild(curPivot());
    if(!m.ok){ $('stmtHead').innerHTML=''; $('stmtBody').innerHTML='<tr><td class="pnote" style="padding:18px">'+esc(m.msg)+'</td></tr>'; return; }
    const h=pvHtml(m); $('stmtHead').innerHTML=h.head; $('stmtBody').innerHTML=h.body; PVLAST=m;
  }
  const pvLabelOf = (tup, sep) => tup.map(it=>it.label).join(sep||' · ');
  function exportPivotXlsx(){
    const m=PVLAST || pvBuild(curPivot()); if(!m || !m.ok){ status('Drag an account onto the pivot first.', true); return; }
    const nR=Math.max(1,m.rowLv.length), sh=[];
    sh.push([{v:curLayoutName(),s:'title'}]); sh.push([{v:subtitle(),s:'muted'}]); sh.push([]);
    const hr=sh.length;
    if(!m.colLv.length) sh.push(Array(nR).fill(null).concat([{v:'Value',s:'head'}]));
    else m.colLv.forEach((lv,k)=>sh.push((k===0 ? [{v:m.rowLv.map(l=>PV_FIELD[l.f]).join(' · '),s:'bold'}] : [null]).concat(Array(nR-1).fill(null), m.ct.map(t=>({v:t[k].label,s:'head'})))));
    m.rt.forEach((tup,ri)=>{
      const lead = m.rowLv.length ? tup.map(it=>({v:it.label,s:'bold'})) : [{v:'All',s:'bold'}];
      sh.push(lead.concat(m.vals[ri].map(c=>{ if(c.v===null||isNaN(c.v)) return null;
        return c.measure==='pct' ? {v:c.v,s:'pct'} : c.measure==='cpm' ? {v:Math.round(c.v*1000)/1000,s:'cpm'} : {v:Math.round(c.v*100)/100,s:'amt'}; })));
    });
    download(new Blob([XLSX.build([{name:'Pivot', rows:sh, freeze:{cols:nR, rows:hr+Math.max(1,m.colLv.length)}, widths:Array(nR).fill(26).concat(m.ct.map(()=>15))}])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), fileName()+'.xlsx');
    status('Excel workbook downloaded.');
  }
  function exportPivotPdf(){
    const m=PVLAST || pvBuild(curPivot()); if(!m || !m.ok){ status('Drag an account onto the pivot first.', true); return; }
    const cols=m.ct.map(t=>t.length?pvLabelOf(t):'Value'), PER_P=perPdfPage(cols.length, portraitPdf()?6:8), groups=[];
    for(let i=0;i<cols.length;i+=PER_P) groups.push(cols.map((c,k)=>k).slice(i,i+PER_P));
    const chunks=groups.map((idx,ci)=>({ part: groups.length>1 ? 'Part '+(ci+1)+' of '+groups.length : '', cols: idx.map(k=>cols[k]), heads: idx.map(k=>({label:cols[k], a:'', m:''})),
      rows: m.rt.map((tup,ri)=>({kind:'det', label: m.rowLv.length ? pvLabelOf(tup) : 'All', pad:'3', cells: idx.map(k=>({a:pvFmt(m.vals[ri][k].v, m.vals[ri][k].measure), m:'', neg: m.vals[ri][k].v<0}))})) }));
    const doc={orient:PDF_ORIENT, fit:PDF_FIT, fileName:fileName(), title:curLayoutName(), single:true, note:'', sections:[{title:subtitle(), chunks}]};
    $('exportBtn').disabled=true; status('Rendering PDF…');
    try{
      const res=fetch(ENDPOINT+(ENDPOINT.indexOf('?')>=0?'&':'?')+'action=pdf',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({payload:JSON.stringify(doc)}).toString()});
      if((res.headers.get('Content-Type')||'').indexOf('pdf')<0){ const t=res.text(); let msg='PDF rendering failed.'; try{ msg=JSON.parse(t).message||msg; }catch(x){} throw new Error(msg); }
      download(res.blob(), doc.fileName+'.pdf'); status('');
    }catch(err){ status(err.message,true); }
    finally{ $('exportBtn').disabled=false; }
  }

  // ----- the builder -----
  const PV_DEFAULT_ZONE = {account:'rows', period:'cols', measure:'cols'};
  function pvPalette(){
    const pal=[]; const add=(f,v,label,sub)=>{ pal.push({f,v,label,sub}); return pal.length-1; };
    const q=(PV.q||'').trim().toLowerCase();
    // accounts (parents roll up the accounts under them)
    const accts=(META.chart||[]).filter(a=>!a.bs && !a.inactive && (!q || String(a.num).startsWith(q) || String(a.name).toLowerCase().includes(q)))
      .sort((a,b)=>String(a.num).localeCompare(String(b.num),undefined,{numeric:true})).slice(0,120);
    const ah=accts.map(a=>{ const i=add('account',a.num,a.num+'  '+a.name,a.summary?'group':''); return '<button type="button" class="pv-chip" draggable="true" data-pi="'+i+'">'+esc(a.num+'  '+a.name)+(a.summary?'<small>group</small>':'')+'</button>'; }).join('');
    // dimensions
    const dk=PV.dim||'loc', D=PV_DIMS[dk];
    const dvals=treeOrder(D.list()).map(({x,d})=>({x,d}));
    const dh=dvals.map(({x,d})=>{ const i=add(dk,x.id,x.name,D.label); return '<button type="button" class="pv-chip" draggable="true" data-pi="'+i+'" style="margin-left:'+(d*10)+'px">'+esc(x.name)+'</button>'; }).join('');
    // time periods, relative to the As of month so a saved pivot rolls forward; the kind picked narrows the list
    const pk=PV.per||'month', tpls=[];
    const rel=(t,o,hint)=>tpls.push({t,o,hint});
    if(pk==='month'){ rel('month',0,'This month'); rel('month',-1,'Last month'); rel('month',-12,'Same month last year'); for(let i=2;i<=24;i++) if(i!==12) rel('month',-i,i+' months ago'); }
    else if(pk==='quarter'){ rel('quarter',0,'This quarter'); rel('quarter',-1,'Last quarter'); rel('quarter',-4,'Same quarter last year'); [2,3,5,6,7,8].forEach(i=>rel('quarter',-i,i+' quarters ago')); }
    else if(pk==='year'){ rel('year',0,'This fiscal year'); rel('year',-1,'Last fiscal year'); [2,3,4,5].forEach(i=>rel('year',-i,i+' fiscal years ago')); }
    else if(pk==='ytd'){ rel('ytd',0,'Year to date'); rel('ytd',-12,'Last year to date'); rel('ytd',-24,'Two years ago to date'); rel('ytd',-36,'Three years ago to date'); }
    else { [3,6,12,24].forEach(n=>tpls.push({t:'range',f:-(n-1),to:0,name:'Last '+n+' months',hint:'Total of the last '+n+' months'}));
           [3,6,12,24].forEach(n=>tpls.push({t:'avg',f:-(n-1),to:0,name:'Monthly average, last '+n+' months',hint:'Average of the last '+n+' months'})); }
    const th=tpls.map(tp=>{ const v=Object.assign({}, tp); delete v.hint; let lab=null;
      try{ const sp=fromTemplate([v], state.asOf)[0]; if(sp.quarter===null || sp.year===null) return ''; lab=resolve(sp,{}).label; }catch(e){ return ''; }
      const i=add('period',v,lab,tp.hint); return '<button type="button" class="pv-chip" draggable="true" data-pi="'+i+'">'+esc(lab)+'<small>'+esc(tp.hint)+'</small></button>'; }).join('');
    const mh=Object.keys(PV_MEASURE).map(k=>{ const i=add('measure',k,PV_MEASURE[k],''); return '<button type="button" class="pv-chip" draggable="true" data-pi="'+i+'">'+esc(PV_MEASURE[k])+'</button>'; }).join('');
    PV.pal=pal;
    return {ah, dh, th, mh, nAcct:accts.length};
  }
  function pvLevelCard(axis, li){
    const l=PV.def[axis][li];
    return '<div class="pv-lv" draggable="true" data-axis="'+axis+'" data-li="'+li+'"><div class="pv-lvh"><span class="pv-grip" aria-hidden="true">⋮⋮</span><b>'+esc(PV_FIELD[l.f])+'</b>'
      + '<span class="pv-act"><button type="button" data-act="swap" title="Move to '+(axis==='rows'?'the columns':'the rows')+'">'+(axis==='rows'?'↑ Columns':'← Rows')+'</button>'
      + '<button type="button" data-act="up" title="Nest outward">▲</button><button type="button" data-act="down" title="Nest inward">▼</button><button type="button" data-act="del" title="Remove this field">✕</button></span></div>'
      + '<div class="pv-vals">'+(l.v.length ? l.v.map((v,vi)=>'<span class="pv-val" draggable="true" data-axis="'+axis+'" data-li="'+li+'" data-vi="'+vi+'">'+esc(pvItem(l.f,v).label)+'<button type="button" data-act="vx" aria-label="Remove">✕</button></span>').join('') : '<em>Nothing yet</em>')+'</div></div>';
  }
  function pvRender(){
    if(!PV || !PV.open) return;
    const pal=pvPalette();
    $('pvAcct').innerHTML=pal.ah||'<p class="pnote">No accounts match.</p>'; $('pvDim').innerHTML=pal.dh; $('pvPer').innerHTML=pal.th; $('pvMea').innerHTML=pal.mh;
    ['rows','cols'].forEach(ax=>{ $(ax==='rows'?'pvRows':'pvCols').innerHTML = PV.def[ax].length ? PV.def[ax].map((_,li)=>pvLevelCard(ax,li)).join('') : '<p class="pv-empty">'+(ax==='rows'?'Drag fields here for the rows':'Drag fields here for the columns')+'</p>'; });
    $('pvDirty').textContent = PV.dirty ? 'Unsaved changes' : '';
    pvPreview();
  }
  function pvPreview(){
    const box=$('pvTbl'); if(!box) return;
    if(typeof DATA==='undefined' || !DATA.periods.length){ box.innerHTML='<tbody><tr><td class="pnote">Loading the data…</td></tr></tbody>'; return; }
    const m=pvBuild(PV.def);
    if(!m.ok){ box.innerHTML='<tbody><tr><td class="pnote" style="padding:16px">'+esc(m.msg)+'</td></tr></tbody>'; return; }
    const h=pvHtml(m); box.innerHTML='<thead>'+h.head+'</thead><tbody>'+h.body+'</tbody>';
  }
  function pvChanged(){
    PV.dirty=true; pvRender();
    const need=neededPeriods(), have=new Set((DATA.periods||[]).map(p=>p.id));
    if(need.some(id=>!have.has(id))) loadData().then(()=>pvPreview());       // a period that is not loaded yet: fetch it, then redraw
  }
  function pvAdd(zone, f, v){
    const D=PV.def; let lv=null, from=null;
    ['rows','cols'].forEach(ax=>D[ax].forEach(l=>{ if(l.f===f){ lv=l; from=ax; } }));
    if(!lv){ lv={f, v:[]}; D[zone].push(lv); }
    else if(from!==zone){ D[from]=D[from].filter(l=>l!==lv); D[zone].push(lv); }            // the field was on the other axis: it moves with its values
    if(f==='measure' || f!=='account'){ if(f!=='account' && lv.v.some(x=>JSON.stringify(x)===JSON.stringify(v))) { pvChanged(); return; } }   // a dimension, period or measure is listed once; an account can be listed again
    lv.v.push(v); pvChanged();
  }
  function pvMoveLevel(axis, li, toAxis, beforeLi){
    const D=PV.def, [lv]=D[axis].splice(li,1);
    let at = beforeLi===undefined ? D[toAxis].length : beforeLi;
    if(toAxis===axis && beforeLi!==undefined && beforeLi>li) at--;
    D[toAxis].splice(at,0,lv); pvChanged();
  }
  // ---------- starting point for a new pivot report ----------
  // Before the pivot builder opens, the person picks a report to build from (or a blank one). A pivot report is copied as it is.
  // Any other report gives the pivot its accounts (the lines of the report) and its time periods; the pivot cannot hold lines,
  // totals or calculations, so those stay behind (the Advanced builder is the place for them).
  function pvSeedFrom(v){
    const A = state.asOf, chart = CHART_BY_NUM();
    let lines=[], cols=null, name='';
    const cut = n => (n||'Report')+' (copy)';
    if(v.indexOf('layout:d:')===0){
      const k=v.slice(7), d=defaultLayout(k); if(!d) return null;
      lines = (defaultLayoutResolved(k).lines)||[]; cols = toTemplate(buildPreset(d.cols || 'layout:'+k, A), A); name=cut(d.name);
    } else if(v.indexOf('layout:')===0){
      const r=layoutById(v.slice(7)); if(!r || !r.def || !r.def.layout) return null;
      if(r.def.layout.pivot) return {def:JSON.parse(JSON.stringify(r.def.layout.pivot)), name:cut(r.name)};
      lines = r.def.layout.lines||[]; cols = r.def.cols || toTemplate(state.cols, A); name=cut(r.name);
    } else if(v.indexOf('saved:')===0){
      const r=savedById(v); if(!r || !r.def) return null;
      lines = layoutFromIS(); cols = r.def.cols || null; name=cut(r.name);
    } else {
      const p=PRESETS.find(x=>x[0]===v); if(!p) return null;
      lines = layoutFromIS(); cols = toTemplate(buildPreset(v, A), A); name=cut(p[1]);
    }
    const nums=new Set();
    lines.forEach(l=>{ if(l && !l.ch && Array.isArray(l.a)) l.a.forEach(a=>{ const n=Array.isArray(a)?a[0]:a; if(n!==undefined && chart[n]) nums.add(n); }); });
    const per=[], seen=new Set();
    (cols||[]).forEach(t=>{ const key=JSON.stringify(t); if(seen.has(key)) return; seen.add(key);
      const it=pvItem('period', t); if(it.months && it.months.length) per.push(t); });
    const def={rows:[], cols:[]};
    if(nums.size) def.rows.push({f:'account', v:[...nums].slice(0,80)});
    if(per.length) def.cols.push({f:'period', v:per});
    def.cols.push({f:'measure', v:['amt','cpm']});
    return {def, name};
  }
  function pvStart(){
    let ov=$('pvStart');
    if(!ov){
      ov=document.createElement('div'); ov.id='pvStart'; ov.className='fs-ov'; ov.hidden=true;
      ov.innerHTML='<div class="fs-box" role="dialog" aria-modal="true" aria-labelledby="pvsT"><div class="fs-head"><h2 id="pvsT">Start this report from</h2><button type="button" class="btnx" id="pvsX" aria-label="Close">\u2715</button></div><div class="fs-body" id="pvsBody"></div></div>';
      document.body.appendChild(ov);
      const close=()=>{ ov.hidden=true; };
      $('pvsX').addEventListener('click',close);
      ov.addEventListener('click',e=>{ if(e.target===ov){ close(); return; }
        const b=e.target.closest('[data-ps]'); if(!b) return;
        let seed=null;
        if(b.dataset.ps!=='blank'){ try{ seed=pvSeedFrom(b.dataset.ps); }catch(err){ seed=null; } if(!seed) status('Could not use that report as a starting point; starting blank.', true); }
        close(); openPivotBuilder('new', seed); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !ov.hidden) close(); });
    }
    const card=(k,t,sub,cls)=>'<button type="button" class="lb-start'+(cls?' '+cls:'')+'" data-ps="'+esc(k)+'"><b>'+esc(t)+'</b><span>'+esc(sub)+'</span></button>';
    let h='<section><h3>Blank</h3><div class="lb-starts">'+card('blank','Blank report','Start with nothing','blank')+'</div></section>';
    [...$('presetSel').children].forEach(g=>{
      const items=[...g.children].filter(o=>!o.disabled && o.value!=='bs' && o.value!=='layout:new' && o.value!=='custom');
      if(!items.length) return;
      h+='<section><h3>'+esc(g.label||'')+'</h3><div class="lb-starts">'+items.map(o=>card(o.value, o.textContent, o.title||(g.label||'')+' report')).join('')+'</div></section>';
    });
    $('pvsBody').innerHTML=h; ov.hidden=false;
  }
  function openPivotBuilder(id, seed){
    if(!META.reportsReady){ status('The builder needs the saved-report custom record set up in NetSuite.', true); return; }
    const r = id!=='new' ? layoutById(id) : null;
    PV={open:true, id:r?r.id:'new', name:r?r.name:((seed && seed.name)||''), def:r ? JSON.parse(JSON.stringify(r.def.layout.pivot)) : ((seed && seed.def) || {rows:[], cols:[]}), dirty:!!(seed && !r), canDelete:!!(r&&r.canDelete), q:'', dim:'loc', per:'month'};
    let ov=$('pv');
    if(!ov){
      ov=document.createElement('div'); ov.id='pv'; ov.className='pv'; ov.setAttribute('role','dialog'); ov.setAttribute('aria-label','Pivot builder');
      ov.innerHTML='<div class="pv-head"><input id="pvName" placeholder="Name this report" maxlength="80" aria-label="Report name"><span class="pv-dirty" id="pvDirty"></span>'
        + '<div class="pv-hact"><label class="lb-chk" title="Off: a personal report only you see. On: it moves to Shared, where everyone can run it and only you can change it."><input type="checkbox" id="pvPub"> Shared</label><button type="button" class="btn sm ghost" id="pvAdv" title="Lines, totals and calculations">Advanced builder</button><button type="button" class="btn sm ghost" id="pvDel" hidden>Delete</button>'
        + '<button type="button" class="btn sm ghost" id="pvClose">Close</button><button type="button" class="btn sm" id="pvSave">Save</button></div></div>'
        + '<div class="pv-body"><aside class="pv-pal">'
        + '<section><h3>Accounts</h3><input id="pvQ" placeholder="Search accounts by number or name" autocomplete="off" aria-label="Search accounts"><div class="pv-chips" id="pvAcct"></div></section>'
        + '<section><h3>Dimensions</h3><select id="pvDimSel" aria-label="Dimension">'+Object.keys(PV_DIMS).map(k=>'<option value="'+k+'"'+(k==='loc'?' selected':'')+'>'+PV_DIMS[k].label+'</option>').join('')+'</select><button type="button" class="btn sm ghost" id="pvDimAll">Add all</button><div class="pv-chips" id="pvDim"></div></section>'
        + '<section><h3>Time periods</h3><select id="pvPerSel" aria-label="Kind of time period"><option value="month" selected>Months</option><option value="quarter">Quarters</option><option value="year">Fiscal years</option><option value="ytd">Year to date</option><option value="range">Totals and averages</option></select>'
        + '<div class="pv-chips" id="pvPer"></div><div class="pv-quick"><button type="button" class="btn sm ghost" data-quick="m6">Last 6 months</button><button type="button" class="btn sm ghost" data-quick="m12">Last 12 months</button><button type="button" class="btn sm ghost" data-quick="q4">Last 4 quarters</button><button type="button" class="btn sm ghost" data-quick="y3">Last 3 years</button></div></section>'
        + '<section><h3>Measures</h3><div class="pv-chips" id="pvMea"></div></section></aside>'
        + '<main class="pv-main"><section class="pv-zone pv-zone-cols" data-zone="cols"><h3>Columns <small>across the top</small></h3><div class="pv-levels pv-across" id="pvCols"></div></section>'
        + '<div class="pv-lower"><section class="pv-zone pv-zone-rows" data-zone="rows"><h3>Rows <small>down the side</small></h3><div class="pv-levels" id="pvRows"></div></section>'
        + '<section class="pv-prev"><h3>Preview</h3><div class="pv-scroll"><table class="stmt uniform-pv" id="pvTbl"></table></div></section></div></main></div>';
      document.body.appendChild(ov);
      pvWire(ov);
    }
    $('pvName').value=PV.name; $('pvPub').checked=!!(r && r.def.pub); $('pvDel').hidden=!PV.canDelete; $('pvQ').value=''; $('pvDimSel').value='loc'; $('pvPerSel').value='month';
    ov.hidden=false; document.body.classList.add('pv-on'); pvRender();
    if(typeof DATA!=='undefined' && !(DATA.periods||[]).length) loadData().then(()=>pvPreview());
  }
  function pvClose(force){
    if(!force && PV && PV.dirty && !confirm('Close without saving your changes?')) return;
    const ov=$('pv'); if(ov) ov.hidden=true; document.body.classList.remove('pv-on'); if(PV) PV.open=false;
  }
  function pvWire(ov){
    $('pvClose').addEventListener('click',()=>pvClose(false));
    $('pvAdv').addEventListener('click',()=>{ if(PV.dirty && !confirm('Leave this pivot without saving?')) return; 
      // a new pivot started from a report on screen: the advanced builder starts from that report, as before
      const seed = PV.id==='new' ? (isLayout() && defaultLayout(state.layoutId) ? state.layoutId : (!isBS() ? 'is' : null)) : null;
      pvClose(true); openBuilder(null, seed||undefined); });
    $('pvPub').addEventListener('change',()=>{ PV.dirty=true; $('pvDirty').textContent='Unsaved changes'; });
    $('pvName').addEventListener('input',e=>{ PV.name=e.target.value; PV.dirty=true; $('pvDirty').textContent='Unsaved changes'; });
    $('pvQ').addEventListener('input',e=>{ PV.q=e.target.value; const p=pvPalette(); $('pvAcct').innerHTML=p.ah||'<p class="pnote">No accounts match.</p>'; $('pvDim').innerHTML=p.dh; $('pvPer').innerHTML=p.th; $('pvMea').innerHTML=p.mh; });
    $('pvPerSel').addEventListener('change',e=>{ PV.per=e.target.value; const p=pvPalette(); $('pvPer').innerHTML=p.th; $('pvAcct').innerHTML=p.ah||''; $('pvDim').innerHTML=p.dh; $('pvMea').innerHTML=p.mh; });
    $('pvDimSel').addEventListener('change',e=>{ PV.dim=e.target.value; const p=pvPalette(); $('pvDim').innerHTML=p.dh; $('pvAcct').innerHTML=p.ah||''; $('pvPer').innerHTML=p.th; $('pvMea').innerHTML=p.mh; });
    $('pvDimAll').addEventListener('click',()=>{ PV.pal.filter(x=>x.f===PV.dim).forEach(x=>{ const D=PV.def; let lv=null; ['rows','cols'].forEach(ax=>D[ax].forEach(l=>{ if(l.f===x.f) lv=l; })); if(!lv){ lv={f:x.f,v:[]}; D.rows.push(lv); } if(!lv.v.includes(x.v)) lv.v.push(x.v); }); pvChanged(); });
    ov.addEventListener('click',e=>{
      const q=e.target.closest('[data-quick]');
      if(q){ const k=q.dataset.quick, o=[]; const n={m6:6,m12:12,q4:4,y3:3}[k], t=k[0]==='m'?'month':k[0]==='q'?'quarter':'year';
        for(let i=n-1;i>=0;i--) o.push({t, o:-i}); o.forEach(v=>{ const lv=(PV.def.cols.concat(PV.def.rows)).find(l=>l.f==='period'); if(lv && lv.v.some(x=>JSON.stringify(x)===JSON.stringify(v))) return; pvAdd(lv && PV.def.rows.includes(lv) ? 'rows' : 'cols','period',v); }); return; }
      const chip=e.target.closest('.pv-chip');
      if(chip){ const it=PV.pal[+chip.dataset.pi]; pvAdd(PV_DEFAULT_ZONE[it.f]||'rows', it.f, it.v); return; }
      const act=e.target.closest('[data-act]'); if(!act) return;
      const card=act.closest('.pv-lv'), val=act.closest('.pv-val');
      if(act.dataset.act==='vx'){ const ax=val.dataset.axis, li=+val.dataset.li, vi=+val.dataset.vi; PV.def[ax][li].v.splice(vi,1); if(!PV.def[ax][li].v.length) PV.def[ax].splice(li,1); pvChanged(); return; }
      const ax=card.dataset.axis, li=+card.dataset.li;
      if(act.dataset.act==='del'){ PV.def[ax].splice(li,1); pvChanged(); }
      else if(act.dataset.act==='swap'){ pvMoveLevel(ax, li, ax==='rows'?'cols':'rows'); }
      else if(act.dataset.act==='up' && li>0){ pvMoveLevel(ax, li, ax, li-1); }
      else if(act.dataset.act==='down' && li<PV.def[ax].length-1){ pvMoveLevel(ax, li, ax, li+2); }
    });
    // drag and drop: palette chips and levels onto either axis; values reorder within their level
    let drag=null;
    ov.addEventListener('dragstart',e=>{
      const chip=e.target.closest('.pv-chip'), val=e.target.closest('.pv-val'), lv=e.target.closest('.pv-lv');
      drag = chip ? {k:'pal', i:+chip.dataset.pi} : val ? {k:'val', ax:val.dataset.axis, li:+val.dataset.li, vi:+val.dataset.vi} : lv ? {k:'lvl', ax:lv.dataset.axis, li:+lv.dataset.li} : null;
      if(!drag){ e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain', JSON.stringify(drag)); e.dataTransfer.effectAllowed='copyMove';
    });
    ov.addEventListener('dragover',e=>{ if(e.target.closest('[data-zone]')){ e.preventDefault(); e.target.closest('[data-zone]').classList.add('over'); } });
    ov.addEventListener('dragleave',e=>{ const z=e.target.closest('[data-zone]'); if(z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
    ov.addEventListener('drop',e=>{
      const z=e.target.closest('[data-zone]'); if(!z) return; e.preventDefault(); z.classList.remove('over');
      let d=drag; try{ d=d||JSON.parse(e.dataTransfer.getData('text/plain')); }catch(x){} drag=null; if(!d) return;
      const zone=z.dataset.zone, onVal=e.target.closest('.pv-val'), onLv=e.target.closest('.pv-lv');
      if(d.k==='pal'){ const it=PV.pal[d.i]; pvAdd(zone, it.f, it.v); }
      else if(d.k==='lvl'){ pvMoveLevel(d.ax, d.li, zone, onLv && onLv.dataset.axis===zone ? +onLv.dataset.li : undefined); }
      else if(d.k==='val' && onVal && onVal.dataset.axis===d.ax && +onVal.dataset.li===d.li){
        const arr=PV.def[d.ax][d.li].v, [x]=arr.splice(d.vi,1); let at=+onVal.dataset.vi; if(at>d.vi) at--; arr.splice(at,0,x); pvChanged();
      }
    });
    $('pvDel').addEventListener('click',()=>{
      const r=layoutById(PV.id); if(!r || !confirm('Delete the report “'+r.name+'”? This removes it for everyone.')) return;
      try{ const res=post('deletereport',{id:r.id}); SAVED=res.reports; pvClose(true);
        Object.assign(state,{preset:'monthend', kind:'is', layoutId:null}); state.cols=buildPreset('monthend', state.asOf); resetExpansion(); applyColumns(); renderReportBar(); status('Deleted the report “'+r.name+'”.'); }
      catch(err){ status(err.message,true); }
    });
    $('pvSave').addEventListener('click',()=>{
      const name=$('pvName').value.trim().replace(/\s+/g,' ');
      if(!name){ status('Give the report a name.', true); $('pvName').focus(); return; }
      if(![].concat(PV.def.rows,PV.def.cols).some(l=>l.f==='account' && l.v.length)){ status('Add at least one account first.', true); return; }
      $('pvSave').disabled=true;
      try{
        const params={name, def:JSON.stringify({kind:'layout', pub:$('pvPub').checked, layout:{lines:[], pages:[{n:'All profit centers', f:{}}], pivot:PV.def}})};
        if(PV.id!=='new') params.id=PV.id;
        let res=post('savereport', params);
        if(res.ok===false){ if(!confirm(res.message+' Replace it with this report?')){ return; } params.overwrite='T'; res=post('savereport', params); }
        SAVED=res.reports; PV.id=res.id; PV.name=name; PV.dirty=false; PV.canDelete=true;
        Object.assign(state,{layoutId:res.id, preset:'layout:'+res.id, kind:'layout', page:0});
        pvClose(true); renderReportBar(); resetExpansion();
        if(DATA && DATA.periods.length) loadData().then(()=>renderAll()); status('Saved the report “'+name+'”.');
      } catch(err){ status(err.message,true); }
      finally{ $('pvSave').disabled=false; }
    });
    document.addEventListener('keydown',e=>{ if(e.key==='Escape' && PV && PV.open && !e.target.closest('input,select,textarea')) pvClose(false); });
  }
  $('pageSel').addEventListener('change',e=>{ state.page=+e.target.value; renderAll(); });
  // Builder: changes the report on screen when it is one of your saved reports; otherwise starts a new one,
  // from a copy of a default report when one is open, or from a choice of starting points
  $('mBuilder').addEventListener('click',()=>{
    if(LDRAFT){ closeBuilder(false); return; }
    if(!META.reportsReady){ status('The builder needs the saved-report custom record set up in NetSuite.', true); return; }
    const lr = isLayout() ? layoutById(state.layoutId) : null;
    const sr = state.preset.indexOf('saved:')===0 ? savedById(state.preset) : null;
    if(lr && lr.def.layout.pivot){ openPivotBuilder(lr.id); return; }
    if(lr && lr.canDelete) openBuilder(lr.id);
    else if(sr && sr.canDelete) openBuilder(sr.id);
    else pvStart();                                  // every other report starts in the simple (pivot) builder, after choosing a report to build from; Advanced builder is one click away
  });
  // settings
  try{ applyTheme(!DASH && localStorage.getItem('ntsRepTheme')==='dark'); }catch(e){}      // the dashboard portlet is always light
  $('setBtn').addEventListener('click',e=>{ e.stopPropagation(); const open=$('setPanel').hidden; $('setPanel').hidden=!open; $('setBtn').setAttribute('aria-expanded', String(open)); });
  document.addEventListener('click',e=>{ if(!$('setPanel').hidden && !e.target.closest('#setMenu')){ $('setPanel').hidden=true; $('setBtn').setAttribute('aria-expanded','false'); } });
  $('darkTog').addEventListener('change',e=>{ applyTheme(e.target.checked); if(LAST.C && !$('graphWrap').hidden) renderGraph(LAST.C,LAST.K); try{ localStorage.setItem('ntsRepTheme', e.target.checked?'dark':'light'); }catch(_){} });
  $('stepOut').addEventListener('click',()=>stepLevel(-1));
  $('saveRep').addEventListener('click', openSave);
  $('delRep').addEventListener('click', doDelete);
  $('saveGo').addEventListener('click', ()=>doSave(false));
  $('saveReplace').addEventListener('click', ()=>doSave(true));
  $('saveCancel').addEventListener('click', closeSave);
  $('saveName').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); ($('saveReplace').hidden ? doSave(false) : doSave(true)); } });
  $('saveDlg').addEventListener('click', e=>{ if(e.target.id==='saveDlg') closeSave(); });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape' && !$('saveDlg').hidden) closeSave(); });
  $('colBtn').addEventListener('click',e=>{
    e.stopPropagation();
    if($('colPanel').hidden){ renderColPanel(); $('colPanel').hidden=false; $('colBtn').setAttribute('aria-expanded','true'); }
    else closeColPanel();
  });
  $('colPanel').addEventListener('click',e=>{
    e.stopPropagation();
    const mv=e.target.closest('[data-mv]'), rm=e.target.closest('[data-rm]');
    if(mv){ const i=+mv.dataset.i, j=i+(+mv.dataset.mv); const c=state.cols; [c[i],c[j]]=[c[j],c[i]];
            state.preset='custom'; colsDirty=true; renderReportBar(); return; }
    if(rm){ const gone=state.cols[+rm.dataset.rm].uid;
            // a comparison can't outlive either column it compares
            state.cols=state.cols.filter(c=>c.uid!==gone && !(isCompare(c.type) && (c.a===gone||c.b===gone)));
            state.preset='custom'; colsDirty=true; renderReportBar(); return; }
    if(e.target.closest('#addCol')){ addColumnFromForm(); return; }
    if(e.target.closest('#colDone')){ closeColPanel(); }
  });
  // Drag to reorder. HTML5 drag and drop on the list rows; the arrows remain for keyboard use.
  // Auto-scroll runs on a timer while the pointer is near the list's edges, so it doesn't depend on
  // how often the browser fires dragover. Dropping above or below the list puts the column first or last.
  let dragFrom=null, dragY=null, scrollTimer=null;
  const clearDrop = () => document.querySelectorAll('#clist li.drop-before, #clist li.drop-after')
    .forEach(li=>li.classList.remove('drop-before','drop-after'));
  function dropTarget(e){
    const list=$('clist'); if(!list) return null;
    const lis=[...list.querySelectorAll('li[draggable]')]; if(!lis.length) return null;
    let best=null;            // columns run left to right, as on the report
    lis.forEach(l=>{ const r=l.getBoundingClientRect(), mid=r.left+r.width/2, d=Math.abs(e.clientX-mid)+Math.abs(e.clientY-(r.top+r.height/2))/4;
      if(!best || d<best.d) best={d, i:+l.dataset.i, pos: e.clientX<mid ? 'before' : 'after'}; });
    return best;
  }
  function stopDrag(){
    dragFrom=null; dragY=null; clearDrop();
    if(scrollTimer){ clearInterval(scrollTimer); scrollTimer=null; }
    document.querySelectorAll('#clist li.dragging').forEach(li=>li.classList.remove('dragging'));
  }
  $('colPanel').addEventListener('dragstart',e=>{
    const li=e.target.closest && e.target.closest('#clist li[draggable]'); if(!li) return;
    dragFrom=+li.dataset.i; li.classList.add('dragging');
    e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain', String(dragFrom));
    scrollTimer=setInterval(()=>{
      const list=$('clist'); if(dragY===null || !list) return;
      const b=list.getBoundingClientRect(), edge=48;
      if(dragY < b.left+edge)        list.scrollLeft -= Math.min(24, Math.max(4, (b.left+edge-dragY)/2));
      else if(dragY > b.right-edge)  list.scrollLeft += Math.min(24, Math.max(4, (dragY-b.right+edge)/2));
    }, 20);
  });
  document.addEventListener('dragover',e=>{ if(dragFrom!==null) dragY=e.clientX; }, true);
  $('colPanel').addEventListener('dragover',e=>{
    if(dragFrom===null) return;
    e.preventDefault(); e.dataTransfer.dropEffect='move';
    const t=dropTarget(e); clearDrop();
    if(t){ const li=document.querySelector('#clist li[data-i="'+t.i+'"]'); if(li) li.classList.add('drop-'+t.pos); }
  });
  $('colPanel').addEventListener('drop',e=>{
    if(dragFrom===null) return;
    e.preventDefault();
    const t=dropTarget(e), from=dragFrom;
    if(t){
      let to = t.i + (t.pos==='after' ? 1 : 0);
      if(from < to) to--;
      if(to!==from){
        const c=state.cols.splice(from,1)[0]; state.cols.splice(to,0,c);
        state.preset='custom'; colsDirty=true;
        const top=$('clist').scrollTop; stopDrag(); renderReportBar(); $('clist').scrollTop=top; return;
      }
    }
    stopDrag();
  });
  $('colPanel').addEventListener('dragend', stopDrag);
  $('colPanel').addEventListener('change',e=>{
    if(e.target.id==='addType') $('addParams').innerHTML=paramHtml(e.target.value);
  });
  document.addEventListener('click',e=>{ if(!e.target.closest('#colMenu')) closeColPanel(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeColPanel(); });

  // ---------- drill-down ----------
  let LAST={C:null,K:null}, STMT_ROWS=[], DRILL=null, BSK=null;
  const TX_URL = id => '/app/accounting/transactions/transaction.nl?id='+encodeURIComponent(id);
  // Where a transaction's Order ID opens: Service/Repairs invoices in TMT, Sales invoices in Integrity, AP invoices on TMT's purchase page,
  // GL entries on TMT's repair page
  const EXT_URL = (kind, oid) => {
    const o=encodeURIComponent(oid);
    return kind==='integrity'   ? 'https://integrity.nussbaum.com/move/'+o
         : kind==='tmtpurchase' ? 'https://tmt.nussbaum.com/AMSApp/Orders/PurchaseCreate.aspx?OrderId='+o
         : kind==='tmtrepair'   ? 'https://tmt.nussbaum.com/AMSApp/Orders/RepairCreate.aspx?OrderId='+o
         :                        'https://tmt.nussbaum.com/AMSApp/Orders/InvoiceDetail.aspx?OrderId='+o;
  };
  const usd2 = n => (n<0?'(':'')+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+(n<0?')':'');
  const int0 = n => Math.round(n).toLocaleString('en-US');
  const DIMKEY = {deps:'dep', locs:'loc', mods:'mode', svcs:'svc'};
  // the statement's filters, sent only when narrowed; 0 means untagged
  function drillFilters(){
    const f={}, all=present(2);
    const cls=all.filter(c=>state.pcs.has(c));
    if(cls.length!==all.length) f.cls=cls.join(',');
    Object.keys(DIMKEY).forEach(k=>{ const F=FILTERS.find(x=>x.key===k); if(state[k].size!==allIds(F).length) f[DIMKEY[k]]=[...state[k]].join(','); });
    return f;
  }
  // exactly the profit centers whose miles count in this column
  function milesClasses(ci){
    const r=LAST.K.R[ci], C=LAST.C;
    return Object.keys(C.pcMiles).map(Number).filter(c=>LAST.K.agg(C.pcMiles[c], r) > 0);
  }
  // open the drill panel for a list of accounts, independent of a statement row
  function openDrillAccounts(ids, label, ci, g){
    if(!ids || !ids.length) return;
    openDrill(null, ci, 'gl', {ids, label, num:'', g:g||0});
  }
  // drill over a period set that isn't a statement column (from a flag or Review)
  function openDrillMonths(ids, label, g, colObj){
    if(!ids || !ids.length || typeof ids[0]!=='number') return;
    DRILL={row:{ids, label, num:'', g:g||0}, col:-1, colObj, mode:'gl', entries:{}};
    $('drill').hidden=false; document.body.style.overflow='hidden'; $('drillClose').focus();
    fetchDrill();
  }
  function openDrill(ri, ci, mode, synth){
    const row = synth || STMT_ROWS[ri]; if(!row) return;
    if(mode==='gl' && !(row.ids && row.ids.length)) return;
    const R=LAST.K.R[ci]; if(!R || isCompare(R.kind) || R.empty) return;
    DRILL={row, col:ci, mode, entries:{}};
    $('drill').hidden=false; document.body.style.overflow='hidden'; $('drillClose').focus();
    fetchDrill();
  }
  // balance sheet: the entries behind an amount, from the start of the books through that column's date
  function openBsDrill(ri, ci){
    const row=STMT_ROWS[ri], K=BSK; if(!row || !K || !(row.ids && row.ids.length)) return;
    const R=K.R[ci]; if(!R || isCompare(R.kind) || R.empty) return;
    DRILL={row, col:ci, mode:'gl', bs:true, K, entries:{}};
    $('drill').hidden=false; document.body.style.overflow='hidden'; $('drillClose').focus();
    fetchDrill();
  }
  function closeDrill(){ $('drill').hidden=true; document.body.style.overflow=''; DRILL=null; }
  function fetchDrill(){
    const d=DRILL, r=d.colObj || (d.bs ? d.K : LAST.K).R[d.col], miles=d.mode==='miles';
    if(miles || !d.view) d.view='tx';
    const dv=d.view;
    $('drillView').hidden=miles;
    document.querySelectorAll('#drillView button').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.dv===dv)));
    $('drillKind').textContent = miles ? 'Miles' : (dv==='dims' ? 'By dimension' : 'Transactions');
    $('drillTitle').textContent = miles ? 'Statistical entries — account '+(META.milesAccount||'') : ((d.row.num ? d.row.num+'  ' : '')+d.row.label);
    $('drillSub').textContent = d.bs ? ('As of '+r.label+' — everything posted through that date') : r.label;
    $('drillSum').textContent='Loading…'; $('drillRows').innerHTML=''; $('drillFoot').innerHTML=''; $('drillHead').innerHTML='';
    $('drillXlsx').disabled=true;
    if(dv==='dims' && d.dres){ renderDrill(); $('drillXlsx').disabled=false; return; }
    if(dv==='tx' && d.res){ renderDrill(); $('drillXlsx').disabled=false; return; }
    const params={kind:d.mode, periods:(d.bs ? [r.months[0]] : r.months).join(','), subs:[...state.subs].join(',')};
    if(d.bs){ params.asof='1'; params.accounts=d.row.ids.join(','); }
    else if(miles) params.cls = milesClasses(d.col).join(',');
    else {
      params.accounts=d.row.ids.join(',');
      const f=drillFilters();
      if(d.row.dims && d.row.dims.subs) f.subs=params.subs;
      if(d.row.dims) Object.keys(d.row.dims).forEach(k=>{      // a layout line: its page's locations and its account's dimension
        if(f[k]){ const have=new Set(f[k].split(',')); const both=d.row.dims[k].split(',').filter(x=>have.has(x)); f[k]= both.length ? both.join(',') : d.row.dims[k]; }
        else f[k]=d.row.dims[k];
      });
      Object.assign(params, f);
      if(dv==='dims') params.by='dims';
    }
    try{
      const res=call('detail', params);
      if(DRILL!==d) return;
      if(dv==='dims') d.dres=res; else d.res=res;
      if(d.view===dv){ renderDrill(); $('drillXlsx').disabled=false; }
    }catch(e){ if(DRILL===d) $('drillSum').textContent=e.message; }
  }
  function drillNumbers(){
    const d=DRILL, res=d.res, K=d.bs ? d.K : LAST.K, r=d.colObj || K.R[d.col], miles=d.mode==='miles';
    const sg = d.bs ? bsSide(d.row.g) : ((!miles && d.row.g===0) ? -1 : 1);   // as the statement reads: revenue, liabilities and equity positive
    const n = r.kind==='avg' ? r.months.length : 1;
    const total = res.total*sg;
    // a drill opened from Review has no statement row behind it, so there is nothing to tie to
    const cell = d.colObj ? null : miles ? K.miles[d.col] : (d.row.vals ? d.row.vals[d.col] : null);
    const shown = (cell===null||cell===undefined) ? null : cell*n; // an average is checked against the sum behind it
    return {d, res, r, miles, sg, n, total, shown, diff: shown===null ? null : total-shown};
  }
  const drillSign = d => d.bs ? bsSide(d.row.g) : ((d.mode!=='miles' && d.row.g===0) ? -1 : 1);
  // the same selection totalled for each dimension, with no transaction detail
  function renderDrillDims(){
    const d=DRILL, res=d.dres, sg=drillSign(d), r=d.colObj || (d.bs ? d.K : LAST.K).R[d.col], n=r.kind==='avg' ? r.months.length : 1;
    const total=res.total*sg, f=v=>'$'+usd2(v);
    $('drillSum').innerHTML = res.count.toLocaleString('en-US')+' '+(res.count===1?'transaction':'transactions')+'  total '+f(total)
      + (r.kind==='avg' ? ' over '+n+' months, a monthly average of '+f(total/n) : '')+'  each dimension adds up to this total';
    $('drillHead').innerHTML='<tr><th>Name</th><th class="dn">Transactions</th><th class="dn">Amount</th></tr>';
    let h='';
    d.dopen = d.dopen || {};                                   // each dimension opens and closes on its own; all start closed
    res.groups.forEach(g=>{
      const open = d.dopen[g.key]===true;
      // the heading carries the section's own totals, so a closed section still shows its figures
      const gTot = g.rows.reduce((t,x)=>t+x.amount,0)*sg;
      h+='<tr class="dimh"><td><button type="button" class="dimtog" data-dk="'+esc(g.key)+'" aria-expanded="'+open+'" aria-label="'+(open?'Collapse ':'Expand ')+esc(g.label)+'">'
        + '<span class="ch">'+(open?'\u25be':'\u25b8')+'</span><span>'+esc(g.label)+'</span></button></td>'
        + (g.error ? '<td></td><td></td>' : '<td class="dn">'+res.count.toLocaleString('en-US')+'</td><td class="dn '+(gTot<0?'neg':'')+'">'+usd2(gTot)+'</td>')
        + '</tr>';
      if(!open) return;
      if(g.error){ h+='<tr><td colspan="3" class="dim">'+esc(g.error)+'</td></tr>'; return; }
      g.rows.forEach(x=>{ const a=x.amount*sg; h+='<tr><td>'+esc(x.name)+'</td><td class="dn dim">'+x.tx.toLocaleString('en-US')+'</td><td class="dn '+(a<0?'neg':'')+'">'+usd2(a)+'</td></tr>'; });
    });
    $('drillRows').innerHTML = h || '<tr><td colspan="3" class="dim">Nothing posted for this selection.</td></tr>';
    $('drillFoot').innerHTML='<tr><td>Total</td><td class="dn">'+res.count.toLocaleString('en-US')+'</td><td class="dn '+(total<0?'neg':'')+'">'+usd2(total)+'</td></tr>';
  }
  function renderDrill(){
    if(DRILL && DRILL.view==='dims' && DRILL.dres) return renderDrillDims();
    const {res, r, miles, sg, n, total, shown, diff} = drillNumbers();
    const f = miles ? int0 : (v=>'$'+usd2(v));
    // Nothing is shown when the list agrees with the statement; a difference is still called out.
    let tie='';
    if(shown!==null && Math.abs(diff) >= 1) tie = '<span class="bad">Differs from the statement by '+(miles?int0(diff):usd2(diff))+'</span>'
        + (miles && opsNarrowed() ? ' — miles are prorated under the location, mode and service type filters, and entries show full miles' : '');
    $('drillSum').innerHTML = res.count.toLocaleString('en-US')+' '+(miles ? (res.count===1?'entry':'entries') : (res.count===1?'transaction':'transactions'))
      + ' · total '+f(total)
      + (r.kind==='avg' ? ' over '+n+' months, a monthly average of '+f(total/n) : '')
      + (tie ? ' · '+tie : '')
      + (res.truncated ? ' · showing the '+res.rows.length.toLocaleString('en-US')+' most recent; the total covers all of them' : '');
    const link = x => '<a href="'+TX_URL(x.id)+'" target="_blank" rel="noopener" title="Open in NetSuite">'+esc(x.num||('#'+x.id))+'</a>';
    if(miles){
      $('drillHead').innerHTML='<tr><th>Date</th><th>Entry</th><th>Miles</th></tr>';
      $('drillRows').innerHTML=res.rows.map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+link(x)+'</td><td>'+int0(x.amount)+'</td></tr>').join('');
      $('drillFoot').innerHTML='<tr><td colspan="2">Total</td><td>'+int0(total)+'</td></tr>';
    } else {
      $('drillHead').innerHTML='<tr><th class="cv"></th><th>Date</th><th>Type</th><th>Number</th><th>Memo</th><th>Lines</th><th>Amount</th></tr>';
      $('drillRows').innerHTML=res.rows.map(x=>{ const a=x.amount*sg;
        return '<tr class="drow" data-id="'+x.id+'"><td class="cv"><button type="button" class="dchev" aria-expanded="false" aria-label="Show the lines of '
          + esc(x.num||('#'+x.id))+'">▸</button></td><td>'+esc(x.date)+'</td><td class="dim">'+esc(x.type)+'</td><td>'+link(x)+'</td>'
          + '<td class="memo">'+esc(x.memo)+'</td><td class="dim">'+x.lines+'</td>'
          + '<td class="'+(a<0?'neg':'')+'">'+usd2(a)+'</td></tr>'; }).join('');
      $('drillFoot').innerHTML='<tr><td colspan="6">Total</td><td class="'+(total<0?'neg':'')+'">'+usd2(total)+'</td></tr>';
    }
    if(!res.rows.length) $('drillRows').innerHTML='<tr><td colspan="7" class="dim">Nothing posted for this selection.</td></tr>';
  }
  // ---------- expanding a transaction in the drill-down ----------
  // Click a row (or its arrow) to see the entry's debits and credits in place; the number still opens the
  // real NetSuite page, and so does the link inside the expanded entry. Lines are fetched once per entry.
  const dxKey = id => String(id);
  function dxRender(id){
    const d=DRILL; if(!d) return;
    const st=d.entries[dxKey(id)], cell=document.querySelector('tr.dx[data-for="'+id+'"] .dxbox'); if(!st||!cell) return;
    if(st.loading){ cell.innerHTML='<p class="dxmsg">Loading the lines…</p>'; return; }
    if(st.error){ cell.innerHTML='<p class="dxmsg bad">'+esc(st.error)+'</p>'; return; }
    const e=st.data, mineIds=new Set(d.row.ids||[]);
    const nMine=e.lines.filter(l=>l.mine).length, canFilter = nMine>0 && nMine<e.lines.length;
    const lines = (st.only && canFilter) ? e.lines.filter(l=>l.mine) : e.lines;
    const dims=[['cls','Profit center'],['dep','Department'],['loc','Location'],['md','Mode'],['svc','Service type']]
      .filter(([k])=>lines.some(l=>l[k]));
    if(new Set(e.lines.map(l=>l.sub)).size>1) dims.push(['sub','Subsidiary']);
    const amt = v => v ? usd2(v) : '';
    let dr=0, cr=0; lines.forEach(l=>{ dr+=l.dr; cr+=l.cr; });
    cell.innerHTML =
      '<div class="dxh"><span><b>'+esc(e.num||('#'+e.id))+'</b> · '+(st.only&&canFilter ? lines.length+' of '+e.count : e.count)+' line'+(e.count===1?'':'s')
      + (e.truncated ? ' (showing the first '+e.lines.length+')' : '')+'</span><span class="dxa">'
      + (canFilter ? '<button type="button" class="dxonly" data-id="'+id+'">'+(st.only ? 'Show all '+e.count+' lines' : 'Only this account’s '+nMine+' line'+(nMine===1?'':'s'))+'</button>' : '')
      + (e.lookup ? '<a href="'+esc(e.lookup)+'" target="_blank" rel="noopener">Open in Vendor Lookup \u2197</a>' : '')
      + (e.orderId ? '<a href="'+EXT_URL(e.ext, e.orderId)+'" target="_blank" rel="noopener">Open in '+(e.ext==='integrity' ? 'Integrity' : 'TMT')+' \u2197</a>' : '')
      + '<a href="'+TX_URL(id)+'" target="_blank" rel="noopener">Open in NetSuite ↗</a></span></div>'
      + '<table class="dxt"><thead><tr><th>Account</th><th>Memo</th>'+dims.map(([,l])=>'<th>'+l+'</th>').join('')+'<th class="n">Debit</th><th class="n">Credit</th></tr></thead><tbody>'
      + lines.map(l=>'<tr'+(l.mine?' class="mine"':'')+'><td><span class="anum">'+esc(l.num)+'</span>'+esc(l.name)+'</td><td class="memo">'+esc(l.memo)+'</td>'
          + dims.map(([k])=>'<td class="dim">'+esc(l[k])+'</td>').join('')+'<td class="n">'+amt(l.dr)+'</td><td class="n">'+amt(l.cr)+'</td></tr>').join('')
      + '</tbody><tfoot><tr><td colspan="'+(2+dims.length)+'">Total</td><td class="n">'+usd2(dr)+'</td><td class="n">'+usd2(cr)+'</td></tr></tfoot></table>';
  }
  function dxToggle(tr){
    const d=DRILL; if(!d) return;
    const id=tr.dataset.id, chev=tr.querySelector('.dchev');
    let dx=tr.nextElementSibling; if(dx && !(dx.classList.contains('dx') && dx.dataset.for===id)) dx=null;
    if(dx){ const open=dx.hidden; dx.hidden=!open; chev.setAttribute('aria-expanded', String(open)); tr.classList.toggle('open', open); return; }
    dx=document.createElement('tr'); dx.className='dx'; dx.dataset.for=id;
    dx.innerHTML='<td></td><td colspan="6"><div class="dxbox"></div></td>';
    tr.after(dx); chev.setAttribute('aria-expanded','true'); tr.classList.add('open');
    let st=d.entries[dxKey(id)];
    if(st && st.data){ dxRender(id); return; }
    st=d.entries[dxKey(id)]={loading:true}; dxRender(id);
    try{
      const e=call('entry', {id, accounts:(d.row.ids||[]).filter(x=>typeof x==='number').join(',')||'',
                                   subs:[...state.subs].join(',')});
      if(DRILL!==d) return;
      d.entries[dxKey(id)]={data:e, only:false};
    }catch(err){ if(DRILL!==d) return; d.entries[dxKey(id)]={error:err.message}; }
    dxRender(id);
  }
  $('drillRows').addEventListener('click',e=>{
    const dt=e.target.closest('.dimtog');
    if(dt){ const d=DRILL; if(d && d.dres){ d.dopen=d.dopen||{}; d.dopen[dt.dataset.dk] = d.dopen[dt.dataset.dk]!==true; renderDrillDims(); const b=document.querySelector('.dimtog[data-dk="'+dt.dataset.dk+'"]'); if(b) b.focus(); } return; }
    const only=e.target.closest('.dxonly');
    if(only){ const st=DRILL&&DRILL.entries[dxKey(only.dataset.id)]; if(st&&st.data){ st.only=!st.only; dxRender(only.dataset.id); } return; }
    if(e.target.closest('a')||e.target.closest('.dx')) return;       // the number and the in-entry link open NetSuite
    const tr=e.target.closest('tr.drow'); if(tr) dxToggle(tr);
  });

  function exportDrillDims(){
    const d=DRILL, res=d.dres, sg=drillSign(d), r=d.colObj || (d.bs ? d.K : LAST.K).R[d.col];
    const rows=[[{v:$('drillTitle').textContent,s:'title'}],[{v:$('drillSub').textContent,s:'muted'}],[{v:$('drillSum').textContent,s:'muted'}],[]];
    rows.push(['Dimension','Name','Transactions','Amount'].map(v=>({v,s:'bold'})));
    res.groups.forEach(g=>g.rows.forEach(x=>rows.push([g.label, x.name, x.tx, {v:Math.round(x.amount*sg*100)/100, s:'amt'}])));
    rows.push([{v:'Total',s:'bold'},null,{v:res.count,s:'amtBold'},{v:Math.round(res.total*sg*100)/100,s:'amtBold'}]);
    const name='Drilldown_ByDimension_'+(d.row.num||'Accounts')+'_'+r.label.replace(/[^A-Za-z0-9]+/g,'');
    download(new Blob([XLSX.build([{name:'By dimension', rows, widths:[18,32,14,15], freeze:{rows:5}}])],
      {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), name+'.xlsx');
  }
  function exportDrill(){
    if(DRILL && DRILL.view==='dims' && DRILL.dres) return exportDrillDims();
    const {d, res, r, miles, sg, total} = drillNumbers();
    const rows=[[{v:$('drillTitle').textContent,s:'title'}],[{v:$('drillSub').textContent,s:'muted'}],
      [{v:$('drillSum').textContent,s:'muted'}],[]];
    if(miles){
      rows.push(['Date','Entry','Period','Miles'].map(v=>({v,s:'bold'})));
      res.rows.forEach(x=>rows.push([x.date, x.num||('#'+x.id), x.period, {v:Math.round(x.amount),s:'amt'}]));
      rows.push([{v:'Total',s:'bold'},null,null,{v:Math.round(total),s:'amtBold'}]);
    } else {
      rows.push(['Date','Type','Number','Name','Memo','Period','Lines','Amount','Internal ID'].map(v=>({v,s:'bold'})));
      res.rows.forEach(x=>rows.push([x.date, x.type, x.num||('#'+x.id), x.entity, x.memo, x.period, x.lines,
                                     {v:Math.round(x.amount*sg*100)/100,s:'amt'}, x.id]));
      rows.push([{v:'Total',s:'bold'},null,null,null,null,null,null,{v:Math.round(total*100)/100,s:'amtBold'}]);
    }
    const widths = miles ? [12,18,14,14] : [12,18,16,30,40,14,7,15,11];
    const name = 'Drilldown_'+(miles?'Miles':(d.row.num||'Accounts'))+'_'+r.label.replace(/[^A-Za-z0-9]+/g,'');
    download(new Blob([XLSX.build([{name:'Transactions', rows, widths, freeze:{rows:5}}])],
      {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), name+'.xlsx');
  }
  $('drillClose').addEventListener('click',closeDrill);
  $('drillView').addEventListener('click',e=>{ const b=e.target.closest('[data-dv]'); if(!b || !DRILL || DRILL.view===b.dataset.dv) return; DRILL.view=b.dataset.dv; fetchDrill(); });
  $('drillXlsx').addEventListener('click',()=>{ try{ exportDrill(); }catch(err){ $('drillSum').textContent='Excel export failed: '+err.message; } });
  $('drill').addEventListener('click',e=>{ if(e.target.id==='drill') closeDrill(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && DRILL) closeDrill(); });

  // ---------- view / analyze ----------
  // View is the statement on its own: every section open, no editing, filtering or drilling.
  // Analyze adds the column editor, filters, drill-down, the profit center table and Review.
  // Accounts shows the statement built from the whole chart of accounts — every account on the report, nested
  // as it is in NetSuite, including accounts with no balance — plus the accounts that aren't on the report.
  function setMode(m, skipRender){
    state.mode = m==='analyze' ? 'analyze' : 'view';           // the old Accounts mode is now the "Show accounts without activity" switch
    document.body.classList.toggle('view', state.mode==='view');
    document.querySelectorAll('.modesw button[data-mode]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.mode===state.mode)));
    if(!DASH){ try{ localStorage.setItem('nts_is_mode', state.mode); }catch(e){} }      // the dashboard leaves the full page's choice alone
    if(!skipRender) renderAll();
  }
  document.querySelector('.modesw').addEventListener('click',e=>{
    const b=e.target.closest('button[data-mode]'); if(!b) return;
    if(LDRAFT){ closeBuilder(false); if(LDRAFT) return; }          // one mode at a time: leaving the builder for View or Analyze
    setMode(b.dataset.mode);
  });

  // ---------- flags: shared by the statement and Review ----------
  // Flags compare cost per mile, so a swing means the same thing whether the month ran 4 or 5 million
  // miles. Thresholds are the old dollar floors ($2,500 / $10,000 / $50,000) restated per mile.
  const SENS = { high:{pct:.15, amt:.0005, newAmt:.0001}, normal:{pct:.25, amt:.002, newAmt:.0005}, low:{pct:.40, amt:.01, newAmt:.002} };
  const CPM_ZERO = 0.00001;     // below this a cost per mile counts as nothing (about $50 over 5 million miles)
  // compares a current CPM with a baseline CPM; returns null when nothing stands out
  // Each account has its own normal thresholds: the default for every account unless one is set for it under
  // Settings › Flag sensitivity. High and Low scale that account's thresholds by one factor each.
  // ops: how the ticked tests join, in the order percent change, dollar change, cost per mile change: the first entry between the percent and
  // dollar tests, the second before the cost per mile test (it joins whichever ticked test comes before it). "and" binds tighter than "or".
  const FLAG_DEFAULT = {base:{pct:.25, amt:.002, dol:5000, use:{pct:true, cpm:true, dol:false}, ops:['and','and']}, high:.5, low:2, accts:{}};
  const NOT_ON_REPORT_MIN = 0.0005;      // an account with no Account Group is listed when it has at least this much per mile
  const FLAG_REC_NAME = 'Reporting Lab: flag sensitivity';
  let _fc=null, _fcFrom=null;
  function flagCfg(){
    if(_fcFrom===SAVED && _fc) return _fc;
    const r=(SAVED||[]).find(x=>x.def && x.def.kind==='flagcfg');
    const c=JSON.parse(JSON.stringify(FLAG_DEFAULT));
    // an older setting said "all" or "any" for the ticked tests: that becomes and / or between each pair
    const fromMode = m => m==='any' ? 'or' : m==='all' ? 'and' : '';
    const fix = o => { if(!Array.isArray(o.ops)){ const l=fromMode(o.mode); if(l) o.ops=[l,l]; } delete o.mode; delete o.newAmt; return o; };
    if(r && r.def.cfg){
      Object.assign(c.base, fix(Object.assign({}, r.def.cfg.base||{})));
      if(r.def.cfg.high) c.high=r.def.cfg.high; if(r.def.cfg.low) c.low=r.def.cfg.low;
      c.accts=r.def.cfg.accts||{}; Object.keys(c.accts).forEach(k=>fix(c.accts[k]));
    }
    _fcFrom=SAVED; return _fc=c;
  }
  function thresholds(num){
    const c=flagCfg(), o=(num && c.accts[num]) || {}, n=Object.assign({}, c.base, o);
    const f = state.sens==='high' ? c.high : state.sens==='low' ? c.low : 1;
    // the tests that apply (percent change, cost-per-mile change, dollar change) and whether all of them or any one must be met
    const op = i => (o.ops && o.ops[i]) || (c.base.ops && c.base.ops[i]) || 'and';
    return {pct:n.pct*f, amt:n.amt*f, dol:(n.dol===undefined?5000:n.dol)*f, newAmt:NOT_ON_REPORT_MIN*f,
            use:Object.assign({pct:true, cpm:true, dol:false}, o.use || c.base.use), ops:[op(0), op(1)]};
  }
  const flagRuleText = t => {
    const parts=[];       // each ticked test, with the word that joins it to the one before
    const add=(txt, opIdx)=>parts.push((parts.length ? ' '+t.ops[opIdx]+' ' : '')+txt);
    if(t.use.pct) add((+(t.pct*100).toFixed(2))+'% change', 0);
    if(t.use.dol) add('$'+Math.round(t.dol).toLocaleString('en-US')+' change', 0);
    if(t.use.cpm) add('$'+(+t.amt.toFixed(5))+' per mile', 1);
    return parts.join('') || 'no test';
  };
  function evalFlag(cur, base, num, curAmt, baseAmt){
    const t=thresholds(num);
    cur=cur||0; base=base||0; const d=cur-base;
    const curZ=Math.abs(cur)<CPM_ZERO, baseZ=Math.abs(base)<CPM_ZERO;
    if(curZ && baseZ) return null;
    const pct = baseZ ? null : d/Math.abs(base);
    // The tests the person ticked, in the order percent change, dollar change, cost per mile change, each joined to the one before it by the
    // word chosen for it (and / or). "and" is worked out before "or". A percentage from nothing is unlimited, so that test is met.
    const hasPct=t.use.pct, hasDol=t.use.dol, hasCpm=t.use.cpm;
    const items=[];
    if(hasPct) items.push({op:'', hit: baseZ ? !curZ : Math.abs(pct)>=t.pct});
    if(hasDol) items.push({op:t.ops[0], hit: curAmt!==undefined && Math.abs((curAmt||0)-(baseAmt||0))>=t.dol});
    if(hasCpm) items.push({op:t.ops[1], hit: Math.abs(d)>=t.amt});
    if(!items.length) items.push({op:'', hit: baseZ ? !curZ : Math.abs(pct)>=t.pct}, {op:'and', hit: Math.abs(d)>=t.amt});         // none ticked: the original rule
    const groups=[[items[0].hit]];
    items.slice(1).forEach(x=>{ if(x.op==='or') groups.push([x.hit]); else groups[groups.length-1].push(x.hit); });
    const hit = groups.some(g=>g.every(Boolean));
    const up = Math.abs(d)>1e-12 ? d>0 : ((curAmt||0)-(baseAmt||0))>0;        // the direction of the cost per mile, or of the dollars when only they moved
    if(hit) return {kind: up ? 'Up sharply' : 'Down sharply', sev: (pct===null ? true : Math.abs(pct)>=t.pct*2) ? 2 : 1, d, pct};
    return null;
  }
  // A flag's key: the report and page, the account(s) and the two exact period sets compared, hashed. A resolution
  // belongs to that comparison on that page of that report only.
  const fnv = (s, seed) => { let h=seed>>>0; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619)>>>0; } return h.toString(16).padStart(8,'0'); };
  // Keys are built from account numbers and month names (2026-03), never from internal ids, which a sandbox refresh renumbers.
  const keyAcct = i => { const a=CH.byId[i]; return a && a.num ? 'a'+a.num : String(i); };
  const keyMon  = m => PER[m] ? ym(PER[m].start) : String(m);
  function flagKey(ids, cur, base){
    const srt = a => a.map(String).sort().join(',');
    const s = scopeKey()+'|'+srt(ids.map(keyAcct))+'|'+srt(cur.map(keyMon))+'|'+srt(base.map(keyMon));
    return 'v4-'+fnv(s,0x811c9dc5)+fnv(s,0x9747b28c);   // v4: no internal ids in the key (v3: kept per report and page)
  }
  const money = v => (v<0?'(':'')+'$'+Math.abs(Math.round(v)).toLocaleString('en-US')+(v<0?')':'');
  const cpmF = v => (v<0?'(':'')+'$'+Math.abs(v).toFixed(Math.abs(v)<0.01?4:3)+(v<0?')':'');
  const flagSentence = f => '<b>'+cpmF(f.cur)+'</b> CPM in '+esc(f.curLabel)+' against <b>'+cpmF(f.base)+'</b> in '+esc(f.baseLabel)
      + ' — a change of <b>'+(f.d>=0?'+':'')+cpmF(f.d)+'</b>'+(f.pct===null||f.pct===undefined ? '' : ' ('+signed1(f.pct*100)+'%)')+'.'
      + (f.curAmt===undefined ? '' : '<span class="flag-ctx">Dollars '+money(f.curAmt)+' against '+money(f.baseAmt)
          +' · miles '+int0(f.curMiles)+' against '+int0(f.baseMiles)+'.</span>');

  // resolutions, fetched in batches for whatever flags are on screen
  const RES = {};               // key -> resolution, or false once checked
  const resQueue = new Set(); let resBusy=false;
  function ensureResolutions(keys){
    if(!META.flagsReady) return;
    keys.forEach(k=>{ if(!(k in RES)) resQueue.add(k); });
    if(!resBusy && resQueue.size) pumpRes();
  }
  function pumpRes(){
    resBusy=true;
    const need=[...resQueue].slice(0,2000); need.forEach(k=>resQueue.delete(k));
    let found=0;
    try{
      const res=post('flags', {keys:JSON.stringify(need)});
      need.forEach(k=>{ RES[k]=false; });
      (res.resolutions||[]).forEach(r=>{ RES[r.key]=r; found++; });
    }catch(e){ need.forEach(k=>{ RES[k]=false; }); }
    resBusy=false;
    if(resQueue.size) pumpRes(); else if(found) renderAll();
  }

  // ---------- flags on the statement ----------
  // Each column is compared with the column immediately to its right, whatever the dates — reorder the
  // columns and the comparisons follow. It only compares like with like (a month with a month, YTD with
  // YTD, a quarter with a quarter, a fiscal year with one of the same length), so when the neighbour on
  // the right is a different kind, or there isn't one, that cell isn't flagged.
  let CELLFLAGS = {};
  function likeKey(r){
    const t=r.spec.type;
    if(t==='range' || t==='avg') return t+':'+r.months.length;
    if(t==='year') return 'year:'+r.months.length;     // a partial year only meets another of the same length
    return t;
  }
  function rightLike(K){
    return K.R.map((r,i)=>{
      const x=K.R[i+1];
      if(!x || isCompare(r.kind) || r.empty || isCompare(x.kind) || x.empty) return -1;
      return likeKey(x)===likeKey(r) ? i+1 : -1;
    });
  }
  function statementFlags(K, rows){
    const r=flagsFor(K, rows); CELLFLAGS=r.map; ensureResolutions(r.keys);
  }
  // the flags a statement raises, as { 'row:column': flag } and their keys; nothing on screen changes
  function flagsFor(K, rows){
    const map={}, prev=rightLike(K), keys=[];
    // A column with nothing posted at all (before go-live, or a month not yet closed) isn't a
    // baseline — comparing with it would flag every account. Only compare columns that both have activity.
    const active = K.R.map((r,i)=>K.miles[i]>0 && rows.some(row=>(row.kind==='det'||row.kind==='par') && Math.abs(row.vals[i]||0)>=0.5));
    prev.forEach((j,i)=>{ if(j>=0 && (!active[i] || !active[j])) prev[i]=-1; });
    rows.forEach((row,ri)=>{
      if(!(row.kind==='det' || row.kind==='par') || !row.ids || !row.ids.length) return;
      K.R.forEach((r,i)=>{
        const j=prev[i]; if(j<0) return;
        const cc=row.cpms[i], cb=row.cpms[j];
        if(cc===null || cc===undefined || cb===null || cb===undefined) return;
        const f=evalFlag(cc, cb, row.num, row.vals[i]||0, row.vals[j]||0); if(!f) return;
        const b=K.R[j];
        Object.assign(f, {key:flagKey(row.ids, r.months, b.months), ids:row.ids, num:row.num, name:row.label, g:row.g,
          cur:cc, base:cb, curAmt:row.vals[i]||0, baseAmt:row.vals[j]||0, curMiles:K.miles[i], baseMiles:K.miles[j],
          curLabel:r.label, baseLabel:b.label, curMonths:r.months, baseMonths:b.months, avg:r.kind==='avg'});
        map[ri+':'+i]=f; keys.push(f.key);
      });
    });
    return {map, keys};
  }

  // How many different flags on the report in front of you have no resolution yet. Looked up fresh, so it is right in View as well as Analyze.
  // Without the flag record in NetSuite nothing can be resolved, so every flag counts. Returns 0 on a balance sheet, a pivot, or if the lookup fails:
  // the warning is only ever a courtesy.
  function unresolvedFlagCount(){
    try{
      if(isBS() || isPivot() || !LAST || !LAST.K || !STMT_ROWS) return 0;
      const r = flagsFor(LAST.K, STMT_ROWS), keys=[...new Set(r.keys)];
      if(!META.flagsReady) return keys.length;
      const need=keys.filter(k=>!(k in RES));
      for(let i=0;i<need.length;i+=2000){
        const chunk=need.slice(i,i+2000), res=post('flags', {keys:JSON.stringify(chunk)});
        chunk.forEach(k=>{ RES[k]=false; }); (res.resolutions||[]).forEach(x=>{ RES[x.key]=x; });
      }
      return keys.filter(k=>!RES[k]).length;
    }catch(e){ return 0; }
  }
  // A warning, not a block: Export anyway carries on, Cancel goes back to the report. Resolves true to go ahead.
  function warnUnresolved(n){
    return new Promise(res=>{
      const dlg=$('fwDlg');
      $('fwMsg').textContent = n+(n===1 ? ' flag on this report has' : ' flags on this report have')+' not been resolved yet. You can still export it, or cancel to review '+(n===1?'it':'them')+' first.';
      dlg.hidden=false; $('fwGo').focus();
      const done=ok=>{ dlg.hidden=true; $('fwGo').onclick=$('fwCancel').onclick=dlg.onclick=null; document.removeEventListener('keydown', key); res(ok); };
      const key=e=>{ if(e.key==='Escape') done(false); };
      $('fwGo').onclick=()=>done(true); $('fwCancel').onclick=()=>done(false); dlg.onclick=e=>{ if(e.target===dlg) done(false); };
      document.addEventListener('keydown', key);
    });
  }

  // ---------- flag popover ----------
  let POP=null;
  function openFlag(f, anchor){
    if(!f) return;
    POP={f, rect:anchor.getBoundingClientRect(), sx:window.scrollX, sy:window.scrollY};
    renderPop();
  }
  function closePop(){ $('flagPop').hidden=true; POP=null; }
  function renderPop(){
    if(!POP) return;
    const f=POP.f, res=RES[f.key];
    let h='<button type="button" class="btnx popx" data-p="close" aria-label="Close">✕</button>'
      + '<p class="dk">'+(res ? 'Resolved' : esc(f.kind))+'</p>'
      + '<h3><span class="anum">'+esc(f.num||'')+'</span>'+esc(f.name)+'</h3>'
      + '<p class="flag-n">'+(f.note ? esc(f.note)+' ' : '')+flagSentence(f)+'</p>';
    if(f.ids && f.ids.length && typeof f.ids[0]==='number')
      h += '<div class="flag-a"><button type="button" class="btn sm ghost" data-p="why">Explain</button>'
         + (state.mode!=='view' ? '<button type="button" class="btn sm ghost" data-p="tx">Transactions</button>' : '')+'</div>'
         + '<div class="flag-w" id="popWhy" hidden></div>';
    h += '<div class="popres">';
    if(!META.flagsReady) h += '<p class="pnote">Resolving needs the flag custom record set up in NetSuite.</p>';
    else if(res){
      h += '<p class="flag-n">Resolved by <b>'+esc(res.by||'someone')+'</b>'+(res.on?' on '+esc(res.on):'')+'.</p>'
        + '<label class="pf"><span>Comment</span><textarea id="popCmt" rows="3" maxlength="4000">'+esc(res.comment||'')+'</textarea></label>'
        + '<div class="flag-a"><button type="button" class="btn sm" data-p="save">Update comment</button>'
        + (res.canReopen ? '<button type="button" class="btn sm ghost" data-p="reopen">Reopen</button>' : '')+'</div>';
    } else {
      h += '<label class="pf"><span>Comment (optional)</span><textarea id="popCmt" rows="3" maxlength="4000" placeholder="What explains it?"></textarea></label>'
        + '<div class="flag-a"><button type="button" class="btn sm" data-p="resolve">Resolve</button></div>';
    }
    h += '<p class="popmsg" id="popMsg"></p></div>';
    if(META.flagsReady && f.num) h += '<div class="pophist" id="popHist"><p class="dk">Earlier notes on '+esc(f.num)+'</p><p class="pnote">Loading…</p></div>';
    const p=$('flagPop'); p.innerHTML=h; p.hidden=false;
    if(META.flagsReady && f.num) loadPopHist(f);
    // place it under the icon, or above when there isn't room; keep it on screen
    const w=Math.min(440, window.innerWidth-24); p.style.width=w+'px';
    const r=POP.rect;
    let left=r.left+POP.sx; left=Math.min(left, window.scrollX+window.innerWidth-12-w); left=Math.max(window.scrollX+12, left);
    p.style.left=left+'px';
    const hgt=p.offsetHeight, below=r.bottom+POP.sy+6, above=r.top+POP.sy-hgt-6;
    p.style.top=(r.bottom+hgt+12 > window.innerHeight && above>window.scrollY ? above : below)+'px';
  }
  // ---------- earlier notes on an account ----------
  const NOTES = {};                         // account number -> its notes, kept until a note is saved or reopened
  const NOTE_SC=' @@';                      // a note's label ends with the report and page it was written on
  const noteScope = n => { const i=n.label.lastIndexOf(NOTE_SC); return i<0 ? '' : n.label.slice(i+NOTE_SC.length); };
  const noteParts = n0 => { const n={label:n0.label.indexOf(NOTE_SC)<0 ? n0.label : n0.label.slice(0,n0.label.lastIndexOf(NOTE_SC))}; const i=n.label.lastIndexOf(' — '); return i<0 ? {acct:n.label, cmp:''} : {acct:n.label.slice(0,i), cmp:n.label.slice(i+3)}; };
  function notesFor(acct){
    if(!NOTES[acct]) NOTES[acct]=(post('notes', {acct})).notes;
    return NOTES[acct];
  }
  function noteHtml(n){
    const t=noteParts(n);
    return '<div class="nt'+(n.reopened?' reopened':'')+'"><div class="nt-h"><b>'+esc(t.cmp||'Note')+'</b>'+(n.reopened?'<span class="nt-badge">Reopened</span>':'')
      + '<span class="nt-m">'+esc(n.by||'')+(n.on?' · '+esc(n.on):'')+'</span></div><div class="nt-c">'+esc(n.comment)+'</div></div>';
  }
  function loadPopHist(f){
    const box=$('popHist'); if(!box) return;
    try{
      const sc=scopeKey(), all=(notesFor(f.num)).filter(n=>n.key!==f.key && noteScope(n)===sc), show=all.slice(0,4);     // only this report's page
      if(!POP || POP.f!==f || !$('popHist')) return;
      $('popHist').innerHTML='<p class="dk">Earlier notes on '+esc(f.num)+(all.length?' <small>'+all.length+'</small>':'')+'</p>'
        + (show.length ? show.map(noteHtml).join('') : '<p class="pnote">None yet.</p>')
        + (all.length>show.length ? '<button type="button" class="btn sm ghost" data-p="hist">See all '+all.length+'</button>' : '');
      const p=$('flagPop'), hgt=p.offsetHeight;      // the popup grew: keep it on screen
      if(parseFloat(p.style.top)+hgt > window.scrollY+window.innerHeight-8) p.style.top=Math.max(window.scrollY+8, window.scrollY+window.innerHeight-hgt-8)+'px';
    }catch(e){ if($('popHist')) $('popHist').innerHTML=''; }
  }
  function popAction(a){
    const f=POP.f;
    if(a==='close') return closePop();
    if(a==='hist'){ closePop(); return nhOpen(f.num); }
    if(a==='why'){ const box=$('popWhy'); if(!box.hidden){ box.hidden=true; return; } return explainInto(f, box); }
    if(a==='tx'){
      closePop();
      return openDrillMonths(f.ids, (f.num?f.num+'  ':'')+f.name, f.g, {label:f.curLabel, months:f.curMonths, kind:f.avg?'avg':'sum'});
    }
    const msg=$('popMsg');
    try{
      if(a==='resolve' || a==='save'){
        const res=post('resolveflag', {key:f.key, comment:$('popCmt').value,
          label:((f.num?f.num+' ':'')+f.name+' — '+f.curLabel+' vs '+f.baseLabel).slice(0,Math.max(40,285-NOTE_SC.length-scopeKey().length))+NOTE_SC+scopeKey()});
        RES[f.key]=res.resolution; if(f.num) delete NOTES[f.num]; renderPop(); renderAll();
        status(a==='resolve' ? 'Resolved '+(f.num||f.name)+'.' : 'Comment updated.');
      } else if(a==='reopen'){
        post('reopenflag', {key:f.key});
        RES[f.key]=false; if(f.num) delete NOTES[f.num]; renderPop(); renderAll(); status('Reopened '+(f.num||f.name)+' — its note stays in the history.');
      }
    }catch(e){ if(msg) msg.textContent=e.message; }
  }
  $('flagPop').addEventListener('click',e=>{ const b=e.target.closest('[data-p]'); if(b) popAction(b.dataset.p); });
  document.addEventListener('click',e=>{
    if(!POP || e.target.closest('#flagPop') || e.target.closest('button.fi') || e.target.closest('[data-res]')) return;
    closePop();
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && POP) closePop(); });

  // which names moved — the vendor or customer on the transactions
  function explainInto(f, box){
    box.hidden=false; box.innerHTML='<p class="flag-n">Looking at who moved…</p>';
    try{
      const res=call('compare', Object.assign({accounts:f.ids.join(','), periods:f.curMonths.join(','),
        base:f.baseMonths.join(','), subs:[...state.subs].join(',')}, drillFilters()));
      const sg = f.g===0 ? -1 : 1, cm=f.curMiles, bm=f.baseMiles;
      if(!(cm>0 && bm>0)){ box.innerHTML='<p class="flag-n">No miles are recorded for one of these periods, so cost per mile can\'t be split by name.</p>'; return; }
      const rows=res.names.map(n=>({name:n.name, curD:n.cur*sg, baseD:n.base*sg, cur:n.cur*sg/cm, base:n.base*sg/bm, lastId:n.lastId}))
        .filter(n=>Math.abs(n.cur-n.base)>=0.0001)
        .sort((p,q)=>Math.abs(q.cur-q.base)-Math.abs(p.cur-p.base));
      if(!rows.length){ box.innerHTML='<p class="flag-n">No single name explains it — the change is spread across everything on this account.</p>'; return; }
      const line = n => {
        const gone = Math.abs(n.curD)<0.5 && Math.abs(n.baseD)>=0.5, isNew = Math.abs(n.baseD)<0.5 && Math.abs(n.curD)>=0.5;
        const nm = n.lastId ? '<a href="'+TX_URL(n.lastId)+'" target="_blank" rel="noopener">'+esc(n.name)+'</a>' : esc(n.name);
        const ch = n.cur-n.base;
        return '<tr><td>'+nm+(gone?' <span class="gone">not in '+esc(f.curLabel)+'</span>':'')
             + (isNew?' <span class="newly">new in '+esc(f.curLabel)+'</span>':'')
             + ' <span class="flag-ctx inl">'+money(n.curD)+' against '+money(n.baseD)+'</span></td>'
             + '<td>'+cpmF(n.cur)+'</td><td>'+cpmF(n.base)+'</td>'
             + '<td class="'+(ch<0?'neg':'')+'">'+(ch>=0?'+':'')+cpmF(ch)+'</td></tr>';
      };
      const top=rows.slice(0,8);
      box.innerHTML = '<table><tr><td><b>Name</b></td><td><b>'+esc(f.curLabel)+' CPM</b></td><td><b>'+esc(f.baseLabel)
        + ' CPM</b></td><td><b>Change</b></td></tr>'+top.map(line).join('')+'</table>'
        + (rows.length>top.length ? '<p class="flag-n">'+(rows.length-top.length)+' more name'+(rows.length-top.length===1?'':'s')+' moved by less.</p>' : '');
    }catch(e){ box.innerHTML='<p class="flag-n">'+esc(e.message)+'</p>'; }
  }

  // ---------- review ----------
  // Any period against any other: a month, quarter, fiscal year or YTD on each side. When those
  // months aren't already loaded for the statement, Review fetches them itself.
  const REVTYPES=[['month','Month'],['quarter','Quarter'],['year','Fiscal year'],['ytd','Year to date']];
  let REVIEW=null, REVCACHE=null, revSeq=0;
  function revSpec(x){
    if(!x || !x.id) return {label:'—', months:[], empty:true};
    const P=PER[x.id];
    const s = x.type==='month' ? {type:'month', period:x.id, ym:P?ym(P.start):''}
            : x.type==='ytd'   ? {type:'ytd', asOf:x.id, ym:P?ym(P.start):''}
            : x.type==='quarter' ? {type:'quarter', quarter:x.id} : {type:'year', year:x.id};
    return resolve(s, {});
  }
  function revDefaultId(type){
    const P=PER[state.asOf]||{};
    return type==='quarter' ? P.quarter : type==='year' ? P.year : state.asOf;
  }
  // the comparison side for a given side: the period before, or the same period a year earlier
  function shiftRev(x, how){
    if(!x || !x.id) return {type:x?x.type:'month', id:null};
    if(x.type==='month'){ const m=monthAt(x.id, how==='ly' ? -12 : -1); return {type:'month', id:m.id}; }
    if(x.type==='ytd'){ const m=monthAt(x.id, -12); return {type:'ytd', id:m.id}; }
    if(x.type==='year'){ const ys=yearsAsc(), i=ys.findIndex(y=>y.id===x.id); return {type:'year', id:ys[i-1]?ys[i-1].id:null}; }
    const qs=quartersAsc(), i=qs.findIndex(q=>q.id===x.id), j=i-(how==='ly'?4:1);
    return {type:'quarter', id: qs[j] ? qs[j].id : null};
  }
  function revOptions(type, sel){
    const list = (type==='month'||type==='ytd') ? META.periods.map(p=>[p.id,p.name])
      : type==='quarter' ? quartersAsc().slice().reverse().filter(q=>META.periods.some(p=>p.quarter===q.id)).map(q=>[q.id,q.name])
      : yearsAsc().slice().reverse().map(y=>[y.id,y.name]);
    return (sel ? '' : '<option value="" selected>— none —</option>')
      + list.map(([v,l])=>'<option value="'+v+'"'+(v===sel?' selected':'')+'>'+esc(l)+'</option>').join('');
  }
  function resetReview(){
    state.revA={type:'month', id:state.asOf}; state.revHow='prev';
    state.revB=shiftRev(state.revA,'prev');
  }
  function renderReviewBar(){
    if(!state.revA) resetReview();
    const tsel=(id,v)=>{ $(id).innerHTML=REVTYPES.map(([k,l])=>'<option value="'+k+'"'+(k===v?' selected':'')+'>'+l+'</option>').join(''); };
    tsel('revAT', state.revA.type); $('revAP').innerHTML=revOptions(state.revA.type, state.revA.id);
    tsel('revBT', state.revB.type); $('revBP').innerHTML=revOptions(state.revB.type, state.revB.id);
    syncSens();
  }
  var SENS_L=['low','normal','high'], SENS_T={low:'Low',normal:'Normal',high:'High'};
  function syncSens(){ $('revSens').value=String(SENS_L.indexOf(state.sens)); $('revSensVal').textContent=SENS_T[state.sens]||'Normal'; }
  // Review's own totals, filtered like the statement. A filter left at "all" lets everything through,
  // so periods with profit centers the statement hasn't loaded are still counted.
  // Run compute() on another dataset (Review fetches months the statement hasn't loaded) under the
  // statement's filters. A filter left at "all" has to mean all of *that* dataset, so only narrowed
  // filters carry over; how far miles are prorated is decided from the statement and frozen.
  let OPSFREEZE=null, DIMFREEZE=null;
  function computeOn(P){
    if(P===DATA) return compute();
    const savedData=DATA, savedSets={}, narrowed={}, ops=opsNarrowed(), dimf=dimsNarrowed();
    FILTERS.forEach(f=>{ if(f==='sep'||f.server) return; narrowed[f.key]=state[f.key].size!==allIds(f).length; });
    try{
      DATA=P; OPSFREEZE=ops; DIMFREEZE=dimf;
      FILTERS.forEach(f=>{ if(f==='sep'||f.server) return; savedSets[f.key]=state[f.key]; if(!narrowed[f.key]) state[f.key]=new Set(allIds(f)); });
      return compute();
    } finally {
      DATA=savedData; OPSFREEZE=null; DIMFREEZE=null;
      Object.keys(savedSets).forEach(k=>{ state[k]=savedSets[k]; });
    }
  }
  function reviewData(months){
    const have=new Set(DATA.periods.map(p=>p.id));
    if(months.every(id=>have.has(id))) return DATA;
    const key=months.slice().sort().join(',')+'|'+[...state.subs].sort().join(',');
    if(REVCACHE && REVCACHE.key===key) return REVCACHE.data;
    const d=call('data', {periods:months.join(','), subs:[...state.subs].join(',')});
    REVCACHE={key, data:d}; return d;
  }
  function runReview(){
    const seq=++revSeq;
    if(!state.revA) resetReview();
    const A=revSpec(state.revA), B=revSpec(state.revB);
    const warn=(DATA.warnings||[]).length ? '<p class="revwarn">'+DATA.warnings.map(esc).join('<br>')+'</p>' : '';
    if(A.empty || B.empty){
      $('revNote').innerHTML=warn+'Pick a period on each side that exists in NetSuite.'; $('revList').innerHTML='';
      $('fc-review').textContent=''; REVIEW=null; return;
    }
    $('revNote').innerHTML=warn+'Checking '+esc(A.label)+' against '+esc(B.label)+'…';
    let P;
    try{ P=reviewData([...new Set([...A.months, ...B.months])]); }
    catch(e){ if(seq===revSeq) $('revNote').innerHTML=warn+esc(e.message); return; }
    if(seq!==revSeq) return;
    const CP=computeOn(P), flags=[];
    const idx={}; P.periods.forEach((p,i)=>{ idx[p.id]=i; });
    const ia=A.months.map(id=>idx[id]).filter(i=>i!==undefined), ib=B.months.map(id=>idx[id]).filter(i=>i!==undefined);
    const sumAt=(arr,ids)=>{ let t=0; ids.forEach(i=>{ t+=arr[i]||0; }); return t; };
    const milesA=sumAt(CP.miles, ia), milesB=sumAt(CP.miles, ib);
    const posted=ids=>CP.byAcct.some(arr=>Math.abs(sumAt(arr,ids))>=0.5);
    // a side with nothing posted, or no miles, isn't a comparison — say so instead of flagging every account
    const problem = !posted(ib) ? ['Nothing is posted in', B] : !posted(ia) ? ['Nothing is posted in', A]
                  : !(milesB>0) ? ['No miles are recorded for', B] : !(milesA>0) ? ['No miles are recorded for', A] : null;
    if(problem){
      REVIEW={flags:[], A, B}; $('fc-review').textContent='';
      $('revNote').innerHTML=warn+problem[0]+' <b>'+esc(problem[1].label)+'</b>, so '
        +(problem[0].indexOf('miles')>=0 ? 'cost per mile can\'t be worked out. Pick a period with miles.' : 'there is nothing to compare. Pick a period with activity.');
      $('revList').innerHTML=''; return;
    }
    const base={curLabel:A.label, baseLabel:B.label, curMonths:A.months, baseMonths:B.months, curMiles:milesA, baseMiles:milesB};
    P.accounts.forEach((acct,i)=>{
      if(acct[2]===4) return;                                       // income taxes aren't an operating swing
      const dA=sumAt(CP.byAcct[i], ia), dB=sumAt(CP.byAcct[i], ib);  // revenue already reads positive
      const f=evalFlag(dA/milesA, dB/milesB, acct[0], dA, dB); if(!f) return;
      flags.push(Object.assign(f, base, {num:acct[0], name:acct[1], ids:[acct[4]], g:acct[2],
        cur:dA/milesA, base:dB/milesB, curAmt:dA, baseAmt:dB, key:flagKey([acct[4]], A.months, B.months)}));
    });
    (P.excluded||[]).forEach(x=>{
      const t=thresholds(x.num);
      const dA=sumAt(x.amounts, ia), dB=sumAt(x.amounts, ib), cur=dA/milesA, prev=dB/milesB;
      if(Math.abs(cur)<t.newAmt) return;
      flags.push(Object.assign({kind:'Not on report', sev:2, d:cur-prev, pct:null}, base,
        {num:x.num, name:x.name, ids:['n'+x.num], g:null, cur, base:prev, curAmt:dA, baseAmt:dB,
         note:'This account has activity but no Account Group, so it is in none of the totals.',
         key:flagKey(['n'+x.num], A.months, B.months)}));
    });
    flags.sort((p,q)=> q.sev-p.sev || Math.abs(q.d)-Math.abs(p.d));
    REVIEW={flags, A, B};
    renderReviewList(warn);
    ensureResolutions(flags.map(f=>f.key));
  }
  function renderReviewList(warn){
    if(!REVIEW) return;
    const {flags, A, B}=REVIEW, t=thresholds(null), own=Object.keys(flagCfg().accts).length;
    const open=flags.filter(f=>!RES[f.key]).length;
    $('fc-review').textContent = flags.length ? open+' open'+(flags.length>open ? ' · '+(flags.length-open)+' resolved' : '') : '';
    $('revNote').innerHTML = (warn||'') + '<b>'+esc(A.label)+'</b> against <b>'+esc(B.label)+'</b>'
      + (flags.length ? ' — '+flags.length+' account'+(flags.length===1?'':'s')+' worth a look, biggest first. ' : '. ')
      + 'Cost per mile, flagged at '+flagRuleText(t)
      + (own ? ' ('+own+' account'+(own===1?' has':'s have')+' its own sensitivity — Settings › Flag sensitivity)' : '')+'.';
    $('revList').innerHTML = flags.length ? flags.map(cardHtml).join('')
      : '<p class="revok">Nothing stands out at this sensitivity. Raise it to see smaller movements.</p>';
  }
  function cardHtml(f,i){
    const res=RES[f.key], real=f.ids.length && typeof f.ids[0]==='number';
    return '<div class="flag sev'+f.sev+(res?' resolved':'')+'">'
      + '<div class="flag-h"><span class="flag-t"><span class="anum">'+esc(f.num)+'</span>'+esc(f.name)+'</span>'
      + '<span class="flag-k">'+(res ? '✓ Resolved' : esc(f.kind))+'</span></div>'
      + '<p class="flag-n">'+(f.note ? esc(f.note)+' ' : '')+flagSentence(f)+'</p>'
      + (res ? '<p class="flag-r">Resolved by '+esc(res.by||'someone')+(res.comment ? ' — “'+esc(res.comment)+'”' : '')+'</p>' : '')
      + '<div class="flag-a">'
      + (real ? '<button type="button" class="btn sm ghost" data-why="'+i+'">Explain</button>'
              + '<button type="button" class="btn sm ghost" data-tx="'+i+'">Transactions</button>' : '')
      + '<button type="button" class="btn sm '+(res?'ghost':'')+'" data-res="'+i+'">'+(res ? 'Resolution' : 'Resolve')+'</button></div>'
      + '<div class="flag-w" id="why'+i+'" hidden></div></div>';
  }
  $('revList').addEventListener('click',e=>{
    const why=e.target.closest('[data-why]'), tx=e.target.closest('[data-tx]'), rs=e.target.closest('[data-res]');
    if(why){ const box=$('why'+why.dataset.why); if(!box.hidden){ box.hidden=true; return; } explainInto(REVIEW.flags[+why.dataset.why], box); }
    else if(tx){ const f=REVIEW.flags[+tx.dataset.tx];
      openDrillMonths(f.ids, (f.num?f.num+'  ':'')+f.name, f.g, {label:f.curLabel, months:f.curMonths, kind:'sum'}); }
    else if(rs){ openFlag(REVIEW.flags[+rs.dataset.res], rs); }
  });
  function revChanged(){ renderReviewBar(); runReview(); }
  $('revAT').addEventListener('change',e=>{ state.revA={type:e.target.value, id:revDefaultId(e.target.value)};
    if(state.revHow!=='custom') state.revB=shiftRev(state.revA, state.revHow); revChanged(); });
  $('revAP').addEventListener('change',e=>{ state.revA={type:state.revA.type, id:+e.target.value||null};
    if(state.revHow!=='custom') state.revB=shiftRev(state.revA, state.revHow); revChanged(); });
  $('revBT').addEventListener('change',e=>{ state.revB={type:e.target.value, id:revDefaultId(e.target.value)}; state.revHow='custom'; revChanged(); });
  $('revBP').addEventListener('change',e=>{ state.revB={type:state.revB.type, id:+e.target.value||null}; state.revHow='custom'; revChanged(); });
  $('revSens').addEventListener('input',e=>{ $('revSensVal').textContent=SENS_T[SENS_L[+e.target.value]]||'Normal'; });
  $('revSens').addEventListener('change',e=>{ state.sens=SENS_L[+e.target.value]||'normal'; syncSens(); renderAll(); renderFilters(); });

  // ---------- collapsible sections ----------
  const FOLD={review:false, excl:true};
  try{ Object.assign(FOLD, JSON.parse(localStorage.getItem('nts_is_fold')||'{}')); }catch(e){}
  function applyFold(){
    Object.keys(FOLD).forEach(k=>{
      const b=document.querySelector('button.fold[data-fold="'+k+'"]'); if(!b) return;
      b.setAttribute('aria-expanded', String(!FOLD[k]));
      $('fb-'+k).hidden=FOLD[k];
      const t=$('ft-'+k); if(t) t.hidden=FOLD[k];
    });
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button.fold'); if(!b) return;
    FOLD[b.dataset.fold]=!FOLD[b.dataset.fold];
    try{ localStorage.setItem('nts_is_fold', JSON.stringify(FOLD)); }catch(x){}
    applyFold();
  });

  // ---------- start ----------
  (function(){ const l=$('logo'); if(!l.getAttribute('src') || l.getAttribute('src').indexOf('__')===0) l.hidden=true; l.onerror=()=>{ l.hidden=true; }; })();
  function init(){
    try{
      status('Loading periods and subsidiaries…');
      META = call('meta');
      SUB=byId(META.subsidiaries); CLS=byId(META.classes); DEP=byId(META.departments);
      LOC=byId(META.locations); MOD=byId(META.modes); SVC=byId(META.services);
      // default: the month-end package as of the last completed period; every non-elimination subsidiary
      indexPeriods(); indexChart(); mergeGroupDefs(META.groupDefs, META.groupNames);
      SAVED = META.reports || [];
      state.asOf = DASH ? lastClosedAsOf() : defaultAsOf();
      if(DASH){
        let k=null; try{ k=localStorage.getItem(DASH_KEY); }catch(e){}
        if(k && presetKnown(k)){
          state.preset=k; state.kind=kindOfPreset(k);
          if(isLayout()){ const s=k.slice(7); state.layoutId=(s==='new' || s.indexOf('d:')===0) ? s : +s; }
          const r=savedById(k); state.basedOn = r ? r.name : '';
        }
        resetExpansion();
        $('dashFull').href=ENDPOINT;
      }
      state.cols = buildPreset(state.preset, state.asOf);
      META.subsidiaries.forEach(s=>state.subs.add(s.id));           // the elimination subsidiaries too, so consolidated figures carry their eliminations
      renderReportBar();
      DATA = {periods:[],accounts:[],rows:[],miles:[]};
      FILTERS.forEach(f=>{ if(f!=='sep' && !f.server) state[f.key]=new Set([0]); });
      renderFilters();
      let m='view'; try{ if(!DASH) m=localStorage.getItem('nts_is_mode')||'view'; }catch(e){}
      setMode(m, true); applyFold();
      loadData();
      const sid=new URLSearchParams(location.search).get('sid'); if(sid) applySchedule(sid);
    } catch(e){ status(e.message,true); if(HOST.error) HOST.error(e); }
  }
  return {init:init, applySchedule:applySchedule, exportXlsx:exportXlsx, exportPdf:exportPdf, state:state, isBS:isBS, dataRows:dataRows, isLayout:isLayout, isPivot:isPivot, renderAll:renderAll, loadData:loadData, fileName:fileName};
})();
return {api: __api, drain: drain, utf8: utf8, bytesToB64: bytesToB64};

};
});
