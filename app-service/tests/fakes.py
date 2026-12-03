import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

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
