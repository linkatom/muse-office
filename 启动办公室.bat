@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "OFFICE_URL=http://127.0.0.1:3789"
set "NO_BROWSER=0"
if /i "%~1"=="--check" set "NO_BROWSER=1"

curl.exe -fsS --max-time 1 "%OFFICE_URL%/api/health" 2>nul | findstr /C:"local-server" >nul
if not errorlevel 1 (
  if "%NO_BROWSER%"=="1" exit /b 0
  start "" "%OFFICE_URL%"
  if errorlevel 1 goto open_error
  exit /b 0
)

set "PS_ARGS=-NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-office.ps1""
if "%NO_BROWSER%"=="1" set "PS_ARGS=%PS_ARGS% -NoBrowser"

"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" %PS_ARGS%
if errorlevel 1 exit /b 1
exit /b 0

:open_error
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-office.ps1" -OpenOnly
exit /b %errorlevel%