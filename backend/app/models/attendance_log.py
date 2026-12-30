import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, SmallInteger, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, utcnow

if TYPE_CHECKING:
    from app.models.course import Course


class AttendanceLog(Base):
    __tablename__ = "attendance_logs"
    __table_args__ = (
        CheckConstraint("hours >= 1 AND hours <= 40", name="ck_attendance_logs_hours"),
        CheckConstraint("source IN ('manual', 'daily_checkin', 'legacy')", name="ck_attendance_logs_source"),
        Index("ix_attendance_logs_course_occurred", "course_id", "occurred_on"),
        Index("ix_attendance_logs_user", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    course_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("courses.id", ondelete="CASCADE"),
        nullable=False,
    )
    schedule_slot_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("schedule_slots.id", ondelete="SET NULL"),
        nullable=True,
    )
    occurred_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    date_label: Mapped[str | None] = mapped_column(String(64), nullable=True)
    hours: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        server_default=func.now(),
        nullable=False,
    )

    course: Mapped["Course"] = relationship(back_populates="attendance_logs")
