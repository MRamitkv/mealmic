import pytest
from fastapi.testclient import TestClient

from tests.fakes import bearer, make_token


@pytest.mark.live
def test_vertex_check_live(client: TestClient) -> None:
    r = client.get("/api/vertex-check", headers=bearer(make_token()))
    assert r.status_code == 200
    assert r.json()["reply"]
