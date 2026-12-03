import pytest

from app.profile.units import cm_to_ftin, ftin_to_cm, kg_to_lb, lb_to_kg


def test_lb_kg() -> None:
    assert lb_to_kg(1) == pytest.approx(0.45359237)
    assert lb_to_kg(180) == pytest.approx(81.6466, abs=1e-4)
    assert kg_to_lb(lb_to_kg(180)) == pytest.approx(180)


def test_ftin_to_cm() -> None:
    assert ftin_to_cm(5, 10) == pytest.approx(177.8)
    assert ftin_to_cm(6, 0) == pytest.approx(182.88)


def test_round_trip_5ft10() -> None:
    assert cm_to_ftin(ftin_to_cm(5, 10)) == (5, 10.0)


def test_round_trip_through_stored_precision() -> None:
    # health_profiles stores height_cm as Numeric(5,1)
    assert cm_to_ftin(round(ftin_to_cm(5, 10), 1)) == (5, 10.0)
    assert cm_to_ftin(round(ftin_to_cm(5, 7.5), 1)) == (5, 7.5)


def test_inches_rounding_carries_into_feet() -> None:
    # 71.98 in = 5 ft 11.98 in, which rounds to 12.0 in -> 6 ft 0.0 in
    assert cm_to_ftin(71.98 * 2.54) == (6, 0.0)


def test_exact_feet() -> None:
    assert cm_to_ftin(182.88) == (6, 0.0)
