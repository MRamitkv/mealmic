import math
from dataclasses import dataclass
from typing import Literal

Sex = Literal["male", "female"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active", "very_active"]
Goal = Literal["lose", "maintain", "gain"]

ACTIVITY_FACTORS: dict[str, float] = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}
GOAL_ADJUST: dict[str, int] = {"lose": -500, "maintain": 0, "gain": 300}
CALORIE_FLOOR: dict[str, int] = {"male": 1500, "female": 1200}


@dataclass(frozen=True)
class Targets:
    calories: int
    protein_g: int
    carbs_g: int
    fat_g: int
    fiber_g: int
    sugar_g_max: int
    saturated_fat_g_max: int


def _round(x: float) -> int:
    # Half-up, not Python's banker's rounding, so 172.5 g shows as 173 like a person would expect.
    return math.floor(x + 0.5)


def bmr(sex: Sex, age: int, weight_kg: float, height_cm: float) -> float:
    """Mifflin-St Jeor."""
    base = 10 * weight_kg + 6.25 * height_cm - 5 * age
    return base + 5 if sex == "male" else base - 161


def daily_calories(
    sex: Sex, age: int, weight_kg: float, height_cm: float, activity_level: ActivityLevel, goal: Goal
) -> int:
    calories = _round(bmr(sex, age, weight_kg, height_cm) * ACTIVITY_FACTORS[activity_level] + GOAL_ADJUST[goal])
    return max(calories, CALORIE_FLOOR[sex])


def macro_targets(calories: int) -> Targets:
    return Targets(
        calories=calories,
        protein_g=_round(calories * 0.25 / 4),
        carbs_g=_round(calories * 0.50 / 4),
        fat_g=_round(calories * 0.25 / 9),
        fiber_g=_round(calories / 1000 * 14),
        sugar_g_max=_round(calories * 0.10 / 4),
        saturated_fat_g_max=_round(calories * 0.10 / 9),
    )


def compute_targets(
    sex: Sex, age: int, weight_kg: float, height_cm: float, activity_level: ActivityLevel, goal: Goal
) -> Targets:
    return macro_targets(daily_calories(sex, age, weight_kg, height_cm, activity_level, goal))
