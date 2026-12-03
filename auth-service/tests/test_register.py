from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User
from tests.conftest import register


def test_register_creates_user(client: TestClient, db: Session) -> None:
    r = register(client, email="  New@Example.com ", name="  Amit  ")
    assert r.status_code == 201
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 3600
    assert body["access_token"]
    assert body["user"]["email"] == "new@example.com"
    assert body["user"]["display_name"] == "Amit"
    user = db.scalar(select(User).where(User.email == "new@example.com"))
    assert user is not None and user.password_hash is not None
    assert user.password_hash.startswith("$2b$")
    assert user.password_hash != "password123"


def test_register_duplicate_email_case_insensitive(client: TestClient) -> None:
    assert register(client, email="A@B.com").status_code == 201
    r = register(client, email="a@b.com")
    assert r.status_code == 409
    assert r.json()["detail"]["code"] == "EMAIL_TAKEN"


def test_register_email_taken_even_without_password(client: TestClient, db: Session) -> None:
    db.add(User(email="g@b.com", password_hash=None, google_sub="123", display_name="G"))
    db.commit()
    assert register(client, email="g@b.com").status_code == 409


def test_register_password_too_short(client: TestClient) -> None:
    assert register(client, password="1234567").status_code == 422


def test_register_password_too_long(client: TestClient) -> None:
    assert register(client, password="a" * 73).status_code == 422


def test_register_password_byte_length_not_chars(client: TestClient) -> None:
    # 37 two-byte characters = 74 bytes
    assert register(client, password="é" * 37).status_code == 422


def test_register_invalid_email(client: TestClient) -> None:
    assert register(client, email="not-an-email").status_code == 422


def test_register_blank_display_name(client: TestClient) -> None:
    assert register(client, name="   ").status_code == 422
