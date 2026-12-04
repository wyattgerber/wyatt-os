@echo off
rem Same as the "Transfer TMW Invoices" shortcut, but keeps a window open with every step,
rem for troubleshooting. Finds every TMW invoice/credit in status PRN not yet in NetSuite,
rem asks "x invoices are about to transfer. Do you want to do this?", then sends them.
where pwsh.exe >nul 2>nul
if errorlevel 1 (
    echo PowerShell 7 ^(pwsh^) is not installed on this computer. Ask IT for the current PowerShell LTS version.
    pause
    exit /b 1
)
pwsh.exe -NoProfile -File "%~dp0Send-TmwInvoices.ps1"
if errorlevel 1 (
    echo.
    echo The transfer stopped with an error - see the message above, or the newest TMW_NetSuite_Errors log in this folder.
    pause
)
