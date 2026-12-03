import base64
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPrivateKey
from jwt.algorithms import RSAAlgorithm

from app.config import settings


@lru_cache
def _private_key() -> RSAPrivateKey:
    if not settings.jwt_private_key_b64:
        raise RuntimeError("JWT_PRIVATE_KEY_B64 is not set")
    pem = base64.b64decode(settings.jwt_private_key_b64)
    key = serialization.load_pem_private_key(pem, password=None)
    if not isinstance(key, RSAPrivateKey):
        raise RuntimeError("JWT_PRIVATE_KEY_B64 must be an RSA private key")
    return key


@lru_cache
def kid() -> str:
    der = _private_key().public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return hashlib.sha256(der).hexdigest()[:16]


def issue_token(user_id: uuid.UUID, email: str, name: str) -> tuple[str, int]:
    now = datetime.now(timezone.utc)
    ttl = settings.jwt_ttl_minutes * 60
    claims = {
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "sub": str(user_id),
        "email": email,
        "name": name,
        "iat": now,
        "exp": now + timedelta(seconds=ttl),
    }
    token = jwt.encode(claims, _private_key(), algorithm="RS256", headers={"kid": kid()})
    return token, ttl


def jwks() -> dict:
    jwk = json.loads(RSAAlgorithm.to_jwk(_private_key().public_key()))
    jwk.update({"kid": kid(), "use": "sig", "alg": "RS256"})
    return {"keys": [jwk]}
