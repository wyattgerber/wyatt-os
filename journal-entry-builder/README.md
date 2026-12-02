# Journal Entry Builder (NetSuite Suitelet)

One screen, one pipeline, **one file to upload**. Accountants **type lines into the grid**, **paste a range from Excel** or **drop a CSV/XLSX**; imported lines land in the same editable grid, so anything can be fixed before posting. Every line shows its problems next to it. When every check passes, one click posts **one standard or intercompany journal entry in USD**, all or nothing, with the lines as posted (and the original import) attached.

> **STATUS (2026-12-02): Phase 1 is built and has only been tested locally.** It passes 42 Node tests, including the real Suitelet run end to end with stand-ins for NetSuite's modules, and a browser preview that drives the real page against the real Suitelet code (68 checks). **It has not run in NetSuite yet.** The SuiteQL column names marked *Unverified* below need a first run in the sandbox.

```
Browser (inside NetSuite)                     Suitelet jeb_sl.js (SuiteScript 2.1, runs as the user's own role)
  paste TSV / drop CSV / drop XLSX  ->  table  ->  POST {action:'check'|'post', header, table, source}
  jebParse (no libraries)                          core.checkEntry  <- lookup (SuiteQL, read-only)
  jebPage renders the result                       jebPost.postEntry -> N/file + N/record + attach
```

## What it checks before anything is posted

