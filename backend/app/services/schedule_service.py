import uuid
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.attendance_log import AttendanceLog
from app.models.course import Course
from app.models.daily_checkin import DailyCheckin
from app.models.schedule_slot import ScheduleSlot
from app.schemas.schedule import (
    DailyCheckinCreateRequest,
    ScheduleSlotBulkCreateRequest,
    ScheduleSlotCreateRequest,
    ScheduleSlotUpdateRequest,
    ScheduleSyncResponse,
)
from app.services.course_service import normalize_course_name
from app.services.user_service import resolve_semester_id


async def list_schedule_slots(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None = None,
) -> list[ScheduleSlot]:
    sem_id = await resolve_semester_id(db, user_id, semester_id)
    result = await db.scalars(
        select(ScheduleSlot)
        .where(ScheduleSlot.user_id == user_id, ScheduleSlot.semester_id == sem_id)
        .order_by(ScheduleSlot.day_of_week.asc(), ScheduleSlot.start_time.asc())
    )
    return list(result.all())


async def sync_schedule_to_attendance(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None = None,
    commit: bool = True,
) -> ScheduleSyncResponse:
    sem_id = await resolve_semester_id(db, user_id, semester_id)

    slots = list(
        (
            await db.scalars(
                select(ScheduleSlot).where(
                    ScheduleSlot.user_id == user_id,
                    ScheduleSlot.semester_id == sem_id,
                )
            )
        ).all()
    )

    if not slots:
        return ScheduleSyncResponse(created_courses=0, updated_courses=0)

    weekly_map: dict[str, dict] = {}
    for slot in slots:
        key = normalize_course_name(slot.course_name)
        if key not in weekly_map:
            weekly_map[key] = {"display_name": slot.course_name.strip(), "total_hours": 0, "slots": []}
        weekly_map[key]["total_hours"] += slot.hours
        weekly_map[key]["slots"].append(slot)

    existing_courses = list(
        (
            await db.scalars(
                select(Course).where(Course.user_id == user_id, Course.semester_id == sem_id)
            )
        ).all()
    )
    course_by_key = {normalize_course_name(c.name): c for c in existing_courses}

    created = 0
    updated = 0

    for key, info in weekly_map.items():
        clamped_hours = max(1, min(40, int(info["total_hours"])))
        course = course_by_key.get(key)
        if course is not None:
            if course.weekly_hours != clamped_hours:
                course.weekly_hours = clamped_hours
                updated += 1
        else:
            course = Course(
                user_id=user_id,
                semester_id=sem_id,
                name=info["display_name"][:150],
                weekly_hours=clamped_hours,
                total_weeks=14,
                required_attendance_pct=Decimal("70.00"),
            )
            db.add(course)
            await db.flush()
            course_by_key[key] = course
            created += 1

        for slot in info["slots"]:
            if slot.course_id != course.id:
                slot.course_id = course.id

    if commit:
        await db.commit()
    else:
        await db.flush()

    return ScheduleSyncResponse(created_courses=created, updated_courses=updated)


async def create_schedule_slot(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: ScheduleSlotCreateRequest,
) -> ScheduleSlot:
    sem_id = await resolve_semester_id(db, user_id, payload.semester_id)

    course_id = payload.course_id
    if course_id is not None:
        owned = await db.scalar(
            select(Course.id).where(Course.id == course_id, Course.user_id == user_id)
        )
        if owned is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bağlanacak ders bulunamadı.")

    slot = ScheduleSlot(
        user_id=user_id,
        semester_id=sem_id,
        course_id=course_id,
        course_name=payload.course_name.strip(),
        day_of_week=payload.day_of_week,
        start_time=payload.start_time,
        end_time=payload.end_time,
        hours=payload.hours,
    )
    db.add(slot)
    await db.flush()

    if payload.sync_to_attendance:
        await sync_schedule_to_attendance(db, user_id, sem_id, commit=False)

    await db.commit()
    await db.refresh(slot)
    return slot


