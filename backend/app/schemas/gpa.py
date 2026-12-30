import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class GpaSettingsUpdateRequest(BaseModel):
    scale: Literal["standard", "plusminus"] = "standard"
    prev_credits: Decimal = Field(ge=0, le=500, default=Decimal("0"))
    prev_gpa: Decimal = Field(ge=0, le=4, default=Decimal("0"))
    target_gpa: Decimal = Field(ge=0, le=4, default=Decimal("3.00"))


class GpaSettingsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    scale: Literal["standard", "plusminus"]
    prev_credits: float
    prev_gpa: float
    target_gpa: float
    updated_at: datetime


class GpaCourseCreateRequest(BaseModel):
    semester_id: uuid.UUID | None = None
    course_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)
    credits: Decimal = Field(gt=0, le=30, default=Decimal("5.0"))
    grade_value: Decimal | None = Field(default=None, ge=0, le=4)


class GpaCourseUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    credits: Decimal | None = Field(default=None, gt=0, le=30)
    grade_value: Decimal | None = Field(default=None, ge=0, le=4)
    is_target: bool | None = None


class GpaCourseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    semester_id: uuid.UUID
    course_id: uuid.UUID | None
    name: str
    credits: float
    grade_value: float | None
    created_at: datetime


class GpaOverviewResponse(BaseModel):
    settings: GpaSettingsResponse
    courses: list[GpaCourseResponse]


class GpaImportFromAttendanceResponse(BaseModel):
    added_count: int
    courses: list[GpaCourseResponse]
