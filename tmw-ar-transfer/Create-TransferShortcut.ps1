<#
    One-time setup: creates a "Transfer TMW Invoices" shortcut on your desktop (and in the Integrations folder).
    Double-clicking it runs Send-TmwInvoices.ps1 with PowerShell hidden - you only see the
    "x invoices are about to transfer" pop-up and a final pop-up with the result.
    Run this from the Integrations folder:  .\Create-TransferShortcut.ps1
#>
$scriptPath = Join-Path $PSScriptRoot 'Send-TmwInvoices.ps1'
if (-not (Test-Path $scriptPath)) { throw "Send-TmwInvoices.ps1 not found next to this file ($PSScriptRoot)." }
$pwsh = (Get-Command pwsh.exe -ErrorAction Stop).Source

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('Desktop'), $PSScriptRoot)) {
    $link = $shell.CreateShortcut((Join-Path $folder 'Transfer TMW Invoices.lnk'))
    $link.TargetPath       = $pwsh
    $link.Arguments        = "-NoProfile -WindowStyle Hidden -File `"$scriptPath`" -Hidden"
    $link.WorkingDirectory = $PSScriptRoot
    $link.WindowStyle      = 7        # start minimized, so nothing flashes up before PowerShell hides itself
    $link.IconLocation     = "$env:SystemRoot\System32\shell32.dll,238"
    $link.Description      = 'Send printed TMW invoices and credits to NetSuite'
    $link.Save()
    Write-Host "Created $($link.FullName)"
}
