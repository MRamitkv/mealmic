@echo off
setlocal
REM Starts all of MealMic locally, each service in its own window, in order:
REM   auth-service (8081), then app-service (8080), then web-ui (5173), then opens the browser.
REM Each step waits until the previous service is listening, because app-service checks tokens
REM against auth-service and both share the Postgres container that the first script starts.
REM A service whose port is already in use is treated as already running and is not started again.
REM Usage: startup-all.bat     (default ports; to use other ports, run the three scripts yourself)

set "ROOT=%~dp0"

call :launch 8081 "MealMic auth-service" "startup-auth.bat" 180 || goto failed
call :launch 8080 "MealMic app-service" "startup-app.bat" 300 || goto failed
call :launch 5173 "MealMic web-ui" "startup-ui.bat" 300 || goto failed

echo.
echo [DONE] MealMic is running. Opening http://localhost:5173
echo        To stop it, close the three service windows (or press Ctrl+C in each).
start "" "http://localhost:5173"
exit /b 0

:failed
echo.
echo [ERROR] Startup stopped. Check the service window named above for the reason.
exit /b 1

REM ---------------------------------------------------------------------------
REM :launch <port> <window title> <script> <seconds to wait>
:launch
call :listening %1
if not errorlevel 1 (
    echo [INFO] Port %1 is already in use: treating %~2 as already running.
    exit /b 0
)
echo [INFO] Starting %~2 on port %1 ...
start "%~2" cmd /k call "%ROOT%%~3" %1
set /a WAITED=0
:launch_wait
call :listening %1
if not errorlevel 1 (
    echo [INFO] %~2 is listening on port %1.
    exit /b 0
)
set /a WAITED+=2
if %WAITED% geq %4 (
    echo [ERROR] %~2 did not start listening on port %1 within %4 seconds.
    exit /b 1
)
ping -n 3 127.0.0.1 >nul
goto launch_wait

REM :listening <port>  -> errorlevel 0 if something is listening on that port
:listening
netstat -ano | findstr /R /C:":%1 .*LISTENING" >nul
exit /b %errorlevel%
