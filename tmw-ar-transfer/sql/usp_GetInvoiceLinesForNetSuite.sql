/*
    dbo.usp_GetInvoiceLinesForNetSuite
    -----------------------------------
    Used by Send-TmwInvoices.ps1 (TMW -> NetSuite invoice / credit memo transfer).
    Returns ONE ROW PER CHARGE LINE for every TMW invoice / credit memo to send, with the header
    values repeated on each line. Zero-dollar lines are returned too; the script skips them.

    Two ways to call it:
      EXEC dbo.usp_GetInvoiceLinesForNetSuite @InvoiceNumber = '1000178B';      -- one invoice, any status
      EXEC dbo.usp_GetInvoiceLinesForNetSuite;                                   -- everything in PRN (Transfer button)
      EXEC dbo.usp_GetInvoiceLinesForNetSuite @After = '2026-12-01';             -- PRN, printed/updated on/after a date

    Parameters
      @InvoiceNumber  One invoice number. When set, status and date filters are ignored.
      @Status1        Status to send (default 'PRN').
      @Status2        Optional second status to send. NULL = only @Status1.
      @After          Optional: only invoices printed or last updated on/after this date (test runs).

    Columns (the script reads them by name - don't rename):
      InvoiceNumber, ApplyToRaw, BillTo, BillDate, RefNumber, ProfitCenter, RevType, TrailerType,
      ProfitCenterName, RevTypeName, TrailerTypeName, TransferDate, MoveNumber,
      LineSequence, ChargeCode, Description, Quantity, Rate, Amount

    Read-only. Safe to run any time.
    Redeploying keeps existing GRANTs (create-stub-then-ALTER, works on any SQL Server version).
*/
IF OBJECT_ID(N'dbo.usp_GetInvoiceLinesForNetSuite', N'P') IS NULL
    EXEC (N'CREATE PROCEDURE dbo.usp_GetInvoiceLinesForNetSuite AS RETURN 0;');
GO

ALTER PROCEDURE dbo.usp_GetInvoiceLinesForNetSuite
    @InvoiceNumber varchar(12) = NULL,
    @Status1       varchar(6)  = 'PRN',
    @Status2       varchar(6)  = NULL,
    @After         datetime    = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Blank invoice number = "not asked for"
    IF LTRIM(RTRIM(@InvoiceNumber)) = '' SET @InvoiceNumber = NULL;
    IF @Status2 IS NULL SET @Status2 = @Status1;

    SELECT ih.ivh_invoicenumber AS InvoiceNumber,
           ih.ivh_applyto       AS ApplyToRaw,        -- invoices point to themselves; credits to the invoice they reverse
           ih.ivh_billto        AS BillTo,
           ih.ivh_billdate      AS BillDate,
           ih.ivh_ref_number    AS RefNumber,         -- BL#
           ih.ivh_revtype2      AS ProfitCenter,
           ih.ivh_revtype1      AS RevType,           -- Service Type
           oh.trl_type1         AS TrailerType,       -- Mode
           pcl.name             AS ProfitCenterName,
           stl.name             AS RevTypeName,
           ttl.name             AS TrailerTypeName,
           ih.ivh_xferdate      AS TransferDate,
           oh.mov_number        AS MoveNumber,
           ivd.ivd_sequence     AS LineSequence,
           ivd.cht_itemcode     AS ChargeCode,
           ivd.ivd_description  AS Description,
           ivd.ivd_quantity     AS Quantity,
           ivd.ivd_rate         AS Rate,
           ivd.ivd_charge       AS Amount             -- negative on credit memos
      FROM dbo.invoiceheader AS ih
      JOIN dbo.invoicedetail AS ivd
        ON ivd.ivh_hdrnumber = ih.ivh_hdrnumber
      LEFT JOIN dbo.orderheader AS oh
        ON oh.ord_hdrnumber = ih.ord_hdrnumber
       AND ih.ord_hdrnumber > 0
     OUTER APPLY (SELECT TOP 1 lf.name FROM dbo.labelfile AS lf WHERE lf.labeldefinition = 'RevType2' AND lf.abbr = ih.ivh_revtype2) AS pcl
     OUTER APPLY (SELECT TOP 1 lf.name FROM dbo.labelfile AS lf WHERE lf.labeldefinition = 'RevType1' AND lf.abbr = ih.ivh_revtype1) AS stl
     OUTER APPLY (SELECT TOP 1 lf.name FROM dbo.labelfile AS lf WHERE lf.labeldefinition = 'TrlType1' AND lf.abbr = oh.trl_type1)  AS ttl
     WHERE (@InvoiceNumber IS NOT NULL AND ih.ivh_invoicenumber = @InvoiceNumber)
        OR (@InvoiceNumber IS NULL
            AND ih.ivh_invoicestatus IN (@Status1, @Status2)
            AND (@After IS NULL OR ih.ivh_printdate >= @After OR ih.last_updatedate >= @After))
     ORDER BY ih.ivh_invoicenumber, ivd.ivd_sequence
    -- One invoice vs. the whole PRN queue need very different plans; don't reuse a cached one.
    OPTION (RECOMPILE);
END
GO

-- Permissions (IT): the script's users need EXECUTE only - no SELECT on the tables.
-- GRANT EXECUTE ON dbo.usp_GetInvoiceLinesForNetSuite TO [<role or AD group>];
