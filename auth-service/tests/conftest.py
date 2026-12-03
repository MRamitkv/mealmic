import base64
import os
from collections.abc import Iterator

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

TEST_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
TEST_PUBLIC_KEY = TEST_KEY.public_key()
ALLOWED_CALLER = "app-sa@test-project.iam.gserviceaccount.com"

# Must be set before app modules are imported. Env vars win over .env.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:dev@localhost:5432/auth_db_test"
)
os.environ["JWT_PRIVATE_KEY_B64"] = base64.b64encode(
    TEST_KEY.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
).decode()
os.environ["JWT_ISSUER"] = "mealmic-auth"
os.environ["JWT_AUDIENCE"] = "mealmic-app"
os.environ["JWT_TTL_MINUTES"] = "60"
os.environ["AUTH_AUDIENCE"] = "https://test"
os.environ["ALLOWED_CALLERS"] = ALLOWED_CALLER
os.environ["CORS_ORIGINS"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import models  # noqa: E402, F401
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _schema() -> Iterator[None]:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def _clean_tables() -> None:
    names = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {names} CASCADE"))


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


def register(client: TestClient, email: str = "a@b.com", password: str = "password123", name: str = "Amit"):
    return client.post("/api/auth/register", json={"email": email, "password": password, "display_name": name})
