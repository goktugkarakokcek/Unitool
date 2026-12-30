import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, utcnow


class GpaSettings(Base):
    __tablename__ = "gpa_settings"
    __table_args__ = (
        CheckConstraint("scale IN ('standard', 'plusminus')", name="ck_gpa_settings_scale"),
        CheckConstraint("prev_credits >= 0 AND prev_credits <= 500", name="ck_gpa_settings_prev_credits"),
        CheckConstraint("prev_gpa >= 0 AND prev_gpa <= 4", name="ck_gpa_settings_prev_gpa"),
        CheckConstraint("target_gpa >= 0 AND target_gpa <= 4", name="ck_gpa_settings_target_gpa"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    scale: Mapped[str] = mapped_column(String(16), nullable=False, default="standard")
    prev_credits: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("0.00"))
    prev_gpa: Mapped[Decimal] = mapped_column(Numeric(3, 2), nullable=False, default=Decimal("0.00"))
    target_gpa: Mapped[Decimal] = mapped_column(Numeric(3, 2), nullable=False, default=Decimal("3.00"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
        nullable=False,
    )


class GpaCourse(TimestampMixin, Base):
    __tablename__ = "gpa_courses"
    __table_args__ = (
        CheckConstraint("credits > 0 AND credits <= 30", name="ck_gpa_courses_credits"),
        CheckConstraint(
            "grade_value IS NULL OR (grade_value >= 0 AND grade_value <= 4)",
            name="ck_gpa_courses_grade_value",
        ),
        Index("ix_gpa_courses_user_semester", "user_id", "semester_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    semester_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("semesters.id", ondelete="CASCADE"),
        nullable=False,
    )
    course_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("courses.id", ondelete="SET NULL"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    credits: Mapped[Decimal] = mapped_column(Numeric(4, 1), nullable=False, default=Decimal("5.0"))
    grade_value: Mapped[Decimal | None] = mapped_column(Numeric(3, 2), nullable=True)
