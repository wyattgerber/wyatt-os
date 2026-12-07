# Context: TMW -> NetSuite invoice & credit memo transfer (PowerShell)

You are helping me (Wyatt, Nussbaum Transportation - NTS) maintain and extend a PowerShell 7 integration that sends
TMW (TMWSuite) invoices and credit memos to NetSuite. The code is working end to end in test (TMW dev + NetSuite sandbox).
Read the script before changing anything. Return complete updated files, explain each change in plain language,
and don't change behavior beyond what I ask.

## Files (N:\Public\@ACCT\NetSuite\Integrations)
- `Send-TmwInvoices.ps1` - the whole integration (~80 KB). Settings/policy constants are at the top.
- `Transfer TMW Invoices.lnk` - the user-facing "Transfer" button. Runs
  `pwsh -NoProfile -WindowStyle Hidden -File "...\Send-TmwInvoices.ps1" -Hidden` (no console; pop-ups only).
- `Transfer TMW Invoices details.cmd` - same run with a visible console (troubleshooting).
- `Create-TransferShortcut.ps1` - one-time: creates the .lnk on the desktop and in the script folder.
- `sql\` - the three stored procedures (schema `ns`, owned by dbo; `create_schema_ns.sql`) every TMW read/write goes through (not deployed yet; until IT deploys them,
  `$TmwSqlMode = 'Tables'` runs the identical SQL inline). Supersedes the old `mark_tmw_invoice_transferred.sql` draft.
  - `usp_GetInvoiceLinesForNetSuite` - one row per charge line to send (`@InvoiceNumber` / `@Status1` / `@Status2` / `@After`).
  - `usp_GetCompanyForNetSuite` - one `dbo.company` row for a new customer (`@CompanyId`).
  - `usp_MarkInvoiceTransferredToNetSuite` - PRN -> XFR (`@InvoiceNumber`, `@NetSuiteId`), returns `RowsUpdated`.
  Users need only EXECUTE on schema `ns` (no table permissions).
- Runtime output: `TMW_NetSuite_Errors_<yyyyMMdd_HHmmss>.log` next to the script (only when something goes wrong);
  results CSV in `%OneDriveCommercial%\Documents\Automations\TMW Invoices`; HTML summary email via Outlook COM.

## Environments (current = TEST)
- TMW: SQL Server `ds-dev1`, database `TMW`, Windows integrated auth (`$SqlServer`, `$SqlDatabase`).
- NetSuite: sandbox account `3816459-sb1` (default `-Environment Sandbox`). Production 1Password item is intentionally
  blank so production can't be hit by accident; the script also checks the 1Password item's `account_id` matches.
- Direct SQL to TMW is approved by IT for this script. Org standard is API-based access; don't add new direct DB
  connections elsewhere without IT. Never hardcode secrets; secrets come from the 1Password CLI (`op`) only.

## How a run works (default / Transfer button)
1. Query TMW (`usp_GetInvoiceLinesForNetSuite`, via `Get-TmwRowsFromSql`): every invoice in `ivh_invoicestatus IN ('PRN')`
   (`$TmwStatusesToSend`). Test modes add a date filter (`ivh_printdate >= @After OR last_updatedate >= @After`).
2. Connect to NetSuite REST: OAuth 2.0 client credentials (M2M), JWT signed with the key from 1Password item
   "Excel Addin Connection" (fields `client_id`, `certificate_id`, `private_key`, `account_id`). The key is an
   EC P-256 key -> ES256 (script auto-detects EC vs RSA; RSA would use PS256). Token refreshed after 45 min.
3. Look up everything by external ID / name via SuiteQL (no hardcoded internal IDs); skip anything already in NetSuite
   (external ID = TMW invoice number). Never updates existing NetSuite records.
4. Validate the whole batch; ANY error -> nothing is created (all-or-nothing), error log + email.
5. Pop-up: "`N` invoices are about to transfer. Do you want to do this?" (counts of invoices / credits / new
   customers; No is default). Pop-ups use a hidden TopMost owner form so they don't open behind other windows.
6. Create new customers first, then documents in order (oldest transfer date, then invoice number, so A before B).
7. Re-read every created record and verify: total, Profit Center / Service Type / Mode on every line, document
   number, and for credits that the invoice's open balance dropped by the applied amount. Money mismatches stop the
   run; dimension/numbering gaps are flagged "Created - verify" but don't stop it.
8. Set TMW status to XFR for everything now in NetSuite (`usp_MarkInvoiceTransferredToNetSuite`, only rows still PRN; inline in
   `'Tables'` mode). Failure is flagged, never stops the run.
9. Error log, results CSV, summary email (to `$SummaryEmailTo`), final pop-up when `-Hidden`.

Other entry points (testing): `-InvoiceNumber 1000178B` (one invoice), `-TransferredAfter 2026-12-01`,
`-SourceCsv file.csv`; all are dry runs unless `-Apply`. `$TmwSqlMode = 'Procedures'` (the `sql\` procs) or `'Tables'`
(same SQL inline - current default until the procs are deployed).
IT's older `usp_GetInvoiceForNetSuite` / `usp_GetInvoiceDetailForNetSuite` are no longer used by the script.

## TMW data (column names confirmed from real query output)
- `dbo.invoiceheader ih`: `ivh_invoicenumber`, `ivh_hdrnumber`, `ivh_applyto` (invoice a credit applies to; invoices
  point to themselves), `ivh_billto`, `ivh_billdate`, `ivh_deliverydate`, `ivh_ref_number` (BL#), `ivh_revtype1` (rev type),
  `ivh_revtype2` (profit center), `ivh_invoicestatus` ('PRN' printed, 'XFR' transferred), `ivh_xferdate`,
  `ivh_printdate`, `last_updatedate`, `ord_hdrnumber`, `ivh_definition` ('LH', 'CRD', 'RBIL'), `ivh_totalcharge`.
  Note: a credit memo carries its original invoice's print date.
- `dbo.orderheader oh` (join `oh.ord_hdrnumber = ih.ord_hdrnumber AND ih.ord_hdrnumber > 0`): `trl_type1`
  (trailer type), `mov_number` (Move #), `ord_number`.
- `dbo.invoicedetail ivd` (join on `ivh_hdrnumber`): `cht_itemcode`, `ivd_description`, `ivd_quantity`, `ivd_rate`,
  `ivd_charge`, `ivd_sequence`. Zero-dollar lines (DEL stop lines etc.) are skipped. Credit lines are negative.
- `dbo.labelfile` (`labeldefinition`, `abbr`, `name`): names for codes. `RevType2` = Profit Center (names have a
  number prefix like "60-Altorfer"), `RevType1` = Service Type, `TrlType1` = Mode.
- `dbo.company`: `cmp_id`, `cmp_name`, `cmp_address1/2/3`, `cty_nmstct` ("Dallas,TX/"), `cmp_state`, `cmp_zip`,
  `cmp_country` ('USA').

## Business rules / mapping (decided - keep these)
| TMW | NetSuite | Rule |
|---|---|---|
| Invoice # | `tranId` + `externalId` | |
| Bill-to | `entity` (customer by external ID) + `custbody_billto` | |
| `ivh_ref_number` | `otherRefNum` | |
| Delivery date (`ivh_deliverydate`) | `tranDate` | Posting date = delivery date; missing/placeholder (1950/2049) = error |
| Bill date | `custbody_date_billed` | Missing bill date = error |
| (customer terms) | `dueDate` | NetSuite fills from terms |
| Charge type | item by external ID | same codes as TMW |
| Profit center (revtype2) | `class` (labelled Profit Center) | matched BY NAME via labelfile, prefix stripped |
| Rev type (revtype1) | `cseg_appf_serv_type` | by name |
| Trailer type | `cseg_appf_mode` | by name |
| `orderheader.mov_number` | `custbody_url_reference_id` | |
| - | `custbody_invoice_type` | always "Sales" (resolved by name) |
| Sign of total | Invoice vs Credit Memo | negative total = credit memo |

- Dimension matching: TMW name -> `$ProfitCenterNameMap` / `$ServiceTypeNameMap` / `$ModeNameMap` overrides ->
  NetSuite value with that name (case-insensitive) -> else TMW code as external ID -> else leave blank + warning
  (don't bring it over). Current maps: Visco Fan->Viscofan, GroupC Ded-MarkS->Group C, NTI System->NTISYS,
  SPOTTE->Spotter, Flat->Open Deck, Stepdeck->Open Deck. 'UNK' = blank. Training/Logistics/Tire Trailer stay blank.
  Don't rename anything in TMW or NetSuite.
- Credits: apply to `ivh_applyto`; take Profit Center / Service Type / Mode from that NetSuite invoice (not TMW).
  If that invoice isn't in NetSuite (e.g. paid before go-live) -> create the credit UNAPPLIED with its own TMW
  dimensions and flag it for AR. If the invoice is already paid -> leave unapplied. Never recreate old invoices.
  Apply amount = min(credit total, invoice open balance).
- New customers (bill-to not in NetSuite): create from `dbo.company` first. `entityId` + `externalId` = cmp_id,
  `autoName = $false` (otherwise NetSuite assigns CUST-###), `companyName` = cmp_name, category "Regular",
  terms "30 Days", subsidiary external ID "NTS", default billing+shipping address. AR adds contacts/parent later;
  NetSuite is the master for customer edits afterwards.
- Go-live: GP history comes over as a lump balance; only open invoices come over individually (TMW numbers as
  external IDs) so later credits can apply to them. Everything is USD.

## NetSuite setup that this depends on (sandbox done; repeat in production)
- Role `API_User`: Transactions Invoice (Create), Credit Memo (Create); Lists Customers (Create), Items (View),
  Classes (View); Setup Accounting Lists (View); REST Web Services; OAuth 2.0 access tokens.
- Custom segments Service Type and Mode: Permissions subtab -> `API_User` Record Access Level = Edit. Without it,
  REST silently drops segment values (no error).
- Auto-Generated Numbers: Allow Override on for Credit Memo and Customer.

## Gotchas already solved (don't reintroduce)
- NetSuite REST amounts are JSON doubles; compare via `ConvertFrom-NsAmount` (round to cents), never `[decimal]$x`.
- `[datetime]::TryParse(..., [ref]$x)` needs `$x` pre-typed (`[datetime]::MinValue`), not `$null`.
- No trailing comma before `)` in the param block. `$var:` inside strings needs a backtick before the colon.
- Files downloaded from chat carry Zone.Identifier and won't run under RemoteSigned:
  `Get-ChildItem -File | % { Remove-Item $_.FullName -Stream Zone.Identifier -ErrorAction SilentlyContinue }`.
- Hidden runs must never call `Read-Host`; all feedback goes through `Show-Popup` / `Show-FinalPopup`.
- SuiteQL IN lists: values are single-quote-escaped and chunked (900); custom segment tables are
  `customrecord_cseg_appf_serv_type` / `customrecord_cseg_appf_mode`; class table is `classification`.

## Open items / next steps
1. Decide what TMW's own transfer changes besides `invoiceheader` (detail status, order status, GP fields) and make
   the XFR update match - change it in `usp_MarkInvoiceTransferredToNetSuite` only (and the inline copy while it exists).
2. IT: dedicated NetSuite integration record + certificate + integration user for this script, stored in an
   IT-owned shared 1Password vault (stop using my personal "Excel Addin Connection" item; everything currently
   shows as created by me). Same for production.
3. IT: revoke the RSA private key that was hardcoded in IT's original TMTTransfer script.
4. Production cutover: `$SqlServer` -> production TMW, Production 1Password item, run shortcut with
   `-Environment Production` (requires typing PRODUCTION today in non-button runs).
5. IT: review and deploy the three `sql\` procs on ds-dev1 (then production), GRANT EXECUTE ON SCHEMA::ns to a role for the
   script's users (dev: `grant_netsuite_transfer_dev.sql` grants to public; production: `grant_netsuite_transfer.sql`,
   to the AR role - not public); switch `$TmwSqlMode` to `'Procedures'`, test, then delete the inline SQL from the script.
   Later the read proc can be exposed through the Nussbaum Data API (`$TmwSource = 'Api'`, the org standard).
6. Future: bring over pieces, weight, miles.
7. Register the automation in RedZone (document-automation skill).

## How I want you to work
- PowerShell 7, full cmdlet names, comments on each section, policy constants at the top of the file.
- Resolve NetSuite records at runtime by external ID or exact name; fail loudly on zero/multiple matches.
- Test in sandbox / ds-dev1 first; dry run before any send; one record before a batch; verify after every write.
- No secrets in files, chat, or logs (describe key *shape* only if debugging).
- Keep all-or-nothing batch validation unless I say otherwise.