| Check | Where |
| --- | --- |
| Debits = credits, to the cent (integer cents; amounts parsed from text, never floats) | `checkEntry` |
| The posting period always follows the date (the monthly period containing it). A date in a closed, locked or missing period is flagged on the date field at once and blocks posting | header |
| Subsidiary chosen, active, not an elimination subsidiary | header |
| Account found by **account number** (`6100`, `6100 Fuel`, `6000 Parent : 6100 Child` all work); not inactive, not summary, not statistical (Phase 2), available to the subsidiary (incl. "include children") | line |
| Department / Profit Center / Location / Mode / Service Type found by **external ID, then full name, then name**; ambiguous or inactive is an error, never a guess | line |
| Required dimensions by account type (`REQUIRED_DIMENSIONS` in config) | line |
| AR lines need a customer and AP lines need a vendor in Name. Intercompany (eliminate) accounts need a counterparty | line |
| Amount problems: both debit and credit, negative, blank, not a number, more than 2 decimals | line |
| Intercompany: each subsidiary balances, at least two subsidiaries, Due To/From on intercompany accounts (and not the line's own subsidiary), accounts available per line subsidiary | entry / line |
| **Duplicate guard:** external ID = `JEB-` + a SHA-256 of the resolved content (subsidiary, date, period, every line). The same lines can't be posted twice, whether they were pasted or dropped. | entry |

`post` runs every check again in the same request and posts only if all pass. The page can't skip a check.

**Intercompany** (Entry type switch in Step 1) posts a NetSuite **Advanced Intercompany Journal Entry**. Extra columns: **Subsidiary** (blank = the originating subsidiary) and **Due To/From** (the other subsidiary, required on intercompany/eliminate accounts). Extra checks: each subsidiary's lines balance on their own, at least two subsidiaries, Due To/From is a different subsidiary, every account is available to its line's subsidiary. A standard entry refuses lines for other subsidiaries and points to Intercompany.

**Pick lists** (like Excel data validation): Account, every dimension that is set up, and on intercompany entries Subsidiary and Due To/From have a drop-down to scroll through or narrow by typing. Accounts list active, non-summary, non-statistical accounts (number + name); dimensions list active values by full name (so a picked value is never ambiguous). The lists come from NetSuite when the page loads. A value typed that is not on a list is still checked and flagged.

**The grid** is the single source of truth: typing, pasting a block into a cell (fills across and down), and importing all change it, and every check sends it. Enter moves down (adding a line at the bottom); lines can be added and removed; after posting the grid is read-only until **Start a new entry**.

## Map

| Path | What |
| --- | --- |
Everything NetSuite needs is **one file**, `src/FileCabinet/SuiteScripts/JEBuilder/jeb_sl.js`, in sections from top to bottom:

| Section | What |
| --- | --- |
| `CONFIG` | **The only part an admin edits:** module folder name, dimension field IDs, required-dimension rules, limits |
| `core` | **All rules live here.** Column mapping, amounts, matching by stable key, every check, the record plan, page render. Pure JS with no `N/` modules |
| `lookup` | SuiteQL resolver: one query per kind per request, bound parameters only |
| `jebPost` | Saves the source file, then the JE (`isDynamic: false`, one `save()`), then attaches the file. Deletes the file if the JE save fails |
| `jebParse` | **Browser code:** paste/CSV/TSV parser plus an XLSX reader (zip + `DecompressionStream`), with no library |
| `jebPage` | **Browser code:** the page logic, including the settings menu (light/dark). No `innerHTML` with data |
| `PAGE_HTML` | The page markup and styles (Nussbaum design system, scoped to `#jeb`) |
| `ASSETS` | The official Nussbaum logo (light and reversed) and wave mark, scaled down proportionally and built in, so nothing extra is uploaded |
| Suitelet | `onRequest`. GET writes a full page of its own (no NetSuite header or menus). POST returns JSON and requires an `X-JEB: 1` header (CSRF guard). The script returns only `onRequest` |

`jebParse` and `jebPage` are ordinary functions in the file. The Suitelet writes their source text into the page with `Function.prototype.toString`, so they stay real, testable code rather than strings. They must not use anything outside themselves.

| Dev only | What |
| --- | --- |
| `test/` | `node --test`: core rules, parser (incl. a real `.xlsx` in `test/data/`), Suitelet end to end through `harness.js`. `amd.js` loads `jeb_sl.js` and reaches its sections through a `JEB_TEST` hook that only exists in Node |
| `preview/run.js` | Dev only: real page in Chromium, real Suitelet code behind it, screenshots to `preview/out/` |

## Run the tests

```powershell
cd journal-entry-builder; npm test
```

```powershell
npm run preview   # needs Playwright; writes preview/out/*.png and findings.txt
```

## Install in the NetSuite sandbox

1. **Folder:** the File Cabinet folder **Journal Entry Module** (`MODULE_FOLDER` in `CONFIG`) is found by name, so no internal ID is needed. Source files are saved there and attached to each JE, and the optional fonts are read from there. If no folder, or more than one, has that name, checks still work but posting is off and the page says why. To keep source files elsewhere (for example a restricted subfolder), set `SOURCE_FOLDER_ID`.
2. **Service Type:** run `netsuite-excel/scripts/Probe-Segments.ps1`, then set the Service Type `field` (`cseg_...`) and `table` (`customrecord_cseg_...`) in the same `CONFIG` block. Until then, a Service Type value is an error. It is never silently dropped.
3. **Upload one file:** `jeb_sl.js` into **Journal Entry Module**.
   **Fonts (optional):** upload three Univers LT Pro files from the Nussbaum design system into the same folder: `UniversLTPro-Condensed.ttf`, `UniversLTPro-BoldCond.ttf` and `UniversLTPro-55Roman.ttf`. The page uses whichever are there and falls back to Arial Narrow and Helvetica Neue for the rest. The fonts are licensed for internal use only, so they are never committed to this repo.
4. **Script record:** Customization → Scripting → Scripts → New → `jeb_sl.js` (Suitelet). Deployment: status *Testing* first, **leave "Execute As Role" blank** (so it runs as the user, NetSuite's permissions apply and *Created By* is the real person), audience = the accounting roles, then add a menu link (Transactions → Financial).
5. **Role permissions** for users: Make Journal Entry (Create), Advanced Intercompany Journal Entry (Create) for intercompany, Documents and Files (Create), plus View on Accounts, Accounting Periods, Subsidiaries, Departments, Classes, Locations, the Mode/Service Type segments, Customers and Vendors (for Name lookups).
6. **First sandbox run, in order:** (a) open the page and confirm the subsidiary and period dropdowns fill; (b) paste the tests' sample lines and click **Check again**. Any *Unverified* column that is wrong surfaces here as a script error in the execution log. (c) Post a small JE and confirm the lines, Mode, memo stamp, external ID and attached file on the record. (d) Paste the same lines again and confirm the duplicate guard blocks them.

**Open it in its own tab:** NetSuite menu links open in the same tab, so add the deployment's URL as a **Shortcut** with **Open in New Window** checked (or Ctrl+click the menu link). The page itself has no NetSuite header or menus.

## Unverified (check on the first sandbox run)

- SuiteQL columns: `account.eliminate`, `account.includechildren`, the `accountsubsidiarymap` table, `transaction.externalid`, `customer.altname` / `vendor.altname`, `accountingperiod.alllocked`, and the Mode value table `customrecord_cseg_appf_mode`. The Mode **field** `cseg_appf_mode` is validated read-only by the Excel add-in.
- **Intercompany:** the record type `advintercompanyjournalentry` and the line fields `linesubsidiary` / `duetofromsubsidiary` (`INTERCOMPANY` in `CONFIG`); the feature **Advanced Intercompany Journal Entries** must be on, and users need the matching permission. Whether eliminate-account lines also want a Name on the advanced record.
- Whether NetSuite itself rejects a second JE with the same external ID. The pre-check blocks duplicates either way, and `DUP_RCRD` is mapped to a clear message if NetSuite catches a double-click race.
- `REQUIRED_DIMENSIONS` is a starting point (P&L lines need Department, Profit Center and Location). **Confirm it with the controller**, and add Mode/Service Type rules once known.
- Per-subsidiary restrictions on departments, classes and locations, and GL period locks per subsidiary, aren't pre-checked. NetSuite still rejects them at save, and the message is shown and nothing is posted.
- **Currency is always USD.** The JE is posted in the subsidiary's currency, which is USD for every Nussbaum subsidiary, so there is no currency column. Amount cells may carry `$` or `USD` (`USD 1,234.56`, `1,234.56 USD`).

## Look and feel (Nussbaum design system)

The page follows the Nussbaum design system for internal tools. Its tokens are copied into `PAGE_HTML`.

- **Standalone page** like the Reporting Lab: red top rule, the Nussbaum logo and title in a masthead, the wave mark as the browser-tab icon, and one centered column (max 1280px).
- **Light and dark.** The settings icon (top right) opens an Appearance menu with Light and Dark, using the design system's light and dark tokens. The choice is remembered in that browser. Light is the default.

- Near-monochrome grays. Red is used only for the one primary button (**Post journal entry**), focus rings, the STEP overlines, the ERROR word and the bad value itself, plus the single red **POSTED.** panel after a post.
- Internal Blue, used sparingly, marks "every check passed", the setup notice and the drag-over state.
- Status is a word (ERROR / WARNING / OK), never a red row. Each problem is listed on its own full-width line under its row, so it stays visible however wide the entry is.
- Headings, labels, table headers and buttons are condensed and ALL CAPS. Body text is Univers Roman (the design system's choice for dense UI) in sentence case; figures use Univers Bold Condensed. Corners are 2px on inputs and buttons and 4px on cards. There are no gradients and no emoji.

## Design rules

- **One pipeline.** Paste, file (and later templates) all produce the same `table` and go through the same `checkEntry`. No route has its own rules.
- **Server decides.** The page only reads input and shows results. Every rule runs in the Suitelet, and `post` re-checks.
- **Stable keys only.** Account number, external ID or name, never internal IDs in the file, so the same file works in sandbox and production. Ambiguity is an error, not a guess.
- **All or nothing.** One submission is one JE, written with a single `record.save()`. The source file is removed again if the save fails.
- **No silent drops.** A column whose dimension is switched off is an error, an unknown header column is a warning, and nothing is ignored without telling the user.
- **Audit:** the lines exactly as posted (CSV, after any edits) and the original import (when there was one) are attached, the header memo is stamped `[JE Builder: user, time, source]`, and there's one `log.audit` per post.

## Phases

1. **Phase 1, built:** paste and file drop → preview → checks → post a standard JE.
2. **Phase 2:** saved templates (a custom record holding the lines, so the user types only the amounts; it feeds the same `table`) and **statistical JEs** (with the units type set on the header; lift `BLOCKED_ACCOUNT_TYPES.Stat`).
3. **Phase 3:** advanced intercompany (could absorb the GP trial balance load), auto-reversal date, and submitting as Pending Approval once native JE approval is on.

**Open question:** which entries cause the most pain today: accruals, reclasses, statistical loads or intercompany? If it's accruals or reclasses, templates are the next build. If it's statistical loads, Statistical JEs go first.
