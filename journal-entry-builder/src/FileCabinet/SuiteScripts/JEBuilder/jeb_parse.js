// JE Builder browser parsing, no libraries: pasted Excel ranges (tab-separated), CSV/TSV files, and XLSX files.
// XLSX is a zip of XML: the zip is read by hand and inflated with the browser's DecompressionStream.
// Returns a table: an array of rows, each an array of cell strings. Loaded as window.JEBParse (and by Node tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JEBParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** RFC 4180-style parser for any one-character delimiter. Handles quotes, "" escapes, CRLF, newlines in quotes. */
  function parseDelimited(text, delim) {
    const s = String(text || '').replace(/^\ufeff/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    let atStart = true;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (quoted) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"' && atStart) { quoted = true; atStart = false; continue; }
      if (ch === delim) { row.push(cell); cell = ''; atStart = true; continue; }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = ''; atStart = true;
        continue;
      }
      cell += ch;
      atStart = false;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return trimTable(rows);
  }

  /** Tab when the first line has a tab (Excel paste, .tsv), otherwise comma. */
  function detectDelimiter(text) {
    const first = String(text || '').split(/\r?\n/, 1)[0];
    return first.includes('\t') ? '\t' : ',';
  }

  /** Trims cells and drops trailing empty rows/columns (Excel pastes often carry them). */
  function trimTable(rows) {
    const out = rows.map((r) => r.map((c) => String(c == null ? '' : c).trim()));
    while (out.length && out[out.length - 1].every((c) => c === '')) out.pop();
    for (const r of out) while (r.length && r[r.length - 1] === '') r.pop();
    return out;
  }

  // ---------------------------------------------------------------- zip

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  /** { name: { method, offset, size } } from the central directory. */
  function zipEntries(bytes) {
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This is not an .xlsx file (no zip directory found).');
    const count = u16(bytes, eocd + 10);
    let p = u32(bytes, eocd + 16);
    const dec = new TextDecoder();
    const entries = {};
    for (let n = 0; n < count; n++) {
      if (u32(bytes, p) !== 0x02014b50) throw new Error('The .xlsx file is damaged.');
      const method = u16(bytes, p + 10);
      const size = u32(bytes, p + 20);
      const nameLen = u16(bytes, p + 28);
      const extraLen = u16(bytes, p + 30);
      const commentLen = u16(bytes, p + 32);
      const local = u32(bytes, p + 42);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      entries[name] = { method, size, local };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function zipRead(bytes, entries, name) {
    const e = entries[name];
    if (!e) return null;
    if (u32(bytes, e.local) !== 0x04034b50) throw new Error('The .xlsx file is damaged.');
    const start = e.local + 30 + u16(bytes, e.local + 26) + u16(bytes, e.local + 28);
    const data = bytes.subarray(start, start + e.size);
    let out;
    if (e.method === 0) out = data;
    else if (e.method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out = new Uint8Array(await new Response(stream).arrayBuffer());
    } else throw new Error('The .xlsx file uses an unsupported compression.');
    return new TextDecoder().decode(out);
  }

  // ---------------------------------------------------------------- xlsx

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function unxml(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, k) => {
      if (k[0] === '#') return String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
      return ENT[k.toLowerCase()];
    });
  }
  const attr = (attrs, name) => { const m = new RegExp('\\b' + name + '="([^"]*)"').exec(attrs); return m ? unxml(m[1]) : null; };
  /** All <t> text inside a fragment (plain or rich-text runs; phonetic runs skipped). */
  const textOf = (xml) => unxml((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>[\s\S]*?<\/t>|<t\b[^>]*\/>/g) || []).map((t) => t.replace(/^<t\b[^>]*>|<\/t>$|^<t\b[^>]*\/>$/g, '')).join(''));

  function colIndex(ref) {
    const letters = /^[A-Z]+/.exec(ref || '');
    if (!letters) return null;
    let n = 0;
    for (const ch of letters[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  /** Excel number text to what a person sees in the cell: 15 significant digits (removes float noise). */
  function numberText(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return v;
    const s = String(Number(n.toPrecision(15)));
    if (!/e/i.test(s)) return s;
    return n.toFixed(Math.min(20, Math.max(0, 15 - Math.floor(Math.log10(Math.abs(n)) + 1)))).replace(/\.?0+$/, '');
  }

  /** First worksheet of an .xlsx as a table. Accepts an ArrayBuffer or Uint8Array. */
  async function readXlsx(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const entries = zipEntries(bytes);
    const workbook = await zipRead(bytes, entries, 'xl/workbook.xml');
    if (!workbook) throw new Error('This file has no workbook in it. Save it from Excel as .xlsx.');
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const first = /<sheet\b([^>]*)\/?>/.exec(workbook);
    const rels = await zipRead(bytes, entries, 'xl/_rels/workbook.xml.rels');
    if (first && rels) {
      const rid = attr(first[1], 'r:id');
      for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
        if (attr(m[1], 'Id') === rid) {
          const target = attr(m[1], 'Target');
          sheetPath = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
        }
      }
    }
    const sheet = await zipRead(bytes, entries, sheetPath);
    if (!sheet) throw new Error('Could not find the first worksheet in this file.');
    const sstXml = await zipRead(bytes, entries, 'xl/sharedStrings.xml');
    const shared = sstXml ? (sstXml.match(/<si\b[^>]*>[\s\S]*?<\/si>|<si\b[^>]*\/>/g) || []).map(textOf) : [];

    const rows = [];
    for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
      const rAttr = rm[1] || rm[3] || '';
      const rIdx = (Number(attr(rAttr, 'r')) || rows.length + 1) - 1;
      const row = [];
      let nextCol = 0;
      for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = cm[1];
        const inner = cm[2] || '';
        const ci = colIndex(attr(a, 'r'));
        const col = ci == null ? nextCol : ci;
        nextCol = col + 1;
        const t = attr(a, 't') || 'n';
        const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
        const v = vm ? unxml(vm[1]) : '';
        let val = '';
        if (t === 's') val = shared[Number(v)] || '';
        else if (t === 'inlineStr') val = textOf(inner);
        else if (t === 'b') val = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
        else if (t === 'n') val = v === '' ? '' : numberText(v);
        else val = v; // str, e
        row[col] = val;
      }
      rows[rIdx] = Array.from(row, (x) => (x == null ? '' : x));
    }
    return trimTable(Array.from(rows, (r) => r || []));
  }

  return { parseDelimited, detectDelimiter, readXlsx, trimTable };
});
