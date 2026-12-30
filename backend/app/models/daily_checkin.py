import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, utcnow


class DailyCheckin(Base):
    __tablename__ = "daily_checkins"
    __table_args__ = (
        CheckConstraint("status IN ('present', 'absent')", name="ck_daily_checkins_status"),
        UniqueConstraint("user_id", "schedule_slot_id", "checkin_date", name="uq_daily_checkins_user_slot_date"),
        Index("ix_daily_checkins_user_date", "user_id", "checkin_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    schedule_slot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("schedule_slots.id", ondelete="CASCADE"),
        nullable=False,
    )
    checkin_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    attendance_log_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("attendance_logs.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        server_default=func.now(),
        nullable=False,
    )
