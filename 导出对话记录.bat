@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo  Export WorkBuddy chat to Markdown
echo ============================================
echo.

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY where py >nul 2>nul && set "PY=py"
if not defined PY (
  echo [ERR] Python not found in PATH.
  pause
  exit /b 1
)

%PY% "tools\export_chat.py"
if errorlevel 1 (
  echo.
  echo [ERR] Export failed.
  pause
  exit /b 1
)

echo.
echo Output: the .md file in workspace root (one level up)
echo.
pause
