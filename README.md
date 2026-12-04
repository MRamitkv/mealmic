# MealMic

Proof of concept: two FastAPI services on Google Cloud Run in one repo. See `implementation.txt` for the slice-by-slice plan.

```
MealMic/
├── auth-service/   # users, register/login, RS256 JWT issuing, JWKS, /internal/* for service calls
├── app-service/    # app API, Gemini on Vertex AI, calls auth-service with Google ID tokens
├── deploy/         # *.env.example.yaml (real *.env.yaml files are gitignored)
├── startup-auth.bat  # local auth-service runner (Docker Postgres, migrations, port 8081)
└── startup-app.bat   # local app-service runner (ADC, Docker Postgres, migrations, Vertex smoke test, port 8080)
```

Each service is its own uv project with its own `.venv`, `uv.lock`, `Dockerfile` and `.env`. Run commands from inside the service folder.

## Local prerequisites

- uv, gcloud CLI (`gcloud auth application-default login` for Vertex AI)
- Postgres 16 in Docker, reachable on `localhost:5432` (user `postgres`, password `dev`), with databases
  `auth_db`, `auth_db_test`, `app_db`, `app_db_test`.

## auth-service (port 8081)

`.\startup-auth.bat [port]` does everything: starts Docker and the `pg` container, creates the databases and `.env` (with a new JWT key) if missing, applies migrations, and runs the service. If `pg` is not on host port 5432 it uses the real port for that run. Manually:

```powershell
cd auth-service
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8081
uv run pytest -q
```

`auth-service/.env` needs `JWT_PRIVATE_KEY_B64` (base64 of an RSA private key PEM). Tests generate their own key and use `auth_db_test`
(override with `TEST_DATABASE_URL`).

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | public |
| POST | `/api/auth/register` | `{email, password, display_name}` → 201 TokenResponse, 409 `EMAIL_TAKEN` |
| POST | `/api/auth/login` | `{email, password}` → 200 TokenResponse, 401 `INVALID_CREDENTIALS` |
| GET | `/.well-known/jwks.json` | public signing key |
| GET | `/internal/ping` | Google ID token from an `ALLOWED_CALLERS` service account |
| GET | `/internal/users/{id}` | same protection |

Settings: `DATABASE_URL`, `JWT_PRIVATE_KEY_B64`, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_TTL_MINUTES`, `AUTH_AUDIENCE`, `ALLOWED_CALLERS`, `CORS_ORIGINS`.

## app-service (port 8080)

`.\startup-app.bat [port]` does the same Postgres steps as the auth script (for `app_db`), plus the Google Cloud ADC setup and the Vertex smoke test. Manually:

```powershell
cd app-service
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8080
uv run pytest -q         # unit tests
uv run pytest -m live    # calls real Vertex AI
```

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | public |
| GET | `/api/hello` | public; pings auth-service (shows `unavailable` locally with user ADC, which is expected) |
| GET | `/api/me` | Bearer JWT from auth-service login; returns `{id, email, display_name}` |
| GET | `/api/vertex-check` | Bearer JWT required (so the public can't run up Vertex costs) |
| GET | `/api/profile` | Bearer JWT; profile in US units + daily targets, or 404 `PROFILE_NOT_FOUND` |
| PUT | `/api/profile` | Bearer JWT; `{age, sex, height_ft, height_in, weight_lb, activity_level, goal}` → profile + targets |

JWTs are verified with auth-service's public key from `{AUTH_URL}/.well-known/jwks.json` (or `JWKS_URL`). For local testing against a local auth-service, `AUTH_URL` (or `JWKS_URL`) in `app-service/.env` must point at `http://localhost:8081`.

Settings: `AUTH_URL`, `JWKS_URL`, `JWT_ISSUER`, `JWT_AUDIENCE`, `GCP_PROJECT`, `GCP_REGION`, `GEMINI_MODEL`, `CORS_ORIGINS`, `AI_DAILY_LIMIT` (AI estimate calls per user per rolling 24 hours, default 100).

Quick test (PowerShell):

```powershell
$TOKEN = (Invoke-RestMethod -Method Post http://localhost:8081/api/auth/login -ContentType application/json -Body '{"email":"me@test.com","password":"password123"}').access_token
Invoke-RestMethod http://localhost:8080/api/me -Headers @{ Authorization = "Bearer $TOKEN" }
Invoke-RestMethod http://localhost:8080/api/vertex-check -Headers @{ Authorization = "Bearer $TOKEN" }
Invoke-RestMethod -Method Put http://localhost:8080/api/profile -Headers @{ Authorization = "Bearer $TOKEN" } -ContentType application/json `
  -Body '{"age":30,"sex":"male","height_ft":5,"height_in":10,"weight_lb":180,"activity_level":"moderate","goal":"maintain"}'
Invoke-RestMethod http://localhost:8080/api/profile -Headers @{ Authorization = "Bearer $TOKEN" }
```

## Deploy

```powershell
gcloud run deploy auth-service --source .\auth-service --region $REGION --service-account $AUTH_SA `
  --allow-unauthenticated --min-instances 0 --max-instances 3 --concurrency 40 --add-cloudsql-instances $SQL_CONN --env-vars-file .\deploy\auth.env.yaml
gcloud run deploy app-service --source .\app-service --region $REGION --service-account $APP_SA `
  --allow-unauthenticated --min-instances 0 --max-instances 3 --concurrency 40 --add-cloudsql-instances $SQL_CONN --env-vars-file .\deploy\app.env.yaml
gcloud run deploy web-ui --source .\web-ui --region $REGION --allow-unauthenticated --min-instances 0 --max-instances 3
```

Each API instance holds at most `DB_POOL_SIZE` + `DB_MAX_OVERFLOW` (2 + 1) database connections, so 2 services x 3 instances stay under the ~25 connections db-f1-micro allows. Raise `--max-instances` only together with a smaller pool or a bigger Cloud SQL tier.
