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
 * AR drops a formatted remittance CSV onto the page. This script resolves every
 * row against live NetSuite data, classifies it, and renders a review table.
 * Nothing is written to the ledger here. On commit it writes a resolved-batch
 * JSON file to the File Cabinet and queues nts_remittance_apply_mr.js to do the
 * actual work.
 *
 * Expected CSV (header row 1; columns are matched by name, in any order):
 *   Invoice #, Reference #, CASS #, Billto, Paid Amount, Fee, Pay Date, Description
 *
 * The older layout (InvoiceNumber, Billto, PaidAmt, Fee, PayDate, Description)
 * still reads -- see COLUMNS for every header name accepted.
 *
 * FINDING THE INVOICE
 * Each row is looked up by Invoice # first, then Reference #, then CASS #. The
 * first key that lands on exactly one NTS invoice wins, and the review table
 * says which key it was. Invoice # is the invoice's externalId (confirmed with
 * AR). Reference # and CASS # are not unique across customers, so they only
 * match invoices belonging to the row's Billto; if one still matches several,
 * the single open invoice among them is taken, and otherwise the row is flagged
 * rather than guessed at. When a row carries more than one key and they point
 * at different invoices, the row shows a notice so AR can see the disagreement
 * before committing.
 *
 * Two rows landing on the same invoice are both flagged. The Map/Reduce keys
 * apply lines by invoice, so letting both through would silently drop one.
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
 * a fixed handful regardless of file size -- and all record writes happen in the
 * Map/Reduce, which yields and resumes.
 *
 * Batch key: REMIT-<BILLTO>-<yyyyMMdd>-<seq>, always suffixed from -A.
 *
 * THE UPLOAD
 * The file is read in the browser (drag and drop, or click to choose) and posted
 * as text in a hidden field, so the page has no NetSuite file field and the drop
 * zone can be styled. UTF-8 is tried first, then Windows-1252, which is what
 * Excel's plain "CSV (Comma delimited)" save produces.
 *
 * LOOK AND FEEL
 * Styled to the Nussbaum design system: near-monochrome, condensed caps
 * headings, red used only for the primary action, focus rings and errors,
 * Internal Blue for the one info band. The Univers files and the logo are
 * optional -- put them in BRAND_FOLDER and they are picked up by name; leave
 * them out and the page falls back to Arial Narrow / Helvetica and no logo.
 *
 * NO DEPLOYMENT PARAMETERS
 * Everything configurable is a constant below. This script's deployment has an
 * empty Parameters subtab by design.
 */
