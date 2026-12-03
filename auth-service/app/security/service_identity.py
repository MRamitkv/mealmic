from fastapi import Header
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from app.config import settings
from app.errors import api_error


def verify_service_caller(authorization: str | None = Header(default=None)) -> str:
    """Checks a Google-signed ID token from another Cloud Run service. Returns the caller's email."""
    unauthorized = api_error(401, "UNAUTHORIZED", "Service identity required.")
    unauthorized.headers = {"WWW-Authenticate": "Bearer"}
    if not settings.auth_audience or not authorization or not authorization.startswith("Bearer "):
        raise unauthorized
    token = authorization.removeprefix("Bearer ")
    try:
        claims = id_token.verify_oauth2_token(token, google_requests.Request(), audience=settings.auth_audience)
    except Exception:
        raise unauthorized
    email = claims.get("email", "")
    if email not in settings.allowed_callers_list:
        raise api_error(403, "FORBIDDEN", "Caller is not allowed.")
    return email
