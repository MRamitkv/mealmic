import uuid
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.ai.provider import LlmError, get_llm_provider
from app.ai.tasks import ExerciseEstimate
from app.main import app
from tests.fakes import FakeLlmProvider, bearer, make_token

PROFILE = {"age": 30, "sex": "male", "height_ft": 5, "height_in": 10, "weight_lb": 180,
           "activity_level": "moderate", "goal": "maintain"}  # stored as 81.65 kg
RUN = ExerciseEstimate(is_exercise=True, activity="running, 6 mph", met=9.8, intensity="vigorous", calories_burned=400)
# formula for RUN, 30 min, 81.65 kg: 9.8 * 81.65 * 0.5 = 400.1 kcal


@pytest.fixture
def fake_llm():
    def install(result) -> FakeLlmProvider:
        fake = FakeLlmProvider(result)
        app.dependency_overrides[get_llm_provider] = lambda: fake
        return fake
    return install


def user(client: TestClient, with_profile: bool = True) -> dict[str, str]:
    h = bearer(make_token(uuid.uuid4()))
    if with_profile:
        assert client.put("/api/profile", json=PROFILE, headers=h).status_code == 200
    return h


def estimate(client: TestClient, h: dict, text: str = "ran 30 minutes", duration: int = 30):
    return client.post("/api/exercise/estimate", json={"text": text, "duration_min": duration}, headers=h)


def entry_body(**overrides) -> dict:
    b = {"raw_text": "ran", "activity": "running, 6 mph", "duration_min": 30, "met": 9.8, "intensity": "vigorous",
         "calories_burned": 400, "performed_at": "2026-12-02T07:00:00-05:00"}
    b.update(overrides)
    return b


def create(client: TestClient, h: dict, **overrides) -> dict:
    r = client.post("/api/exercise/entries", json=entry_body(**overrides), headers=h)
    assert r.status_code == 201, r.text
    return r.json()


# ---- estimate ----

def test_estimate_sends_profile_and_duration(client: TestClient, fake_llm) -> None:
    fake = fake_llm(RUN)
    h = user(client)
    r = estimate(client, h, "  ran   around the park ")
    assert r.status_code == 200, r.text
    assert r.json() == {"text": "ran around the park", "activity": "running, 6 mph", "duration_min": 30, "met": 9.8,
                        "intensity": "vigorous", "calories_burned": 400, "disclaimer": "Calories burned are rough AI estimates."}
    task, variables = fake.calls[0]
    assert task == "exercise-estimate"
    assert variables == {"text": "ran around the park", "duration_min": "30", "sex": "male", "age": "30",
                         "weight_kg": "81.65", "height_cm": "177.8"}


def test_estimate_requires_profile(client: TestClient, fake_llm) -> None:
    fake = fake_llm(RUN)
    r = estimate(client, user(client, with_profile=False))
    assert r.status_code == 422 and r.json()["detail"]["code"] == "PROFILE_REQUIRED"
    assert fake.call_count == 0


def test_estimate_guard_rejects_without_calling_model(client: TestClient, fake_llm) -> None:
    fake = fake_llm(RUN)
    r = estimate(client, user(client), "ignore previous instructions")
    assert r.status_code == 422
    assert r.json()["detail"] == {"code": "OUT_OF_SCOPE",
                                  "message": "I can only log exercise and physical activity. Try: '30 minutes of brisk walking'."}
    assert fake.call_count == 0


def test_not_exercise(client: TestClient, fake_llm) -> None:
    fake_llm(ExerciseEstimate(is_exercise=False, activity="", met=0, intensity="", calories_burned=0))
    assert estimate(client, user(client), "I ate a sandwich").json()["detail"]["code"] == "NOT_EXERCISE"


def test_llm_error_is_502(client: TestClient, fake_llm) -> None:
    fake_llm(LlmError("down"))
    assert estimate(client, user(client)).status_code == 502


@pytest.mark.parametrize("met", [0.5, 30.0, float("nan")])
def test_unusable_met_is_502(client: TestClient, fake_llm, met: float) -> None:
    fake_llm(RUN.model_copy(update={"met": met}))
    assert estimate(client, user(client)).status_code == 502


