import uuid

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.security import jwt_issuer
from tests.conftest import TEST_PUBLIC_KEY, register


def test_token_claims(client: TestClient) -> None:
    body = register(client).json()
    token = body["access_token"]
    claims = jwt.decode(token, TEST_PUBLIC_KEY, algorithms=["RS256"], audience="mealmic-app", issuer="mealmic-auth")
    assert claims["sub"] == body["user"]["id"]
    assert claims["email"] == "a@b.com"
    assert claims["name"] == "Amit"
    assert claims["exp"] - claims["iat"] == 3600
    assert jwt.get_unverified_header(token)["kid"] == jwt_issuer.kid()


def test_expired_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "jwt_ttl_minutes", -1)
    token, _ = jwt_issuer.issue_token(uuid.uuid4(), "a@b.com", "A")
    with pytest.raises(jwt.ExpiredSignatureError):
        jwt.decode(token, TEST_PUBLIC_KEY, algorithms=["RS256"], audience="mealmic-app", issuer="mealmic-auth")


def test_jwks_verifies_login_token(client: TestClient) -> None:
    register(client)
    token = client.post("/api/auth/login", json={"email": "a@b.com", "password": "password123"}).json()[
        "access_token"
    ]
    r = client.get("/.well-known/jwks.json")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=600"
    jwk = r.json()["keys"][0]
    assert jwk["kid"] == jwt.get_unverified_header(token)["kid"]
    assert jwk["alg"] == "RS256" and jwk["use"] == "sig"
    assert "d" not in jwk  # public key only
    key = jwt.PyJWK(jwk).key
    claims = jwt.decode(token, key, algorithms=["RS256"], audience="mealmic-app", issuer="mealmic-auth")
    assert claims["email"] == "a@b.com"
