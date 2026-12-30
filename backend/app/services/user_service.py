import uuid

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.gpa import GpaSettings
from app.models.semester import Semester
from app.models.user import User

DEFAULT_SEMESTER_NAME = "Aktif Dönem"


async def ensure_user_initialized(
    db: AsyncSession,
    user_id: uuid.UUID,
    email: str | None = None,
) -> User:
    user = await db.get(User, user_id)
    created_or_updated = False

    if user is None:
        user = User(id=user_id, email=email)
        db.add(user)
        created_or_updated = True
    elif email and user.email != email:
        user.email = email
        created_or_updated = True

    if created_or_updated:
        try:
            await db.flush()
        except IntegrityError:
            await db.rollback()
            user = await db.get(User, user_id)
            if user is None:
                raise

    active_sem = await db.scalar(
        select(Semester).where(Semester.user_id == user_id, Semester.is_active.is_(True))
    )
    if active_sem is None:
        any_sem = await db.scalar(
            select(Semester).where(Semester.user_id == user_id).order_by(Semester.created_at.asc())
        )
        if any_sem is not None:
            any_sem.is_active = True
            created_or_updated = True
        else:
            db.add(Semester(user_id=user_id, name=DEFAULT_SEMESTER_NAME, is_active=True))
            created_or_updated = True

    gpa_settings = await db.scalar(select(GpaSettings).where(GpaSettings.user_id == user_id))
    if gpa_settings is None:
        db.add(GpaSettings(user_id=user_id))
        created_or_updated = True

    if created_or_updated:
        await db.commit()
        await db.refresh(user)

    return user


async def get_active_semester(db: AsyncSession, user_id: uuid.UUID) -> Semester:
    semester = await db.scalar(
        select(Semester).where(Semester.user_id == user_id, Semester.is_active.is_(True))
    )
    if semester is None:
        semester = Semester(user_id=user_id, name=DEFAULT_SEMESTER_NAME, is_active=True)
        db.add(semester)
        await db.commit()
        await db.refresh(semester)
    return semester


async def resolve_semester_id(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None,
) -> uuid.UUID:
    if semester_id is None:
        active = await get_active_semester(db, user_id)
        return active.id

    semester = await db.scalar(
        select(Semester).where(Semester.id == semester_id, Semester.user_id == user_id)
    )
    if semester is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dönem bulunamadı.")
    return semester.id


async def list_semesters(db: AsyncSession, user_id: uuid.UUID) -> list[Semester]:
    result = await db.scalars(
        select(Semester).where(Semester.user_id == user_id).order_by(Semester.created_at.desc())
    )
    return list(result.all())


async def create_semester(
    db: AsyncSession,
    user_id: uuid.UUID,
    name: str,
    is_active: bool = False,
) -> Semester:
    cleaned_name = name.strip()
    if not cleaned_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dönem adı boş olamaz.")

    if is_active:
        await db.execute(
            update(Semester)
            .where(Semester.user_id == user_id, Semester.is_active.is_(True))
            .values(is_active=False)
        )
        await db.flush()

    semester = Semester(user_id=user_id, name=cleaned_name[:100], is_active=is_active)
    db.add(semester)
    await db.commit()
    await db.refresh(semester)
    return semester


async def activate_semester(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID,
) -> Semester:
    target = await db.scalar(
        select(Semester).where(Semester.id == semester_id, Semester.user_id == user_id)
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dönem bulunamadı.")

    await db.execute(
        update(Semester)
        .where(Semester.user_id == user_id, Semester.is_active.is_(True))
        .values(is_active=False)
    )
    await db.flush()

    target.is_active = True
    await db.commit()
    await db.refresh(target)
    return target
