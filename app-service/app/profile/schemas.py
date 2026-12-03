import uuid
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, Field

from app.profile.targets import ActivityLevel, Goal, Sex


def _name(v: str | None) -> str | None:
    if v is None:
        return None
    v = " ".join(v.split())
    if len(v) > 50:
        raise ValueError("Names must be at most 50 characters.")
    return v or None  # blank means not given


Name = Annotated[str | None, AfterValidator(_name)]


class ProfileRequest(BaseModel):
    first_name: Name = None
    middle_name: Name = None
    last_name: Name = None
    age: int = Field(ge=13, le=100)
    sex: Sex
    height_ft: int = Field(ge=3, le=8)
    height_in: float = Field(ge=0, le=11.9)
    weight_lb: float = Field(ge=50, le=700)
    activity_level: ActivityLevel
    goal: Goal


class TargetsOut(BaseModel):
    calories: int
    protein_g: int
    carbs_g: int
    fat_g: int
    fiber_g: int
    sugar_g_max: int
    saturated_fat_g_max: int


class ProfileResponse(BaseModel):
    user_id: uuid.UUID
    display_name: str | None
    first_name: str | None
    middle_name: str | None
    last_name: str | None
    age: int
    sex: Sex
    height_ft: int
    height_in: float
    weight_lb: float
    activity_level: ActivityLevel
    goal: Goal
    targets: TargetsOut
    updated_at: datetime
