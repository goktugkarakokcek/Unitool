from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.schedule import DailyCheckinCreateRequest, DailyCheckinResponse
from app.services import schedule_service

router = APIRouter(prefix="/checkins", tags=["Daily Check-ins"])


@router.get("", response_model=list[DailyCheckinResponse])
async def list_daily_checkins(
    target_date: date | None = Query(default=None, alias="date"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DailyCheckinResponse]:
    checkins = await schedule_service.list_daily_checkins(db, current_user.id, target_date)
    return [DailyCheckinResponse.model_validate(c) for c in checkins]


@router.post("", response_model=DailyCheckinResponse, status_code=status.HTTP_201_CREATED)
async def create_daily_checkin(
    payload: DailyCheckinCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DailyCheckinResponse:
    checkin = await schedule_service.create_daily_checkin(db, current_user.id, payload)
    return DailyCheckinResponse.model_validate(checkin)
