@echo off
setlocal
REM MealMic app-service local startup: sets up Google Cloud, checks Vertex AI, runs the app.
REM Usage: startup-app.bat [port]     (default port 8080)

cd /d "%~dp0app-service"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8080"

REM --- uv ---
where uv >nul 2>&1
if errorlevel 1 (
    echo [ERROR] uv is not installed. Install it with:  winget install astral-sh.uv
    exit /b 1
)

REM --- Port free? ---
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
    echo [ERROR] Port %PORT% is already in use. Stop that process or pass another port, e.g. startup-app.bat 8090
    exit /b 1
)

REM --- GCP project (always used; overrides .env and any existing environment value) ---
set "GCP_PROJECT=project-232ee661-5909-4559-b7b"

REM --- Load GCP_PROJECT / GCP_REGION from .env (environment variables win) ---
if exist ".env" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
        if /i "%%A"=="GCP_PROJECT" if not defined GCP_PROJECT set "GCP_PROJECT=%%B"
        if /i "%%A"=="GCP_REGION"  if not defined GCP_REGION  set "GCP_REGION=%%B"
    )
) else (
    echo [WARN] No .env file found. See README.md for the variables you can set.
)
if not defined GCP_PROJECT set "GCP_PROJECT=project-232ee661-5909-4559-b7b"
if not defined GCP_REGION  set "GCP_REGION=us"
echo [INFO] GCP project: %GCP_PROJECT%   Vertex location: %GCP_REGION%

REM --- Google Cloud credentials + quota project (needed for Vertex AI) ---
set "ADC=%APPDATA%\gcloud\application_default_credentials.json"
where gcloud >nul 2>&1
if errorlevel 1 (
    echo [WARN] gcloud CLI not found. Vertex AI calls may fail.
    goto deps
)
if not exist "%ADC%" (
    echo [INFO] No Application Default Credentials found. Opening Google sign-in...
    call gcloud auth application-default login
)
findstr /c:"\"quota_project_id\": \"%GCP_PROJECT%\"" "%ADC%" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Setting ADC quota project to %GCP_PROJECT%...
    call gcloud auth application-default set-quota-project %GCP_PROJECT%
)

:deps
REM --- Dependencies ---
echo [INFO] Syncing dependencies...
uv sync -q
if errorlevel 1 (
    echo [ERROR] uv sync failed.
    exit /b 1
)

REM --- Vertex AI smoke test (the app still starts if this fails) ---
echo [INFO] Checking Vertex AI...
uv run python smoke_vertex.py
if errorlevel 1 (
    echo [WARN] Vertex AI check failed - see the error above. Starting the app anyway.
) else (
    echo [INFO] Vertex AI OK.
)

REM --- Run ---
echo.
echo [INFO] Starting app-service on http://localhost:%PORT%
echo        Vertex check: http://localhost:%PORT%/api/vertex-check
echo        API docs:     http://localhost:%PORT%/docs
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port %PORT%
