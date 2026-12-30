import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.schedule import (
    ScheduleSlotBulkCreateRequest,
    ScheduleSlotCreateRequest,
    ScheduleSlotResponse,
    ScheduleSlotUpdateRequest,
    ScheduleSyncResponse,
)
from app.services import schedule_service

router = APIRouter(prefix="/schedule", tags=["Schedule"])


@router.get("", response_model=list[ScheduleSlotResponse])
async def list_schedule_slots(
    semester_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ScheduleSlotResponse]:
    slots = await schedule_service.list_schedule_slots(db, current_user.id, semester_id)
    return [ScheduleSlotResponse.model_validate(s) for s in slots]


@router.post("", response_model=ScheduleSlotResponse, status_code=status.HTTP_201_CREATED)
async def create_schedule_slot(
    payload: ScheduleSlotCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScheduleSlotResponse:
    slot = await schedule_service.create_schedule_slot(db, current_user.id, payload)
    return ScheduleSlotResponse.model_validate(slot)


@router.post("/bulk", response_model=list[ScheduleSlotResponse], status_code=status.HTTP_201_CREATED)
async def bulk_create_schedule_slots(
    payload: ScheduleSlotBulkCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ScheduleSlotResponse]:
    slots = await schedule_service.bulk_create_schedule_slots(db, current_user.id, payload)
    return [ScheduleSlotResponse.model_validate(s) for s in slots]


@router.patch("/{slot_id}", response_model=ScheduleSlotResponse)
async def update_schedule_slot(
    slot_id: uuid.UUID,
    payload: ScheduleSlotUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScheduleSlotResponse:
    slot = await schedule_service.update_schedule_slot(db, current_user.id, slot_id, payload)
    return ScheduleSlotResponse.model_validate(slot)


@router.delete("/{slot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_schedule_slot(
    slot_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await schedule_service.delete_schedule_slot(db, current_user.id, slot_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/sync-to-attendance", response_model=ScheduleSyncResponse)
async def sync_schedule_to_attendance(
    semester_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScheduleSyncResponse:
    return await schedule_service.sync_schedule_to_attendance(db, current_user.id, semester_id)
