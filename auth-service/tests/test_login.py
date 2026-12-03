from fastapi.testclient import TestClient

from tests.conftest import register


def _login(client: TestClient, email: str, password: str):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_login_ok(client: TestClient) -> None:
    register(client)
    r = _login(client, "A@b.com", "password123")
    assert r.status_code == 200
    assert r.json()["user"]["email"] == "a@b.com"
    assert r.json()["access_token"]


def test_login_wrong_password(client: TestClient) -> None:
    register(client)
    r = _login(client, "a@b.com", "wrong-password")
    assert r.status_code == 401
    assert r.json() == {"detail": {"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."}}


def test_login_unknown_email_same_body(client: TestClient) -> None:
    register(client)
    wrong_pw = _login(client, "a@b.com", "wrong-password")
    unknown = _login(client, "nobody@b.com", "password123")
    assert unknown.status_code == 401
    assert unknown.json() == wrong_pw.json()


def test_login_password_over_72_bytes_is_422(client: TestClient) -> None:
    assert _login(client, "a@b.com", "a" * 73).status_code == 422
