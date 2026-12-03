import time

import httpx
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from app.config import settings

TOKEN_TTL_SECONDS = 30 * 60  # Google ID tokens are valid for 1 hour
FAILURE_BACKOFF_SECONDS = 5 * 60

_cached_token: str | None = None
_token_expires_at = 0.0
_failed_until = 0.0


def service_auth_headers() -> dict[str, str]:
    """Google ID token for this service's account, with auth-service as audience.

    Works on Cloud Run (metadata server). Locally, with a user ADC login, fetching takes ~3 s and then fails,
    so a failure is remembered for a few minutes instead of being retried on every request.
    """
    global _cached_token, _token_expires_at, _failed_until
    now = time.monotonic()
    if _cached_token and now < _token_expires_at:
        return {"Authorization": f"Bearer {_cached_token}"}
    if now < _failed_until:
        raise RuntimeError("Service identity token unavailable (recent failure)")
    try:
        token = id_token.fetch_id_token(google_requests.Request(), settings.auth_url)
    except Exception:
        _failed_until = now + FAILURE_BACKOFF_SECONDS
        raise
    _cached_token, _token_expires_at = token, now + TOKEN_TTL_SECONDS
    return {"Authorization": f"Bearer {token}"}


def reset_token_cache() -> None:
    global _cached_token, _token_expires_at, _failed_until
    _cached_token, _token_expires_at, _failed_until = None, 0.0, 0.0


def get_user(user_id: str) -> dict | None:
    """Returns None on any failure; callers must not fail because of it."""
    try:
        r = httpx.get(f"{settings.auth_url}/internal/users/{user_id}", headers=service_auth_headers(), timeout=5)
        return r.json() if r.status_code == 200 else None
    except Exception:
        return None


def display_name_for(user_id: str, fallback: str) -> str | None:
    user = get_user(user_id)
    name = user.get("display_name") if isinstance(user, dict) else None
    return name or fallback or None
