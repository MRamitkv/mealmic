import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import FoodEntry
from tests.fakes import bearer, make_token


EGG = {"name": "egg, scrambled", "quantity": 2, "unit": "piece",
       "nutrients": {"calories": 182, "protein_g": 12.2, "fat_g": 13.4, "sodium_mg": 342}}
TOAST = {"name": "toast", "quantity": 1, "unit": "slice",
         "nutrients": {"calories": 79, "protein_g": 2.7, "carbs_g": 14.7}}


def body(**overrides) -> dict:
    b = {"raw_text": "2 eggs and toast", "items": [EGG, TOAST], "eaten_at": "2026-12-02T08:15:00-05:00"}
    b.update(overrides)
    return b


@pytest.fixture
def auth():
    user_id = uuid.uuid4()
    return user_id, bearer(make_token(user_id))


def _post(client: TestClient, headers: dict, **overrides):
    return client.post("/api/food/entries", json=body(**overrides), headers=headers)


def test_breakfast_and_local_date(client: TestClient, auth) -> None:
    _, h = auth
    r = _post(client, h)
    assert r.status_code == 201, r.text
    e = r.json()
    assert e["meal_type"] == "breakfast"
    assert e["entry_date"] == "2026-12-02"
    assert datetime.fromisoformat(e["eaten_at"]) == datetime(2026, 12, 2, 13, 15, tzinfo=timezone.utc)
    assert e["raw_text"] == "2 eggs and toast"
    assert len(e["items"]) == 2
    uuid.UUID(e["id"])
    assert e["created_at"] and e["updated_at"]


def test_late_dinner_keeps_local_date(client: TestClient, auth) -> None:
    _, h = auth
    e = _post(client, h, eaten_at="2026-12-02T23:30:00-05:00").json()  # 04:30 UTC on Dec 3
    assert e["entry_date"] == "2026-12-02"
    assert e["meal_type"] == "snack"


def test_explicit_meal_type_wins(client: TestClient, auth) -> None:
    _, h = auth
    assert _post(client, h, meal_type="dinner").json()["meal_type"] == "dinner"


def test_client_totals_ignored(client: TestClient, auth, db: Session) -> None:
    user_id, h = auth
    e = _post(client, h, totals={"calories": 1, "protein_g": 999}).json()
    assert e["totals"]["calories"] == 261
    assert e["totals"]["protein_g"] == 14.9
    assert e["totals"]["sodium_mg"] == 342
    row = db.get(FoodEntry, uuid.UUID(e["id"]))
    assert row is not None and row.user_id == user_id
    assert row.totals["calories"] == 261
    assert row.items[0]["nutrients"]["calories"] == 182
    assert row.items[1]["nutrients"]["fat_g"] == 0  # defaults filled in


def test_21_items_is_422(client: TestClient, auth) -> None:
    _, h = auth
    assert _post(client, h, items=[TOAST] * 20).status_code == 201
    assert _post(client, h, items=[TOAST] * 21).status_code == 422


def test_naive_datetime_is_422(client: TestClient, auth) -> None:
    _, h = auth
    assert _post(client, h, eaten_at="2026-12-02T08:15:00").status_code == 422


def test_utc_z_is_accepted(client: TestClient, auth) -> None:
    _, h = auth
    e = _post(client, h, eaten_at="2026-12-02T08:15:00Z").json()
    assert e["entry_date"] == "2026-12-02" and e["meal_type"] == "breakfast"


def test_future_date_allowed(client: TestClient, auth) -> None:
    _, h = auth
    assert _post(client, h, eaten_at="2030-01-01T12:00:00+05:30").status_code == 201


@pytest.mark.parametrize(
    "overrides",
    [
        {"items": []},
        {"raw_text": ""},
        {"raw_text": "   "},
        {"raw_text": "a" * 501},
        {"meal_type": "brunch"},
        {"items": [{**TOAST, "quantity": 0}]},
        {"items": [{**TOAST, "quantity": 5001}]},
        {"items": [{**TOAST, "unit": "handful"}]},
        {"items": [{**TOAST, "nutrients": {"calories": -1}}]},
        {"items": [{**TOAST, "nutrients": {"sodium_mg": 10001}}]},
        {"items": [{**TOAST, "name": ""}]},
    ],
)
def test_validation(client: TestClient, auth, overrides: dict) -> None:
    _, h = auth
    assert _post(client, h, **overrides).status_code == 422


def test_totals_may_exceed_item_cap(client: TestClient, auth) -> None:
    _, h = auth
    salty = {**TOAST, "nutrients": {"sodium_mg": 6000}}
    assert _post(client, h, items=[salty, salty]).json()["totals"]["sodium_mg"] == 12000


def test_requires_token(client: TestClient) -> None:
    assert client.post("/api/food/entries", json=body()).status_code == 401


def test_estimate_output_can_be_saved(client: TestClient, auth) -> None:
    # An EstimateResponse's items are accepted unchanged by EntryCreate.
    from app.ai.provider import get_llm_provider
    from app.ai.tasks import LlmFoodItem, LlmNutrients, NutritionEstimate
    from app.food.schemas import NUTRIENT_FIELDS
    from app.main import app
    from tests.fakes import FakeLlmProvider

    raw = NutritionEstimate(is_food=True, items=[
        LlmFoodItem(name="soup", quantity=1, unit="bowl",
                    nutrients=LlmNutrients(**{f: 20000.0 for f in NUTRIENT_FIELDS})),
    ])
    app.dependency_overrides[get_llm_provider] = lambda: FakeLlmProvider(raw)
    try:
        _, h = auth
        est = client.post("/api/food/estimate", json={"text": "soup"}, headers=h).json()
        r = client.post("/api/food/entries", json={"raw_text": est["text"], "items": est["items"],
                                                   "eaten_at": "2026-12-02T12:00:00-05:00"}, headers=h)
        assert r.status_code == 201, r.text
        assert r.json()["meal_type"] == "lunch"
    finally:
        app.dependency_overrides.pop(get_llm_provider, None)
