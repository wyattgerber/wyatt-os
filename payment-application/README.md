# Payment Application

The NetSuite Suitelet AR uses to apply customer remittances, plus the Map/Reduce that creates the payments.

| File | What it does |
| --- | --- |
| `nts_remittance_apply_sl.js` | Suitelet. You drop a remittance CSV, it finds each invoice, and you review the result. On commit it saves a JSON batch file and queues the Map/Reduce. It writes nothing to the ledger. |
| `nts_remittance_apply_mr.js` | Map/Reduce. Creates one customer payment per batch. Unchanged by the redesign. |

## The remittance CSV

The first row is the header. Columns are matched by name, so their order does not matter:

```
Invoice #,Reference #,CASS #,Billto,Paid Amount,Fee,Pay Date,Description
```

You need Billto, Paid Amount, Pay Date, and at least one of Invoice #, Reference # or CASS #. Files in the older `InvoiceNumber,Billto,PaidAmt,...` layout still work.

The Suitelet tries **Invoice #** first (it matches the invoice's externalId), then **Reference #**, then **CASS #**. Reference # and CASS # only match invoices that belong to the row's Billto. If a key matches more than one invoice, the Suitelet takes the only open one. If there isn't exactly one, it flags the row. It also shows a note when a row's keys point to different invoices, and it flags any two rows that land on the same invoice.

## Set up before you deploy

1. **Confirm the lookup fields.** At the top of the Suitelet:
   - `FLD_REFERENCE = 'otherrefnum'`: the standard PO/Check Number field. Change it if Reference # is stored somewhere else.
   - `FLD_CASS = 'custbody_cass_number'`: **a placeholder.** Set it to the real field id. If an id is wrong, the review screen shows a "Lookup not fully available" warning and the other lookups keep working.
2. **Brand files (optional).** Make the folder `SuiteScripts/Nussbaum Brand/` in the File Cabinet and upload these files from the Nussbaum design system:
   `nussbaum-logo-transparent.png`, `UniversLTPro-Condensed.ttf`, `UniversLTPro-BoldCond.ttf`, `UniversLTPro-55Roman.ttf`, `UniversLTPro-65Bold.ttf`.
   Do **not** tick "Available Without Login": the fonts are licensed for internal use only. If any file is missing, the page uses Arial Narrow / Helvetica and shows no logo.
3. Script and deployment ids are the same as before, so existing links and the Map/Reduce handoff keep working.
