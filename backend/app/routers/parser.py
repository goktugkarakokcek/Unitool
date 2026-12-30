from fastapi import APIRouter, Depends, File, UploadFile

from app.core.config import Settings, get_settings
from app.core.rate_limit import parser_rate_limiter
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.parser import ScheduleParseResponse
from app.services.parser_service import parse_schedule_file

router = APIRouter(prefix="/parser", tags=["Schedule Parser (Gemini OCR/PDF)"])


@router.post("/schedule", response_model=ScheduleParseResponse)
async def parse_schedule(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> ScheduleParseResponse:
    parser_rate_limiter.check_and_record(
        user_id=current_user.id,
        per_minute=settings.parser_rate_limit_per_minute,
        per_day=settings.parser_rate_limit_per_day,
    )
    content = await file.read()
    mime_type = file.content_type or "image/jpeg"
    return await parse_schedule_file(content, mime_type, settings)
