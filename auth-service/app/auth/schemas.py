import uuid
from typing import Annotated

from pydantic import AfterValidator, BaseModel, EmailStr


def _password_bytes(pw: str) -> str:
    n = len(pw.encode("utf-8"))
    if not 8 <= n <= 72:
        raise ValueError("Password must be 8-72 bytes.")
    return pw


def _display_name(name: str) -> str:
    name = name.strip()
    if not 1 <= len(name) <= 100:
        raise ValueError("Display name must be 1-100 characters.")
    return name


def _login_password(pw: str) -> str:
    # bcrypt rejects passwords over 72 bytes, so fail validation instead of raising later.
    if not 1 <= len(pw.encode("utf-8")) <= 72:
        raise ValueError("Password must be 1-72 bytes.")
    return pw


class RegisterRequest(BaseModel):
    email: EmailStr
    password: Annotated[str, AfterValidator(_password_bytes)]
    display_name: Annotated[str, AfterValidator(_display_name)]


class LoginRequest(BaseModel):
    email: EmailStr
    password: Annotated[str, AfterValidator(_login_password)]


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut
