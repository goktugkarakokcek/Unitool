import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SavedExamCreateRequest(BaseModel):
    semester_id: uuid.UUID | None = None
    course_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)
    mode: Literal["absolute", "curve"] = "absolute"
    midterm_score: Decimal = Field(ge=0, le=100, default=Decimal("0"))
    midterm_weight: Decimal = Field(ge=0, le=100, default=Decimal("40"))
    extra_score: Decimal = Field(ge=0, le=100, default=Decimal("0"))
    extra_weight: Decimal = Field(ge=0, le=100, default=Decimal("0"))
    final_weight: Decimal = Field(ge=0, le=100, default=Decimal("60"))
    final_cutoff: Decimal = Field(ge=0, le=100, default=Decimal("50"))
    class_mean: Decimal | None = Field(default=None, ge=0, le=100)
    class_std_dev: Decimal | None = Field(default=None, gt=0, le=100)


class SavedExamResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    semester_id: uuid.UUID
    course_id: uuid.UUID | None
    name: str
    mode: Literal["absolute", "curve"]
    midterm_score: float
    midterm_weight: float
    extra_score: float
    extra_weight: float
    final_weight: float
    final_cutoff: float
    class_mean: float | None
    class_std_dev: float | None
    created_at: datetime
