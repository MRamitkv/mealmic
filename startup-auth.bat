@echo off
setlocal
REM MealMic auth-service local startup: starts Postgres (Docker), migrates the DB, runs the service.
REM Usage: startup-auth.bat [port]     (default port 8081)

cd /d "%~dp0auth-service"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8081"

REM --- uv ---
where uv >nul 2>&1
if errorlevel 1 (
    echo [ERROR] uv is not installed. Install it with:  winget install astral-sh.uv
    exit /b 1
)

REM --- Port free? ---
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
    echo [ERROR] Port %PORT% is already in use. Stop that process or pass another port, e.g. startup-auth.bat 8091
    exit /b 1
)

REM --- Docker ---
where docker >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker is not installed.
    exit /b 1
)
docker info >nul 2>&1
if not errorlevel 1 goto docker_ok
echo [INFO] Docker is not running. Starting Docker Desktop...
start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a TRIES=0
:wait_docker
ping -n 3 127.0.0.1 >nul
docker info >nul 2>&1
if not errorlevel 1 goto docker_ok
set /a TRIES+=1
if %TRIES% lss 60 goto wait_docker
echo [ERROR] Docker did not start within 2 minutes.
exit /b 1
:docker_ok

REM --- Postgres container "pg" ---
docker start pg >nul 2>&1
if errorlevel 1 goto no_pg
set /a TRIES=0
:wait_pg
docker exec pg pg_isready -U postgres -q >nul 2>&1
if not errorlevel 1 goto pg_ok
set /a TRIES+=1
if %TRIES% geq 30 (
    echo [ERROR] Postgres in container pg did not become ready.
    exit /b 1
)
ping -n 2 127.0.0.1 >nul
goto wait_pg
:pg_ok

REM --- Host port of Postgres; override DATABASE_URL if it is not 5432 ---
set "PGPORT="
for /f "tokens=2 delims=:" %%P in ('docker port pg 5432 2^>nul ^| findstr /b "0.0.0.0"') do if not defined PGPORT set "PGPORT=%%P"
if not defined PGPORT (
    echo [ERROR] Container pg does not publish port 5432 to the host.
    exit /b 1
)
if not "%PGPORT%"=="5432" (
    echo [WARN] Postgres is on host port %PGPORT%, not 5432. Using it for this run.
    set "DATABASE_URL=postgresql+psycopg://postgres:dev@localhost:%PGPORT%/auth_db"
    set "TEST_DATABASE_URL=postgresql+psycopg://postgres:dev@localhost:%PGPORT%/auth_db_test"
)
echo [INFO] Postgres OK on localhost:%PGPORT%

REM --- Databases ---
for %%D in (auth_db auth_db_test) do (
    docker exec pg psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='%%D'" | findstr "1" >nul
    if errorlevel 1 (
        echo [INFO] Creating database %%D...
        docker exec pg psql -U postgres -q -c "CREATE DATABASE %%D;"
    )
)

REM --- Dependencies ---
echo [INFO] Syncing dependencies...
uv sync -q
if errorlevel 1 (
    echo [ERROR] uv sync failed.
    exit /b 1
)

REM --- .env with JWT signing key ---
if not exist ".env" (
    echo [INFO] No .env found. Creating one with a new JWT signing key...
    uv run python scripts\create_env.py
    if errorlevel 1 exit /b 1
)

REM --- Migrations ---
echo [INFO] Applying database migrations...
uv run alembic upgrade head
if errorlevel 1 (
    echo [ERROR] Migration failed - see the error above.
    exit /b 1
)

REM --- Run ---
echo.
echo [INFO] Starting auth-service on http://localhost:%PORT%
echo        Health:   http://localhost:%PORT%/health
echo        JWKS:     http://localhost:%PORT%/.well-known/jwks.json
echo        API docs: http://localhost:%PORT%/docs
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port %PORT%
exit /b %errorlevel%

:no_pg
echo [ERROR] Could not start the Docker container "pg". Create it once with:
echo         docker run -d --name pg -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:16
exit /b 1
