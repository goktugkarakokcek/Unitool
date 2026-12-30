import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class AttendanceLogCreateRequest(BaseModel):
    hours: int = Field(ge=1, le=40, default=1)
    occurred_on: date | None = None
    note: str | None = Field(default=None, max_length=255)


class AttendanceLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    schedule_slot_id: uuid.UUID | None
    occurred_on: date | None
    date_label: str | None
    hours: int
    source: Literal["manual", "daily_checkin", "legacy"]
    note: str | None
    created_at: datetime


class CourseCreateRequest(BaseModel):
    semester_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)
    weekly_hours: int = Field(ge=1, le=40, default=3)
    total_weeks: int = Field(ge=1, le=52, default=14)
    required_attendance_pct: Decimal = Field(gt=0, le=100, default=Decimal("70.00"))


class CourseUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    weekly_hours: int | None = Field(default=None, ge=1, le=40)
    total_weeks: int | None = Field(default=None, ge=1, le=52)
    required_attendance_pct: Decimal | None = Field(default=None, gt=0, le=100)


class CourseResponse(BaseModel):
    id: uuid.UUID
    semester_id: uuid.UUID
    name: str
    weekly_hours: int
    total_weeks: int
    required_attendance_pct: float
    current_absence: int
    absence_logs: list[AttendanceLogResponse]
    created_at: datetime
    updated_at: datetime
