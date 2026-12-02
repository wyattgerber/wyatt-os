/**
 * JE Builder posting: saves the source file, creates the journal entry with N/record (custom segments included),
 * then attaches the file. Only called with a checkEntry result that has ok === true, re-checked in the same request.
 *
 * Order: file first, JE second. If the JE save fails the file is deleted again, so nothing is left behind.
 * If only the attach fails, the JE stands and the caller gets a warning with the file's ID.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/record', 'N/file', 'N/search', 'N/url', 'N/format', 'N/log', './jeb_core', './jeb_config'],
  function (record, file, search, url, format, log, core, config) {
    'use strict';

    class PostError extends Error {}

    const FILE_TYPES = {
      csv: { type: file.Type.CSV, base64: false },
      tsv: { type: file.Type.PLAINTEXT, base64: false },
      txt: { type: file.Type.PLAINTEXT, base64: false },
      xlsx: { type: file.Type.EXCEL, base64: true },
    };

    /** The uploaded source as sent by the page: { kind: 'paste'|'file', name, encoding: 'text'|'base64', content }. */
    function sourceFile(src, externalId) {
      if (!src || typeof src.content !== 'string' || !src.content) throw new PostError('The source data is missing, so it cannot be attached. Paste or drop it again.');
      const ext = src.kind === 'paste' ? 'tsv' : String(src.name || '').toLowerCase().split('.').pop();
      const ft = FILE_TYPES[ext];
      if (!ft) throw new PostError('Only CSV, TSV, TXT and XLSX files can be posted.');
      if ((src.encoding === 'base64') !== ft.base64) throw new PostError('The source file arrived in the wrong encoding. Drop it again.');
      const bytes = ft.base64 ? Math.floor(src.content.length * 3 / 4) : src.content.length;
      if (bytes > config.MAX_SOURCE_BYTES) throw new PostError('The source file is too large to attach.');
      const base = src.kind === 'paste' ? 'pasted.tsv' : String(src.name).replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
      const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
      return { name: `${externalId}_${stamp}_${base}`, fileType: ft.type, contents: src.content };
    }

    function isoToDate(iso) {
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(y, m - 1, d);
    }

    /**
     * @param result  checkEntry() output, ok === true
     * @param src     source as sent by the page
     * @param user    { id, name, email }
     * @returns { id, tranid, url, fileId, warnings: [] }
     */
    function postEntry(result, src, user) {
      if (!result.ok) throw new PostError('The entry has errors; nothing was posted.');
      if (!config.SOURCE_FOLDER_ID) throw new PostError('JE Builder is not fully set up: an admin must set SOURCE_FOLDER_ID in jeb_config.js. Nothing was posted.');
      const warnings = [];
      const at = format.format({ value: new Date(), type: format.Type.DATETIMETZ });
      const plan = core.buildRecordPlan(result, config, { user: user.name, at, source: src.kind === 'paste' ? 'pasted' : src.name });

      // 1) source file
      const spec = sourceFile(src, result.header.externalId);
      const f = file.create({ name: spec.name, fileType: spec.fileType, contents: spec.contents, folder: config.SOURCE_FOLDER_ID, description: `JE Builder source, ${user.name}, ${at}` });
      const fileId = f.save();

      // 2) journal entry, all lines in one save: NetSuite creates it whole or not at all
      let jeId;
      try {
        const je = record.create({ type: record.Type.JOURNAL_ENTRY, isDynamic: false });
        for (const b of plan.body) je.setValue({ fieldId: b.fieldId, value: b.type === 'date' ? isoToDate(b.value) : b.value });
        plan.lines.forEach((fields, i) => {
          for (const f2 of fields) je.setSublistValue({ sublistId: 'line', fieldId: f2.fieldId, line: i, value: f2.value });
        });
        jeId = je.save({ enableSourcing: true, ignoreMandatoryFields: false });
      } catch (e) {
        try { file.delete({ id: fileId }); } catch (e2) { log.error('JE Builder: could not delete orphan source file', { fileId, error: String(e2) }); }
        log.error('JE Builder: save failed', { externalId: result.header.externalId, user: user.email, name: e.name, message: e.message });
        if (e.name === 'DUP_RCRD' || /external\s*id/i.test(e.message || '')) {
          throw new PostError('A JE with this external ID already exists (it may have just been posted from another window). Nothing new was posted.');
        }
        throw new PostError(`NetSuite rejected the JE, so nothing was posted: ${e.message || e.name}`);
      }

      // 3) attach the source file
      try {
        record.attach({ record: { type: 'file', id: fileId }, to: { type: record.Type.JOURNAL_ENTRY, id: jeId } });
      } catch (e) {
        warnings.push(`The JE was posted but the source file (File Cabinet ID ${fileId}) could not be attached: ${e.message || e.name}`);
      }

      let tranid = '';
      try { tranid = search.lookupFields({ type: search.Type.JOURNAL_ENTRY, id: jeId, columns: ['tranid'] }).tranid || ''; } catch (e) { /* number is cosmetic */ }
      const link = url.resolveRecord({ recordType: record.Type.JOURNAL_ENTRY, recordId: jeId });

      log.audit('JE Builder post', {
        jeId, tranid, externalId: result.header.externalId, user: user.email, subsidiary: result.header.subsidiary.id,
        period: result.header.period.name, lines: result.lines.length, debit: result.totals.debit, fileId,
      });
      return { id: String(jeId), tranid, url: link, fileId: String(fileId), warnings };
    }

    return { postEntry, PostError };
  });
