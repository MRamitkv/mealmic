import uuid
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import HealthProfile
from tests.fakes import bearer, make_token

BODY = {
    "age": 30, "sex": "male", "height_ft": 5, "height_in": 10, "weight_lb": 180,
    "activity_level": "moderate", "goal": "maintain",
}


def _auth(user_id: uuid.UUID | None = None, name: str = "Amit") -> dict[str, str]:
    return bearer(make_token(user_id or uuid.uuid4(), name=name))


def test_requires_token(client: TestClient) -> None:
    assert client.get("/api/profile").status_code == 401
    assert client.put("/api/profile", json=BODY).status_code == 401


def test_get_before_put_is_404(client: TestClient) -> None:
    r = client.get("/api/profile", headers=_auth())
    assert r.status_code == 404
    assert r.json()["detail"]["code"] == "PROFILE_NOT_FOUND"


def test_put_then_get_round_trip(client: TestClient) -> None:
    user_id = uuid.uuid4()
    h = _auth(user_id)
    put = client.put("/api/profile", json=BODY, headers=h)
    assert put.status_code == 200
    got = client.get("/api/profile", headers=h)
    assert got.status_code == 200
    for r in (put.json(), got.json()):
        assert r["user_id"] == str(user_id)
        assert r["display_name"] == "Amit"
        assert r["age"] == 30 and r["sex"] == "male"
        assert r["activity_level"] == "moderate" and r["goal"] == "maintain"
        assert r["weight_lb"] == 180.0
        assert (r["height_ft"], r["height_in"]) == (5, 10.0)
        # Real stored values are 81.65 kg / 177.8 cm, see implementation status for why this is not 2759.
        assert r["targets"] == {
            "calories": 2763, "protein_g": 173, "carbs_g": 345, "fat_g": 77,
            "fiber_g": 39, "sugar_g_max": 69, "saturated_fat_g_max": 31,
        }
        assert datetime.fromisoformat(r["updated_at"]).tzinfo is not None


def test_stored_in_metric(client: TestClient, db: Session) -> None:
    user_id = uuid.uuid4()
    client.put("/api/profile", json=BODY, headers=_auth(user_id))
    row = db.get(HealthProfile, user_id)
    assert row is not None
    assert float(row.height_cm) == 177.8
    assert float(row.weight_kg) == 81.65


def test_put_twice_updates_same_row(client: TestClient, db: Session) -> None:
    user_id = uuid.uuid4()
    h = _auth(user_id)
    first = client.put("/api/profile", json=BODY, headers=h).json()
    second = client.put("/api/profile", json={**BODY, "goal": "lose", "weight_lb": 200}, headers=h).json()
    assert second["goal"] == "lose"
    assert second["weight_lb"] == 200.0
    assert first["targets"]["calories"] == 2763
    assert second["targets"]["calories"] == 2404  # 90.72 kg: 1873.45 * 1.55 - 500 = 2403.85
    assert datetime.fromisoformat(second["updated_at"]) >= datetime.fromisoformat(first["updated_at"])
    assert db.scalar(select(func.count()).select_from(HealthProfile)) == 1


def test_other_user_cannot_see_profile(client: TestClient) -> None:
    client.put("/api/profile", json=BODY, headers=_auth(uuid.uuid4()))
    r = client.get("/api/profile", headers=_auth(uuid.uuid4()))
    assert r.status_code == 404


def test_missing_name_claim_gives_null_display_name(client: TestClient) -> None:
    h = bearer(make_token(uuid.uuid4(), drop=("name",)))
    assert client.put("/api/profile", json=BODY, headers=h).json()["display_name"] is None


@pytest.mark.parametrize(
    "bad",
    [
        {"height_ft": 9}, {"height_ft": 2}, {"height_in": 12}, {"height_in": -1},
        {"weight_lb": 49}, {"weight_lb": 701}, {"age": 12}, {"age": 101},
        {"sex": "other"}, {"activity_level": "extreme"}, {"goal": "bulk"},
    ],
)
def test_validation(client: TestClient, bad: dict) -> None:
    assert client.put("/api/profile", json={**BODY, **bad}, headers=_auth()).status_code == 422


def test_missing_field_is_422(client: TestClient) -> None:
    body = {k: v for k, v in BODY.items() if k != "goal"}
    assert client.put("/api/profile", json=body, headers=_auth()).status_code == 422


def test_female_floor_via_api(client: TestClient) -> None:
    body = {**BODY, "sex": "female", "height_ft": 5, "height_in": 5, "weight_lb": 132,
            "activity_level": "sedentary", "goal": "lose"}
    assert client.put("/api/profile", json=body, headers=_auth()).json()["targets"]["calories"] == 1200


@pytest.mark.parametrize("lb", [50, 99.9, 132.3, 180, 180.1, 255.5, 699.9, 700])
def test_weight_round_trips_exactly(client: TestClient, lb: float) -> None:
    h = _auth()
    client.put("/api/profile", json={**BODY, "weight_lb": lb}, headers=h)
    assert client.get("/api/profile", headers=h).json()["weight_lb"] == lb


def test_names_round_trip_and_are_cleaned(client: TestClient) -> None:
    h = _auth()
    body = {**BODY, "first_name": "  Amit ", "middle_name": "Kumar", "last_name": "Vishwa  karma"}
    put = client.put("/api/profile", json=body, headers=h).json()
    assert (put["first_name"], put["middle_name"], put["last_name"]) == ("Amit", "Kumar", "Vishwa karma")
    got = client.get("/api/profile", headers=h).json()
    assert (got["first_name"], got["middle_name"], got["last_name"]) == ("Amit", "Kumar", "Vishwa karma")


def test_names_optional_and_blank_is_null(client: TestClient) -> None:
    h = _auth()
    r = client.put("/api/profile", json={**BODY, "middle_name": "   "}, headers=h).json()
    assert (r["first_name"], r["middle_name"], r["last_name"]) == (None, None, None)


def test_put_replaces_names(client: TestClient) -> None:
    h = _auth()
    client.put("/api/profile", json={**BODY, "first_name": "A", "middle_name": "B", "last_name": "C"}, headers=h)
    r = client.put("/api/profile", json={**BODY, "first_name": "A", "last_name": "C"}, headers=h).json()
    assert r["middle_name"] is None


def test_name_too_long_is_422(client: TestClient) -> None:
    assert client.put("/api/profile", json={**BODY, "last_name": "x" * 51}, headers=_auth()).status_code == 422
