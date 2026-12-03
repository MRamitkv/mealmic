from dataclasses import asdict

import pytest

from app.profile.targets import bmr, compute_targets, daily_calories, macro_targets


def test_bmr() -> None:
    assert bmr("male", 30, 80, 180) == pytest.approx(1780)
    assert bmr("female", 30, 60, 165) == pytest.approx(1320.25)


@pytest.mark.parametrize(
    ("sex", "age", "kg", "cm", "activity", "goal", "expected"),
    [
        ("male", 30, 80, 180, "moderate", "maintain", 2759),  # 1780 * 1.55
        ("female", 30, 60, 165, "sedentary", "lose", 1200),  # 1320.25 * 1.2 - 500 = 1084.3 -> floor
        ("male", 30, 80, 180, "moderate", "gain", 3059),
    ],
)
def test_daily_calories_guide_cases(sex, age, kg, cm, activity, goal, expected) -> None:
    assert daily_calories(sex, age, kg, cm, activity, goal) == expected


def test_male_floor() -> None:
    # tiny, old, sedentary, losing: well under 1500 before the floor
    assert daily_calories("male", 90, 40, 150, "sedentary", "lose") == 1500


@pytest.mark.parametrize(
    ("activity", "expected"),
    # BMR 1780 x factor, rounded half-up (light 2447.5 -> 2448, active 3070.5 -> 3071)
    [("sedentary", 2136), ("light", 2448), ("moderate", 2759), ("active", 3071), ("very_active", 3382)],
)
def test_activity_factors(activity: str, expected: int) -> None:
    assert daily_calories("male", 30, 80, 180, activity, "maintain") == expected


def test_macros_for_2759() -> None:
    assert asdict(macro_targets(2759)) == {
        "calories": 2759,
        "protein_g": 172,
        "carbs_g": 345,
        "fat_g": 77,
        "fiber_g": 39,
        "sugar_g_max": 69,
        "saturated_fat_g_max": 31,
    }


def test_rounds_half_up() -> None:
    # 2760 * 0.25 / 4 = 172.5; Python's round() would give 172
    assert macro_targets(2760).protein_g == 173


def test_compute_targets_matches_profile_response_example() -> None:
    # The ProfileResponse example in section 7: 30 y male, 5 ft 10 in, 180 lb, moderate, maintain.
    # The guide's example uses the rounded 80 kg / 180 cm inputs; real conversions give a slightly different BMR.
    t = compute_targets("male", 30, 80, 180, "moderate", "maintain")
    assert (t.calories, t.protein_g, t.carbs_g, t.fat_g) == (2759, 172, 345, 77)
