"""Initial UniTool PostgreSQL schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-18 15:20:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("has_migrated_legacy_data", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("legacy_migrated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=False)

    op.create_table(
        "semesters",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_semesters_user_id", "semesters", ["user_id"], unique=False)
    op.create_index(
        "uq_semesters_one_active_per_user",
        "semesters",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("is_active = true"),
        sqlite_where=sa.text("is_active = 1"),
    )

    op.create_table(
        "courses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("weekly_hours", sa.SmallInteger(), nullable=False),
        sa.Column("total_weeks", sa.SmallInteger(), nullable=False),
        sa.Column("required_attendance_pct", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("weekly_hours >= 1 AND weekly_hours <= 40", name="ck_courses_weekly_hours"),
        sa.CheckConstraint("total_weeks >= 1 AND total_weeks <= 52", name="ck_courses_total_weeks"),
        sa.CheckConstraint(
            "required_attendance_pct > 0 AND required_attendance_pct <= 100",
            name="ck_courses_required_attendance_pct",
        ),
        sa.ForeignKeyConstraint(["semester_id"], ["semesters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_courses_user_semester", "courses", ["user_id", "semester_id"], unique=False)

    op.create_table(
        "schedule_slots",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("course_id", sa.Uuid(), nullable=True),
        sa.Column("course_name", sa.String(length=150), nullable=False),
        sa.Column("day_of_week", sa.SmallInteger(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("hours", sa.SmallInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("day_of_week >= 0 AND day_of_week <= 6", name="ck_schedule_day_of_week"),
        sa.CheckConstraint("hours >= 1 AND hours <= 12", name="ck_schedule_hours"),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["semester_id"], ["semesters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_schedule_slots_user_sem_day", "schedule_slots", ["user_id", "semester_id", "day_of_week"], unique=False)

    op.create_table(
        "attendance_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("course_id", sa.Uuid(), nullable=False),
        sa.Column("schedule_slot_id", sa.Uuid(), nullable=True),
        sa.Column("occurred_on", sa.Date(), nullable=True),
        sa.Column("date_label", sa.String(length=64), nullable=True),
        sa.Column("hours", sa.SmallInteger(), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("hours >= 1 AND hours <= 40", name="ck_attendance_logs_hours"),
        sa.CheckConstraint("source IN ('manual', 'daily_checkin', 'legacy')", name="ck_attendance_logs_source"),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["schedule_slot_id"], ["schedule_slots.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_attendance_logs_course_occurred", "attendance_logs", ["course_id", "occurred_on"], unique=False)
    op.create_index("ix_attendance_logs_user", "attendance_logs", ["user_id"], unique=False)

    op.create_table(
        "daily_checkins",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("schedule_slot_id", sa.Uuid(), nullable=False),
        sa.Column("checkin_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("attendance_log_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("status IN ('present', 'absent')", name="ck_daily_checkins_status"),
        sa.ForeignKeyConstraint(["attendance_log_id"], ["attendance_logs.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["schedule_slot_id"], ["schedule_slots.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "schedule_slot_id", "checkin_date", name="uq_daily_checkins_user_slot_date"),
    )
    op.create_index("ix_daily_checkins_user_date", "daily_checkins", ["user_id", "checkin_date"], unique=False)

    op.create_table(
        "gpa_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("scale", sa.String(length=16), nullable=False),
        sa.Column("prev_credits", sa.Numeric(precision=6, scale=2), nullable=False),
        sa.Column("prev_gpa", sa.Numeric(precision=3, scale=2), nullable=False),
        sa.Column("target_gpa", sa.Numeric(precision=3, scale=2), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("scale IN ('standard', 'plusminus')", name="ck_gpa_settings_scale"),
        sa.CheckConstraint("prev_credits >= 0 AND prev_credits <= 500", name="ck_gpa_settings_prev_credits"),
        sa.CheckConstraint("prev_gpa >= 0 AND prev_gpa <= 4", name="ck_gpa_settings_prev_gpa"),
        sa.CheckConstraint("target_gpa >= 0 AND target_gpa <= 4", name="ck_gpa_settings_target_gpa"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )

    op.create_table(
        "gpa_courses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("course_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("credits", sa.Numeric(precision=4, scale=1), nullable=False),
        sa.Column("grade_value", sa.Numeric(precision=3, scale=2), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("credits > 0 AND credits <= 30", name="ck_gpa_courses_credits"),
        sa.CheckConstraint(
            "grade_value IS NULL OR (grade_value >= 0 AND grade_value <= 4)",
            name="ck_gpa_courses_grade_value",
        ),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["semester_id"], ["semesters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_gpa_courses_user_semester", "gpa_courses", ["user_id", "semester_id"], unique=False)

    op.create_table(
        "saved_exams",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("course_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("midterm_score", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("midterm_weight", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("extra_score", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("extra_weight", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("final_weight", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("final_cutoff", sa.Numeric(precision=5, scale=2), nullable=False),
        sa.Column("class_mean", sa.Numeric(precision=5, scale=2), nullable=True),
        sa.Column("class_std_dev", sa.Numeric(precision=5, scale=2), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("mode IN ('absolute', 'curve')", name="ck_saved_exams_mode"),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["semester_id"], ["semesters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_saved_exams_user_semester", "saved_exams", ["user_id", "semester_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_saved_exams_user_semester", table_name="saved_exams")
    op.drop_table("saved_exams")
    op.drop_index("ix_gpa_courses_user_semester", table_name="gpa_courses")
    op.drop_table("gpa_courses")
    op.drop_table("gpa_settings")
    op.drop_index("ix_daily_checkins_user_date", table_name="daily_checkins")
    op.drop_table("daily_checkins")
    op.drop_index("ix_attendance_logs_user", table_name="attendance_logs")
    op.drop_index("ix_attendance_logs_course_occurred", table_name="attendance_logs")
    op.drop_table("attendance_logs")
    op.drop_index("ix_schedule_slots_user_sem_day", table_name="schedule_slots")
    op.drop_table("schedule_slots")
    op.drop_index("ix_courses_user_semester", table_name="courses")
    op.drop_table("courses")
    op.drop_index("uq_semesters_one_active_per_user", table_name="semesters")
    op.drop_index("ix_semesters_user_id", table_name="semesters")
    op.drop_table("semesters")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
