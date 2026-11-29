@echo off
rem Daily refresh: harvest npm data -> rebuild site -> deploy to Netlify.
rem Token: put it in .netlify-token next to this file (one line, no quotes),
rem        or set the NETLIFY_AUTH_TOKEN environment variable.
setlocal
set "SITE_URL=https://dsh.pipelang.cn"
set "NODE=C:\Users\HP\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
cd /d "%~dp0"

if not exist "logs" mkdir "logs"
rem ASCII timestamp: avoids mojibake from localized %DATE% and illegal filename chars
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set "STAMP=%%i"
set "LOG=logs\refresh-%STAMP%.log"

echo [start] %STAMP% >> "%LOG%"
"%NODE%" scripts\deploy-netlify.mjs --domain=%SITE_URL% >> "%LOG%" 2>&1
set "CODE=%ERRORLEVEL%"
echo [end] exit=%CODE% >> "%LOG%"

rem Keep 30 days of logs
forfiles /P "logs" /M refresh-*.log /D -30 /C "cmd /c del @path" >NUL 2>&1

if not "%CODE%"=="0" (
  echo Deploy failed. See "%LOG%"
  exit /b %CODE%
)
echo Deployed to %SITE_URL%
endlocal
