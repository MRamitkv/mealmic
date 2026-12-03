import uuid

import pytest
from fastapi.testclient import TestClient

from app.security import service_identity
from tests.conftest import ALLOWED_CALLER, register

AUTH = {"Authorization": "Bearer fake-google-id-token"}


@pytest.fixture
def as_caller(monkeypatch: pytest.MonkeyPatch):
    def _set(email: str) -> None:
        monkeypatch.setattr(service_identity.id_token, "verify_oauth2_token", lambda *a, **k: {"email": email})

    return _set


def test_ping_without_token_is_401(client: TestClient) -> None:
    assert client.get("/internal/ping").status_code == 401


def test_ping_with_invalid_token_is_401(client: TestClient) -> None:
    assert client.get("/internal/ping", headers=AUTH).status_code == 401


def test_ping_disallowed_caller_is_403(client: TestClient, as_caller) -> None:
    as_caller("someone-else@x.iam.gserviceaccount.com")
    assert client.get("/internal/ping", headers=AUTH).status_code == 403


def test_ping_allowed_caller(client: TestClient, as_caller) -> None:
    as_caller(ALLOWED_CALLER)
    r = client.get("/internal/ping", headers=AUTH)
    assert r.status_code == 200
    assert r.json() == {"message": "pong from auth-service", "caller": ALLOWED_CALLER}


def test_internal_user_requires_token(client: TestClient) -> None:
    assert client.get(f"/internal/users/{uuid.uuid4()}").status_code == 401


def test_internal_user_found_and_not_found(client: TestClient, as_caller) -> None:
    user_id = register(client).json()["user"]["id"]
    as_caller(ALLOWED_CALLER)
    r = client.get(f"/internal/users/{user_id}", headers=AUTH)
    assert r.status_code == 200
    assert r.json()["display_name"] == "Amit"
    assert r.json()["email"] == "a@b.com"
    assert client.get(f"/internal/users/{uuid.uuid4()}", headers=AUTH).status_code == 404
