from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.ai.provider import LlmProvider, get_llm_provider
from app.db import get_db
from app.food import service
from app.food.schemas import EntryCreate, EntryResponse, EstimateRequest, EstimateResponse
from app.security.current_user import CurrentUser, get_current_user

router = APIRouter(prefix="/api/food", tags=["food"])


@router.post("/estimate", response_model=EstimateResponse)
def estimate(
    body: EstimateRequest,
    _user: CurrentUser = Depends(get_current_user),
    provider: LlmProvider = Depends(get_llm_provider),
) -> EstimateResponse:
    return service.estimate(body.text, provider)


@router.post("/entries", status_code=status.HTTP_201_CREATED, response_model=EntryResponse)
def create_entry(
    body: EntryCreate, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> EntryResponse:
    return service.create_entry(db, user.id, body)
