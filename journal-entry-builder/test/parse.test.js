const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createSuitelet } = require('./harness');

// jebParse is browser code kept in the Suitelet file; Node 22 has the same Blob/DecompressionStream/TextDecoder.
const P = createSuitelet().lib.jebParse();

test('Excel paste (tab-separated): quotes, embedded newlines and tabs, trailing blanks trimmed', () => {
  const text = 'Account\tDebit\tCredit\tMemo\r\n6100\t1,234.56\t\t"Fuel ""accrual""\r\nline 2"\r\n2100\t\t1,234.56\t"a\tb"\r\n\t\t\t\r\n';
  assert.deepEqual(P.parseDelimited(text, P.detectDelimiter(text)), [
    ['Account', 'Debit', 'Credit', 'Memo'],
    ['6100', '1,234.56', '', 'Fuel "accrual"\r\nline 2'],
    ['2100', '', '1,234.56', 'a\tb'],
  ]);
});

test('CSV: BOM, quoted commas, no final newline; delimiter detection', () => {
  const text = '﻿Account,Debit,Memo\n6100,"1,234.56","x, y"\n2100,,z';
  assert.equal(P.detectDelimiter(text), ',');
  assert.deepEqual(P.parseDelimited(text, ','), [['Account', 'Debit', 'Memo'], ['6100', '1,234.56', 'x, y'], ['2100', '', 'z']]);
  assert.deepEqual(P.parseDelimited('', ','), []);
  assert.equal(P.detectDelimiter('a\tb\nc,d'), '\t');
});

test('XLSX saved by a spreadsheet app: first sheet, shared strings, cached formula values, float noise removed', async () => {
  const buf = fs.readFileSync(path.join(__dirname, 'data', 'je-lines.xlsx'));
  const table = await P.readXlsx(new Uint8Array(buf));
  assert.deepEqual(table, [
    ['Account', 'Debit', 'Credit', 'Memo', 'Department', 'Profit Center', 'Location'],
    ['6100', '1234.56', '', 'Fuel "accrual", Nov', 'Operations', 'OTR', 'West'],
    ['2100 Accrued Expenses', '', '1234.56', 'Fuel & tolls <Nov>'],
    ['6100', '0.3', '', 'float noise', 'Operations', 'OTR', 'West'],
    ['2100', '', '0.3', 'Line\nbreak'],
  ]);
});

// Minimal zip writer for hand-made workbooks (stored and deflated entries).
function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text, store] of files) {
    const raw = Buffer.from(text, 'utf8');
    const data = store ? raw : zlib.deflateRawSync(raw);
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(store ? 0 : 8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(store ? 0 : 8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data);
    central.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

test('XLSX: first sheet found through the relationships, inline and rich strings, gaps, booleans, errors', async () => {
  const wb = '<workbook xmlns:r="r"><sheets><sheet name="Lines" sheetId="7" r:id="rId9"/><sheet name="Other" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const rels = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId9" Target="/xl/worksheets/sheet2.xml"/></Relationships>';
  const sst = '<sst><si><t>Account</t></si><si><r><t>Fuel </t></r><r><rPr/><t xml:space="preserve">&amp; tolls</t></r><rPh><t>x</t></rPh></si><si/></sst>';
  const s2 = '<worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Credit</t></is></c></row>' +
    '<row r="3"><c r="A3"><v>6100</v></c><c r="B3" t="s"><v>1</v></c><c r="C3"><v>1.0000000000000001E-2</v></c><c r="D3" t="b"><v>1</v></c><c r="E3" t="e"><v>#REF!</v></c><c r="F3" s="2"/></row>' +
    '<row r="4"><c r="A4" t="s"><v>2</v></c></row>' +
    '</sheetData></worksheet>';
  const bytes = zip([['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', rels, true], ['xl/sharedStrings.xml', sst], ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>WRONG</t></is></c></row></sheetData></worksheet>'], ['xl/worksheets/sheet2.xml', s2]]);
  assert.deepEqual(await P.readXlsx(bytes), [
    ['Account', '', 'Credit'],
    [],
    ['6100', 'Fuel & tolls', '0.01', 'TRUE', '#REF!'],
  ]);
});

test('XLSX: not a zip, or a zip with no workbook, gives a plain message', async () => {
  await assert.rejects(P.readXlsx(new TextEncoder().encode('Account,Debit\n')), /not an \.xlsx file/);
  await assert.rejects(P.readXlsx(zip([['hello.txt', 'hi']])), /no workbook/);
});
