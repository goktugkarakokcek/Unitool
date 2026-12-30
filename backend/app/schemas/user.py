import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class SemesterResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    is_active: bool
    created_at: datetime


class SemesterCreateRequest(BaseModel):
    name: str
    is_active: bool = False


class UserProfileResponse(BaseModel):
    id: uuid.UUID
    email: str | None
    has_migrated_legacy_data: bool
    legacy_migrated_at: datetime | None
    active_semester: SemesterResponse
