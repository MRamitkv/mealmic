import math

from app.ai.provider import LlmError, LlmProvider
from app.ai.tasks import NUTRITION_ESTIMATE, NutritionEstimate
from app.errors import api_error
from app.food.guard import OUT_OF_SCOPE_MESSAGE, guard
from app.food.schemas import NUTRIENT_FIELDS, UNITS, EstimateResponse, FoodItem, Nutrients

MAX_ITEMS = 20
MAX_QUANTITY = 5000.0
MAX_NUTRIENT_VALUE = 10000.0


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
