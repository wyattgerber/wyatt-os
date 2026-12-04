/*
    Schema ns - holds the TMW <-> NetSuite integration procedures. Run once per database, before the procedures.

    The schema MUST be owned by dbo. The procedures read/update dbo tables (invoiceheader etc.); when the
    procedure's owner (the schema owner) and the tables' owner are the same (dbo), callers need only EXECUTE.
    If ns were owned by someone else, every caller would also need SELECT/UPDATE on the TMW tables.

    Creating a schema owned by dbo may need more than db_ddladmin; if this fails with a permission error, IT runs it.
    Safe to re-run.
*/
USE TMW;
GO

IF SCHEMA_ID(N'ns') IS NULL
    EXEC (N'CREATE SCHEMA ns AUTHORIZATION dbo;');
GO

-- Check the owner (also catches a schema someone created earlier under their own name)
IF EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'ns' AND principal_id <> USER_ID(N'dbo'))
    RAISERROR('Schema ns exists but is not owned by dbo. IT: ALTER AUTHORIZATION ON SCHEMA::ns TO dbo;', 16, 1);
ELSE IF SCHEMA_ID(N'ns') IS NOT NULL
    PRINT 'Schema ns is ready (owner dbo).';
GO
