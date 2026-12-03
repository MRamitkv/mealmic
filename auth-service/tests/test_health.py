from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "auth-service"}


def test_startup_fails_without_signing_key(monkeypatch) -> None:
    import pytest

    from app.config import settings
    from app.main import app
    from app.security import jwt_issuer

    monkeypatch.setattr(settings, "jwt_private_key_b64", "")
    jwt_issuer._private_key.cache_clear()
    jwt_issuer.kid.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="JWT_PRIVATE_KEY_B64"):
            with TestClient(app):
                pass
    finally:
        monkeypatch.undo()
        jwt_issuer._private_key.cache_clear()
        jwt_issuer.kid.cache_clear()


def test_startup_ok_with_signing_key() -> None:
    from app.main import app

    with TestClient(app) as c:
        assert c.get("/health").status_code == 200
