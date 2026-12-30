import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.user import SemesterCreateRequest, SemesterResponse
from app.services import user_service

router = APIRouter(prefix="/semesters", tags=["Semesters"])


@router.get("", response_model=list[SemesterResponse])
async def list_semesters(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SemesterResponse]:
    semesters = await user_service.list_semesters(db, current_user.id)
    return [SemesterResponse.model_validate(s) for s in semesters]


@router.post("", response_model=SemesterResponse, status_code=status.HTTP_201_CREATED)
async def create_semester(
    payload: SemesterCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SemesterResponse:
    semester = await user_service.create_semester(db, current_user.id, payload.name, payload.is_active)
    return SemesterResponse.model_validate(semester)


@router.patch("/{semester_id}/activate", response_model=SemesterResponse)
async def activate_semester(
    semester_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SemesterResponse:
    semester = await user_service.activate_semester(db, current_user.id, semester_id)
    return SemesterResponse.model_validate(semester)
