import uuid

import pytest
from fastapi.testclient import TestClient

from tests.fakes import bearer, make_token

TOAST = {"name": "toast", "quantity": 1, "unit": "slice", "nutrients": {"calories": 79, "protein_g": 2.7}}
EGGS = {"name": "egg", "quantity": 2, "unit": "piece", "nutrients": {"calories": 156, "protein_g": 12.6}}
PROFILE = {"age": 30, "sex": "male", "height_ft": 5, "height_in": 10, "weight_lb": 180,
           "activity_level": "moderate", "goal": "maintain"}


def user() -> dict[str, str]:
    return bearer(make_token(uuid.uuid4()))


def log(client: TestClient, h: dict, items: list, eaten_at: str) -> None:
    r = client.post("/api/food/entries", json={"raw_text": "food", "items": items, "eaten_at": eaten_at}, headers=h)
    assert r.status_code == 201, r.text


def rng(client: TestClient, h: dict, start: str, end: str):
    return client.get("/api/food/summaries", params={"start": start, "end": end}, headers=h)


def test_week_has_every_day_in_order_with_zeros(client: TestClient) -> None:
    h = user()
    log(client, h, [EGGS, TOAST], "2026-11-30T08:00:00-05:00")
    log(client, h, [TOAST], "2026-12-02T23:30:00-05:00")  # Dec 3 in UTC, counts on local Dec 2
    log(client, h, [EGGS], "2026-12-02T12:00:00-05:00")
    r = rng(client, h, "2026-11-29", "2026-12-05")
    assert r.status_code == 200
    body = r.json()
    assert body["start"] == "2026-11-29" and body["end"] == "2026-12-05"
    days = body["days"]
    assert [d["date"] for d in days] == [f"2026-11-{d}" for d in (29, 30)] + [f"2026-12-0{d}" for d in range(1, 6)]
    by_date = {d["date"]: d for d in days}
    assert by_date["2026-11-30"]["totals"]["calories"] == 235 and by_date["2026-11-30"]["entry_count"] == 1
    assert by_date["2026-12-02"]["totals"]["calories"] == 235 and by_date["2026-12-02"]["entry_count"] == 2
    assert by_date["2026-12-02"]["by_meal"] == {"breakfast": 0, "lunch": 156, "dinner": 0, "snack": 79}
    assert by_date["2026-12-03"]["entry_count"] == 0 and by_date["2026-12-03"]["totals"]["calories"] == 0
    assert body["targets"] is None


def test_matches_daily_summary(client: TestClient) -> None:
    h = user()
    client.put("/api/profile", json=PROFILE, headers=h)
    log(client, h, [EGGS, TOAST], "2026-12-02T08:00:00-05:00")
    day = client.get("/api/food/summary", params={"date": "2026-12-02"}, headers=h).json()
    span = rng(client, h, "2026-12-02", "2026-12-02").json()
    assert span["targets"] == day["targets"]
    only = span["days"][0]
    assert {k: only[k] for k in ("totals", "by_meal", "entry_count")} == {k: day[k] for k in ("totals", "by_meal", "entry_count")}


def test_only_own_entries(client: TestClient) -> None:
    a, b = user(), user()
    log(client, b, [EGGS], "2026-12-02T08:00:00-05:00")
    assert all(d["entry_count"] == 0 for d in rng(client, a, "2026-12-01", "2026-12-03").json()["days"])


def test_62_day_limit(client: TestClient) -> None:
    h = user()
    assert len(rng(client, h, "2026-01-01", "2026-03-03").json()["days"]) == 62
    r = rng(client, h, "2026-01-01", "2026-03-04")
    assert r.status_code == 422 and r.json()["detail"]["code"] == "INVALID_RANGE"


def test_end_before_start(client: TestClient) -> None:
    r = rng(client, user(), "2026-12-05", "2026-12-01")
    assert r.status_code == 422 and r.json()["detail"]["code"] == "INVALID_RANGE"


@pytest.mark.parametrize("params", [{}, {"start": "2026-12-01"}, {"start": "x", "end": "2026-12-01"}])
def test_bad_params(client: TestClient, params: dict) -> None:
    assert client.get("/api/food/summaries", params=params, headers=user()).status_code == 422


def test_requires_token(client: TestClient) -> None:
    assert client.get("/api/food/summaries", params={"start": "2026-12-01", "end": "2026-12-02"}).status_code == 401
