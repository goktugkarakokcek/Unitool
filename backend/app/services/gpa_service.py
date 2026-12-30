import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.course import Course
from app.models.gpa import GpaCourse, GpaSettings
from app.schemas.gpa import (
    GpaCourseCreateRequest,
    GpaCourseResponse,
    GpaCourseUpdateRequest,
    GpaImportFromAttendanceResponse,
    GpaOverviewResponse,
    GpaSettingsResponse,
    GpaSettingsUpdateRequest,
)
from app.services.course_service import normalize_course_name
from app.services.user_service import resolve_semester_id


async def _get_or_create_settings(db: AsyncSession, user_id: uuid.UUID) -> GpaSettings:
    settings = await db.scalar(select(GpaSettings).where(GpaSettings.user_id == user_id))
    if settings is None:
        settings = GpaSettings(user_id=user_id)
        db.add(settings)
        await db.commit()
        await db.refresh(settings)
    return settings


async def get_gpa_overview(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None = None,
) -> GpaOverviewResponse:
    sem_id = await resolve_semester_id(db, user_id, semester_id)
    settings = await _get_or_create_settings(db, user_id)
    courses = list(
        (
            await db.scalars(
                select(GpaCourse)
                .where(GpaCourse.user_id == user_id, GpaCourse.semester_id == sem_id)
                .order_by(GpaCourse.created_at.asc())
            )
        ).all()
    )
    return GpaOverviewResponse(
        settings=GpaSettingsResponse.model_validate(settings),
        courses=[GpaCourseResponse.model_validate(c) for c in courses],
    )


async def update_gpa_settings(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: GpaSettingsUpdateRequest,
) -> GpaSettings:
    settings = await _get_or_create_settings(db, user_id)
    settings.scale = payload.scale
    settings.prev_credits = payload.prev_credits
    settings.prev_gpa = payload.prev_gpa
    settings.target_gpa = payload.target_gpa
    await db.commit()
    await db.refresh(settings)
    return settings


async def create_gpa_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: GpaCourseCreateRequest,
) -> GpaCourse:
    sem_id = await resolve_semester_id(db, user_id, payload.semester_id)
    course = GpaCourse(
        user_id=user_id,
        semester_id=sem_id,
        course_id=payload.course_id,
        name=payload.name.strip(),
        credits=payload.credits,
        grade_value=payload.grade_value,
    )
    db.add(course)
    await db.commit()
    await db.refresh(course)
    return course


async def update_gpa_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    gpa_course_id: uuid.UUID,
    payload: GpaCourseUpdateRequest,
) -> GpaCourse:
    course = await db.scalar(
        select(GpaCourse).where(GpaCourse.id == gpa_course_id, GpaCourse.user_id == user_id)
    )
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="GPA dersi bulunamadı.")

    if payload.name is not None:
        course.name = payload.name.strip()
    if payload.credits is not None:
        course.credits = payload.credits
    if payload.is_target is True:
        course.grade_value = None
    elif payload.grade_value is not None:
        course.grade_value = payload.grade_value

    await db.commit()
    await db.refresh(course)
    return course


async def delete_gpa_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    gpa_course_id: uuid.UUID,
) -> None:
    course = await db.scalar(
        select(GpaCourse).where(GpaCourse.id == gpa_course_id, GpaCourse.user_id == user_id)
    )
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="GPA dersi bulunamadı.")
    await db.delete(course)
    await db.commit()


async def import_courses_from_attendance(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None = None,
) -> GpaImportFromAttendanceResponse:
    sem_id = await resolve_semester_id(db, user_id, semester_id)

    attendance_courses = list(
        (
            await db.scalars(
                select(Course)
                .where(Course.user_id == user_id, Course.semester_id == sem_id)
                .order_by(Course.created_at.asc())
            )
        ).all()
    )
    existing_gpa = list(
        (
            await db.scalars(
                select(GpaCourse).where(GpaCourse.user_id == user_id, GpaCourse.semester_id == sem_id)
            )
        ).all()
    )
    existing_names = {normalize_course_name(c.name) for c in existing_gpa}

    added: list[GpaCourse] = []
    for c in attendance_courses:
        key = normalize_course_name(c.name)
        if key not in existing_names:
            credits = Decimal(str(min(30, max(1, c.weekly_hours + 2))))
            gpa_course = GpaCourse(
                user_id=user_id,
                semester_id=sem_id,
                course_id=c.id,
                name=c.name,
                credits=credits,
                grade_value=None,
            )
            db.add(gpa_course)
            existing_names.add(key)
            added.append(gpa_course)

    if added:
        await db.commit()
        for item in added:
            await db.refresh(item)

    all_courses = list(
        (
            await db.scalars(
                select(GpaCourse)
                .where(GpaCourse.user_id == user_id, GpaCourse.semester_id == sem_id)
                .order_by(GpaCourse.created_at.asc())
            )
        ).all()
    )
    return GpaImportFromAttendanceResponse(
        added_count=len(added),
        courses=[GpaCourseResponse.model_validate(c) for c in all_courses],
    )
