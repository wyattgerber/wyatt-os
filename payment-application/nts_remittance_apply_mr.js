/**
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 *
 * nts_remittance_apply_mr.js
 *
 * Commit stage for the Remittance Payment Apply Suitelet.
 *
 * Reads the resolved-batch JSON the Suitelet wrote to the File Cabinet and
 * creates one Customer Payment per batch:
 *
 *   header amount = sum of all PaidAmt on the batch (positives less negatives)
 *   apply  lines  = positive rows, capped at the invoice's live open balance
 *   credit lines  = negative rows, drawing on the payment that holds the
 *                   previously recorded overpayment
 *
 * Then it stamps the overpay fields on invoices that were overpaid, and
 * decrements them on invoices whose overpayment was clawed back.
 *
 * WHY A MAP/REDUCE
 * The Suitelet has 1,000 governance units and a payment costs 40-60 to create.
 * A Map/Reduce gets a fresh budget per key and yields when it runs low, so a
 * 50-batch file completes instead of dying halfway with some payments created.
 *
 * IDEMPOTENCY
 * The batch externalId (REMIT-<BILLTO>-<yyyyMMdd>-<seq>) is checked before every
 * create. Re-running the same file is a no-op. Never remove that check -- it is
 * the only thing standing between a double-click and a duplicate payment.
 *
 * NO EMAIL
 * This script sends nothing. The run summary, per-batch outcomes and anything
 * needing attention are written to the Execution Log at Audit and Error level.
 * That means a failure is only visible to someone who goes and looks -- so the
 * deployment's Log Level must stay at Audit, and whoever submits a batch is
 * expected to confirm the result rather than submit and walk away.
 *
 * CREDIT SUBLIST -- VERIFIED
 * The 'credit' sublist DOES accept writes on this account, for credit memos.
 * Confirmed in sandbox 24 Sep 2026: batch REMIT-CHRTAY-20260915-A cleared a
 * 100.00 invoice with 98.00 cash plus a 2.00 fee credit memo, which the script
 * created and applied. Auto-apply was off on that credit memo, so nothing else
 * could have applied it.
 *
 * Do not read that result back off the saved payment. A consumed credit memo
 * disappears from the payment's credit sublist, so it reads 0.00 on a run that
 * worked. See verifyPayment.
 *
 * STILL UNVERIFIED
 * Whether a customer PAYMENT can serve as a credit source -- the clawback path,
 * which puts another payment's internal id on the credit sublist. Unapplied cash
 * on a customer payment may not appear there at all, in which case setSublist
 * finds no line, createPayment throws before save, and the batch comes back
 * FAILED rather than NEEDS_ATTENTION. Untested as of 24 Sep 2026.
 *
 * RETENTION PATH (SMALL OVERPAYMENTS MARKED COLLECT)
 * Retained overages are raised as an invoice against the 'COL' item (income
 * account 4000), kept separate from short-pay write-offs (7400). The item must
 * be active, mapped to NTS, and the only active item named 'COL' in each
 * account. Not yet verified in sandbox -- run a small Collect overpayment and
 * confirm the retention invoice posts to 4000 on NTS, the payment finishes fully
 * applied, and verifyPayment reports no mismatch before relying on it.
 */
