@echo off
rem Same as the "Transfer TMW Invoices" shortcut, but keeps a window open with every step,
rem for troubleshooting. Finds every TMW invoice/credit in status PRN not yet in NetSuite,
rem asks "x invoices are about to transfer. Do you want to do this?", then sends them.
setlocal
set "SCRIPT=%~dp0Send-TmwInvoices.ps1"

where pwsh.exe >nul 2>nul
if errorlevel 1 (
    echo PowerShell 7 ^(pwsh^) is not installed on this computer. Ask IT for the current PowerShell LTS version.
    pause
    exit /b 1
)

if not exist "%SCRIPT%" (
    echo Send-TmwInvoices.ps1 was not found next to this file.
    if exist "%~dp0Send-TmwInvoices.ps1.txt" echo Found Send-TmwInvoices.ps1.txt instead - rename it to Send-TmwInvoices.ps1 ^(remove .txt^).
    pause
    exit /b 1
)

pwsh.exe -NoProfile -File "%SCRIPT%"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
    echo.
    echo The transfer stopped with an error ^(exit code %RC%^) - see the message above, or the newest TMW_NetSuite_Errors log in this folder.
    echo If the message says the file is not digitally signed, run this once in PowerShell, then try again:
    echo     Unblock-File 'N:\Public\@ACCT\NetSuite\Integrations\Send-TmwInvoices.ps1'
    pause
)
endlocal
