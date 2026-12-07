<#
.SYNOPSIS
    Sends TMW invoices AND credit memos to NetSuite in one run.

.DESCRIPTION
    Source rows (one per charge line) come from the TMW query dab.get_tmw_invoices_for_netsuite
    (get_tmw_invoices_for_netsuite.sql) through the Nussbaum Data API, or from a CSV with the same
    columns while that API entity doesn't exist yet:

        -SourceCsv .\1000178.csv          CSV (testing)
        -InvoiceNumber 1000178A           one invoice/credit from the API
        -TransferredAfter 2026-12-01      every invoice/credit transferred in TMW on or after that date

    Each TMW invoice number becomes one NetSuite record:
        Type = Invoice  -> NetSuite Invoice
        Type = Credit   -> NetSuite Credit Memo, applied to the invoice in ApplyTo

    Rules:
    - Processed in invoice-number order, so 1000178A (invoice) is created before 1000178B (credit
      applied to A) and 1000178C (rebill). A credit can apply to an invoice created earlier in the same run.
    - Invoices take Profit Center / Service Type / Mode from TMW (revtype2 / revtype1 / trailer type).
      Credit memos take them from the invoice they're applied to.
    - Everything is looked up by EXTERNAL ID - no internal IDs.
    - The whole batch is validated first; if anything fails, nothing is created.
    - DRY RUN by default; -Apply to create. Anything already in NetSuite (by external ID) is skipped, never updated.
    - Every created record is re-read: total, dimensions on each line, and (credits) the invoice's open balance.
    - Posting date (tranDate) = TMW delivery date (invoiceheader.ivh_deliverydate). TMW bill date goes to Date Billed.
    - Results CSV goes to OneDrive for Business \ Documents \ Automations \ TMW Invoices.

.EXAMPLE
    Double-click "Transfer TMW Invoices.cmd" (or run .\Send-TmwInvoices.ps1 -SinceLastRun): finds every invoice and
    credit in TMW status PRN that isn't in NetSuite yet, asks "x invoices are about to transfer. Do you want to do
    this?", then sends them. Summary emailed.

    Double-click "Send TMW Invoices.cmd" (or run .\Send-TmwInvoices.ps1 with no parameters):
    pick a date, review what was found, type YES to send.

    .\Send-TmwInvoices.ps1 -TransferredAfter 2026-12-01                    # dry run from a date
    .\Send-TmwInvoices.ps1 -TransferredAfter 2026-12-01 -Apply             # send (testing)
    .\Send-TmwInvoices.ps1 -SourceCsv .\1000178.csv -Apply          # testing from a CSV

    Any errors are written to TMW_NetSuite_Errors_<date_time>.log next to this script.

.NOTES
    Requires PowerShell 7 (pwsh) and the 1Password CLI (op) signed in.
    TMW source is chosen by $TmwSource at the top:
      'Sql' - reads TMW directly with your Windows login, as IT's TMTTransfer script does - confirm with IT
              it's approved beyond a prototype. $TmwSqlMode picks how: 'Procedures' (the three stored procedures
              in the sql folder) or 'Tables' (the same SQL run inline, until the procedures are deployed)
    Credits: negative total. They apply to invoiceheader.ivh_applyto and copy that invoice's dimensions.
      'Api' - calls the same procedure through the Nussbaum Data API (org standard, once IT exposes it)
    With neither ready, an interactive run asks for a CSV export instead.
#>
#Requires -Version 7.0
[CmdletBinding(DefaultParameterSetName = 'SinceLastRun')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Csv')][string]$SourceCsv,
    [Parameter(Mandatory, ParameterSetName = 'Single')][string]$InvoiceNumber,
    [Parameter(Mandatory, ParameterSetName = 'Batch')][Alias('TransferDate')][datetime]$TransferredAfter,
    [Parameter(ParameterSetName = 'SinceLastRun')][switch]$SinceLastRun,   # the Transfer button (also the default with no parameters)
    [switch]$Hidden,                    # set by the desktop shortcut: no console, results shown in pop-ups
    [ValidateSet('Sandbox', 'Production')][string]$Environment = 'Sandbox',
    [switch]$Apply
)

$ErrorActionPreference = 'Stop'

# =====================================================================================
# POLICY CONSTANTS - review before changing anything here
# =====================================================================================

# --- NetSuite ---
$AccountIds = @{ Sandbox = '3816459-sb1'; Production = '3816459' }
# 1Password item per environment. Production is blank on purpose so it can't be hit by accident.
$NetSuiteOpItems = @{ Sandbox = 'Excel Addin Connection'; Production = '' }
$OnePasswordVault = ''
$OpFieldClientId      = 'client_id'
$OpFieldCertificateId = 'certificate_id'
$OpFieldPrivateKey    = 'private_key'
$OpFieldAccountId     = 'account_id'

# --- TMW source: 'Sql' (direct, IT-provided approach) or 'Api' (Nussbaum Data) ---
$TmwSource = 'Sql'

# Direct SQL, same as IT's TMTTransfer script: Windows integrated login, no password anywhere.
# Credit or invoice comes from the sign: negative total = credit memo, applied to the invoice in
# invoiceheader.ivh_applyto (invoices point to themselves there).
# Every TMW read/write goes through one of three stored procedures (scripts in the sql folder):
#   - invoice lines to send      (read)
#   - company for a new customer (read)
#   - mark an invoice XFR        (write)
$TmwSqlMode  = 'Procedures' # 'Procedures' = call the three ns.* procedures below (deployed on ds-dev1; production needs them too)
                            # 'Tables'     = run the same SQL inline (fallback; delete once Procedures is proven)
$SqlServer   = 'ds-dev1'    # IT's script points here; confirm the right server with IT before production
$SqlDatabase = 'TMW'
$SqlInvoiceLinesProcedure    = 'ns.usp_GetInvoiceLinesForNetSuite'        # @InvoiceNumber/@Status1/@Status2/@After -> one row per line
$SqlCompanyProcedure         = 'ns.usp_GetCompanyForNetSuite'             # @CompanyId -> 0 or 1 company row
$SqlMarkTransferredProcedure = 'ns.usp_MarkInvoiceTransferredToNetSuite'  # @InvoiceNumber/@NetSuiteId -> RowsUpdated
# Only invoices / credits in this TMW status are sent (invoiceheader.ivh_invoicestatus).
# The Transfer button sends every one of them that isn't in NetSuite yet - no dates involved.
# The test launcher additionally limits to printed/updated on or after the picked date.
$TmwStatusesToSend = @('PRN')

# After an invoice / credit is confirmed in NetSuite, set it to XFR in TMW so it leaves the PRN queue.
$MarkTmwTransferred = $true
# 'Tables' mode only - the same update as $SqlMarkTransferredProcedure. Only rows still in PRN change,
# so running it twice does nothing extra.
$SqlMarkTransferredText = @"
UPDATE ih
   SET ih.ivh_invoicestatus = 'XFR',
       ih.ivh_xferdate      = CAST(GETDATE() AS date),
       ih.last_updatedate   = GETDATE()
  FROM dbo.invoiceheader AS ih
 WHERE ih.ivh_invoicenumber = @InvoiceNumber
   AND ih.ivh_invoicestatus = 'PRN';
SELECT @@ROWCOUNT AS RowsUpdated;
"@

# --- Nussbaum Data API (fill in once IT exposes dab.get_tmw_invoices_for_netsuite) ---
$NussbaumDataBaseUrl = ''
$NussbaumDataEntity  = 'TmwInvoicesForNetSuite'
$NussbaumDataOpItem  = ''
$OpFieldApiTenantId     = 'Tenant ID'
$OpFieldApiClientId     = 'Client ID'
$OpFieldApiClientSecret = 'Client Secret'
$OpFieldApiScope        = 'Scope'

# --- Header values ---
$InvoiceTypeName = 'Sales'          # Invoice Type list value for TMW freight invoices (resolved by name)

# --- Run summary email (sent through your Outlook, from your own mailbox) ---
$SummaryEmailTo = 'wyatt.gerber@nussbaum.com'
$EmailDryRuns   = $false          # $true to also email dry-run summaries

# --- New customers ---
# When an invoice's bill-to isn't in NetSuite yet, create the customer from TMW dbo.company
# (needs the TMW SQL source). Mapping: cmp_id -> Customer ID + external ID, cmp_name -> Company Name,
# cmp_address1/2/3 + city/state/zip/country -> default billing and shipping address.
$CreateMissingCustomers  = $true
$NewCustomerCategoryName = 'Regular'      # Category for every new TMW customer
$NewCustomerTermsName    = '30 Days'      # Default terms
$NewCustomerSubsidiaryExternalId = 'NTS'
$CountryCodes = @{ 'USA' = 'US'; 'US' = 'US'; 'CAN' = 'CA'; 'CANADA' = 'CA'; 'MEX' = 'MX'; 'MEXICO' = 'MX' }

# --- Dimensions are matched BY NAME ---
# TMW names come from dbo.labelfile (RevType2 = Profit Center, RevType1 = Service Type, TrlType1 = Mode).
# The number prefix on Profit Center names is dropped ("60-Altorfer" -> "Altorfer").
# Each name (after the name map below) must equal a NetSuite value's name (not case-sensitive). If not, the script tries the
# TMW code as an external ID, then leaves the field blank with a warning (decided: don't bring it over).
$BlankCodes = @('', 'UNK')     # TMW codes meaning "no value" - always left blank

# --- Name mapping: TMW name -> NetSuite name, for names that differ between the two systems ---
# Key = TMW name as shown in TMW (Profit Center without its number prefix). Value = exact NetSuite name.
# Not case-sensitive. Add a line here instead of renaming anything in TMW or NetSuite.
$ProfitCenterNameMap = @{
    'Visco Fan'        = 'Viscofan'
    'GroupC Ded-MarkS' = 'Group C'
    'NTI System'       = 'NTISYS'
}
$ServiceTypeNameMap = @{
}
$ModeNameMap = @{
    'SPOTTE'   = 'Spotter'
    'Flat'     = 'Open Deck'
    'Stepdeck' = 'Open Deck'
}

# =====================================================================================
# OUTPUT FOLDER
# =====================================================================================
if ($env:OneDriveCommercial) { $automationFolder = Join-Path $env:OneDriveCommercial 'Documents\Automations\TMW Invoices' }
else {
    Write-Host 'OneDrive for Business not detected - writing results to local Documents.' -ForegroundColor Yellow
    $automationFolder = Join-Path $env:USERPROFILE 'Documents\Automations\TMW Invoices'
}
if (-not (Test-Path $automationFolder)) { New-Item -Path $automationFolder -ItemType Directory | Out-Null }
$runStamp   = Get-Date -Format 'yyyyMMdd_HHmmss'
$resultPath = Join-Path $automationFolder ("Invoices_{0}_{1}.csv" -f $Environment, $runStamp)
$scriptFolder = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$errorLogPath = Join-Path $scriptFolder ("TMW_NetSuite_Errors_{0}.log" -f $runStamp)


# How this run was started. No parameters (or -SinceLastRun) = the Transfer button: everything in PRN, one Yes/No pop-up.
$script:SourceMode  = $PSCmdlet.ParameterSetName
$script:TransferButton = ($script:SourceMode -eq 'SinceLastRun')
$script:DoApply     = [bool]$Apply -or $script:TransferButton
$script:Cancelled   = $false

$script:SourceText  = ''
$script:FatalError  = $null
$script:FoundNothing = $false
# Posting date (tranDate) = the TMW delivery date of each invoice / credit (requirement), set per document below

