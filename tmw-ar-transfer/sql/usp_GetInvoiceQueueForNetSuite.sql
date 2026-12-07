/* **********************************************************************************************************************************
Used by the NetSuite integration to retrieve invoice header and line details for one or more invoice statuses and optional update date.

NUSSBAUM CHANGE LOG
CL#01 2026-12-07 Wyatt G - Added NetSuite invoice queue retrieval procedure
************************************************************************************************************************************/

CREATE OR ALTER PROCEDURE ns.usp_GetInvoiceQueueForNetSuite
    @Status1 varchar(6) = 'PRN',
    @Status2 varchar(6) = NULL,
    @After   datetime  = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Status2 IS NULL SET @Status2 = @Status1;

    SELECT ih.ivh_invoicenumber AS InvoiceNumber,
           ih.ivh_applyto       AS ApplyToRaw,
           ih.ivh_billto        AS BillTo,
           ih.ivh_billdate      AS BillDate,
           ih.ivh_deliverydate  AS DeliveryDate,
           ih.ivh_ref_number    AS RefNumber,
           ih.ivh_revtype2      AS ProfitCenter,
           ih.ivh_revtype1      AS RevType,
           oh.trl_type1         AS TrailerType,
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
           ivd.ivd_charge       AS Amount
      FROM dbo.invoiceheader AS ih
      JOIN dbo.invoicedetail AS ivd
        ON ivd.ivh_hdrnumber = ih.ivh_hdrnumber
      LEFT JOIN dbo.orderheader AS oh
        ON oh.ord_hdrnumber = ih.ord_hdrnumber
       AND ih.ord_hdrnumber > 0
     OUTER APPLY (SELECT TOP 1 lf.name FROM dbo.labelfile AS lf WHERE lf.labeldefinition = 'RevType2' AND lf.abbr = ih.ivh_revtype2) AS pcl
     OUTER APPLY (SELECT TOP 1 lf.name FROM dbo.labelfile AS lf WHERE lf.labeldefinition = 'RevType1' AND lf.abbr = ih.ivh_revtype1) AS stl
     OUTER APPLY (SELECT TOP 1 lf.name FROM dbo.labelfile AS lf WHERE lf.labeldefinition = 'TrlType1' AND lf.abbr = oh.trl_type1)  AS ttl
     WHERE ih.ivh_invoicestatus IN (@Status1, @Status2)
       AND (@After IS NULL OR ih.ivh_printdate >= @After OR ih.last_updatedate >= @After)
     ORDER BY ih.ivh_invoicenumber, ivd.ivd_sequence;
END
GO