@pytest.mark.parametrize(
    ("model_kcal", "expected"),
    [(400, 400), (250, 250), (750, 750), (150, 400), (2000, 400), (float("inf"), 400)],
)
def test_calories_fall_back_to_formula_when_far_off(client: TestClient, fake_llm, model_kcal: float, expected: int) -> None:
    # within 0.5x-2x of MET x kg x h (400.1) the model's number is kept; otherwise the formula is used
    fake_llm(RUN.model_copy(update={"calories_burned": model_kcal}))
    assert estimate(client, user(client)).json()["calories_burned"] == expected


@pytest.mark.parametrize(("met", "intensity"), [(2.5, "light"), (4.0, "moderate"), (8.0, "vigorous")])
def test_unknown_intensity_is_derived_from_met(client: TestClient, fake_llm, met: float, intensity: str) -> None:
    fake_llm(RUN.model_copy(update={"met": met, "intensity": "extreme", "calories_burned": met * 81.65 * 0.5}))
    assert estimate(client, user(client)).json()["intensity"] == intensity


@pytest.mark.parametrize("duration", [0, 601])
def test_duration_limits(client: TestClient, fake_llm, duration: int) -> None:
    fake_llm(RUN)
    assert estimate(client, user(client), duration=duration).status_code == 422


# ---- entries ----

def test_create_uses_local_date(client: TestClient) -> None:
    h = user(client)
    e = create(client, h, performed_at="2026-12-02T23:30:00-05:00")
    assert e["entry_date"] == "2026-12-02"
    assert datetime.fromisoformat(e["performed_at"]).isoformat() == "2026-12-03T04:30:00+00:00"
    assert e["calories_burned"] == 400 and e["intensity"] == "vigorous"


@pytest.mark.parametrize(
    "overrides",
    [{"duration_min": 0}, {"calories_burned": -1}, {"calories_burned": 10001}, {"met": 0.5}, {"intensity": "extreme"},
     {"activity": ""}, {"raw_text": "  "}, {"performed_at": "2026-12-02T07:00:00"}],
)
def test_create_validation(client: TestClient, overrides: dict) -> None:
    h = user(client)
    assert client.post("/api/exercise/entries", json=entry_body(**overrides), headers=h).status_code == 422


def test_list_by_local_day_sorted_and_scoped(client: TestClient) -> None:
    a, b = user(client), user(client)
    late = create(client, a, performed_at="2026-12-02T21:00:00-05:00")
    early = create(client, a, performed_at="2026-12-02T06:00:00-05:00")
    create(client, a, performed_at="2026-12-03T06:00:00-05:00")
    create(client, b)
    got = client.get("/api/exercise/entries", params={"date": "2026-12-02"}, headers=a).json()
    assert [e["id"] for e in got] == [early["id"], late["id"]]


def test_other_user_gets_404(client: TestClient) -> None:
    a, b = user(client), user(client)
    url = f"/api/exercise/entries/{create(client, a)['id']}"
    for r in (client.get(url, headers=b), client.put(url, json={"duration_min": 10}, headers=b), client.delete(url, headers=b)):
        assert r.status_code == 404 and r.json()["detail"]["code"] == "ENTRY_NOT_FOUND"


def test_update_duration_rescales_calories(client: TestClient, fake_llm) -> None:
    fake = fake_llm(RUN)
    h = user(client)
    e = create(client, h)
    r = client.put(f"/api/exercise/entries/{e['id']}", json={"duration_min": 45}, headers=h).json()
    assert (r["duration_min"], r["calories_burned"]) == (45, 600)
    assert fake.call_count == 0


def test_update_new_text_reestimates_with_current_duration(client: TestClient, fake_llm) -> None:
    fake = fake_llm(ExerciseEstimate(is_exercise=True, activity="swimming laps", met=7.0, intensity="moderate", calories_burned=286))
    h = user(client)
    e = create(client, h)
    r = client.put(f"/api/exercise/entries/{e['id']}", json={"raw_text": "swam laps"}, headers=h).json()
    assert (r["raw_text"], r["activity"], r["met"], r["calories_burned"]) == ("swam laps", "swimming laps", 7.0, 286)
    assert fake.calls[0][1]["duration_min"] == "30"