# =====================================================================================
# HELPERS
# =====================================================================================
function ConvertTo-Base64Url([byte[]]$Bytes) { [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_') }

function Get-OnePasswordItem([string]$ItemName) {
    if (-not (Get-Command op -ErrorAction SilentlyContinue)) { throw '1Password CLI (op) not found or not on PATH.' }
    $opArgs = @('item', 'get', $ItemName, '--format', 'json', '--reveal')
    if ($OnePasswordVault) { $opArgs += @('--vault', $OnePasswordVault) }
    $json = & op @opArgs 2>&1
    if ($LASTEXITCODE -ne 0) { throw "1Password lookup of '$ItemName' failed: $json" }
    return ($json | ConvertFrom-Json)
}
function Get-OnePasswordValue($Item, [string]$Label) {
    $field = @($Item.fields | Where-Object { $_.label -eq $Label })
    if ($field.Count -ne 1 -or [string]::IsNullOrWhiteSpace($field[0].value)) {
        $labels = ($Item.fields | Where-Object { $_.label } | ForEach-Object { $_.label }) -join ', '
        throw "1Password item '$($Item.title)' has no single field labelled '$Label'. Labels on the item: $labels"
    }
    return $field[0].value
}

# ---------- NetSuite sign-in: OAuth 2.0 client credentials, JWT signed with the 1Password key ----------
# EC key -> ES256/384/512, RSA key -> PS256. Errors describe the key's shape only, never key material.
function New-SigningKey([string]$KeyText) {
    $text  = $KeyText -replace '\\n', "`n"
    $match = [regex]::Match($text, '-----BEGIN ([A-Z0-9 ]+)-----(.*?)-----END \1-----', 'Singleline')
    $label = if ($match.Success) { $match.Groups[1].Value } else { '' }
    $body  = $(if ($match.Success) { $match.Groups[2].Value } else { $text }) -replace '\s', ''
    $shape = "header: '$(if ($label) { $label } else { 'none' })', $($KeyText.Length) characters, $(($KeyText -split "`n").Count) line(s)"
    if ($label -eq 'ENCRYPTED PRIVATE KEY') { throw "The private_key in 1Password is password-protected. ($shape)" }
    if ($label -and $label -notin 'PRIVATE KEY', 'RSA PRIVATE KEY', 'EC PRIVATE KEY') { throw "The private_key in 1Password is a '$label', not a private key. ($shape)" }
    try { $bytes = [Convert]::FromBase64String($body) } catch { throw "The private_key in 1Password isn't valid base64 key text. ($shape)" }
    [int]$read = 0
    if ($label -ne 'RSA PRIVATE KEY') {
        $ec = [System.Security.Cryptography.ECDsa]::Create()
        try {
            if ($label -eq 'EC PRIVATE KEY') { $ec.ImportECPrivateKey($bytes, [ref]$read) } else { $ec.ImportPkcs8PrivateKey($bytes, [ref]$read) }
            switch ($ec.KeySize) {
                256 { return [pscustomobject]@{ Kind = 'EC'; Key = $ec; Alg = 'ES256'; Hash = [System.Security.Cryptography.HashAlgorithmName]::SHA256 } }
                384 { return [pscustomobject]@{ Kind = 'EC'; Key = $ec; Alg = 'ES384'; Hash = [System.Security.Cryptography.HashAlgorithmName]::SHA384 } }
                521 { return [pscustomobject]@{ Kind = 'EC'; Key = $ec; Alg = 'ES512'; Hash = [System.Security.Cryptography.HashAlgorithmName]::SHA512 } }
                default { $size = $ec.KeySize; $ec.Dispose(); throw "Unsupported EC curve size $size. ($shape)" }
            }
        } catch [System.Security.Cryptography.CryptographicException] { $ec.Dispose() }
    }
    if ($label -ne 'EC PRIVATE KEY') {
        $rsa = [System.Security.Cryptography.RSA]::Create()
        try {
            if ($label -eq 'RSA PRIVATE KEY') { $rsa.ImportRSAPrivateKey($bytes, [ref]$read) }
            else { try { $rsa.ImportPkcs8PrivateKey($bytes, [ref]$read) } catch { if ($label) { throw }; $rsa.ImportRSAPrivateKey($bytes, [ref]$read) } }
            return [pscustomobject]@{ Kind = 'RSA'; Key = $rsa; Alg = 'PS256'; Hash = [System.Security.Cryptography.HashAlgorithmName]::SHA256 }
        } catch [System.Security.Cryptography.CryptographicException] { $rsa.Dispose() }
    }
    throw "The private_key in 1Password couldn't be read as an EC or RSA private key. ($shape)"
}

function Get-NetSuiteAccessToken {
    $signing = New-SigningKey $script:PrivateKeyPem
    try {
        $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
        $header  = [ordered]@{ alg = $signing.Alg; typ = 'JWT'; kid = $script:CertificateId } | ConvertTo-Json -Compress
        $payload = [ordered]@{ iss = $script:ClientId; scope = @('rest_webservices'); aud = $script:TokenUrl; iat = $now; exp = $now + 3000 } | ConvertTo-Json -Compress
        $unsigned = (ConvertTo-Base64Url ([Text.Encoding]::UTF8.GetBytes($header))) + '.' + (ConvertTo-Base64Url ([Text.Encoding]::UTF8.GetBytes($payload)))
        $data = [Text.Encoding]::UTF8.GetBytes($unsigned)
        $signature = if ($signing.Kind -eq 'EC') { $signing.Key.SignData($data, $signing.Hash) }
                     else { $signing.Key.SignData($data, $signing.Hash, [System.Security.Cryptography.RSASignaturePadding]::Pss) }
    } finally { $signing.Key.Dispose() }
    try {
        $response = Invoke-RestMethod -Method Post -Uri $script:TokenUrl -ContentType 'application/x-www-form-urlencoded' -Body @{
            grant_type = 'client_credentials'
            client_assertion_type = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'
            client_assertion = "$unsigned." + (ConvertTo-Base64Url $signature)
        }
    } catch { throw "NetSuite refused the sign-in ($($signing.Alg) key): $(Get-NetSuiteErrorText $_)" }
    $script:TokenIssuedAt = Get-Date
    return $response.access_token
}
function Get-AuthHeader {
    if (-not $script:AccessToken -or ((Get-Date) - $script:TokenIssuedAt).TotalMinutes -gt 45) { $script:AccessToken = Get-NetSuiteAccessToken }
    return @{ Authorization = "Bearer $($script:AccessToken)" }
}
function Get-NetSuiteErrorText($ErrorRecord) {
    $raw = $ErrorRecord.ErrorDetails.Message
    if ($raw) {
        try {
            $parsed = $raw | ConvertFrom-Json
            $details = ($parsed.'o:errorDetails' | ForEach-Object { $_.detail }) -join ' | '
            if ($details) { return $details }
            if ($parsed.title) { return $parsed.title }
        } catch { }
        return $raw
    }
    return $ErrorRecord.Exception.Message
}

function Invoke-SuiteQL([string]$Query) {
    $rows = [System.Collections.Generic.List[object]]::new()
    $offset = 0
    do {
        $headers = (Get-AuthHeader) + @{ Prefer = 'transient' }
        try {
            $page = Invoke-RestMethod -Method Post -Uri "$($script:RestBase)/query/v1/suiteql?limit=1000&offset=$offset" `
                -Headers $headers -ContentType 'application/json' -Body (@{ q = $Query } | ConvertTo-Json -Compress)
        } catch { throw "SuiteQL failed: $(Get-NetSuiteErrorText $_)`nQuery: $Query" }
        foreach ($r in $page.items) { $rows.Add($r) }
        $offset += 1000
    } while ($page.hasMore)
    return $rows
}
function ConvertTo-InList([string[]]$Values, [switch]$Upper) {
    foreach ($v in $Values) { if ($v -match '[\x00-\x1F]') { throw "Unexpected control characters in key '$v' - refusing to put it in a query." } }
    # Single quotes are doubled so a name can't break out of the SuiteQL string
    return ($Values | ForEach-Object { $t = if ($Upper) { $_.ToUpper() } else { $_ }; "'" + $t.Replace("'", "''") + "'" }) -join ','
}
function Get-ByExternalId([string]$QueryTemplate, [string[]]$Keys, [switch]$Upper) {
    $all = @()
    $Keys = @($Keys | Where-Object { $_ } | Sort-Object -Unique)
    for ($i = 0; $i -lt $Keys.Count; $i += 900) {
        $chunk = $Keys[$i..([Math]::Min($i + 899, $Keys.Count - 1))]
        $all += Invoke-SuiteQL ($QueryTemplate -f (ConvertTo-InList $chunk -Upper:$Upper))
    }
    return $all
}
function New-Index($Rows) {
    $index = @{}
    foreach ($row in $Rows) {
        $k = "$($row.externalid)".ToUpper()
        if (-not $index.ContainsKey($k)) { $index[$k] = [System.Collections.Generic.List[object]]::new() }
        $index[$k].Add($row)
    }
    return $index
}
function New-NameIndex($Rows) {
    $index = @{}
    foreach ($row in $Rows) {
        $k = "$($row.name)".Trim().ToUpper()
        if (-not $index.ContainsKey($k)) { $index[$k] = [System.Collections.Generic.List[object]]::new() }
        $index[$k].Add($row)
    }
    return $index
}
function Resolve-One($Index, [string]$Key, [string]$What) {
    $hits = $Index["$Key".ToUpper()]
    if (-not $hits -or $hits.Count -eq 0) { return @{ Error = "$What '$Key' not found in NetSuite (by external ID)" } }
    if ($hits.Count -gt 1) { return @{ Error = "$What '$Key' matches $($hits.Count) NetSuite records (by external ID)" } }
    return @{ Row = $hits[0] }
}
# "60-Altorfer" -> "Altorfer", "45- Rivian" -> "Rivian"; other names unchanged
function Get-DimensionName([string]$Name) { return ("$Name" -replace '^\s*\d+\s*-\s*', '').Trim() }

# TMW name -> the NetSuite name to look for (name map first, otherwise the TMW name itself)
function Get-MappedName([string]$TmwName, [hashtable]$NameMap) {
    $name = Get-DimensionName $TmwName
    if (-not $name) { return '' }
    foreach ($key in $NameMap.Keys) { if ($key.Trim() -ieq $name) { return "$($NameMap[$key])".Trim() } }
    return $name
}
function ConvertTo-Number($Value, [string]$What) {
    $clean = ("$Value" -replace '[\$,\s]', '')
    if ($clean -eq '' -or $clean -eq 'NULL') { return $null }
    $negative = $clean -match '^\(.*\)$'
    $result = [decimal]::Parse($clean.Trim('(', ')'), [Globalization.CultureInfo]::InvariantCulture)
    if ($negative) { $result = -$result }
    return $result
}

