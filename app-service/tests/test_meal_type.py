from datetime import datetime, timedelta, timezone

import pytest

from app.food.meal_type import meal_type_for

NY = timezone(timedelta(hours=-5))


@pytest.mark.parametrize(
    ("hhmm", "expected"),
    [
        ("03:59", "snack"), ("04:00", "breakfast"), ("10:59", "breakfast"),
        ("11:00", "lunch"), ("15:59", "lunch"),
        ("16:00", "snack"), ("17:59", "snack"),
        ("18:00", "dinner"), ("21:59", "dinner"),
        ("22:00", "snack"), ("00:30", "snack"),
    ],
)
def test_boundaries(hhmm: str, expected: str) -> None:
    h, m = map(int, hhmm.split(":"))
    assert meal_type_for(datetime(2026, 12, 2, h, m, tzinfo=NY)) == expected


def test_uses_local_hour_not_utc() -> None:
    # 08:15 in New York is 13:15 UTC (lunch in UTC), but it is breakfast for the user.
    assert meal_type_for(datetime(2026, 12, 2, 8, 15, tzinfo=NY)) == "breakfast"
