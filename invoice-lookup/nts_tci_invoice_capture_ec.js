/**
 * nts_tci_invoice_capture_ec.js
 *
 * NetSuite Email Capture plug-in: Truck Centers, Inc. (TCI) invoice emails -> the Vendor
 * Invoice Lookup's queue of PDFs waiting for their vendor bill.
 *
 * TCI emails each invoice as a PDF ("Truck Centers, Inc. Invoice F181019237:01 for NUSSBAUM
 * TRANSPORTATION SERVICES"). Shop AP's mailbox sends a copy of each one to this plug-in's
 * NetSuite email address. For every PDF attached to a TCI invoice email this script saves the
 * PDF to the Pending Vendor Invoices folder with a description like
 *   NTSINV|PENDING|ORDER=TCI-F181019237-01|INV=F181019237:01|BY=TCI email
 * so it shows in the lookup's Missing Invoices tab straight away, and waits there until the TMT
 * integration sends the bill. The bill carries the same invoice # ("Invoice # (TMT)"), so it is
 * attached by invoice #: by nts_vendor_doc_match_ue.js when the bill is saved, or by
 * nts_tci_invoice_match_ss.js when the bill was already there. The order # is a stand-in
 * (TCI-<invoice #>) until then; once attached it becomes the bill's order #.
 *
 * Only email from ALLOWED_SENDERS whose subject is a TCI invoice subject is used; anything else
 * is ignored (and logged). If a TCI invoice cannot be saved, the PDF is emailed to ALERT_TO so it
 * is not lost (when ALERT_FROM_EMPLOYEE_EMAIL is set).
 *
 * NetSuite supports only SuiteScript 1.0 for email capture plug-ins, so this file is 1.0.
 * DOC_MARK and the folder settings must stay identical to nts_vendor_doc_lookup_sl.js.
 *
 * SETUP (see the notes that came with this file):
 *   Customization > Plug-ins > Plug-in Implementations > New, type Email Capture, this file.
 *   The saved implementation shows the email address to send TCI invoices to.
 */

// ---------------------------------------------------------------------
// POLICY
// ---------------------------------------------------------------------

var DOC_MARK = 'NTSINV|';

// Where waiting PDFs live: found by External ID first, then by this exact path (the lookup
// creates the folder the first time someone uploads, so it normally exists already).
var PENDING_FOLDER_PATH = 'SuiteScripts/AP Invoice Lookup/Pending Vendor Invoices';
var PENDING_FOLDER_EXTERNAL_ID = 'NTS_PENDING_VENDOR_INVOICES';

// Who may send invoices in. Shop AP forwards them (then the sender is shopap@), or a mail rule
// redirects them (then the sender stays TCI's own address). Lower case.
var ALLOWED_SENDERS = ['shopap@nussbaum.com', 'autosend@truckcentersinc.com'];

// Extra senders accepted ONLY in a sandbox account (for testing by forwarding a TCI email from your
// own mailbox). Ignored in production, so the same file can be uploaded to both. Lower case.
var SANDBOX_EXTRA_SENDERS = ['wyatt.gerber@nussbaum.com'];

// A forwarded email must also mention TCI's domain (the forwarded "From:" line does), so a
// stray email from Shop AP with a similar subject is not taken.
var REQUIRED_TEXT = 'truckcentersinc.com';

// TCI's subject; the first group is the invoice #, e.g. F181019237:01.
var SUBJECT_INVOICE = /Truck Centers,? Inc\.? Invoice\s+([A-Z]{0,3}[0-9]{5,}(?::[0-9]{1,3})?)/i;

// The stand-in order # (TCI-F181019237-01) shown in Missing Invoices until the PDF is attached.
var ORDER_PLACEHOLDER_PREFIX = 'TCI-';

// Shown as "Uploaded by" in the lookup.
var BY_LABEL = 'TCI email';

// Largest PDF kept (NetSuite's own limit for a file made in a script is 10 MB).
var MAX_PDF_BYTES = 10 * 1024 * 1024;

// When a TCI invoice cannot be saved, its PDFs are emailed here so nobody loses them. The email is
// sent as the employee with this email address ('' = only the execution log records it).
var ALERT_TO = 'shopap@nussbaum.com';
var ALERT_FROM_EMPLOYEE_EMAIL = '';

