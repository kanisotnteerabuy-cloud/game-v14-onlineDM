@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or newer before opening this launcher.
  pause
  exit /b 1
)
start "" "http://localhost:3000"
node server.mjs
pause
