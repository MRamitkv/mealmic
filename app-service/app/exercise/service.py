import math
import uuid
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.provider import LlmError, LlmProvider
from app.ai.tasks import EXERCISE_ESTIMATE, ExerciseEstimate
from app.errors import api_error
from app.exercise.schemas import (
    MAX_CALORIES,
    ExerciseCreate,
    ExerciseDay,
    ExerciseEstimateResponse,
    ExerciseRangeResponse,
    ExerciseResponse,
    ExerciseUpdate,
)
from app.food.guard import guard
from app.models import ExerciseEntry, HealthProfile

OUT_OF_SCOPE_MESSAGE = "I can only log exercise and physical activity. Try: '30 minutes of brisk walking'."
INTENSITIES = ("light", "moderate", "vigorous")
MAX_RANGE_DAYS = 62


def formula_calories(met: float, weight_kg: float, duration_min: int) -> float:
    """Standard estimate: MET x body weight (kg) x hours."""
    return met * weight_kg * duration_min / 60


def _half_up(x: float) -> int:
    return int(math.floor(x + 0.5))


def profile_required():
    return api_error(422, "PROFILE_REQUIRED", "Set up your profile first, so calories burned can use your weight.")


def not_exercise():
    return api_error(422, "NOT_EXERCISE", OUT_OF_SCOPE_MESSAGE)


def ai_unavailable():
    return api_error(502, "AI_UNAVAILABLE", "Couldn't estimate calories burned right now. Please try again.")


def estimate(
    db: Session, user_id: uuid.UUID, text: str, duration_min: int, provider: LlmProvider
) -> ExerciseEstimateResponse:
    cleaned = guard(text, OUT_OF_SCOPE_MESSAGE)
    profile = db.get(HealthProfile, user_id)
    if profile is None:
        raise profile_required()
    weight_kg = float(profile.weight_kg)
    variables = {
        "text": cleaned,
        "duration_min": str(duration_min),
        "sex": profile.sex,
        "age": str(profile.age),
        "weight_kg": f"{weight_kg:g}",
        "height_cm": f"{float(profile.height_cm):g}",
    }
    try:
        raw = provider.generate(EXERCISE_ESTIMATE, variables)
    except LlmError:
        raise ai_unavailable()
    if not isinstance(raw, ExerciseEstimate):
        raise ai_unavailable()
    if not raw.is_exercise or not raw.activity.strip():
        raise not_exercise()

    met = raw.met if math.isfinite(raw.met) else 0.0
    if not 1 <= met <= 25:
        raise ai_unavailable()  # not a usable MET value; better to retry than to guess
    expected = formula_calories(met, weight_kg, duration_min)
    calories = raw.calories_burned
    # Trust the model's personalised number only while it stays near the standard formula.
    if not math.isfinite(calories) or not 0.5 * expected <= calories <= 2 * expected:
        calories = expected
    intensity = raw.intensity.strip().lower()
    if intensity not in INTENSITIES:
        intensity = "light" if met < 3 else "moderate" if met < 6 else "vigorous"
    return ExerciseEstimateResponse(
        text=cleaned,
        activity=" ".join(raw.activity.split())[:100],
        duration_min=duration_min,
        met=round(met, 1),
        intensity=intensity,  # type: ignore[arg-type]
        calories_burned=min(_half_up(calories), MAX_CALORIES),
    )


def to_response(e: ExerciseEntry) -> ExerciseResponse:
    return ExerciseResponse.model_validate(e, from_attributes=True)


def create_entry(db: Session, user_id: uuid.UUID, body: ExerciseCreate) -> ExerciseResponse:
    entry = ExerciseEntry(
        user_id=user_id,
        entry_date=body.performed_at.date(),  # local date, before any UTC conversion
        performed_at=body.performed_at,
        raw_text=body.raw_text,
        activity=body.activity,
        duration_min=body.duration_min,
        met=body.met,
        intensity=body.intensity,
        calories_burned=body.calories_burned,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return to_response(entry)


def entry_not_found():
    return api_error(404, "ENTRY_NOT_FOUND", "Entry not found.")


def get_owned(db: Session, user_id: uuid.UUID, entry_id: uuid.UUID) -> ExerciseEntry:
    entry = db.scalar(select(ExerciseEntry).where(ExerciseEntry.id == entry_id, ExerciseEntry.user_id == user_id))
    if entry is None:
        raise entry_not_found()
    return entry


def list_entries(db: Session, user_id: uuid.UUID, day: date) -> list[ExerciseResponse]:
    rows = db.scalars(
        select(ExerciseEntry)
        .where(ExerciseEntry.user_id == user_id, ExerciseEntry.entry_date == day)
        .order_by(ExerciseEntry.performed_at, ExerciseEntry.created_at)
    ).all()
    return [to_response(e) for e in rows]


def update_entry(
    db: Session, user_id: uuid.UUID, entry_id: uuid.UUID, body: ExerciseUpdate, provider: LlmProvider
) -> ExerciseResponse:
    entry = get_owned(db, user_id, entry_id)
    sent = body.model_fields_set
    new_duration = body.duration_min if "duration_min" in sent and body.duration_min is not None else entry.duration_min

    if "calories_burned" in sent and body.calories_burned is not None:
        entry.calories_burned = body.calories_burned
        if "raw_text" in sent and body.raw_text is not None:
            entry.raw_text = body.raw_text
    elif "raw_text" in sent and body.raw_text is not None and body.raw_text != entry.raw_text:
        est = estimate(db, user_id, body.raw_text, new_duration, provider)  # may raise 422/502: entry unchanged
        entry.raw_text = est.text
        entry.activity = est.activity
        entry.met = est.met
        entry.intensity = est.intensity
        entry.calories_burned = est.calories_burned
    elif new_duration != entry.duration_min:
        # Calories scale with time at the same intensity.
        entry.calories_burned = min(_half_up(entry.calories_burned * new_duration / entry.duration_min), MAX_CALORIES)

    entry.duration_min = new_duration
    if "activity" in sent and body.activity is not None:
        entry.activity = body.activity
    if "performed_at" in sent and body.performed_at is not None:
        entry.performed_at = body.performed_at
        entry.entry_date = body.performed_at.date()
    entry.updated_at = func.now()
    db.commit()
    db.refresh(entry)
    return to_response(entry)


def delete_entry(db: Session, user_id: uuid.UUID, entry_id: uuid.UUID) -> None:
    db.delete(get_owned(db, user_id, entry_id))
    db.commit()


def range_summary(db: Session, user_id: uuid.UUID, start: date, end: date) -> ExerciseRangeResponse:
    if end < start:
        raise api_error(422, "INVALID_RANGE", "end must be on or after start.")
    span = (end - start).days + 1
    if span > MAX_RANGE_DAYS:
        raise api_error(422, "INVALID_RANGE", f"A range can cover at most {MAX_RANGE_DAYS} days.")
    rows = db.scalars(
        select(ExerciseEntry).where(
            ExerciseEntry.user_id == user_id, ExerciseEntry.entry_date >= start, ExerciseEntry.entry_date <= end
        )
    ).all()
    by_day: dict[date, list[ExerciseEntry]] = defaultdict(list)
    for e in rows:
        by_day[e.entry_date].append(e)
    days = []
    for d in (start + timedelta(days=i) for i in range(span)):
        es = by_day.get(d, [])
        days.append(
            ExerciseDay(
                date=d,
                calories_burned=sum(e.calories_burned for e in es),
                duration_min=sum(e.duration_min for e in es),
                entry_count=len(es),
            )
        )
    return ExerciseRangeResponse(start=start, end=end, days=days)