// ---------------------------------------------------------------------

/** Called by NetSuite for every email sent to this plug-in's address. */
function process(email) {
    var subject = '', from = '', pdfs = [], inv = '';
    try {
        subject = String(email.getSubject() || '');
        from = senderOf(email);

        var m = SUBJECT_INVOICE.exec(subject);
        inv = m ? m[1].toUpperCase() : '';
        if (!inv) {
            nlapiLogExecution('AUDIT', 'tci email ignored', 'Not a TCI invoice subject. From ' + from + ': ' + subject);
            return;
        }
        if (allowedSenders().indexOf(from) < 0) {
            nlapiLogExecution('AUDIT', 'tci email ignored', 'Sender ' + from + ' is not in ALLOWED_SENDERS. Subject: ' + subject);
            return;
        }
        if (REQUIRED_TEXT && from.indexOf(REQUIRED_TEXT) < 0 && bodyOf(email).toLowerCase().indexOf(REQUIRED_TEXT) < 0) {
            nlapiLogExecution('AUDIT', 'tci email ignored', 'No mention of ' + REQUIRED_TEXT + '. From ' + from + ': ' + subject);
            return;
        }

        pdfs = pdfAttachments(email);
        if (!pdfs.length) {
            nlapiLogExecution('ERROR', 'tci email has no pdf', 'Invoice ' + inv + ' from ' + from + ' had no PDF attached.');
            return;
        }

        var folderId = pendingFolder();
        var order = ORDER_PLACEHOLDER_PREFIX + inv.replace(/[^A-Z0-9]+/g, '-');
        for (var i = 0; i < pdfs.length; i++) {
            var p = pdfs[i];
            var f = nlapiCreateFile(uniqueName(folderId, order + '__' + safeName(p.name)), 'PDF', p.value);
            f.setFolder(folderId);
            f.setDescription(DOC_MARK + 'PENDING|ORDER=' + order + '|INV=' + inv + '|BY=' + BY_LABEL);
            var id = nlapiSubmitFile(f);
            nlapiLogExecution('AUDIT', 'tci invoice captured', 'Invoice ' + inv + ': file ' + id + ' (' + p.name + ') from ' + from);
        }
    } catch (e) {
        var msg = errText(e);
        nlapiLogExecution('ERROR', 'tci invoice capture failed', 'Invoice ' + (inv || '?') + ' from ' + from + ' :: ' + msg);
        sendAlert(inv, subject, msg, pdfs);
    }
}

/** ALLOWED_SENDERS, plus SANDBOX_EXTRA_SENDERS when this is a sandbox account. */
function allowedSenders() {
    var env = '';
    try { env = String(nlapiGetContext().getEnvironment() || '').toUpperCase(); } catch (e) { env = ''; }
    return env === 'SANDBOX' ? ALLOWED_SENDERS.concat(SANDBOX_EXTRA_SENDERS) : ALLOWED_SENDERS;
}

/** The sender's address, lower case. */
function senderOf(email) {
    var f = email.getFrom();
    var a = f && f.getEmail ? f.getEmail() : f;
    return String(a || '').trim().toLowerCase();
}

function bodyOf(email) {
    var t = '';
    try { t = String(email.getTextBody() || ''); } catch (e) { t = ''; }
    if (!t) { try { t = String(email.getHtmlBody() || ''); } catch (e2) { t = ''; } }
    return t;
}

/** The PDF attachments as { name, value } (value is the file content as NetSuite gives it, base64). */
function pdfAttachments(email) {
    var out = [];
    var list = email.getAttachments() || [];
    for (var i = 0; i < list.length; i++) {
        var a = list[i];
        var name = String(a.getName() || 'invoice.pdf');
        var type = String(a.getType() || '');
        if (!/\.pdf$/i.test(name) && !/pdf/i.test(type)) continue;   // logos, signatures
        var value = a.getValue();
        if (!value) continue;
        if (String(value).length * 3 / 4 > MAX_PDF_BYTES) {
            throw new Error(name + ' is over ' + Math.round(MAX_PDF_BYTES / 1048576) + ' MB.');
        }
        out.push({ name: name, value: value });
    }
    return out;
}