define(['N/ui/serverWidget', 'N/query', 'N/file', 'N/task', 'N/runtime', 'N/url'],
function (serverWidget, query, file, task, runtime, url) {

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

    // Invoice fields the Reference # and CASS # columns are matched against
    // (both confirmed with AR). If a field id stops resolving, the review screen
    // says that lookup is unavailable and every other lookup still runs; nothing
    // is matched on a guess. Set either to '' to switch it off.
    var FLD_REFERENCE = 'otherrefnum';                    // standard "PO/Check Number" field
    var FLD_CASS      = 'custbody_cat_reference_number';  // CASS #

    // Header names accepted for each column, after lower-casing and stripping
    // everything but letters and digits ("Invoice #" -> "invoice").
    var COLUMNS = {
        invoice:     ['invoice', 'invoicenumber', 'invoiceno', 'invoicenum', 'invoiceid'],
        reference:   ['reference', 'referencenumber', 'referenceno', 'ref', 'refnumber', 'refno'],
        cass:        ['cass', 'cassnumber', 'cassno'],
        // Sent by manual entry, never in the template: the NetSuite internal id
        // of the invoice picked from the list, so the match is exact.
        internal:    ['invoiceinternalid', 'internalid'],
        billto:      ['billto'],
        paid:        ['paidamount', 'paidamt', 'amountpaid', 'paid'],
        fee:         ['fee', 'fees', 'feeamount'],
        paydate:     ['paydate', 'paymentdate'],
        description: ['description', 'desc', 'memo']
    };
    var EXPECTED_LAYOUT =
        'Invoice #, Reference #, CASS #, Billto, Paid Amount, Fee, Pay Date, Description';
    // The same, as the template's header row.
    var HEADER_CSV = EXPECTED_LAYOUT.split(', ').join(',');

    // The order rows are looked up in. raw = the property readCsv fills.
    // unique: the key names exactly one invoice, so it is not narrowed by
    // customer (which lets "belongs to a different customer" fire) and the
    // review table does not caption it with "via".
    var LOOKUP_KEYS = [
        { id: 'internal',  label: 'Invoice',     raw: 'internalRaw', unique: true },
        { id: 'invoice',   label: 'Invoice #',   raw: 'invoiceRaw',  unique: true },
        { id: 'reference', label: 'Reference #', raw: 'referenceRaw' },
        { id: 'cass',      label: 'CASS #',      raw: 'cassRaw' }
    ];

    // Custom fields carrying the recorded overpayment.
    var FLD_OVERPAY_AMT = 'custbody_wyt_overpaid_amount';
    var FLD_OVERPAY_PMT = 'custbody_wyt_overpay_payment';

    // IN() list chunk size. Deliberately no ROWNUM on the ID-bounded queries below:
    // the IN list is the bound, and a ROWNUM cap would silently truncate a large file
    // rather than erroring, which is the worst failure mode for a payment run.
    var CHUNK = 500;

    // A remittance CSV is a few KB. Anything past this is almost certainly the
    // wrong file, and the text travels in a form field, so refuse it early.
    var MAX_CSV_BYTES = 1024 * 1024;

    // Longest payment memo the review screen accepts.
    var MEMO_MAX = 300;

    // Variance at or under this is small enough to clear; anything above it gets
    // chased. Mirrors the threshold in nts_ar_small_balance_writeoff_mr.js -- if
    // that one changes, change this too, or the review screen will tell AR
    // something the write-off script will not do.
    //
    // NOTE: this column is indicative only. This Suitelet writes nothing off;
    // it only shows which side of the line each variance falls on.
    var WRITEOFF_THRESHOLD = 25;

    // Optional brand files, loaded by File Cabinet path. Upload the PNG and the
    // .ttf files from the Nussbaum design system here (internal use only -- do
    // NOT tick "Available Without Login"; the fonts are licensed internally).
    // Anything missing is skipped and the fallback fonts apply. '' turns it off.
    var BRAND_FOLDER = 'SuiteScripts/Nussbaum Brand/';
    var BRAND_LOGO      = 'nussbaum-logo-transparent.png';   // light theme
    var BRAND_LOGO_DARK = 'nussbaum-logo-reversed.png';      // dark theme
    var BRAND_FONTS  = [
        { family: 'Univers LT Pro Cond', weight: 400, file: 'UniversLTPro-Condensed.ttf' },
        { family: 'Univers LT Pro Cond', weight: 700, file: 'UniversLTPro-BoldCond.ttf' },
        { family: 'Univers LT Pro',      weight: 400, file: 'UniversLTPro-55Roman.ttf' },
        { family: 'Univers LT Pro',      weight: 700, file: 'UniversLTPro-65Bold.ttf' }
    ];

    // Row classifications
    var CLASS = {
        EXACT:    'EXACT',
        SHORT:    'SHORT',
        OVER:     'OVER',
        CLAWBACK: 'CLAWBACK',
        ERROR:    'ERROR'
    };
    var CLASS_WORD = {
        EXACT:    'Exact',
        SHORT:    'Short pay',
        OVER:     'Overpaid',
        CLAWBACK: 'Clawback',
        ERROR:    'Needs attention'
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

    function joinOr(list) {
        if (list.length < 2) return list.join('');
        return list.slice(0, -1).join(', ') + ' or ' + list[list.length - 1];
    }

    /**
     * A link back into this same Suitelet. Used for the "check result" and
     * "start another" navigation.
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

    function invoiceUrl(id) {
        return '/app/accounting/transactions/custinvc.nl?id=' + id;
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

    function parseMoney(s) {
        var n = parseFloat(String(s).replace(/[$,\s]/g, ''));
        return isNaN(n) ? null : round2(n);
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

    function normHeader(h) {
        return String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function readCsv(text) {
        var rows = parseCsv(text);
        if (!rows.length) throw new Error('The file is empty.');

        var headers = rows[0].map(normHeader);
        var col = {};
        Object.keys(COLUMNS).forEach(function (k) {
            for (var i = 0; i < headers.length; i++) {
                if (COLUMNS[k].indexOf(headers[i]) !== -1) { col[k] = i; return; }
            }
        });

        var missing = [];
        if (col.invoice === undefined && col.reference === undefined && col.cass === undefined &&
            col.internal === undefined) {
            missing.push('Invoice #, Reference # or CASS #');
        }
        if (col.billto === undefined)  missing.push('Billto');
        if (col.paid === undefined)    missing.push('Paid Amount');
        if (col.paydate === undefined) missing.push('Pay Date');
        if (missing.length) {
            throw new Error('This does not look like a formatted remittance file. Missing: ' +
                            missing.join('; ') + '. The first row should read: ' +
                            EXPECTED_LAYOUT + '.');
        }

        function cell(c, k) {
            return col[k] === undefined ? '' : String(c[col[k]] || '').trim();
        }

        var out = [];
        for (var r = 1; r < rows.length; r++) {
            var c = rows[r];
            out.push({
                lineNo:       r + 1,
                invoiceRaw:   cell(c, 'invoice'),
                referenceRaw: cell(c, 'reference'),
                cassRaw:      cell(c, 'cass'),
                internalRaw:  /^\d+$/.test(cell(c, 'internal')) ? cell(c, 'internal') : '',
                billtoRaw:    cell(c, 'billto'),
                paidRaw:      cell(c, 'paid'),
                feeRaw:       cell(c, 'fee'),
                dateRaw:      cell(c, 'paydate'),
                description:  cell(c, 'description')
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
     * NTS invoices whose `matchExpr` equals one of `values` (case-insensitive,
     * trimmed). Returns { VALUE: [invoice, ...] } -- a list, because Reference #
     * and CASS # are not unique.
     *
     * Invoice # IS the invoice's externalId -- confirmed with AR. No tranId
     * fallback and no trailing-letter stripping: a number that does not match is
     * a real error, and guessing at it would be worse than flagging it.
     */
    function findInvoices(values, matchExpr, label) {
        var byKey = {};
        if (!values.length) return byKey;

        var key = "UPPER(TRIM(" + matchExpr + "))";

        chunked(values, CHUNK, function (batch) {
            var list = batch.map(function (n) { return sqlStr(n.toUpperCase()); }).join(',');
            var sql =
                "SELECT t.id, t.tranid, NVL(t.externalid, '') AS externalid, t.entity, " +
                "       t.status, " +
                "       NVL(t.foreignamountunpaid, 0) AS unpaid, " +
                "       NVL(t.foreigntotal, 0) AS total, " +
                "       NVL(t." + FLD_OVERPAY_AMT + ", 0) AS overpay_amt, " +
                "       NVL(t." + FLD_OVERPAY_PMT + ", 0) AS overpay_pmt, " +
                "       " + key + " AS matchkey " +
                "FROM transaction t " +
                // transaction.subsidiary is exposed over REST SuiteQL but marked
                // internal for the in-script SEARCH channel, so it throws
                // NOT_EXPOSED here. The mainline transaction line carries the same
                // value and is available. mainline = 'T' keeps this one row per
                // invoice -- without it every item line would duplicate the row.
                "JOIN transactionline tl ON tl.transaction = t.id AND tl.mainline = 'T' " +
                "WHERE t.recordtype = 'invoice' " +
                "  AND tl.subsidiary = " + subsidiaryId() + " " +
                "  AND " + key + " IN (" + list + ")";

            runSql(sql, label).forEach(function (r) {
                var k = String(r.matchkey || '');
                (byKey[k] = byKey[k] || []).push(r);
            });
        });
        return byKey;
    }

    /**
     * Reference # and CASS # live on fields whose ids are configuration. A wrong
     * id must not take down the whole review: the lookup is skipped, the screen
     * says why, and rows that had another key still resolve.
     */
    function findInvoicesOptional(values, fieldId, label, warnings) {
        if (!values.length) return {};
        if (!fieldId) {
            warnings.push(label + ' lookup is switched off in this script, so the ' + label +
                          ' column was not used. Rows with only a ' + label + ' cannot be matched.');
            return {};
        }
        try {
            return findInvoices(values, 't.' + fieldId, label + ' invoices');
        } catch (e) {
            warnings.push(label + ' lookup is unavailable (' + e.message + '). Check that the ' +
                          'invoice field "' + fieldId + '" exists and is exposed to SuiteQL. ' +
                          'Rows with only a ' + label + ' cannot be matched until it is fixed.');
            return {};
        }
    }

    // --------------------------------------------------------------------
    // Manual-entry dropdowns
    // --------------------------------------------------------------------

    // Most suggestions one keystroke returns. The list is a picker, not a
    // report, so a cap here is intended; typing more narrows it.
    var SUGGEST_LIMIT = 25;

    function likePrefix(q) {
        return sqlStr(String(q).toUpperCase().replace(/[\\%_]/g, '\\$&') + '%') + " ESCAPE '\\'";
    }
    function likeAnywhere(q) {
        return sqlStr('%' + String(q).toUpperCase().replace(/[\\%_]/g, '\\$&') + '%') + " ESCAPE '\\'";
    }
    // A configurable field as text, or '' when it is switched off. TO_CHAR so a
    // numeric custom field cannot break the NVL.
    function textOf(fieldId) {
        return fieldId ? "NVL(TO_CHAR(t." + fieldId + "), '')" : "''";
    }

    /**
     * What the dropdowns offer. Only open invoices (status Open with a balance)
     * on NTS, and only active customers who have one -- the same rules the
     * review screen applies, so a row picked here cannot fail them unless the
     * invoice changes in between.
     *
     *   kind = billto                   customers, by code or name
     *   kind = invoice|reference|cass   invoices, by that number
     *   cust = customer id              only that customer's invoices
     */
    function suggest(params) {
        var kind = String(params.kind || '');
        var q    = String(params.q || '').trim().substring(0, 60);
        var cust = parseInt(params.cust, 10) || 0;

        var from =
            "FROM transaction t " +
            "JOIN transactionline tl ON tl.transaction = t.id AND tl.mainline = 'T' " +
            "JOIN customer c ON c.id = t.entity " +
            "WHERE t.recordtype = 'invoice' " +
            "  AND tl.subsidiary = " + subsidiaryId() + " " +
            "  AND t.status = 'A' AND NVL(t.foreignamountunpaid, 0) > 0 " +
            "  AND NVL(c.isinactive, 'F') = 'F' " +
            (cust ? "  AND t.entity = " + cust + " " : "");

        if (kind === 'billto') {
            if (!q) return [];
            return runSql(
                "SELECT * FROM (" +
                "SELECT c.id AS custid, c.entityid AS billto, NVL(c.companyname, '') AS custname, " +
                "       COUNT(*) AS opencount, SUM(NVL(t.foreignamountunpaid, 0)) AS openamt " + from +
                "  AND (UPPER(c.entityid) LIKE " + likePrefix(q) +
                "       OR UPPER(c.companyname) LIKE " + likeAnywhere(q) + ") " +
                "GROUP BY c.id, c.entityid, c.companyname " +
                // Codes that start with what was typed come before name matches.
                "ORDER BY CASE WHEN UPPER(c.entityid) LIKE " + likePrefix(q) + " THEN 0 ELSE 1 END, c.entityid" +
                ") WHERE ROWNUM <= " + SUGGEST_LIMIT, 'suggest customers'
            ).map(function (r) {
                return { custid: r.custid, billto: r.billto, custname: r.custname,
                         opencount: Number(r.opencount) || 0, openamt: round2(r.openamt) };
            });
        }

        var match, order;
        if (kind === 'invoice') {
            match = "(UPPER(t.externalid) LIKE " + likePrefix(q) + " OR UPPER(t.tranid) LIKE " + likePrefix(q) + ")";
            order = "NVL(t.externalid, t.tranid)";
        } else if (kind === 'reference' || kind === 'cass') {
            var fld = kind === 'reference' ? FLD_REFERENCE : FLD_CASS;
            if (!fld) return [];
            match = "UPPER(TRIM(" + textOf(fld) + ")) LIKE " + likePrefix(q);
            order = textOf(fld);
        } else {
            return [];
        }
        // Nothing typed is allowed only once a customer is chosen: then the
        // list is simply that customer's open invoices.
        if (!q && !cust) return [];

        return runSql(
            "SELECT * FROM (" +
            "SELECT t.id, t.tranid, NVL(t.externalid, '') AS externalid, " +
            "       " + textOf(FLD_REFERENCE) + " AS ref, " + textOf(FLD_CASS) + " AS cass, " +
            "       c.id AS custid, c.entityid AS billto, NVL(c.companyname, '') AS custname, " +
            "       NVL(t.foreignamountunpaid, 0) AS unpaid " + from +
            (q ? "  AND " + match + " " : "") +
            "ORDER BY " + order +
            ") WHERE ROWNUM <= " + SUGGEST_LIMIT, 'suggest invoices'
        ).map(function (r) {
            return { id: r.id, tranid: r.tranid, externalid: r.externalid, ref: r.ref, cass: r.cass,
                     custid: r.custid, billto: r.billto, custname: r.custname, unpaid: round2(r.unpaid) };
        });
    }

    function writeSuggestions(context, params) {
        var out;
        try {
            out = { results: suggest(params) };
        } catch (e) {
            out = { error: 'Lookup failed (' + e.message + '). Reload the page and try again.' };
        }
        context.response.setHeader({ name: 'Content-Type', value: 'application/json; charset=utf-8' });
        context.response.write(JSON.stringify(out));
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
    // Matching a row to its invoice
    // --------------------------------------------------------------------

    function invLabel(inv) {
        return inv.externalid || inv.tranid || String(inv.id);
    }

    function isOpen(inv) {
        return inv.status === 'A' && round2(inv.unpaid) > 0;
    }

    function hasOverpay(inv) {
        return round2(inv.overpay_amt) > 0 && (parseInt(inv.overpay_pmt, 10) || 0) > 0;
    }

    /**
     * Invoices one key value could mean. Invoice # (externalId) is unique, and is
     * deliberately not filtered by customer so the "belongs to a different
     * customer" error can fire. Reference # and CASS # repeat across customers,
     * so they only count when the invoice is the row's own customer's.
     */
    function candidatesFor(key, value, cust, indexes) {
        var list = (indexes[key.id] && indexes[key.id][value.toUpperCase()]) || [];
        if (!key.unique && cust) {
            list = list.filter(function (c) { return String(c.entity) === String(cust.id); });
        }
        return list;
    }

    function matchInvoice(r, cust, indexes) {
        var tried = [], ambiguous = null;

        // When a key hits several invoices, a payment row wants the one still
        // open and a clawback row wants the one carrying a recorded overpayment.
        var prefer = (r.paidAmt !== null && r.paidAmt < 0) ? hasOverpay : isOpen;

        for (var i = 0; i < LOOKUP_KEYS.length; i++) {
            var k = LOOKUP_KEYS[i], v = r[k.raw];
            if (!v) continue;
            tried.push(k.label + ' "' + v + '"');

            var cands = candidatesFor(k, v, cust, indexes);
            if (!cands.length) continue;

            if (cands.length > 1) {
                var preferred = cands.filter(prefer);
                if (preferred.length === 1) {
                    r.notices.push(k.label + ' ' + v + ' matches ' + cands.length +
                                   ' invoices; took ' + invLabel(preferred[0]) + ', the only ' +
                                   (prefer === isOpen ? 'open one.' : 'one with a recorded overpayment.'));
                    cands = preferred;
                } else {
                    if (!ambiguous) {
                        ambiguous = k.label + ' "' + v + '" matches ' + cands.length + ' invoices (' +
                                    cands.map(invLabel).join(', ') + ')';
                    }
                    continue;
                }
            }

            r.invoice   = cands[0];
            r.matchedBy = k;

            if (ambiguous) r.notices.push(ambiguous + '. Matched on ' + k.label + ' instead.');

            // Any other key on the row that points somewhere else is worth seeing
            // before commit. Not an error: Invoice # is authoritative, and the
            // secondary fields are not always populated.
            LOOKUP_KEYS.forEach(function (o) {
                if (o.id === k.id || !r[o.raw]) return;
                var other = candidatesFor(o, r[o.raw], cust, indexes);
                var agrees = other.some(function (c) { return String(c.id) === String(r.invoice.id); });
                if (other.length && !agrees) {
                    r.notices.push(o.label + ' ' + r[o.raw] + ' points to ' +
                                   other.map(invLabel).join(', ') + ', not this invoice. ' +
                                   'Matched on ' + k.label + '.');
                }
            });
            return;
        }

        r.invoice = null;
        if (!tried.length)  r.errors.push('Invoice #, Reference # and CASS # are all blank');
        else if (ambiguous) r.errors.push(ambiguous + '. Add the Invoice # to pick one.');
        else                r.errors.push('No NTS invoice matches ' + joinOr(tried) +
                                          (cust && (r.referenceRaw || r.cassRaw)
                                              ? ' for ' + cust.entityid : ''));
    }

    // --------------------------------------------------------------------
    // Classification
    // --------------------------------------------------------------------

    function classify(rows, warnings) {
        var codes = [], seen = {}, values = {};
        LOOKUP_KEYS.forEach(function (k) { seen[k.id] = {}; values[k.id] = []; });

        rows.forEach(function (r) {
            if (r.billtoRaw && codes.indexOf(r.billtoRaw) === -1) codes.push(r.billtoRaw);
            LOOKUP_KEYS.forEach(function (k) {
                var v = r[k.raw];
                if (v && !seen[k.id][v.toUpperCase()]) {
                    seen[k.id][v.toUpperCase()] = true;
                    values[k.id].push(v);
                }
            });
        });

        var custIndex = resolveCustomers(codes);
        var indexes = {
            internal:  findInvoices(values.internal, 't.id', 'invoices by internal id'),
            invoice:   findInvoices(values.invoice, 't.externalid', 'invoices'),
            reference: findInvoicesOptional(values.reference, FLD_REFERENCE, 'Reference #', warnings),
            cass:      findInvoicesOptional(values.cass, FLD_CASS, 'CASS #', warnings)
        };

        // First pass -- everything except the live credit check.
        rows.forEach(function (r) {
            r.errors  = [];
            r.notices = [];

            r.paidAmt = parseMoney(r.paidRaw);
            if (r.paidAmt === null)    r.errors.push('Paid Amount is not a number');
            else if (r.paidAmt === 0)  r.errors.push('Paid Amount is zero');

            var d = parseDate(r.dateRaw);
            r.payDate = d;
            if (!d) r.errors.push('Pay Date not readable (expected M/D/YYYY)');

            // Fee the customer withheld. PaidAmt is gross -- the invoice is
            // relieved by the full PaidAmt and the fee is our cost, so the fee
            // never affects the under/over comparison below. Blank means none.
            if (r.feeRaw === '') {
                r.feeAmt = 0;
            } else {
                r.feeAmt = parseMoney(r.feeRaw);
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

            matchInvoice(r, cust, indexes);

            if (r.invoice && cust && String(r.invoice.entity) !== String(cust.id)) {
                r.errors.push('Invoice belongs to a different customer');
            }
        });

        // Two rows on one invoice. The Map/Reduce keys apply lines by invoice id,
        // so the second would silently replace the first. Flag every row involved.
        var byInvoice = {};
        rows.forEach(function (r) {
            if (!r.invoice) return;
            var k = String(r.invoice.id);
            (byInvoice[k] = byInvoice[k] || []).push(r);
        });
        Object.keys(byInvoice).forEach(function (k) {
            var group = byInvoice[k];
            if (group.length < 2) return;
            group.forEach(function (r) {
                var others = group.filter(function (o) { return o !== r; })
                                  .map(function (o) { return o.lineNo; });
                r.errors.push('Invoice ' + invLabel(r.invoice) + ' is also on line' +
                              (others.length > 1 ? 's ' : ' ') + others.join(', ') +
                              ' of the file. Combine the rows into one, or remove the extra.');
            });
        });

        // Clawback ceilings.
        var pendingPayments = [];
        rows.forEach(function (r) {
            if (!(r.paidAmt !== null && r.paidAmt < 0 && r.invoice)) return;

            var recorded = round2(r.invoice.overpay_amt);
            var pmtId    = parseInt(r.invoice.overpay_pmt, 10) || 0;
            var want     = round2(Math.abs(r.paidAmt));

            if (!pmtId || recorded <= 0) {
                r.errors.push('Negative amount but no overpayment recorded on this invoice');
                return;
            }
            // The ceiling is the smaller of what was recorded as overpaid and
            // what the remittance is taking back. A row claiming more than was
            // recorded is capped rather than rejected -- AR sees the reduced
            // figure in the box and can lower it further.
            r.creditPaymentId = pmtId;
            r.recordedOverpay = recorded;
            r.maxCredit       = round2(Math.min(recorded, want));

            if (want > recorded) {
                r.capped = true;
                r.notices.push('Remittance claims ' + money(want) + ' but only ' +
                               money(recorded) + ' was recorded as overpaid. Capped.');
            }
            if (pendingPayments.indexOf(pmtId) === -1) pendingPayments.push(pmtId);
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

            r.openBalance   = open;
            r.applyAmount   = round2(Math.min(r.paidAmt, open));
            r.overageAmount = round2(Math.max(0, r.paidAmt - open));

            if (r.overageAmount > 0)       r.klass = CLASS.OVER;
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

            // The payment's memo. Defaults to the CSV Description (each distinct
            // one, in file order); AR can edit it on the review screen. With no
            // description at all it falls back to the old generated memo.
            var descs = [];
            b.rows.forEach(function (r) {
                if (r.description && descs.indexOf(r.description) === -1) descs.push(r.description);
            });
            b.autoMemo = 'Remittance ' + b.billto + ' ' + b.dateDisplay;
            b.memo     = descs.length ? descs.join('; ').substring(0, MEMO_MAX) : b.autoMemo;

            // Invariant: what reaches the invoices is the cash, plus the fees the
            // customer kept, plus any credits drawn -- landing as applied amounts
            // plus whatever is left unapplied.
            b.balanced = (round2(b.cashTotal + b.feeTotal + b.creditTotal) ===
                          round2(b.appliedTotal + b.residual));
            b.committable = !!(b.errorCount === 0 && b.balanced && b.customerId && b.cashTotal > 0);

            return b;
        });
    }

    // --------------------------------------------------------------------
    // Rendering -- Nussbaum design system
    // --------------------------------------------------------------------
    //
    // Token values are copied from the Nussbaum design system (light theme) and
    // scoped to .nbpa so nothing leaks into NetSuite's own chrome. Use the
    // semantic tokens (--fg-1, --bg-2 ...) in rules, not the raw palette.

    var STYLE =
        '<style>' +
        // Dark mode reaches the page behind the Suitelet too (set by clientCommon).
        'html.nbpa-dark,html.nbpa-dark body{background:#000008 !important;}' +
        '.nbpa{' +
            '--nb-white:#ffffff;--nb-black:#000008;--nb-red:#ee3124;--nb-red-hover:#c8271c;--nb-red-press:#a51e14;' +
            '--nb-blue:#1e5a78;' +
            '--bg-1:#ffffff;--bg-2:#e9e9ea;--bg-3:#d8d9db;' +
            '--fg-1:#1b2428;--fg-2:#474f53;--fg-3:#6f767a;--fg-inverse:#ffffff;--fg-accent:#ee3124;' +
            '--accent-hover:#c8271c;--accent-press:#a51e14;--focus-ring:#ee3124;' +
            '--border-subtle:#bbbfc1;--border-control:#6f767a;--border-strong:#000008;' +
            // Not design-system names: the few pairings that change between themes.
            '--red-text:#c8271c;--info-bg:#e3ebee;--info-fg:#1b2428;--hover-bg:#f3f6f8;' +
            '--shadow:0 4px 12px rgba(0,0,8,.08);' +
            '--font-display:"Univers LT Pro Cond","Univers Condensed","Arial Narrow",Arial,sans-serif;' +
            '--font-body:"Univers LT Pro","Helvetica Neue",Arial,sans-serif;' +
            '--ease:cubic-bezier(0,0,.2,1);' +
            'position:relative;max-width:1280px;margin:0 auto;padding:24px 24px 40px;' +
            'font-family:var(--font-body);font-weight:400;font-size:14px;line-height:1.5;' +
            'color:var(--fg-1);background:var(--bg-1);color-scheme:light;}' +
        // Dark theme -- the design system's dark values.
        '.nbpa.is-dark{' +
            '--bg-1:#000008;--bg-2:#1b2428;--bg-3:#323a3e;' +
            '--fg-1:#ffffff;--fg-2:#d8d9db;--fg-3:#a0a4a8;' +
            '--border-subtle:#474f53;--border-control:#878d90;--border-strong:#ffffff;' +
            '--red-text:#ee3124;--info-bg:#1e5a78;--info-fg:#ffffff;--hover-bg:#1b2428;' +
            '--shadow:0 4px 12px rgba(0,0,0,.6);color-scheme:dark;}' +
        '.nbpa *,.nbpa *::before,.nbpa *::after{box-sizing:border-box;}' +
        '.nbpa [hidden]{display:none !important;}' +
        // :where keeps this default at class-level weight, so every rule below wins.
        '.nbpa :where(p,h1,h2){margin:0;}' +

        // Page header -- centred.
        '.nbpa-head{text-align:center;padding:0 48px 24px;margin-bottom:32px;border-bottom:2px solid var(--border-strong);}' +
        '.nbpa-logo{display:block;height:40px;width:auto;margin:0 auto 24px;}' +
        '.nbpa-logo--dark{display:none;}' +
        '.nbpa.is-dark .nbpa-logo--light{display:none;}' +
        '.nbpa.is-dark .nbpa-logo--dark{display:block;}' +
        '.nbpa-overline{font-family:var(--font-display);font-weight:700;font-size:12px;line-height:1.3;' +
            'letter-spacing:.18em;text-transform:uppercase;color:var(--fg-accent);margin:0 0 8px;}' +
        '.nbpa-h1{font-family:var(--font-display);font-weight:700;font-size:40px;line-height:1.1;' +
            'text-transform:uppercase;color:var(--fg-1);margin:0;}' +
        '.nbpa-lead{font-size:15px;line-height:1.6;color:var(--fg-2);margin:12px auto 0;max-width:70ch;}' +
        '.nbpa-h5{font-family:var(--font-display);font-weight:700;font-size:18px;line-height:1.1;' +
            'text-transform:uppercase;color:var(--fg-1);margin:0;}' +

        // Settings (top right)
        '.nbpa-settings{position:absolute;top:16px;right:16px;z-index:20;display:flex;align-items:center;gap:8px;' +
            'text-align:left;}' +
        '.nbpa-gear{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;' +
            'border:1px solid transparent;border-radius:2px;background:transparent;color:var(--fg-2);cursor:pointer;' +
            'transition:background-color 150ms var(--ease),color 150ms var(--ease);}' +
        '.nbpa-gear:hover,.nbpa-gear[aria-expanded="true"]{background:var(--bg-2);color:var(--fg-1);}' +
        '.nbpa-gear svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:1.75;' +
            'stroke-linecap:round;stroke-linejoin:round;}' +
        '.nbpa-menu{position:absolute;top:48px;right:0;width:240px;padding:16px;background:var(--bg-1);' +
            'border:1px solid var(--border-subtle);border-radius:4px;box-shadow:var(--shadow);}' +
        '.nbpa-menu-label{font-family:var(--font-display);font-weight:700;font-size:12px;letter-spacing:.18em;' +
            'text-transform:uppercase;color:var(--fg-2);margin:0 0 12px;}' +
        '.nbpa-switch{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;padding:0;' +
            'border:0;background:transparent;color:var(--fg-1);font-family:var(--font-body);font-size:15px;' +
            'cursor:pointer;text-align:left;}' +
        '.nbpa-track{position:relative;flex:none;width:40px;height:22px;border-radius:2px;background:var(--bg-3);' +
            'border:1px solid var(--border-control);transition:background-color 150ms var(--ease);}' +
        '.nbpa-track::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:1px;' +
            'background:var(--fg-2);transition:transform 150ms var(--ease),background-color 150ms var(--ease);}' +
        '.nbpa-switch[aria-checked="true"] .nbpa-track{background:var(--nb-red);border-color:var(--nb-red);}' +
        '.nbpa-switch[aria-checked="true"] .nbpa-track::after{transform:translateX(18px);background:#ffffff;}' +

        // Buttons
        '.nbpa-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 24px;' +
            'border:1px solid transparent;border-radius:2px;font-family:var(--font-display);font-weight:700;' +
            'font-size:14px;line-height:1;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;' +
            'text-decoration:none !important;' +
            'transition:background-color 150ms var(--ease),color 150ms var(--ease),transform 150ms var(--ease);}' +
        '.nbpa button:focus-visible,.nbpa a:focus-visible,.nbpa input:focus-visible,.nbpa [tabindex]:focus-visible' +
            '{outline:2px solid var(--focus-ring);outline-offset:2px;}' +
        '.nbpa-btn:active{transform:scale(.98);}' +
        '.nbpa-btn--primary{background:var(--nb-red);color:var(--fg-inverse) !important;}' +
        '.nbpa-btn--primary:hover{background:var(--accent-hover);}' +
        '.nbpa-btn--primary:active{background:var(--accent-press);}' +
        '.nbpa-btn--secondary{background:transparent;color:var(--fg-1) !important;border:2px solid var(--border-strong);' +
            'padding:11px 23px;}' +
        '.nbpa-btn--secondary:hover{background:var(--bg-3);}' +
        '.nbpa-btn--ghost{background:transparent;color:var(--fg-1) !important;padding-left:8px;padding-right:8px;}' +
        '.nbpa-btn--ghost:hover{color:var(--red-text) !important;}' +
        '.nbpa-btn[disabled]{background:var(--bg-3);color:var(--fg-3) !important;border-color:transparent;' +
            'cursor:not-allowed;transform:none;}' +
        '.nbpa-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:12px 16px;margin-top:32px;}' +

        // Bands and alerts. Internal Blue is allowed here because this page is internal.
        '.nbpa-info{background:var(--info-bg);color:var(--info-fg);padding:12px 16px;margin:0 0 32px;' +
            'font-size:14px;line-height:1.5;text-align:center;}' +
        '.nbpa-info strong{font-weight:700;}' +
        '.nbpa-alert{border:2px solid var(--red-text);border-radius:2px;padding:12px 16px;margin:0 auto 32px;' +
            'background:var(--bg-1);}' +
        '.nbpa-alert-title{font-family:var(--font-display);font-weight:700;font-size:14px;letter-spacing:.06em;' +
            'text-transform:uppercase;color:var(--red-text);margin:0 0 4px;}' +
        '.nbpa-alert p{color:var(--fg-1);}' +
        '.nbpa-alert ul{margin:4px 0 0;padding-left:18px;color:var(--fg-1);}' +
        '.nbpa-help{font-size:13px;line-height:1.45;color:var(--fg-3);margin:12px 0 0;text-align:center;}' +
        '.nbpa-help--error{color:var(--red-text);font-weight:700;}' +

        // Upload -- a centred column.
        '#nbpa-upload{margin:0 auto;}' +
        '.nbpa-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;}' +
        '.nbpa-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.75;' +
            'stroke-linecap:round;stroke-linejoin:round;flex:none;}' +
        // Tabs: condensed caps, red rule under the active one.
        '.nbpa-tabs{display:flex;justify-content:center;gap:8px;margin:0 auto 32px;' +
            'border-bottom:1px solid var(--border-subtle);max-width:760px;}' +
        '.nbpa-tabs button{padding:12px 20px;margin-bottom:-1px;border:0;border-bottom:2px solid transparent;' +
            'background:transparent;cursor:pointer;font-family:var(--font-display);font-weight:700;font-size:14px;' +
            'letter-spacing:.06em;text-transform:uppercase;color:var(--fg-2);' +
            'transition:color 150ms var(--ease),border-color 150ms var(--ease);}' +
        '.nbpa-tabs button:hover{color:var(--fg-1);}' +
        '.nbpa-tabs button[aria-selected="true"]{color:var(--fg-1);border-bottom-color:var(--nb-red);}' +
        // Manual entry grid
        '.nbpa-entry{min-width:1080px;}' +
        '.nbpa-entry td{padding:8px 6px;border-bottom:1px solid var(--border-subtle);}' +
        '.nbpa-entry th{padding:8px 6px;}' +
        '.nbpa-entry tbody tr:hover td{background:transparent;}' +
        '.nbpa-entry tr:last-child td{border-bottom:1px solid var(--border-subtle);}' +
        '.nbpa-entry .nbpa-in{font-size:14px;padding:8px;}' +
        '.nbpa-x{display:inline-flex;align-items:center;justify-content:center;width:32px;height:34px;padding:0;' +
            'border:0;border-radius:2px;background:transparent;color:var(--fg-2);cursor:pointer;}' +
        '.nbpa-x:hover{background:var(--bg-2);color:var(--red-text);}' +
        '.nbpa-x svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.75;stroke-linecap:round;}' +
        '.nbpa-grid-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;' +
            'gap:8px 16px;margin-top:8px;}' +
        '.nbpa-sum{font-size:14px;color:var(--fg-2);font-variant-numeric:tabular-nums;}' +
        '.nbpa-in[aria-invalid="true"]{border-color:var(--red-text);box-shadow:inset 0 0 0 1px var(--red-text);}' +
        '.nbpa-entry .nbpa-cap{min-height:0;font-size:12px;}' +
        // Dropdown for the validated cells: fixed so the grid's scroll box
        // cannot clip it.
        '.nbpa-list{position:fixed;z-index:60;max-height:320px;max-width:560px;overflow:auto;margin:0;padding:4px 0;' +
            'list-style:none;background:var(--bg-1);border:1px solid var(--border-control);border-radius:2px;' +
            'box-shadow:var(--shadow);text-align:left;}' +
        '.nbpa-list li{padding:8px 12px;cursor:pointer;border-bottom:1px solid var(--border-subtle);}' +
        '.nbpa-list li:last-child{border-bottom:0;}' +
        '.nbpa-list li[aria-selected="true"],.nbpa-list li:hover{background:var(--hover-bg);}' +
        '.nbpa-list li.is-empty{cursor:default;background:transparent;}' +
        '.nbpa-opt-main{font-weight:700;color:var(--fg-1);font-size:14px;}' +
        '.nbpa-list li.is-empty .nbpa-opt-main{font-weight:400;color:var(--fg-2);}' +
        '.nbpa-opt-sub{font-size:12px;color:var(--fg-2);margin-top:2px;}' +
        '.nbpa-narrow{max-width:760px;margin-left:auto;margin-right:auto;}' +
        '.nbpa-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;' +
            'min-height:240px;padding:40px 24px;border:2px dashed var(--border-control);border-radius:4px;' +
            'background:var(--bg-1);color:var(--fg-2);cursor:pointer;' +
            'transition:background-color 150ms var(--ease),border-color 150ms var(--ease);}' +
        '.nbpa-drop:hover{background:var(--hover-bg);border-color:var(--fg-1);}' +
        '.nbpa-drop.is-over{background:var(--hover-bg);border-color:var(--nb-red);border-style:solid;}' +
        '.nbpa-drop.is-loaded{border-style:solid;border-color:var(--fg-1);}' +
        '.nbpa-drop svg{width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:1.75;' +
            'stroke-linecap:round;stroke-linejoin:round;margin-bottom:12px;color:var(--fg-2);}' +
        '.nbpa-drop-title{font-family:var(--font-display);font-weight:700;font-size:22px;line-height:1.1;' +
            'text-transform:uppercase;color:var(--fg-1);margin:0 0 8px;word-break:break-word;}' +
        '.nbpa-drop-sub{font-size:14px;color:var(--fg-2);}' +
        '.nbpa-drop-sub u{color:var(--fg-1);text-decoration-color:var(--nb-red);text-underline-offset:3px;}' +
        '.nbpa-columns{margin:24px 0 0;font-size:13px;line-height:1.6;color:var(--fg-3);text-align:center;}' +
        '.nbpa-columns code{font-family:var(--font-body);font-size:13px;color:var(--fg-2);}' +

        // Summary figures
        '.nbpa-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin:0 0 32px;}' +
        '.nbpa-stat{border:1px solid var(--border-subtle);border-radius:4px;padding:16px 24px;text-align:center;}' +
        '.nbpa-stat-label{font-family:var(--font-display);font-size:13px;letter-spacing:.06em;' +
            'text-transform:uppercase;color:var(--fg-2);}' +
        '.nbpa-stat-value{font-family:var(--font-display);font-weight:700;font-size:32px;line-height:1.1;' +
            'color:var(--fg-1);font-variant-numeric:tabular-nums;}' +

        // Batch card
        '.nbpa-batch{border:1px solid var(--border-subtle);border-radius:4px;margin:0 0 32px;overflow:hidden;}' +
        '.nbpa-batch-head{background:var(--bg-2);padding:16px 24px;}' +
        '.nbpa-batch-title{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;}' +
        '.nbpa-batch-id{font-size:13px;color:var(--fg-2);}' +
        '.nbpa-figs{display:flex;flex-wrap:wrap;gap:4px 24px;margin-top:8px;font-size:14px;color:var(--fg-1);' +
            'font-variant-numeric:tabular-nums;}' +
        '.nbpa-figs span span{font-family:var(--font-display);font-size:12px;letter-spacing:.06em;' +
            'text-transform:uppercase;color:var(--fg-2);margin-right:6px;}' +
        '.nbpa-memo{display:flex;align-items:center;gap:12px;margin:12px 0 0;max-width:640px;' +
            'font-size:14px;color:var(--fg-1);}' +
        '.nbpa-memo span{flex:none;font-family:var(--font-display);font-size:12px;letter-spacing:.06em;' +
            'text-transform:uppercase;color:var(--fg-2);}' +
        '.nbpa-memo .nbpa-in{font-size:14px;padding:8px 10px;}' +
        '.nbpa-batch-msg{margin:8px 0 0;font-size:14px;font-weight:700;color:var(--red-text);}' +

        // Status words (a word, never a coloured row)
        '.nbpa-tag{display:inline-block;padding:1px 6px;border:1px solid var(--border-control);border-radius:2px;' +
            'font-family:var(--font-display);font-size:12px;line-height:1.4;letter-spacing:.06em;' +
            'text-transform:uppercase;color:var(--fg-1);background:var(--bg-1);white-space:nowrap;}' +
        '.nbpa-tag--ready{background:var(--nb-blue);border-color:var(--nb-blue);color:#ffffff;}' +
        '.nbpa-tag--bad{border-color:var(--red-text);color:var(--red-text);font-weight:700;}' +

        // Table
        '.nbpa-scroll{overflow-x:auto;}' +
        '.nbpa-table{width:100%;min-width:1040px;border-collapse:collapse;table-layout:fixed;font-size:14px;' +
            'line-height:1.45;color:var(--fg-2);margin:0;}' +
        '.nbpa-table th{background:var(--bg-2);color:var(--fg-1);text-align:left;font-family:var(--font-display);' +
            'font-weight:400;font-size:13px;letter-spacing:.06em;text-transform:uppercase;padding:8px 12px;' +
            'border-bottom:2px solid var(--border-strong);vertical-align:bottom;}' +
        '.nbpa-batch .nbpa-table th{background:var(--bg-1);}' +
        '.nbpa-table td{padding:12px;border-bottom:1px solid var(--border-subtle);vertical-align:top;' +
            'overflow-wrap:break-word;word-wrap:break-word;}' +
        '.nbpa-table tr:last-child td{border-bottom:0;}' +
        '.nbpa-table tbody tr:hover td{background:var(--hover-bg);}' +
        '.nbpa-table .num{text-align:right;font-variant-numeric:tabular-nums;}' +
        '.nbpa-table a{color:var(--fg-1);text-decoration:underline;text-decoration-color:var(--nb-red);' +
            'text-underline-offset:3px;}' +
        '.nbpa-table a:hover{color:var(--red-text);}' +
        '.nbpa-inv{font-weight:700;color:var(--fg-1);}' +
        '.nbpa-sub{margin-top:4px;font-size:12px;color:var(--fg-3);line-height:1.6;}' +
        '.nbpa-err{color:var(--red-text);font-size:13px;font-weight:700;}' +
        '.nbpa-note{color:var(--fg-2);font-size:13px;margin:0 0 6px;}' +
        '.nbpa-in{width:100%;font-family:var(--font-body);font-size:13px;line-height:1.3;color:var(--fg-1);' +
            'background:var(--bg-1);padding:6px 8px;border:1px solid var(--border-control);border-radius:2px;}' +
        '.nbpa-in::placeholder{color:var(--fg-3);}' +
        '.nbpa-in:hover{border-color:var(--fg-2);}' +
        '.nbpa-in:focus{outline:2px solid var(--focus-ring);outline-offset:1px;}' +
        '.nbpa-in.num{text-align:right;}' +
        '.nbpa-cap{font-size:12px;color:var(--fg-3);margin-top:4px;}' +
        '.nbpa-radio{display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;' +
            'font-variant-numeric:tabular-nums;}' +
        '.nbpa-radio input{accent-color:var(--nb-red);margin:0;width:16px;height:16px;}' +

        // Commit bar -- centred, pinned to the bottom of the window.
        '.nbpa-bar{position:sticky;bottom:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;' +
            'justify-content:center;gap:12px 24px;background:var(--bg-1);border-top:2px solid var(--border-strong);' +
            'padding:16px 0;margin-top:8px;}' +
        '.nbpa-bar-total{font-family:var(--font-display);font-size:14px;letter-spacing:.06em;' +
            'text-transform:uppercase;color:var(--fg-2);}' +
        '.nbpa-bar-total b{font-weight:700;font-size:22px;color:var(--fg-1);letter-spacing:0;margin-left:6px;' +
            'font-variant-numeric:tabular-nums;}' +
        '</style>';

    // Lucide icons, 1.75 stroke, currentColor -- per the design system.
    var ICON_UPLOAD =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
        '<polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>';
    var ICON_FILE_CHECK =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/>' +
        '<path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/></svg>';

    var ICON_SETTINGS =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 ' +
        '1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 ' +
        '1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25' +
        'a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08' +
        'a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09' +
        'a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4' +
        'a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';

    // Browser-tab icon: the Nussbaum wave mark (white arcs on red) from the design
    // system's Logos group, scaled to 64px. The source file draws the arcs as
    // transparent cut-outs, which a dark browser tab shows through; they are
    // filled white here so the icon looks the same on any tab. Built in, so it
    // needs no File Cabinet upload. Replace only with the official file.
    var FAVICON_PNG =
        'data:image/png;base64,' +
        'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAJyUlEQVR42u2aeZAU1R3Hf7/3Xvf0nIvsyum6XAFUwJUQZBW1tIwH' +
        'HpCgiRpESgoVVCImCMGTiqKJoAkao1GxAkHiWqKyZDXRqCVXTAGiEYyKy7Icy4a95+jzvV/+6J6d3WVBFAukal7NVHV1v+r+fd7v' +
        '+r6ewcYRg+B4HgyO85EHyAPkAfIAeYA8QB4gD5AHyAMcuyGOzWMRgwMKvt9hAMTgAwhAoAhIgVJAlLvKWG4CZT/HEsC3CRCUBNcl' +
        'xwbPAyLgHDQNNR00DTgHApAeuC5ZJrguKAWMgaajroOmAUCO8ygBBHYDOA5ZJngehCOsR0/Rrz8fMIiV9Gd9+rKiIown0AiDpgER' +
        'uC6ZGWppUfvr1K4aWbVdfrld1lRTYyMoiUYYDAMQD0Eivj3TOXguJZNAivXoJc46Rxtzthg5ig8YhInE17qZ2rvH++Qjb/1a91/r' +
        'ZdV28FyMxkDTQckDMfBIN/WMASKZJpgmFhZqZ56lXzxOlI1lPXq2s0gCZJ1z4JAeSEVA6K8C57lLtuVu/Lez+nX3nbdUXS1GYxAy' +
        'OmEcAYBvejoNrsO/N0QfPzF02XhW0q/ryZ5LySRl0mRZfqxjyMBoFOMJEKIzD2XLVBZG1e61V5bbLy1XNTsxHgdNAymPAAAROKd0' +
        'GhxbnD4ydP0U/ZIrMBJpP4VMU27/XG79WH66Te7coerqqLUlSFYiQAShYTiMBQWsZ28+YCA/dZgYNoIPGpzzgJSAfl0KSKip0Vq6' +
        'xFq6hJobsaCbnxhfH4ALcGxKJflpw8PTZuiXT2i/hNTY4K5f677/jvfhJrVnN5kZAAAhQAjkIlsu/akESpH0wPPA8wAAY3HWb4A2' +
        '5iz9wkvEqNEBiZRB7Cnln5HVO8yFC5zKVRiJgq5/HQDGAJBamtiJPY1p00OTpqARbrvobljnvP6Ku+Y9VbsXgNAIg64HzybKNay2' +
        '8A1IEDB7LCXZNtgW6CEx9FT9yh/r4yeyoqIAg3Of2cewX33ZfHi+amw4bAAhwDTJsUPjJ4bvnMv6nhSso207lavsFcu8LZvBc/1V' +
        'OcwSfrC8AiIyM2BZrG9x6OprjOtvxMKi4J6MgVL+TLmjKnPfnMMAQATGqbmRFZ8cmTdfv3hcNi89+7WXrReeldu2gqZhNAqMZY3O' +
        '9tROS55rtwB0SELGgDGwbUolWXGJMW2GMWkKMBa4os0nX53EjIFS1NKsX/GjyH0PshN7BAHzzlvmk497H24Ew8BoDABBeuB55NhB' +
        'T0UELoBz5BwQSUmQEjwZlFQhgnbrW3MwdyEC52BZlE6J0WWReQ+I0pGB0PBdwdghAbggK4OA4bvuNqZMCyrazurMwgXOG6tBCJZI' +
        'kOtSJgO2DUKwwkJWXML7D2T9+rHefVlhEcbiEAoh5+TYZJrU3Kzq9qndNXJHlaquUvtqKZ0CxjAcCQIvWxy7KHqtrajrxvSZ4Vvv' +
        'AMS2rDg4gBDU0sJ694ktekKMLvPPWUuXmIsXUnMzdjsBzAylUxiN8SFDxZiztdFl/JTTWM9ehxntZGbUjipvyyZ3/Vrvw02qdg8w' +
        'htEYcNFlxwXOQUpqbtLOuyD68CLWt9hnOAiAENTYKEaOii1+xs9Xtasm/cA89923MR4nxwbH4YMG6xeN0y66VAwb0aE4Stm51LRd' +
        'DQQ05lSTf6qh3l23xql83d2wjlpaMBYDPdQ1hhDU3Mx69ow+8rh27vkgZVcAQlB9vX7JuOiiP2AsBgBOZUXm1/eq+v3AOZDSRpeF' +
        'rpmkXfBDDEeC8ic9ZAy46GhrpzUnUCoAyJVXag8jv/jcfuUlZ9Urau/eAEN6XTQiyyTPi9wz35g89QAAIah+f+jqa6OPPAZCA8/L' +
        'LHrYWvIMSAWca2PONqberJ17fq68tLeYiFJJSqXIzASpLASGDIhGMRbDkNEFDyIwBILsMQMA9b86e8Uye8VSVbcPC7oFxefA0pJK' +
        'hq6b3BHAt/66G6ILFgKiqt+fnjvL/Xsl6LoYXmrM+Ll+0aUdbuTYsupLb9sn8rNP5Y4q2lermpsokwHXCQKJMRACDQNjcSw6kRef' +
        'zAcN5qcM40OGdlB7frttk82c+/rHeuZJ++UV5DiYSHSIzGxRplSyHYBv/TWToo88Dojyv9tSs2Z4mzfykv7G1JtDk6diOJwN2Qb3' +
        'g3Xu++96Wzar3bsonQICEDynF/yQQAyCRClQknzJoBRoGutexIcM1crGauddwE8d1kH8+M0k23G9LZsyv33IW78GEwUgxIGuyAII' +
        'QQ0N+uXjY79/Gjh3169J3X6T2rNbv3xC5K67+eChfudyN6x1Kl51160J9ELIAF3PyS86oHm1iYX2jYwUeB5ZFrgOxuL8tOH6uCv1' +
        'cVcETabNG20YRNbzT5tPPEamifG4L5w6ymkhqLlJKxsbe3YZhsNOZUXqtmmg65HZ84yptwAAJVudv62yy1/0/vMRSO9I9UJuo8xA' +
        'ScpkwHFY7z76uCtDP7uBDxjYOagQAVFu+yR9z2xv80bsXtj+udh4xhBKp3m//vHlK1lRkV3+Yur2m8SI0uiji0XpSLBtq/xFe9kS' +
        '+cVnoIcwEjn0Bu+b7isYODalU9jthNCEq4xpM1ifvjnx428SuCDbMhfMt5YtwVgcOPdFEZ9TmMBIJP7cX/jJJdbS59O33RSa+NP4' +
        '0nJ+UrHzxurU7JnOX5dTJoPxAtTEt2x6LvAUcI6RKEjP+2CDs/o1UEqMKA2C3t+pKYWapp1/Ievd133vn+S5qOtAhA0DesWeek6/' +
        '+DLrhT+lfzkzPPfeyOy71e6azEP3O/94EzSB0RhIBaSOzgsjEBwch1pbRekZ4bn3aWVjc67IZoW38YPUHdNVXR0mEmj+cbFxy+3W' +
        '0ufTs2fGnnwudPW19vI/Zx77DTU1Yrdu2e5z1F97cU6pFAAYN0wNz5qD4XBOh3oeCKF21SSn3yi3foxEZK8sT828JfHSa2LUmelZ' +
        '053KCownQNO76IJH9a0nAwJqahSnl0YefFSMKAUlAVmbkqPmptSdt6K9amV67qx4eQVqenLa9aqmGrsXdu4ax/Ldp6BkEkOhyJx7' +
        'Q5OmdNjWMAZK8V98uTVRXqFqqpOTf0LpNBYUdCq0x3gohYYBRM4bFaq2VjvnPNT03A6TMZQ7q52338zc/ys8oXsgZb+Dw8+Khnrx' +
        '/dGx3z3Fikv8wgpE/K6IsJ5YhIVFgHi0Ss03dUUsrmqqncrVYvjpAQPj2DCwF8YTx6DUfLPBBVkmIkQeWhiacBVIyeeW9DlurAcA' +
        'UqhpAOhUvIrhiPjBmXhc/uEJEQCotTU0aQoer//Yyu4HBByngwiIMBY/zn/kUyr/M2seIA+QB8gD5AHyAHmAIxj/BxCuDZzj0nxl' +
        'AAAAAElFTkSuQmCC';

    var ICON_DOWNLOAD =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
        '<polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>';
    var ICON_PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';
    var ICON_X    = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

    // Manual entry grid, in screen order. combo = a validated dropdown fed by
    // the suggest action. The keys are the COLUMNS keys, so the generated CSV
    // reads exactly like an uploaded one.
    var MANUAL_FIELDS = [
        { key: 'billto',      label: 'Billto',      max: 40, combo: 'billto',    placeholder: 'Search' },
        { key: 'invoice',     label: 'Invoice #',   max: 40, combo: 'invoice',   placeholder: 'Search open invoices' },
        { key: 'reference',   label: 'Reference #', max: 40, combo: 'reference', placeholder: 'Search' },
        { key: 'cass',        label: 'CASS #',      max: 40, combo: 'cass',      placeholder: 'Search' },
        { key: 'paid',        label: 'Paid amount', max: 14, num: true, placeholder: '0.00' },
        { key: 'fee',         label: 'Fee',         max: 12, num: true, placeholder: '0.00' },
        { key: 'paydate',     label: 'Pay date',    type: 'date' },
        { key: 'description', label: 'Description', max: 300 }
    ];
    // Column order of the CSV manual entry posts: the template's, plus the
    // picked invoice's internal id.
    var MANUAL_CSV_KEYS = ['invoice', 'reference', 'cass', 'billto', 'paid', 'fee', 'paydate', 'description',
                           'internal'];
    var MANUAL_SOURCE = 'Manual entry';
    var TEMPLATE_NAME = 'remittance-template.csv';

    // Per-browser memory: last tab used, and unsent manual rows (session only).
    var TAB_KEY   = 'nbpa-tab';
    var DRAFT_KEY = 'nbpa-manual-draft';

    // Where the dark/light choice is remembered, per browser.
    var THEME_KEY = 'nbpa-theme';

    /**
     * Logo and Univers @font-face rules from BRAND_FOLDER, loaded once per
     * request. Each file.load costs 10 units; a missing file is skipped quietly.
     */
    var _brand = null;

    function brand() {
        if (_brand) return _brand;
        _brand = { logoUrl: null, logoDarkUrl: null, fontCss: '' };
        if (!BRAND_FOLDER) return _brand;

        function urlOf(name) {
            try {
                return file.load({ id: BRAND_FOLDER + name }).url;
            } catch (e) {
                log.debug({ title: 'Brand file not loaded', details: BRAND_FOLDER + name + ': ' + e.message });
                return null;
            }
        }

        _brand.logoUrl     = urlOf(BRAND_LOGO);
        _brand.logoDarkUrl = urlOf(BRAND_LOGO_DARK);
        BRAND_FONTS.forEach(function (f) {
            var u = urlOf(f.file);
            if (!u) return;
            _brand.fontCss += '@font-face{font-family:"' + f.family + '";src:url("' +
                              String(u).replace(/["\\]/g, '') + '") format("truetype");' +
                              'font-weight:' + f.weight + ';font-style:normal;font-display:swap;}';
        });
        return _brand;
    }

    /**
     * Shared behaviour for every page. Serialised into the page with toString,
     * so it must stay plain browser ES5 and reference nothing from this module.
     */
    function clientCommon(cfg) {
        // Swap NetSuite's tab icon for the Nussbaum wave.
        var head = document.head || document.getElementsByTagName('head')[0];
        if (head && cfg.favicon) {
            var old = head.querySelectorAll('link[rel~="icon"]');
            for (var q = 0; q < old.length; q++) old[q].parentNode.removeChild(old[q]);
            var icon = document.createElement('link');
            icon.rel = 'icon';
            icon.type = 'image/png';
            icon.href = cfg.favicon;
            head.appendChild(icon);
        }

        var root = document.querySelector('.nbpa');
        if (!root) return;

        // ---- Fit into NetSuite's page -----------------------------------
        // NetSuite puts an inline HTML field in a label/value table that sizes
        // to its content, which pins the page to the left. Stretch the cells
        // between us and the form so the content can centre, and drop the
        // empty label cell. The ancestors are kept so dark mode can clear
        // their white backgrounds.
        var ancestors = [];
        var inForm = true;
        for (var el = root.parentNode; el && el !== document.documentElement; el = el.parentNode) {
            ancestors.push(el);
            if (el.tagName === 'FORM') inForm = false;
            if (!inForm) continue;
            if (el.tagName === 'TABLE' || el.tagName === 'TD') el.style.width = '100%';
            if (el.tagName === 'TD' && el.parentNode) {
                var cells = el.parentNode.children;
                for (var i = 0; i < cells.length; i++) {
                    var c = cells[i];
                    if (c !== el && c.tagName === 'TD' && !c.querySelector('input,select,textarea,button,img,a') &&
                        !c.textContent.replace(/\s/g, '')) {
                        c.style.display = 'none';
                    }
                }
            }
        }

        // NetSuite's own page title repeats the heading, and its grey band
        // leaves a strip above the page. Find it by its text (stable, unlike
        // class names) and hide the largest block around it that does not also
        // hold this page -- the whole title area, band and padding included.
        var heads = document.querySelectorAll('h1,h2,div,span');
        for (var j = 0; j < heads.length; j++) {
            var hd = heads[j];
            if (hd.children.length || root.contains(hd) ||
                hd.textContent.replace(/\s+/g, ' ').trim() !== cfg.nsTitle) continue;
            var box = hd;
            while (box.parentNode && box.parentNode !== document.body && !box.parentNode.contains(root)) {
                box = box.parentNode;
            }
            box.style.display = 'none';
        }

        // Then anything else stacked above the page that shows nothing -- empty
        // button bars, spacer rows -- and the top padding of the containers
        // around us, so the page starts at the top of the window. Hidden
        // inputs inside a hidden block still submit, so this is safe.
        for (var a = 0; a < ancestors.length; a++) {
            var anc = ancestors[a];
            anc.style.paddingTop = '0';
            anc.style.marginTop = '0';
            for (var sib = anc.previousElementSibling; sib; sib = sib.previousElementSibling) {
                if (/^(SCRIPT|STYLE|LINK|META|INPUT)$/.test(sib.tagName)) continue;
                // Only strips that take up space in the flow; popup and
                // overlay holders sit out of it and must be left alone.
                var pos = window.getComputedStyle(sib).position;
                if (!sib.offsetHeight || pos === 'fixed' || pos === 'absolute') continue;
                if (sib.contains(root) || sib.textContent.replace(/\s/g, '') ||
                    sib.querySelector('img,svg,canvas,iframe,select,textarea,button,' +
                                      'input:not([type=hidden])')) continue;
                sib.style.display = 'none';
            }
        }

        // ---- Theme ------------------------------------------------------
        var gear = root.querySelector('[data-gear]');
        var menu = root.querySelector('[data-menu]');
        var sw   = root.querySelector('[data-theme-switch]');

        function applyTheme(dark) {
            root.classList.toggle('is-dark', dark);
            document.documentElement.classList.toggle('nbpa-dark', dark);
            for (var k = 0; k < ancestors.length; k++) {
                ancestors[k].style.backgroundColor = dark ? 'transparent' : '';
            }
            if (sw) sw.setAttribute('aria-checked', dark ? 'true' : 'false');
        }
        applyTheme(root.classList.contains('is-dark'));

        function openMenu(open) {
            menu.hidden = !open;
            gear.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (open) sw.focus();
        }
        if (gear && menu && sw) {
            gear.addEventListener('click', function (e) { e.stopPropagation(); openMenu(menu.hidden); });
            menu.addEventListener('click', function (e) { e.stopPropagation(); });
            document.addEventListener('click', function () { if (!menu.hidden) openMenu(false); });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && !menu.hidden) { openMenu(false); gear.focus(); }
            });
            sw.addEventListener('click', function () {
                var dark = !root.classList.contains('is-dark');
                applyTheme(dark);
                try { localStorage.setItem(cfg.themeKey, dark ? 'dark' : 'light'); } catch (e) { /* private window */ }
            });
        }

        // Submit the NetSuite form from one of our buttons. Disables the button
        // first so a double click cannot queue the same batch twice.
        window.nbpaSubmit = function (btn) {
            var f = btn.form || document.getElementById('main_form') || document.forms[0];
            if (!f || btn.disabled) return;
            window.onbeforeunload = null;
            btn.disabled = true;
            btn.textContent = btn.getAttribute('data-busy') || 'Working\u2026';
            HTMLFormElement.prototype.submit.call(f);
        };
        // Enter in a text box must never submit: on the review screen that
        // would create the payments.
        document.addEventListener('keydown', function (e) {
            var t = e.target;
            if (e.key === 'Enter' && t && t.tagName === 'INPUT' && t.closest && t.closest('.nbpa')) {
                e.preventDefault();
            }
        }, true);
    }

    /**
     * The first screen: the tabs, the drop zone and the template download.
     * Reads a dropped file in the browser and puts the text in a hidden field;
     * the server never sees a file upload. Plain ES5.
     */
    function clientUpload(cfg) {
        var root = document.getElementById('nbpa-upload');
        if (!root) return;

        // ---- Tabs: Upload a file / Enter manually -----------------------
        var tabs   = root.querySelectorAll('[data-tab]');
        var panels = root.querySelectorAll('[data-panel]');

        function showTab(id, focus) {
            for (var i = 0; i < tabs.length; i++) {
                var on = tabs[i].getAttribute('data-tab') === id;
                tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
                tabs[i].tabIndex = on ? 0 : -1;
                if (on && focus) tabs[i].focus();
            }
            for (var j = 0; j < panels.length; j++) {
                panels[j].hidden = panels[j].getAttribute('data-panel') !== id;
            }
            try { localStorage.setItem(cfg.tabKey, id); } catch (e) { /* private window */ }
        }
        window.nbpaShowTab = showTab;

        for (var t = 0; t < tabs.length; t++) {
            tabs[t].addEventListener('click', function () { showTab(this.getAttribute('data-tab')); });
            tabs[t].addEventListener('keydown', function (e) {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                showTab(this.getAttribute('data-tab') === 'file' ? 'manual' : 'file', true);
            });
        }
        var saved = null;
        try { saved = localStorage.getItem(cfg.tabKey); } catch (e) { /* private window */ }
        showTab(cfg.tab || (saved === 'manual' ? 'manual' : 'file'));

        // ---- Template download -------------------------------------------
        // Built in the browser: the exact header row, with a BOM so Excel
        // reads it as UTF-8. Fill it in, save as CSV, and drop it back here.
        var tpl = root.querySelector('[data-template]');
        if (tpl) {
            tpl.addEventListener('click', function () {
                var blob = new Blob(['﻿' + cfg.headerCsv + '\r\n'], { type: 'text/csv;charset=utf-8' });
                var a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = cfg.templateName;
                document.body.appendChild(a);
                a.click();
                setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
            });
        }

        // ---- Drop zone -----------------------------------------------------
        var zone   = root.querySelector('[data-drop]');
        var picker = root.querySelector('input[type=file]');
        var text   = root.querySelector('textarea[name=custpage_csvtext]');
        var name   = root.querySelector('input[name=custpage_csvname]');
        var go     = root.querySelector('[data-go]');
        var msg    = root.querySelector('[data-msg]');
        var empty  = root.querySelector('[data-empty]');
        var loaded = root.querySelector('[data-loaded]');
        var fname  = root.querySelector('[data-fname]');
        var fmeta  = root.querySelector('[data-fmeta]');

        function fail(m) { msg.textContent = m; msg.hidden = false; }

        function reset() {
            text.value = ''; name.value = ''; go.disabled = true; picker.value = '';
            loaded.hidden = true; empty.hidden = false; zone.classList.remove('is-loaded');
        }

        function size(n) {
            return n < 1024 ? n + ' bytes' : (n / 1024).toFixed(1) + ' KB';
        }

        function take(f) {
            showTab('file');
            msg.hidden = true;
            if (!f) return;
            if (!/\.csv$/i.test(f.name)) {
                reset();
                fail(/\.xlsx?$/i.test(f.name)
                    ? 'That is an Excel workbook. Save it as CSV first, then drop the .csv here.'
                    : 'That is not a CSV file. Drop the formatted remittance .csv.');
                return;
            }
            if (f.size > cfg.maxBytes) {
                reset();
                fail('That file is ' + size(f.size) + '. A remittance CSV is a few KB, so check you picked the right one.');
                return;
            }
            var rd = new FileReader();
            rd.onload = function () {
                var s;
                try { s = new TextDecoder('utf-8', { fatal: true }).decode(rd.result); }
                catch (e) { s = new TextDecoder('windows-1252').decode(rd.result); }
                s = s.replace(/^﻿/, '');

                var lines = s.split(/\r?\n/).filter(function (l) { return l.replace(/[\s,"]/g, '') !== ''; });
                var head = (lines[0] || '').toLowerCase().replace(/[^a-z,]/g, '');
                if (head.indexOf('billto') === -1) {
                    reset();
                    fail('This does not look like a formatted remittance file. The first row should read: ' +
                         cfg.layout + '.');
                    return;
                }
                var n = lines.length - 1;
                if (n < 1) {
                    reset();
                    fail('That file has a header row but no payments below it.');
                    return;
                }

                text.value = s;
                name.value = f.name;
                fname.textContent = f.name;
                fmeta.textContent = n + ' row' + (n === 1 ? '' : 's') + ' · ' + size(f.size) +
                                    ' · click or drop to replace';
                empty.hidden = true; loaded.hidden = false; zone.classList.add('is-loaded');
                go.disabled = false;
                go.focus();
            };
            rd.onerror = function () {
                reset();
                fail('We could not read that file. Save it again and drop it here.');
            };
            rd.readAsArrayBuffer(f);
        }

        zone.addEventListener('click', function () { picker.click(); });
        zone.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.click(); }
        });
        picker.addEventListener('change', function () { take(picker.files[0]); });

        zone.addEventListener('dragenter', function (e) { e.preventDefault(); zone.classList.add('is-over'); });
        zone.addEventListener('dragover', function (e) {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            zone.classList.add('is-over');
        });
        zone.addEventListener('dragleave', function (e) {
            if (!zone.contains(e.relatedTarget)) zone.classList.remove('is-over');
        });

        // Accept a drop anywhere on the page, on either tab. Without this,
        // missing the zone by an inch makes the browser open the CSV and leave
        // NetSuite.
        window.addEventListener('dragover', function (e) { e.preventDefault(); });
        window.addEventListener('drop', function (e) {
            e.preventDefault();
            zone.classList.remove('is-over');
            var files = e.dataTransfer && e.dataTransfer.files;
            if (!files || !files.length) return;
            if (files.length > 1) { showTab('file'); fail('Drop one remittance at a time.'); return; }
            take(files[0]);
        });

        go.addEventListener('click', function () {
            if (!text.value) { fail('Choose a remittance CSV first.'); return; }
            window.nbpaSubmit(go);
        });
    }

    /**
     * Manual entry. Billto, Invoice #, Reference # and CASS # are dropdowns fed
     * by this Suitelet's suggest action: open NTS invoices only, and active
     * customers who have one. A row is only valid once its invoice was picked
     * from the list; picking fills in the other numbers, the Billto and the
     * open balance. Look up turns the rows into CSV text (plus the invoice's
     * internal id, for an exact match) and posts it like a dropped file, so the
     * server checks everything again. Rows are kept in this tab's session
     * storage until the payments are submitted. Plain ES5.
     */
    function clientManual(cfg) {
        var root = document.getElementById('nbpa-manual');
        if (!root) return;

        var body = root.querySelector('tbody');
        var go   = root.querySelector('[data-manual-go]');
        var msg  = root.querySelector('[data-manual-msg]');
        var sum  = root.querySelector('[data-sum]');
        var list = root.querySelector('[data-list]');
        var text = document.querySelector('textarea[name=custpage_csvtext]');
        var name = document.querySelector('input[name=custpage_csvname]');
        var F    = cfg.fields;
        var INV_KINDS = { invoice: 1, reference: 1, cass: 1 };

        var cache = {}, timer = null, seq = 0, optSeq = 0;
        var open = null;   // { input, tr, kind, items, index }

        function fail(m) { msg.textContent = m; msg.hidden = false; }
        function inp(tr, key) { return tr.querySelector('[data-key="' + key + '"]'); }
        function num(s) {
            var n = parseFloat(String(s || '').replace(/[$,\s]/g, ''));
            return isNaN(n) ? null : n;
        }
        function money(n) {
            return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        function invLabel(v) { return v.externalid || v.tranid || String(v.id); }

        // ---- Row state ------------------------------------------------------
        // tr._inv  = the invoice picked from the list (or null)
        // tr._cust = { custid, billto } picked, or taken from the invoice

        function values(tr) {
            var o = {}, ins = tr.querySelectorAll('[data-key]');
            for (var i = 0; i < ins.length; i++) o[ins[i].getAttribute('data-key')] = ins[i].value.trim();
            return o;
        }
        function trs() { return Array.prototype.slice.call(body.children); }

        // Billto and Pay Date are copied into each new row, so a row holding
        // only those is still empty: it is not sent and not counted.
        function blank(tr) {
            var o = values(tr);
            for (var k in o) {
                if (o.hasOwnProperty(k) && o[k] && k !== 'billto' && k !== 'paydate') return false;
            }
            return !tr._inv;
        }

        function markValid(tr) {
            ['invoice', 'reference', 'cass', 'billto'].forEach(function (k) {
                var el = inp(tr, k);
                var bad = !!el.value.trim() && (k === 'billto' ? !tr._cust : !tr._inv);
                if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
            });
        }

        function showOpen(tr) {
            var cap = tr.querySelector('[data-open]');
            cap.textContent = tr._inv ? 'Open ' + money(tr._inv.unpaid) + (tr._inv.custname ? ' · ' + tr._inv.custname : '') : '';
        }

        function setInvoice(tr, v, keepPaid) {
            tr._inv  = v;
            tr._cust = { custid: v.custid, billto: v.billto, custname: v.custname };
            inp(tr, 'invoice').value   = invLabel(v);
            inp(tr, 'reference').value = v.ref || '';
            inp(tr, 'cass').value      = v.cass || '';
            inp(tr, 'billto').value    = v.billto;
            // Default the payment to the open balance; AR changes it if the
            // remittance says otherwise.
            if (!keepPaid && !inp(tr, 'paid').value.trim()) {
                inp(tr, 'paid').value = v.unpaid.toFixed(2);
                tr._autoPaid = inp(tr, 'paid').value;
            }
            showOpen(tr); markValid(tr); update();
        }

        // Typing over a picked invoice un-picks it: the numbers it filled in no
        // longer describe anything, so they are cleared (except the one being
        // typed in).
        function clearInvoice(tr, except) {
            if (!tr._inv) return;
            tr._inv = null;
            ['invoice', 'reference', 'cass'].forEach(function (k) { if (k !== except) inp(tr, k).value = ''; });
            // The amount filled in from that invoice goes with it; one AR typed stays.
            if (tr._autoPaid && inp(tr, 'paid').value === tr._autoPaid) inp(tr, 'paid').value = '';
            tr._autoPaid = null;
            showOpen(tr);
        }

        function setCustomer(tr, c) {
            tr._cust = { custid: c.custid, billto: c.billto, custname: c.custname };
            inp(tr, 'billto').value = c.billto;
            if (tr._inv && String(tr._inv.custid) !== String(c.custid)) clearInvoice(tr, null);
            markValid(tr); update();
        }

        // ---- Totals and draft ----------------------------------------------
        function update() {
            var filled = trs().filter(function (tr) { return !blank(tr); });
            var paid = 0, fee = 0;
            filled.forEach(function (tr) {
                var o = values(tr);
                paid += num(o.paid) || 0; fee += num(o.fee) || 0;
            });
            sum.textContent = filled.length
                ? filled.length + ' payment row' + (filled.length === 1 ? '' : 's') + ' · Paid ' +
                  money(paid) + ' · Fees ' + money(fee) + ' · Cash ' + money(paid - fee)
                : 'No rows yet';
            try {
                sessionStorage.setItem(cfg.draftKey, JSON.stringify(trs().map(function (tr) {
                    return { v: values(tr), inv: tr._inv || null, cust: tr._cust || null };
                })));
            } catch (e) { /* private window */ }
        }

        // ---- Building rows ----------------------------------------------------
        function addRow(saved, focus) {
            var tr = document.createElement('tr');
            tr._inv = null; tr._cust = null;
            F.forEach(function (f) {
                var td = document.createElement('td');
                var el = document.createElement('input');
                el.className = 'nbpa-in' + (f.num ? ' num' : '');
                el.type = f.type || 'text';
                el.setAttribute('data-key', f.key);
                el.setAttribute('aria-label', f.label);
                el.setAttribute('autocomplete', 'off');
                if (f.num) el.setAttribute('inputmode', 'decimal');
                if (f.max) el.maxLength = f.max;
                if (f.placeholder) el.placeholder = f.placeholder;
                if (f.combo) {
                    el.setAttribute('data-combo', f.combo);
                    el.setAttribute('role', 'combobox');
                    el.setAttribute('aria-autocomplete', 'list');
                    el.setAttribute('aria-expanded', 'false');
                    el.setAttribute('aria-controls', list.id);
                }
                td.appendChild(el);
                if (f.key === 'invoice') {
                    var cap = document.createElement('div');
                    cap.className = 'nbpa-cap';
                    cap.setAttribute('data-open', '');
                    td.appendChild(cap);
                }
                tr.appendChild(td);
            });
            var tdx = document.createElement('td');
            var x = document.createElement('button');
            x.type = 'button'; x.className = 'nbpa-x';
            x.setAttribute('aria-label', 'Remove this row'); x.title = 'Remove this row';
            x.innerHTML = cfg.iconX;
            tdx.appendChild(x); tr.appendChild(tdx);
            body.appendChild(tr);

            var v = (saved && saved.v) || {};
            Object.keys(v).forEach(function (k) { var el = inp(tr, k); if (el) el.value = v[k] || ''; });
            if (saved && saved.inv) setInvoice(tr, saved.inv, true);
            else if (saved && saved.cust) setCustomer(tr, saved.cust);
            markValid(tr);
            if (focus) inp(tr, F[0].key).focus();
            update();
            return tr;
        }

        // ---- Dropdown --------------------------------------------------------
        function fetchList(kind, q, cust, cb) {
            var key = kind + '|' + (cust || '') + '|' + q.toUpperCase();
            if (cache[key]) { cb(cache[key]); return; }
            var my = ++seq;
            var xhr = new XMLHttpRequest();
            xhr.open('GET', cfg.suggestUrl + '&kind=' + encodeURIComponent(kind) +
                            '&q=' + encodeURIComponent(q) + '&cust=' + encodeURIComponent(cust || ''));
            xhr.onload = function () {
                if (my !== seq) return;   // a newer keystroke is in flight
                var d;
                try { d = JSON.parse(xhr.responseText); }
                catch (e) { d = { error: 'The lookup did not answer. Your NetSuite session may have ended; reload the page.' }; }
                if (!d.error) cache[key] = d;
                cb(d);
            };
            xhr.onerror = function () { if (my === seq) cb({ error: 'The lookup failed. Check your connection and try again.' }); };
            xhr.send();
        }

        function close() {
            if (open) open.input.setAttribute('aria-expanded', 'false');
            open = null;
            list.hidden = true;
            list.innerHTML = '';
        }

        function place(input) {
            var r = input.getBoundingClientRect();
            list.style.left = Math.round(r.left) + 'px';
            list.style.top = Math.round(r.bottom + 2) + 'px';
            list.style.minWidth = Math.max(Math.round(r.width), 340) + 'px';
        }

        function li(main, sub, cls) {
            var el = document.createElement('li');
            el.id = 'nbpa-opt-' + (++optSeq);
            el.setAttribute('role', 'option');
            if (cls) el.className = cls;
            var a = document.createElement('div'); a.className = 'nbpa-opt-main'; a.textContent = main; el.appendChild(a);
            if (sub) { var b = document.createElement('div'); b.className = 'nbpa-opt-sub'; b.textContent = sub; el.appendChild(b); }
            return el;
        }

        function render(input, tr, kind, d) {
            list.innerHTML = '';
            var items = (d && d.results) || [];
            open = { input: input, tr: tr, kind: kind, items: items, index: items.length ? 0 : -1 };

            if (d && d.error) {
                list.appendChild(li(d.error, '', 'is-empty'));
            } else if (!items.length) {
                list.appendChild(li(kind === 'billto'
                    ? 'No active customer with open invoices matches'
                    : 'No open invoice matches' + (tr._cust ? ' for ' + tr._cust.billto : ''), '', 'is-empty'));
            } else {
                items.forEach(function (v, i) {
                    var el;
                    if (kind === 'billto') {
                        el = li(v.billto, (v.custname ? v.custname + ' · ' : '') + v.opencount + ' open · ' + money(v.openamt));
                    } else {
                        var main = kind === 'reference' ? v.ref : kind === 'cass' ? v.cass : invLabel(v);
                        var bits = [];
                        if (kind !== 'invoice') bits.push('Invoice ' + invLabel(v));
                        bits.push(v.billto);
                        bits.push('Open ' + money(v.unpaid));
                        if (kind !== 'reference' && v.ref) bits.push('Ref ' + v.ref);
                        if (kind !== 'cass' && v.cass) bits.push('CASS ' + v.cass);
                        el = li(main, bits.join(' · '));
                    }
                    el.setAttribute('data-i', i);
                    list.appendChild(el);
                });
            }
            input.setAttribute('aria-expanded', 'true');
            place(input);
            list.hidden = false;
            highlight();
        }

        function highlight() {
            if (!open) return;
            var opts = list.querySelectorAll('[data-i]');
            for (var i = 0; i < opts.length; i++) {
                var on = i === open.index;
                opts[i].setAttribute('aria-selected', on ? 'true' : 'false');
                if (on) { open.input.setAttribute('aria-activedescendant', opts[i].id); opts[i].scrollIntoView({ block: 'nearest' }); }
            }
            if (open.index < 0) open.input.removeAttribute('aria-activedescendant');
        }

        function choose(i) {
            if (!open || i < 0 || !open.items[i]) return;
            var o = open, v = o.items[i];
            close();
            msg.hidden = true;
            if (o.kind === 'billto') {
                setCustomer(o.tr, v);
                inp(o.tr, 'invoice').focus();
            } else {
                setInvoice(o.tr, v);
                inp(o.tr, 'paid').focus();
                inp(o.tr, 'paid').select();
            }
        }

        function search(input, tr, kind) {
            var q = input.value.trim();
            var cust = kind === 'billto' ? '' : (tr._cust ? tr._cust.custid : '');
            if (!q && !(INV_KINDS[kind] && cust)) { close(); return; }
            clearTimeout(timer);
            timer = setTimeout(function () {
                fetchList(kind, q, cust, function (d) {
                    if (document.activeElement === input) render(input, tr, kind, d);
                });
            }, 180);
        }

        // ---- Events --------------------------------------------------------------
        body.addEventListener('input', function (e) {
            var el = e.target, tr = el.closest('tr'), kind = el.getAttribute('data-combo');
            msg.hidden = true;
            if (kind === 'billto') {
                // A different customer: the invoice picked for the old one no
                // longer fits.
                tr._cust = null;
                clearInvoice(tr, null);
            } else if (kind) {
                clearInvoice(tr, el.getAttribute('data-key'));
            }
            if (kind) {
                // The list on screen was for what the cell said a keystroke ago.
                // Hide it now, so Enter cannot pick a stale suggestion before
                // the results for the new text arrive.
                if (open) close();
                markValid(tr);
                search(el, tr, kind);
            }
            update();
        });

        body.addEventListener('focusin', function (e) {
            var el = e.target, kind = el.getAttribute && el.getAttribute('data-combo');
            if (!kind) { close(); return; }
            var tr = el.closest('tr');
            // With a customer chosen and nothing picked yet, show that
            // customer's open invoices straight away.
            if ((INV_KINDS[kind] && !tr._inv && tr._cust) || (el.value.trim() && !(kind === 'billto' ? tr._cust : tr._inv))) {
                search(el, tr, kind);
            }
        });

        body.addEventListener('focusout', function (e) {
            var el = e.target, tr = el.closest && el.closest('tr');
            setTimeout(function () {
                if (open && open.input === el && document.activeElement !== el) close();
                if (tr) markValid(tr);
            }, 150);
        });

        body.addEventListener('keydown', function (e) {
            if (!open || e.target !== open.input) return;
            var n = open.items.length;
            if (e.key === 'ArrowDown' && n) { e.preventDefault(); open.index = (open.index + 1) % n; highlight(); }
            else if (e.key === 'ArrowUp' && n) { e.preventDefault(); open.index = (open.index - 1 + n) % n; highlight(); }
            else if (e.key === 'Enter') { e.preventDefault(); choose(open.index); }
            else if (e.key === 'Escape') { e.preventDefault(); close(); }
            else if (e.key === 'Tab' && n === 1) { choose(0); }
        });

        // mousedown, not click: picking must happen before the input blurs.
        list.addEventListener('mousedown', function (e) {
            var el = e.target.closest('[data-i]');
            e.preventDefault();
            if (el) choose(parseInt(el.getAttribute('data-i'), 10));
        });
        window.addEventListener('resize', close);
        window.addEventListener('scroll', function (e) { if (!list.contains(e.target)) close(); }, true);

        body.addEventListener('click', function (e) {
            var x = e.target.closest && e.target.closest('.nbpa-x');
            if (!x) return;
            var tr = x.closest('tr');
            close();
            if (body.children.length > 1) {
                tr.parentNode.removeChild(tr);
            } else {
                body.removeChild(tr);
                addRow(null, true);
            }
            update();
        });

        // A new row copies Billto (with its customer) and Pay Date from the one
        // above: a remittance is usually one customer on one day.
        root.querySelector('[data-add]').addEventListener('click', function () {
            var rows = trs(), last = rows[rows.length - 1];
            var tr = addRow(last ? { v: { paydate: inp(last, 'paydate').value }, cust: last._cust } : null);
            inp(tr, last && last._cust ? 'invoice' : 'billto').focus();
        });

        root.querySelector('[data-clear]').addEventListener('click', function () {
            var any = trs().some(function (tr) { return !blank(tr); });
            if (any && !window.confirm('Clear every row you have entered?')) return;
            close();
            while (body.firstChild) body.removeChild(body.firstChild);
            msg.hidden = true;
            addRow(null, true);
        });

        // ---- Look up ---------------------------------------------------------
        function csvCell(v) {
            v = String(v == null ? '' : v);
            return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
        }
        // <input type=date> gives yyyy-mm-dd; the CSV wants M/D/YYYY.
        function mdy(v) {
            var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
            return m ? parseInt(m[2], 10) + '/' + parseInt(m[3], 10) + '/' + m[1] : (v || '');
        }

        go.addEventListener('click', function () {
            close();
            var rows = trs(), filled = [], problem = null, seen = {};
            rows.forEach(function (tr, i) {
                if (blank(tr) || problem) return;
                var o = values(tr), n = 'Row ' + (i + 1) + ': ';
                var paid = num(o.paid), fee = o.fee ? num(o.fee) : 0;
                if (!tr._inv) {
                    problem = [tr, 'invoice', n + 'pick the invoice from the list (Invoice #, Reference # or CASS #). Only open invoices can be chosen.'];
                } else if (seen[tr._inv.id]) {
                    problem = [tr, 'invoice', n + 'invoice ' + invLabel(tr._inv) + ' is already on row ' + seen[tr._inv.id] + '. Combine them into one row.'];
                } else if (paid === null || paid <= 0) {
                    problem = [tr, 'paid', n + (paid !== null && paid < 0
                        ? 'manual entry is for payments on open invoices. Enter a clawback through a file instead.'
                        : 'enter the amount paid.')];
                } else if (fee === null || fee < 0 || fee > paid) {
                    problem = [tr, 'fee', n + 'the fee must be between 0 and the amount paid.'];
                } else if (!o.paydate) {
                    problem = [tr, 'paydate', n + 'choose the pay date.'];
                }
                if (!problem) { seen[tr._inv.id] = i + 1; filled.push(tr); }
            });

            if (problem) {
                fail(problem[2]);
                var el = inp(problem[0], problem[1]);
                if (problem[1] === 'invoice') el.setAttribute('aria-invalid', 'true');
                el.focus();
                return;
            }
            if (!filled.length) { fail('Enter at least one payment.'); return; }

            var lines = [cfg.headerCsv];
            filled.forEach(function (tr) {
                var o = values(tr);
                // The invoice and its customer come from the pick, never from
                // whatever the cells say.
                o.invoice = tr._inv.externalid;
                o.billto  = tr._inv.billto;
                lines.push(cfg.csvKeys.map(function (k) {
                    return csvCell(k === 'paydate' ? mdy(o[k]) : k === 'internal' ? tr._inv.id : o[k]);
                }).join(','));
            });
            text.value = lines.join('\r\n');
            name.value = cfg.sourceName;
            window.nbpaSubmit(go);
        });

        var draft = null;
        try { draft = JSON.parse(sessionStorage.getItem(cfg.draftKey) || 'null'); } catch (e) { draft = null; }
        if (draft && draft.length && draft[0] && draft[0].v) draft.forEach(function (d) { addRow(d); });
        else addRow();
    }

    function script(fn, cfg) {
        var arg = cfg === undefined ? '' : JSON.stringify(cfg).replace(/</g, '\\u003c');
        return '(' + fn.toString() + ')(' + arg + ');';
    }

    /**
     * Wraps a page body in the shared header, styles and scripts. Every page
     * goes through here, so the look stays consistent.
     */
    function page(opts) {
        var b = brand();
        var h = [];
        h.push(b.fontCss ? '<style>' + b.fontCss + '</style>' : '');
        h.push(STYLE);
        h.push('<div class="nbpa">');
        // Apply a saved dark theme before anything paints, so the page does not
        // flash white first.
        h.push('<script>try{if(localStorage.getItem(' + JSON.stringify(THEME_KEY) + ')==="dark"){' +
               'document.currentScript.parentNode.classList.add("is-dark");' +
               'document.documentElement.classList.add("nbpa-dark");}}catch(e){}</script>');
        h.push('<div class="nbpa-settings">' +
               '<button type="button" class="nbpa-gear" data-gear aria-label="Settings" title="Settings" ' +
               'aria-haspopup="true" aria-expanded="false">' + ICON_SETTINGS + '</button>' +
               '<div class="nbpa-menu" data-menu role="dialog" aria-label="Settings" hidden>' +
               '<p class="nbpa-menu-label">Appearance</p>' +
               '<button type="button" class="nbpa-switch" role="switch" aria-checked="false" data-theme-switch>' +
               '<span>Dark mode</span><span class="nbpa-track" aria-hidden="true"></span></button>' +
               '</div></div>');
        h.push('<header class="nbpa-head">');
        if (b.logoUrl) {
            h.push('<img class="nbpa-logo nbpa-logo--light" src="' + esc(b.logoUrl) + '" alt="Nussbaum">');
        }
        if (b.logoDarkUrl) {
            h.push('<img class="nbpa-logo nbpa-logo--dark" src="' + esc(b.logoDarkUrl) + '" alt="Nussbaum">');
        }
        h.push('<p class="nbpa-overline">Payment application</p>');
        h.push('<h1 class="nbpa-h1">' + esc(opts.title) + '</h1>');
        if (opts.lead) h.push('<p class="nbpa-lead">' + opts.lead + '</p>');
        h.push('</header>');
        h.push(opts.body);
        h.push('</div>');
        h.push('<script>' + script(clientCommon, { themeKey: THEME_KEY, nsTitle: 'Payment Application',
                                       favicon: FAVICON_PNG }) +
               (opts.upload
                   ? script(clientUpload, {
                         maxBytes: MAX_CSV_BYTES, layout: EXPECTED_LAYOUT, headerCsv: HEADER_CSV,
                         templateName: TEMPLATE_NAME, tabKey: TAB_KEY, tab: opts.tab || null
                     }) +
                     script(clientManual, {
                         fields: MANUAL_FIELDS, csvKeys: MANUAL_CSV_KEYS,
                         headerCsv: HEADER_CSV + ',Invoice Internal ID', sourceName: MANUAL_SOURCE,
                         draftKey: DRAFT_KEY, iconX: ICON_X, suggestUrl: selfUrl({ action: 'suggest' })
                     })
                   : '') +
               // Typed rows have become payments; do not offer them again.
               (opts.clearDraft ? 'try{sessionStorage.removeItem(' + JSON.stringify(DRAFT_KEY) + ');}catch(e){}' : '') +
               '</script>');
        return h.join('');
    }

    function writeHtml(context, html, hidden) {
        // No NetSuite ribbon: the page stands on its own, like the other AR
        // Suitelets. Anything that leads back into NetSuite opens a new tab.
        var form = serverWidget.createForm({ title: 'Payment Application', hideNavBar: true });
        form.addField({
            id: 'custpage_page', type: serverWidget.FieldType.INLINEHTML, label: ' '
        }).defaultValue = html;

        Object.keys(hidden || {}).forEach(function (k) {
            form.addField({
                id: k, type: serverWidget.FieldType.TEXT, label: k
            }).updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN })
              .defaultValue = String(hidden[k]);
        });

        context.response.writePage(form);
    }

    function alertBox(title, message) {
        return '<div class="nbpa-alert" role="alert"><p class="nbpa-alert-title">' + esc(title) + '</p>' +
               '<p>' + esc(message) + '</p></div>';
    }

    // ---- Upload page ---------------------------------------------------

    function renderUpload(context, errorTitle, errorMessage, tab) {
        var body = [];

        body.push('<div id="nbpa-upload">');
        if (errorMessage) {
            body.push('<div class="nbpa-narrow">' +
                      alertBox(errorTitle || 'Something went wrong', errorMessage) + '</div>');
        }

        body.push(
            '<div class="nbpa-tabs" role="tablist" aria-label="How to enter payments">' +
              '<button type="button" role="tab" id="nbpa-t-file" data-tab="file" aria-controls="nbpa-p-file" ' +
                'aria-selected="true">Upload a file</button>' +
              '<button type="button" role="tab" id="nbpa-t-manual" data-tab="manual" aria-controls="nbpa-p-manual" ' +
                'aria-selected="false" tabindex="-1">Enter manually</button>' +
            '</div>');

        // ---- Upload a file
        body.push(
            '<div id="nbpa-p-file" class="nbpa-narrow" role="tabpanel" aria-labelledby="nbpa-t-file" data-panel="file">' +
            '<div class="nbpa-drop" data-drop tabindex="0" role="button" ' +
                'aria-label="Drop a remittance CSV here, or press Enter to choose one">' +
              '<div data-empty>' + ICON_UPLOAD +
                '<p class="nbpa-drop-title">Drop a remittance CSV here</p>' +
                '<p class="nbpa-drop-sub">or <u>choose a file</u> from your computer</p>' +
              '</div>' +
              '<div data-loaded hidden>' + ICON_FILE_CHECK +
                '<p class="nbpa-drop-title" data-fname></p>' +
                '<p class="nbpa-drop-sub" data-fmeta></p>' +
              '</div>' +
            '</div>' +
            '<p class="nbpa-help nbpa-help--error" data-msg role="alert" hidden></p>' +
            '<div class="nbpa-actions">' +
              '<button type="button" class="nbpa-btn nbpa-btn--primary" data-go data-busy="Looking up\u2026" disabled>' +
              'Look up</button>' +
              '<button type="button" class="nbpa-btn nbpa-btn--secondary" data-template>' + ICON_DOWNLOAD +
              'Download template</button>' +
            '</div>' +
            '<p class="nbpa-columns">Columns: <code>' + esc(EXPECTED_LAYOUT) + '</code>. Pay Date as M/D/YYYY. ' +
              'We find each invoice by Invoice # first, then Reference #, then CASS #.</p>' +
            '</div>');

        // ---- Enter manually
        var head = MANUAL_FIELDS.map(function (f) {
            return '<th' + (f.num ? ' class="num"' : '') + '>' + esc(f.label) + '</th>';
        }).join('');
        body.push(
            '<div id="nbpa-p-manual" role="tabpanel" aria-labelledby="nbpa-t-manual" data-panel="manual" hidden>' +
            '<div id="nbpa-manual">' +
            '<div class="nbpa-grid nbpa-scroll"><table class="nbpa-table nbpa-entry">' +
              '<colgroup><col style="width:11%"><col style="width:13%"><col style="width:11%">' +
              '<col style="width:10%"><col style="width:10%"><col style="width:7%"><col style="width:12%">' +
              '<col style="width:22%"><col style="width:4%"></colgroup>' +
              '<thead><tr>' + head + '<th><span class="nbpa-sr">Remove</span></th></tr></thead>' +
              '<tbody></tbody></table></div>' +
            '<ul class="nbpa-list" id="nbpa-list" role="listbox" aria-label="Suggestions" data-list hidden></ul>' +
            '<div class="nbpa-grid-foot">' +
              '<button type="button" class="nbpa-btn nbpa-btn--ghost" data-add>' + ICON_PLUS + 'Add row</button>' +
              '<span class="nbpa-sum" data-sum aria-live="polite"></span>' +
            '</div>' +
            '<p class="nbpa-help nbpa-help--error" data-manual-msg role="alert" hidden></p>' +
            '<div class="nbpa-actions">' +
              '<button type="button" class="nbpa-btn nbpa-btn--primary" data-manual-go ' +
                'data-busy="Looking up\u2026">Look up</button>' +
              '<button type="button" class="nbpa-btn nbpa-btn--ghost" data-clear>Clear all</button>' +
            '</div>' +
            '<p class="nbpa-columns">Pick each invoice from the list by Invoice #, Reference # or CASS #. ' +
              'Only open invoices appear, and the Billto fills in from the invoice. Choose a Billto first ' +
              'to see just that customer\'s invoices. Clawbacks go through a file. ' +
              'You review every row before anything is created.</p>' +
            '</div></div>');

        // Shared by both tabs: what Look up posts.
        body.push(
            '<input type="file" accept=".csv,text/csv" hidden>' +
            '<textarea name="custpage_csvtext" hidden></textarea>' +
            '<input type="hidden" name="custpage_csvname" value="">' +
            '</div>');

        writeHtml(context, page({
            title: 'Apply a remittance',
            body:  body.join(''),
            upload: true,
            tab:    tab === 'manual' || tab === 'file' ? tab : null
        }), { custpage_action: 'analyze' });
    }

    // ---- Review page ---------------------------------------------------

    function fig(label, value) {
        return '<span><span>' + esc(label) + '</span>' + value + '</span>';
    }

    function renderBatch(b) {
        var h = [];

        h.push('<section class="nbpa-batch">');
        h.push('<div class="nbpa-batch-head">');
        h.push('<div class="nbpa-batch-title">' +
               '<h2 class="nbpa-h5">' + esc(b.billto) + ' &middot; ' + esc(b.dateDisplay) + '</h2>' +
               (b.committable
                   ? '<span class="nbpa-tag nbpa-tag--ready">Ready</span>'
                   : '<span class="nbpa-tag nbpa-tag--bad">Blocked</span>') +
               '<span class="nbpa-batch-id">' + esc(b.externalId) + '</span>' +
               '</div>');
        h.push('<div class="nbpa-figs">' +
               fig('Cash', money(b.cashTotal)) +
               (b.feeTotal ? fig('Fees withheld', money(b.feeTotal)) : '') +
               fig('Credits applied', money(b.creditTotal)) +
               fig('Applied to invoices', money(b.appliedTotal)) +
               fig('Left unapplied', money(b.residual)) +
               '</div>');

        // Description -> payment memo. Editable only when the batch will be
        // created; otherwise shown as text so AR can still read it.
        if (b.committable && b.memoParam) {
            h.push('<label class="nbpa-memo"><span>Description</span>' +
                   '<input class="nbpa-in" type="text" name="' + b.memoParam + '" value="' + esc(b.memo) +
                   '" maxlength="' + MEMO_MAX + '" aria-label="Payment description for ' + esc(b.billto) +
                   ' ' + esc(b.dateDisplay) + '"></label>');
        } else if (b.memo && b.memo !== b.autoMemo) {
            h.push('<p class="nbpa-memo"><span>Description</span>' + esc(b.memo) + '</p>');
        }

        if (b.errorCount) {
            h.push('<p class="nbpa-batch-msg">' + b.errorCount +
                   (b.errorCount === 1 ? ' row needs' : ' rows need') +
                   ' attention, so this batch will not be created.</p>');
        } else if (!b.balanced) {
            h.push('<p class="nbpa-batch-msg">Totals do not reconcile. Cash plus fees and credits should ' +
                   'equal applied plus unapplied.</p>');
        } else if (!b.customerId) {
            h.push('<p class="nbpa-batch-msg">No customer matched this Billto.</p>');
        } else if (!(b.cashTotal > 0)) {
            h.push('<p class="nbpa-batch-msg">Cash for this batch is ' + money(b.cashTotal) +
                   ', so there is no payment to create.</p>');
        }
        h.push('</div>');

        // table-layout is fixed and the widths are declared here, so every batch
        // table on the page lines up instead of each sizing to its own content.
        h.push('<div class="nbpa-scroll"><table class="nbpa-table">' +
            '<colgroup>' +
            '<col style="width:13%"><col style="width:8%"><col style="width:8%">' +
            '<col style="width:8%"><col style="width:8%"><col style="width:7%">' +
            '<col style="width:7%"><col style="width:7%"><col style="width:7%">' +
            '<col style="width:9%"><col style="width:18%">' +
            '</colgroup>' +
            '<thead><tr>' +
            '<th>Invoice</th><th class="num">Paid</th><th class="num">Fee</th>' +
            '<th class="num">Open</th><th class="num">Applied</th><th class="num">Under paid</th>' +
            '<th class="num">Over paid</th><th class="num">Write-off</th><th class="num">Collect</th>' +
            '<th class="num">Prior overpay</th><th>Notes</th>' +
            '</tr></thead><tbody>');

        b.rows.forEach(function (r) {
            var ok = !r.errors.length;

            // Invoice cell: the number AR knows, the status word, and how it was
            // found when that was not the Invoice # column.
            var shown = r.invoice ? invLabel(r.invoice)
                                  : (r.invoiceRaw || r.referenceRaw || r.cassRaw || '(blank)');
            var via = (r.matchedBy && !r.matchedBy.unique)
                ? '<div>via ' + r.matchedBy.label + ' ' + esc(r[r.matchedBy.raw]) + '</div>' : '';
            var invCell =
                '<div class="nbpa-inv">' +
                (r.invoice ? '<a href="' + invoiceUrl(r.invoice.id) + '" target="_blank">' + esc(shown) + '</a>'
                           : esc(shown)) +
                '</div>' +
                '<div class="nbpa-sub"><span class="nbpa-tag' + (ok ? '' : ' nbpa-tag--bad') + '">' +
                esc(CLASS_WORD[r.klass] || r.klass) + '</span>' + via + '</div>';

            // Notes: errors stop the row; notices are things to look at. The text
            // box starts empty -- anything in it was typed by a person, so nothing
            // generated ends up written to collections notes.
            var notes = '';
            if (!ok) {
                notes = '<div class="nbpa-err">' + r.errors.map(esc).join('<br>') + '</div>';
            } else {
                notes = (r.notices || []).map(function (n) {
                            return '<p class="nbpa-note">' + esc(n) + '</p>';
                        }).join('') +
                        '<input class="nbpa-in" type="text" name="custpage_note_' + r.invoice.id +
                        '" value="" maxlength="300" placeholder="Add a collections note" ' +
                        'aria-label="Collections note for ' + esc(shown) + '">';
            }

            // Under paid is the shortfall left on the invoice, not the clawback
            // credit that used to sit in this position.
            var underPaid = (ok && r.klass === CLASS.SHORT) ? round2(r.openBalance - r.applyAmount) : 0;
            var overPaid  = (ok && r.overageAmount) ? round2(r.overageAmount) : 0;
            var isShort   = underPaid > 0;
            var amount    = isShort ? underPaid : overPaid;

            // Anything outside the threshold has no choice attached -- it simply
            // shows in its own column. Inside the threshold there are two options,
            // and which two depends on direction:
            //   short pay   0.01 - 25.00  -> Under Paid / Write-off (default W)
            //   short pay   above 25.00   -> Under Paid, fixed
            //   overpayment 0.01 - 25.00  -> Over Paid / Collect (default C)
            //   overpayment above 25.00   -> Over Paid, fixed
            var choosable  = ok && r.invoice && amount > 0 && amount <= WRITEOFF_THRESHOLD;
            var dispName   = choosable ? 'custpage_disp_' + r.invoice.id : '';
            var defaultVal = isShort ? 'W' : 'C';

            function dispCell(value, label) {
                return '<label class="nbpa-radio" title="' + label + '">' +
                       '<input type="radio" name="' + dispName + '" value="' + value + '"' +
                       (value === defaultVal ? ' checked' : '') + ' aria-label="' + label + ' ' +
                       money(amount) + '"> ' + money(amount) + '</label>';
            }

            // The CSV value is the default; AR can override it. Editing the fee
            // changes the cash on the payment and what posts to 6875, but never
            // the amount applied to the invoice.
            var feeCell = (ok && r.invoice)
                ? '<input class="nbpa-in num" type="text" name="custpage_fee_' + r.invoice.id + '" value="' +
                  esc(r.feeAmt ? money(r.feeAmt) : '') + '" maxlength="12" inputmode="decimal" ' +
                  'aria-label="Fee for ' + esc(shown) + '">'
                : (r.feeAmt ? money(r.feeAmt) : '');

            // Only a clawback row carries a credit box. Everything else gets an
            // empty cell -- there is no previous overpayment in play.
            var creditCell = '';
            if (ok && r.invoice && r.klass === CLASS.CLAWBACK) {
                creditCell =
                    '<input class="nbpa-in num" type="text" name="custpage_credit_' + r.invoice.id + '" value="' +
                    esc(money(r.creditAmount || 0)) + '" maxlength="12" inputmode="decimal" ' +
                    'aria-label="Prior overpayment to apply for ' + esc(shown) + '">' +
                    '<div class="nbpa-cap">max ' + money(r.maxCredit || 0) + (r.capped ? ' (capped)' : '') +
                    '</div>';
            }

            h.push('<tr>' +
                '<td>' + invCell + '</td>' +
                '<td class="num">' + (r.paidAmt === null ? '&ndash;' : money(r.paidAmt)) + '</td>' +
                '<td class="num">' + feeCell + '</td>' +
                '<td class="num">' + (r.openBalance ? money(r.openBalance) : '') + '</td>' +
                '<td class="num">' + (r.applyAmount ? money(r.applyAmount) : '') + '</td>' +
                '<td class="num">' + (isShort ? (choosable ? dispCell('U', 'Leave under paid') : money(underPaid)) : '') + '</td>' +
                '<td class="num">' + (!isShort && overPaid ? (choosable ? dispCell('O', 'Leave over paid') : money(overPaid)) : '') + '</td>' +
                '<td class="num">' + (choosable && isShort ? dispCell('W', 'Write off') : '') + '</td>' +
                '<td class="num">' + (choosable && !isShort ? dispCell('C', 'Collect') : '') + '</td>' +
                '<td class="num">' + creditCell + '</td>' +
                '<td>' + notes + '</td>' +
                '</tr>');
        });

        h.push('</tbody></table></div></section>');
        return h.join('');
    }

    function renderReview(context, batches, rows, fileName, warnings, payloadFileId) {
        var ok  = batches.filter(function (b) { return b.committable; });
        var bad = batches.filter(function (b) { return !b.committable; });
        var cash = ok.reduce(function (s, b) { return round2(s + b.cashTotal); }, 0);
        var errorRows = rows.filter(function (r) { return r.klass === CLASS.ERROR; }).length;

        var body = [];

        if (warnings.length) {
            body.push('<div class="nbpa-alert" role="alert"><p class="nbpa-alert-title">Lookup not fully available</p>' +
                      '<ul>' + warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') +
                      '</ul></div>');
        }

        body.push('<div class="nbpa-stats">' +
            '<div class="nbpa-stat"><div class="nbpa-stat-label">Deposits total</div>' +
                '<div class="nbpa-stat-value">$' + money(cash) + '</div></div>' +
            '<div class="nbpa-stat"><div class="nbpa-stat-label">Payments ready</div>' +
                '<div class="nbpa-stat-value">' + ok.length + '</div></div>' +
            '<div class="nbpa-stat"><div class="nbpa-stat-label">Batches blocked</div>' +
                '<div class="nbpa-stat-value">' + bad.length + '</div></div>' +
            '<div class="nbpa-stat"><div class="nbpa-stat-label">Rows needing attention</div>' +
                '<div class="nbpa-stat-value">' + errorRows + ' of ' + rows.length + '</div></div>' +
            '</div>');

        // Rows typed on the Enter manually tab: talk about entries, not a file,
        // and send people back to the grid (their rows are still there).
        var manual  = fileName === MANUAL_SOURCE;
        var backUrl = selfUrl(manual ? { tab: 'manual' } : {});

        if (bad.length && ok.length) {
            body.push('<div class="nbpa-info"><strong>Creating payments is per batch.</strong> ' +
                      'You can create the ready ones now and fix the blocked ones ' +
                      (manual ? 'afterwards' : 'in the file later') + '. ' +
                      'One bad row does not hold up the others.</div>');
        }

        batches.forEach(function (b) { body.push(renderBatch(b)); });

        if (ok.length) {
            body.push('<div class="nbpa-bar">' +
                '<button type="button" class="nbpa-btn nbpa-btn--primary" data-busy="Submitting\u2026" ' +
                'onclick="nbpaSubmit(this)">Create ' + ok.length + ' payment' + (ok.length === 1 ? '' : 's') +
                '</button>' +
                '<span class="nbpa-bar-total">Deposits total<b>$' + money(cash) + '</b></span>' +
                '<a class="nbpa-btn nbpa-btn--ghost" href="' + backUrl + '">' +
                (manual ? 'Back to manual entry' : 'Start over') + '</a>' +
                '</div>');
        } else {
            body.push(manual
                ? alertBox('Nothing can be created from these entries',
                           'Go back to manual entry, fix the rows flagged above, and look them up again. ' +
                           'Your rows are still there.')
                : alertBox('Nothing can be created from this file',
                           'Fix the rows flagged above and drop the corrected file again.'));
            body.push('<div class="nbpa-actions"><a class="nbpa-btn nbpa-btn--secondary" href="' + backUrl + '">' +
                      (manual ? 'Back to manual entry' : 'Upload a corrected file') + '</a></div>');
        }

        writeHtml(context, page({
            title: 'Review and create payments',
            lead:  esc(fileName) + ' &middot; ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') +
                   ' &middot; ' + batches.length + ' batch' + (batches.length === 1 ? '' : 'es'),
            body:  body.join('')
        }), { custpage_action: 'commit', custpage_payload: payloadFileId });
    }

    // --------------------------------------------------------------------
    // Payload for the Map/Reduce
    // --------------------------------------------------------------------

    function toPayload(batches, fileName) {
        return {
            source:    fileName,
            createdBy: runtime.getCurrentUser().id,
            createdAt: new Date().toISOString(),
            batches: batches.filter(function (b) { return b.committable; }).map(function (b, i) {
                // The review screen names the description box after the batch's
                // position here, so applyDispositions can find it again.
                b.memoParam = 'custpage_memo_' + i;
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
                    memo:        b.memo,
                    autoMemo:    b.autoMemo,
                    memoParam:   b.memoParam,
                    lines: b.rows.map(function (r) {
                        return {
                            klass:           r.klass,
                            lineNo:          r.lineNo,
                            invoiceId:       r.invoice.id,
                            invoiceTranId:   r.invoice.tranid,
                            matchedBy:       r.matchedBy ? r.matchedBy.id : null,
                            invoiceRaw:      r.invoiceRaw,
                            referenceRaw:    r.referenceRaw,
                            cassRaw:         r.cassRaw,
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
    function renderStatus(context, payloadId) {
        var payload;
        try {
            payload = JSON.parse(file.load({ id: payloadId }).getContents());
        } catch (e) {
            writeHtml(context, page({
                title: 'Result unavailable',
                body:  alertBox('We could not read the saved batch file',
                                'File ' + payloadId + ' did not load. Check the Map/Reduce status page directly.') +
                       '<div class="nbpa-actions"><a class="nbpa-btn nbpa-btn--secondary" href="' + selfUrl({}) +
                       '">Apply another remittance</a></div>'
            }));
            return;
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
        var title, lead;

        if (done === wanted.length) {
            title = 'Done.';
            lead  = done + ' payment' + (done === 1 ? '' : 's') + ' created. Open each one below to check it.';
        } else if (done === 0) {
            title = 'Still working.';
            lead  = 'None of the ' + wanted.length + ' payment' + (wanted.length === 1 ? ' has' : 's have') +
                    ' appeared yet. That is normal for the first minute or so. Check again shortly.';
        } else {
            title = 'Partly done.';
            lead  = done + ' of ' + wanted.length + ' payments created so far. Check again in a moment. ' +
                    'If the count stops moving, open the Map/Reduce status page.';
        }

        var body = [];
        if (wanted.length) {
            body.push('<div class="nbpa-scroll"><table class="nbpa-table" style="min-width:640px">' +
                      '<colgroup><col style="width:22%"><col style="width:38%">' +
                      '<col style="width:15%"><col style="width:25%"></colgroup>' +
                      '<thead><tr><th>Customer</th><th>Batch</th><th class="num">Cash</th>' +
                      '<th>Payment</th></tr></thead><tbody>');
            batches.forEach(function (b) {
                var p = found[b.externalId];
                body.push('<tr>' +
                    '<td class="nbpa-inv">' + esc(b.billto) + '</td>' +
                    '<td>' + esc(b.externalId) + '</td>' +
                    '<td class="num">' + money(b.cashTotal) + '</td>' +
                    '<td>' + (p
                        ? '<a href="' + paymentUrl(p.id) + '" target="_blank">' + esc(p.tranid) + '</a>'
                        : '<span class="nbpa-tag">Pending</span>') +
                    '</td></tr>');
            });
            body.push('</tbody></table></div>');
        }

        body.push('<div class="nbpa-actions">' +
                  (done === wanted.length ? '' :
                   '<a class="nbpa-btn nbpa-btn--primary" href="' +
                   selfUrl({ action: 'status', payload: payloadId }) + '">Check again</a>') +
                  '<a class="nbpa-btn nbpa-btn--' + (done === wanted.length ? 'primary' : 'secondary') +
                  '" href="' + selfUrl({}) + '">Apply another remittance</a></div>');

        writeHtml(context, page({ title: title, lead: esc(lead), body: body.join('') }));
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
            // Description typed on the review screen becomes the payment memo.
            // Cleared to nothing, it falls back to the generated memo so the
            // payment can still be found.
            var m = b.memoParam ? params[b.memoParam] : undefined;
            if (typeof m === 'string') {
                m = m.replace(/\s+/g, ' ').trim().substring(0, MEMO_MAX);
                b.memo = m || b.autoMemo || b.memo;
            }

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

    /**
     * What to tell AR when the Map/Reduce will not queue. Nothing has been
     * written to the ledger at this point -- only the payload file -- so every
     * branch can say so plainly.
     *
     * A permission error means the role running this Suitelet may not start
     * scripts. The fix is on the Suitelet's deployment (Execute As Role), not
     * in this code; see the README.
     */
    function queueErrorMessage(e) {
        var name = String(e.name || ''), msg = String(e.message || '');

        if (name === 'INSUFFICIENT_PERMISSION' || /permission/i.test(msg)) {
            return 'Your NetSuite role is not allowed to start the job that creates the payments, ' +
                   'so nothing was created. A NetSuite administrator needs to set "Execute As Role" ' +
                   'on this page\'s script deployment. Once that is done, drop the file again.';
        }
        if (/ALREADY_RUNNING|NO_DEPLOYMENTS_AVAILABLE|FAILED_TO_SUBMIT_JOB/i.test(name) ||
            /already (running|queued|in progress)/i.test(msg)) {
            return 'The job that creates payments is already running from another submission, ' +
                   'so nothing new was created. Wait a few minutes and drop the file again. ' +
                   'Any batch that was already created is skipped, never duplicated.';
        }
        return 'We could not start the job that creates the payments (' + msg + '), so nothing ' +
               'was created. Drop the file again to retry. If it keeps happening, send this ' +
               'message to your NetSuite administrator.';
    }

    // --------------------------------------------------------------------
    // Request handling
    // --------------------------------------------------------------------

    function onRequest(context) {
        var params = context.request.parameters;

        if (context.request.method === 'GET') {
            if (params.action === 'suggest') {
                writeSuggestions(context, params);
                return;
            }
            if (params.action === 'status' && params.payload) {
                renderStatus(context, params.payload);
                return;
            }
            renderUpload(context, null, null, params.tab);
            return;
        }

        var action = params.custpage_action || 'analyze';

        // ---- Commit: queue the Map/Reduce -------------------------------
        if (action === 'commit') {
            var payloadId = params.custpage_payload;

            // The payload was written during analyse, before AR saw the screen.
            // Merge in whatever they chose and write a final payload, so the file
            // the Map/Reduce reads is the one that matches what was on screen.
            try {
                payloadId = applyDispositions(payloadId, params);
            } catch (e) {
                renderUpload(context, 'Nothing was submitted',
                    'We could not save your choices: ' + e.message + '. Drop the file again to start over.');
                return;
            }

            var mrTask = task.create({ taskType: task.TaskType.MAP_REDUCE });
            mrTask.scriptId     = MR_SCRIPT_ID;
            mrTask.deploymentId = MR_DEPLOY_ID;
            mrTask.params = {
                custscript_remmr_payload: payloadId
            };

            try {
                mrTask.submit();
            } catch (e) {
                var who = runtime.getCurrentUser();
                log.error({
                    title: 'Could not queue the Map/Reduce',
                    details: e.name + ': ' + e.message + ' | user ' + who.id + ', role ' + who.roleId +
                             ' | final payload file ' + payloadId + ' (nothing was created)'
                });
                renderUpload(context, 'The payments were not created',
                             queueErrorMessage(e) + ' (NetSuite ran this attempt as role "' +
                             (who.roleId || who.role) + '".)');
                return;
            }

            writeHtml(context, page({
                title: 'Submitted.',
                clearDraft: true,
                lead:  'We are creating the payments now. It usually takes a minute or two.',
                body:  '<div class="nbpa-actions">' +
                       '<a class="nbpa-btn nbpa-btn--primary" href="' +
                       selfUrl({ action: 'status', payload: payloadId }) + '">See the result</a>' +
                       '<a class="nbpa-btn nbpa-btn--secondary" href="' + selfUrl({}) +
                       '">Apply another remittance</a></div>'
            }));
            return;
        }

        // ---- Analyze ----------------------------------------------------
        // The browser posts the file as text. A NetSuite file field is still
        // honoured if one is ever posted, so an old bookmarked form keeps working.
        var uploaded = context.request.files ? context.request.files.custpage_file : null;
        var text     = uploaded ? uploaded.getContents() : (params.custpage_csvtext || '');
        var fileName = uploaded ? uploaded.name : (params.custpage_csvname || 'remittance.csv');

        if (!text) {
            renderUpload(context, 'No file received', 'Drop a remittance CSV and try again.');
            return;
        }
        if (text.length > MAX_CSV_BYTES) {
            renderUpload(context, 'That file is too large',
                         'A remittance CSV is a few KB. Check you picked the right file.');
            return;
        }

        var rows, batches, payloadFileId, warnings = [];
        try {
            rows = readCsv(text);
            if (!rows.length) throw new Error('No data rows found below the header.');

            rows    = classify(rows, warnings);
            batches = buildBatches(rows);

            var pf = file.create({
                name:     'remittance-resolved-' + new Date().getTime() + '.json',
                fileType: file.Type.JSON,
                contents: JSON.stringify(toPayload(batches, fileName)),
                folder:   folderId()
            });
            payloadFileId = pf.save();

        } catch (e) {
            log.error({ title: 'Analysis failed', details: e.name + ': ' + e.message });
            renderUpload(context,
                         fileName === MANUAL_SOURCE ? 'We could not read your entries' : 'We could not read ' + fileName,
                         e.message, fileName === MANUAL_SOURCE ? 'manual' : null);
            return;
        }

        renderReview(context, batches, rows, fileName, warnings, payloadFileId);
    }

    return { onRequest: onRequest };
});
