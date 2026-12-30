import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.gpa import (
    GpaCourseCreateRequest,
    GpaCourseResponse,
    GpaCourseUpdateRequest,
    GpaImportFromAttendanceResponse,
    GpaOverviewResponse,
    GpaSettingsResponse,
    GpaSettingsUpdateRequest,
)
from app.services import gpa_service

router = APIRouter(prefix="/gpa", tags=["GPA"])


@router.get("", response_model=GpaOverviewResponse)
async def get_gpa_overview(
    semester_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GpaOverviewResponse:
    return await gpa_service.get_gpa_overview(db, current_user.id, semester_id)


@router.put("/settings", response_model=GpaSettingsResponse)
async def update_gpa_settings(
    payload: GpaSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GpaSettingsResponse:
    settings = await gpa_service.update_gpa_settings(db, current_user.id, payload)
    return GpaSettingsResponse.model_validate(settings)


@router.post("/courses", response_model=GpaCourseResponse, status_code=status.HTTP_201_CREATED)
async def create_gpa_course(
    payload: GpaCourseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GpaCourseResponse:
    course = await gpa_service.create_gpa_course(db, current_user.id, payload)
    return GpaCourseResponse.model_validate(course)


@router.post("/courses/import-from-attendance", response_model=GpaImportFromAttendanceResponse)
async def import_courses_from_attendance(
    semester_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GpaImportFromAttendanceResponse:
    return await gpa_service.import_courses_from_attendance(db, current_user.id, semester_id)


@router.patch("/courses/{gpa_course_id}", response_model=GpaCourseResponse)
async def update_gpa_course(
    gpa_course_id: uuid.UUID,
    payload: GpaCourseUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GpaCourseResponse:
    course = await gpa_service.update_gpa_course(db, current_user.id, gpa_course_id, payload)
    return GpaCourseResponse.model_validate(course)


@router.delete("/courses/{gpa_course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_gpa_course(
    gpa_course_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await gpa_service.delete_gpa_course(db, current_user.id, gpa_course_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
