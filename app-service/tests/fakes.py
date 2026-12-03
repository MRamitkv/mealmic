import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from pydantic import BaseModel

from app.ai.provider import TaskSpec

TEST_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
TEST_PUBLIC_KEY = TEST_KEY.public_key()
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def make_token(
    sub: uuid.UUID | str | None = None, *, key: Any = TEST_KEY, drop: tuple[str, ...] = (), **overrides: Any
) -> str:
    """A token shaped like auth-service's. `drop` removes claims; `overrides` replaces them."""
    now = datetime.now(timezone.utc)
    claims: dict[str, Any] = {
        "iss": "mealmic-auth",
        "aud": "mealmic-app",
        "sub": str(sub or uuid.uuid4()),
        "email": "a@b.com",
        "name": "Amit",
        "iat": now,
        "exp": now + timedelta(minutes=60),
    }
    claims.update(overrides)
    for name in drop:
        claims.pop(name)
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "test"})


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


class FakeLlmProvider:
    """Returns a fixed result (or raises it, if it is an exception) and records every call."""

    def __init__(self, result: BaseModel | Exception) -> None:
        self.result = result
        self.calls: list[tuple[str, dict[str, str]]] = []

    @property
    def call_count(self) -> int:
        return len(self.calls)

    def generate(self, task: TaskSpec, variables: dict[str, str]) -> BaseModel:
        self.calls.append((task.name, dict(variables)))
        if isinstance(self.result, Exception):
            raise self.result
        return self.result
