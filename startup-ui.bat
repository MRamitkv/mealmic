
@echo off
setlocal
rem Starts the web-ui Vite dev server. Usage: .\startup-ui.bat [port]   (default 5173)

set "PORT=%~1"
if "%PORT%"=="" set "PORT=5173"
set "ROOT=%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Install Node.js first.
  exit /b 1
)

rem Refuse to start if the port is already in use, like the other startup scripts.
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo Port %PORT% is already in use. Stop that process or pass another port: .\startup-ui.bat 5174
  exit /b 1
)

cd /d "%ROOT%web-ui"

if not exist node_modules (
  echo Installing packages...
  call npm install
  if errorlevel 1 exit /b 1
)

echo Starting web-ui on http://localhost:%PORT%
call npm run dev -- --port %PORT% --strictPort