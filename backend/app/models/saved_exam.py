import uuid
from decimal import Decimal

from sqlalchemy import CheckConstraint, ForeignKey, Index, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class SavedExam(TimestampMixin, Base):
    __tablename__ = "saved_exams"
    __table_args__ = (
        CheckConstraint("mode IN ('absolute', 'curve')", name="ck_saved_exams_mode"),
        Index("ix_saved_exams_user_semester", "user_id", "semester_id"),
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
    mode: Mapped[str] = mapped_column(String(16), nullable=False, default="absolute")
    midterm_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    midterm_weight: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("40.00"))
    extra_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    extra_weight: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    final_weight: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("60.00"))
    final_cutoff: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("50.00"))
    class_mean: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    class_std_dev: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
