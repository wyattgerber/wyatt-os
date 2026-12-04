/*
    ns.usp_GetCompanyForNetSuite
    -----------------------------
    Used by Send-TmwInvoices.ps1 when an invoice's bill-to isn't a NetSuite customer yet: the script
    creates the customer in NetSuite from this TMW company row. Called once per missing bill-to
    (usually zero or a handful per run).

      EXEC ns.usp_GetCompanyForNetSuite @CompanyId = 'ABCDAL';

    Returns 0 rows (not in TMW) or 1 row:
      cmp_id, cmp_name, cmp_address1, cmp_address2, cmp_address3,
      cty_nmstct ("Dallas,TX/"), cmp_state, cmp_zip, cmp_country, cmp_active

    Read-only. CREATE OR ALTER (SQL Server 2016 SP1+): redeploying keeps existing GRANTs.
    Needs schema ns (create_schema_ns.sql, owned by dbo).
*/
CREATE OR ALTER PROCEDURE ns.usp_GetCompanyForNetSuite
    @CompanyId varchar(12)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT c.cmp_id, c.cmp_name, c.cmp_address1, c.cmp_address2, c.cmp_address3,
           c.cty_nmstct, c.cmp_state, c.cmp_zip, c.cmp_country, c.cmp_active
      FROM dbo.company AS c
     WHERE c.cmp_id = @CompanyId;
END
GO

-- Permissions: granted once for the whole ns schema (grant_netsuite_transfer*.sql), not per procedure.
