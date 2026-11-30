@echo off
setlocal
REM MealMic local startup: checks prerequisites, installs deps, runs the app.
REM Usage: startup.bat [port]     (default port 8080)

cd /d "%~dp0"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8080"

REM --- uv ---
where uv >nul 2>&1
if errorlevel 1 (
    echo [ERROR] uv is not installed. Install it with:  winget install astral-sh.uv
    exit /b 1
)

REM --- .env ---
if not exist ".env" (
    echo [WARN] No .env file found. Using defaults from src\app\config.py.
    echo        See README.md for the variables you can set.
)

REM --- Google Cloud credentials (needed for Vertex AI) ---
if not exist "%APPDATA%\gcloud\application_default_credentials.json" (
    where gcloud >nul 2>&1
    if errorlevel 1 (
        echo [WARN] gcloud CLI not found and no Application Default Credentials.
        echo        /api/vertex-check will fail until you sign in.
    ) else (
        echo [INFO] No Application Default Credentials found. Opening Google sign-in...
        call gcloud auth application-default login
        if errorlevel 1 (
            echo [WARN] Sign-in failed. /api/vertex-check will not work.
        )
    )
)

REM --- Dependencies ---
echo [INFO] Syncing dependencies...
uv sync
if errorlevel 1 (
    echo [ERROR] uv sync failed.
    exit /b 1
)

REM --- Run ---
echo [INFO] Starting MealMic on http://localhost:%PORT%  (docs: http://localhost:%PORT%/docs)
uv run uvicorn app.main:app --app-dir src --reload --host 127.0.0.1 --port %PORT%
