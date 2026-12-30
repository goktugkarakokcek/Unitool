import uuid
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Index, Numeric, SmallInteger, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.attendance_log import AttendanceLog


class Course(TimestampMixin, Base):
    __tablename__ = "courses"
    __table_args__ = (
        CheckConstraint("weekly_hours >= 1 AND weekly_hours <= 40", name="ck_courses_weekly_hours"),
        CheckConstraint("total_weeks >= 1 AND total_weeks <= 52", name="ck_courses_total_weeks"),
        CheckConstraint(
            "required_attendance_pct > 0 AND required_attendance_pct <= 100",
            name="ck_courses_required_attendance_pct",
        ),
        Index("ix_courses_user_semester", "user_id", "semester_id"),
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
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    weekly_hours: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=3)
    total_weeks: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=14)
    required_attendance_pct: Mapped[Decimal] = mapped_column(
        Numeric(5, 2),
        nullable=False,
        default=Decimal("70.00"),
    )

    attendance_logs: Mapped[list["AttendanceLog"]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
        order_by="desc(AttendanceLog.created_at)",
    )
