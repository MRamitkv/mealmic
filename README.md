# MealMic

Voice-first nutrition and exercise tracker: say what you ate or did, and Gemini on Vertex AI turns it into foods, quantities and nutrition (or activities and calories burned). Three services on Google Cloud Run in one repo. See `implementation.txt` for the slice-by-slice plan and its "Implementation status" section for what is built.

```
MealMic/
├── auth-service/   # users, register/login, RS256 JWT issuing, JWKS, /internal/* for service calls
├── app-service/    # app API: profile, food and exercise logging, Gemini on Vertex AI, daily AI limit
├── web-ui/         # React + TypeScript + Vite single-page app (nginx on Cloud Run)
├── deploy/         # Cloud SQL setup script, *.env.example.yaml (real *.env.yaml files are gitignored)
├── startup-auth.bat  # local auth-service runner (Docker Postgres, migrations, port 8081)
├── startup-app.bat   # local app-service runner (ADC, Docker Postgres, migrations, Vertex smoke test, port 8080)
├── startup-ui.bat    # local web-ui dev server (port 5173)
├── startup-all.bat   # starts all three in their own windows, in order, then opens the browser
└── startup.bat       # same as startup-all.bat
```

Each Python service is its own uv project with its own `.venv`, `uv.lock`, `Dockerfile` and `.env`. Run commands from inside the service folder.

## Run locally (Windows, PowerShell)

### 1. Install the prerequisites

- **uv** (Python 3.13 is installed by uv): `winget install astral-sh.uv`
- **Node.js** 22 or newer, with npm
- **Docker Desktop**
- **gcloud CLI**, signed in to a Google Cloud project that has Vertex AI enabled. Only app-service needs it, for the AI estimates.

### 2. One-time setup

```powershell
# Postgres 16 for both services (user postgres, password dev)
docker run -d --name pg -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:16

# Google credentials for Vertex AI
gcloud auth login
gcloud auth application-default login

# app-service settings: allow the web-ui origin (CORS)
Set-Content -Encoding ascii app-service\.env "CORS_ORIGINS=http://localhost:5173"
```

**Google Cloud project.** `startup-app.bat` always uses the project set near its top (`set "GCP_PROJECT=project-232ee661-5909-4559-b7b"`), even if `.env` sets another one. It also makes that project the quota project of your credentials. To run with your own project, change that line. That project needs the Vertex AI API enabled, and your account needs the `aiplatform.user` role on it.

You don't need to create `auth-service/.env`: `startup-auth.bat` creates it with a new JWT signing key and `CORS_ORIGINS=http://localhost:5173`. The other settings have local defaults in each service's `app/config.py`. For example, app-service looks for the auth-service at `http://localhost:8081`. If you set `AUTH_URL` yourself, it must be that address, or every request gets 401.

### 3. Start the three services

With one command:

```powershell
.\startup-all.bat
```

`.\startup.bat` does the same thing. It opens a window for each service, in order. It waits until auth-service is listening on 8081 before starting app-service, and until app-service is listening on 8080 before starting web-ui. Then it opens http://localhost:5173 in your browser. If a port is already in use, it treats that service as already running and doesn't start it again, so you can rerun it after closing one window. If a service doesn't come up, the script stops and names the window that shows why. To stop MealMic, close the three windows, or press Ctrl+C in each.

Or start them yourself, each in its own terminal, in this order:

```powershell
.\startup-auth.bat    # http://localhost:8081  (docs: /docs)
.\startup-app.bat     # http://localhost:8080  (docs: /docs)
.\startup-ui.bat      # http://localhost:5173  <- open this in Chrome or Edge
```

`startup-auth.bat` and `startup-app.bat` start Docker and the `pg` container, create the databases (`auth_db`, `app_db` and their `_test` copies), and apply the migrations before starting uvicorn with auto-reload. `startup-app.bat` also checks that Vertex AI answers. `startup-ui.bat` runs `npm install` the first time, then starts Vite. `web-ui/.env.development` already points the UI at ports 8081 and 8080. Each of the three scripts takes an optional port, for example `.\startup-ui.bat 5174`; `startup-all.bat` always uses the default ports. If you use another UI port, add that origin to `CORS_ORIGINS` in both `.env` files.

### 4. Use it

Open http://localhost:5173, register an account, and fill in the profile. The profile is needed for daily targets and for exercise calories. Then log a meal by typing or with **Speak**. Voice input needs Chrome or Edge, and it works on `localhost` without HTTPS.

### 5. Run the tests

```powershell
cd auth-service; uv run pytest -q; cd ..
cd app-service;  uv run pytest -q; cd ..    # add -m live to call the real Vertex AI
cd web-ui;       npm test; cd ..
```

