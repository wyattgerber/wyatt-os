/**
 * nts_vendor_doc_match_ue.js
 *
 * Attaches PDFs that were uploaded ahead of time to the vendor bill they belong to,
 * and carries the unit # entered at upload onto the bill.
 *
 * People drop invoice PDFs into the "Upload invoices" tab of the vendor invoice
 * lookup (nts_vendor_doc_lookup_sl.js), label each with a PO # and, if they
 * like, a unit #. Until a vendor bill with that PO # exists, the PDF waits in the
 * queue. This script runs when a vendor bill is saved: if PDFs are waiting for its
 * PO # (the bill's Reference No. / tranid), it
 *   - before the save: fills the bill's Unit # from the waiting PDF, but only when the
 *     bill has no unit # of its own (a unit # that came with the bill always wins), and
 *   - after the save: attaches the PDFs to the bill and marks them matched, which
 *     takes them out of the queue.
 *
 * Works for bills created by a CSV import, a script, a web service call or the UI.
 *
 * A waiting PDF is a File Cabinet file whose description looks like
 *   NTSINV|PENDING|ORDER=EPO-00019653|UNIT=2222|BY=Some Person
 * and once attached
 *   NTSINV|MATCHED|ORDER=EPO-00019653|UNIT=2222|BY=Some Person|BILL=2508|AT=2026-11-10
 * (UNIT is left out when none was entered.)
 *
 * TCI invoices emailed in (nts_tci_invoice_capture_ec.js) wait with INV=<TCI invoice #> instead:
 *   NTSINV|PENDING|ORDER=TCI-F181019237-01|INV=F181019237:01|BY=TCI email
 * Those are matched by INVOICE number, never by PO #: when a bill is saved whose INVOICE_FIELD
 * (filled by the TMT integration) holds that invoice #, the PDF is attached to it after the save.
 * If the bill was saved before the email arrived, nts_tci_invoice_match_ss.js attaches it later.
 * DOC_MARK and UNIT_FIELD below must stay identical to the ones in the Suitelet, and
 * INVOICE_FIELD to INVOICE_FIELDS in nts_tci_invoice_match_ss.js.
 *
 * DEPLOYMENT (see the notes that came with this file):
 *   Script type    User Event, deployed to Vendor Bill
 *   Functions      beforeSubmit AND afterSubmit
 *   Execute as     a role that can edit File Cabinet files and attach them to bills
 *   Contexts       leave blank (all), so CSV imports and web services are covered
 *
 * It never throws: a problem here must not stop a bill from saving. Failures are
 * written to the execution log, and the Suitelet's Queue tab retries any PDF whose
 * bill exists.
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/record', 'N/query', 'N/file', 'N/log'],
function (record, query, file, log) {

    var DOC_MARK = 'NTSINV|';

    // The bill's Unit # custom body field. Set to '' to ignore unit #s entirely.
    var UNIT_FIELD = 'custbody_unit';

    // The bill's vendor invoice # field, filled by the TMT integration ("Invoice # (TMT)"). Waiting
    // TCI PDFs with this invoice # are attached when the bill is saved. Set to '' to switch that off.
    var INVOICE_FIELD = 'custbody_tmt_invoice_number';

    // Most PDFs attached by a single bill save (keeps well inside governance).
    var MAX_FILES = 10;

    function norm(s) {
        return String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
    }

    /** NTSINV|STATE|KEY=value|... -> { state, order, unit, by, bill, at } or null. */
    function parse(desc) {
        if (!desc || String(desc).indexOf(DOC_MARK) !== 0) return null;
        var parts = String(desc).split('|');
        var out = { state: parts[1] || '' };
        parts.slice(2).forEach(function (p) {
            var i = p.indexOf('=');
            if (i > 0) out[p.substring(0, i).toLowerCase()] = p.substring(i + 1);
        });
        return out;
    }

    function matchedDesc(order, unit, by, billId) {
        return DOC_MARK + 'MATCHED|ORDER=' + order + (unit ? '|UNIT=' + unit : '') + '|BY=' + (by || '')
             + '|BILL=' + billId + '|AT=' + new Date().toISOString().slice(0, 10);
    }

    /** PDFs waiting for this PO #, parsed, oldest first (at most MAX_FILES). TCI PDFs (INV=) are skipped. */
    function findWaiting(order) {
        // LIKE treats _ and % as wildcards, so confirm each hit exactly below.
        var rows = query.runSuiteQL({
            query: 'SELECT id, description FROM file WHERE description LIKE ? ORDER BY id',
            params: [DOC_MARK + 'PENDING|ORDER=' + order + '|%']
        }).asMappedResults();

        var out = [];
        rows.forEach(function (r) {
            var d = parse(r.description);
            if (d && d.state === 'PENDING' && d.order === order && !d.inv) {
                d.id = Number(r.id);
                out.push(d);
            }
        });
        return out.slice(0, MAX_FILES);
    }

    /**
     * Is there a different bill with this PO #? Then we cannot tell which one the
     * PDF belongs to, so it stays in the queue for a person to sort out.
     */
    function otherBillExists(order, billId) {
        return query.runSuiteQL({
            query: "SELECT id FROM transaction WHERE type = 'VendBill' AND UPPER(tranid) = ? AND id <> ?",
            params: [order, Number(billId || 0)]
        }).asMappedResults().length > 0;
    }

    /** The PO # to act on for this save, or '' when there is nothing to do. */
    function orderToMatch(context) {
        var UT = context.UserEventType;
        if (context.type !== UT.CREATE && context.type !== UT.EDIT) return '';

        var order = norm(context.newRecord.getValue({ fieldId: 'tranid' }));
        if (!order) return '';

        // On edit, only act when the PO # itself changed.
        if (context.type === UT.EDIT) {
            var before = norm(context.oldRecord.getValue({ fieldId: 'tranid' }));
            if (before === order) return '';
        }
        return order;
    }

    /** Before the bill is saved: fill in its unit # from a waiting PDF, if it has none. */
    function beforeSubmit(context) {
        try {
            if (!UNIT_FIELD) return;

            var order = orderToMatch(context);
            if (!order) return;

            var rec = context.newRecord;

            // The Unit # field may not exist in this account (a sandbox refresh can remove a
            // custom field that was only ever created there). Then there is nothing to fill in.
            if (!rec.getField({ fieldId: UNIT_FIELD })) return;

            // A unit # that arrived with the bill always wins.
            if (String(rec.getValue({ fieldId: UNIT_FIELD }) || '').trim()) return;

            var withUnit = findWaiting(order).filter(function (d) { return d.unit; })[0];
            if (!withUnit) return;

            if (otherBillExists(order, rec.id)) return;

            rec.setValue({ fieldId: UNIT_FIELD, value: withUnit.unit });
            log.audit({
                title: 'vendor doc unit set',
                details: 'PO # ' + order + ': unit # ' + withUnit.unit + ' taken from file ' + withUnit.id
            });
        } catch (e) {
            log.error({ title: 'vendor doc unit failed', details: e.name + ': ' + e.message });
        }
    }

    /** F181019237:01 -> F18101923701 (how invoice #s are compared). */
    function compact(s) {
        return norm(s).replace(/[^A-Z0-9]/g, '');
    }

    /**
     * The invoice # to act on for this save ('' = nothing to do): on create, or when it changed on
     * an edit, including an inline edit (XEDIT: a field changed on the bill's view page, or by a
     * mass update), where newRecord holds only the fields that changed.
     */
    function invoiceToMatch(context) {
        if (!INVOICE_FIELD) return '';
        var UT = context.UserEventType;
        var t = context.type;
        if (t !== UT.CREATE && t !== UT.EDIT && t !== UT.XEDIT) return '';
        if (t === UT.XEDIT) {
            var changed = context.newRecord.getFields ? context.newRecord.getFields() : [];
            if (changed.indexOf(INVOICE_FIELD) < 0) return '';
        }
        var inv = norm(context.newRecord.getValue({ fieldId: INVOICE_FIELD }));
        if (!compact(inv)) return '';
        if (t !== UT.CREATE && compact(context.oldRecord.getValue({ fieldId: INVOICE_FIELD })) === compact(inv)) return '';
        return inv;
    }

    /** The bill's PO # (tranid). An inline edit does not carry it, so it is read from the bill. */
    function billPo(context) {
        var po = norm(context.newRecord.getValue({ fieldId: 'tranid' }));
        if (po) return po;
        var rows = query.runSuiteQL({ query: 'SELECT tranid FROM transaction WHERE id = ?', params: [Number(context.newRecord.id)] }).asMappedResults();
        return rows.length ? norm(rows[0].tranid) : '';
    }

    /** TCI PDFs waiting for this invoice #, parsed, oldest first. */
    function findWaitingByInvoice(inv) {
        var out = [];
        query.runSuiteQL({
            query: 'SELECT id, description FROM file WHERE description LIKE ? AND description LIKE ? ORDER BY id',
            params: [DOC_MARK + 'PENDING|%', '%|INV=%']
        }).asMappedResults().forEach(function (r) {
            var d = parse(r.description);
            if (d && d.state === 'PENDING' && d.inv && compact(d.inv) === compact(inv)) {
                d.id = Number(r.id);
                out.push(d);
            }
        });
        return out.slice(0, MAX_FILES);
    }

    /** Does a different vendor bill carry this invoice # too? Then a person decides. */
    function otherBillHasInvoice(inv, billId) {
        return query.runSuiteQL({
            query: "SELECT id FROM transaction WHERE type = 'VendBill' AND id <> ? AND REGEXP_REPLACE(UPPER(" + INVOICE_FIELD + "), '[^A-Z0-9]', '') = ?",
            params: [Number(billId || 0), compact(inv)]
        }).asMappedResults().length > 0;
    }

    /** After the save: attach the TCI PDFs waiting for this bill's invoice #. */
    function attachByInvoice(context) {
        var inv = invoiceToMatch(context);
        if (!inv) return;

        var billId = context.newRecord.id;
        var mine = findWaitingByInvoice(inv);
        if (!mine.length) {
            log.debug({ title: 'vendor doc invoice check', details: 'Bill ' + billId + ' (' + context.type + '): no TCI PDF is waiting for invoice # ' + inv + '.' });
            return;
        }

        if (otherBillHasInvoice(inv, billId)) {
            log.audit({ title: 'vendor doc invoice skipped', details: 'Invoice # ' + inv + ' is on more than one bill; ' + mine.length + ' PDF(s) left in the queue.' });
            return;
        }

        var order = billPo(context);
        mine.forEach(function (d) {
            try {
                record.attach({
                    record: { type: 'file', id: d.id },
                    to: { type: record.Type.VENDOR_BILL, id: Number(billId) }
                });
                var f = file.load({ id: d.id });
                f.description = DOC_MARK + 'MATCHED|ORDER=' + (order || d.order) + (d.unit ? '|UNIT=' + d.unit : '') + '|INV=' + d.inv
                              + '|BY=' + (d.by || '') + '|BILL=' + billId + '|AT=' + new Date().toISOString().slice(0, 10);
                f.save();
                log.audit({ title: 'vendor doc invoice attached', details: 'File ' + d.id + ' (invoice ' + d.inv + ') attached to bill ' + billId });
            } catch (e) {
                log.error({ title: 'vendor doc attach failed', details: 'File ' + d.id + ' :: ' + e.name + ': ' + e.message });
            }
        });
    }

    /** After the bill is saved: attach the waiting PDFs and take them out of the queue. */
    function afterSubmit(context) {
        // One line per save (Debug log level), so an empty log means this script did not run at all.
        try {
            var nr = context.newRecord, or = context.oldRecord;
            log.debug({ title: 'vendor doc match run', details: 'Bill ' + nr.id + ' ' + context.type
                + ': PO # ' + (nr.getValue({ fieldId: 'tranid' }) || '(not in this save)')
                + (INVOICE_FIELD ? ', invoice # ' + (or ? '"' + (or.getValue({ fieldId: INVOICE_FIELD }) || '') + '" -> ' : '')
                    + '"' + (nr.getValue({ fieldId: INVOICE_FIELD }) || '') + '"' : '') });
        } catch (e) { /* logging only */ }

        // TCI invoices, by invoice #. On its own so a problem here never stops the PO # matching.
        try {
            attachByInvoice(context);
        } catch (e) {
            log.error({ title: 'vendor doc invoice match failed', details: e.name + ': ' + e.message });
        }

        try {
            var order = orderToMatch(context);
            if (!order) return;

            var billId = context.newRecord.id;
            var mine = findWaiting(order);
            if (!mine.length) return;

            if (otherBillExists(order, billId)) {
                log.audit({
                    title: 'vendor doc match skipped',
                    details: 'PO # ' + order + ' is used by more than one bill; ' + mine.length + ' PDF(s) left in the queue.'
                });
                return;
            }

            mine.forEach(function (d) {
                try {
                    // Attach first. Only mark it matched once the attach worked, so a
                    // failure leaves the PDF in the queue rather than losing track of it.
                    record.attach({
                        record: { type: 'file', id: d.id },
                        to: { type: record.Type.VENDOR_BILL, id: Number(billId) }
                    });

                    var f = file.load({ id: d.id });
                    f.description = matchedDesc(order, d.unit, d.by, billId);
                    f.save();

                    log.audit({
                        title: 'vendor doc attached',
                        details: 'File ' + d.id + ' attached to bill ' + billId + ' (PO # ' + order + ')'
                    });
                } catch (e) {
                    log.error({ title: 'vendor doc attach failed', details: 'File ' + d.id + ' :: ' + e.name + ': ' + e.message });
                }
            });
        } catch (e) {
            log.error({ title: 'vendor doc match failed', details: e.name + ': ' + e.message });
        }
    }

    return { beforeSubmit: beforeSubmit, afterSubmit: afterSubmit };
});
