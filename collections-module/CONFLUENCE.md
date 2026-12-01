# NTS - Collections

| | |
|---|---|
| **Script** | NTS - Collections Portal (`customscript_nts_collections_portal`) |
| **Type** | Suitelet |
| **File** | `nts_collections_sl.js` |
| **Replaces** | NTS - CAT Collections (`customscript_nts_cat_collections`, `nts_invoice_status_upload_sl.js`) and the old `nts_collections_notes_portal_sl.js`. Both were retired when the scripts were consolidated. |
| **Related** | NTS - Collections Emails (`customscript_nts_collections_emails`, `nts_ar_dunning_mr.js`). It is a separate Map/Reduce and was not changed. NTS AR Balance Due Suitelet (`customscript_nts_ar_balance_due_sl`) sends the emails. |
| **Audience** | AR roles that the deployment is restricted to |

## What it does
One page with two tabs, used to bulk-update collections notes, statuses and promised-to-pay dates on invoices from a file, and to replace CASS #s with ICG #s. Open a tab directly by adding `&tab=notes` or `&tab=icg` to the deployment URL. Old links with `&tab=cat` open the Notes upload tab with CASS # selected.

| Tab | Customers | What it takes | What it changes |
|---|---|---|---|
| **Notes upload**, lookup **Invoice #** | Any customer | .xlsx/.csv/.tsv/.zip with the columns Invoice #, Reference #, Collections Notes, Collections Status, Promised to Pay Date. The Invoice # column (external ID) is used; rows with no Invoice # are skipped. | Collections status, collections notes, promised-to-pay date. Can also send a balance due notice or resend the invoice, with 1 attachment. |
| **Notes upload**, lookup **Reference #** | Any customer | Same template. The Reference # column is matched to the invoice's reference number (`otherrefnum`); rows with no Reference # are skipped. Several invoices can share a reference number; the user picks one. | Same as above. |
| **Notes upload**, lookup **CASS #** (replaces the old CAT status upload tab) | Any customer | A file with a CASS # (or Invoice/Pro Number) column, Notes, Status or the raw CASS export as downloaded (.zip/.tsv/.xlsx). Dropping a raw CASS export selects this lookup by itself. | Same as above, with up to 5 attachments per invoice. From a raw CASS export, the note, status and paid date are worked out from the CASS columns. |
| **ICG # import** | Only customers under the CAT parent customer | The raw ICG export as downloaded (Freight Bill ID + Load Description; .csv, including NetSuite's UTF-16 tab-separated export) or a file with Invoice # and ICG # columns | Overwrites the CASS # (`custbody_cat_reference_number`) with the Freight Bill ID. Each Load Description is matched to the invoice's current CASS #; if no invoice carries it, to the invoice number without its letter (1465936 → 1465936A). Each row shows which rule matched. |

## How it works
1. The user drops a file. It is read in the browser, with no external libraries.
2. Rows are matched to open invoices. Rows that need attention are highlighted:
   - **Red:** several invoices match, so the user must pick one, or the same invoice was picked twice.
   - **Blue:** the row needs a status or a note.
   - **Gray:** no invoice was found.
3. **Apply** stays disabled until every highlighted row is fixed or skipped. Updates are sent in small batches. If one invoice fails, the rest of the batch still goes through, and nothing is retried automatically.
4. Exceptions and results can be downloaded as a CSV.

**Notes are appended.** A new note goes on its own line under the invoice's existing note. A line that is already there is not added twice, so uploading the same file again changes nothing. Each email that goes out adds a line such as "Balance due sent on 11/19/26". Past 4,000 characters, the oldest lines are dropped. Every change still appears in the invoice's System Notes.

## Fields used
- `custbody_collections_status`: collections status, from the Note Type list. "System Logged Note" is hidden.
- `custbody_collections_notes`: collections notes (text area).
- `custbody_promised_to_pay_date`: set only when the status is Approved for Pay.
- `custbody_cat_reference_number`: CASS / ICG #.
- `otherrefnum`: the invoice's reference number, used by the Reference # lookup.

## Configuration (the `CFG` block at the top of the script)
- `TABS`: which tabs are shown (`notes`, `icg`). The server also refuses requests for a tab that is switched off.
- `CAT_PARENT_ID` / `CAT_PARENT_NAME`: sets which customers the ICG tab can see. If the parent can't be found, they stop with a message instead of matching anything.
- `CASS_STATUS_MAP`: maps CASS results to NetSuite statuses.
- `NOTE_MODE`: `append` for both lookups.
- `ATTACH_FOLDER_ID` (2126, "Balance Due Invoices"): must match the Balance Due Suitelet's upload folder.
- `ATTACH_MAX_FILES`: 1 for the Invoice # and Reference # lookups, 5 for the CASS # lookup. More than one file per email needs the Balance Due Suitelet to read the `fileids` field. Until it does, only the first file is attached.
- `CASS_FIELDS` / `OTHER_REF_FIELD`: the invoice fields the CASS # (`custbody_cat_reference_number`) and Reference # (`otherrefnum`) lookups match.
- `LOGO_URL` / `FONT_URLS`: File Cabinet URLs for the Nussbaum logo and Univers fonts. The fonts are licensed for internal use only, so they must not be in a folder that is "Available Without Login".

## Look
The page follows the Nussbaum design system: black header, condensed all-caps headings, red primary buttons and focus outlines, gray tables and square corners. Internal Blue marks rows that need input.

## Change history
| Date | Change |
|---|---|
| 11/19/2026 | Combined the Collections Portal and CAT Collections Suitelets into one script with three tabs. Notes are now appended on both tabs. Applied the Nussbaum theme. |
| 12/1/2026 | Removed the CAT status upload tab: the Notes upload tab's CASS # lookup now does what it did (raw CASS export), for any customer. Added a Reference # lookup on the invoice's reference number (`otherrefnum`). The template has Invoice # and Reference # columns; the lookup choice picks which is used. Added dark mode (settings menu), wider date reading, a grid that fits the page with wrapping notes, and CASS #-first matching in the ICG # import. |
