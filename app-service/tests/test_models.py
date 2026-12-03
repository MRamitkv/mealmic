import time
import uuid
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import HealthProfile


def _profile(**overrides) -> HealthProfile:
    values = dict(
        user_id=uuid.uuid4(), age=30, sex="male", height_cm=Decimal("177.8"), weight_kg=Decimal("81.6"),
        activity_level="moderate", goal="maintain",
    )
    values.update(overrides)
    return HealthProfile(**values)


def test_insert_and_read_profile(db: Session) -> None:
    p = _profile()
    db.add(p)
    db.commit()
    db.expunge_all()
    got = db.get(HealthProfile, p.user_id)
    assert got is not None
    assert got.height_cm == Decimal("177.8")
    assert got.weight_kg == Decimal("81.6")
    assert got.created_at.tzinfo is not None
    assert got.updated_at.tzinfo is not None


def test_numeric_precision(db: Session) -> None:
    p = _profile(weight_kg=Decimal("81.64663"), height_cm=Decimal("177.84"))
    db.add(p)
    db.commit()
    db.expunge_all()
    got = db.get(HealthProfile, p.user_id)
    assert got.weight_kg == Decimal("81.65")
    assert got.height_cm == Decimal("177.8")


def test_updated_at_changes_on_update(db: Session) -> None:
    p = _profile()
    db.add(p)
    db.commit()
    first = p.updated_at
    time.sleep(0.01)
    p.goal = "lose"
    db.commit()
    db.refresh(p)
    assert p.updated_at > first


@pytest.mark.parametrize(
    "overrides",
    [{"age": 12}, {"age": 101}, {"sex": "other"}, {"activity_level": "extreme"}, {"goal": "bulk"}],
)
def test_check_constraints(db: Session, overrides: dict) -> None:
    db.add(_profile(**overrides))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
