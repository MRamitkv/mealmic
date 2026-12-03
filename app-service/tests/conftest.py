import os
from collections.abc import Iterator

# Must be set before app modules are imported. Env vars win over .env.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:dev@localhost:5432/app_db_test"
)
os.environ["JWT_ISSUER"] = "mealmic-auth"
os.environ["JWT_AUDIENCE"] = "mealmic-app"
os.environ["AUTH_URL"] = "http://auth.invalid"
os.environ["JWKS_URL"] = ""
os.environ["CORS_ORIGINS"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import models  # noqa: E402, F401
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.ai.provider import LlmError, get_llm_provider  # noqa: E402
from app.clients import auth_client  # noqa: E402
from app.main import app  # noqa: E402
from app.security import current_user  # noqa: E402
from tests.fakes import TEST_PUBLIC_KEY, FakeLlmProvider  # noqa: E402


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


@pytest.fixture(autouse=True)
def _trust_test_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(current_user, "get_signing_key", lambda token: TEST_PUBLIC_KEY)


@pytest.fixture(autouse=True)
def _no_auth_service(monkeypatch: pytest.MonkeyPatch) -> None:
    # Tests never call the real auth-service; individual tests override get_user when they need it.
    monkeypatch.setattr(auth_client, "get_user", lambda user_id: None)


@pytest.fixture(autouse=True)
def _no_real_llm() -> Iterator[None]:
    # Any endpoint that reaches the model without a test-installed fake fails loudly instead of calling Vertex.
    app.dependency_overrides[get_llm_provider] = lambda: FakeLlmProvider(LlmError("unexpected LLM call in test"))
    yield
    app.dependency_overrides.pop(get_llm_provider, None)


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session
