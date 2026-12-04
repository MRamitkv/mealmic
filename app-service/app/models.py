import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, Date, Float, Index, Integer, Numeric, SmallInteger, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import DateTime

from app.db import Base


class HealthProfile(Base):
    """Stored in metric. The API converts to US units; targets are computed on read."""

    __tablename__ = "health_profiles"
    __table_args__ = (
        CheckConstraint("age BETWEEN 13 AND 100", name="ck_health_profiles_age"),
        CheckConstraint("sex IN ('male', 'female')", name="ck_health_profiles_sex"),
        CheckConstraint(
            "activity_level IN ('sedentary', 'light', 'moderate', 'active', 'very_active')",
            name="ck_health_profiles_activity_level",
        ),
        CheckConstraint("goal IN ('lose', 'maintain', 'gain')", name="ck_health_profiles_goal"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)  # JWT sub
    age: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    sex: Mapped[str] = mapped_column(String(10), nullable=False)
    height_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    # 2 decimals so lb round-trips exactly at 0.1 lb (1 decimal turned 180 lb into 179.9).
    weight_kg: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    activity_level: Mapped[str] = mapped_column(String(20), nullable=False)
    goal: Mapped[str] = mapped_column(String(10), nullable=False)
    # Nullable: profiles saved before names existed have none.
    first_name: Mapped[str | None] = mapped_column(String(50))
    middle_name: Mapped[str | None] = mapped_column(String(50))
    last_name: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class FoodEntry(Base):
    __tablename__ = "food_entries"
    __table_args__ = (
        Index("ix_food_entries_user_date", "user_id", "entry_date"),
        CheckConstraint("meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')", name="ck_food_entries_meal_type"),
        CheckConstraint("char_length(raw_text) BETWEEN 1 AND 500", name="ck_food_entries_raw_text"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)  # JWT sub
    entry_date: Mapped[date] = mapped_column(Date, nullable=False)  # local date of eaten_at
    eaten_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    meal_type: Mapped[str] = mapped_column(String(10), nullable=False)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    items: Mapped[list[dict]] = mapped_column(JSONB, nullable=False)  # list of FoodItem
    totals: Mapped[dict] = mapped_column(JSONB, nullable=False)  # Nutrients, recomputed by the server
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ExerciseEntry(Base):
    __tablename__ = "exercise_entries"
    __table_args__ = (
        Index("ix_exercise_entries_user_date", "user_id", "entry_date"),
        CheckConstraint("duration_min BETWEEN 1 AND 600", name="ck_exercise_entries_duration"),
        CheckConstraint("calories_burned BETWEEN 0 AND 10000", name="ck_exercise_entries_calories"),
        CheckConstraint("intensity IN ('light', 'moderate', 'vigorous')", name="ck_exercise_entries_intensity"),
        CheckConstraint("char_length(raw_text) BETWEEN 1 AND 500", name="ck_exercise_entries_raw_text"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)  # JWT sub
    entry_date: Mapped[date] = mapped_column(Date, nullable=False)  # local date of performed_at
    performed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    activity: Mapped[str] = mapped_column(String(100), nullable=False)
    duration_min: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    met: Mapped[float] = mapped_column(Float, nullable=False)
    intensity: Mapped[str] = mapped_column(String(10), nullable=False)
    calories_burned: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class AiRequest(Base):
    """One AI estimate call, kept 24 hours to enforce the per-user daily limit (app/usage/limiter.py)."""

    __tablename__ = "ai_requests"
    __table_args__ = (Index("ix_ai_requests_user_created", "user_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)  # JWT sub
    task: Mapped[str] = mapped_column(String(40), nullable=False)  # e.g. nutrition-estimate
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
