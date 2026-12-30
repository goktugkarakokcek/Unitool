from pydantic import BaseModel, Field


class ParsedScheduleItem(BaseModel):
    course_name: str
    day_of_week: int = Field(ge=0, le=6)
    start_time: str
    end_time: str
    hours: int = Field(ge=1, le=12)


class ScheduleParseResponse(BaseModel):
    items: list[ParsedScheduleItem]
    model: str
