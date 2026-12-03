import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import api_error
from app.models import User
from app.security.service_identity import verify_service_caller

router = APIRouter(prefix="/internal", tags=["internal"])


class PingResponse(BaseModel):
    message: str
    caller: str


class InternalUser(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    created_at: datetime


@router.get("/ping", response_model=PingResponse)
def ping(caller: str = Depends(verify_service_caller)) -> PingResponse:
    return PingResponse(message="pong from auth-service", caller=caller)


@router.get("/users/{user_id}", response_model=InternalUser)
def get_user(
    user_id: uuid.UUID,
    _caller: str = Depends(verify_service_caller),
    db: Session = Depends(get_db),
) -> InternalUser:
    user = db.get(User, user_id)
    if user is None:
        raise api_error(404, "USER_NOT_FOUND", "User not found.")
    return InternalUser(id=user.id, email=user.email, display_name=user.display_name, created_at=user.created_at)
