from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User


def test_insert_and_read_user(db: Session) -> None:
    db.add(User(email="x@y.com", password_hash=None, display_name="X"))
    db.commit()
    user = db.scalar(select(User).where(User.email == "x@y.com"))
    assert user is not None
    assert user.display_name == "X"
    assert user.created_at.tzinfo is not None
