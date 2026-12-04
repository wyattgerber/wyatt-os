/*
    PRODUCTION permissions for the TMW -> NetSuite transfer (Send-TmwInvoices.ps1).
    (Dev uses grant_netsuite_transfer_dev.sql, which grants to public.)
    Run by IT (needs permission to create roles and grant). Safe to re-run.
    If an existing AR role should run the transfer, grant the three procedures to that role instead of
    creating NetSuiteTransfer.

    Anyone who runs the Transfer button needs EXECUTE on these three procedures - nothing else.
    The procedures and tables are all owned by dbo, so EXECUTE alone covers the reads and the XFR update
    inside them (ownership chaining); no SELECT/UPDATE on the tables is needed.
*/
USE TMW;
GO

IF DATABASE_PRINCIPAL_ID(N'NetSuiteTransfer') IS NULL
    CREATE ROLE NetSuiteTransfer;
GO

GRANT EXECUTE ON dbo.usp_GetInvoiceLinesForNetSuite       TO NetSuiteTransfer;
GRANT EXECUTE ON dbo.usp_GetCompanyForNetSuite            TO NetSuiteTransfer;
GRANT EXECUTE ON dbo.usp_MarkInvoiceTransferredToNetSuite TO NetSuiteTransfer;
GO

-- Add the people (preferably an AD group) who run the transfer. They must already be a user in the TMW database.
-- ALTER ROLE NetSuiteTransfer ADD MEMBER [<DOMAIN\AD group or user>];
