import uuid
from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.attendance_log import AttendanceLog
from app.models.course import Course
from app.schemas.course import (
    AttendanceLogCreateRequest,
    AttendanceLogResponse,
    CourseCreateRequest,
    CourseResponse,
    CourseUpdateRequest,
)
from app.services.user_service import resolve_semester_id


def normalize_course_name(name: str) -> str:
    return (
        name.strip()
        .replace("İ", "i")
        .replace("I", "ı")
        .lower()
    )


def serialize_course(course: Course) -> CourseResponse:
    logs = list(course.attendance_logs)
    current_absence = sum(log.hours for log in logs)
    return CourseResponse(
        id=course.id,
        semester_id=course.semester_id,
        name=course.name,
        weekly_hours=course.weekly_hours,
        total_weeks=course.total_weeks,
        required_attendance_pct=float(course.required_attendance_pct),
        current_absence=current_absence,
        absence_logs=[AttendanceLogResponse.model_validate(log) for log in logs],
        created_at=course.created_at,
        updated_at=course.updated_at,
    )


async def _get_owned_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> Course:
    course = await db.scalar(
        select(Course)
        .options(selectinload(Course.attendance_logs))
        .where(Course.id == course_id, Course.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ders bulunamadı.")
    return course


async def list_courses(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None = None,
) -> list[CourseResponse]:
    sem_id = await resolve_semester_id(db, user_id, semester_id)
    result = await db.scalars(
        select(Course)
        .options(selectinload(Course.attendance_logs))
        .where(Course.user_id == user_id, Course.semester_id == sem_id)
        .order_by(Course.created_at.asc())
        .execution_options(populate_existing=True)
    )
    return [serialize_course(c) for c in result.all()]


async def create_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: CourseCreateRequest,
) -> CourseResponse:
    sem_id = await resolve_semester_id(db, user_id, payload.semester_id)
    course = Course(
        user_id=user_id,
        semester_id=sem_id,
        name=payload.name.strip(),
        weekly_hours=payload.weekly_hours,
        total_weeks=payload.total_weeks,
        required_attendance_pct=payload.required_attendance_pct,
    )
    db.add(course)
    await db.commit()
    loaded = await _get_owned_course(db, user_id, course.id)
    return serialize_course(loaded)


async def update_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    payload: CourseUpdateRequest,
) -> CourseResponse:
    course = await _get_owned_course(db, user_id, course_id)
    if payload.name is not None:
        course.name = payload.name.strip()
    if payload.weekly_hours is not None:
        course.weekly_hours = payload.weekly_hours
    if payload.total_weeks is not None:
        course.total_weeks = payload.total_weeks
    if payload.required_attendance_pct is not None:
        course.required_attendance_pct = payload.required_attendance_pct

    await db.commit()
    loaded = await _get_owned_course(db, user_id, course.id)
    return serialize_course(loaded)


async def delete_course(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> None:
    course = await _get_owned_course(db, user_id, course_id)
    await db.delete(course)
    await db.commit()


async def add_absence_log(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    payload: AttendanceLogCreateRequest,
) -> CourseResponse:
    course = await _get_owned_course(db, user_id, course_id)
    log = AttendanceLog(
        user_id=user_id,
        course_id=course.id,
        occurred_on=payload.occurred_on or date.today(),
        hours=payload.hours,
        source="manual",
        note=payload.note.strip() if payload.note else None,
    )
    db.add(log)
    await db.commit()
    loaded = await _get_owned_course(db, user_id, course.id)
    return serialize_course(loaded)


async def decrement_absence(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> CourseResponse:
    course = await _get_owned_course(db, user_id, course_id)
    if course.attendance_logs:
        latest_log = course.attendance_logs[0]
        if latest_log.hours <= 1:
            await db.delete(latest_log)
        else:
            latest_log.hours -= 1
        await db.commit()

    loaded = await _get_owned_course(db, user_id, course.id)
    return serialize_course(loaded)


async def delete_absence_log(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    log_id: uuid.UUID,
) -> CourseResponse:
    course = await _get_owned_course(db, user_id, course_id)
    log = await db.scalar(
        select(AttendanceLog).where(
            AttendanceLog.id == log_id,
            AttendanceLog.course_id == course.id,
            AttendanceLog.user_id == user_id,
        )
    )
    if log is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Devamsızlık kaydı bulunamadı.")
    await db.delete(log)
    await db.commit()

    loaded = await _get_owned_course(db, user_id, course.id)
    return serialize_course(loaded)
