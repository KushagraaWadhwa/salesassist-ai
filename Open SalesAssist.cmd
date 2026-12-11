@echo off
setlocal
cd /d "%~dp0"
start "SalesAssist API" powershell.exe -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-api.ps1"
start "SalesAssist UI" powershell.exe -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-web.ps1"
timeout /t 5 /nobreak >nul
start "" "http://127.0.0.1:5173/"
endlocal
