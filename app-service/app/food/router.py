import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.ai.provider import LlmProvider
from app.db import get_db
from app.food import service
from app.food.schemas import (
    EntryCreate,
    EntryResponse,
    EntryUpdate,
    EstimateRequest,
    EstimateResponse,
    RangeSummaryResponse,
    SummaryResponse,
)
from app.security.current_user import CurrentUser, get_current_user
from app.usage.limiter import get_metered_provider

router = APIRouter(prefix="/api/food", tags=["food"])


@router.post("/estimate", response_model=EstimateResponse)
def estimate(
    body: EstimateRequest,
    _user: CurrentUser = Depends(get_current_user),
    provider: LlmProvider = Depends(get_metered_provider),
) -> EstimateResponse:
    return service.estimate(body.text, provider)


@router.post("/entries", status_code=status.HTTP_201_CREATED, response_model=EntryResponse)
def create_entry(
    body: EntryCreate, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> EntryResponse:
    return service.create_entry(db, user.id, body)


@router.get("/entries", response_model=list[EntryResponse])
def list_entries(
    day: date = Query(alias="date"), user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[EntryResponse]:
    return service.list_entries(db, user.id, day)


@router.get("/entries/{entry_id}", response_model=EntryResponse)
def get_entry(
    entry_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> EntryResponse:
    return service.entry_to_response(service.get_owned_entry(db, user.id, entry_id))


@router.put("/entries/{entry_id}", response_model=EntryResponse)
def update_entry(
    entry_id: uuid.UUID,
    body: EntryUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    provider: LlmProvider = Depends(get_metered_provider),
) -> EntryResponse:
    return service.update_entry(db, user.id, entry_id, body, provider)


@router.delete("/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_entry(
    entry_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    service.delete_entry(db, user.id, entry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/summary", response_model=SummaryResponse)
def daily_summary(
    day: date = Query(alias="date"), user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> SummaryResponse:
    return service.daily_summary(db, user.id, day)


@router.get("/summaries", response_model=RangeSummaryResponse)
def range_summary(
    start: date,
    end: date,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RangeSummaryResponse:
    """Per-day totals for start..end inclusive (at most 62 days), for week and month views."""
    return service.range_summary(db, user.id, start, end)
