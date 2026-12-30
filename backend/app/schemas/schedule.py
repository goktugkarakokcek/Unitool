import uuid
from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ScheduleSlotCreateRequest(BaseModel):
    semester_id: uuid.UUID | None = None
    course_id: uuid.UUID | None = None
    course_name: str = Field(min_length=1, max_length=150)
    day_of_week: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    hours: int = Field(ge=1, le=12, default=2)
    sync_to_attendance: bool = True

    @model_validator(mode="after")
    def validate_times(self) -> "ScheduleSlotCreateRequest":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class ScheduleSlotBulkItem(BaseModel):
    course_name: str = Field(min_length=1, max_length=150)
    day_of_week: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    hours: int = Field(ge=1, le=12, default=1)

    @model_validator(mode="after")
    def validate_times(self) -> "ScheduleSlotBulkItem":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class ScheduleSlotBulkCreateRequest(BaseModel):
    semester_id: uuid.UUID | None = None
    items: list[ScheduleSlotBulkItem] = Field(min_length=1, max_length=100)
    sync_to_attendance: bool = True


class ScheduleSlotUpdateRequest(BaseModel):
    course_name: str | None = Field(default=None, min_length=1, max_length=150)
    day_of_week: int | None = Field(default=None, ge=0, le=6)
    start_time: time | None = None
    end_time: time | None = None
    hours: int | None = Field(default=None, ge=1, le=12)


class ScheduleSlotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    semester_id: uuid.UUID
    course_id: uuid.UUID | None
    course_name: str
    day_of_week: int
    start_time: time
    end_time: time
    hours: int
    created_at: datetime


class ScheduleSyncResponse(BaseModel):
    created_courses: int
    updated_courses: int


class DailyCheckinCreateRequest(BaseModel):
    schedule_slot_id: uuid.UUID
    checkin_date: date | None = None
    status: Literal["present", "absent"]


class DailyCheckinResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    schedule_slot_id: uuid.UUID
    checkin_date: date
    status: Literal["present", "absent"]
    attendance_log_id: uuid.UUID | None
    created_at: datetime
