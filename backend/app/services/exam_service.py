import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.saved_exam import SavedExam
from app.schemas.exam import SavedExamCreateRequest
from app.services.user_service import resolve_semester_id


async def list_saved_exams(
    db: AsyncSession,
    user_id: uuid.UUID,
    semester_id: uuid.UUID | None = None,
) -> list[SavedExam]:
    sem_id = await resolve_semester_id(db, user_id, semester_id)
    result = await db.scalars(
        select(SavedExam)
        .where(SavedExam.user_id == user_id, SavedExam.semester_id == sem_id)
        .order_by(SavedExam.created_at.desc())
    )
    return list(result.all())


async def create_saved_exam(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: SavedExamCreateRequest,
) -> SavedExam:
    sem_id = await resolve_semester_id(db, user_id, payload.semester_id)
    exam = SavedExam(
        user_id=user_id,
        semester_id=sem_id,
        course_id=payload.course_id,
        name=payload.name.strip(),
        mode=payload.mode,
        midterm_score=payload.midterm_score,
        midterm_weight=payload.midterm_weight,
        extra_score=payload.extra_score,
        extra_weight=payload.extra_weight,
        final_weight=payload.final_weight,
        final_cutoff=payload.final_cutoff,
        class_mean=payload.class_mean,
        class_std_dev=payload.class_std_dev,
    )
    db.add(exam)
    await db.commit()
    await db.refresh(exam)
    return exam


async def delete_saved_exam(
    db: AsyncSession,
    user_id: uuid.UUID,
    exam_id: uuid.UUID,
) -> None:
    exam = await db.scalar(
        select(SavedExam).where(SavedExam.id == exam_id, SavedExam.user_id == user_id)
    )
    if exam is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sınav kaydı bulunamadı.")
    await db.delete(exam)
    await db.commit()
