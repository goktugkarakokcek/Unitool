from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.user import SemesterResponse, UserProfileResponse
from app.services.user_service import get_active_semester

router = APIRouter(tags=["Users"])


@router.get("/me", response_model=UserProfileResponse)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserProfileResponse:
    active_semester = await get_active_semester(db, current_user.id)
    return UserProfileResponse(
        id=current_user.id,
        email=current_user.email,
        has_migrated_legacy_data=current_user.has_migrated_legacy_data,
        legacy_migrated_at=current_user.legacy_migrated_at,
        active_semester=SemesterResponse.model_validate(active_semester),
    )
