@echo off
cd /d "%~dp0"
node --version
if errorlevel 1 (
  echo Node.js is required. Install Node.js 18 or newer, then reopen this file.
  pause
  exit /b 1
)
echo Starting Autonomous IT Incident Resolution...
echo Keep this window open while using the browser.
start "" http://localhost:3000
node server.js
pause
