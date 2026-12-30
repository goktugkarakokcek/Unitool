import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.course import (
    AttendanceLogCreateRequest,
    CourseCreateRequest,
    CourseResponse,
    CourseUpdateRequest,
)
from app.services import course_service

router = APIRouter(prefix="/courses", tags=["Courses & Attendance"])


@router.get("", response_model=list[CourseResponse])
async def list_courses(
    semester_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CourseResponse]:
    return await course_service.list_courses(db, current_user.id, semester_id)


@router.post("", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)
async def create_course(
    payload: CourseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CourseResponse:
    return await course_service.create_course(db, current_user.id, payload)


@router.patch("/{course_id}", response_model=CourseResponse)
async def update_course(
    course_id: uuid.UUID,
    payload: CourseUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CourseResponse:
    return await course_service.update_course(db, current_user.id, course_id, payload)


@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_course(
    course_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await course_service.delete_course(db, current_user.id, course_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{course_id}/absences", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)
async def add_absence_log(
    course_id: uuid.UUID,
    payload: AttendanceLogCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CourseResponse:
    return await course_service.add_absence_log(db, current_user.id, course_id, payload)


@router.post("/{course_id}/absences/decrement", response_model=CourseResponse)
async def decrement_absence(
    course_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CourseResponse:
    return await course_service.decrement_absence(db, current_user.id, course_id)


@router.delete("/{course_id}/absences/{log_id}", response_model=CourseResponse)
async def delete_absence_log(
    course_id: uuid.UUID,
    log_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CourseResponse:
    return await course_service.delete_absence_log(db, current_user.id, course_id, log_id)
