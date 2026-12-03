import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, Field, model_validator

Intensity = Literal["light", "moderate", "vigorous"]
DISCLAIMER = "Calories burned are rough AI estimates."
MAX_DURATION = 600  # minutes
MAX_CALORIES = 10000
MAX_QUESTIONS = 3
MAX_ACTIVITIES = 10


def _text(t: str) -> str:
    t = " ".join(t.split())
    if not 1 <= len(t) <= 500:
        raise ValueError("Must be 1-500 characters.")
    return t


def _activity(t: str) -> str:
    t = " ".join(t.split())
    if not 1 <= len(t) <= 100:
        raise ValueError("Activity must be 1-100 characters.")
    return t


RawText = Annotated[str, AfterValidator(_text)]
Activity = Annotated[str, AfterValidator(_activity)]
Duration = Annotated[int, Field(ge=1, le=MAX_DURATION)]
Calories = Annotated[int, Field(ge=0, le=MAX_CALORIES)]
Met = Annotated[float, Field(ge=1, le=25)]


class Answer(BaseModel):
    question: Annotated[str, Field(max_length=300)]
    answer: str  # checked by the guard, like text


class ExerciseEstimateRequest(BaseModel):
    text: str  # checked by the guard, so failures return OUT_OF_SCOPE
    answers: Annotated[list[Answer], Field(max_length=MAX_QUESTIONS)] = []


class EstimatedActivity(BaseModel):
    activity: str
    duration_min: int
    met: float
    intensity: Intensity
    calories_burned: int
    assumptions: list[str]


class ExerciseEstimateResponse(BaseModel):
    """Either questions (the AI needs more detail; activities is empty) or one or more activities."""

    text: str  # the description plus any answers: save this as raw_text
    questions: list[str]
    activities: list[EstimatedActivity]
    disclaimer: str = DISCLAIMER


class ExerciseCreate(BaseModel):
    raw_text: RawText
    activity: Activity
    duration_min: Duration
    met: Met
    intensity: Intensity
    calories_burned: Calories
    performed_at: AwareDatetime  # must carry the client's UTC offset


class ExerciseBatchCreate(BaseModel):
    entries: Annotated[list[ExerciseCreate], Field(min_length=1, max_length=MAX_ACTIVITIES)]


class ExerciseUpdate(BaseModel):
    """All optional; null is an error. New text without calories re-estimates; new duration without calories rescales."""

    raw_text: RawText | None = None
    activity: Activity | None = None
    duration_min: Duration | None = None
    calories_burned: Calories | None = None
    performed_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def _no_explicit_nulls(self) -> "ExerciseUpdate":
        nulls = [f for f in self.model_fields_set if getattr(self, f) is None]
        if nulls:
            raise ValueError(f"Fields cannot be null: {', '.join(sorted(nulls))}")
        return self


class ExerciseResponse(BaseModel):
    id: uuid.UUID
    raw_text: str
    activity: str
    duration_min: int
    met: float
    intensity: Intensity
    calories_burned: int
    performed_at: datetime
    entry_date: date
    created_at: datetime
    updated_at: datetime


class ExerciseDay(BaseModel):
    date: date
    calories_burned: int
    duration_min: int
    entry_count: int


class ExerciseRangeResponse(BaseModel):
    start: date
    end: date
    days: list[ExerciseDay]  # every date from start to end, in order; zeros where nothing was logged
