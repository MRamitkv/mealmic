import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from tests.fakes import OTHER_KEY, bearer, make_token


def _assert_unauthorized(r) -> None:
    assert r.status_code == 401
    assert r.json()["detail"]["code"] == "UNAUTHORIZED"
    assert r.headers["www-authenticate"] == "Bearer"


def test_no_header(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me"))


def test_not_bearer(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me", headers={"Authorization": "Basic abc"}))


def test_garbage_token(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me", headers=bearer("garbage")))


def test_expired_token(client: TestClient) -> None:
    past = datetime.now(timezone.utc) - timedelta(hours=2)
    token = make_token(iat=past, exp=past + timedelta(minutes=60))
    _assert_unauthorized(client.get("/api/me", headers=bearer(token)))


def test_wrong_audience(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me", headers=bearer(make_token(aud="someone-else"))))


def test_wrong_issuer(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me", headers=bearer(make_token(iss="evil"))))


def test_signed_by_other_key(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me", headers=bearer(make_token(key=OTHER_KEY))))


@pytest.mark.parametrize("claim", ["exp", "sub", "iss", "aud"])
def test_missing_required_claim(client: TestClient, claim: str) -> None:
    _assert_unauthorized(client.get("/api/me", headers=bearer(make_token(drop=(claim,)))))


def test_sub_not_uuid(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/me", headers=bearer(make_token(sub="not-a-uuid"))))


def test_valid_token(client: TestClient) -> None:
    user_id = uuid.uuid4()
    r = client.get("/api/me", headers=bearer(make_token(user_id)))
    assert r.status_code == 200
    assert r.json() == {"id": str(user_id), "email": "a@b.com", "display_name": "Amit"}


def test_vertex_check_requires_token(client: TestClient) -> None:
    _assert_unauthorized(client.get("/api/vertex-check"))


def test_hello_is_public(client: TestClient) -> None:
    r = client.get("/api/hello")
    assert r.status_code == 200
    assert r.json()["app"] == "hello from app-service"
