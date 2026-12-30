from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.migration import LegacyMigrationImportRequest, LegacyMigrationImportResponse
from app.services.migration_service import import_legacy_data

router = APIRouter(prefix="/migration", tags=["Legacy Migration"])


@router.post("/import", response_model=LegacyMigrationImportResponse)
async def import_legacy_localstorage(
    payload: LegacyMigrationImportRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LegacyMigrationImportResponse:
    return await import_legacy_data(db, current_user.id, payload)
