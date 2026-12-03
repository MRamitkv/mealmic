from typing import Literal

from pydantic import BaseModel, Field

Unit = Literal["cup", "tbsp", "tsp", "fl_oz", "oz", "ml", "g", "piece", "slice", "bowl", "serving"]
UNITS: frozenset[str] = frozenset(Unit.__args__)  # type: ignore[attr-defined]

DISCLAIMER = "Values are rough AI estimates."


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


class EstimateRequest(BaseModel):
    text: str  # length and content are checked by the guard, so failures return OUT_OF_SCOPE


class EstimateResponse(BaseModel):
    text: str
    items: list[FoodItem]
    totals: Nutrients
    disclaimer: str = DISCLAIMER
