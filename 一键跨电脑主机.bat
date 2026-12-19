@echo off
chcp 437 >nul
setlocal EnableDelayedExpansion
title TD Co-op HOST (Computer A)
cd /d "%~dp0"

echo ============================================================
echo   TD Co-op Tower Defense  --  HOST MODE (Computer A)
echo   Starts both servers, then opens the game.
echo   Keep the two minimized TD-* windows running.
echo ============================================================
echo.

rem ================= 1. check environment =================
set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY ( where py >nul 2>nul && set "PY=py" )
if not defined PY (
  echo [ERROR] Python not found in PATH.
  echo         Install Python 3 first, then run this again.
  goto :hold
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found in PATH.
  echo         Install Node.js 18+ first, then run this again.
  goto :hold
)

rem ================= 2. detect LAN IP =================
set "LANIP="
powershell -NoProfile -ExecutionPolicy Bypass -Command "$r=@(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue); $i=$null; $m=999999; foreach($x in $r){ if($x.RouteMetric -lt $m){ $m=$x.RouteMetric; $i=$x.ifIndex } }; $ip=''; if($i){ $a=Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $i -ErrorAction SilentlyContinue; if($a){ $ip=$a.IPAddress } }; if(-not $ip){ $c=Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue; foreach($a2 in $c){ if($a2.IPAddress -notlike '127.*' -and $a2.IPAddress -notlike '169.254.*' -and $a2.InterfaceAlias -notmatch 'vEthernet|VMware|VirtualBox|Loopback'){ $ip=$a2.IPAddress; break } } }; $ip" > "%TEMP%\td_host_ip.txt" 2>nul
set /p LANIP=<"%TEMP%\td_host_ip.txt"
del "%TEMP%\td_host_ip.txt" >nul 2>nul
set "IPFAIL="
if not defined LANIP (
  set "LANIP=127.0.0.1"
  set "IPFAIL=1"
)

set "ROOM=TD%RANDOM%"

echo [INFO] LAN IP    : %LANIP%
echo [INFO] Room code : %ROOM%
if defined IPFAIL (
  echo.
  echo [WARN] Could not detect the LAN IP. Using 127.0.0.1 instead.
  echo        Other computers will NOT be able to join.
  echo        Run "ipconfig" and use the IPv4 address of your real NIC.
)
echo.

rem ================= 3. start servers =================
netstat -ano | findstr ":8099" | findstr "LISTENING" >nul
if errorlevel 1 (
  echo [1/4] starting page server on 8099 (auto-version) ...
  start "TD-Page-8099" /MIN cmd /c node tools\serve.cjs 8099
) else (
  echo [1/4] page server 8099 already running.
)

netstat -ano | findstr ":8100" | findstr "LISTENING" >nul
if errorlevel 1 (
  echo [2/4] starting game server on 8100 ...
  start "TD-Game-8100" /MIN cmd /c "node server\index.js"
) else (
  echo [2/4] game server 8100 already running.
)

rem ================= 4. wait for ready =================
echo [3/4] waiting for servers to be ready ...
set /a TRY=0
:waitloop
set /a TRY+=1
netstat -ano | findstr ":8099" | findstr "LISTENING" >nul
if errorlevel 1 (
  if !TRY! lss 20 (
    timeout /t 1 >nul
    goto waitloop
  )
  echo [WARN] page server not ready yet, opening browser anyway.
)

rem ================= 5. open browser =================
echo [4/4] opening game ...
set "URL=http://%LANIP%:8099/index.html?room=%ROOM%&host=1&name=PlayerA&autostart=1"

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" "%URL%"
) else if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files\Microsoft\Edge\Application\msedge.exe" "%URL%"
) else if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" "%URL%"
) else (
  start "" "%URL%"
)

echo.
echo ============================================================
echo   SEND THIS URL TO THE OTHER PLAYER (Computer B):
echo.
echo   http://%LANIP%:8099/index.html?room=%ROOM%^&name=PlayerB^&autostart=1
echo.
echo   Notes:
echo   1. Both computers must be on the same network.
echo   2. Allow inbound port 8099 and 8100 in Windows Firewall.
echo   3. Never open index.html by double-click (file://) - use http.
echo   4. To stop: close the two minimized TD-* windows.
echo ============================================================

:hold
echo.
pause
