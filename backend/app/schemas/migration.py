import uuid
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LegacyAbsenceEntry(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str | int | float | None = None
    date: Any = None
    hours: Any = 1
    source: str | None = None
    type: str | None = None


class LegacyCourse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str | int | float | None = None
    name: Any = None
    weeklyHours: Any = 3
    totalWeeks: Any = 14
    reqAttendance: Any = 70
    currentAbsence: Any = 0
    absenceHistory: list[LegacyAbsenceEntry] | None = None

    @field_validator("absenceHistory", mode="before")
    @classmethod
    def coerce_absence_history(cls, v: Any) -> list[Any] | None:
        if v is None:
            return None
        if not isinstance(v, list):
            return []
        return [item for item in v if isinstance(item, dict)]


class LegacyScheduleItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str | int | float | None = None
    name: Any = None
    day: Any = 1
    startTime: Any = "09:00"
    endTime: Any = "11:00"
    hours: Any = 1


class LegacyGpaCourse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str | int | float | None = None
    name: Any = None
    credits: Any = 5
    grade: Any = "TARGET"


class LegacyGpaSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    scale: Any = "standard"
    prevCredits: Any = 0
    prevGpa: Any = 0
    targetGpa: Any = 3.0


class LegacySavedExam(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str | int | float | None = None
    name: Any = None
    mode: Any = "absolute"
    mScore: Any = 0
    mWeight: Any = 40
    eScore: Any = 0
    eWeight: Any = 0
    fWeight: Any = 60
    fCutoff: Any = 50
    classMean: Any = None
    classStdDev: Any = None


class LegacyMigrationImportRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    courses: list[LegacyCourse] = Field(default_factory=list)
    scheduleItems: list[LegacyScheduleItem] = Field(default_factory=list)
    attendanceLogs: dict[str, Any] = Field(default_factory=dict)
    gpaCourses: list[LegacyGpaCourse] = Field(default_factory=list)
    gpaSettings: LegacyGpaSettings | None = None
    savedExams: list[LegacySavedExam] = Field(default_factory=list)

    @field_validator("courses", "scheduleItems", "gpaCourses", "savedExams", mode="before")
    @classmethod
    def coerce_lists(cls, v: Any) -> list[Any]:
        if not isinstance(v, list):
            return []
        return [item for item in v if isinstance(item, dict)]

    @field_validator("attendanceLogs", mode="before")
    @classmethod
    def coerce_attendance_logs(cls, v: Any) -> dict[str, Any]:
        if not isinstance(v, dict):
            return {}
        return v

    @field_validator("gpaSettings", mode="before")
    @classmethod
    def coerce_gpa_settings(cls, v: Any) -> Any:
        if not isinstance(v, dict):
            return None
        return v


class LegacyMigrationImportResponse(BaseModel):
    status: Literal["migrated"] = "migrated"
    semester_id: uuid.UUID
    imported_courses: int
    imported_absence_logs: int
    reconciled_legacy_hours: int
    imported_schedule_slots: int
    imported_daily_checkins: int
    imported_gpa_courses: int
    imported_saved_exams: int
    warnings: list[str] = Field(default_factory=list)
