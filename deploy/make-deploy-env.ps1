# Creates deploy/auth.env.yaml and deploy/app.env.yaml (gitignored) for gcloud run deploy --env-vars-file.
# Run from the repo root in your own PowerShell window:   .\deploy\make-deploy-env.ps1
# Generates a NEW RSA signing key for production (not the local dev key) and URL-encodes the DB passwords.
# Prints no secrets.

param(
    [string]$Region = "us-east1",
    [string]$Instance = "mealmic-pg",
    [string]$AuthUrl = "",          # default: https://auth-service-<project-number>.<region>.run.app
    [string]$CorsOrigins = "",       # default: https://web-ui-<project-number>.<region>.run.app,http://localhost:5173
    [string]$GeminiModel = "gemini-3.8-flash",
    [string]$VertexLocation = "us",
    [switch]$Force
)

$Root = Split-Path -Parent $PSScriptRoot
$authFile = Join-Path $PSScriptRoot "auth.env.yaml"
$appFile = Join-Path $PSScriptRoot "app.env.yaml"
if (-not $Force -and ((Test-Path $authFile) -or (Test-Path $appFile))) {
    Write-Host "[ERROR] deploy\auth.env.yaml or deploy\app.env.yaml already exists. Use -Force to overwrite (this also rotates the JWT key)." -ForegroundColor Red
    exit 1
}

$Project = "$(gcloud config get-value project 2>$null)".Trim()
if (-not $Project) { Write-Host "[ERROR] No gcloud project set." -ForegroundColor Red; exit 1 }
$ProjectNumber = "$(gcloud projects describe $Project --format='value(projectNumber)' 2>$null)".Trim()
if (-not $ProjectNumber) { Write-Host "[ERROR] Could not read the project number." -ForegroundColor Red; exit 1 }
if (-not $AuthUrl) { $AuthUrl = "https://auth-service-$ProjectNumber.$Region.run.app" }
if (-not $CorsOrigins) { $CorsOrigins = "https://web-ui-$ProjectNumber.$Region.run.app,http://localhost:5173" }
$Conn = "${Project}:${Region}:${Instance}"
$AppSa = "app-sa@$Project.iam.gserviceaccount.com"

function Read-Secret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

$authPw = [uri]::EscapeDataString((Read-Secret "Cloud SQL 'auth_user' password"))
$appPw = [uri]::EscapeDataString((Read-Secret "Cloud SQL 'app_user' password"))

$keyScript = @'
import base64
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
k = rsa.generate_private_key(public_exponent=65537, key_size=2048)
pem = k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
print(base64.b64encode(pem).decode())
'@
$jwtKey = "$($keyScript | uv run --project "$Root\auth-service" python -)".Trim()
if ($LASTEXITCODE -ne 0 -or $jwtKey.Length -lt 1000) { Write-Host "[ERROR] Could not generate the JWT key." -ForegroundColor Red; exit 1 }

$auth = @"
AUTH_AUDIENCE: "$AuthUrl"
ALLOWED_CALLERS: "$AppSa"
CORS_ORIGINS: "$CorsOrigins"
DATABASE_URL: "postgresql+psycopg://auth_user:$authPw@/auth_db?host=/cloudsql/$Conn"
JWT_PRIVATE_KEY_B64: "$jwtKey"
JWT_ISSUER: "mealmic-auth"
JWT_AUDIENCE: "mealmic-app"
JWT_TTL_MINUTES: "60"
"@

$app = @"
DATABASE_URL: "postgresql+psycopg://app_user:$appPw@/app_db?host=/cloudsql/$Conn"
AUTH_URL: "$AuthUrl"
JWKS_URL: ""
JWT_ISSUER: "mealmic-auth"
JWT_AUDIENCE: "mealmic-app"
GCP_PROJECT: "$Project"
GCP_REGION: "$VertexLocation"
GEMINI_MODEL: "$GeminiModel"
CORS_ORIGINS: "$CorsOrigins"
"@

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[IO.File]::WriteAllText($authFile, $auth.Replace("`r`n", "`n") + "`n", $utf8NoBom)
[IO.File]::WriteAllText($appFile, $app.Replace("`r`n", "`n") + "`n", $utf8NoBom)

Write-Host "[DONE] Wrote deploy\auth.env.yaml and deploy\app.env.yaml (gitignored)." -ForegroundColor Green
Write-Host "       auth-service URL / audience: $AuthUrl"
Write-Host "       Cloud SQL: $Conn   allowed caller: $AppSa"
Write-Host "       New production JWT key generated (tokens from your local auth-service will not work in prod, as intended)."
