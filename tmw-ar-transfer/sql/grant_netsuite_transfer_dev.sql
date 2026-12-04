/*
    DEV ONLY (ds-dev1): lets every TMW database user run the three transfer procedures, for testing.
    Production uses grant_netsuite_transfer.sql instead (a specific role, e.g. the AR role) - never grant these to public there.
    The guard below only runs on the dev server. ds-dev1 is an alias; the server's own name (@@SERVERNAME) is MSSQL-DEV02.
*/
USE TMW;
GO

IF UPPER(@@SERVERNAME) NOT IN ('MSSQL-DEV02')
BEGIN
    RAISERROR('This is the DEV grant script (public). Server is %s - nothing granted.', 16, 1, @@SERVERNAME);
END
ELSE
BEGIN
    BEGIN TRY
        GRANT EXECUTE ON dbo.usp_GetInvoiceLinesForNetSuite       TO public;
        GRANT EXECUTE ON dbo.usp_GetCompanyForNetSuite            TO public;
        GRANT EXECUTE ON dbo.usp_MarkInvoiceTransferredToNetSuite TO public;
        PRINT 'EXECUTE granted to public on the three NetSuite transfer procedures (dev).';
    END TRY
    BEGIN CATCH
        -- 15151 here usually means this login can't grant (e.g. db_ddladmin can create procedures but not grant on them)
        PRINT 'Nothing granted - see the error below.';
        THROW;
    END CATCH
END
GO
