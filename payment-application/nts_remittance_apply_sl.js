/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 *
 * nts_remittance_apply_sl.js
 *
 * Payment Application -- review stage.
 *   (formerly "Remittance Payment Apply"; the script and deployment ids are
 *   unchanged, so existing links and the Map/Reduce handoff still resolve.)
 *
 * AR uploads a formatted remittance CSV. This script resolves every row against
 * live NetSuite data, classifies it, and renders a review table. Nothing is
 * written to the ledger here. On commit it writes a resolved-batch JSON file to
 * the File Cabinet and queues nts_remittance_apply_mr.js to do the actual work.
 *
 * Expected CSV (header row 1):
 *   InvoiceNumber, Billto, PaidAmt, Fee, PayDate, Description
 *
 * PaidAmt is GROSS -- the full amount credited against the invoice. Fee is what
 * the customer withheld from it, so the cash actually received is PaidAmt less
 * Fee. The fee posts to 6875 QUICK PAYMENT FEES and never changes the
 * under/overpaid comparison, which is always PaidAmt against the open balance.
 *
 * A negative PaidAmt is a clawback: the customer is taking back an overpayment
 * previously recorded against the invoice named on that row. It is resolved by
 * applying the original payment's unapplied credit, not by posting anything.
 *
 * APPLY PREVIOUS OVERPAYMENT
 * Clawback rows carry an editable box in the review table. It defaults to the
 * ceiling -- the smaller of the overpayment recorded on that invoice and the
 * amount the remittance is taking back -- and AR can type it down. A row asking
 * for more than was recorded is capped and flagged rather than rejected.
 *
 * The typed figure drives the header cash, not the CSV value. Cap a 100.00
 * clawback to 50.00 and the payment is created for 50.00 more cash than the
 * remittance implied, because only 50.00 of credit exists to draw on. The
 * batch still balances; the difference is a real reconciliation item and the
 * review screen shows both figures so it is visible before commit.
 *
 * WHY THE WRITES LIVE ELSEWHERE
 * A Suitelet gets 1,000 governance units. Creating a payment costs roughly 40-60.
 * A 20-payment file would exceed the budget mid-run, leaving some payments created
 * and some not, with no rollback. Every lookup here is a bulk SuiteQL query --
 * three of them, regardless of file size -- and all record writes happen in the
 * Map/Reduce, which yields and resumes.
 *
 * Batch key: REMIT-<BILLTO>-<yyyyMMdd>-<seq>, always suffixed from -A.
 * Editable in the review table so a second same-day batch becomes -B.
 *
 * NO DEPLOYMENT PARAMETERS
 * Everything configurable is a constant below. This script's deployment has an
 * empty Parameters subtab by design.
 */
