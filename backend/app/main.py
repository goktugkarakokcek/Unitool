from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import (
    checkins,
    courses,
    exams,
    gpa,
    health,
    me,
    migration,
    parser,
    schedule,
    semesters,
)


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url="/redoc" if settings.app_env != "production" else None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api_prefix = "/api/v1"
    app.include_router(health.router, prefix=api_prefix)
    app.include_router(me.router, prefix=api_prefix)
    app.include_router(semesters.router, prefix=api_prefix)
    app.include_router(courses.router, prefix=api_prefix)
    app.include_router(schedule.router, prefix=api_prefix)
    app.include_router(checkins.router, prefix=api_prefix)
    app.include_router(gpa.router, prefix=api_prefix)
    app.include_router(exams.router, prefix=api_prefix)
    app.include_router(parser.router, prefix=api_prefix)
    app.include_router(migration.router, prefix=api_prefix)

    return app


app = create_app()
