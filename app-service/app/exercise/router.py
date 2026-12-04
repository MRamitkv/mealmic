import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.ai.provider import LlmProvider
from app.db import get_db
from app.exercise import service
from app.exercise.schemas import (
    ExerciseBatchCreate,
    ExerciseCreate,
    ExerciseEstimateRequest,
    ExerciseEstimateResponse,
    ExerciseRangeResponse,
    ExerciseResponse,
    ExerciseUpdate,
)
from app.security.current_user import CurrentUser, get_current_user
from app.usage.limiter import get_metered_provider

router = APIRouter(prefix="/api/exercise", tags=["exercise"])


@router.post("/estimate", response_model=ExerciseEstimateResponse)
def estimate(
    body: ExerciseEstimateRequest,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    provider: LlmProvider = Depends(get_metered_provider),
) -> ExerciseEstimateResponse:
    """Returns questions when the AI needs more detail (send the answers back), otherwise the activities."""
    return service.estimate(db, user.id, body.text, body.answers, provider)


@router.post("/entries", status_code=status.HTTP_201_CREATED, response_model=ExerciseResponse)
def create_entry(
    body: ExerciseCreate, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> ExerciseResponse:
    return service.create_entry(db, user.id, body)


@router.post("/entries/batch", status_code=status.HTTP_201_CREATED, response_model=list[ExerciseResponse])
def create_entries(
    body: ExerciseBatchCreate, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[ExerciseResponse]:
    return service.create_entries(db, user.id, body)


@router.get("/entries", response_model=list[ExerciseResponse])
def list_entries(
    day: date = Query(alias="date"), user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[ExerciseResponse]:
    return service.list_entries(db, user.id, day)


@router.get("/entries/{entry_id}", response_model=ExerciseResponse)
def get_entry(
    entry_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> ExerciseResponse:
    return service.to_response(service.get_owned(db, user.id, entry_id))


@router.put("/entries/{entry_id}", response_model=ExerciseResponse)
def update_entry(
    entry_id: uuid.UUID,
    body: ExerciseUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    provider: LlmProvider = Depends(get_metered_provider),
) -> ExerciseResponse:
    return service.update_entry(db, user.id, entry_id, body, provider)


@router.delete("/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_entry(
    entry_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    service.delete_entry(db, user.id, entry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/summaries", response_model=ExerciseRangeResponse)
def range_summary(
    start: date, end: date, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> ExerciseRangeResponse:
    """Calories burned and minutes for every day in start..end inclusive (at most 62 days)."""
    return service.range_summary(db, user.id, start, end)