# NetSuite returns amounts as JSON doubles (1451.15 arrives as 1451.1500000000000909...).
# Convert through text and round to cents so they compare exactly with TMW amounts.
function ConvertFrom-NsAmount($Value) {
    if ($null -eq $Value -or "$Value" -eq '') { return [decimal]0 }
    return [Math]::Round([decimal]::Parse(([double]$Value).ToString('R', [Globalization.CultureInfo]::InvariantCulture), [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture), 2)
}

# TMW date text -> 'yyyy-MM-dd'. Blank, unreadable, or TMW's placeholder dates (1950-01-01 / 2049-12-31 mean
# "not set") add an error and return $null.
function ConvertTo-TmwDate([string]$Value, [string]$What, $Errors) {
    if (-not $Value -or $Value -eq 'NULL') { $Errors.Add("No $What in TMW"); return $null }
    $d = [datetime]::MinValue
    if (-not [datetime]::TryParse($Value, [Globalization.CultureInfo]::GetCultureInfo('en-US'), [Globalization.DateTimeStyles]::None, [ref]$d)) {
        $Errors.Add("Can't read $What '$Value'"); return $null
    }
    if ($d.Year -le 1950 -or $d.Year -ge 2049) { $Errors.Add("$What in TMW is a placeholder ($($d.ToString('yyyy-MM-dd'))), not a real date"); return $null }
    return $d.ToString('yyyy-MM-dd')
}

# Is the configured TMW source ready to use?
function Test-TmwSourceReady {
    switch ($TmwSource) {
        'Sql' {
            if (-not ($SqlServer -and $SqlDatabase)) { return $false }
            if ($TmwSqlMode -eq 'Procedures') { return [bool]($SqlInvoiceLinesProcedure -and $SqlCompanyProcedure -and $SqlMarkTransferredProcedure) }
            return ($TmwSqlMode -eq 'Tables')
        }
        'Api' { return [bool]($NussbaumDataBaseUrl -and $NussbaumDataOpItem) }
        default { return $false }
    }
}

# TMW rows (one per charge line) for one invoice number or everything transferred on/after a date
function Get-TmwRows {
    param([string]$Invoice, [Nullable[datetime]]$After)
    if (-not (Test-TmwSourceReady)) { throw "TMW source '$TmwSource' isn't set up (see the TMW source settings at the top). Use -SourceCsv for now." }
    if ($TmwSource -eq 'Sql') { return Get-TmwRowsFromSql -Invoice $Invoice -After $After }
    return Get-TmwRowsFromApi -Invoice $Invoice -After $After
}

# Direct SQL to TMW, following IT's TMTTransfer script: Windows login, real SQL parameters.
function New-TmwConnection {
    return [System.Data.SqlClient.SqlConnection]::new("Server=$SqlServer;Database=$SqlDatabase;Integrated Security=True;Encrypt=True;TrustServerCertificate=False;Application Name=Send-TmwInvoices")
}

# Runs a stored procedure ('Procedures' mode) or the matching inline SQL ('Tables' mode) with the same parameters
function Invoke-TmwProcedureOrText {
    param([System.Data.SqlClient.SqlConnection]$Connection, [string]$Procedure, [string]$Text, [hashtable]$Parameters)
    if ($TmwSqlMode -eq 'Procedures') { return , (Invoke-TmwSql $Connection $Procedure ([System.Data.CommandType]::StoredProcedure) $Parameters) }
    return , (Invoke-TmwSql $Connection $Text ([System.Data.CommandType]::Text) $Parameters)
}

function Invoke-TmwSql {
    param([System.Data.SqlClient.SqlConnection]$Connection, [string]$CommandText, [System.Data.CommandType]$CommandType, [hashtable]$Parameters = @{})
    $cmd = $Connection.CreateCommand()
    $cmd.CommandType = $CommandType
    $cmd.CommandText = $CommandText
    $cmd.CommandTimeout = 300
    foreach ($p in $Parameters.GetEnumerator()) {
        $type, $size, $value = $p.Value
        $param = if ($size) { $cmd.Parameters.Add($p.Key, $type, $size) } else { $cmd.Parameters.Add($p.Key, $type) }
        $param.Value = if ($null -eq $value) { [DBNull]::Value } else { $value }
    }
    $table = [System.Data.DataTable]::new()
    try { $null = [System.Data.SqlClient.SqlDataAdapter]::new($cmd).Fill($table) }
    catch { throw "TMW query failed on $SqlServer/$SqlDatabase ($CommandText): $($_.Exception.InnerException.Message ?? $_.Exception.Message)" }
    return , $table
}

# SQL value -> text, the same shape as a CSV cell
function ConvertFrom-SqlValue($Value) {
    if ($null -eq $Value -or $Value -is [DBNull]) { return '' }
    if ($Value -is [datetime]) { return $Value.ToString('yyyy-MM-dd HH:mm:ss') }
    if ($Value -is [decimal] -or $Value -is [double]) { return $Value.ToString([Globalization.CultureInfo]::InvariantCulture) }
    return "$Value".Trim()
}

# TMW invoice lines: ns.usp_GetInvoiceLinesForNetSuite ('Procedures') or the same query inline ('Tables').
# Column names confirmed from orders 1000134 / 1000178:
#   invoiceheader  -> invoice number, apply-to, bill-to, bill date, BL#, rev type (Service Type), revtype2 (Profit Center)
#   orderheader    -> trailer type (Mode)
#   labelfile      -> the names for those three codes (matched to NetSuite by name)
#   invoicedetail  -> charge code, quantity, rate, amount
function Get-TmwRowsFromSql {
    param([string]$Invoice, [Nullable[datetime]]$After)
    $conn = New-TmwConnection
    try {
        # Keep this text identical to sql\usp_GetInvoiceLinesForNetSuite.sql (same parameter names)
        $table = Invoke-TmwProcedureOrText $conn $SqlInvoiceLinesProcedure @"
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
WHERE (@InvoiceNumber IS NOT NULL AND ih.ivh_invoicenumber = @InvoiceNumber)
   OR (@InvoiceNumber IS NULL AND ih.ivh_invoicestatus IN (@Status1, @Status2) AND (@After IS NULL OR ih.ivh_printdate >= @After OR ih.last_updatedate >= @After))
ORDER BY ih.ivh_invoicenumber, ivd.ivd_sequence
"@ @{
            '@InvoiceNumber' = @([System.Data.SqlDbType]::VarChar, 12, $(if ($Invoice) { $Invoice } else { $null }))
            '@Status1'       = @([System.Data.SqlDbType]::VarChar, 6, $TmwStatusesToSend[0])
            '@Status2'       = @([System.Data.SqlDbType]::VarChar, 6, $(if ($TmwStatusesToSend.Count -gt 1) { $TmwStatusesToSend[1] } else { $TmwStatusesToSend[0] }))
            '@After'         = @([System.Data.SqlDbType]::DateTime, $null, $(if ($null -ne $After) { [datetime]$After } else { $null }))
        }
    } finally { $conn.Dispose() }

    # The procedure must return every column this script reads (an older version of it won't have newer columns)
    $expected = 'InvoiceNumber', 'ApplyToRaw', 'BillTo', 'BillDate', 'DeliveryDate', 'RefNumber', 'ProfitCenter', 'RevType', 'TrailerType',
                'ProfitCenterName', 'RevTypeName', 'TrailerTypeName', 'TransferDate', 'MoveNumber', 'ChargeCode', 'Description', 'Quantity', 'Rate', 'Amount'
    $missingCols = @($expected | Where-Object { -not $table.Columns.Contains($_) })
    if ($missingCols.Count -gt 0) {
        $from = if ($TmwSqlMode -eq 'Procedures') { "$SqlInvoiceLinesProcedure on $SqlServer is older than this script - run the current usp_GetInvoiceLinesForNetSuite.sql in SSMS" } else { 'the inline query' }
        throw "TMW data is missing column(s) $($missingCols -join ', '): $from."
    }

    if ($Invoice -and $table.Rows.Count -eq 0) { throw "TMW invoice $Invoice not found (or has no lines)." }
    if (-not $Invoice) {
        $count = @($table.Rows | ForEach-Object { "$($_['InvoiceNumber'])".Trim() } | Sort-Object -Unique).Count
        $window = if ($null -ne $After) { ", printed/updated on/after $(([datetime]$After).ToString('yyyy-MM-dd'))" } else { '' }
        Write-Host "TMW: $count invoice(s), $($table.Rows.Count) line(s) in status $($TmwStatusesToSend -join '/')$window."
    }
    foreach ($r in $table.Rows) {
        $number  = ConvertFrom-SqlValue $r['InvoiceNumber']
        $applyTo = ConvertFrom-SqlValue $r['ApplyToRaw']
        $row = [pscustomobject]@{
            InvoiceNumber = $number
            Type          = ''                                           # from the sign of the total
            ApplyTo       = $(if ($applyTo -and $applyTo -ne $number) { $applyTo } else { '' })   # invoices point to themselves
            BillTo        = ConvertFrom-SqlValue $r['BillTo']
            BillDate      = ConvertFrom-SqlValue $r['BillDate']
            DeliveryDate  = ConvertFrom-SqlValue $r['DeliveryDate']
            RefNumber     = ConvertFrom-SqlValue $r['RefNumber']
            ProfitCenter  = ConvertFrom-SqlValue $r['ProfitCenter']
            RevType       = ConvertFrom-SqlValue $r['RevType']
            TrailerType   = ConvertFrom-SqlValue $r['TrailerType']
            ProfitCenterName = ConvertFrom-SqlValue $r['ProfitCenterName']
            RevTypeName      = ConvertFrom-SqlValue $r['RevTypeName']
            TrailerTypeName  = ConvertFrom-SqlValue $r['TrailerTypeName']
            TransferDate  = ConvertFrom-SqlValue $r['TransferDate']
            MoveNumber    = ConvertFrom-SqlValue $r['MoveNumber']
            ChargeCode    = ConvertFrom-SqlValue $r['ChargeCode']
            Description   = ConvertFrom-SqlValue $r['Description']
            Quantity      = ConvertFrom-SqlValue $r['Quantity']
            Rate          = ConvertFrom-SqlValue $r['Rate']
            Amount        = ConvertFrom-SqlValue $r['Amount']
        }
        if ($Invoice) {
            Write-Host ("TMW {0}: applyto {1}, billto {2}, PC {3} ({4}), ST {5} ({6}), trailer {7} ({8}) | {9} qty {10} x {11} = {12}" -f $number, $applyTo, $row.BillTo, $row.ProfitCenterName, $row.ProfitCenter, $row.RevTypeName, $row.RevType, $row.TrailerTypeName, $row.TrailerType, $row.ChargeCode, $row.Quantity, $row.Rate, $row.Amount) -ForegroundColor DarkGray
        }
        $row
    }
}

# TMW dbo.company rows for the given company IDs (bill-tos), keyed by upper-case cmp_id
# Sets TMW status to XFR (procedure, or the same update inline in 'Tables' mode) for everything this run put in
# NetSuite, plus anything already in NetSuite that is still PRN. Never stops the run: a failure is noted on
# that record and it's retried on the next transfer.
function Update-TmwTransferred {
    if (-not $MarkTmwTransferred -or -not $script:DoApply -or $TmwSource -ne 'Sql' -or $script:SourceMode -eq 'Csv') { return }
    $targets = @($results | Where-Object { $_.Type -in 'Invoice', 'Credit' -and ($_.Status -like 'Created*' -or $_.Status -eq 'Skipped') })
    if ($targets.Count -eq 0) { return }
    $conn = New-TmwConnection
    $marked = 0
    try {
        foreach ($r in $targets) {
            try {
                # ns.usp_MarkInvoiceTransferredToNetSuite ('Procedures') or the same UPDATE inline ('Tables').
                # Inline SQL ignores @NetSuiteId; the procedure accepts it for later use.
                $out = Invoke-TmwProcedureOrText $conn $SqlMarkTransferredProcedure $SqlMarkTransferredText @{
                    '@InvoiceNumber' = @([System.Data.SqlDbType]::VarChar, 12, $r.InvoiceNumber)
                    '@NetSuiteId'    = @([System.Data.SqlDbType]::VarChar, 20, "$($r.NetSuiteId)")
                }
                $rows = if ($out.Rows.Count -gt 0) { [int]$out.Rows[0][0] } else { 0 }
                if ($rows -gt 0) { $marked++; $r.Message = (@($r.Message, 'TMW set to XFR') | Where-Object { $_ }) -join ' | ' }
            } catch {
                $r.Status = 'Created - verify'
                $r.Message = (@($r.Message, "In NetSuite, but TMW status NOT updated to XFR: $($_.Exception.Message)") | Where-Object { $_ }) -join ' | '
            }
        }
    } finally { $conn.Dispose() }
    Write-Host "TMW: $marked invoice(s) set to XFR." -ForegroundColor Cyan
}

