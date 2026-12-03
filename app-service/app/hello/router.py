import httpx
from fastapi import APIRouter, Depends
from google import genai
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from app.config import settings
from app.security.current_user import CurrentUser, get_current_user

router = APIRouter(tags=["hello"])


def _service_auth_header() -> dict[str, str]:
    # On Cloud Run this returns an ID token for app-sa from the metadata server.
    token = id_token.fetch_id_token(google_requests.Request(), settings.auth_url)
    return {"Authorization": f"Bearer {token}"}


@router.get("/api/hello")
def hello() -> dict[str, str]:
    result = {"app": "hello from app-service"}
    try:
        r = httpx.get(f"{settings.auth_url}/internal/ping", headers=_service_auth_header(), timeout=10)
        r.raise_for_status()
        result["auth"] = r.json()["message"]
    except httpx.HTTPStatusError as e:
        result["auth"] = f"unavailable (HTTP {e.response.status_code})"
    except Exception as e:
        result["auth"] = f"unavailable ({type(e).__name__})"
    return result


@router.get("/api/vertex-check")
def vertex_check(_user: CurrentUser = Depends(get_current_user)) -> dict[str, str]:
    client = genai.Client(
        vertexai=True,
        project=settings.gcp_project.strip(),
        location=settings.gcp_region.strip(),
    )
    resp = client.models.generate_content(
        model=settings.gemini_model.strip(),
        contents="Reply with exactly: vertex ok",
    )
    return {"model": settings.gemini_model, "reply": (resp.text or "").strip()}
