import math
import uuid
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.provider import LlmError, LlmProvider
from app.ai.tasks import NUTRITION_ESTIMATE, NutritionEstimate
from app.errors import api_error
from app.food.guard import OUT_OF_SCOPE_MESSAGE, guard
from app.food.meal_type import meal_type_for
from app.food.schemas import (
    MAX_ITEMS,
    MAX_NUTRIENT_VALUE,
    NUTRIENT_FIELDS,
    UNITS,
    EntryCreate,
    EntryResponse,
    EntryUpdate,
    EstimateResponse,
    FoodItem,
    DaySummary,
    MealType,
    Nutrients,
    RangeSummaryResponse,
    SummaryResponse,
)
from app.models import FoodEntry, HealthProfile
from app.profile.service import targets_for

MAX_QUANTITY = 5000.0


def _decimals(field: str) -> int:
    # Same rule as the prompt: calories whole, grams 1 decimal, mg and mcg whole.
    return 1 if field.endswith("_g") else 0


def _round(x: float, places: int) -> float:
    factor = 10**places
    return math.floor(x * factor + 0.5) / factor


def _clean_value(x: float, field: str) -> float:
    if not math.isfinite(x) or x < 0:
        return 0.0
    return _round(min(x, MAX_NUTRIENT_VALUE), _decimals(field))


def totals(items: list[FoodItem]) -> Nutrients:
    return Nutrients(
        **{f: _round(sum(getattr(i.nutrients, f) for i in items), _decimals(f)) for f in NUTRIENT_FIELDS}
    )


def _post_validate(raw: NutritionEstimate) -> list[FoodItem]:
    items: list[FoodItem] = []
    for it in raw.items:
        if not math.isfinite(it.quantity) or it.quantity <= 0:
            continue
        unit = it.unit.strip().lower().replace(" ", "_")
        name = it.name.strip()[:200] or "food"
        items.append(
            FoodItem(
                name=name,
                quantity=min(it.quantity, MAX_QUANTITY),
                unit=unit if unit in UNITS else "serving",  # type: ignore[arg-type]
                nutrients=Nutrients(
                    **{f: _clean_value(getattr(it.nutrients, f), f) for f in NUTRIENT_FIELDS}
                ),
            )
        )
    return items[:MAX_ITEMS]


def not_food():
    return api_error(422, "NOT_FOOD", OUT_OF_SCOPE_MESSAGE)


def ai_unavailable():
    return api_error(502, "AI_UNAVAILABLE", "Couldn't estimate nutrition right now. Please try again.")


def estimate(text: str, provider: LlmProvider) -> EstimateResponse:
    cleaned = guard(text)
    try:
        raw = provider.generate(NUTRITION_ESTIMATE, {"text": cleaned})
    except LlmError:
        raise ai_unavailable()
    if not isinstance(raw, NutritionEstimate):
        raise ai_unavailable()
    if not raw.is_food or not raw.items:
        raise not_food()
    items = _post_validate(raw)
    if not items:
        raise not_food()
    return EstimateResponse(text=cleaned, items=items, totals=totals(items))