function safeName(n) {
    var base = String(n).split(/[\\\/]/).pop().replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._ ()-]/g, '_').substring(0, 60);
    return (base || 'invoice') + '.pdf';
}

/** The folder waiting PDFs go in: External ID first, then the exact path. Throws a readable error. */
function pendingFolder() {
    if (PENDING_FOLDER_EXTERNAL_ID) {
        var byExt = null;
        try {
            byExt = nlapiSearchRecord('folder', null, [new nlobjSearchFilter('externalid', null, 'anyof', [PENDING_FOLDER_EXTERNAL_ID])]);
        } catch (e) {
            byExt = null;   // fall back to the path
        }
        if (byExt && byExt.length > 1) {
            throw new Error('More than one File Cabinet folder has the External ID "' + PENDING_FOLDER_EXTERNAL_ID + '".');
        }
        if (byExt && byExt.length === 1) return byExt[0].getId();
    }
    var parts = String(PENDING_FOLDER_PATH).split('/');
    var parent = null;
    for (var i = 0; i < parts.length; i++) {
        var name = parts[i].trim();
        if (!name) continue;
        var hits = nlapiSearchRecord('folder', null, [
            new nlobjSearchFilter('name', null, 'is', name),
            new nlobjSearchFilter('parent', null, 'anyof', [parent === null ? '@NONE@' : parent])
        ]) || [];
        if (hits.length !== 1) {
            throw new Error((hits.length ? 'More than one' : 'No') + ' File Cabinet folder "' + name + '" on the path "' + PENDING_FOLDER_PATH
                + '" (PENDING_FOLDER_PATH). Open the lookup\'s Upload tab once to create it, or fix the path.');
        }
        parent = hits[0].getId();
    }
    return parent;
}

/** A folder cannot hold two files with one name (saving would replace the first), so add (2), (3) ... */
function uniqueName(folderId, name) {
    var stem = name.replace(/\.pdf$/i, '');
    var candidate = name;
    for (var n = 2; n < 50; n++) {
        var hit = nlapiSearchRecord('file', null, [
            new nlobjSearchFilter('name', null, 'is', candidate),
            new nlobjSearchFilter('folder', null, 'anyof', [folderId])
        ]);
        if (!hit || !hit.length) return candidate;
        candidate = stem + ' (' + n + ').pdf';
    }
    return stem + ' ' + new Date().getTime() + '.pdf';
}

/** Emails the PDFs that could not be saved to ALERT_TO, so the invoice is not lost. */
function sendAlert(inv, subject, msg, pdfs) {
    if (!ALERT_TO || !ALERT_FROM_EMPLOYEE_EMAIL) return;
    try {
        var emp = nlapiSearchRecord('employee', null, [
            new nlobjSearchFilter('email', null, 'is', ALERT_FROM_EMPLOYEE_EMAIL),
            new nlobjSearchFilter('isinactive', null, 'is', 'F')
        ]) || [];
        if (emp.length !== 1) {
            nlapiLogExecution('ERROR', 'tci alert not sent', (emp.length ? 'More than one' : 'No') + ' active employee has the email ' + ALERT_FROM_EMPLOYEE_EMAIL + ' (ALERT_FROM_EMPLOYEE_EMAIL).');
            return;
        }
        var files = [];
        for (var i = 0; i < pdfs.length; i++) files.push(nlapiCreateFile(safeName(pdfs[i].name), 'PDF', pdfs[i].value));
        nlapiSendEmail(emp[0].getId(), ALERT_TO,
            'TCI invoice ' + (inv || '') + ' was not added to the Vendor Invoice Lookup',
            'NetSuite received this TCI invoice email but could not save it to the Missing Invoices list:\n\n'
                + msg + '\n\nOriginal subject: ' + subject + '\n\nThe PDF is attached. Please upload it in the Vendor Invoice Lookup (Upload invoices tab).',
            null, null, null, files.length ? files : null);
    } catch (e) {
        nlapiLogExecution('ERROR', 'tci alert not sent', errText(e));
    }
}

function errText(e) {
    if (!e) return 'unknown error';
    if (e.getCode) return e.getCode() + ': ' + e.getDetails();
    return (e.name || 'Error') + ': ' + (e.message || String(e));
}
