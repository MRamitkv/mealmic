import uuid

import pytest
from fastapi.testclient import TestClient

from app.food.schemas import NUTRIENT_FIELDS
from tests.fakes import bearer, make_token

TOAST = {"name": "toast", "quantity": 1, "unit": "slice",
         "nutrients": {"calories": 79, "protein_g": 2.7, "carbs_g": 14.7, "sodium_mg": 147}}
EGGS = {"name": "egg", "quantity": 2, "unit": "piece",
        "nutrients": {"calories": 156, "protein_g": 12.6, "fat_g": 10.6, "sodium_mg": 124.4}}
SOUP = {"name": "soup", "quantity": 1, "unit": "bowl", "nutrients": {"calories": 120.4, "protein_g": 0.05}}
PROFILE = {"age": 30, "sex": "male", "height_ft": 5, "height_in": 10, "weight_lb": 180,
           "activity_level": "moderate", "goal": "maintain"}


def user() -> dict[str, str]:
    return bearer(make_token(uuid.uuid4()))


def log(client: TestClient, h: dict, items: list, eaten_at: str, meal_type: str | None = None) -> dict:
    body = {"raw_text": "food", "items": items, "eaten_at": eaten_at}
    if meal_type:
        body["meal_type"] = meal_type
    r = client.post("/api/food/entries", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def summary(client: TestClient, h: dict, day: str = "2026-12-02"):
    return client.get("/api/food/summary", params={"date": day}, headers=h)


def test_two_entries_sum(client: TestClient) -> None:
    h = user()
    a = log(client, h, [EGGS, TOAST], "2026-12-02T08:15:00-05:00")
    b = log(client, h, [SOUP], "2026-12-02T15:00:00-05:00", meal_type="snack")
    r = summary(client, h)
    assert r.status_code == 200
    s = r.json()
    assert s["date"] == "2026-12-02"
    assert s["entry_count"] == 2
    for f in NUTRIENT_FIELDS:
        assert s["totals"][f] == pytest.approx(a["totals"][f] + b["totals"][f], abs=0.051)
    assert s["totals"]["calories"] == 355
    assert s["totals"]["protein_g"] == 15.4
    assert s["by_meal"] == {"breakfast": 235, "lunch": 0, "dinner": 0, "snack": 120}


def test_no_entries_is_zeros(client: TestClient) -> None:
    s = summary(client, user()).json()
    assert s["entry_count"] == 0
    assert all(v == 0 for v in s["totals"].values())
    assert set(s["totals"]) == set(NUTRIENT_FIELDS)
    assert s["by_meal"] == {"breakfast": 0, "lunch": 0, "dinner": 0, "snack": 0}


def test_no_profile_targets_null(client: TestClient) -> None:
    h = user()
    log(client, h, [TOAST], "2026-12-02T08:15:00-05:00")
    assert summary(client, h).json()["targets"] is None


def test_targets_from_profile(client: TestClient) -> None:
    h = user()
    assert client.put("/api/profile", json=PROFILE, headers=h).status_code == 200
    targets = summary(client, h).json()["targets"]
    assert targets == {"calories": 2763, "protein_g": 173, "carbs_g": 345, "fat_g": 77,
                       "fiber_g": 39, "sugar_g_max": 69, "saturated_fat_g_max": 31}
    assert targets == client.get("/api/profile", headers=h).json()["targets"]


def test_only_that_local_day_and_user(client: TestClient) -> None:
    a, b = user(), user()
    log(client, a, [TOAST], "2026-12-02T23:30:00-05:00")  # Dec 3 in UTC
    log(client, a, [EGGS], "2026-12-03T00:30:00-05:00")   # next local day
    log(client, b, [SOUP], "2026-12-02T12:00:00-05:00")   # other user
    s = summary(client, a).json()
    assert s["entry_count"] == 1
    assert s["totals"]["calories"] == 79
    assert s["by_meal"]["snack"] == 79


def test_future_dated_entry_counts_on_its_day(client: TestClient) -> None:
    h = user()
    log(client, h, [EGGS], "2030-01-01T19:00:00-05:00")
    s = summary(client, h, "2030-01-01").json()
    assert s["entry_count"] == 1 and s["by_meal"]["dinner"] == 156


def test_reflects_updates_and_deletes(client: TestClient) -> None:
    h = user()
    e = log(client, h, [TOAST], "2026-12-02T08:15:00-05:00")
    client.put(f"/api/food/entries/{e['id']}", json={"meal_type": "lunch"}, headers=h)
    assert summary(client, h).json()["by_meal"] == {"breakfast": 0, "lunch": 79, "dinner": 0, "snack": 0}
    client.delete(f"/api/food/entries/{e['id']}", headers=h)
    assert summary(client, h).json()["entry_count"] == 0


@pytest.mark.parametrize("params", [{}, {"date": "yesterday"}, {"date": "2026-02-30"}])
def test_bad_date_is_422(client: TestClient, params: dict) -> None:
    assert client.get("/api/food/summary", params=params, headers=user()).status_code == 422


def test_requires_token(client: TestClient) -> None:
    assert client.get("/api/food/summary", params={"date": "2026-12-02"}).status_code == 401
