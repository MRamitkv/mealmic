import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

from app.clients import auth_client
from app.clients.auth_client import get_user as real_get_user  # conftest replaces the module attribute per test
from tests.fakes import bearer, make_token
from tests.test_profile import BODY


@pytest.fixture
def fake_headers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_client, "service_auth_headers", lambda: {"Authorization": "Bearer svc"})


def _fake_get(status: int, payload: dict | None = None, calls: list | None = None):
    def fake(url: str, headers: dict, timeout: float) -> httpx.Response:
        if calls is not None:
            calls.append((url, headers))
        return httpx.Response(status, json=payload or {})

    return fake


def test_get_user_ok(monkeypatch: pytest.MonkeyPatch, fake_headers: None) -> None:
    calls: list = []
    user = {"id": "u1", "email": "a@b.com", "display_name": "From Auth", "created_at": "2026-12-03T00:00:00Z"}
    monkeypatch.setattr(auth_client.httpx, "get", _fake_get(200, user, calls))
    assert real_get_user("u1") == user
    assert calls == [("http://auth.invalid/internal/users/u1", {"Authorization": "Bearer svc"})]


def test_get_user_404_is_none(monkeypatch: pytest.MonkeyPatch, fake_headers: None) -> None:
    monkeypatch.setattr(auth_client.httpx, "get", _fake_get(404))
    assert real_get_user("u1") is None


def test_get_user_network_error_is_none(monkeypatch: pytest.MonkeyPatch, fake_headers: None) -> None:
    def boom(*a, **k):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(auth_client.httpx, "get", boom)
    assert real_get_user("u1") is None


def test_get_user_token_failure_is_none(monkeypatch: pytest.MonkeyPatch) -> None:
    # What happens locally with a user ADC login: fetch_id_token raises.
    def no_token():
        raise RuntimeError("no service account credentials")

    monkeypatch.setattr(auth_client, "service_auth_headers", no_token)
    assert real_get_user("u1") is None


def test_display_name_prefers_auth_service(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_client, "get_user", lambda uid: {"display_name": "From Auth"})
    assert auth_client.display_name_for("u1", "From Token") == "From Auth"


def test_display_name_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth_client, "get_user", lambda uid: None)
    assert auth_client.display_name_for("u1", "From Token") == "From Token"
    assert auth_client.display_name_for("u1", "") is None


def test_profile_uses_auth_service_name(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []

    def fake_get_user(user_id: str) -> dict:
        seen.append(user_id)
        return {"display_name": "From Auth"}

    monkeypatch.setattr(auth_client, "get_user", fake_get_user)
    user_id = uuid.uuid4()
    h = bearer(make_token(user_id, name="From Token"))
    assert client.put("/api/profile", json=BODY, headers=h).json()["display_name"] == "From Auth"
    assert client.get("/api/profile", headers=h).json()["display_name"] == "From Auth"
    assert seen == [str(user_id), str(user_id)]


def test_profile_still_works_when_auth_service_unavailable(client: TestClient) -> None:
    # conftest makes get_user return None
    h = bearer(make_token(uuid.uuid4(), name="From Token"))
    put = client.put("/api/profile", json=BODY, headers=h)
    assert put.status_code == 200
    assert put.json()["display_name"] == "From Token"
    get = client.get("/api/profile", headers=h)
    assert get.status_code == 200
    assert get.json()["display_name"] == "From Token"


@pytest.fixture
def fetch_calls(monkeypatch: pytest.MonkeyPatch):
    """Fake fetch_id_token plus a controllable clock. Returns (calls list, clock dict, outcome dict)."""
    auth_client.reset_token_cache()
    calls: list[str] = []
    clock = {"now": 1000.0}
    outcome: dict = {"error": None}

    def fake_fetch(request, audience: str) -> str:
        calls.append(audience)
        if outcome["error"]:
            raise outcome["error"]
        return f"token-{len(calls)}"

    monkeypatch.setattr(auth_client.id_token, "fetch_id_token", fake_fetch)
    monkeypatch.setattr(auth_client.time, "monotonic", lambda: clock["now"])
    yield calls, clock, outcome
    auth_client.reset_token_cache()


def test_token_is_cached(fetch_calls) -> None:
    calls, clock, _ = fetch_calls
    assert auth_client.service_auth_headers() == {"Authorization": "Bearer token-1"}
    clock["now"] += auth_client.TOKEN_TTL_SECONDS - 1
    assert auth_client.service_auth_headers() == {"Authorization": "Bearer token-1"}
    assert calls == ["http://auth.invalid"]


def test_token_refreshed_after_ttl(fetch_calls) -> None:
    calls, clock, _ = fetch_calls
    auth_client.service_auth_headers()
    clock["now"] += auth_client.TOKEN_TTL_SECONDS + 1
    assert auth_client.service_auth_headers() == {"Authorization": "Bearer token-2"}
    assert len(calls) == 2


def test_failure_is_remembered_then_retried(fetch_calls) -> None:
    calls, clock, outcome = fetch_calls
    outcome["error"] = RuntimeError("no metadata server")
    for _ in range(3):
        with pytest.raises(RuntimeError):
            auth_client.service_auth_headers()
    assert len(calls) == 1  # only the first attempt actually tried to fetch
    outcome["error"] = None
    clock["now"] += auth_client.FAILURE_BACKOFF_SECONDS + 1
    assert auth_client.service_auth_headers() == {"Authorization": "Bearer token-2"}
    assert len(calls) == 2
