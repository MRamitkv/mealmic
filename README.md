# MealMic

MealMic's backend service (`app-service`): a small FastAPI app built to run on Google Cloud Run. It talks to Gemini through Vertex AI and calls a separate auth service using Google-signed ID tokens.

## Tech stack

- Python 3.13, managed with [uv](https://docs.astral.sh/uv/)
- FastAPI + Uvicorn
- `google-genai` (Gemini on Vertex AI)
- `google-auth` for service-to-service ID tokens
- `httpx` for outbound HTTP
- `pydantic-settings` for configuration

## Project layout

```
.
├── src/
│   ├── app/
│   │   ├── main.py        # FastAPI app and routes
│   │   └── config.py      # Settings (env vars / .env)
│   └── pythonproject/     # uv package stub (not used by the service)
├── smoke_vertex.py        # One-off Vertex AI connectivity check
├── Dockerfile             # Container image for Cloud Run
├── .gcloudignore
├── pyproject.toml
└── uv.lock
```

## API

| Method | Path                | Description |
|--------|---------------------|-------------|
| GET    | `/health`           | Liveness check. Returns `{"status": "ok", "service": "app-service"}`. |
| GET    | `/api/hello`        | Returns a greeting, plus the reply from the auth service's `/internal/ping`. If the auth service can't be reached, `auth` says `unavailable (...)` instead. |
| GET    | `/api/vertex-check` | Sends a fixed prompt to the configured Gemini model and returns its reply. Use it to confirm Vertex AI access. |

Interactive docs are at `/docs` while the server is running.

## Configuration

Settings come from environment variables, or from a `.env` file in the working directory. `.env` is gitignored.

| Variable       | Default                  | Purpose |
|----------------|--------------------------|---------|
| `AUTH_URL`     | `http://localhost:8081`  | Base URL of the auth service. Also used as the audience of the ID token. |
| `GCP_PROJECT`  | *(set in `config.py`)*   | Google Cloud project for Vertex AI. |
| `GCP_REGION`   | `us`                     | Vertex AI location. |
| `GEMINI_MODEL` | `gemini-3.8-flash`       | Gemini model used by `/api/vertex-check`. |
| `CORS_ORIGINS` | *(empty)*                | Comma-separated allowed origins, e.g. the web UI's URL. CORS is off when this is empty. |

Example `.env`:

```env
AUTH_URL=http://localhost:8081
GCP_PROJECT=your-gcp-project-id
GCP_REGION=us
GEMINI_MODEL=gemini-3.8-flash
CORS_ORIGINS=http://localhost:5173
```

## Running locally

Prerequisites: [uv](https://docs.astral.sh/uv/getting-started/installation/), and the [gcloud CLI](https://cloud.google.com/sdk/docs/install) for the Vertex AI and auth calls.

```bash
# Install dependencies
uv sync

# Log in with Application Default Credentials (needed for Vertex AI)
gcloud auth application-default login

# Start the server with auto-reload
uv run uvicorn app.main:app --app-dir src --reload --port 8080
```

Then open http://localhost:8080/health.

> **Note:** `/api/hello` gets its ID token from `google.oauth2.id_token.fetch_id_token`. That works on Cloud Run through the metadata server, and locally with service-account credentials. With your user credentials, the `auth` field will usually read `unavailable (...)`, which is expected.

### Vertex AI smoke test

```bash
GCP_PROJECT=your-gcp-project-id uv run python smoke_vertex.py
```

## Docker

```bash
docker build -t mealmic-app .
docker run -p 8080:8080 --env-file .env mealmic-app
```

The container listens on `$PORT`, which defaults to `8080`, as Cloud Run expects.

## Deploying to Cloud Run

```bash
gcloud run deploy app-service \
  --source . \
  --region <region> \
  --set-env-vars AUTH_URL=<auth-service-url>,GCP_PROJECT=<project-id>,GCP_REGION=us,GEMINI_MODEL=gemini-3.8-flash
```

The service account the service runs as (e.g. `app-sa`) needs:

- `roles/aiplatform.user`, to call Vertex AI
- `roles/run.invoker` on the auth service, to call `/internal/ping`
