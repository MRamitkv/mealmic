import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.mark.live
def test_vertex_check_live() -> None:
    r = TestClient(app).get("/api/vertex-check")
    assert r.status_code == 200
    assert r.json()["reply"]
