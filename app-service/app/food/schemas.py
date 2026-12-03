import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, Field, field_validator, model_validator

from app.profile.schemas import TargetsOut

MealType = Literal["breakfast", "lunch", "dinner", "snack"]
Unit = Literal["cup", "tbsp", "tsp", "fl_oz", "oz", "ml", "g", "piece", "slice", "bowl", "serving"]
UNITS: frozenset[str] = frozenset(Unit.__args__)  # type: ignore[attr-defined]

DISCLAIMER = "Values are rough AI estimates."
MAX_NUTRIENT_VALUE = 10000.0
MAX_ITEMS = 20


class Nutrients(BaseModel):
    calories: float = Field(default=0, ge=0)
    protein_g: float = Field(default=0, ge=0)
    carbs_g: float = Field(default=0, ge=0)
    fat_g: float = Field(default=0, ge=0)
    fiber_g: float = Field(default=0, ge=0)
    sugar_g: float = Field(default=0, ge=0)
    saturated_fat_g: float = Field(default=0, ge=0)
    sodium_mg: float = Field(default=0, ge=0)
    potassium_mg: float = Field(default=0, ge=0)
    calcium_mg: float = Field(default=0, ge=0)
    iron_mg: float = Field(default=0, ge=0)
    vitamin_a_mcg: float = Field(default=0, ge=0)
    vitamin_c_mg: float = Field(default=0, ge=0)
    vitamin_d_mcg: float = Field(default=0, ge=0)
    vitamin_b12_mcg: float = Field(default=0, ge=0)


NUTRIENT_FIELDS: tuple[str, ...] = tuple(Nutrients.model_fields)


class FoodItem(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    quantity: float = Field(gt=0, le=5000)
    unit: Unit
    nutrients: Nutrients  # for the full quantity

    @field_validator("nutrients")
    @classmethod
    def _per_item_cap(cls, n: Nutrients) -> Nutrients:
        # Totals may exceed this; a single item may not.
        too_big = [f for f, v in n.model_dump().items() if v > MAX_NUTRIENT_VALUE]
        if too_big:
            raise ValueError(f"Nutrient values must be at most {MAX_NUTRIENT_VALUE:g}: {', '.join(too_big)}")
        return n


class EstimateRequest(BaseModel):
    text: str  # length and content are checked by the guard, so failures return OUT_OF_SCOPE


class EstimateResponse(BaseModel):
    text: str
    items: list[FoodItem]
    totals: Nutrients
    disclaimer: str = DISCLAIMER


def _raw_text(text: str) -> str:
    text = text.strip()
    if not 1 <= len(text) <= 500:
        raise ValueError("raw_text must be 1-500 characters.")
    return text


RawText = Annotated[str, AfterValidator(_raw_text)]
Items = Annotated[list[FoodItem], Field(min_length=1, max_length=MAX_ITEMS)]


class EntryCreate(BaseModel):
    raw_text: RawText
    items: Items
    eaten_at: AwareDatetime  # must carry the client's UTC offset; naive datetimes are rejected
    meal_type: MealType | None = None  # derived from eaten_at when missing


class EntryResponse(BaseModel):
    id: uuid.UUID
    raw_text: str
    eaten_at: datetime
    entry_date: date
    meal_type: MealType
    items: list[FoodItem]
    totals: Nutrients
    created_at: datetime
    updated_at: datetime


class EntryUpdate(BaseModel):
    """All fields optional. Sending a field as null is an error, not a way to clear it."""

    raw_text: RawText | None = None
    items: Items | None = None
    eaten_at: AwareDatetime | None = None
    meal_type: MealType | None = None

    @model_validator(mode="after")
    def _no_explicit_nulls(self) -> "EntryUpdate":
        nulls = [f for f in self.model_fields_set if getattr(self, f) is None]
        if nulls:
            raise ValueError(f"Fields cannot be null: {', '.join(sorted(nulls))}")
        return self


class SummaryResponse(BaseModel):
    date: date
    targets: TargetsOut | None  # null when the user has no profile
    totals: Nutrients
    by_meal: dict[MealType, int]  # calories per meal; all four keys are always present
    entry_count: int


class DaySummary(BaseModel):
    date: date
    totals: Nutrients
    by_meal: dict[MealType, int]
    entry_count: int


class RangeSummaryResponse(BaseModel):
    start: date
    end: date
    targets: TargetsOut | None
    days: list[DaySummary]  # every date from start to end, in order; days without entries are zeros