async def bulk_create_schedule_slots(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: ScheduleSlotBulkCreateRequest,
) -> list[ScheduleSlot]:
    sem_id = await resolve_semester_id(db, user_id, payload.semester_id)

    created_slots: list[ScheduleSlot] = []
    for item in payload.items:
        slot = ScheduleSlot(
            user_id=user_id,
            semester_id=sem_id,
            course_name=item.course_name.strip(),
            day_of_week=item.day_of_week,
            start_time=item.start_time,
            end_time=item.end_time,
            hours=item.hours,
        )
        db.add(slot)
        created_slots.append(slot)

    await db.flush()

    if payload.sync_to_attendance:
        await sync_schedule_to_attendance(db, user_id, sem_id, commit=False)

    await db.commit()
    for slot in created_slots:
        await db.refresh(slot)
    return created_slots


async def update_schedule_slot(
    db: AsyncSession,
    user_id: uuid.UUID,
    slot_id: uuid.UUID,
    payload: ScheduleSlotUpdateRequest,
) -> ScheduleSlot:
    slot = await db.scalar(
        select(ScheduleSlot).where(ScheduleSlot.id == slot_id, ScheduleSlot.user_id == user_id)
    )
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Program bloğu bulunamadı.")

    new_start = payload.start_time if payload.start_time is not None else slot.start_time
    new_end = payload.end_time if payload.end_time is not None else slot.end_time
    if new_end <= new_start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Bitiş saati başlangıç saatinden sonra olmalıdır.",
        )

    if payload.course_name is not None:
        slot.course_name = payload.course_name.strip()
    if payload.day_of_week is not None:
        slot.day_of_week = payload.day_of_week
    slot.start_time = new_start
    slot.end_time = new_end
    if payload.hours is not None:
        slot.hours = payload.hours

    await db.commit()
    await db.refresh(slot)
    return slot


async def delete_schedule_slot(
    db: AsyncSession,
    user_id: uuid.UUID,
    slot_id: uuid.UUID,
) -> None:
    slot = await db.scalar(
        select(ScheduleSlot).where(ScheduleSlot.id == slot_id, ScheduleSlot.user_id == user_id)
    )
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Program bloğu bulunamadı.")
    await db.delete(slot)
    await db.commit()


async def list_daily_checkins(
    db: AsyncSession,
    user_id: uuid.UUID,
    checkin_date: date | None = None,
) -> list[DailyCheckin]:
    target_date = checkin_date or date.today()
    result = await db.scalars(
        select(DailyCheckin).where(
            DailyCheckin.user_id == user_id,
            DailyCheckin.checkin_date == target_date,
        )
    )
    return list(result.all())


async def create_daily_checkin(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: DailyCheckinCreateRequest,
) -> DailyCheckin:
    target_date = payload.checkin_date or date.today()

    slot = await db.scalar(
        select(ScheduleSlot).where(
            ScheduleSlot.id == payload.schedule_slot_id,
            ScheduleSlot.user_id == user_id,
        )
    )
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Program bloğu bulunamadı.")

    existing = await db.scalar(
        select(DailyCheckin).where(
            DailyCheckin.user_id == user_id,
            DailyCheckin.schedule_slot_id == slot.id,
            DailyCheckin.checkin_date == target_date,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu ders bloğu için bu tarihte yoklama zaten kaydedilmiş.",
        )

    attendance_log_id: uuid.UUID | None = None

    if payload.status == "absent":
        course: Course | None = None
        if slot.course_id is not None:
            course = await db.scalar(
                select(Course).where(Course.id == slot.course_id, Course.user_id == user_id)
            )
        if course is None:
            await sync_schedule_to_attendance(db, user_id, slot.semester_id, commit=False)
            await db.refresh(slot)
            if slot.course_id is not None:
                course = await db.get(Course, slot.course_id)

        if course is not None:
            log = AttendanceLog(
                user_id=user_id,
                course_id=course.id,
                schedule_slot_id=slot.id,
                occurred_on=target_date,
                hours=slot.hours,
                source="daily_checkin",
                note="Yoklama Bildirimi",
            )
            db.add(log)
            await db.flush()
            attendance_log_id = log.id

    checkin = DailyCheckin(
        user_id=user_id,
        schedule_slot_id=slot.id,
        checkin_date=target_date,
        status=payload.status,
        attendance_log_id=attendance_log_id,
    )
    db.add(checkin)
    await db.commit()
    await db.refresh(checkin)
    return checkin
