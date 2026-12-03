import httpx
from fastapi import APIRouter, Depends
from google import genai

from app.clients.auth_client import service_auth_headers
from app.config import settings
from app.security.current_user import CurrentUser, get_current_user

router = APIRouter(tags=["hello"])


@router.get("/api/hello")
def hello() -> dict[str, str]:
    result = {"app": "hello from app-service"}
    try:
        r = httpx.get(f"{settings.auth_url}/internal/ping", headers=service_auth_headers(), timeout=10)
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
