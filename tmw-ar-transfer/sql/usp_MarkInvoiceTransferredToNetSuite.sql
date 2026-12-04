/*
    dbo.usp_MarkInvoiceTransferredToNetSuite
    ----------------------------------------
    Used by Send-TmwInvoices.ps1 after an invoice / credit memo is confirmed in NetSuite.
    Moves it from PRN to XFR so it leaves the Transfer queue. Replaces the draft
    mark_tmw_invoice_transferred.sql and the UPDATE the script runs inline today (same statement).

      EXEC dbo.usp_MarkInvoiceTransferredToNetSuite @InvoiceNumber = '1000178B', @NetSuiteId = '12345';

    Only a row still in PRN changes, so calling it twice does nothing extra.
    Returns one row: RowsUpdated (1 = set to XFR now, 0 = wasn't PRN / not found).

    @NetSuiteId is passed by the script for every call but not stored yet. Open item: decide what
    TMW's own transfer changes besides invoiceheader (detail status, order status, GP fields) and
    whether the NetSuite internal ID should be kept on the TMW invoice - then add it here, not in the script.

    Redeploying keeps existing GRANTs.
*/
IF OBJECT_ID(N'dbo.usp_MarkInvoiceTransferredToNetSuite', N'P') IS NULL
    EXEC (N'CREATE PROCEDURE dbo.usp_MarkInvoiceTransferredToNetSuite AS RETURN 0;');
GO

ALTER PROCEDURE dbo.usp_MarkInvoiceTransferredToNetSuite
    @InvoiceNumber varchar(12),
    @NetSuiteId    varchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @InvoiceNumber IS NULL OR LTRIM(RTRIM(@InvoiceNumber)) = ''
    BEGIN
        RAISERROR('usp_MarkInvoiceTransferredToNetSuite: @InvoiceNumber is required.', 16, 1);
        RETURN;
    END

    DECLARE @RowsUpdated int;

    UPDATE ih
       SET ih.ivh_invoicestatus = 'XFR',
           ih.ivh_xferdate      = CAST(GETDATE() AS date),
           ih.last_updatedate   = GETDATE()
      FROM dbo.invoiceheader AS ih
     WHERE ih.ivh_invoicenumber = @InvoiceNumber
       AND ih.ivh_invoicestatus = 'PRN';

    SET @RowsUpdated = @@ROWCOUNT;

    SELECT @RowsUpdated AS RowsUpdated;
END
GO

-- Permissions (IT): the script's users need EXECUTE only - no UPDATE on dbo.invoiceheader.
-- (Works through ownership chaining: procedure and table are both owned by dbo.)
-- GRANT EXECUTE ON dbo.usp_MarkInvoiceTransferredToNetSuite TO [<role or AD group>];