define(['N/file', 'N/record', 'N/runtime', 'N/query', 'N/format'],
function (file, record, runtime, query, format) {

    // Written by the Suitelet on every queue via task.create. It is never set by
    // hand on the deployment record and will always look empty in the UI -- that
    // is correct, not a sign the handoff failed.
    var PARAM = {
        payload: 'custscript_remmr_payload'   // File Cabinet id of the resolved JSON
    };

    var FLD_OVERPAY_AMT = 'custbody_wyt_overpaid_amount';
    var FLD_OVERPAY_PMT = 'custbody_wyt_overpay_payment';

    // Set from the collect / write-off choice AR made on the review screen.
    // Collect ticks it, which is what keeps the small balance write-off script
    // from clearing a residual someone is actively chasing.
    var FLD_WRITEOFF_EXCLUDE = 'custbody_wyt_writeoff_exclude';

    // Existing collections field, shared with the collections workflow.
    var FLD_COLLECTIONS_NOTES = 'custbody_collections_notes';

    // Item names, resolved to internal ids at runtime so the same file runs in
    // sandbox and production unchanged. Both must be named exactly as below in
    // each account; a miss stops the batch with a readable error rather than
    // posting to whatever item happens to hold that id.

    // Small overpayments marked Collect are retained rather than held for the
    // customer. They post through the Collect item (account 4000), separate from
    // write-offs (7400), so a retained over and a written-off under no longer
    // net against each other.
    var RETAIN_ITEM_NAME = 'COL';

    // Fee the customer withheld from the remittance. Posts through a credit memo
    // against this item (account 6875 QUICK PAYMENT FEES) applied to the same
    // invoice, so the invoice clears for the full gross while the cash received
    // is short by the fee.
    var FEE_ITEM_NAME = 'Quick Pay Fee';

    var _ids = {};

    function resolveItemId(name) {
        if (_ids[name] !== undefined) return _ids[name];

        var rows = query.runSuiteQL({
            query: "SELECT i.id FROM item i WHERE UPPER(i.itemid) = '" +
                   String(name).toUpperCase().replace(/'/g, "''") + "' " +
                   "AND NVL(i.isinactive, 'F') = 'F'"
        }).asMappedResults();

        if (!rows.length) {
            throw new Error('Item "' + name + '" was not found in this account. ' +
                            'It must exist and be named exactly that.');
        }
        if (rows.length > 1) {
            throw new Error('More than one active item is named "' + name +
                            '". Names must be unique for the script to resolve them.');
        }
        _ids[name] = rows[0].id;
        return _ids[name];
    }

    // Must match WRITEOFF_THRESHOLD in nts_remittance_apply_sl.js. Above this an
    // overpayment stays unapplied and is recovered through the clawback path.
    var RETAIN_THRESHOLD = 25;

    function isRetained(l) {
        return l.disposition === 'C' &&
               l.overageAmount > 0 &&
               round2(l.overageAmount) <= RETAIN_THRESHOLD;
    }

    // --------------------------------------------------------------------
    // Helpers
    // --------------------------------------------------------------------

    function param(key, dflt) {
        var v = runtime.getCurrentScript().getParameter({ name: PARAM[key] });
        return (v === null || v === '' || typeof v === 'undefined') ? dflt : v;
    }

    function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

    function money(n) { return (round2(n) < 0 ? '-' : '') + Math.abs(round2(n)).toFixed(2); }

    function externalIdExists(extId) {
        var sql = "SELECT t.id, t.tranid FROM transaction t WHERE t.externalid = '" +
                  String(extId).replace(/'/g, "''") + "'";
        var rows = query.runSuiteQL({ query: sql }).asMappedResults();
        return rows.length ? rows[0] : null;
    }

    // --------------------------------------------------------------------
    // getInputData -- one entry per batch
    // --------------------------------------------------------------------

    function getInputData() {
        var payloadId = param('payload', null);

        // Guards the Save & Execute case: someone opens the deployment and runs
        // it directly, with no payload handed over. Exit clean rather than throw.
        if (!payloadId) {
            log.audit({
                title: 'Nothing to do',
                details: 'No payload file id supplied. This script only runs when queued ' +
                         'by the Remittance Payment Apply Suitelet.'
            });
            return [];
        }

        var payload;
        try {
            payload = JSON.parse(file.load({ id: payloadId }).getContents());
        } catch (e) {
            log.error({
                title: 'Aborting',
                details: 'Could not read payload file ' + payloadId + ': ' + e.message
            });
            return [];
        }

        var batches = payload.batches || [];

        log.audit({
            title: 'Run parameters',
            details: 'payload=' + payloadId + ' source=' + payload.source +
                     ' batches=' + batches.length + ' -- LIVE'
        });

        if (!batches.length) {
            log.audit({ title: 'Nothing to do', details: 'Payload contained no committable batches.' });
            return [];
        }

        return batches;
    }

    // --------------------------------------------------------------------
    // map -- one batch, one payment
    // --------------------------------------------------------------------

    function map(context) {
        var b;
        try {
            b = JSON.parse(context.value);
        } catch (e) {
            log.error({ title: 'Bad batch payload', details: context.value });
            return;
        }

        var out = {
            externalId: b.externalId,
            billto:     b.billto,
            cash:       b.cashTotal,
            applied:    b.appliedTotal,
            credits:    b.creditTotal,
            residual:   b.residual,
            status:     '',
            detail:     '',
            paymentId:  '',
            stamped:    0
        };

        try {
            // ---- idempotency --------------------------------------------
            var existing = externalIdExists(b.externalId);
            if (existing) {
                out.status = 'SKIPPED';
                out.detail = 'externalId already exists as transaction ' +
                             existing.tranid + ' (' + existing.id + ')';
                context.write({ key: out.status, value: JSON.stringify(out) });
                return;
            }

            // ---- create the payment -------------------------------------
            var pmtId = createPayment(b, out);
            out.paymentId = pmtId;

            // ---- stamp / decrement the overpay fields -------------------
            out.stamped = applyStamps(b, pmtId);

            out.status = 'CREATED';
            out.detail = 'Payment ' + pmtId + ': ' + money(b.cashTotal) + ' cash, ' +
                         (b.feeTotal ? money(b.feeTotal) + ' fees, ' : '') +
                         money(b.creditTotal) + ' credits, ' + money(b.appliedTotal) + ' applied' +
                         (b.residual > 0 ? ', ' + money(b.residual) + ' unapplied' : '') +
                         (out.stamped ? ', ' + out.stamped + ' invoice field update(s)' : '');

        } catch (e) {
            out.status = 'FAILED';
            out.detail = e.name + ': ' + e.message;
            log.error({ title: 'Batch failed: ' + b.externalId, details: out.detail });
        }

        context.write({ key: out.status || 'UNKNOWN', value: JSON.stringify(out) });
    }

    /**
     * Transform from the customer so NetSuite populates the apply and credit
     * sublists with everything currently open for that customer. Building the
     * payment from scratch does not populate them reliably.
     */
    /**
     * For each small overpayment marked Collect, raise a one-line invoice for the
     * overage against the Collect item (COL, account 4000). It has to exist BEFORE
     * the payment is transformed from the customer, or it will not appear on the
     * apply sublist.
     *
     * externalId keyed off the batch and the source invoice, so a re-run finds
     * the existing one instead of raising a second.
     */
    function createRetentionInvoices(b) {
        var out = [];

        b.lines.forEach(function (l) {
            if (!isRetained(l)) return;

            var extId = b.externalId + '-RET-' + l.invoiceId;
            var amount = round2(l.overageAmount);

            var existing = externalIdExists(extId);
            if (existing) {
                out.push({ invoiceId: existing.id, amount: amount, sourceId: l.invoiceId });
                log.audit({
                    title: 'Retention invoice already exists',
                    details: extId + ' -> ' + existing.tranid + '. Reusing it.'
                });
                return;
            }

            var inv = record.create({ type: record.Type.INVOICE, isDynamic: true });
            inv.setValue({ fieldId: 'entity', value: b.customerId });
            inv.setValue({ fieldId: 'externalid', value: extId });
            inv.setValue({
                fieldId: 'memo',
                value: 'Retained overpayment on ' + l.invoiceTranId + ' (' + money(amount) + ')'
            });

            if (b.payDateSql) {
                try {
                    inv.setValue({
                        fieldId: 'trandate',
                        value: format.parse({ value: b.payDateSql, type: format.Type.DATE })
                    });
                } catch (e) {
                    log.debug({ title: 'Retention invoice date', details: e.message });
                }
            }

            inv.selectNewLine({ sublistId: 'item' });
            inv.setCurrentSublistValue({ sublistId: 'item', fieldId: 'item', value: resolveItemId(RETAIN_ITEM_NAME) });
            inv.setCurrentSublistValue({ sublistId: 'item', fieldId: 'quantity', value: 1 });
            inv.setCurrentSublistValue({ sublistId: 'item', fieldId: 'rate', value: amount });
            inv.commitLine({ sublistId: 'item' });

            var newId = inv.save();
            out.push({ invoiceId: newId, amount: amount, sourceId: l.invoiceId });

            log.audit({
                title: 'Retained overpayment',
                details: money(amount) + ' from invoice ' + l.invoiceTranId +
                         ' raised as invoice ' + newId + ' (item ' + resolveItemId(RETAIN_ITEM_NAME) + ').'
            });
        });

        return out;
    }

    /**
     * One credit memo per fee line, against the fee item, for the amount the
     * customer withheld. Like the retention invoices these must exist BEFORE the
     * payment is transformed, so they appear on the credit sublist and can be
     * applied to the invoice alongside the cash.
     *
     * Net effect per line: invoice relieved by the full gross PaidAmt, cash short
     * by the fee, fee sitting in 6875.
     */
    function createFeeCredits(b) {
        var out = [];

        b.lines.forEach(function (l) {
            var fee = round2(l.feeAmount || 0);
            if (fee <= 0) return;

            var extId = b.externalId + '-FEE-' + l.invoiceId;

            var existing = externalIdExists(extId);
            if (existing) {
                out.push({ creditId: existing.id, amount: fee, sourceId: l.invoiceId });
                log.audit({
                    title: 'Fee credit memo already exists',
                    details: extId + ' -> ' + existing.tranid + '. Reusing it.'
                });
                return;
            }

            var cm = record.create({ type: record.Type.CREDIT_MEMO, isDynamic: true });
            cm.setValue({ fieldId: 'entity', value: b.customerId });
            cm.setValue({ fieldId: 'externalid', value: extId });
            cm.setValue({
                fieldId: 'memo',
                value: 'Payment fee withheld on ' + l.invoiceTranId + ' (' + money(fee) + ')'
            });

            if (b.payDateSql) {
                try {
                    cm.setValue({
                        fieldId: 'trandate',
                        value: format.parse({ value: b.payDateSql, type: format.Type.DATE })
                    });
                } catch (e) {
                    log.debug({ title: 'Fee credit memo date', details: e.message });
                }
            }

            cm.selectNewLine({ sublistId: 'item' });
            cm.setCurrentSublistValue({ sublistId: 'item', fieldId: 'item', value: resolveItemId(FEE_ITEM_NAME) });
            cm.setCurrentSublistValue({ sublistId: 'item', fieldId: 'quantity', value: 1 });
            cm.setCurrentSublistValue({ sublistId: 'item', fieldId: 'rate', value: fee });
            cm.commitLine({ sublistId: 'item' });

            var cmId = cm.save();
            out.push({ creditId: cmId, amount: fee, sourceId: l.invoiceId });

            log.audit({
                title: 'Payment fee recorded',
                details: money(fee) + ' withheld against invoice ' + l.invoiceTranId +
                         ' raised as credit memo ' + cmId + ' (item ' + resolveItemId(FEE_ITEM_NAME) + ').'
            });
        });

        return out;
    }

    function createPayment(b, out) {
        // Both of these must happen first -- the transform below only picks up
        // invoices and credits that already exist.
        var retained = createRetentionInvoices(b);
        var retainedTotal = retained.reduce(function (s, r) { return round2(s + r.amount); }, 0);

        var fees = createFeeCredits(b);
        var feeTotal = fees.reduce(function (s, f) { return round2(s + f.amount); }, 0);

        var pmt = record.transform({
            fromType: record.Type.CUSTOMER,
            fromId:   b.customerId,
            toType:   record.Type.CUSTOMER_PAYMENT,
            isDynamic: true
        });

        pmt.setValue({ fieldId: 'externalid', value: b.externalId });
        pmt.setValue({ fieldId: 'payment',    value: round2(b.cashTotal) });
        pmt.setValue({ fieldId: 'memo',       value: b.memo });

        if (b.payDateSql) {
            try {
                pmt.setValue({
                    fieldId: 'trandate',
                    value: format.parse({ value: b.payDateSql, type: format.Type.DATE })
                });
            } catch (e) {
                log.debug({ title: 'Could not set trandate', details: b.payDateSql + ': ' + e.message });
            }
        }

        // ---- clear anything NetSuite auto-selected -----------------------
        // A transform can pre-tick lines. Untick everything first so only the
        // remittance decides what gets paid.
        clearSublist(pmt, 'apply');
        clearSublist(pmt, 'credit');

        // ---- apply lines -------------------------------------------------
        var wantApply = {};
        var wantCredit = {};
        b.lines.forEach(function (l) {
            if (l.applyAmount > 0)  wantApply[String(l.invoiceId)] = round2(l.applyAmount);
            if (l.creditAmount > 0) {
                var k = String(l.creditPaymentId);
                wantCredit[k] = round2((wantCredit[k] || 0) + l.creditAmount);
            }
        });

        // The retained overage is applied to its own invoice, so the payment
        // finishes fully applied instead of leaving unapplied cash behind.
        retained.forEach(function (r) {
            wantApply[String(r.invoiceId)] = r.amount;
        });

        // Fee credit memos make up the difference between the cash received and
        // the gross applied to the invoices.
        fees.forEach(function (f) {
            wantCredit[String(f.creditId)] = round2((wantCredit[String(f.creditId)] || 0) + f.amount);
        });

        var appliedOk = setSublist(pmt, 'apply', wantApply);
        var creditOk  = setSublist(pmt, 'credit', wantCredit);

        var missingApply = Object.keys(wantApply).filter(function (k) { return !appliedOk[k]; });
        if (missingApply.length) {
            throw new Error('Invoice(s) not available on the apply sublist: ' + missingApply.join(', ') +
                            '. Usual cause: the invoice closed or was paid between review and commit.');
        }

        var missingCredit = Object.keys(wantCredit).filter(function (k) { return !creditOk[k]; });
        if (missingCredit.length) {
            throw new Error('Credit(s) not available on the credit sublist: ' + missingCredit.join(', ') +
                            '. The unapplied balance may have been consumed since review.');
        }

        var pmtId = pmt.save();

        // ---- reconcile what actually posted ------------------------------
        // Checks outcomes -- invoice balances and credit consumption -- rather
        // than the saved payment's sublists. See verifyPayment for why.
        verifyPayment(pmtId, b, out, retained, fees);

        return pmtId;
    }

    function clearSublist(rec, sublistId) {
        var n = rec.getLineCount({ sublistId: sublistId });
        if (n < 0) return;
        for (var i = 0; i < n; i++) {
            var on = rec.getSublistValue({ sublistId: sublistId, fieldId: 'apply', line: i });
            if (on === true || on === 'T') {
                rec.selectLine({ sublistId: sublistId, line: i });
                rec.setCurrentSublistValue({ sublistId: sublistId, fieldId: 'apply', value: false });
                rec.commitLine({ sublistId: sublistId });
            }
        }
    }

    function setSublist(rec, sublistId, wanted) {
        var hit = {};
        var n = rec.getLineCount({ sublistId: sublistId });
        if (n < 0) return hit;

        for (var i = 0; i < n; i++) {
            var doc = String(rec.getSublistValue({ sublistId: sublistId, fieldId: 'doc', line: i }));
            if (!Object.prototype.hasOwnProperty.call(wanted, doc)) continue;

            rec.selectLine({ sublistId: sublistId, line: i });
            rec.setCurrentSublistValue({ sublistId: sublistId, fieldId: 'apply',  value: true });
            rec.setCurrentSublistValue({ sublistId: sublistId, fieldId: 'amount', value: wanted[doc] });
            rec.commitLine({ sublistId: sublistId });
            hit[doc] = true;
        }
        return hit;
    }

    /**
     * Confirm the batch landed, by checking OUTCOMES rather than the saved
     * payment's sublists.
     *
     * WHY NOT READ THE SUBLISTS BACK
     * The original version of this function summed the ticked apply and credit
     * lines on the reloaded payment. Both halves of that comparison were wrong,
     * and it reported NEEDS_ATTENTION on a batch that had posted perfectly
     * (CHRTAY 9/15/2026, PYMT10 -- sandbox, 24 Sep 2026):
     *
     *   1. Applied. NetSuite nets an applied credit off the invoice's amount due,
     *      so a 100.00 invoice paid with 98.00 cash and a 2.00 fee credit shows an
     *      apply line of 98.00, not 100.00. The expected figure was the gross.
     *
     *   2. Credits. A fully consumed credit memo stops appearing on the saved
     *      payment's credit sublist altogether. Reading it back returns 0.00 on a
     *      SUCCESSFUL run -- confirmed in both SuiteScript and REST. No arithmetic
     *      fixes this; the payment is simply not a place the answer can be seen.
     *
     * The old error text asserted that credits reading zero meant the credit
     * sublist was rejecting writes. That is false on this account: the sublist
     * accepts writes, which is precisely why the credit memo was consumed and
     * therefore invisible. The message has been removed rather than reworded --
     * it pointed the reader at the wrong conclusion.
     *
     * What is checked instead:
     *   - every invoice the batch applied to has the balance it should
     *   - every retention invoice raised is fully paid
     *   - every fee credit memo is fully consumed
     *   - every clawback source payment has been drawn down as intended
     *
     * These fail loudly in the case that actually matters -- an invoice left short
     * because a credit did not apply -- and are indifferent to how NetSuite
     * chooses to distribute credit across apply lines.
     */
    function verifyPayment(pmtId, b, out, retained, fees) {
        var problems = [];

        try {
            // ---- invoice balances ---------------------------------------
            // Expected remaining is measured against the open balance recorded at
            // review. If that drifted between review and commit the difference
            // shows up here, which is the intended behaviour.
            var expectedById = {};
            var missingBalance = 0;

            b.lines.forEach(function (l) {
                if (!(l.applyAmount > 0)) return;          // clawback rows carry no balance
                // openBalance arrives from the review stage. A payload written by an
                // older Suitelet does not carry it, and treating that absence as zero
                // produces a negative expectation and a mismatch on a correct batch.
                // Skip the line and report the version gap instead of inventing a figure.
                if (!(l.openBalance > 0)) { missingBalance++; return; }
                expectedById[String(l.invoiceId)] = {
                    label:    l.invoiceTranId || l.invoiceId,
                    expected: round2(l.openBalance - l.applyAmount)
                };
            });

            if (missingBalance) {
                log.audit({
                    title: 'Balance check skipped',
                    details: missingBalance + ' line(s) carried no open balance. The Suitelet ' +
                             'that wrote this payload predates the openBalance field -- redeploy it ' +
                             'to restore invoice balance verification. Credit checks still ran.'
                });
            }

            (retained || []).forEach(function (r) {
                expectedById[String(r.invoiceId)] = {
                    label:    'retention invoice ' + r.invoiceId,
                    expected: 0
                };
            });

            var invoiceIds = Object.keys(expectedById);
            if (invoiceIds.length) {
                var rows = query.runSuiteQL({
                    query: "SELECT t.id, NVL(t.foreignamountunpaid, 0) AS remaining " +
                           "FROM transaction t WHERE t.id IN (" + invoiceIds.join(',') + ")"
                }).asMappedResults();

                var seen = {};
                rows.forEach(function (r) {
                    var key = String(r.id);
                    seen[key] = true;
                    var want = expectedById[key];
                    var got  = round2(r.remaining);
                    if (got !== want.expected) {
                        problems.push(want.label + ' has ' + money(got) +
                                      ' remaining, expected ' + money(want.expected));
                    }
                });

                invoiceIds.forEach(function (k) {
                    if (!seen[k]) problems.push('invoice ' + k + ' could not be read back');
                });
            }

            // ---- fee credit memos consumed ------------------------------
            // A credit memo that failed to apply sits here with its full value
            // unapplied. This is the check the old credit-sublist read was
            // reaching for, taken from the end where the answer is observable.
            (fees || []).forEach(function (f) {
                var cm = query.runSuiteQL({
                    query: "SELECT NVL(t.foreignamountunpaid, 0) AS remaining " +
                           "FROM transaction t WHERE t.id = " + parseInt(f.creditId, 10)
                }).asMappedResults();

                if (!cm.length) {
                    problems.push('fee credit memo ' + f.creditId + ' could not be read back');
                    return;
                }
                var left = round2(cm[0].remaining);
                if (left !== 0) {
                    problems.push('fee credit memo ' + f.creditId + ' (' + money(f.amount) +
                                  ') still has ' + money(left) + ' unapplied');
                }
            });

            // ---- clawback sources drawn down ----------------------------
            // foreignamountunpaid reads zero for customer payment records on this
            // account whatever their true state, so the source payment has to be
            // loaded and its unapplied field read directly.
            var drawn = {};
            b.lines.forEach(function (l) {
                if (!(l.creditAmount > 0) || !l.creditPaymentId) return;
                var k = String(l.creditPaymentId);
                drawn[k] = {
                    before: round2(l.recordedOverpay),
                    amount: round2((drawn[k] ? drawn[k].amount : 0) + l.creditAmount)
                };
            });

            Object.keys(drawn).forEach(function (srcId) {
                try {
                    var src  = record.load({ type: record.Type.CUSTOMER_PAYMENT, id: parseInt(srcId, 10) });
                    var left = round2(src.getValue({ fieldId: 'unapplied' }));
                    var want = round2(drawn[srcId].before - drawn[srcId].amount);
                    if (left !== want) {
                        problems.push('source payment ' + srcId + ' has ' + money(left) +
                                      ' unapplied, expected ' + money(want));
                    }
                } catch (e) {
                    problems.push('source payment ' + srcId + ' could not be read back: ' + e.message);
                }
            });

            if (problems.length) {
                var msg = 'Payment ' + pmtId + ' did not fully reconcile: ' + problems.join('; ') +
                          '. The payment itself was created -- this is about what it relieved.';
                log.error({ title: 'Reconciliation mismatch', details: msg });
                out.detail = msg;
                out.status = 'NEEDS_ATTENTION';
            }
        } catch (e) {
            // An unverifiable batch is not a clean batch. The old version swallowed
            // this and let the run report CREATED with no verification behind it.
            var m = 'Could not verify payment ' + pmtId + ': ' + e.name + ': ' + e.message +
                    '. Treat this batch as unverified and check it by hand.';
            log.error({ title: 'Verification failed', details: m });
            out.detail = m;
            out.status = 'NEEDS_ATTENTION';
        }
    }

    // --------------------------------------------------------------------
    // Overpay field maintenance
    // --------------------------------------------------------------------

    /**
     * NOTE: submitFields on Invoice re-triggers every User Event deployed on that
     * record type. Confirm what is deployed on Invoice before running this over a
     * large file -- the same caveat that applies to the entity external id sync.
     */
    function applyStamps(b, pmtId) {
        var count = 0;

        b.lines.forEach(function (l) {
            try {
                // Note typed on the review screen. Appended to whatever is already
                // in collections notes rather than replacing it -- that field is
                // shared with the collections workflow and overwriting it would
                // destroy someone else's history.
                if (l.note) {
                    try {
                        var existing = '';
                        var cur = query.runSuiteQL({
                            query: "SELECT NVL(t." + FLD_COLLECTIONS_NOTES + ", '') AS n " +
                                   "FROM transaction t WHERE t.id = " + parseInt(l.invoiceId, 10)
                        }).asMappedResults();
                        if (cur.length) existing = String(cur[0].n || '');

                        var stamp = new Date().toISOString().substring(0, 10);
                        var line  = stamp + ' remittance: ' + l.note;
                        var nv = {};
                        nv[FLD_COLLECTIONS_NOTES] = existing ? (existing + '\n' + line) : line;
                        record.submitFields({
                            type: record.Type.INVOICE,
                            id: l.invoiceId,
                            values: nv,
                            options: { enableSourcing: false, ignoreMandatoryFields: true }
                        });
                        count++;
                    } catch (e) {
                        log.error({
                            title: 'Could not write note on invoice ' + l.invoiceId,
                            details: e.name + ': ' + e.message + ' | Note text: ' + l.note
                        });
                    }
                }

                // Choice from the review screen.
                //   U = under paid, stays open   -> exclude from write-off
                //   W = write off                -> leave eligible
                //   C = collect (overpayment)    -> retained, handled above
                //   O = over paid                -> left for clawback
                // U and W are both written, so an invoice moved back to write-off
                // loses a stale tick from an earlier remittance.
                if (l.disposition === 'U' || l.disposition === 'W') {
                    var dv = {};
                    dv[FLD_WRITEOFF_EXCLUDE] = (l.disposition === 'U');
                    record.submitFields({
                        type: record.Type.INVOICE,
                        id: l.invoiceId,
                        values: dv,
                        options: { enableSourcing: false, ignoreMandatoryFields: true }
                    });
                    count++;
                }

                // A retained overage is gone -- recognised through the Collect item
                // (account 4000), no credit left on the customer. Stamping the
                // overpay fields would advertise a credit that no longer exists and
                // let a later clawback row try to draw on it.
                if (l.overageAmount > 0 && !isRetained(l)) {
                    var values = {};
                    values[FLD_OVERPAY_AMT] = round2(l.overageAmount);
                    values[FLD_OVERPAY_PMT] = pmtId;
                    record.submitFields({
                        type: record.Type.INVOICE,
                        id: l.invoiceId,
                        values: values,
                        options: { enableSourcing: false, ignoreMandatoryFields: true }
                    });
                    count++;
                }

                if (l.creditAmount > 0) {
                    var left = round2(l.recordedOverpay - l.creditAmount);
                    var v2 = {};
                    v2[FLD_OVERPAY_AMT] = left;
                    // Clear the pointer only once the balance is fully recovered,
                    // so a partial clawback keeps its link to the source payment.
                    if (left <= 0) v2[FLD_OVERPAY_PMT] = '';
                    record.submitFields({
                        type: record.Type.INVOICE,
                        id: l.invoiceId,
                        values: v2,
                        options: { enableSourcing: false, ignoreMandatoryFields: true }
                    });
                    count++;
                }
            } catch (e) {
                // A failed stamp must not roll back a good payment. Log loudly at
                // Error level -- with no email, the Execution Log is the only place
                // this surfaces, so it needs to be findable.
                log.error({
                    title: 'Overpay field update failed on invoice ' + l.invoiceId,
                    details: e.name + ': ' + e.message +
                             ' | Payment ' + pmtId + ' was created successfully; only the ' +
                             'tracking field needs fixing.'
                });
            }
        });

        return count;
    }

    // --------------------------------------------------------------------
    // summarize -- log only, no email
    // --------------------------------------------------------------------

    function summarize(context) {
        var tally = {}, cash = 0, credits = 0, attention = [];

        context.output.iterator().each(function (key, value) {
            var r;
            try { r = JSON.parse(value); } catch (e) { return true; }

            tally[r.status] = (tally[r.status] || 0) + 1;
            if (r.status === 'CREATED') {
                cash    = round2(cash + (Number(r.cash) || 0));
                credits = round2(credits + (Number(r.credits) || 0));
            }
            if (r.status === 'FAILED' || r.status === 'NEEDS_ATTENTION') attention.push(r);
            return true;
        });

        var lines = Object.keys(tally).map(function (k) { return k + ': ' + tally[k]; });

        var body =
            'Remittance Payment Apply\n' +
            'Cash: ' + money(cash) + '\n' +
            'Credits applied: ' + money(credits) + '\n\n' +
            lines.join('\n');

        log.audit({ title: 'Summary', details: body });

        if (context.inputSummary.error) {
            log.error({ title: 'Input stage error', details: context.inputSummary.error });
        }
        context.mapSummary.errors.iterator().each(function (k, e) {
            log.error({ title: 'Map error, key ' + k, details: e });
            return true;
        });

        if (attention.length) {
            var detail = attention.map(function (r) {
                return r.externalId + ' (' + r.billto + '): ' + r.detail;
            }).join('\n');
            log.error({ title: attention.length + ' batch(es) need attention', details: detail });
        }
    }

    return {
        getInputData: getInputData,
        map: map,
        summarize: summarize
    };
});
