@echo off
setlocal
title ATC LAN Server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this computer.
  echo.
  echo Install it once by opening Command Prompt and running:
  echo.
  echo     winget install OpenJS.NodeJS.LTS
  echo.
  echo or download the LTS version from https://nodejs.org . Then run this file again.
  echo.
  pause
  exit /b 1
)

if not exist "index.html" (
  echo index.html is missing. Building it now...
  node tools\build.mjs
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Starting the ATC LAN server. Leave this window open while you watch.
echo If Windows Firewall asks, allow access on PRIVATE networks only.
echo.
node server.js --open %*
echo.
echo The server stopped.
pause
