# Payment Application

The NetSuite Suitelet AR uses to apply customer remittances, plus the Map/Reduce that creates the payments.

| File | What it does |
| --- | --- |
| `nts_remittance_apply_sl.js` | Suitelet. You drop a remittance CSV, it finds each invoice, and you review the result. On commit it saves a JSON batch file and queues the Map/Reduce. It writes nothing to the ledger. |
| `nts_remittance_apply_mr.js` | Map/Reduce. Creates one customer payment per batch. Unchanged by the redesign. |

## Two ways in

The first screen has two tabs:

- **Upload a file.** Drop the remittance CSV, or click to choose one. **Download template** saves `remittance-template.csv` with the exact header row. Fill it in, save it as CSV, and drop it back.
- **Enter manually.** A grid where Billto, Invoice #, Reference # and CASS # are search-as-you-type dropdowns:
  - The invoice dropdowns offer only **open NTS invoices** (status Open, balance above zero). Billto offers only active customers who have one.
  - Picking an invoice from any of the three columns fills in the other two numbers, the Billto, and the open balance as the Paid amount. You can change the amount.
  - Pick a Billto first to see only that customer's open invoices. Changing the Billto clears an invoice that doesn't belong to it, so an invoice can't be paid under the wrong customer.
  - A row can't be sent until its invoice was picked from the list. Free text is outlined in red and stops Look up with a message naming the row. Duplicate invoices, missing amounts and dates, and fees above the amount are caught the same way.
  - Negative amounts (clawbacks) aren't accepted here, because clawbacks apply to paid invoices. Use a file for those.
  - Look up sends the picked invoice's internal id, so the match is exact. The review screen still re-checks every row against live data.
  - Each new row copies Billto and Pay Date from the row above, and a running total shows paid, fees and cash.
  - Rows are kept for the browser tab's session, so going back from review doesn't lose them. They clear once the payments are submitted.

  The dropdowns call the Suitelet itself (`?action=suggest`), at about 10 governance units per search.

## The remittance CSV

The first row is the header. Columns are matched by name, so their order does not matter:

```
Invoice #,Reference #,CASS #,Billto,Paid Amount,Fee,Pay Date,Description
```

You need Billto, Paid Amount, Pay Date, and at least one of Invoice #, Reference # or CASS #. Files in the older `InvoiceNumber,Billto,PaidAmt,...` layout still work.

Each batch (one payment) has a **Description** box on the review screen. It starts with the CSV's Description and becomes the payment's memo. AR can edit it before creating the payment. If it's cleared, the memo falls back to `Remittance <BILLTO> <date>`.

The Suitelet tries **Invoice #** first (it matches the invoice's externalId), then **Reference #**, then **CASS #**. Reference # and CASS # only match invoices that belong to the row's Billto. If a key matches more than one invoice, the Suitelet takes the only open one. If there isn't exactly one, it flags the row. It also shows a note when a row's keys point to different invoices, and it flags any two rows that land on the same invoice.

## Set up before you deploy

1. **Lookup fields** (confirmed), at the top of the Suitelet:
   - `FLD_REFERENCE = 'otherrefnum'`: Reference #, the standard PO/Check Number field.
   - `FLD_CASS = 'custbody_cat_reference_number'`: CASS #.
   If either field stops resolving, the review screen shows a "Lookup not fully available" warning and the other lookups keep working.
2. **Brand files (optional).** Make the folder `SuiteScripts/Nussbaum Brand/` in the File Cabinet and upload these files from the Nussbaum design system:
   `nussbaum-logo-transparent.png`, `nussbaum-logo-reversed.png`, `UniversLTPro-Condensed.ttf`, `UniversLTPro-BoldCond.ttf`, `UniversLTPro-55Roman.ttf`, `UniversLTPro-65Bold.ttf`.
   Do **not** tick "Available Without Login": the fonts are licensed for internal use only. If any file is missing, the page uses Arial Narrow / Helvetica and shows no logo.
3. **Dark mode** is in the settings menu (gear icon, top right). Each person's choice is saved in their own browser and stays on as they move between pages. The reversed logo (`nussbaum-logo-reversed.png`, same folder) is used in dark mode; without it, dark mode shows no logo.
4. **No NetSuite ribbon.** The page is built with `hideNavBar`, like the other AR Suitelets. Invoice and payment links open NetSuite in a new tab. The browser tab shows the Nussbaum wave icon, which is built into the script, so it needs no upload.
5. Script and deployment ids are the same as before, so existing links and the Map/Reduce handoff keep working.
6. **Permission to create payments.** Clicking "Create payments" starts the Map/Reduce, and a role like AR Analyst usually isn't allowed to start scripts. NetSuite then returns "You do not have permission to perform this operation" and nothing is created. To fix it, open the Suitelet's **script deployment** (Customization > Scripting > Script Deployments) and set **Execute As Role** to a role that can start scripts, such as Administrator. On the same deployment, the **Audience** subtab still controls who can open the page, so AR Analyst keeps access. The batch file still records the person who clicked. If the error persists, it shows which role NetSuite actually used: still AR Analyst means the deployment change didn't take effect (wrong deployment, or not saved); Administrator means look elsewhere, starting with the Map/Reduce deployment's Status.
