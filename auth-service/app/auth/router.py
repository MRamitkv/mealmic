from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.schemas import LoginRequest, RegisterRequest, TokenResponse, UserOut
from app.auth.strategies import STRATEGIES, InvalidCredentials
from app.db import get_db
from app.errors import api_error
from app.models import User
from app.security.jwt_issuer import issue_token
from app.security.passwords import hash_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _email_taken():
    return api_error(409, "EMAIL_TAKEN", "An account with this email already exists.")


def _token_response(user: User) -> TokenResponse:
    token, ttl = issue_token(user.id, user.email, user.display_name)
    return TokenResponse(
        access_token=token,
        expires_in=ttl,
        user=UserOut(id=user.id, email=user.email, display_name=user.display_name),
    )


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=TokenResponse)
def register(body: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = body.email.strip().lower()
    # Never link to an existing (e.g. Google-only) account here: without email verification that allows takeover.
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise _email_taken()
    user = User(email=email, password_hash=hash_password(body.password), display_name=body.display_name)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _email_taken()
    return _token_response(user)


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    try:
        user = STRATEGIES["password"].authenticate(db, {"email": body.email, "password": body.password})
    except InvalidCredentials:
        raise api_error(401, "INVALID_CREDENTIALS", "Invalid email or password.")
    return _token_response(user)
