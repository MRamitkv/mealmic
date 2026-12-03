# Slice 1.6 steps 2-3: per-user DB isolation on Cloud SQL, then Alembic migrations for both services.
# Run from the repo root in your own PowerShell window:   .\deploy\setup-cloudsql.ps1
# Passwords are read with masked input and only passed to child processes as environment variables.

param(
    [string]$Region = "us-east1",
    [string]$Instance = "mealmic-pg",
    [int]$ProxyPort = 5433,
    [switch]$SkipGrants
)

# Not "Stop": in Windows PowerShell 5.1 that turns normal stderr output of gcloud/uv into fatal errors.
# Failures are checked explicitly with $LASTEXITCODE instead.
$Root = Split-Path -Parent $PSScriptRoot

$proxy = Get-Command cloud-sql-proxy -ErrorAction SilentlyContinue
if (-not $proxy) {
    Write-Host "[ERROR] cloud-sql-proxy not found. Install it with:  gcloud components install cloud-sql-proxy" -ForegroundColor Red
    exit 1
}
if (Get-NetTCPConnection -LocalPort $ProxyPort -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "[ERROR] Port $ProxyPort is in use. Pass another one with -ProxyPort." -ForegroundColor Red
    exit 1
}

$Project = "$(gcloud config get-value project 2>$null)".Trim()
if (-not $Project) { Write-Host "[ERROR] No gcloud project set." -ForegroundColor Red; exit 1 }
$Conn = "${Project}:${Region}:${Instance}"
Write-Host "[INFO] Cloud SQL instance: $Conn (account: $("$(gcloud config get-value account 2>$null)".Trim()))"

function Read-Secret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

if (-not $SkipGrants) { $adminPw = Read-Secret "Cloud SQL 'postgres' password" }
$authPw = Read-Secret "Cloud SQL 'auth_user' password"
$appPw = Read-Secret "Cloud SQL 'app_user' password"

$logFile = Join-Path $env:TEMP "mealmic-cloud-sql-proxy.log"
$proxyProc = Start-Process -FilePath $proxy.Source -ArgumentList "--port $ProxyPort $Conn" -PassThru -WindowStyle Hidden -ErrorAction Stop `
    -RedirectStandardOutput $logFile -RedirectStandardError "$logFile.err"
try {
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        if (Get-NetTCPConnection -LocalPort $ProxyPort -State Listen -ErrorAction SilentlyContinue) { $ready = $true; break }
        if ($proxyProc.HasExited) { break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        Write-Host "[ERROR] Cloud SQL Auth Proxy did not start. Log:" -ForegroundColor Red
        Get-Content "$logFile.err", $logFile -ErrorAction SilentlyContinue
        exit 1
    }
    Write-Host "[INFO] Proxy listening on 127.0.0.1:$ProxyPort"

    $env:CLOUDSQL_PROXY_PORT = "$ProxyPort"
    $env:AUTH_DB_PASSWORD = $authPw
    $env:APP_DB_PASSWORD = $appPw

    if (-not $SkipGrants) {
        Write-Host "`n[STEP] Per-user database isolation"
        $env:CLOUDSQL_POSTGRES_PASSWORD = $adminPw
        uv run --project "$Root\auth-service" python "$Root\deploy\cloudsql_setup.py"
        $grantsOk = ($LASTEXITCODE -eq 0)
        Remove-Item Env:CLOUDSQL_POSTGRES_PASSWORD
        if (-not $grantsOk) { Write-Host "[WARN] Isolation incomplete (see above). Migrations will still run." -ForegroundColor Yellow }
    }

    foreach ($svc in @(@{ Dir = "auth-service"; User = "auth_user"; Db = "auth_db"; Pw = $authPw },
                       @{ Dir = "app-service";  User = "app_user";  Db = "app_db";  Pw = $appPw })) {
        Write-Host "`n[STEP] Migrations: $($svc.Dir) -> $($svc.Db) as $($svc.User)"
        $env:DATABASE_URL = "postgresql+psycopg://$($svc.User):$([uri]::EscapeDataString($svc.Pw))@127.0.0.1:$ProxyPort/$($svc.Db)"
        Push-Location "$Root\$($svc.Dir)"
        try {
            uv run alembic upgrade head
            if ($LASTEXITCODE -ne 0) { throw "alembic upgrade failed for $($svc.Dir)" }
            uv run alembic current
        } finally { Pop-Location }
    }
    Write-Host "`n[DONE] Cloud SQL is ready for deploy." -ForegroundColor Green
}
finally {
    foreach ($name in "DATABASE_URL", "AUTH_DB_PASSWORD", "APP_DB_PASSWORD", "CLOUDSQL_POSTGRES_PASSWORD", "CLOUDSQL_PROXY_PORT") {
        Remove-Item "Env:$name" -ErrorAction SilentlyContinue
    }
    if ($proxyProc -and -not $proxyProc.HasExited) { Stop-Process -Id $proxyProc.Id -Force; Write-Host "[INFO] Proxy stopped." }
}
