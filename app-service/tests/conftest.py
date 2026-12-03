import os

# Must be set before app modules are imported. Env vars win over .env.
os.environ["JWT_ISSUER"] = "mealmic-auth"
os.environ["JWT_AUDIENCE"] = "mealmic-app"
os.environ["AUTH_URL"] = "http://auth.invalid"
os.environ["JWKS_URL"] = ""
os.environ["CORS_ORIGINS"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.security import current_user  # noqa: E402
from tests.fakes import TEST_PUBLIC_KEY  # noqa: E402


@pytest.fixture(autouse=True)
def _trust_test_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(current_user, "get_signing_key", lambda token: TEST_PUBLIC_KEY)


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)