function Get-TmwCompanies([string[]]$CompanyIds) {
    $found = @{}
    $ids = @($CompanyIds | Where-Object { $_ } | Sort-Object -Unique)
    if ($ids.Count -eq 0) { return $found }
    $conn = New-TmwConnection
    $rows = [System.Collections.Generic.List[System.Data.DataRow]]::new()
    try {
        # ns.usp_GetCompanyForNetSuite ('Procedures') or the same query inline ('Tables'), one bill-to at a time
        foreach ($id in $ids) {
            $table = Invoke-TmwProcedureOrText $conn $SqlCompanyProcedure @"
SELECT c.cmp_id, c.cmp_name, c.cmp_address1, c.cmp_address2, c.cmp_address3,
       c.cty_nmstct, c.cmp_state, c.cmp_zip, c.cmp_country, c.cmp_active
FROM dbo.company AS c
WHERE c.cmp_id = @CompanyId
"@ @{ '@CompanyId' = @([System.Data.SqlDbType]::VarChar, 12, $id) }
            foreach ($r in $table.Rows) { $rows.Add($r) }
        }
    } finally { $conn.Dispose() }
    foreach ($r in $rows) {
        $found[(ConvertFrom-SqlValue $r['cmp_id']).ToUpper()] = [pscustomobject]@{
            Id = ConvertFrom-SqlValue $r['cmp_id']; Name = ConvertFrom-SqlValue $r['cmp_name']
            Address1 = ConvertFrom-SqlValue $r['cmp_address1']; Address2 = ConvertFrom-SqlValue $r['cmp_address2']; Address3 = ConvertFrom-SqlValue $r['cmp_address3']
            CityStateCountry = ConvertFrom-SqlValue $r['cty_nmstct']; State = ConvertFrom-SqlValue $r['cmp_state']
            Zip = ConvertFrom-SqlValue $r['cmp_zip']; Country = ConvertFrom-SqlValue $r['cmp_country']; Active = ConvertFrom-SqlValue $r['cmp_active']
        }
    }
    return $found
}

# NetSuite customer body from a TMW company row
function New-CustomerBody($Company, [string]$SubsidiaryId, [string]$CategoryId, [string]$TermsId) {
    $clean = { param($v) if ($v -and $v -notin 'UNKNOWN', 'UNK', 'NULL') { $v } else { '' } }
    $city = & $clean (("$($Company.CityStateCountry)" -split ',')[0]).Trim()       # "Dallas,TX/" -> "Dallas"
    $countryKey = "$($Company.Country)".Trim().ToUpper()
    $country = if ($CountryCodes.ContainsKey($countryKey)) { $CountryCodes[$countryKey] } else { 'US' }
    $address = [ordered]@{ addressee = $Company.Name; country = @{ id = $country } }
    foreach ($pair in @(@('addr1', $Company.Address1), @('addr2', $Company.Address2), @('addr3', $Company.Address3), @('city', $city), @('state', $Company.State), @('zip', $Company.Zip))) {
        $v = & $clean $pair[1]
        if ($v) { $address[$pair[0]] = $v }
    }
    return [ordered]@{
        externalId  = $Company.Id
        autoName    = $false          # untick "Auto" so NetSuite keeps the TMW code instead of the next CUST- number
        entityId    = $Company.Id
        isPerson    = $false
        companyName = $Company.Name
        subsidiary  = @{ id = $SubsidiaryId }
        category    = @{ id = $CategoryId }
        terms       = @{ id = $TermsId }
        addressBook = @{ items = @( [ordered]@{ defaultBilling = $true; defaultShipping = $true; addressBookAddress = $address } ) }
    }
}

function Get-TmwRowsFromApi {
    param([string]$Invoice, [Nullable[datetime]]$After)
    $apiItem = Get-OnePasswordItem $NussbaumDataOpItem
    $tenant = Get-OnePasswordValue $apiItem $OpFieldApiTenantId
    $token = Invoke-RestMethod -Method Post -Uri "https://login.microsoftonline.com/$tenant/oauth2/v2.0/token" -ContentType 'application/x-www-form-urlencoded' -Body @{
        grant_type = 'client_credentials'
        client_id = Get-OnePasswordValue $apiItem $OpFieldApiClientId
        client_secret = Get-OnePasswordValue $apiItem $OpFieldApiClientSecret
        scope = Get-OnePasswordValue $apiItem $OpFieldApiScope
    }
    $apiItem = $null
    $query = if ($Invoice) { "InvoiceNumber=$([uri]::EscapeDataString($Invoice))" } else { "TransferredAfter=$($After.ToString('yyyy-MM-dd'))" }
    $uri = "$($NussbaumDataBaseUrl.TrimEnd('/'))/$NussbaumDataEntity`?$query"
    $rows = @()
    while ($uri) {
        $page = Invoke-RestMethod -Method Get -Uri $uri -Headers @{ Authorization = "Bearer $($token.access_token)" }
        $rows += $page.value
        $uri = $page.nextLink
    }
    return $rows
}

$results = [System.Collections.Generic.List[object]]::new()
function Add-Result($Doc, [string]$Status, [string]$NetSuiteId, [string]$Message) {
    $results.Add([pscustomobject]@{
        InvoiceNumber = $Doc.InvoiceNumber; Type = $Doc.Type; ApplyTo = $Doc.ApplyTo; BillTo = $Doc.BillTo
        Total = $Doc.Total; ApplyAmount = $Doc.ApplyAmount; Status = $Status; NetSuiteId = $NetSuiteId; Message = $Message
    })
}
function Save-Results {
    $results | Export-Csv -Path $resultPath
    Write-Host "`nResults written to $resultPath"
}


