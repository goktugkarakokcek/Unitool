import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.exam import SavedExamCreateRequest, SavedExamResponse
from app.services import exam_service

router = APIRouter(prefix="/exams", tags=["Saved Exams"])


@router.get("", response_model=list[SavedExamResponse])
async def list_saved_exams(
    semester_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SavedExamResponse]:
    exams = await exam_service.list_saved_exams(db, current_user.id, semester_id)
    return [SavedExamResponse.model_validate(e) for e in exams]


@router.post("", response_model=SavedExamResponse, status_code=status.HTTP_201_CREATED)
async def create_saved_exam(
    payload: SavedExamCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SavedExamResponse:
    exam = await exam_service.create_saved_exam(db, current_user.id, payload)
    return SavedExamResponse.model_validate(exam)


@router.delete("/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_saved_exam(
    exam_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await exam_service.delete_saved_exam(db, current_user.id, exam_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