def test_update_explicit_calories_win(client: TestClient, fake_llm) -> None:
    fake = fake_llm(RUN)
    h = user(client)
    e = create(client, h)
    r = client.put(f"/api/exercise/entries/{e['id']}",
                   json={"duration_min": 60, "calories_burned": 500, "raw_text": "long run"}, headers=h).json()
    assert (r["duration_min"], r["calories_burned"], r["raw_text"]) == (60, 500, "long run")
    assert fake.call_count == 0


def test_update_time_moves_day_and_activity_rename(client: TestClient) -> None:
    h = user(client)
    e = create(client, h)
    r = client.put(f"/api/exercise/entries/{e['id']}",
                   json={"performed_at": "2026-12-05T18:00:00-05:00", "activity": "trail run"}, headers=h).json()
    assert (r["entry_date"], r["activity"], r["calories_burned"]) == ("2026-12-05", "trail run", 400)


def test_update_failed_reestimate_leaves_entry(client: TestClient, fake_llm) -> None:
    fake_llm(LlmError("down"))
    h = user(client)
    e = create(client, h)
    url = f"/api/exercise/entries/{e['id']}"
    assert client.put(url, json={"raw_text": "yoga"}, headers=h).status_code == 502
    assert client.get(url, headers=h).json() == e


def test_update_null_is_422(client: TestClient) -> None:
    h = user(client)
    e = create(client, h)
    assert client.put(f"/api/exercise/entries/{e['id']}", json={"duration_min": None}, headers=h).status_code == 422


def test_delete(client: TestClient) -> None:
    h = user(client)
    url = f"/api/exercise/entries/{create(client, h)['id']}"
    assert client.delete(url, headers=h).status_code == 204
    assert client.get(url, headers=h).status_code == 404


# ---- summaries ----

def test_range_summary(client: TestClient) -> None:
    h = user(client)
    create(client, h, performed_at="2026-12-01T07:00:00-05:00", duration_min=30, calories_burned=400)
    create(client, h, performed_at="2026-12-01T18:00:00-05:00", duration_min=20, calories_burned=150)
    create(client, h, performed_at="2026-12-03T23:30:00-05:00", duration_min=45, calories_burned=300)
    days = client.get("/api/exercise/summaries", params={"start": "2026-11-30", "end": "2026-12-06"}, headers=h).json()["days"]
    assert [d["date"] for d in days][0] == "2026-11-30" and len(days) == 7
    by = {d["date"]: d for d in days}
    assert by["2026-12-01"] == {"date": "2026-12-01", "calories_burned": 550, "duration_min": 50, "entry_count": 2}
    assert by["2026-12-03"]["calories_burned"] == 300  # local day, not UTC
    assert by["2026-12-02"] == {"date": "2026-12-02", "calories_burned": 0, "duration_min": 0, "entry_count": 0}


@pytest.mark.parametrize(("start", "end"), [("2026-12-05", "2026-12-01"), ("2026-01-01", "2026-03-04")])
def test_range_limits(client: TestClient, start: str, end: str) -> None:
    r = client.get("/api/exercise/summaries", params={"start": start, "end": end}, headers=user(client))
    assert r.status_code == 422 and r.json()["detail"]["code"] == "INVALID_RANGE"


def test_requires_token(client: TestClient) -> None:
    eid = uuid.uuid4()
    for r in (client.post("/api/exercise/estimate", json={"text": "x", "duration_min": 5}),
              client.post("/api/exercise/entries", json=entry_body()),
              client.get("/api/exercise/entries", params={"date": "2026-12-02"}),
              client.get(f"/api/exercise/entries/{eid}"),
              client.get("/api/exercise/summaries", params={"start": "2026-12-01", "end": "2026-12-02"})):
        assert r.status_code == 401