# ---------- Error log, email and pop-ups ----------
# Calendar pop-up; falls back to typing a date if the pop-up can't open.
# Writes TMW_NetSuite_Errors_<date_time>.log next to the script when anything went wrong
function Write-ErrorLog {
    $problems = @($results | Where-Object { $_.Status -in 'Error', 'Failed', 'Created - verify', 'Not created' })
    if ($problems.Count -eq 0 -and -not $script:FatalError) { return }
    $log = [System.Collections.Generic.List[string]]::new()
    $log.Add('TMW -> NetSuite transfer - errors')
    $log.Add("Run:         $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    $log.Add("User:        $env:USERNAME")
    $log.Add("Environment: $Environment")
    $log.Add("Source:      $($script:SourceText)")
    $log.Add("Results CSV: $resultPath")
    $log.Add('')
    if ($script:FatalError) {
        $log.Add("RUN STOPPED: $($script:FatalError.Exception.Message)")
        $log.Add("  at $($script:FatalError.InvocationInfo.PositionMessage -replace "`r?`n", ' ')")
        $log.Add('')
    }
    foreach ($p in $problems) {
        $log.Add(("{0,-12} {1,-8} {2,-17} {3}" -f $p.InvoiceNumber, $p.Type, $p.Status, $p.Message))
    }
    try {
        Set-Content -Path $errorLogPath -Value $log -Encoding utf8
        Write-Host "Error log written to $errorLogPath" -ForegroundColor Red
    } catch {
        Write-Host "Couldn't write the error log to $errorLogPath : $($_.Exception.Message)" -ForegroundColor Red
    }
}

# Emails a summary of the run (counts + one row per record) through Outlook, with the results CSV
# and error log attached. Sent for every run that tried to send something, and for runs that stopped.
function Send-RunSummary {
    if (-not $SummaryEmailTo) { return }
    if (-not $script:DoApply -and -not $EmailDryRuns) { return }
    if ($results.Count -eq 0 -and -not $script:FatalError) { return }      # cancelled / nothing found

    $count = { param($status) @($results | Where-Object { $_.Status -like $status }).Count }
    $created = & $count 'Created*'; $skipped = & $count 'Skipped'
    $problems = @($results | Where-Object { $_.Status -in 'Error', 'Failed', 'Created - verify', 'Not created' }).Count
    $headline = if ($script:FatalError) { 'STOPPED' } elseif ($problems) { "$created created, $problems need attention" } else { "$created created, $skipped already in NetSuite" }
    $mode = if ($script:DoApply) { '' } else { ' (dry run)' }
    $subject = "TMW -> NetSuite ($Environment)$mode`: $headline"

    $enc = { param($v) [System.Net.WebUtility]::HtmlEncode("$v") }
    $color = @{ 'Created' = '#1a7f37'; 'Skipped' = '#6e7781'; 'Dry run' = '#0969da'; 'Created - verify' = '#9a6700'; 'Not created' = '#9a6700'; 'Error' = '#cf222e'; 'Failed' = '#cf222e' }
    $rows = foreach ($r in $results) {
        $c = if ($color.ContainsKey($r.Status)) { $color[$r.Status] } else { '#24292f' }
        "<tr><td>$(& $enc $r.InvoiceNumber)</td><td>$(& $enc $r.Type)</td><td>$(& $enc $r.BillTo)</td><td style='text-align:right'>$(& $enc $r.Total)</td><td>$(& $enc $r.ApplyTo)</td><td style='text-align:right'>$(& $enc $r.ApplyAmount)</td><td style='color:$c;font-weight:600'>$(& $enc $r.Status)</td><td>$(& $enc $r.NetSuiteId)</td><td>$(& $enc $r.Message)</td></tr>"
    }
    $fatal = if ($script:FatalError) { "<p style='color:#cf222e'><b>Run stopped:</b> $(& $enc $script:FatalError.Exception.Message)</p>" } else { '' }
    $html = @"
<div style="font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#24292f">
<p><b>$(& $enc $subject)</b></p>
<p>Run: $(Get-Date -Format 'yyyy-MM-dd HH:mm') by $(& $enc $env:USERNAME)<br>Source: $(& $enc $script:SourceText)<br>
Created: $created &nbsp; Already in NetSuite: $skipped &nbsp; Need attention: $problems</p>
$fatal
<table cellpadding="4" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#d0d7de;font-size:12px">
<tr style="background:#f6f8fa"><th>Number</th><th>Type</th><th>Bill-to</th><th>Total</th><th>Apply to</th><th>Applied</th><th>Status</th><th>NetSuite ID</th><th>Notes</th></tr>
$($rows -join "`n")
</table>
<p style="color:#6e7781">Results CSV and error log (if any) attached.</p>
</div>
"@
    try {
        $outlook = New-Object -ComObject Outlook.Application
        $mail = $outlook.CreateItem(0)
        $mail.To = $SummaryEmailTo
        $mail.Subject = $subject
        $mail.HTMLBody = $html
        foreach ($file in @($resultPath, $errorLogPath)) { if ($file -and (Test-Path $file)) { [void]$mail.Attachments.Add($file) } }
        $mail.Send()
        Write-Host "Summary emailed to $SummaryEmailTo" -ForegroundColor Cyan
    } catch {
        Write-Host "Couldn't email the summary through Outlook ($($_.Exception.Message)). The results CSV and error log are still saved." -ForegroundColor Yellow
    }
}

# Message box kept on top of other windows (with the console hidden it would otherwise open behind them)
function Show-Popup([string]$Text, [string]$Buttons = 'OK', [string]$Icon = 'Information', [string]$DefaultButton = 'Button1') {
    Add-Type -AssemblyName System.Windows.Forms
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true; $owner.ShowInTaskbar = $false; $owner.Opacity = 0; $owner.StartPosition = 'CenterScreen'
    $owner.Show(); $owner.Activate()
    try { return [System.Windows.Forms.MessageBox]::Show($owner, $Text, 'TMW -> NetSuite transfer', $Buttons, $Icon, $DefaultButton) }
    finally { $owner.Close(); $owner.Dispose() }
}

# Transfer button confirmation: summary + Yes/No (No is the default), with a "Show details" section listing
# everything that will be created. Returns $true only when Yes is clicked.
function Show-TransferConfirm([string]$Question, [string]$Summary, [string]$Details) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    try { [System.Windows.Forms.Application]::EnableVisualStyles() } catch { }
    $form = [System.Windows.Forms.Form]::new()
    $form.AutoScaleDimensions = [System.Drawing.SizeF]::new(96, 96)
    $form.AutoScaleMode   = [System.Windows.Forms.AutoScaleMode]::Dpi
    $form.Text            = 'TMW -> NetSuite transfer'
    $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
    $form.MaximizeBox = $false; $form.MinimizeBox = $false
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $form.TopMost = $true                                   # don't open behind other windows
    $form.Font = [System.Drawing.Font]::new('Segoe UI', 9.75)
    $form.ClientSize = [System.Drawing.Size]::new(720, 190)

    $title = [System.Windows.Forms.Label]::new()
    $title.Location = [System.Drawing.Point]::new(16, 14); $title.Size = [System.Drawing.Size]::new(688, 26)
    $title.Font = [System.Drawing.Font]::new('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
    $title.Text = $Question

    $label = [System.Windows.Forms.Label]::new()
    $label.Location = [System.Drawing.Point]::new(16, 46); $label.Size = [System.Drawing.Size]::new(688, 86)
    $label.Font = [System.Drawing.Font]::new('Consolas', 10)       # fixed width so the numbers line up
    $label.Text = $Summary

    $toggle = [System.Windows.Forms.Button]::new()
    $toggle.Location = [System.Drawing.Point]::new(16, 144); $toggle.Size = [System.Drawing.Size]::new(140, 32)
    $toggle.Text = "Show details $([char]0x25BC)"

    $yes = [System.Windows.Forms.Button]::new()
    $yes.Location = [System.Drawing.Point]::new(520, 144); $yes.Size = [System.Drawing.Size]::new(88, 32)
    $yes.Text = '&Yes'; $yes.DialogResult = [System.Windows.Forms.DialogResult]::Yes

    $no = [System.Windows.Forms.Button]::new()
    $no.Location = [System.Drawing.Point]::new(616, 144); $no.Size = [System.Drawing.Size]::new(88, 32)
    $no.Text = '&No'; $no.DialogResult = [System.Windows.Forms.DialogResult]::No

    $box = [System.Windows.Forms.TextBox]::new()
    $box.Location = [System.Drawing.Point]::new(16, 188); $box.Size = [System.Drawing.Size]::new(688, 320)
    $box.Multiline = $true; $box.ReadOnly = $true; $box.WordWrap = $false
    $box.ScrollBars = [System.Windows.Forms.ScrollBars]::Both
    $box.Font = [System.Drawing.Font]::new('Consolas', 9)
    $box.Text = $Details -replace "`r?`n", "`r`n"
    $box.Visible = $false

    $form.Controls.AddRange(@($title, $label, $toggle, $yes, $no, $box))
    $form.AcceptButton = $no; $form.CancelButton = $no       # Enter / Esc = No; Yes must be clicked
    $collapsed = $form.ClientSize.Height
    $toggle.Add_Click({
        $box.Visible = -not $box.Visible
        if ($box.Visible) {
            $form.ClientSize = [System.Drawing.Size]::new($form.ClientSize.Width, $box.Bottom + $toggle.Top - $label.Bottom)
            $toggle.Text = "Hide details $([char]0x25B2)"
        } else {
            $form.ClientSize = [System.Drawing.Size]::new($form.ClientSize.Width, $collapsed)
            $toggle.Text = "Show details $([char]0x25BC)"
        }
    }.GetNewClosure())
    $form.Add_Shown({ $form.Activate(); $no.Focus() }.GetNewClosure())
    try { return ($form.ShowDialog() -eq [System.Windows.Forms.DialogResult]::Yes) }
    finally { $form.Dispose() }
}

# Hidden (shortcut) runs: one pop-up at the end saying how it went
function Show-FinalPopup {
    if ($script:Cancelled) { return }
    $created  = @($results | Where-Object { $_.Status -like 'Created*' -and $_.Type -ne 'Customer' }).Count
    $problems = @($results | Where-Object { $_.Status -in 'Error', 'Failed', 'Created - verify', 'Not created' })
    if ($script:FatalError) {
        $text = "The transfer stopped:`n`n$($script:FatalError.Exception.Message)`n`nDetails: $errorLogPath"; $icon = 'Error'
    } elseif ($problems.Count -gt 0 -and $created -eq 0) {
        $text = "Nothing was transferred. $(@($problems | Where-Object Status -eq 'Error').Count) invoice(s) need fixing first.`n`nThe summary email and the error log list them:`n$errorLogPath"; $icon = 'Warning'
    } elseif ($problems.Count -gt 0) {
        $text = "$created transferred, but $($problems.Count) need a look.`n`nSee the summary email or:`n$errorLogPath"; $icon = 'Warning'
    } elseif ($script:FoundNothing) {
        $text = 'There are no printed invoices waiting to transfer.'; $icon = 'Information'
    } else {
        $text = "$created invoice(s) transferred to NetSuite.`n`nA summary was emailed to $SummaryEmailTo."; $icon = 'Information'
    }
    try { [void](Show-Popup $text 'OK' $icon) } catch { }
}

function Invoke-Transfer {
# =====================================================================================
# 1. READ TMW ROWS
# =====================================================================================
$modeText = if ($script:DoApply) { '[SEND]' } else { '[DRY RUN]' }
Write-Host "`n=== TMW -> NetSuite invoices and credit memos ($Environment) $modeText ===" -ForegroundColor Cyan
$rawRows = @()
switch ($script:SourceMode) {
    'Csv' {
        if (-not (Test-Path $SourceCsv)) { throw "Source file not found: $SourceCsv" }
        $script:SourceText = $SourceCsv
        $rawRows = @(Import-Csv -Path $SourceCsv)
    }
    'Single' {
        $script:SourceText = "TMW ($TmwSource), invoice $InvoiceNumber"
        $rawRows = @(Get-TmwRows -Invoice $InvoiceNumber)
    }
    'Batch' {
        $script:SourceText = "TMW ($TmwSource), transferred on/after $($TransferredAfter.ToString('yyyy-MM-dd'))"
        $rawRows = @(Get-TmwRows -After $TransferredAfter)
    }
    'SinceLastRun' {
        # Transfer button: everything in the send status, no dates (already-sent ones are skipped)
        if (-not (Test-TmwSourceReady)) { throw "TMW source '$TmwSource' isn't set up - the Transfer button needs it." }
        $script:SourceText = "TMW ($TmwSource), status $($TmwStatusesToSend -join '/')"
        $rawRows = @(Get-TmwRows -After $null)
    }
}
Write-Host "Source: $($script:SourceText)"
if ($rawRows.Count -eq 0) { $script:FoundNothing = $true; Write-Host 'Nothing found. Nothing to do.'; return }

$required = 'InvoiceNumber', 'BillTo', 'ProfitCenter', 'RevType', 'TrailerType', 'ChargeCode', 'Amount'
$present = $rawRows[0].PSObject.Properties.Name
$missing = $required | Where-Object { $present -notcontains $_ }
if ($missing) { throw "Source is missing column(s): $($missing -join ', '). Columns present: $($present -join ', ')" }
function Get-Col($Row, [string]$Name) { if ($Row.PSObject.Properties.Name -contains $Name) { "$($Row.$Name)".Trim() } else { '' } }

$lines = @(foreach ($r in $rawRows) {
    [pscustomobject]@{
        InvoiceNumber = Get-Col $r 'InvoiceNumber'; Type = Get-Col $r 'Type'; ApplyTo = Get-Col $r 'ApplyTo'
        BillTo = Get-Col $r 'BillTo'; BillDate = Get-Col $r 'BillDate'; DeliveryDate = Get-Col $r 'DeliveryDate'; RefNumber = Get-Col $r 'RefNumber'
        ProfitCenter = Get-Col $r 'ProfitCenter'; RevType = Get-Col $r 'RevType'; TrailerType = Get-Col $r 'TrailerType'
        ProfitCenterName = Get-Col $r 'ProfitCenterName'; RevTypeName = Get-Col $r 'RevTypeName'; TrailerTypeName = Get-Col $r 'TrailerTypeName'
        MoveNumber = Get-Col $r 'MoveNumber'; TransferDate = Get-Col $r 'TransferDate'
        ChargeCode = Get-Col $r 'ChargeCode'; Description = Get-Col $r 'Description'
        Quantity = Get-Col $r 'Quantity'; Rate = Get-Col $r 'Rate'; Amount = Get-Col $r 'Amount'
    }
})
# Invoice-number order: A before B before C
# Oldest transfer first, then invoice number (so 1000178A comes before 1000178B)
$documents = @($lines | Group-Object InvoiceNumber | Sort-Object @{ Expression = {
        $d = [datetime]::MaxValue
        foreach ($t in $_.Group.TransferDate) { $x = [datetime]::MinValue; if ([datetime]::TryParse("$t", [Globalization.CultureInfo]::GetCultureInfo('en-US'), [Globalization.DateTimeStyles]::None, [ref]$x) -and $x -lt $d) { $d = $x } }
        $d } }, Name)
Write-Host "Read $($lines.Count) line(s) across $($documents.Count) document(s)."

# =====================================================================================
# 2. CONNECT TO NETSUITE
# =====================================================================================
$accountId = $AccountIds[$Environment]
$opItemName = $NetSuiteOpItems[$Environment]
if (-not $opItemName) { throw "No 1Password item configured for $Environment. Set `$NetSuiteOpItems['$Environment'] at the top of the script." }
$opItem = Get-OnePasswordItem $opItemName
$script:ClientId      = Get-OnePasswordValue $opItem $OpFieldClientId
$script:CertificateId = Get-OnePasswordValue $opItem $OpFieldCertificateId
$script:PrivateKeyPem = Get-OnePasswordValue $opItem $OpFieldPrivateKey
$opAccountId          = Get-OnePasswordValue $opItem $OpFieldAccountId
$opItem = $null
$hostAccount = $accountId.ToLower().Replace('_', '-')
if ($opAccountId.Trim().ToLower().Replace('_', '-') -ne $hostAccount) {
    throw "1Password item '$opItemName' is for NetSuite account '$opAccountId', but this run targets $Environment ($accountId). Nothing was sent."
}
$script:TokenUrl = "https://$hostAccount.suitetalk.api.netsuite.com/services/rest/auth/oauth2/v1/token"
$script:RestBase = "https://$hostAccount.suitetalk.api.netsuite.com/services/rest"
Write-Host "Connecting to NetSuite account $accountId..."
$null = Get-AuthHeader
Write-Host 'Connected.' -ForegroundColor Green

# =====================================================================================
# 3. LOOK UP EVERYTHING BY EXTERNAL ID
# =====================================================================================
Write-Host 'Looking up existing transactions, customers, items and dimensions...'
$docKeys  = @($documents.Name) + @($lines.ApplyTo)
# Every name and code that could match (names first, codes as the external-ID fallback)
$pcKeys   = @($lines | ForEach-Object { Get-MappedName $_.ProfitCenterName $ProfitCenterNameMap; $_.ProfitCenter } | Where-Object { $_ })
$stKeys   = @($lines | ForEach-Object { Get-MappedName $_.RevTypeName $ServiceTypeNameMap; $_.RevType } | Where-Object { $_ })
$modeKeys = @($lines | ForEach-Object { Get-MappedName $_.TrailerTypeName $ModeNameMap; $_.TrailerType } | Where-Object { $_ })

$tranIndex = New-Index (Get-ByExternalId "SELECT t.id, t.externalid, t.type, t.entity, t.subsidiary, t.foreignamountunpaid FROM transaction t WHERE t.type IN ('CustInvc','CustCred') AND t.externalid IN ({0})" $docKeys)
$custIndex = New-Index (Get-ByExternalId "SELECT c.id, c.externalid, c.subsidiary FROM customer c WHERE UPPER(c.externalid) IN ({0})" @($lines.BillTo) -Upper)

# Bill-tos not in NetSuite yet: plan to create them from TMW dbo.company
$newCustomers = @{}        # upper-case cmp_id -> @{ Company; Body }
$missingBillTos = @($lines.BillTo | Where-Object { $_ -and -not $custIndex.ContainsKey($_.ToUpper()) } | Sort-Object -Unique)
if ($missingBillTos.Count -gt 0 -and $CreateMissingCustomers -and $TmwSource -eq 'Sql' -and (Test-TmwSourceReady)) {
    $category = @(Invoke-SuiteQL "SELECT c.id FROM customercategory c WHERE c.isinactive = 'F' AND c.name = '$($NewCustomerCategoryName.Replace("'", "''"))'")
    $terms    = @(Invoke-SuiteQL "SELECT t.id FROM term t WHERE t.isinactive = 'F' AND t.name = '$($NewCustomerTermsName.Replace("'", "''"))'")
    $sub      = @(Invoke-SuiteQL "SELECT s.id FROM subsidiary s WHERE s.externalid = '$($NewCustomerSubsidiaryExternalId.Replace("'", "''"))'")
    if ($category.Count -ne 1) { throw "Customer category '$NewCustomerCategoryName' matched $($category.Count) NetSuite values; expected 1." }
    if ($terms.Count -ne 1)    { throw "Terms '$NewCustomerTermsName' matched $($terms.Count) NetSuite values; expected 1." }
    if ($sub.Count -ne 1)      { throw "Subsidiary with external ID '$NewCustomerSubsidiaryExternalId' matched $($sub.Count) records; expected 1." }
    $companies = Get-TmwCompanies $missingBillTos
    foreach ($b in $missingBillTos) {
        $company = $companies[$b.ToUpper()]
        if (-not $company -or -not $company.Name) { continue }    # stays an error below: not in NetSuite or TMW
        $newCustomers[$b.ToUpper()] = @{ Company = $company; Body = (New-CustomerBody $company "$($sub[0].id)" "$($category[0].id)" "$($terms[0].id)") }
    }
}
$itemIndex = New-Index (Get-ByExternalId "SELECT i.id, i.externalid FROM item i WHERE i.isinactive = 'F' AND UPPER(i.externalid) IN ({0})" @($lines.ChargeCode) -Upper)
$pcRows   = @(Get-ByExternalId "SELECT c.id, c.name, c.externalid FROM classification c WHERE c.isinactive = 'F' AND (UPPER(c.name) IN ({0}) OR UPPER(c.externalid) IN ({0}))" $pcKeys -Upper)
$stRows   = @(Get-ByExternalId "SELECT s.id, s.name, s.externalid FROM customrecord_cseg_appf_serv_type s WHERE s.isinactive = 'F' AND (UPPER(s.name) IN ({0}) OR UPPER(s.externalid) IN ({0}))" $stKeys -Upper)
$modeRows = @(Get-ByExternalId "SELECT m.id, m.name, m.externalid FROM customrecord_cseg_appf_mode m WHERE m.isinactive = 'F' AND (UPPER(m.name) IN ({0}) OR UPPER(m.externalid) IN ({0}))" $modeKeys -Upper)
$pcIndex   = @{ Name = (New-NameIndex $pcRows);   Ext = (New-Index $pcRows) }
$stIndex   = @{ Name = (New-NameIndex $stRows);   Ext = (New-Index $stRows) }
$modeIndex = @{ Name = (New-NameIndex $modeRows); Ext = (New-Index $modeRows) }

$invoiceType = @(Invoke-SuiteQL "SELECT l.id FROM customlist_invoice_type l WHERE l.name = '$InvoiceTypeName' AND l.isinactive = 'F'")
if ($invoiceType.Count -ne 1) { throw "Invoice Type '$InvoiceTypeName' matched $($invoiceType.Count) list values; expected exactly 1." }
$invoiceTypeId = "$($invoiceType[0].id)"

# Dimensions on an existing NetSuite invoice (used for credits applied to it)
function Get-InvoiceDimensions([int]$InvoiceId) {
    $sets = @(Invoke-SuiteQL "SELECT DISTINCT tl.class, tl.cseg_appf_serv_type, tl.cseg_appf_mode FROM transactionline tl WHERE tl.transaction = $InvoiceId AND tl.mainline = 'F' AND tl.taxline = 'F' AND tl.item IS NOT NULL")
    if ($sets.Count -ne 1) { return @{ Error = "has $($sets.Count) different Profit Center / Service Type / Mode combinations on its lines" } }
    return @{ Pc = "$($sets[0].class)"; St = "$($sets[0].cseg_appf_serv_type)"; Mode = "$($sets[0].cseg_appf_mode)" }
}

# TMW name -> NetSuite value with the same name; else TMW code as external ID; else blank with a warning.
# Two NetSuite values with the same name is an error (can't tell which one).
function Resolve-Segment($Index, [string]$TmwName, [string]$TmwCode, [hashtable]$NameMap, [string]$What, $Errors, $Warnings) {
    $code = "$TmwCode".Trim()
    $name = Get-MappedName $TmwName $NameMap
    if (($BlankCodes -contains $code.ToUpper()) -and -not $name) { $Warnings.Add("$What is blank in TMW - left empty"); return '' }
    if ($code.ToUpper() -eq 'UNK') { $Warnings.Add("$What is UNKNOWN in TMW - left empty"); return '' }
    if ($name) {
        $hits = $Index.Name[$name.ToUpper()]
        if ($hits -and $hits.Count -gt 1) { $Errors.Add("$What '$name' matches $($hits.Count) NetSuite values by name"); return '' }
        if ($hits -and $hits.Count -eq 1) { return "$($hits[0].id)" }
    }
    if ($code) {
        $hits = $Index.Ext[$code.ToUpper()]
        if ($hits -and $hits.Count -eq 1) { return "$($hits[0].id)" }
    }
    $shown = if ($name) { "'$name' ($code)" } else { "'$code'" }
    $Warnings.Add("$What $shown has no NetSuite match - left blank")
    return ''
}

# =====================================================================================
# 4. VALIDATE THE WHOLE BATCH
# =====================================================================================
$plans = [System.Collections.Generic.List[object]]::new()
$plannedInvoices = @{}     # external ID -> plan, for credits applied to invoices created in this run

foreach ($group in $documents) {
    $docNumber = $group.Name
    $first = $group.Group[0]
    $errors = [System.Collections.Generic.List[string]]::new()
    $warnings = [System.Collections.Generic.List[string]]::new()
    # Invoice or credit: use Type if the source gives one, otherwise the sign of the total (negative = credit)
    $type = switch -Regex ($first.Type) { '^(?i)inv' { 'Invoice' } '^(?i)cr' { 'Credit' } default { '' } }
    if (-not $first.Type) {
        try {
            $sum = [decimal]0
            foreach ($l in $group.Group) { $n = ConvertTo-Number $l.Amount; if ($null -ne $n) { $sum += $n } }
            $type = if ($sum -lt 0) { 'Credit' } elseif ($sum -gt 0) { 'Invoice' } else { '' }
        } catch { $type = '' }
    }
    # A credit whose ApplyTo is itself has nothing to apply to
    if ($type -eq 'Credit' -and $first.ApplyTo -eq $docNumber) { foreach ($l in $group.Group) { $l.ApplyTo = '' } }
    foreach ($l in $group.Group) { $l.Type = $type }
    $doc = [pscustomobject]@{ InvoiceNumber = $docNumber; Type = $type; ApplyTo = $first.ApplyTo; BillTo = $first.BillTo; Total = ''; ApplyAmount = '' }

    if (-not $type) { Add-Result $doc 'Error' '' "Can't tell if this is an invoice or a credit (total is zero or Type '$($first.Type)' isn't Invoice/Credit)"; continue }

    # Already in NetSuite? skip (never update)
    $existing = $tranIndex[$docNumber.ToUpper()]
    if ($existing) { Add-Result $doc 'Skipped' "$($existing[0].id)" 'Already in NetSuite'; continue }

    foreach ($field in 'Type', 'ApplyTo', 'BillTo', 'BillDate', 'DeliveryDate', 'RefNumber', 'ProfitCenter', 'RevType', 'TrailerType') {
        $distinct = @($group.Group.$field | Sort-Object -Unique)
        if ($distinct.Count -gt 1) { $errors.Add("Lines disagree on ${field}: $($distinct -join ', ')") }
    }

    $cust = Resolve-One $custIndex $first.BillTo 'Customer'
    if ($cust.Error -and $newCustomers.ContainsKey("$($first.BillTo)".ToUpper())) {
        # Created from TMW before this document; "new:<cmp_id>" is swapped for the real ID at create time
        $cust = @{ Row = [pscustomobject]@{ id = "new:$("$($first.BillTo)".ToUpper())" } }
        $warnings.Add("new customer $($first.BillTo) will be created")
    }
    if ($cust.Error) { $errors.Add("$($cust.Error) - and not found in TMW dbo.company to create it") }

    # Delivery date is the posting date (tranDate); bill date goes to Date Billed. Both are required.
    $billDate = ConvertTo-TmwDate $first.BillDate 'bill date (Date Billed)' $errors
    $postDate = ConvertTo-TmwDate $first.DeliveryDate 'delivery date (posting date)' $errors

    # ---- Dimensions ----
    $pcId = ''; $stId = ''; $modeId = ''
    $applyToInvoiceId = $null; $applyToPlan = $null; $unpaidNow = $null; $orphanCredit = $false
    if ($type -eq 'Invoice') {
        if ($first.ApplyTo) { $warnings.Add("ApplyTo '$($first.ApplyTo)' ignored on an invoice") }
        $pcId   = Resolve-Segment $pcIndex   $first.ProfitCenterName $first.ProfitCenter $ProfitCenterNameMap 'Profit Center' $errors $warnings
        $stId   = Resolve-Segment $stIndex   $first.RevTypeName      $first.RevType      $ServiceTypeNameMap  'Service Type'  $errors $warnings
        $modeId = Resolve-Segment $modeIndex $first.TrailerTypeName  $first.TrailerType  $ModeNameMap         'Mode'          $errors $warnings
    } else {
        # Credits take their dimensions from the invoice they're applied to
        if (-not $first.ApplyTo) { $errors.Add('Credit has no ApplyTo invoice') }
        elseif ($plannedInvoices.ContainsKey($first.ApplyTo.ToUpper())) {
            $applyToPlan = $plannedInvoices[$first.ApplyTo.ToUpper()]
            $pcId = $applyToPlan.PcId; $stId = $applyToPlan.StId; $modeId = $applyToPlan.ModeId
            if ($cust.Row -and "$($cust.Row.id)" -ne "$($applyToPlan.CustomerId)") { $errors.Add("ApplyTo invoice $($first.ApplyTo) is for a different customer") }
        } else {
            $inv = Resolve-One $tranIndex $first.ApplyTo 'ApplyTo invoice'
            if ($inv.Error -and -not $tranIndex[$first.ApplyTo.ToUpper()]) {
                # Original invoice was never sent to NetSuite (e.g. billed before go-live):
                # create the credit unapplied, with its own TMW dimensions, and flag it for AR
                $orphanCredit = $true
                $warnings.Add("Invoice $($first.ApplyTo) is not in NetSuite - credit created UNAPPLIED for AR to handle")
                $pcId   = Resolve-Segment $pcIndex   $first.ProfitCenterName $first.ProfitCenter $ProfitCenterNameMap 'Profit Center' $errors $warnings
                $stId   = Resolve-Segment $stIndex   $first.RevTypeName      $first.RevType      $ServiceTypeNameMap  'Service Type'  $errors $warnings
                $modeId = Resolve-Segment $modeIndex $first.TrailerTypeName  $first.TrailerType  $ModeNameMap         'Mode'          $errors $warnings
            }
            elseif ($inv.Error) { $errors.Add($inv.Error) }
            elseif ($inv.Row.type -ne 'CustInvc') { $errors.Add("ApplyTo $($first.ApplyTo) is not an invoice") }
            else {
                $applyToInvoiceId = [int]$inv.Row.id
                $unpaidNow = ConvertFrom-NsAmount $inv.Row.foreignamountunpaid
                if ($cust.Row -and "$($cust.Row.id)" -ne "$($inv.Row.entity)") { $errors.Add("ApplyTo invoice $($first.ApplyTo) is for a different customer") }
                $dims = Get-InvoiceDimensions $applyToInvoiceId
                if ($dims.Error) { $errors.Add("ApplyTo invoice $($first.ApplyTo) $($dims.Error)") }
                else { $pcId = $dims.Pc; $stId = $dims.St; $modeId = $dims.Mode }
            }
        }
    }

    # ---- Lines ----
    $sign = if ($type -eq 'Credit') { -1 } else { 1 }    # TMW credit lines are negative; NetSuite credit memo lines are positive
    $nsLines = [System.Collections.Generic.List[object]]::new()
    $total = [decimal]0
    foreach ($line in $group.Group) {
        try {
            $amount = ConvertTo-Number $line.Amount
            $qty    = ConvertTo-Number $line.Quantity
            $rate   = ConvertTo-Number $line.Rate
        } catch { $errors.Add("Can't read quantity/rate/amount on charge $($line.ChargeCode)"); continue }
        if ($null -eq $amount -or $amount -eq 0) { continue }            # zero-dollar stop/info lines
        $item = Resolve-One $itemIndex $line.ChargeCode 'Item (charge code)'
        if ($item.Error) { $errors.Add($item.Error); continue }
        $amount = $amount * $sign
        $total += $amount
        # Keep TMW quantity x rate when it adds up to the amount; otherwise 1 x amount
        if ($null -ne $qty -and $null -ne $rate -and $qty -ne 0 -and [Math]::Round(($qty * $sign) * $rate, 2) -eq $amount) {
            $q = [double]($qty * $sign); $r = [double]$rate
        } else { $q = 1; $r = [double]$amount }
        $nsLine = [ordered]@{ item = @{ id = "$($item.Row.id)" }; quantity = $q; rate = $r; amount = [double]$amount }
        if ($line.Description -and $line.Description -ne 'UNKNOWN') { $nsLine.description = $line.Description }
        if ($pcId)   { $nsLine.class               = @{ id = $pcId } }
        if ($stId)   { $nsLine.cseg_appf_serv_type = @{ id = $stId } }
        if ($modeId) { $nsLine.cseg_appf_mode      = @{ id = $modeId } }
        $nsLines.Add($nsLine)
    }
    if ($errors.Count -eq 0 -and $total -le 0) { $errors.Add("Total is $total - expected a positive $(if ($type -eq 'Credit') { 'credit' } else { 'invoice' }). Check the Amount signs.") }

    $applyAmount = ''
    if ($errors.Count -eq 0 -and $type -eq 'Credit' -and $orphanCredit) { $applyAmount = [decimal]0 }
    elseif ($errors.Count -eq 0 -and $type -eq 'Credit') {
        $openBefore = if ($applyToPlan) { [decimal]$applyToPlan.Total } else { $unpaidNow }
        $applyAmount = [Math]::Min($total, $openBefore)
        if ($openBefore -le 0) { $warnings.Add("Invoice $($first.ApplyTo) already paid - credit left UNAPPLIED (open credit)") }
        elseif ($applyAmount -lt $total) { $warnings.Add("Invoice only has $openBefore open - $($total - $applyAmount) stays as open credit") }
    }
    $doc.Total = $total; $doc.ApplyAmount = $applyAmount

    if ($errors.Count -gt 0) { Add-Result $doc 'Error' '' ($errors -join ' | '); continue }

    $body = [ordered]@{
        externalId      = $docNumber
        tranId          = $docNumber
        tranDate        = $postDate      # posting date = TMW delivery date
        entity          = @{ id = "$($cust.Row.id)" }
        custbody_billto = $first.BillTo
        item            = @{ items = $nsLines }
    }
    if ($billDate)        { $body.custbody_date_billed = $billDate }
    if ($first.RefNumber) { $body.otherRefNum = $first.RefNumber }
    if ($first.MoveNumber -and $first.MoveNumber -ne '0') { $body.custbody_url_reference_id = $first.MoveNumber }   # TMW Move #
    if ($pcId)            { $body.class = @{ id = $pcId } }
    if ($stId)            { $body.cseg_appf_serv_type = @{ id = $stId } }
    if ($modeId)          { $body.cseg_appf_mode = @{ id = $modeId } }
    if ($type -eq 'Invoice') {
        $body.custbody_invoice_type = @{ id = $invoiceTypeId }
    } else {
        $body.memo = "TMW credit memo $docNumber against $($first.ApplyTo)"
        $body.autoApply = $false
    }

    $plan = [pscustomobject]@{
        InvoiceNumber = $docNumber; Type = $type; ApplyTo = $first.ApplyTo; BillTo = $first.BillTo
        Total = $total; ApplyAmount = $applyAmount; CustomerId = "$($cust.Row.id)"
        PcId = $pcId; StId = $stId; ModeId = $modeId; Orphan = $orphanCredit; PostDate = $postDate
        Dims = "PC $(Get-DimensionName $(if ($first.ProfitCenterName) { $first.ProfitCenterName } else { $first.ProfitCenter })) / ST $(if ($first.RevTypeName) { $first.RevTypeName } else { $first.RevType }) / Mode $(if ($first.TrailerTypeName) { $first.TrailerTypeName } else { $first.TrailerType })"
        Warnings = ($warnings -join ' | '); Body = $body
    }
    if ($type -eq 'Credit' -and -not $orphanCredit) { $plan.Dims = "dims from $($first.ApplyTo)" }
    $plans.Add($plan)
    if ($type -eq 'Invoice') { $plannedInvoices[$docNumber.ToUpper()] = $plan }
}

# =====================================================================================
# 5. REPORT THE PLAN; STOP IF ANYTHING FAILED
# =====================================================================================
$errorCount = @($results | Where-Object Status -eq 'Error').Count
$skipCount  = @($results | Where-Object Status -eq 'Skipped').Count
Write-Host "`nReady to create: $($plans.Count)   Already in NetSuite: $skipCount   Errors: $errorCount   (posting date = TMW delivery date)"
foreach ($p in $plans) {
    $applyText = if ($p.Type -eq 'Credit') { "-> $($p.ApplyTo)  apply {0,10:N2}" -f $p.ApplyAmount } else { '' }
    Write-Host ("  {0,-10} {1,-7} {2,-10} {3} {4,10:N2}  {5,-26} {6}" -f $p.InvoiceNumber, $p.Type, $p.BillTo, $p.PostDate, $p.Total, $applyText, $p.Dims)
    if ($p.Warnings) { Write-Host "      ! $($p.Warnings)" -ForegroundColor Yellow }
}
$neededCustomers = @($plans | ForEach-Object { "$($_.Body.entity.id)" } | Where-Object { $_ -like 'new:*' } | ForEach-Object { $_.Substring(4) } | Sort-Object -Unique)
if ($neededCustomers.Count -gt 0) {
    Write-Host "New customers to create first: $($neededCustomers.Count)"
    foreach ($c in $neededCustomers) {
        $nc = $newCustomers[$c]; $a = $nc.Body.addressBook.items[0].addressBookAddress
        Write-Host ("  {0,-10} {1}  ({2}, {3})  {4} / {5}" -f $nc.Company.Id, $nc.Company.Name, $a.city, $a.state, $NewCustomerCategoryName, $NewCustomerTermsName)
    }
}
foreach ($e in ($results | Where-Object Status -eq 'Error')) { Write-Host "  ERROR $($e.InvoiceNumber): $($e.Message)" -ForegroundColor Red }

if ($errorCount -gt 0) {
    foreach ($p in $plans) { Add-Result $p 'Not created' '' 'Batch stopped - fix the errors and re-run' }
    Write-Host "`nNothing was created: fix the $errorCount error(s) above and re-run (all-or-nothing batch)." -ForegroundColor Red
    Save-Results; return
}
if (-not $script:DoApply) {
    foreach ($p in $plans) { Add-Result $p 'Dry run' '' $p.Warnings }
    Write-Host "`nDRY RUN - nothing was created. Re-run with -Apply to create these." -ForegroundColor Cyan
    Save-Results; return
}
if ($plans.Count -eq 0) { $script:FoundNothing = $true; Write-Host 'Nothing new to create.'; Update-TmwTransferred; Save-Results; return }

$confirmWord = if ($Environment -eq 'Production') { 'PRODUCTION' } else { 'YES' }
$customerText = if ($neededCustomers.Count -gt 0) { " (plus $($neededCustomers.Count) new customer(s))" } else { '' }
if ($script:TransferButton) {
    # "x invoices are about to transfer. Do you want to do this?"
    $invoiceCount = @($plans | Where-Object Type -eq 'Invoice').Count
    $creditCount  = @($plans | Where-Object Type -eq 'Credit').Count
    $invoiceTotal = ($plans | Where-Object Type -eq 'Invoice' | Measure-Object -Property Total -Sum).Sum
    $creditTotal  = ($plans | Where-Object Type -eq 'Credit'  | Measure-Object -Property Total -Sum).Sum
    $question = "$($plans.Count) invoices are about to transfer. Do you want to do this?"
    $summary  = ("Invoices:        {0,4}   {1,14:C2}`n" -f $invoiceCount, [decimal]$invoiceTotal) +
                ("Credit memos:    {0,4}   {1,14:C2}`n" -f $creditCount, [decimal]$creditTotal) +
                ("New customers:   {0,4}`n" -f $neededCustomers.Count) +
                "NetSuite: $Environment"

    # "Show details": everything that will be created, in the order it will be created
    $sb = [System.Text.StringBuilder]::new()
    if ($neededCustomers.Count -gt 0) {
        [void]$sb.AppendLine("NEW CUSTOMERS ($($neededCustomers.Count)) - created first ($NewCustomerCategoryName, $NewCustomerTermsName)")
        foreach ($c in $neededCustomers) {
            $nc = $newCustomers[$c]; $a = $nc.Body.addressBook.items[0].addressBookAddress
            [void]$sb.AppendLine(("  {0,-10} {1}  ({2}, {3})" -f $nc.Company.Id, $nc.Company.Name, $a.city, $a.state))
        }
        [void]$sb.AppendLine()
    }
    [void]$sb.AppendLine("INVOICES AND CREDIT MEMOS ($($plans.Count)) - posting date = TMW delivery date")
    [void]$sb.AppendLine(("  {0,-10} {1,-7} {2,-10} {3,-10} {4,12}  {5}" -f 'Number', 'Type', 'Bill-to', 'Posting', 'Amount', 'Details'))
    foreach ($p in $plans) {
        $what = if ($p.Type -eq 'Credit') { if ($p.Orphan) { "unapplied; $($p.Dims)" } else { "apply {0:N2} to {1}" -f $p.ApplyAmount, $p.ApplyTo } } else { $p.Dims }
        $billTo = if ("$($p.CustomerId)" -like 'new:*') { "$($p.BillTo)*" } else { $p.BillTo }
        [void]$sb.AppendLine(("  {0,-10} {1,-7} {2,-10} {3,-10} {4,12:N2}  {5}" -f $p.InvoiceNumber, $p.Type, $billTo, $p.PostDate, $p.Total, $what))
        if ($p.Warnings) { [void]$sb.AppendLine("      ! $($p.Warnings)") }
    }
    if ($neededCustomers.Count -gt 0) { [void]$sb.AppendLine(); [void]$sb.AppendLine('  * = new customer') }

    try {
        $go = Show-TransferConfirm $question $summary $sb.ToString()
    } catch {
        # Fall back to the plain message box, then to the console
        try {
            $reply = Show-Popup "$question`n`n($invoiceCount invoice(s), $creditCount credit memo(s), $($neededCustomers.Count) new customer(s) - $Environment)" 'YesNo' 'Question' 'Button2'
            $go = ($reply -eq [System.Windows.Forms.DialogResult]::Yes)
        } catch {
            if ($Hidden) { throw "Couldn't show the confirmation pop-up: $($_.Exception.Message)" }
            Write-Host $sb.ToString()
            $go = ((Read-Host "$question (Y/N)") -match '^(?i)y')
        }
    }
    if (-not $go) { $script:Cancelled = $true; Write-Host 'Cancelled - nothing was created.'; return }
} else {
    $answer = Read-Host "`nType $confirmWord to create $($plans.Count) record(s)$customerText in $Environment"
    if ($answer -cne $confirmWord) { $script:Cancelled = $true; Write-Host 'Cancelled - nothing was created.'; return }
}

# =====================================================================================
# 6. CREATE IN ORDER, VERIFY EACH
# =====================================================================================
$createdIds = @{}    # external ID -> new internal ID (credits applying to invoices from this run)
$stopped = $false

# New customers first; if one fails, nothing else is created
$customerIds = @{}
foreach ($c in @($plans | ForEach-Object { "$($_.Body.entity.id)" } | Where-Object { $_ -like 'new:*' } | ForEach-Object { $_.Substring(4) } | Sort-Object -Unique)) {
    $nc = $newCustomers[$c]
    $custDoc = [pscustomobject]@{ InvoiceNumber = $nc.Company.Id; Type = 'Customer'; ApplyTo = ''; BillTo = $nc.Company.Id; Total = ''; ApplyAmount = '' }
    Write-Host "Creating customer $($nc.Company.Id) $($nc.Company.Name)..." -NoNewline
    try {
        $response = Invoke-WebRequest -Method Post -Uri "$($script:RestBase)/record/v1/customer" -Headers (Get-AuthHeader) `
            -ContentType 'application/json' -Body ($nc.Body | ConvertTo-Json -Depth 10 -Compress)
        $newId = [int](("$($response.Headers['Location'])" -split '/')[-1])
    } catch {
        $msg = Get-NetSuiteErrorText $_
        Write-Host ' FAILED' -ForegroundColor Red; Write-Host "    $msg" -ForegroundColor Red
        Add-Result $custDoc 'Failed' '' $msg; $stopped = $true; break
    }
    $customerIds[$c] = $newId
    $chk = @(Invoke-SuiteQL "SELECT c.entityid, c.externalid, c.companyname, c.category, c.terms, c.defaultbillingaddress FROM customer c WHERE c.id = $newId")
    $problems = @()
    if ("$($chk[0].externalid)" -ne $nc.Company.Id) { $problems += "external ID is '$($chk[0].externalid)'" }
    if ("$($chk[0].entityid)" -ne $nc.Company.Id) { $problems += "Customer ID is '$($chk[0].entityid)', not $($nc.Company.Id) (check Allow Override for Customer numbering)" }
    if ("$($chk[0].category)" -ne "$($nc.Body.category.id)") { $problems += 'category not set' }
    if ("$($chk[0].terms)" -ne "$($nc.Body.terms.id)") { $problems += 'terms not set' }
    if (-not $chk[0].defaultbillingaddress) { $problems += 'no default billing address' }
    if ($problems) {
        Write-Host " created, but CHECK IT (id $newId)" -ForegroundColor Yellow
        Add-Result $custDoc 'Created - verify' "$newId" ($problems -join ' | ')
    } else {
        Write-Host " done (id $newId)" -ForegroundColor Green
        Add-Result $custDoc 'Created' "$newId" ''
    }
}

foreach ($p in $plans) {
    if (-not $stopped -and "$($p.Body.entity.id)" -like 'new:*') { $p.Body.entity = @{ id = "$($customerIds["$($p.Body.entity.id)".Substring(4)])" } }
    if ($stopped) { Add-Result $p 'Not created' '' 'Stopped after an earlier failure'; continue }
    Write-Host "Creating $($p.Type.ToLower()) $($p.InvoiceNumber)..." -NoNewline

    $invoiceId = $null; $unpaidBefore = $null
    if ($p.Type -eq 'Credit' -and $p.Orphan) {
        $p.ApplyAmount = [decimal]0          # no NetSuite invoice to apply to; subsidiary defaults from the customer
    }
    elseif ($p.Type -eq 'Credit') {
        # Re-read the invoice now: it may have been created moments ago in this run
        $invoiceId = if ($createdIds.ContainsKey($p.ApplyTo.ToUpper())) { $createdIds[$p.ApplyTo.ToUpper()] }
                     else { [int](@(Invoke-SuiteQL "SELECT t.id FROM transaction t WHERE t.type = 'CustInvc' AND t.externalid = '$($p.ApplyTo)'")[0].id) }
        $unpaidBefore = ConvertFrom-NsAmount (@(Invoke-SuiteQL "SELECT t.foreignamountunpaid FROM transaction t WHERE t.id = $invoiceId")[0].foreignamountunpaid)
        $p.ApplyAmount = [Math]::Min($p.Total, $unpaidBefore)
        $p.Body.subsidiary = @{ id = "$(@(Invoke-SuiteQL "SELECT t.subsidiary FROM transaction t WHERE t.id = $invoiceId")[0].subsidiary)" }
        if ($p.ApplyAmount -gt 0) {
            $p.Body.apply = @{ items = @( [ordered]@{ doc = @{ id = "$invoiceId" }; apply = $true; amount = [double]$p.ApplyAmount } ) }
        }
    }

    $recordType = if ($p.Type -eq 'Credit') { 'creditmemo' } else { 'invoice' }
    try {
        $response = Invoke-WebRequest -Method Post -Uri "$($script:RestBase)/record/v1/$recordType" -Headers (Get-AuthHeader) `
            -ContentType 'application/json' -Body ($p.Body | ConvertTo-Json -Depth 10 -Compress)
        $newId = [int](("$($response.Headers['Location'])" -split '/')[-1])
    } catch {
        $msg = Get-NetSuiteErrorText $_
        Write-Host ' FAILED' -ForegroundColor Red; Write-Host "    $msg" -ForegroundColor Red
        Add-Result $p 'Failed' '' $msg; $stopped = $true; continue
    }
    if ($p.Type -eq 'Invoice') { $createdIds[$p.InvoiceNumber.ToUpper()] = $newId }

    # ---- Verify ----
    $problems = @()
    $hdr = @(Invoke-SuiteQL "SELECT t.foreigntotal, t.tranid FROM transaction t WHERE t.id = $newId")
    if ([Math]::Abs((ConvertFrom-NsAmount $hdr[0].foreigntotal)) -ne $p.Total) { $problems += "NetSuite total $($hdr[0].foreigntotal) <> TMW total $($p.Total)" }
    if ("$($hdr[0].tranid)" -ne $p.InvoiceNumber) { $problems += "Document number is '$($hdr[0].tranid)', not $($p.InvoiceNumber) (turn on Allow Override for this transaction's numbering)" }
    foreach ($l in @(Invoke-SuiteQL "SELECT tl.class, tl.cseg_appf_serv_type, tl.cseg_appf_mode FROM transactionline tl WHERE tl.transaction = $newId AND tl.mainline = 'F' AND tl.taxline = 'F' AND tl.item IS NOT NULL")) {
        if ("$($l.class)" -ne "$($p.PcId)")                 { $problems += "Profit Center on a line is '$($l.class)', expected '$($p.PcId)'" }
        if ("$($l.cseg_appf_serv_type)" -ne "$($p.StId)")   { $problems += "Service Type on a line is '$($l.cseg_appf_serv_type)', expected '$($p.StId)' (check the role's Record Access Level on the segment)" }
        if ("$($l.cseg_appf_mode)" -ne "$($p.ModeId)")      { $problems += "Mode on a line is '$($l.cseg_appf_mode)', expected '$($p.ModeId)' (check the role's Record Access Level on the segment)" }
    }
    if ($p.Type -eq 'Credit' -and -not $p.Orphan) {
        $after = ConvertFrom-NsAmount (@(Invoke-SuiteQL "SELECT t.foreignamountunpaid FROM transaction t WHERE t.id = $invoiceId")[0].foreignamountunpaid)
        if ($after -ne ($unpaidBefore - $p.ApplyAmount)) { $problems += "Invoice $($p.ApplyTo) open balance is $after, expected $($unpaidBefore - $p.ApplyAmount)" }
    }

    if ($problems.Count -gt 0) {
        Write-Host " created, but CHECK IT (id $newId)" -ForegroundColor Yellow
        Add-Result $p 'Created - verify' "$newId" (($problems | Sort-Object -Unique) -join ' | ')
        # Dimension or numbering gaps are reported but don't stop the run; money problems do
        if ($problems -match 'total|open balance') { $stopped = $true }
    } else {
        Write-Host " done (id $newId)" -ForegroundColor Green
        Add-Result $p 'Created' "$newId" $p.Warnings
    }
}

$created = @($results | Where-Object { $_.Status -like 'Created*' }).Count
Write-Host "`nCreated $created record(s)." -ForegroundColor Cyan
Update-TmwTransferred
if ($stopped) { Write-Host 'Run stopped early - see the results file. Re-running is safe; created ones are skipped.' -ForegroundColor Yellow }
Save-Results

}

# =====================================================================================
# RUN
# =====================================================================================
try {
    Invoke-Transfer
} catch {
    $script:FatalError = $_
    Write-Host "`nRun stopped: $($_.Exception.Message)" -ForegroundColor Red
    if ($results.Count -gt 0) { Save-Results }
} finally {
    Write-ErrorLog
    Send-RunSummary
    if ($Hidden) { Show-FinalPopup }
    elseif ($script:TransferButton) { [void](Read-Host "`nPress Enter to close") }
}
if ($script:FatalError -or @($results | Where-Object { $_.Status -in 'Error', 'Failed' }).Count -gt 0) { exit 1 }
