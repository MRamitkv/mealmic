from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User
from app.security.passwords import hash_password, verify_password


class InvalidCredentials(Exception): ...


class AuthStrategy(Protocol):
    name: str

    def authenticate(self, db: Session, credentials: dict) -> User: ...


_DUMMY_HASH = hash_password("dummy-password-for-timing")


class PasswordAuthStrategy:
    name = "password"

    def authenticate(self, db: Session, credentials: dict) -> User:
        email = credentials["email"].strip().lower()
        user = db.scalar(select(User).where(User.email == email))
        if user is None or user.password_hash is None:
            verify_password(credentials["password"], _DUMMY_HASH)  # equal timing
            raise InvalidCredentials()
        if not verify_password(credentials["password"], user.password_hash):
            raise InvalidCredentials()
        return user


STRATEGIES: dict[str, AuthStrategy] = {"password": PasswordAuthStrategy()}
