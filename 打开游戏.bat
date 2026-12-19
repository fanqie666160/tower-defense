@echo off
setlocal
cd /d "%~dp0"
title TD Game Launcher

set "URL=http://127.0.0.1:8099/index.html"

rem 1) server alive?
curl.exe -s -o NUL --max-time 2 "%URL%"
if not errorlevel 1 goto :open

echo [TD] local server not running, starting on port 8099 ...
where node >nul 2>nul
if errorlevel 1 (
  echo [ERR] Node.js not found in PATH. Please install Node.js first.
  pause
  exit /b 1
)
node tools\serve_detach.cjs 8099
timeout /t 1 /nobreak >nul

:open
rem 2) prefer Edge / Chrome instead of the in-app browser (needs WebGL 2)
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" "%URL%"
  exit /b 0
)
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" "%URL%"
  exit /b 0
)
start "" "%URL%"
exit /b 0