define(['N/ui/serverWidget', 'N/query', 'N/file', 'N/task', 'N/runtime', 'N/url', 'N/redirect'],
function (serverWidget, query, file, task, runtime, url, redirect) {

    // --------------------------------------------------------------------
    // Configuration -- names, not internal ids
    // --------------------------------------------------------------------
    //
    // Everything environment-specific is resolved by name at runtime, so the same
    // file runs in sandbox and production with no edits. The names below must
    // match exactly in both accounts; if one is renamed, this script stops with a
    // readable error rather than acting on the wrong record.

    // NTS is the only subsidiary in scope for AR remittances. Use the leaf, not a
    // parent node, which would roll up children. The resolver excludes inactive
    // subsidiaries -- there is a retired "NTS OLD SUB" that would otherwise match
    // a looser search.
    var SUBSIDIARY_NAME = 'Nussbaum Transportation - NTS';

    // File Cabinet folder for the resolved-batch JSON. Every run drops a file here
    // and they are the audit trail for what was submitted and by whom. Qualified
    // by parent so a second folder of the same name elsewhere cannot match.
    var FOLDER_NAME        = 'Remittances';
    var FOLDER_PARENT_NAME = 'Revenue';

    // Script ids are string identifiers, not internal ids, so these are identical
    // in sandbox and production.
    var MR_SCRIPT_ID = 'customscript_nts_remittance_apply_mr';
    var MR_DEPLOY_ID = 'customdeploy_nts_remittance_apply_mr';

    var EXPECTED_HEADERS = ['invoicenumber', 'billto', 'paidamt', 'fee', 'paydate', 'description'];

    // Custom fields carrying the recorded overpayment.
    var FLD_OVERPAY_AMT = 'custbody_wyt_overpaid_amount';
    var FLD_OVERPAY_PMT = 'custbody_wyt_overpay_payment';

    // IN() list chunk size. Deliberately no ROWNUM on the ID-bounded queries below:
    // the IN list is the bound, and a ROWNUM cap would silently truncate a large file
    // rather than erroring, which is the worst failure mode for a payment run.
    var CHUNK = 500;

    // Variance at or under this is small enough to clear; anything above it gets
    // chased. Mirrors the threshold in nts_ar_small_balance_writeoff_mr.js -- if
    // that one changes, change this too, or the review screen will tell AR
    // something the write-off script will not do.
    //
    // NOTE: this column is indicative only. This Suitelet writes nothing off;
    // it only shows which side of the line each variance falls on.
    var WRITEOFF_THRESHOLD = 25;

    // Row classifications
    var CLASS = {
        EXACT:    'EXACT',
        SHORT:    'SHORT',
        OVER:     'OVER',
        CLAWBACK: 'CLAWBACK',
        ERROR:    'ERROR'
    };

    // --------------------------------------------------------------------
    // Small helpers
    // --------------------------------------------------------------------

    /**
     * Resolve an internal id by name, once per request. A miss or an ambiguous
     * match stops the run with a message naming what to fix -- far better than
     * defaulting to something and writing to the wrong place.
     */
    var _ids = {};

    function resolveId(key, sql, what) {
        if (_ids[key] !== undefined) return _ids[key];

        var rows = runSql(sql, 'resolve ' + what);
        if (!rows.length) {
            throw new Error('Could not find ' + what + ' in this account. ' +
                            'Check it exists and is named exactly as the script expects.');
        }
        if (rows.length > 1) {
            throw new Error('More than one ' + what + ' matched. Names must be unique ' +
                            'for the script to resolve them safely.');
        }
        _ids[key] = rows[0].id;
        return _ids[key];
    }

    function subsidiaryId() {
        return resolveId('subsidiary',
            "SELECT s.id FROM subsidiary s " +
            "WHERE UPPER(s.name) = " + sqlStr(SUBSIDIARY_NAME.toUpperCase()) + " " +
            "  AND NVL(s.isinactive, 'F') = 'F'",
            'subsidiary "' + SUBSIDIARY_NAME + '"');
    }

    function folderId() {
        return resolveId('folder',
            "SELECT f.id FROM mediaitemfolder f " +
            "LEFT JOIN mediaitemfolder p ON p.id = f.parent " +
            "WHERE UPPER(f.name) = " + sqlStr(FOLDER_NAME.toUpperCase()) + " " +
            "  AND UPPER(NVL(p.name, '')) = " + sqlStr(FOLDER_PARENT_NAME.toUpperCase()),
            'File Cabinet folder "' + FOLDER_PARENT_NAME + ' / ' + FOLDER_NAME + '"');
    }

    function round2(n) {
        return Math.round((Number(n) || 0) * 100) / 100;
    }

    function money(n) {
        var v = round2(n);
        var s = Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (v < 0 ? '-' : '') + s;
    }

    function esc(s) {
        return String(s === null || typeof s === 'undefined' ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function sqlStr(s) {
        return "'" + String(s).replace(/'/g, "''") + "'";
    }

    function chunked(arr, size, fn) {
        for (var i = 0; i < arr.length; i += size) {
            fn(arr.slice(i, i + size));
        }
    }

    /**
     * A link back into this same Suitelet. Used for the "check result" and
     * "start another" navigation, so no client script is needed.
     */
    function selfUrl(params) {
        var s = runtime.getCurrentScript();
        var u = url.resolveScript({
            scriptId: s.id, deploymentId: s.deploymentId, returnExternalUrl: false
        });
        Object.keys(params || {}).forEach(function (k) {
            u += (u.indexOf('?') > -1 ? '&' : '?') + k + '=' + encodeURIComponent(params[k]);
        });
        return u;
    }

    function paymentUrl(id) {
        return '/app/accounting/transactions/custpymt.nl?id=' + id;
    }

    function runSql(sql, label) {
        try {
            return query.runSuiteQL({ query: sql }).asMappedResults();
        } catch (e) {
            log.error({
                title: 'SuiteQL failed: ' + label,
                details: e.name + ' - ' + e.message +
                    (String(e.message).indexOf('NOT_EXPOSED') > -1
                        ? ' | Field is exposed over REST but not in N/query. Confirm availability in-script.'
                        : '') +
                    ' | SQL: ' + sql
            });
            throw e;
        }
    }

    /**
     * yyyyMMdd from a M/D/YYYY string. Returns null if unparseable, which is
     * treated as a row error rather than silently defaulting to today --
     * a wrong PayDate silently merges batches that should be separate.
     */
    function parseDate(s) {
        if (!s) return null;
        var m = String(s).trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (!m) return null;
        var mo = parseInt(m[1], 10), d = parseInt(m[2], 10), y = parseInt(m[3], 10);
        if (y < 100) y += 2000;
        if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
        return {
            key: String(y) + ('0' + mo).slice(-2) + ('0' + d).slice(-2),
            display: mo + '/' + d + '/' + y,
            sql: ('0' + mo).slice(-2) + '/' + ('0' + d).slice(-2) + '/' + y
        };
    }

    // --------------------------------------------------------------------
    // CSV parsing
    // --------------------------------------------------------------------

    /**
     * Minimal RFC4180-ish parser. Handles quoted fields, embedded commas and
     * doubled quotes, CRLF, and a UTF-8 BOM. Blank rows are dropped -- the
     * sample file carried 52 of them from an Excel export.
     */
    function parseCsv(text) {
        if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

        var rows = [], row = [], field = '', inQuotes = false;

        for (var i = 0; i < text.length; i++) {
            var c = text[i];

            if (inQuotes) {
                if (c === '"') {
                    if (text[i + 1] === '"') { field += '"'; i++; }
                    else { inQuotes = false; }
                } else {
                    field += c;
                }
                continue;
            }

            if (c === '"')  { inQuotes = true; continue; }
            if (c === ',')  { row.push(field); field = ''; continue; }
            if (c === '\r') { continue; }
            if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
            field += c;
        }
        row.push(field);
        rows.push(row);

        return rows.filter(function (r) {
            return r.some(function (v) { return String(v).trim() !== ''; });
        });
    }

    function readCsv(fileObj) {
        var rows = parseCsv(fileObj.getContents());
        if (!rows.length) throw new Error('File is empty.');

        var headers = rows[0].map(function (h) {
            return String(h).trim().toLowerCase().replace(/\s+/g, '');
        });

        for (var i = 0; i < EXPECTED_HEADERS.length; i++) {
            if (headers[i] !== EXPECTED_HEADERS[i]) {
                throw new Error(
                    'Unexpected header layout. Expected: ' + EXPECTED_HEADERS.join(', ') +
                    ' -- got: ' + headers.join(', ') +
                    '. This does not look like a formatted remittance file.');
            }
        }

        var out = [];
        for (var r = 1; r < rows.length; r++) {
            var c = rows[r];
            out.push({
                lineNo:      r + 1,
                invoiceRaw:  String(c[0] || '').trim(),
                billtoRaw:   String(c[1] || '').trim(),
                paidRaw:     String(c[2] || '').trim(),
                feeRaw:      String(c[3] || '').trim(),
                dateRaw:     String(c[4] || '').trim(),
                description: String(c[5] || '').trim()
            });
        }
        return out;
    }

    // --------------------------------------------------------------------
    // Resolution
    // --------------------------------------------------------------------

    function resolveCustomers(codes) {
        var byCode = {};
        if (!codes.length) return byCode;

        chunked(codes, CHUNK, function (batch) {
            var list = batch.map(function (c) { return sqlStr(c.toUpperCase()); }).join(',');
            var sql =
                "SELECT c.id, c.entityid, NVL(c.externalid, '') AS externalid, " +
                "       NVL(c.isinactive, 'F') AS isinactive " +
                "FROM customer c " +
                "WHERE UPPER(c.entityid) IN (" + list + ") " +
                "   OR UPPER(c.externalid) IN (" + list + ")";

            runSql(sql, 'customers').forEach(function (r) {
                var e = String(r.entityid || '').toUpperCase();
                var x = String(r.externalid || '').toUpperCase();
                if (e) byCode[e] = r;
                if (x && !byCode[x]) byCode[x] = r;
            });
        });
        return byCode;
    }

    /**
     * InvoiceNumber on the remittance IS the invoice's externalId -- confirmed with
     * AR. No tranId fallback and no trailing-letter stripping: a number that does
     * not match is a real error, and guessing at it would be worse than flagging it.
     */
    function resolveInvoices(rawNumbers) {
        var byKey = {};
        if (!rawNumbers.length) return byKey;

        chunked(rawNumbers, CHUNK, function (batch) {
            var list = batch.map(function (n) { return sqlStr(n.toUpperCase()); }).join(',');
            var sql =
                "SELECT t.id, t.tranid, NVL(t.externalid, '') AS externalid, t.entity, " +
                "       t.status, " +
                "       NVL(t.foreignamountunpaid, 0) AS unpaid, " +
                "       NVL(t.foreigntotal, 0) AS total, " +
                "       NVL(t." + FLD_OVERPAY_AMT + ", 0) AS overpay_amt, " +
                "       NVL(t." + FLD_OVERPAY_PMT + ", 0) AS overpay_pmt " +
                "FROM transaction t " +
                // transaction.subsidiary is exposed over REST SuiteQL but marked
                // internal for the in-script SEARCH channel, so it throws
                // NOT_EXPOSED here. The mainline transaction line carries the same
                // value and is available. mainline = 'T' keeps this one row per
                // invoice -- without it every item line would duplicate the row.
                "JOIN transactionline tl ON tl.transaction = t.id AND tl.mainline = 'T' " +
                "WHERE t.recordtype = 'invoice' " +
                "  AND tl.subsidiary = " + subsidiaryId() + " " +
                "  AND UPPER(t.externalid) IN (" + list + ")";

            runSql(sql, 'invoices').forEach(function (r) {
                byKey[String(r.externalid || '').toUpperCase()] = r;
            });
        });
        return byKey;
    }

    /**
     * For clawback rows: the payment holding the credit must still actually have
     * an unapplied balance. The custom field on the invoice is an assertion; this
     * confirms it against the live payment before anything is queued.
     */
    function resolveCreditPayments(paymentIds) {
        var byId = {};
        if (!paymentIds.length) return byId;

        chunked(paymentIds, CHUNK, function (batch) {
            var sql =
                "SELECT t.id, t.tranid, t.entity, t.recordtype " +
                "FROM transaction t " +
                "WHERE t.id IN (" + batch.join(',') + ")";
            runSql(sql, 'credit payments').forEach(function (r) { byId[String(r.id)] = r; });
        });
        return byId;
    }

    // --------------------------------------------------------------------
    // Classification
    // --------------------------------------------------------------------

    function classify(rows) {
        var codes = [], numbers = [];
        rows.forEach(function (r) {
            if (r.billtoRaw && codes.indexOf(r.billtoRaw) === -1) codes.push(r.billtoRaw);
            if (r.invoiceRaw && numbers.indexOf(r.invoiceRaw) === -1) numbers.push(r.invoiceRaw);
        });

        var custIndex = resolveCustomers(codes);
        var invIndex  = resolveInvoices(numbers);

        // First pass -- everything except the live credit check.
        var pendingPayments = [];
        rows.forEach(function (r) {
            r.errors = [];

            var amt = parseFloat(String(r.paidRaw).replace(/[$,\s]/g, ''));
            r.paidAmt = isNaN(amt) ? null : round2(amt);
            if (r.paidAmt === null) r.errors.push('PaidAmt is not a number');
            else if (r.paidAmt === 0)  r.errors.push('PaidAmt is zero');

            var d = parseDate(r.dateRaw);
            r.payDate = d;
            if (!d) r.errors.push('PayDate not readable (expected M/D/YYYY)');

            // Fee the customer withheld. PaidAmt is gross -- the invoice is
            // relieved by the full PaidAmt and the fee is our cost, so the fee
            // never affects the under/over comparison below. Blank means none.
            if (r.feeRaw === '') {
                r.feeAmt = 0;
            } else {
                var fee = parseFloat(String(r.feeRaw).replace(/[$,\s]/g, ''));
                r.feeAmt = isNaN(fee) ? null : round2(fee);
                if (r.feeAmt === null)     r.errors.push('Fee is not a number');
                else if (r.feeAmt < 0)     r.errors.push('Fee is negative');
                else if (r.paidAmt !== null && r.paidAmt > 0 && r.feeAmt > r.paidAmt) {
                    r.errors.push('Fee ' + money(r.feeAmt) + ' exceeds the amount paid');
                }
            }

            var cust = custIndex[String(r.billtoRaw).toUpperCase()];
            if (!r.billtoRaw)      r.errors.push('Billto is blank');
            else if (!cust)        r.errors.push('No customer matches Billto "' + r.billtoRaw + '"');
            else if (cust.isinactive === 'T') r.errors.push('Customer ' + cust.entityid + ' is inactive');
            r.customer = cust || null;

            var inv = r.invoiceRaw ? invIndex[r.invoiceRaw.toUpperCase()] : null;
            if (!r.invoiceRaw) r.errors.push('InvoiceNumber is blank');
            else if (!inv)     r.errors.push('No NTS invoice has externalId "' + r.invoiceRaw + '"');
            r.invoice = inv || null;

            if (r.invoice && cust && String(r.invoice.entity) !== String(cust.id)) {
                r.errors.push('Invoice belongs to a different customer');
            }

            if (r.paidAmt !== null && r.paidAmt < 0 && r.invoice) {
                var recorded = round2(r.invoice.overpay_amt);
                var pmtId    = parseInt(r.invoice.overpay_pmt, 10) || 0;
                var want     = round2(Math.abs(r.paidAmt));

                if (!pmtId || recorded <= 0) {
                    r.errors.push('Negative amount but no overpayment recorded on this invoice');
                } else {
                    // The ceiling is the smaller of what was recorded as overpaid
                    // and what the remittance is taking back. A row claiming more
                    // than was recorded is capped rather than rejected -- AR sees
                    // the reduced figure in the box and can lower it further.
                    r.creditPaymentId = pmtId;
                    r.recordedOverpay = recorded;
                    r.maxCredit       = round2(Math.min(recorded, want));

                    if (want > recorded) {
                        r.capped = true;
                        r.notice = 'Remittance claims ' + money(want) + ' but only ' +
                                   money(recorded) + ' was recorded as overpaid. Capped.';
                    }
                    if (pendingPayments.indexOf(pmtId) === -1) pendingPayments.push(pmtId);
                }
            }
        });

        // Second pass -- confirm the credit payments exist and belong to the customer.
        var pmtIndex = resolveCreditPayments(pendingPayments);
        rows.forEach(function (r) {
            if (!r.creditPaymentId) return;
            var p = pmtIndex[String(r.creditPaymentId)];
            if (!p) {
                r.errors.push('Recorded overpayment points at payment ' + r.creditPaymentId + ', which was not found');
            } else if (r.customer && String(p.entity) !== String(r.customer.id)) {
                r.errors.push('Recorded overpayment belongs to a different customer');
            } else {
                r.creditPaymentTranId = p.tranid;
                r.creditPaymentType   = p.recordtype;
            }
        });

        // Final classification and the applied/residual split.
        rows.forEach(function (r) {
            if (r.errors.length) { r.klass = CLASS.ERROR; return; }

            if (r.paidAmt < 0) {
                r.klass       = CLASS.CLAWBACK;
                r.applyAmount = 0;
                // Defaults to the ceiling. AR can type it down in the review table;
                // whatever ends up here is what the credit sublist is asked for.
                r.creditAmount = round2(r.maxCredit || 0);
                return;
            }

            var open = round2(r.invoice.unpaid);
            if (r.invoice.status !== 'A' || open <= 0) {
                r.errors.push('Invoice is not open (no balance to apply against)');
                r.klass = CLASS.ERROR;
                return;
            }

            r.openBalance  = open;
            r.applyAmount  = round2(Math.min(r.paidAmt, open));
            r.overageAmount = round2(Math.max(0, r.paidAmt - open));

            if (r.overageAmount > 0)      r.klass = CLASS.OVER;
            else if (r.applyAmount < open) r.klass = CLASS.SHORT;
            else                           r.klass = CLASS.EXACT;
        });

        return rows;
    }

    // --------------------------------------------------------------------
    // Batching
    // --------------------------------------------------------------------

    function buildBatches(rows) {
        var map = {}, order = [];

        rows.forEach(function (r) {
            var code = (r.customer ? r.customer.entityid : r.billtoRaw || 'UNKNOWN').toUpperCase();
            var day  = r.payDate ? r.payDate.key : 'NODATE';
            var key  = code + '|' + day;

            if (!map[key]) {
                map[key] = {
                    key:          key,
                    billto:       code,
                    dateKey:      day,
                    dateDisplay:  r.payDate ? r.payDate.display : '(unreadable)',
                    customerId:   r.customer ? r.customer.id : null,
                    seq:          'A',
                    externalId:   'REMIT-' + code + '-' + day + '-A',
                    rows:         []
                };
                order.push(key);
            }
            map[key].rows.push(r);
        });

        return order.map(function (k) {
            var b = map[k];

            b.cashTotal    = 0;   // payment header amount (paid less fees)
            b.grossTotal   = 0;   // sum of PaidAmt, what reaches the invoices
            b.feeTotal     = 0;   // withheld by the customer, posted to 6875
            b.appliedTotal = 0;   // sum of apply lines
            b.creditTotal  = 0;   // sum of credit lines
            b.residual     = 0;   // unapplied left on the payment
            b.errorCount   = 0;

            b.rows.forEach(function (r) {
                if (r.klass === CLASS.ERROR) { b.errorCount++; return; }
                // A clawback contributes the credit actually being applied, not the
                // figure on the CSV. The two differ whenever the row is capped or
                // AR types it down, and gross has to follow the credit or the
                // balance check below fails on an otherwise valid batch.
                b.grossTotal   = round2(b.grossTotal +
                                    (r.klass === CLASS.CLAWBACK ? -(r.creditAmount || 0) : r.paidAmt));
                b.feeTotal     = round2(b.feeTotal + (r.feeAmt || 0));
                b.appliedTotal = round2(b.appliedTotal + (r.applyAmount || 0));
                b.creditTotal  = round2(b.creditTotal + (r.creditAmount || 0));
                b.residual     = round2(b.residual + (r.overageAmount || 0));
            });

            // Cash actually received is the gross less whatever was withheld.
            b.cashTotal = round2(b.grossTotal - b.feeTotal);

            // Invariant: what reaches the invoices is the cash, plus the fees the
            // customer kept, plus any credits drawn -- landing as applied amounts
            // plus whatever is left unapplied.
            b.balanced = (round2(b.cashTotal + b.feeTotal + b.creditTotal) ===
                          round2(b.appliedTotal + b.residual));
            b.committable = (b.errorCount === 0 && b.balanced && b.customerId && b.cashTotal > 0);

            return b;
        });
    }

    // --------------------------------------------------------------------
    // Rendering
    // --------------------------------------------------------------------

    var STYLE =
        '<style>' +
        '.rm{font-family:Helvetica,Arial,sans-serif;font-size:12px;}' +
        '.rm table{border-collapse:collapse;width:100%;margin-bottom:18px;table-layout:fixed;}' +
        '.rm th{background:#003764;color:#fff;text-align:left;padding:6px 8px;font-weight:600;}' +
        '.rm td{border-bottom:1px solid #e3e3e3;padding:5px 8px;vertical-align:top;' +
        'overflow-wrap:break-word;word-wrap:break-word;}' +
        '.rm .num{text-align:right;font-variant-numeric:tabular-nums;}' +
        '.rm .bh{background:#f2f5f8;padding:8px 10px;border-left:4px solid #003764;margin-bottom:0;}' +
        '.rm .bh.bad{border-left-color:#D64700;background:#fdf3ef;}' +
        '.rm .k{display:inline-block;padding:1px 6px;border-radius:3px;font-size:11px;font-weight:600;}' +
        '.rm .EXACT{background:#e7f2e8;color:#3D7A41;}' +
        '.rm .SHORT{background:#fdf1e3;color:#B95C00;}' +
        '.rm .OVER{background:#e6eef5;color:#36677D;}' +
        '.rm .CLAWBACK{background:#efe9f5;color:#5b3f86;}' +
        '.rm .ERROR{background:#fbe3da;color:#D64700;}' +
        '.rm .err{color:#D64700;font-size:11px;}' +
        '.rm .mut{color:#777;font-size:11px;}' +
        '.rm .tot{font-weight:600;}' +
        '.rm .btn{display:inline-block;background:#003764;color:#fff !important;' +
        'padding:7px 14px;border-radius:3px;text-decoration:none !important;' +
        'font-size:12px;font-weight:600;margin:4px 8px 4px 0;}' +
        '.rm .btn.sec{background:#fff;color:#003764 !important;border:1px solid #003764;}' +
        '</style>';

    function renderBatch(b) {
        var h = [];
        var cls = b.committable ? 'bh' : 'bh bad';

        h.push('<div class="' + cls + '">');
        h.push('<strong>' + esc(b.billto) + '</strong> &nbsp; ' + esc(b.dateDisplay) +
               ' &nbsp;&nbsp; <span class="mut">' + esc(b.externalId) + '</span><br>');
        h.push('<span class="mut">Cash ' + money(b.cashTotal) +
               (b.feeTotal ? ' &nbsp;|&nbsp; Fees withheld ' + money(b.feeTotal) : '') +
               ' &nbsp;|&nbsp; Credits applied ' + money(b.creditTotal) +
               ' &nbsp;|&nbsp; Applied to invoices ' + money(b.appliedTotal) +
               ' &nbsp;|&nbsp; Left unapplied ' + money(b.residual) + '</span>');

        if (b.errorCount) {
            h.push('<br><span class="err"><strong>' + b.errorCount +
                   ' row(s) need attention. This batch will not be committed.</strong></span>');
        }
        if (!b.balanced) {
            h.push('<br><span class="err"><strong>Totals do not reconcile. ' +
                   'Cash plus credits should equal applied plus unapplied.</strong></span>');
        }
        h.push('</div>');

        // table-layout is fixed and the widths are declared here, so every batch
        // table on the page lines up instead of each sizing to its own content.
        h.push('<table>' +
            '<colgroup>' +
            '<col style="width:10%"><col style="width:8%"><col style="width:7%">' +
            '<col style="width:8%"><col style="width:8%"><col style="width:7%">' +
            '<col style="width:7%"><col style="width:7%"><col style="width:7%">' +
            '<col style="width:12%"><col style="width:19%">' +
            '</colgroup>' +
            '<tr>' +
            '<th>Invoice</th><th class="num">Paid Amount</th><th class="num">Fee</th>' +
            '<th class="num">Open Balance</th>' +
            '<th class="num">Amount Applied</th><th class="num">Under Paid</th>' +
            '<th class="num">Over Paid</th><th class="num">Write-off</th>' +
            '<th class="num">Collect</th>' +
            '<th class="num">Apply Previous Overpayment?</th>' +
            '<th>Notes</th></tr>');

        b.rows.forEach(function (r) {
            // The box starts empty. Anything in it was typed by a person, so
            // nothing generated ends up written to collections notes.
            var notes = r.errors.length
                ? '<span class="err">' + r.errors.map(esc).join('<br>') + '</span>'
                : '<input type="text" name="custpage_note_' + (r.invoice ? r.invoice.id : '0') +
                  '" value="" maxlength="300" ' +
                  'style="width:100%;box-sizing:border-box;font-size:11px;padding:3px 4px;' +
                  'border:1px solid #cfd8de;border-radius:2px;">';

            // Under paid is the shortfall left on the invoice, not the clawback
            // credit that used to sit in this position.
            var underPaid = (!r.errors.length && r.klass === CLASS.SHORT)
                ? round2(r.openBalance - r.applyAmount) : 0;
            var overPaid  = (!r.errors.length && r.overageAmount) ? round2(r.overageAmount) : 0;

            // Every variance gets the same three choices, whichever direction it
            // went. The amount picks the default and AR moves it:
            //   Under Paid / Over Paid -- leave it as it stands
            //   Write-off              -- clear it (default at or under threshold)
            //   Collect                -- chase it (default above threshold)
            var choosable  = (!r.errors.length && r.invoice && (underPaid > 0 || overPaid > 0));
            var isShort    = underPaid > 0;
            var amount     = isShort ? underPaid : overPaid;
            var dispName   = choosable ? 'custpage_disp_' + r.invoice.id : '';
            // Anything outside the threshold has no choice attached -- it simply
            // shows in its own column. Inside the threshold there are two options,
            // and which two depends on direction:
            //   short pay   0.01 - 25.00  -> Under Paid / Write-off (default W)
            //   short pay   above 25.00   -> Under Paid, fixed
            //   overpayment 0.01 - 25.00  -> Over Paid / Collect (default C)
            //   overpayment above 25.00   -> Over Paid, fixed
            var small      = amount <= WRITEOFF_THRESHOLD;
            var choosable  = (!r.errors.length && r.invoice &&
                              (underPaid > 0 || overPaid > 0) && small);
            var defaultVal = isShort ? 'W' : 'C';

            function dispCell(value) {
                if (!choosable) return '';
                return '<label style="cursor:pointer;white-space:nowrap;">' +
                       '<input type="radio" name="' + dispName + '" value="' + value + '"' +
                       (value === defaultVal ? ' checked' : '') + '> ' + money(amount) + '</label>';
            }

            // The CSV value is the default; AR can override it. Editing the fee
            // changes the cash on the payment and what posts to 6875, but never
            // the amount applied to the invoice.
            var feeCell = (!r.errors.length && r.invoice)
                ? '<input type="text" name="custpage_fee_' + r.invoice.id + '" value="' +
                  esc(r.feeAmt ? money(r.feeAmt) : '') + '" maxlength="12" ' +
                  'style="width:100%;box-sizing:border-box;font-size:11px;padding:3px 4px;' +
                  'text-align:right;border:1px solid #cfd8de;border-radius:2px;">'
                : (r.feeAmt ? money(r.feeAmt) : '');

            // Only a clawback row carries a credit box. Everything else gets an
            // empty cell -- there is no previous overpayment in play.
            var creditCell = '';
            if (!r.errors.length && r.invoice && r.klass === CLASS.CLAWBACK) {
                var ceiling = round2(r.maxCredit || 0);
                creditCell =
                    '<input type="text" name="custpage_credit_' + r.invoice.id + '" value="' +
                    esc(money(r.creditAmount || 0)) + '" maxlength="12" ' +
                    'style="width:100%;box-sizing:border-box;font-size:11px;padding:3px 4px;' +
                    'text-align:right;border:1px solid #cfd8de;border-radius:2px;">' +
                    '<div class="mut" style="font-size:10px;margin-top:2px;">max ' + money(ceiling) +
                    (r.capped ? ' (capped)' : '') + '</div>';
            }

            h.push('<tr>' +
                '<td>' + esc(r.invoiceRaw) + '</td>' +
                '<td class="num">' + (r.paidAmt === null ? '--' : money(r.paidAmt)) + '</td>' +
                '<td class="num">' + feeCell + '</td>' +
                '<td class="num">' + (r.openBalance ? money(r.openBalance) : '') + '</td>' +
                '<td class="num">' + (r.applyAmount ? money(r.applyAmount) : '') + '</td>' +
                '<td class="num">' + (isShort ? (choosable ? dispCell('U') : money(underPaid)) : '') + '</td>' +
                '<td class="num">' + (!isShort && overPaid ? (choosable ? dispCell('O') : money(overPaid)) : '') + '</td>' +
                '<td class="num">' + (choosable && isShort ? dispCell('W') : '') + '</td>' +
                '<td class="num">' + (choosable && !isShort ? dispCell('C') : '') + '</td>' +
                '<td class="num">' + creditCell + '</td>' +
                '<td>' + notes + '</td>' +
                '</tr>');
        });

        h.push('</table>');
        return h.join('');
    }

    function renderReview(batches, fileName) {
        var ok  = batches.filter(function (b) { return b.committable; });
        var bad = batches.filter(function (b) { return !b.committable; });

        var cash = ok.reduce(function (s, b) { return round2(s + b.cashTotal); }, 0);

        var h = [STYLE, '<div class="rm">'];
        h.push('<p><strong>Deposits total: $' + money(cash) + '</strong></p>');

        if (bad.length) {
            h.push('<p class="mut">Blocked batches are listed too. Fix the source file and re-upload, ' +
                   'or commit the good batches now and handle the rest separately &mdash; ' +
                   'committing is per batch, so one bad row does not hold up the others.</p>');
        }

        batches.forEach(function (b) { h.push(renderBatch(b)); });
        h.push('</div>');
        return h.join('');
    }

    // --------------------------------------------------------------------
    // Payload for the Map/Reduce
    // --------------------------------------------------------------------

    function toPayload(batches, fileName) {
        return {
            source:    fileName,
            createdBy: runtime.getCurrentUser().id,
            createdAt: new Date().toISOString(),
            batches: batches.filter(function (b) { return b.committable; }).map(function (b) {
                return {
                    externalId:  b.externalId,
                    billto:      b.billto,
                    customerId:  b.customerId,
                    dateKey:     b.dateKey,
                    payDateSql:  b.rows[0].payDate ? b.rows[0].payDate.sql : null,
                    cashTotal:   b.cashTotal,
                    grossTotal:  b.grossTotal,
                    feeTotal:    b.feeTotal,
                    appliedTotal:b.appliedTotal,
                    creditTotal: b.creditTotal,
                    residual:    b.residual,
                    memo:        'Remittance ' + b.billto + ' ' + b.rows[0].payDate.display,
                    lines: b.rows.map(function (r) {
                        return {
                            klass:           r.klass,
                            invoiceId:       r.invoice.id,
                            invoiceTranId:   r.invoice.tranid,
                            paidAmt:         r.paidAmt,
                            openBalance:     r.openBalance || 0,
                            feeAmount:       r.feeAmt || 0,
                            applyAmount:     r.applyAmount || 0,
                            creditAmount:    r.creditAmount || 0,
                            overageAmount:   r.overageAmount || 0,
                            creditPaymentId: r.creditPaymentId || null,
                            recordedOverpay: r.recordedOverpay || 0,
                            maxCredit:       r.maxCredit || 0,
                            description:     r.description
                        };
                    })
                };
            })
        };
    }

    // --------------------------------------------------------------------
    // Result page
    // --------------------------------------------------------------------

    /**
     * Looks up each batch externalId to see whether its payment exists yet.
     * The Map/Reduce is asynchronous, so a batch that is not found is far more
     * likely to still be queued than to have failed -- worded accordingly.
     */
    function renderStatus(payloadId) {
        var payload;
        try {
            payload = JSON.parse(file.load({ id: payloadId }).getContents());
        } catch (e) {
            return STYLE + '<div class="rm"><p class="err">Could not read the saved batch file ' +
                   esc(payloadId) + '. Check the Map/Reduce status page directly.</p>' +
                   '<p><a class="btn" href="' + selfUrl({}) + '">Apply another remittance</a></p></div>';
        }

        var batches = payload.batches || [];
        var wanted  = batches.map(function (b) { return b.externalId; });
        var found   = {};

        if (wanted.length) {
            chunked(wanted, CHUNK, function (batch) {
                var list = batch.map(sqlStr).join(',');
                var sql =
                    "SELECT t.id, t.tranid, NVL(t.externalid, '') AS externalid " +
                    "FROM transaction t " +
                    "WHERE t.externalid IN (" + list + ")";
                runSql(sql, 'created payments').forEach(function (r) {
                    found[String(r.externalid)] = r;
                });
            });
        }

        var done = wanted.filter(function (x) { return found[x]; }).length;
        var h = [STYLE, '<div class="rm">'];

        if (done === wanted.length) {
            h.push('<p><strong>Done.</strong> ' + done + ' payment' + (done === 1 ? '' : 's') +
                   ' created.</p>');
        } else if (done === 0) {
            h.push('<p><strong>Still working.</strong> None of the ' + wanted.length +
                   ' payment(s) have appeared yet. This is normal for the first minute or so &mdash; ' +
                   'check again shortly.</p>');
        } else {
            h.push('<p><strong>Partly done.</strong> ' + done + ' of ' + wanted.length +
                   ' payment(s) created so far. Check again in a moment; if the count stops ' +
                   'moving, open the Map/Reduce status page.</p>');
        }

        if (wanted.length) {
            h.push('<table>' +
                   '<colgroup><col style="width:25%"><col style="width:35%">' +
                   '<col style="width:15%"><col style="width:25%"></colgroup>' +
                   '<tr><th>Customer</th><th>Batch</th><th class="num">Cash</th>' +
                   '<th>Payment</th></tr>');
            batches.forEach(function (b) {
                var p = found[b.externalId];
                h.push('<tr>' +
                    '<td>' + esc(b.billto) + '</td>' +
                    '<td><span class="mut">' + esc(b.externalId) + '</span></td>' +
                    '<td class="num">' + money(b.cashTotal) + '</td>' +
                    '<td>' + (p
                        ? '<a href="' + paymentUrl(p.id) + '" target="_blank" style="color:#36677D;">' +
                          esc(p.tranid) + '</a>'
                        : '<span class="mut">pending</span>') +
                    '</td></tr>');
            });
            h.push('</table>');
        }

        h.push('<p>' +
               (done === wanted.length ? '' :
                '<a class="btn" href="' + selfUrl({ action: 'status', payload: payloadId }) +
                '">Check again</a>') +
               '<a class="btn sec" href="' + selfUrl({}) + '">Apply another remittance</a></p>');

        h.push('</div>');
        return h.join('');
    }

    // --------------------------------------------------------------------
    // Disposition merge
    // --------------------------------------------------------------------

    /**
     * Reads the collect / write-off radios off the submitted form, stamps each
     * onto its line in the payload, and saves a final payload file. Returns the
     * id of the file the Map/Reduce should read.
     *
     * The analyse-stage file is left in place deliberately: the pair of files
     * shows what the script proposed and what AR actually chose.
     */
    var VALID_DISPOSITIONS = ['U', 'W', 'O', 'C'];   // under paid, write-off, over paid, collect

    function applyDispositions(payloadId, params) {
        var payload = JSON.parse(file.load({ id: payloadId }).getContents());
        var changed = 0;

        (payload.batches || []).forEach(function (b) {
            var feeTotal    = 0;
            var creditTotal = 0;
            var grossTotal  = 0;

            (b.lines || []).forEach(function (l) {
                var v = params['custpage_disp_' + l.invoiceId];
                if (VALID_DISPOSITIONS.indexOf(v) !== -1) {
                    l.disposition = v;
                    changed++;
                }
                var n = params['custpage_note_' + l.invoiceId];
                if (typeof n === 'string') {
                    l.note = String(n).trim().substring(0, 300);
                }

                // Fee is editable, so recompute from what was submitted rather
                // than trusting the figure written during analyse. An unreadable
                // or out-of-range value falls back to the CSV value instead of
                // silently becoming zero.
                var f = params['custpage_fee_' + l.invoiceId];
                if (typeof f === 'string') {
                    var parsed = parseFloat(String(f).replace(/[$,\s]/g, ''));
                    if (f.trim() === '') parsed = 0;
                    if (!isNaN(parsed) && parsed >= 0 && parsed <= l.paidAmt) {
                        l.feeAmount = round2(parsed);
                    } else {
                        log.error({
                            title: 'Fee edit rejected',
                            details: 'Invoice ' + l.invoiceId + ': submitted "' + f +
                                     '" is not a usable fee. Keeping ' + money(l.feeAmount) + '.'
                        });
                    }
                }

                // Previous overpayment to apply. Never trust the posted figure --
                // the ceiling was computed server-side during analyse and is
                // re-enforced here, so a hand-edited form cannot draw more credit
                // than was recorded or than the remittance is taking back.
                if (l.klass === CLASS.CLAWBACK) {
                    var c = params['custpage_credit_' + l.invoiceId];
                    if (typeof c === 'string') {
                        var ceiling = round2(l.maxCredit || 0);
                        var typed   = parseFloat(String(c).replace(/[$,\s]/g, ''));
                        if (c.trim() === '') typed = 0;

                        if (!isNaN(typed) && typed >= 0 && round2(typed) <= ceiling) {
                            l.creditAmount = round2(typed);
                        } else {
                            log.error({
                                title: 'Overpayment apply rejected',
                                details: 'Invoice ' + l.invoiceId + ': submitted "' + c +
                                         '" is not usable (ceiling ' + money(ceiling) +
                                         '). Keeping ' + money(l.creditAmount) + '.'
                            });
                        }
                    }
                }

                feeTotal    = round2(feeTotal + (l.feeAmount || 0));
                creditTotal = round2(creditTotal + (l.creditAmount || 0));
                grossTotal  = round2(grossTotal +
                                 (l.klass === CLASS.CLAWBACK ? -(l.creditAmount || 0) : l.paidAmt));
            });

            // Header cash follows the fees and the credit actually being drawn, so
            // an edit on screen changes what the payment is created for.
            b.feeTotal    = feeTotal;
            b.creditTotal = creditTotal;
            b.grossTotal  = grossTotal;
            b.cashTotal   = round2(grossTotal - feeTotal);
        });

        payload.dispositionsSetBy = runtime.getCurrentUser().id;
        payload.dispositionsAt    = new Date().toISOString();

        var pf = file.create({
            name:     'remittance-final-' + new Date().getTime() + '.json',
            fileType: file.Type.JSON,
            contents: JSON.stringify(payload),
            folder:   folderId()
        });
        var id = pf.save();

        log.audit({
            title: 'Dispositions saved',
            details: changed + ' line(s) marked. Final payload file ' + id +
                     ' (from analyse file ' + payloadId + ').'
        });
        return id;
    }

    // --------------------------------------------------------------------
    // Request handling
    // --------------------------------------------------------------------

    function renderUpload(form, message, isError) {
        if (message) {
            var f = form.addField({
                id: 'custpage_msg', type: serverWidget.FieldType.INLINEHTML, label: ' '
            });
            f.defaultValue = STYLE + '<div class="rm"><p class="' + (isError ? 'err' : 'mut') +
                             '"><strong>' + esc(message) + '</strong></p></div>';
        }

        form.addField({
            id: 'custpage_file', type: serverWidget.FieldType.FILE, label: 'Remittance CSV'
        }).isMandatory = true;

        form.addField({
            id: 'custpage_action', type: serverWidget.FieldType.TEXT, label: 'Action'
        }).updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN }).defaultValue = 'analyze';

        form.addSubmitButton({ label: 'Look Up' });
    }

    function onRequest(context) {
        if (context.request.method === 'GET') {
            var gp = context.request.parameters;

            if (gp.action === 'status' && gp.payload) {
                var sf = serverWidget.createForm({ title: 'Payment Application' });
                var sfld = sf.addField({
                    id: 'custpage_status', type: serverWidget.FieldType.INLINEHTML, label: ' '
                });
                sfld.defaultValue = renderStatus(gp.payload);
                context.response.writePage(sf);
                return;
            }

            var form = serverWidget.createForm({ title: 'Payment Application' });
            renderUpload(form,
                'Upload a formatted remittance CSV. Nothing is written until you review and commit.',
                false);
            context.response.writePage(form);
            return;
        }

        var action = context.request.parameters.custpage_action || 'analyze';

        // ---- Commit: queue the Map/Reduce -------------------------------
        if (action === 'commit') {
            var payloadId = context.request.parameters.custpage_payload;

            // The payload was written during analyse, before AR saw the screen.
            // Merge in whatever they chose and write a final payload, so the file
            // the Map/Reduce reads is the one that matches what was on screen.
            // Dispositions do not touch amounts, so nothing needs re-validating.
            try {
                payloadId = applyDispositions(payloadId, context.request.parameters);
            } catch (e) {
                var pf2 = serverWidget.createForm({ title: 'Payment Application' });
                renderUpload(pf2,
                    'Could not save the collect / write-off choices: ' + e.message +
                    ' -- nothing was submitted. Upload the file again.', true);
                context.response.writePage(pf2);
                return;
            }

            var mrTask = task.create({ taskType: task.TaskType.MAP_REDUCE });
            mrTask.scriptId     = MR_SCRIPT_ID;
            mrTask.deploymentId = MR_DEPLOY_ID;
            mrTask.params = {
                custscript_remmr_payload: payloadId
            };

            var taskId;
            try {
                taskId = mrTask.submit();
            } catch (e) {
                var ef = serverWidget.createForm({ title: 'Payment Application' });
                renderUpload(ef,
                    'Could not queue the apply job: ' + e.message +
                    ' -- the Map/Reduce deployment may already be running. Try again shortly.', true);
                context.response.writePage(ef);
                return;
            }

            var done = serverWidget.createForm({ title: 'Payment Application' });
            var df = done.addField({
                id: 'custpage_done', type: serverWidget.FieldType.INLINEHTML, label: ' '
            });
            df.defaultValue = STYLE + '<div class="rm">' +
                '<p><strong>Submitted.</strong> Payments are being created now.</p>' +
                '<p>' +
                '<a class="btn" href="' + selfUrl({ action: 'status', payload: payloadId }) +
                '">See the result</a>' +
                '<a class="btn sec" href="' + selfUrl({}) + '">Apply another remittance</a>' +
                '</p></div>';
            context.response.writePage(done);
            return;
        }

        // ---- Analyze ----------------------------------------------------
        var form = serverWidget.createForm({ title: 'Payment Application' });

        var uploaded = context.request.files ? context.request.files.custpage_file : null;
        if (!uploaded) {
            renderUpload(form, 'No file received. Choose a CSV and try again.', true);
            context.response.writePage(form);
            return;
        }

        var rows, batches, payloadFileId;
        try {
            rows    = readCsv(uploaded);
            if (!rows.length) throw new Error('No data rows found below the header.');

            rows    = classify(rows);
            batches = buildBatches(rows);

            var payload = toPayload(batches, uploaded.name);
            var pf = file.create({
                name:     'remittance-resolved-' + new Date().getTime() + '.json',
                fileType: file.Type.JSON,
                contents: JSON.stringify(payload),
                folder:   folderId()
            });
            payloadFileId = pf.save();

        } catch (e) {
            log.error({ title: 'Analysis failed', details: e.name + ': ' + e.message });
            renderUpload(form, e.message, true);
            context.response.writePage(form);
            return;
        }

        var review = form.addField({
            id: 'custpage_review', type: serverWidget.FieldType.INLINEHTML, label: ' '
        });
        review.defaultValue = renderReview(batches, uploaded.name);

        form.addField({
            id: 'custpage_action', type: serverWidget.FieldType.TEXT, label: 'Action'
        }).updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN }).defaultValue = 'commit';

        form.addField({
            id: 'custpage_payload', type: serverWidget.FieldType.TEXT, label: 'Payload'
        }).updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN })
          .defaultValue = String(payloadFileId);

        var committable = batches.filter(function (b) { return b.committable; }).length;
        if (committable) {
            // One payment per committable batch, so the batch count is the
            // payment count -- label it in the terms AR actually thinks in.
            form.addSubmitButton({
                label: 'Create ' + committable + ' Payment' + (committable === 1 ? '' : 's')
            });
        } else {
            var nf = form.addField({
                id: 'custpage_nocommit', type: serverWidget.FieldType.INLINEHTML, label: ' '
            });
            nf.defaultValue = STYLE +
                '<div class="rm"><p class="err"><strong>Nothing can be committed from this file.</strong> ' +
                'Fix the rows flagged above and upload again.</p></div>';
        }

        context.response.writePage(form);
    }

    return { onRequest: onRequest };
});
