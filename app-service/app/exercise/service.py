import math
import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.provider import LlmError, LlmProvider
from app.ai.tasks import EXERCISE_ESTIMATE, ExerciseEstimate, LlmActivity
from app.errors import api_error
from app.exercise.schemas import (
    MAX_ACTIVITIES,
    MAX_CALORIES,
    MAX_DURATION,
    MAX_QUESTIONS,
    Answer,
    EstimatedActivity,
    ExerciseBatchCreate,
    ExerciseCreate,
    ExerciseDay,
    ExerciseEstimateResponse,
    ExerciseRangeResponse,
    ExerciseResponse,
    ExerciseUpdate,
)
from app.food.guard import MAX_TEXT_LENGTH, guard, out_of_scope
from app.models import ExerciseEntry, HealthProfile

OUT_OF_SCOPE_MESSAGE = "I can only log exercise and physical activity. Try: '30 minutes of brisk walking'."
INTENSITIES = ("light", "moderate", "vigorous")
MAX_RANGE_DAYS = 62
MAX_QUESTION_LENGTH = 300
MAX_ANSWER_LENGTH = 200
MAX_ASSUMPTIONS = 5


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


def _clean_question(q: str) -> str:
    return " ".join(q.replace("<<<", "").replace(">>>", "").split())[:MAX_QUESTION_LENGTH]


def _clean_answers(answers: Sequence[Answer]) -> list[tuple[str, str]]:
    cleaned = []
    for a in answers:
        text = guard(a.answer, OUT_OF_SCOPE_MESSAGE)
        if len(text) > MAX_ANSWER_LENGTH:
            raise out_of_scope(OUT_OF_SCOPE_MESSAGE)
        cleaned.append((_clean_question(a.question), text))
    return cleaned


def _with_answers(text: str, answers: list[tuple[str, str]]) -> str:
    """The text to save as raw_text: the description, then the answers in brackets, at most 500 characters."""
    if not answers:
        return text
    combined = f"{text} ({'; '.join(a for _, a in answers)})"
    return combined if len(combined) <= MAX_TEXT_LENGTH else combined[: MAX_TEXT_LENGTH - 1] + "…"


def _check_activity(raw: LlmActivity, weight_kg: float) -> EstimatedActivity | None:
    """None when the duration is unusable; raises 502 for an unusable MET."""
    met = raw.met if math.isfinite(raw.met) else 0.0
    if not 1 <= met <= 25:
        raise ai_unavailable()  # not a usable MET value; better to retry than to guess
    if not math.isfinite(raw.duration_min) or _half_up(raw.duration_min) < 1:
        return None
    duration = min(_half_up(raw.duration_min), MAX_DURATION)
    expected = formula_calories(met, weight_kg, duration)
    calories = raw.calories_burned
    # Trust the model's personalised number only while it stays near the standard formula.
    if not math.isfinite(calories) or not 0.5 * expected <= calories <= 2 * expected:
        calories = expected
    intensity = raw.intensity.strip().lower()
    if intensity not in INTENSITIES:
        intensity = "light" if met < 3 else "moderate" if met < 6 else "vigorous"
    name = " ".join(raw.activity.split())[:100] or "exercise"
    assumptions = [a for a in (" ".join(x.split())[:200] for x in raw.assumptions) if a][:MAX_ASSUMPTIONS]
    return EstimatedActivity(
        activity=name,
        duration_min=duration,
        met=round(met, 1),
        intensity=intensity,  # type: ignore[arg-type]
        calories_burned=min(_half_up(calories), MAX_CALORIES),
        assumptions=assumptions,
    )


def estimate(
    db: Session, user_id: uuid.UUID, text: str, answers: Sequence[Answer], provider: LlmProvider
) -> ExerciseEstimateResponse:
    cleaned = guard(text, OUT_OF_SCOPE_MESSAGE)
    qa = _clean_answers(answers)
    profile = db.get(HealthProfile, user_id)
    if profile is None:
        raise profile_required()
    weight_kg = float(profile.weight_kg)
    variables = {
        "text": cleaned,
        "answers": " | ".join(f"Q: {q} A: {a}" for q, a in qa) or "none",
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
    if not raw.is_exercise:
        raise not_exercise()

    saved_text = _with_answers(cleaned, qa)
    questions = [q for q in (_clean_question(q) for q in raw.questions) if q][:MAX_QUESTIONS]
    if questions:
        return ExerciseEstimateResponse(text=saved_text, questions=questions, activities=[])
    if not raw.activities:
        raise not_exercise()
    activities: list[EstimatedActivity] = []
    for item in raw.activities[:MAX_ACTIVITIES]:
        checked = _check_activity(item, weight_kg)
        if checked is None:
            # The model gave no usable duration and did not ask: ask for it instead of assuming.
            name = " ".join(item.activity.split())[:100] or "this activity"
            questions.append(f"How long did you do {name}?")
        else:
            activities.append(checked)
    if questions:
        return ExerciseEstimateResponse(text=saved_text, questions=questions[:MAX_QUESTIONS], activities=[])
    return ExerciseEstimateResponse(text=saved_text, questions=[], activities=activities)


def to_response(e: ExerciseEntry) -> ExerciseResponse:
    return ExerciseResponse.model_validate(e, from_attributes=True)


def _new_entry(user_id: uuid.UUID, body: ExerciseCreate) -> ExerciseEntry:
    return ExerciseEntry(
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


def create_entry(db: Session, user_id: uuid.UUID, body: ExerciseCreate) -> ExerciseResponse:
    entry = _new_entry(user_id, body)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return to_response(entry)


def create_entries(db: Session, user_id: uuid.UUID, body: ExerciseBatchCreate) -> list[ExerciseResponse]:
    """All activities from one description, saved together or not at all."""
    entries = [_new_entry(user_id, e) for e in body.entries]
    db.add_all(entries)
    db.commit()
    for e in entries:
        db.refresh(e)
    return [to_response(e) for e in entries]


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
        # The duration is known here, so pass it as an answer; may raise 422/502: entry unchanged.
        known = [Answer(question="How long, in minutes?", answer=f"{new_duration} minutes")]
        est = estimate(db, user_id, body.raw_text, known, provider)
        if est.questions:
            raise api_error(422, "NEEDS_DETAILS", " ".join(est.questions))
        if len(est.activities) != 1:
            raise api_error(422, "ONE_ACTIVITY", "An entry holds one activity. Log the others as new exercise.")
        act = est.activities[0]
        entry.raw_text = body.raw_text
        entry.activity = act.activity
        entry.met = act.met
        entry.intensity = act.intensity
        entry.calories_burned = act.calories_burned
        if act.duration_min != new_duration:
            entry.calories_burned = min(_half_up(act.calories_burned * new_duration / act.duration_min), MAX_CALORIES)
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
