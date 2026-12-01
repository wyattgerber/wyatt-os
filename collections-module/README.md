# NTS - Collections (consolidated Suitelet)

`nts_collections_sl.js` replaces two Suitelets with one script and one deployment:

| Old script | Old file | Now |
|---|---|---|
| NTS - Collections Portal | `nts_collections_notes_portal_sl.js` | **Notes upload** tab (`&tab=notes`), lookup **Invoice #** |
| NTS - CAT Collections | `nts_invoice_status_upload_sl.js` | **Notes upload** tab, lookup **CASS #** (`&tab=cat` still opens it that way), and the **ICG # import** tab (`&tab=icg`) |

`NTS - Collections Emails` (`nts_ar_dunning_mr.js`) is a Map/Reduce, a different script type, so it stays separate.

## What stays the same
- The Notes upload tab's **Look up invoices by** choice decides the rules:
  - **Invoice #:** the file's "Invoice #" column, matched to the invoice number (external ID). 1 attachment per invoice.
  - **CASS #:** the file's "CASS #" (or "Invoice/Pro Number") column, matched to the CASS # field, as the old CAT tab did. Also reads the raw CASS export as downloaded. 5 attachments per invoice. Dropping a raw CASS export switches to this lookup by itself.
  - **Reference #:** the file's "Reference #" column, matched to the invoice's reference number field (`otherrefnum`, `CFG.OTHER_REF_FIELD`), ignoring upper/lower case. Several invoices can share one; you pick the right one. 1 attachment per invoice.
  - All three cover any customer. The template has both an Invoice # and a Reference # column: the lookup choice decides which one is used, and rows with nothing in that column are skipped (the page says how many). If no header fits, the first column is used.
- The ICG # import is limited to customers under the CAT parent, and the server checks that limit again on every search and write.
- Notes are **appended**. A line that is already in the invoice note is not added again (`CFG.NOTE_MODE`).
- Attachment limits are in `CFG.ATTACH_MAX_FILES`.

## Small changes
- The Notes tab now also accepts `.zip` files.
- The Amount Billed column is hidden when the file has no amounts.
- Notes longer than 4,000 characters drop whole old lines instead of cutting one in half.

## Deploy (sandbox first)
1. Upload `nts_collections_sl.js` to the File Cabinet.
2. Either point the existing **NTS - Collections Portal** script record at the new file, which keeps its URL, or create a new script record.
3. Limit the deployment to the AR roles. `CFG.TABS` turns off the ICG # import tab if some roles should not have it (use a second deployment for those roles).
4. Once it is verified, inactivate the **NTS - CAT Collections** deployment.

## Nussbaum theme
The page follows the Nussbaum design system: a black masthead, condensed all-caps headings, red for primary actions and focus, gray tables, and square corners. Internal Blue marks the "needs input" rows, which is allowed because this is an internal tool. One green appears only on rows that were updated.

To load the real brand files, put these File Cabinet URLs in `CFG`:
- `LOGO_URL`: `nussbaum-logo-reversed.png`
- `FONT_URLS`: the Univers LT Pro `.ttf` files. They are licensed for internal use only, so keep them in a folder that is not "Available Without Login".

If these are left blank, the page uses Arial Narrow / Arial and shows no logo.

**Dark mode.** The gear icon in the top right opens Settings, which has a Dark mode switch. The choice is saved in that browser. Until someone picks one, the page follows the computer's light/dark setting. The dark colors come from the design system's dark theme, with the red/blue/green row colors lightened so they stay readable.
