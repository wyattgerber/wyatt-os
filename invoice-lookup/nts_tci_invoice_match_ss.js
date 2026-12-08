/**
 * nts_tci_invoice_match_ss.js
 *
 * Attaches TCI (Truck Centers, Inc.) invoice PDFs to their vendor bills.
 *
 * nts_tci_invoice_capture_ec.js saves each emailed TCI invoice as a waiting PDF:
 *   NTSINV|PENDING|ORDER=TCI-F181019237-01|INV=F181019237:01|BY=TCI email
 * Every run, for each of those (oldest first), this script:
 *   1. Duplicate: if an earlier PDF (waiting or attached) has the same TCI invoice #, this one is
 *      marked DUPLICATE (it leaves Missing Invoices; the file is kept).
 *   2. By invoice #: if exactly one vendor bill carries that invoice # (in a REF_FIELDS field,
 *      compared without punctuation, so F181019237:01 = F18101923701), the PDF is attached to it.
 *   3. PO # from TMT: while the order # is still the TCI-... stand-in, it asks TMT (through the
 *      API at TMT_LOOKUP_URL) for the PO # of that invoice and puts it on the PDF as its order #.
 *   4. By PO #: the PDF is attached to the vendor bill with that order # (Reference No.) when that
 *      is certain: exactly one bill has it, no other TCI PDF is waiting for the same PO, and the
 *      bill does not carry a different invoice #. Otherwise it keeps waiting (a later run, or a
 *      person in Missing Invoices, sorts it out).
 * Attached PDFs are marked MATCHED, which takes them out of Missing Invoices.
 *
 * PDFs that carry INV= are left to this script: the bill-save script (nts_vendor_doc_match_ue.js)
 * and the lookup's own attach-on-visit skip them. Changing the order # of one in Missing Invoices
 * drops INV=, and it then attaches like any uploaded PDF.
 *
 * DEPLOYMENT
 *   Script type   Scheduled Script; deployment Status Scheduled, every 15 minutes
 *   Execute as    a role that can read vendor bills and edit and attach File Cabinet files
 *   API secret    TMT_LOOKUP_SECRET (Setup > Company > API Secrets), allowed for this script
 *
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/query', 'N/record', 'N/file', 'N/https', 'N/runtime', 'N/log'],
function (query, record, file, https, runtime, log) {

    // ---------------------------------------------------------------------
    // POLICY
    // ---------------------------------------------------------------------

    // Must stay identical to nts_vendor_doc_lookup_sl.js and nts_tci_invoice_capture_ec.js.
    var DOC_MARK = 'NTSINV|';
    var ORDER_PLACEHOLDER_PREFIX = 'TCI-';

    // Vendor bill fields that can hold the vendor's invoice # (SuiteQL column names on the
    // transaction table). The lookup shows the same fields as "Invoice #" (its REF_FIELDS).
    // Add a custom body field here if the TMT integration puts the invoice # there.
    var REF_FIELDS = ['externalid', 'otherrefnum'];

    // Only bills dated within this many days are searched by invoice # (keeps the search fast).
    var BILL_LOOKBACK_DAYS = 365;

    // PO # lookup in TMT, through an API (no direct database connection). '' = off: PDFs are then
    // matched by invoice # only, or by a person in Missing Invoices.
    //   TMT_LOOKUP_URL      the address to ask, with {invoice} where the TCI invoice # goes, e.g.
    //                       'https://<api host>/api/TmtVendorInvoice?$filter=InvoiceNumber eq \'{invoice}\''
    //   TMT_LOOKUP_SECRET   script ID of the NetSuite API Secret that holds the API key (the key
    //                       itself is kept in 1Password and typed into NetSuite, never in this file)
    //   TMT_LOOKUP_HEADER   the request header the key goes in
    //   TMT_RESULT_LIST     where the rows are in the JSON answer ('value' for an OData API; '' if
    //                       the answer is the list itself, or a single object)
    //   TMT_PO_FIELD        the PO # field in a row
    var TMT_LOOKUP_URL = '';
    var TMT_LOOKUP_SECRET = 'custsecret_nts_tmt_po_lookup';
    var TMT_LOOKUP_HEADER = 'X-API-Key';
    var TMT_RESULT_LIST = 'value';
    var TMT_PO_FIELD = 'PoNumber';

    // Most PDFs looked at per run, and the governance kept in reserve.
    var MAX_PER_RUN = 40;
    var MIN_USAGE = 300;

    // ---------------------------------------------------------------------

    function norm(s) {
        return String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
    }

    /** F181019237:01 -> F18101923701 (how invoice #s are compared). */
    function compact(s) {
        return norm(s).replace(/[^A-Z0-9]/g, '');
    }

    function isPlaceholder(order) {
        return norm(order).indexOf(ORDER_PLACEHOLDER_PREFIX) === 0;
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
        return sql('SELECT id, name, description FROM file WHERE description LIKE ? AND description LIKE ? ORDER BY id',
                   [DOC_MARK + 'PENDING|%', '%|INV=%'])
            .map(function (r) { var d = parse(r.description) || {}; d.id = Number(r.id); d.name = r.name; return d; })
            .filter(function (d) { return d.state === 'PENDING' && d.inv && d.order; });
    }

    /** Is there an earlier PDF (waiting or attached) for the same TCI invoice #? */
    function earlierCopy(d) {
        return sql('SELECT id, description FROM file WHERE description LIKE ? AND id < ?', ['%|INV=' + d.inv + '|%', d.id])
            .some(function (r) {
                var o = parse(r.description);
                return o && (o.state === 'PENDING' || o.state === 'MATCHED') && compact(o.inv) === compact(d.inv);
            });
    }

    /** Vendor bills whose invoice # (any REF_FIELDS field) is this TCI invoice #. */
    function billsByInvoice(inv) {
        var c = compact(inv);
        var tests = REF_FIELDS.map(function (f) { return "REGEXP_REPLACE(UPPER(t." + f + "), '[^A-Z0-9]', '') = ?"; });
        return sql("SELECT t.id AS id, t.tranid AS tranid FROM transaction t WHERE t.type = 'VendBill' "
                 + 'AND t.trandate >= SYSDATE - ' + Number(BILL_LOOKBACK_DAYS) + ' AND (' + tests.join(' OR ') + ')',
                   REF_FIELDS.map(function () { return c; }));
    }

    /** Vendor bills with this order # (Reference No.), each with its invoice # values. */
    function billsByOrder(order) {
        var cols = REF_FIELDS.map(function (f, i) { return 't.' + f + ' AS ref' + i; }).join(', ');
        return sql("SELECT t.id AS id, t.tranid AS tranid, " + cols + " FROM transaction t WHERE t.type = 'VendBill' AND UPPER(t.tranid) = ?",
                   [norm(order)])
            .map(function (r) {
                var refs = REF_FIELDS.map(function (f, i) { return r['ref' + i]; }).filter(function (v) { return v !== null && v !== undefined && String(v).trim() !== ''; });
                return { id: Number(r.id), tranid: r.tranid, refs: refs };
            });
    }

    /** Another TCI PDF waiting for the same PO #? Then the PO alone cannot say which bill is whose. */
    function otherTciForOrder(order, id) {
        return sql('SELECT id, description FROM file WHERE description LIKE ? AND id <> ?', [DOC_MARK + 'PENDING|ORDER=' + order + '|%', id])
            .some(function (r) { var o = parse(r.description); return o && o.state === 'PENDING' && o.inv && norm(o.order) === norm(order); });
    }

    /** Asks TMT for the PO # of a TCI invoice. '' when unknown; throws on a failed call. */
    function lookupPo(inv) {
        var headers = { Accept: 'application/json' };
        headers[TMT_LOOKUP_HEADER] = https.createSecureString({ input: '{' + TMT_LOOKUP_SECRET + '}' });
        var res = https.get({ url: TMT_LOOKUP_URL.replace('{invoice}', encodeURIComponent(inv)), headers: headers });
        if (res.code === 404) return '';
        if (res.code < 200 || res.code > 299) throw new Error('TMT lookup answered ' + res.code + ' for invoice ' + inv);
        var body = JSON.parse(res.body || 'null');
        var rows = TMT_RESULT_LIST ? (body && body[TMT_RESULT_LIST]) : body;
        if (rows && !Array.isArray(rows)) rows = [rows];
        var pos = {};
        (rows || []).forEach(function (r) { var p = norm(r && r[TMT_PO_FIELD]); if (p) pos[p] = true; });
        var list = Object.keys(pos);
        if (list.length > 1) {
            log.audit({ title: 'tci po lookup ambiguous', details: 'Invoice ' + inv + ' has more than one PO # in TMT: ' + list.join(', ') });
            return '';
        }
        var po = list[0] || '';
        return /^[A-Z0-9][A-Z0-9 _\/.-]{1,39}$/.test(po) ? po : '';
    }

    /** A free file name in the same folder for the new order #. */
    function renamed(d, order) {
        var f = file.load({ id: d.id });
        var orig = String(f.name || '').indexOf('__') > -1 ? f.name.substring(f.name.indexOf('__') + 2) : f.name;
        var base = order.replace(/[^A-Z0-9._ -]/g, '-') + '__' + orig;
        var stem = base.replace(/\.pdf$/i, ''), candidate = base;
        for (var n = 2; n < 50; n++) {
            if (!sql('SELECT id FROM file WHERE folder = ? AND name = ?', [Number(f.folder), candidate]).length) break;
            candidate = stem + ' (' + n + ').pdf';
        }
        f.name = candidate;
        return f;
    }

    function attach(d, bill) {
        // Attach first; only then mark it matched, so a failure leaves the PDF waiting.
        record.attach({ record: { type: 'file', id: d.id }, to: { type: record.Type.VENDOR_BILL, id: bill.id } });
        var f = file.load({ id: d.id });
        f.description = describe('MATCHED', d, bill.id);
        f.save();
        log.audit({ title: 'tci invoice attached', details: 'File ' + d.id + ' (invoice ' + d.inv + ') attached to bill ' + bill.id + ' (order # ' + bill.tranid + ')' });
    }

    /**
     * First pass for one PDF: duplicate check, match by invoice #, and the PO # lookup. Returns true
     * when the PDF still needs the second pass (matching by PO #). The second pass runs only after
     * every PDF in the run has had its PO # looked up, so two TCI invoices on one PO are both known
     * before either could be attached.
     */
    function firstPass(d) {
        // 1. A second copy of an invoice already in the lookup.
        if (earlierCopy(d)) {
            var f = file.load({ id: d.id });
            f.description = describe('DUPLICATE', d);
            f.save();
            log.audit({ title: 'tci invoice duplicate', details: 'File ' + d.id + ': invoice ' + d.inv + ' was already received; marked DUPLICATE.' });
            return false;
        }

        // 2. The bill carries the TCI invoice #.
        var byInv = billsByInvoice(d.inv);
        if (byInv.length === 1) {
            d.order = isPlaceholder(d.order) ? norm(byInv[0].tranid) || d.order : d.order;
            attach(d, { id: Number(byInv[0].id), tranid: byInv[0].tranid });
            return false;
        }
        if (byInv.length > 1) {
            log.audit({ title: 'tci invoice needs review', details: 'Invoice ' + d.inv + ' is on ' + byInv.length + ' bills; file ' + d.id + ' left in Missing Invoices.' });
            return false;
        }

        // 3. The PO # from TMT.
        if (isPlaceholder(d.order) && TMT_LOOKUP_URL) {
            var po = lookupPo(d.inv);
            if (!po) return false;   // not in TMT yet; try again next run
            var g = renamed(d, po);
            d.order = po;
            g.description = describe('PENDING', d);
            g.save();
            log.audit({ title: 'tci po found', details: 'File ' + d.id + ': invoice ' + d.inv + ' is PO ' + po + ' in TMT.' });
        }
        return !isPlaceholder(d.order);
    }

    /** Second pass: 4. the bill with that PO #, when there is no doubt which one. */
    function secondPass(d) {
        var bills = billsByOrder(d.order);
        if (bills.length !== 1) return;
        if (otherTciForOrder(d.order, d.id)) return;
        var b = bills[0];
        if (b.refs.length && !b.refs.some(function (r) { return compact(r) === compact(d.inv); })) return;
        attach(d, b);
    }

    function execute() {
        var script = runtime.getCurrentScript();
        var list = waitingTci().slice(0, MAX_PER_RUN);
        var second = [];
        var stopped = false;

        function run(items, fn, phase) {
            for (var i = 0; i < items.length; i++) {
                if (script.getRemainingUsage() < MIN_USAGE) {
                    log.audit({ title: 'tci match stopped early', details: 'Governance low in the ' + phase + ' pass after ' + i + ' of ' + items.length + '; the rest wait for the next run.' });
                    stopped = true;
                    return;
                }
                try {
                    if (fn(items[i])) second.push(items[i]);
                } catch (e) {
                    log.error({ title: 'tci match failed', details: 'File ' + items[i].id + ' (invoice ' + items[i].inv + ') :: ' + e.name + ': ' + e.message });
                }
            }
        }

        run(list, firstPass, 'first');
        if (!stopped) run(second.splice(0), function (d) { secondPass(d); return false; }, 'second');
    }

    return { execute: execute };
});
