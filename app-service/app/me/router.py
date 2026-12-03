import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.security.current_user import CurrentUser, get_current_user

router = APIRouter(tags=["me"])


class MeResponse(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str


@router.get("/api/me", response_model=MeResponse)
def me(user: CurrentUser = Depends(get_current_user)) -> MeResponse:
    return MeResponse(id=user.id, email=user.email, display_name=user.name)
