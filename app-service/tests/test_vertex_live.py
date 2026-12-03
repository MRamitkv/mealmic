import pytest
from fastapi.testclient import TestClient

from tests.fakes import bearer, make_token


@pytest.fixture(autouse=True)
def _real_llm() -> None:
    # Live tests must reach Vertex, so undo conftest's fail-loudly fake provider.
    from app.ai.provider import get_llm_provider
    from app.main import app

    app.dependency_overrides.pop(get_llm_provider, None)


@pytest.mark.live
def test_vertex_check_live(client: TestClient) -> None:
    r = client.get("/api/vertex-check", headers=bearer(make_token()))
    assert r.status_code == 200
    assert r.json()["reply"]


@pytest.mark.live
def test_nutrition_estimate_live() -> None:
    from app.ai.gemini_vertex import GeminiVertexProvider
    from app.ai.tasks import NUTRITION_ESTIMATE, NutritionEstimate

    result = GeminiVertexProvider().generate(NUTRITION_ESTIMATE, {"text": "2 boiled eggs"})
    assert isinstance(result, NutritionEstimate)
    assert result.is_food is True
    assert len(result.items) >= 1
    total = sum(i.nutrients.calories for i in result.items)
    assert 100 <= total <= 200, total


@pytest.mark.live
def test_not_food_live() -> None:
    from app.ai.gemini_vertex import GeminiVertexProvider
    from app.ai.tasks import NUTRITION_ESTIMATE

    result = GeminiVertexProvider().generate(NUTRITION_ESTIMATE, {"text": "my car needs new tires"})
    assert result.is_food is False


@pytest.mark.live
def test_estimate_endpoint_live(client: TestClient) -> None:
    r = client.post("/api/food/estimate", json={"text": "2 eggs and a slice of toast"}, headers=bearer(make_token()))
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["items"]) >= 2
    assert 150 <= body["totals"]["calories"] <= 400
    assert body["disclaimer"] == "Values are rough AI estimates."


@pytest.mark.live
def test_estimate_endpoint_not_food_live(client: TestClient) -> None:
    r = client.post("/api/food/estimate", json={"text": "my car needs new tires"}, headers=bearer(make_token()))
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "NOT_FOOD"