def entry_to_response(entry: FoodEntry) -> EntryResponse:
    return EntryResponse(
        id=entry.id,
        raw_text=entry.raw_text,
        eaten_at=entry.eaten_at,
        entry_date=entry.entry_date,
        meal_type=entry.meal_type,  # type: ignore[arg-type]
        items=[FoodItem.model_validate(i) for i in entry.items],
        totals=Nutrients.model_validate(entry.totals),
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def create_entry(db: Session, user_id: uuid.UUID, body: EntryCreate) -> EntryResponse:
    entry = FoodEntry(
        user_id=user_id,
        # The local date, taken before any UTC conversion, so a late dinner stays on the user's day.
        entry_date=body.eaten_at.date(),
        eaten_at=body.eaten_at,
        meal_type=body.meal_type or meal_type_for(body.eaten_at),
        raw_text=body.raw_text,
        items=[i.model_dump() for i in body.items],
        totals=totals(body.items).model_dump(),  # never trust client totals
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry_to_response(entry)


def entry_not_found():
    return api_error(404, "ENTRY_NOT_FOUND", "Entry not found.")


def get_owned_entry(db: Session, user_id: uuid.UUID, entry_id: uuid.UUID) -> FoodEntry:
    # Filter by owner in the query and answer 404 (never 403), so other users' IDs are not discoverable.
    entry = db.scalar(select(FoodEntry).where(FoodEntry.id == entry_id, FoodEntry.user_id == user_id))
    if entry is None:
        raise entry_not_found()
    return entry


def list_entries(db: Session, user_id: uuid.UUID, day: date) -> list[EntryResponse]:
    rows = db.scalars(
        select(FoodEntry)
        .where(FoodEntry.user_id == user_id, FoodEntry.entry_date == day)
        .order_by(FoodEntry.eaten_at, FoodEntry.created_at)
    ).all()
    return [entry_to_response(e) for e in rows]


def update_entry(
    db: Session, user_id: uuid.UUID, entry_id: uuid.UUID, body: EntryUpdate, provider: LlmProvider
) -> EntryResponse:
    entry = get_owned_entry(db, user_id, entry_id)
    sent = body.model_fields_set

    if "items" in sent and body.items is not None:
        items = body.items
        entry.items = [i.model_dump() for i in items]
        entry.totals = totals(items).model_dump()
        if "raw_text" in sent and body.raw_text is not None:
            entry.raw_text = body.raw_text
    elif "raw_text" in sent and body.raw_text is not None and body.raw_text != entry.raw_text:
        est = estimate(body.raw_text, provider)  # may raise 422 OUT_OF_SCOPE / NOT_FOOD or 502
        entry.raw_text = est.text
        entry.items = [i.model_dump() for i in est.items]
        entry.totals = est.totals.model_dump()

    if "eaten_at" in sent and body.eaten_at is not None:
        entry.eaten_at = body.eaten_at
        entry.entry_date = body.eaten_at.date()  # meal_type is NOT recomputed unless sent
    if "meal_type" in sent and body.meal_type is not None:
        entry.meal_type = body.meal_type

    entry.updated_at = func.now()
    db.commit()
    db.refresh(entry)
    return entry_to_response(entry)


def delete_entry(db: Session, user_id: uuid.UUID, entry_id: uuid.UUID) -> None:
    db.delete(get_owned_entry(db, user_id, entry_id))
    db.commit()


MEAL_TYPES: tuple[MealType, ...] = ("breakfast", "lunch", "dinner", "snack")


MAX_RANGE_DAYS = 62


def _summarize_day(day: date, entries: list[FoodEntry]) -> DaySummary:
    entry_totals = [Nutrients.model_validate(e.totals) for e in entries]
    day_totals = Nutrients(
        **{f: _round(sum(getattr(t, f) for t in entry_totals), _decimals(f)) for f in NUTRIENT_FIELDS}
    )
    by_meal = {m: 0.0 for m in MEAL_TYPES}
    for e, t in zip(entries, entry_totals):
        by_meal[e.meal_type] += t.calories  # type: ignore[index]
    return DaySummary(
        date=day,
        totals=day_totals,
        by_meal={m: int(_round(c, 0)) for m, c in by_meal.items()},
        entry_count=len(entries),
    )


def daily_summary(db: Session, user_id: uuid.UUID, day: date) -> SummaryResponse:
    entries = list(
        db.scalars(select(FoodEntry).where(FoodEntry.user_id == user_id, FoodEntry.entry_date == day)).all()
    )
    s = _summarize_day(day, entries)
    profile = db.get(HealthProfile, user_id)
    return SummaryResponse(
        date=day,
        targets=targets_for(profile) if profile else None,
        totals=s.totals,
        by_meal=s.by_meal,
        entry_count=s.entry_count,
    )


def invalid_range(message: str):
    return api_error(422, "INVALID_RANGE", message)


def range_summary(db: Session, user_id: uuid.UUID, start: date, end: date) -> RangeSummaryResponse:
    if end < start:
        raise invalid_range("end must be on or after start.")
    span = (end - start).days + 1
    if span > MAX_RANGE_DAYS:
        raise invalid_range(f"A range can cover at most {MAX_RANGE_DAYS} days.")
    rows = db.scalars(
        select(FoodEntry).where(
            FoodEntry.user_id == user_id, FoodEntry.entry_date >= start, FoodEntry.entry_date <= end
        )
    ).all()
    by_day: dict[date, list[FoodEntry]] = defaultdict(list)
    for e in rows:
        by_day[e.entry_date].append(e)
    profile = db.get(HealthProfile, user_id)
    return RangeSummaryResponse(
        start=start,
        end=end,
        targets=targets_for(profile) if profile else None,
        days=[_summarize_day(d, by_day.get(d, [])) for d in (start + timedelta(days=i) for i in range(span))],
    )
