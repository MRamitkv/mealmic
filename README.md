# MealMic

Proof of concept: two FastAPI services on Google Cloud Run in one repo. See `implementation.txt` for the slice-by-slice plan.

```
MealMic/
├── auth-service/   # users, register/login, RS256 JWT issuing, JWKS, /internal/* for service calls
├── app-service/    # app API, Gemini on Vertex AI, calls auth-service with Google ID tokens
├── deploy/         # *.env.example.yaml (real *.env.yaml files are gitignored)
├── startup-auth.bat  # local auth-service runner (Docker Postgres, migrations, port 8081)
└── startup-app.bat   # local app-service runner (ADC setup + Vertex smoke test, port 8080)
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

```powershell
.\startup-app.bat [port]  # or:
cd app-service
uv sync
uv run uvicorn app.main:app --reload --port 8080
uv run pytest -q         # unit tests
uv run pytest -m live    # calls real Vertex AI
```

Endpoints: `/health`, `/api/hello` (pings auth-service; shows `unavailable` locally with user ADC, which is expected),
`/api/vertex-check`. Settings: `AUTH_URL`, `GCP_PROJECT`, `GCP_REGION`, `GEMINI_MODEL`, `CORS_ORIGINS`.

## Deploy

```powershell
gcloud run deploy auth-service --source .\auth-service --region $REGION --service-account $AUTH_SA `
  --allow-unauthenticated --max-instances 1 --add-cloudsql-instances $SQL_CONN --env-vars-file .\deploy\auth.env.yaml
gcloud run deploy app-service --source .\app-service --region $REGION --service-account $APP_SA `
  --allow-unauthenticated --max-instances 1 --env-vars-file .\deploy\app.env.yaml
```
