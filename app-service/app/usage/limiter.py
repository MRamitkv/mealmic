"""Per-user limit on AI estimate calls in a rolling 24 hours, counted in Postgres so every instance agrees."""

import math
import uuid
from datetime import timedelta

from fastapi import Depends
from pydantic import BaseModel
from sqlalchemy import delete, func, select, text

from app.ai.provider import LlmError, LlmProvider, TaskSpec, get_llm_provider
from app.config import settings
from app.db import SessionLocal
from app.errors import api_error
from app.models import AiRequest
from app.security.current_user import CurrentUser, get_current_user

WINDOW = timedelta(hours=24)


def _wait_text(seconds: float) -> str:
    if seconds < 3600:
        minutes = max(1, math.ceil(seconds / 60))
        return f"{minutes} minute{'s' if minutes != 1 else ''}"
    hours = math.ceil(seconds / 3600)
    return f"{hours} hour{'s' if hours != 1 else ''}"


def reserve(user_id: uuid.UUID, task: str) -> uuid.UUID:
    """Records one AI call for the user, or raises 429 RATE_LIMITED if the last 24 hours already hold the limit."""
    limit = settings.ai_daily_limit
    with SessionLocal() as db, db.begin():
        # One user's concurrent requests queue here, so two can't both take the last slot.
        db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:k, 0))"), {"k": f"ai:{user_id}"})
        cutoff = func.now() - WINDOW
        db.execute(delete(AiRequest).where(AiRequest.user_id == user_id, AiRequest.created_at <= cutoff))
        count, oldest_wait = db.execute(
            select(
                func.count(),
                func.extract("epoch", func.min(AiRequest.created_at) + WINDOW - func.now()),
            ).where(AiRequest.user_id == user_id)
        ).one()
        if count >= limit:
            wait = float(oldest_wait or 0)
            err = api_error(
                429,
                "RATE_LIMITED",
                f"You've used all {limit} AI estimates for the last 24 hours. "
                f"You can estimate again in about {_wait_text(wait)}.",
            )
            err.headers = {"Retry-After": str(max(1, math.ceil(wait)))}
            raise err
        row = AiRequest(user_id=user_id, task=task)
        db.add(row)
        db.flush()
        return row.id


def release(request_id: uuid.UUID) -> None:
    """Gives back a call the AI could not answer, so failures and client retries don't use up the limit."""
    with SessionLocal() as db, db.begin():
        db.execute(delete(AiRequest).where(AiRequest.id == request_id))


class MeteredProvider:
    """Counts each AI call against the user's limit; calls never made (rejected input, no profile) are not counted."""

    def __init__(self, inner: LlmProvider, user_id: uuid.UUID) -> None:
        self.inner = inner
        self.user_id = user_id

    def generate(self, task: TaskSpec, variables: dict[str, str]) -> BaseModel:
        request_id = reserve(self.user_id, task.name)
        try:
            return self.inner.generate(task, variables)
        except LlmError:
            release(request_id)
            raise


def get_metered_provider(
    user: CurrentUser = Depends(get_current_user), provider: LlmProvider = Depends(get_llm_provider)
) -> LlmProvider:
    return MeteredProvider(provider, user.id)
