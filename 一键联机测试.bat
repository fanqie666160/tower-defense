@echo off
chcp 437 >nul
setlocal
title TD Co-op Launcher

cd /d "%~dp0"
set "ROOT=%~dp0"
set "ROOM=TD%RANDOM%"

echo ============================================================
echo   TD Co-op One-Click Launcher
echo ============================================================
echo.
echo   Room code : %ROOM%
echo   Project   : %ROOT%
echo.

rem ---------- 1. detect runtimes ----------
set "PY="
where python >nul 2>&1 && set "PY=python"
if not defined PY (where py >nul 2>&1 && set "PY=py")
if not defined PY (
  echo [ERROR] Python not found. Install Python and add it to PATH.
  goto :fail
)
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node and add it to PATH.
  goto :fail
)
echo [OK] Python: %PY%   Node: node

rem ---------- 2. detect browser ----------
set "BROWSER="
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" set "BROWSER=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" set "BROWSER=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" set "BROWSER=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not defined BROWSER (
  echo [ERROR] Edge / Chrome not found.
  goto :fail
)
echo [OK] Browser: %BROWSER%

rem ---------- 3. start servers if not already running ----------
netstat -ano | findstr ":8099" | findstr "LISTENING" >nul
if errorlevel 1 (
  echo [1/3] Starting page server on 8099 (auto-version) ...
  start "TD-Page-8099" /MIN cmd /c node tools\serve.cjs 8099
) else (
  echo [1/3] Page server 8099 already running.
)

netstat -ano | findstr ":8100" | findstr "LISTENING" >nul
if errorlevel 1 (
  echo [2/3] Starting game server on 8100 ...
  start "TD-Game-8100" /MIN cmd /c "node server\index.js"
) else (
  echo [2/3] Game server 8100 already running.
)

rem ---------- 4. wait for ports ----------
echo [3/3] Waiting for servers to be ready ...
set /a TRY=0
:wait8099
netstat -ano | findstr ":8099" | findstr "LISTENING" >nul
if not errorlevel 1 goto :wait8100
set /a TRY+=1
if %TRY% GEQ 40 (
  echo [ERROR] Port 8099 did not come up. Check the TD-Page-8099 window.
  goto :fail
)
ping -n 2 127.0.0.1 >nul
goto :wait8099

:wait8100
set /a TRY=0
:wait8100loop
netstat -ano | findstr ":8100" | findstr "LISTENING" >nul
if not errorlevel 1 goto :ready
set /a TRY+=1
if %TRY% GEQ 40 (
  echo [ERROR] Port 8100 did not come up. Check the TD-Game-8100 window.
  goto :fail
)
ping -n 2 127.0.0.1 >nul
goto :wait8100loop

:ready
echo.
echo   Servers are READY. Opening two game windows ...
echo   Both will join room %ROOM% and auto-start with different names.
echo.
start "" "%BROWSER%" --new-window "http://127.0.0.1:8099/index.html?room=%ROOM%&host=1&name=PlayerA&autostart=1"
ping -n 3 127.0.0.1 >nul
start "" "%BROWSER%" --new-window "http://127.0.0.1:8099/index.html?room=%ROOM%&name=PlayerB&autostart=1"

echo.
echo ============================================================
echo   DONE. Two browser windows are open in the same room.
echo   - In each window: pick a weapon, then you are in co-op.
echo   - Move in one window, the other sees the teammate.
echo   - To STOP: close the two minimized "TD-*" console windows.
echo ============================================================
echo.
pause
exit /b 0

:fail
echo.
echo [FAILED] See the message above.
pause
exit /b 1
