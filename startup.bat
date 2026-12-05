@echo off
REM Same as startup-all.bat: starts auth-service, app-service and web-ui, each in its own window.
call "%~dp0startup-all.bat" %*
exit /b %errorlevel%
