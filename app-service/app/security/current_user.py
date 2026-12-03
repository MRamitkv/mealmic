import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from fastapi import Header

from app.config import settings
from app.errors import api_error


@dataclass(frozen=True)
class CurrentUser:
    id: uuid.UUID
    email: str
    name: str


@lru_cache
def _jwks_client() -> jwt.PyJWKClient:
    url = settings.jwks_url or f"{settings.auth_url}/.well-known/jwks.json"
    return jwt.PyJWKClient(url, cache_jwk_set=True, lifespan=600, timeout=5)


def get_signing_key(token: str) -> Any:
    return _jwks_client().get_signing_key_from_jwt(token).key


def get_current_user(authorization: str | None = Header(default=None)) -> CurrentUser:
    unauthorized = api_error(401, "UNAUTHORIZED", "Sign in required.")
    unauthorized.headers = {"WWW-Authenticate": "Bearer"}
    if not authorization or not authorization.startswith("Bearer "):
        raise unauthorized
    token = authorization.removeprefix("Bearer ")
    try:
        claims = jwt.decode(
            token,
            get_signing_key(token),
            algorithms=["RS256"],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
            options={"require": ["exp", "sub", "iss", "aud"]},
        )
        user_id = uuid.UUID(claims["sub"])
    except (jwt.PyJWTError, ValueError):
        raise unauthorized
    return CurrentUser(id=user_id, email=claims.get("email", ""), name=claims.get("name", ""))