The Python tests use the `auth_db_test` and `app_db_test` databases. If Docker gave `pg` a host port other than 5432, set `$env:TEST_DATABASE_URL = "postgresql+psycopg://postgres:dev@localhost:<port>/app_db_test"` (or `auth_db_test`) first. `docker port pg 5432` shows the port.

### Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `OPTIONS ... 405 Method Not Allowed` in the app-service log; the UI can't reach the API | `CORS_ORIGINS` in `app-service/.env` doesn't include the UI's origin. Add `http://localhost:5173`, then restart app-service: auto-reload doesn't pick up `.env` changes. |
| Every API call returns 401 and the UI goes back to the login page | app-service can't fetch the auth-service's signing keys. Check that auth-service is running and that `AUTH_URL` in `app-service/.env` is `http://localhost:8081` (or not set). |
| `GET /api/vertex-check` returns 401 in the browser | Expected: every `/api/...` endpoint except `/api/hello` needs a login token. Use the PowerShell example under app-service, or the **Authorize** button at `/docs`. |
| `Could not start the Docker container "pg"` | Create the container once (step 2), or start Docker Desktop. |
| `Port ... is already in use` | Stop the other process, or pass another port to the script. |
| Estimates fail with `AI_UNAVAILABLE` | Run `gcloud auth application-default login` again, and check that the project in `startup-app.bat` has Vertex AI enabled and that your account can use it. |
| `RATE_LIMITED` (429) on estimates | The user made 100 AI estimates in the last 24 hours. Set a higher `AI_DAILY_LIMIT` in `app-service/.env` for local testing. |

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
| POST | `/api/food/estimate` | `{text}` → items, quantities, units, nutrients, totals (AI; counts toward the daily limit) |
| POST, GET | `/api/food/entries` | save a confirmed meal; list a day's meals (`?date=YYYY-MM-DD`) |
| GET, PUT, DELETE | `/api/food/entries/{id}` | one meal; PUT re-estimates when the text changes |
| GET | `/api/food/summary`, `/api/food/summaries` | a day's totals and targets (`?date`); a range of days (`?start&end`, at most 62) |
| POST | `/api/exercise/estimate` | `{text, answers?}` → questions, or activities with duration, MET and calories (AI; needs a profile) |
| POST | `/api/exercise/entries`, `/api/exercise/entries/batch` | save one activity, or all activities from one description in one transaction |
| GET, PUT, DELETE | `/api/exercise/entries[/{id}]`, `/api/exercise/summaries` | list, change and delete activities; a range of days |

All of these need a Bearer JWT. Errors the client handles have the shape `{"detail": {"code", "message"}}`, for example `NOT_FOOD`, `PROFILE_REQUIRED`, `AI_UNAVAILABLE` or `RATE_LIMITED`.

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

## web-ui (port 5173)

`.\startup-ui.bat [port]` runs `npm install` the first time, then the Vite dev server. Manually:

```powershell
cd web-ui
npm install
npm run dev       # http://localhost:5173
npm test          # Vitest
npm run lint      # oxlint
npm run build     # type-check and production build into dist/
```

The API addresses are build-time settings: `VITE_AUTH_URL` and `VITE_APP_URL` in `web-ui/.env.development` (local ports 8081 and 8080) and `web-ui/.env.production` (the Cloud Run URLs). Neither file holds secrets.

## Deploy

Apply new migrations to Cloud SQL before you deploy code that needs them: `.\deploy\setup-cloudsql.ps1 -SkipGrants`. It asks for the database passwords, so run it in your own terminal. Then deploy the changed services:

```powershell
gcloud run deploy auth-service --source .\auth-service --region $REGION --service-account $AUTH_SA `
  --allow-unauthenticated --min-instances 0 --max-instances 3 --concurrency 40 --add-cloudsql-instances $SQL_CONN --env-vars-file .\deploy\auth.env.yaml
gcloud run deploy app-service --source .\app-service --region $REGION --service-account $APP_SA `
  --allow-unauthenticated --min-instances 0 --max-instances 3 --concurrency 40 --add-cloudsql-instances $SQL_CONN --env-vars-file .\deploy\app.env.yaml
gcloud run deploy web-ui --source .\web-ui --region $REGION --allow-unauthenticated --min-instances 0 --max-instances 3
```

Each API instance holds at most `DB_POOL_SIZE` + `DB_MAX_OVERFLOW` (2 + 1) database connections, so 2 services x 3 instances stay under the ~25 connections db-f1-micro allows. Raise `--max-instances` only together with a smaller pool or a bigger Cloud SQL tier.
