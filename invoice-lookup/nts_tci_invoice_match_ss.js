/**
 * nts_tci_invoice_match_ss.js
 *
 * Attaches TCI (Truck Centers, Inc.) invoice PDFs to their vendor bills: the catch-up for a PDF
 * whose bill was already in NetSuite when the email arrived.
 *
 * nts_tci_invoice_capture_ec.js saves each emailed TCI invoice as a waiting PDF:
 *   NTSINV|PENDING|ORDER=TCI-F181019237-01|INV=F181019237:01|BY=TCI email
 * The TMT integration puts the same invoice # on the bill (INVOICE_FIELDS). Usually the email comes
 * first: the PDF waits in Missing Invoices and nts_vendor_doc_match_ue.js attaches it the moment the
 * integration saves the bill. When the bill came first, this script attaches it on its next run.
 *
 * Every run, for each waiting TCI PDF (oldest first):
 *   1. Duplicate: if an earlier PDF (waiting or attached) has the same invoice #, this one is
 *      marked DUPLICATE (it leaves Missing Invoices; the file is kept).
 *   2. If exactly one vendor bill carries that invoice # (compared without punctuation, so
 *      F181019237:01 = F18101923701), the PDF is attached to it and marked MATCHED, which takes it
 *      out of Missing Invoices. Two or more bills with it: left for a person (logged).
 *   3. No bill yet: it keeps waiting.
 *
 * DOC_MARK and INVOICE_FIELDS must stay identical to nts_vendor_doc_match_ue.js.
 *
 * DEPLOYMENT
 *   Script type   Scheduled Script; deployment Status Scheduled, every 15 minutes
 *   Execute as    a role that can read vendor bills and edit and attach File Cabinet files
 *
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/query', 'N/record', 'N/file', 'N/runtime', 'N/log'],
function (query, record, file, runtime, log) {

    // ---------------------------------------------------------------------
    // POLICY
    // ---------------------------------------------------------------------

    var DOC_MARK = 'NTSINV|';

    // Vendor bill fields that hold the vendor's invoice # (SuiteQL column names). The TMT
    // integration fills "Invoice # (TMT)".
    var INVOICE_FIELDS = ['custbody_tmt_invoice_number'];

    // Only bills dated within this many days are searched (keeps the search fast).
    var BILL_LOOKBACK_DAYS = 365;

    // Most PDFs looked at per run, and the governance kept in reserve.
    var MAX_PER_RUN = 50;
    var MIN_USAGE = 300;

    // ---------------------------------------------------------------------

    function norm(s) {
        return String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
    }

    /** F181019237:01 -> F18101923701 (how invoice #s are compared). */
    function compact(s) {
        return norm(s).replace(/[^A-Z0-9]/g, '');
    }

    /** NTSINV|STATE|KEY=value|... -> { state, order, unit, inv, by, bill, at } or null. */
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

    function describe(state, d, billId) {
        return DOC_MARK + state + '|ORDER=' + d.order + (d.unit ? '|UNIT=' + d.unit : '') + '|INV=' + d.inv + '|BY=' + (d.by || '')
             + (billId ? '|BILL=' + billId : '') + (state === 'MATCHED' ? '|AT=' + new Date().toISOString().slice(0, 10) : '');
    }

    function sql(q, params) {
        return query.runSuiteQL({ query: q, params: params || [] }).asMappedResults();
    }

    /** The waiting TCI PDFs, oldest first. */
    function waitingTci() {
        return sql('SELECT id, description FROM file WHERE description LIKE ? AND description LIKE ? ORDER BY id',
                   [DOC_MARK + 'PENDING|%', '%|INV=%'])
            .map(function (r) { var d = parse(r.description) || {}; d.id = Number(r.id); return d; })
            .filter(function (d) { return d.state === 'PENDING' && d.inv && d.order; });
    }

    /** Is there an earlier PDF (waiting or attached) for the same invoice #? */
    function earlierCopy(d) {
        return sql('SELECT id, description FROM file WHERE description LIKE ? AND id < ?', ['%|INV=' + d.inv + '|%', d.id])
            .some(function (r) {
                var o = parse(r.description);
                return o && (o.state === 'PENDING' || o.state === 'MATCHED') && compact(o.inv) === compact(d.inv);
            });
    }

    /** Vendor bills that carry this invoice # in any INVOICE_FIELDS field. */
    function billsByInvoice(inv) {
        var tests = INVOICE_FIELDS.map(function (f) { return "REGEXP_REPLACE(UPPER(t." + f + "), '[^A-Z0-9]', '') = ?"; });
        return sql("SELECT t.id AS id, t.tranid AS tranid FROM transaction t WHERE t.type = 'VendBill' "
                 + 'AND t.trandate >= SYSDATE - ' + Number(BILL_LOOKBACK_DAYS) + ' AND (' + tests.join(' OR ') + ')',
                   INVOICE_FIELDS.map(function () { return compact(inv); }));
    }

    function handle(d) {
        if (earlierCopy(d)) {
            var f = file.load({ id: d.id });
            f.description = describe('DUPLICATE', d);
            f.save();
            log.audit({ title: 'tci invoice duplicate', details: 'File ' + d.id + ': invoice ' + d.inv + ' was already received; marked DUPLICATE.' });
            return;
        }

        var bills = billsByInvoice(d.inv);
        if (bills.length > 1) {
            log.audit({ title: 'tci invoice needs review', details: 'Invoice ' + d.inv + ' is on ' + bills.length + ' bills; file ' + d.id + ' left in Missing Invoices.' });
            return;
        }
        if (!bills.length) return;   // TMT has not sent the bill yet

        // Attach first; only then mark it matched, so a failure leaves the PDF waiting.
        var b = bills[0];
        record.attach({ record: { type: 'file', id: d.id }, to: { type: record.Type.VENDOR_BILL, id: Number(b.id) } });
        d.order = norm(b.tranid) || d.order;
        var g = file.load({ id: d.id });
        g.description = describe('MATCHED', d, Number(b.id));
        g.save();
        log.audit({ title: 'tci invoice attached', details: 'File ' + d.id + ' (invoice ' + d.inv + ') attached to bill ' + b.id + ' (order # ' + b.tranid + ')' });
    }

    function execute() {
        var script = runtime.getCurrentScript();
        var list = waitingTci().slice(0, MAX_PER_RUN);
        for (var i = 0; i < list.length; i++) {
            if (script.getRemainingUsage() < MIN_USAGE) {
                log.audit({ title: 'tci match stopped early', details: 'Governance low after ' + i + ' of ' + list.length + '; the rest wait for the next run.' });
                break;
            }
            try {
                handle(list[i]);
            } catch (e) {
                log.error({ title: 'tci match failed', details: 'File ' + list[i].id + ' (invoice ' + list[i].inv + ') :: ' + e.name + ': ' + e.message });
            }
        }
    }

    return { execute: execute };
});
