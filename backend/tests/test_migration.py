import uuid
from datetime import date, time
from unittest.mock import patch

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.attendance_log import AttendanceLog
from app.models.course import Course
from app.models.daily_checkin import DailyCheckin
from app.models.gpa import GpaCourse, GpaSettings
from app.models.saved_exam import SavedExam
from app.models.schedule_slot import ScheduleSlot
from app.models.user import User


@pytest.mark.asyncio
async def test_migration_full_healthy_payload_no_double_counting(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    user_id, headers = auth_headers

    payload = {
        "courses": [
            {
                "id": 1734500000123.45,
                "name": "Makine Öğrenmesi",
                "weeklyHours": 3,
                "totalWeeks": 14,
                "reqAttendance": 70,
                "currentAbsence": 5,
                "absenceHistory": [
                    {"id": "abs_1", "date": "18 Ara 2026", "hours": 3},
                    {
                        "id": "checkin_1734500000",
                        "date": "2026-12-11",
                        "hours": 2,
                        "source": "Yoklama Bildirimi",
                    },
                ],
            },
            {
                "id": 1734500000999,
                "name": "Veri Yapıları",
                "weeklyHours": 4,
                "totalWeeks": 14,
                "reqAttendance": 80,
                "currentAbsence": 0,
                "absenceHistory": [],
            },
        ],
        "scheduleItems": [
            {
                "id": 1734500001111.75,
                "name": "Makine Öğrenmesi",
                "day": 1,
                "startTime": "09:00",
                "endTime": "12:00",
                "hours": 3,
            },
            {
                "id": 1734500002222,
                "name": "Veri Yapıları",
                "day": 3,
                "startTime": "13:00",
                "endTime": "17:00",
                "hours": 4,
            },
        ],
        "attendanceLogs": {
            "2026-12-11_1734500001111.75": "absent",
            "2026-12-16_1734500002222": "present",
        },
        "gpaSettings": {
            "scale": "plusminus",
            "prevCredits": 60,
            "prevGpa": 3.15,
            "targetGpa": 3.40,
        },
        "gpaCourses": [
            {"id": 1, "name": "Makine Öğrenmesi", "credits": 5, "grade": "3.7"},
            {"id": 2, "name": "Veri Yapıları", "credits": 6, "grade": "TARGET"},
        ],
        "savedExams": [
            {
                "id": 1734500003333,
                "name": "Veri Yapıları",
                "mode": "curve",
                "mScore": 72,
                "mWeight": 40,
                "eScore": 90,
                "eWeight": 10,
                "fWeight": 50,
                "fCutoff": 50,
                "currentPoints": "37.8",
                "ccFinal": 45,
            }
        ],
    }

    resp = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["status"] == "migrated"
    assert body["imported_courses"] == 2
    assert body["imported_absence_logs"] == 2  # CRITICAL: NO extra log created from unitool_att_logs 'absent'!
    assert body["reconciled_legacy_hours"] == 0
    assert body["imported_schedule_slots"] == 2
    assert body["imported_daily_checkins"] == 2
    assert body["imported_gpa_courses"] == 2
    assert body["imported_saved_exams"] == 1
    assert body["warnings"] == []

    # Verify absence count via API: MUST be exactly 5 (3 + 2), NOT 8 (no double-counting!)
    courses_resp = await client.get("/api/v1/courses", headers=headers)
    assert courses_resp.status_code == 200
    courses_by_name = {c["name"]: c for c in courses_resp.json()}
    ml_course = courses_by_name["Makine Öğrenmesi"]
    assert ml_course["current_absence"] == 5
    assert len(ml_course["absence_logs"]) == 2
    dates = {log["occurred_on"] for log in ml_course["absence_logs"]}
    assert dates == {"2026-12-18", "2026-12-11"}

    # Verify daily_checkins exist and have attendance_log_id = None
    checkins = list((await db_session.scalars(select(DailyCheckin).where(DailyCheckin.user_id == user_id))).all())
    assert len(checkins) == 2
    assert all(c.attendance_log_id is None for c in checkins)

    # Verify GPA & Exam persistence
    gpa_settings = await db_session.scalar(select(GpaSettings).where(GpaSettings.user_id == user_id))
    assert gpa_settings is not None
    assert gpa_settings.scale == "plusminus"
    assert float(gpa_settings.prev_credits) == 60.0
    assert float(gpa_settings.target_gpa) == 3.4

    gpa_courses = list((await db_session.scalars(select(GpaCourse).where(GpaCourse.user_id == user_id))).all())
    assert len(gpa_courses) == 2
    by_name_gpa = {g.name: g for g in gpa_courses}
    assert float(by_name_gpa["Makine Öğrenmesi"].grade_value) == 3.7
    assert by_name_gpa["Veri Yapıları"].grade_value is None

    exams = list((await db_session.scalars(select(SavedExam).where(SavedExam.user_id == user_id))).all())
    assert len(exams) == 1
    assert exams[0].mode == "curve"

    # Verify user flag
    user = await db_session.get(User, user_id)
    assert user is not None and user.has_migrated_legacy_data is True


@pytest.mark.asyncio
async def test_migration_undated_legacy_reconciliation(
    client: AsyncClient,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    _, headers = auth_headers

    payload = {
        "courses": [
            {
                "id": 1001,
                "name": "Algoritmalar",
                "weeklyHours": 3,
                "totalWeeks": 14,
                "reqAttendance": 70,
                "currentAbsence": 7,
                # Pre-v4.4: absenceHistory completely missing!
            },
            {
                "id": 1002,
                "name": "İşletim Sistemleri",
                "weeklyHours": 3,
                "totalWeeks": 14,
                "reqAttendance": 70,
                "currentAbsence": 6,
                "absenceHistory": [
                    {"id": "abs_1", "date": "10 Eki 2026", "hours": 2},
                ],
            },
        ]
    }

    resp = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["imported_courses"] == 2
    assert body["reconciled_legacy_hours"] == 11  # 7 + (6 - 2)
    assert body["imported_absence_logs"] == 3  # 1 legacy(7) + 1 dated(2) + 1 legacy(4)

    courses_resp = await client.get("/api/v1/courses", headers=headers)
    by_name = {c["name"]: c for c in courses_resp.json()}

    alg = by_name["Algoritmalar"]
    assert alg["current_absence"] == 7
    assert len(alg["absence_logs"]) == 1
    assert alg["absence_logs"][0]["source"] == "legacy"
    assert alg["absence_logs"][0]["occurred_on"] is None
    assert alg["absence_logs"][0]["date_label"] == "Güncelleme Öncesi"

    os_course = by_name["İşletim Sistemleri"]
    assert os_course["current_absence"] == 6
    assert len(os_course["absence_logs"]) == 2


@pytest.mark.asyncio
async def test_migration_corrupted_and_malformed_legacy_data_with_time_normalization(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    user_id, headers = auth_headers

    payload = {
        "courses": [
            {
                "id": None,
                "name": "   ",
                "weeklyHours": "invalid",
                "totalWeeks": 999,
                "reqAttendance": -10,
                "currentAbsence": 4,
                "absenceHistory": [
                    "not-a-dict",
                    {"id": "bad1", "date": "Güncelleme Öncesi", "hours": -3},
                    {"id": "bad2", "date": "Bilinmeyen Tarih", "hours": 2},
                ],
            }
        ],
        "scheduleItems": [
            {
                "id": "slot-reversed",
                "name": "Fizik",
                "day": 2,
                "startTime": "14:00",
                "endTime": "12:00",  # end_time < start_time!
                "hours": 2,
            },
            {
                "id": "slot-equal",
                "name": "Matematik",
                "day": 99,  # invalid day!
                "startTime": "09:00",
                "endTime": "09:00",  # end_time == start_time!
                "hours": 3,
            },
            {
                "id": "slot-midnight-overflow",
                "name": "Gece Lab",
                "day": 5,
                "startTime": "23:00",
                "endTime": "01:00",  # wraps past midnight!
                "hours": 3,
            },
            {
                "id": "slot-bad-start",
                "name": "Kimya",
                "day": 4,
                "startTime": "bozuk",
                "endTime": None,
                "hours": 2,
            },
        ],
        "attendanceLogs": {
            "2026-12-18_slot-reversed": "present",
            "2026-12-18_deleted-orphan-slot": "absent",
            "bad-key-no-underscore": "present",
            "2026-12-18_slot-equal": "maybe",
        },
        "gpaSettings": {
            "scale": "unknown_scale",
            "prevCredits": "abc",
            "prevGpa": 9.5,
            "targetGpa": -1,
        },
        "gpaCourses": [
            {"name": "Fizik", "credits": 0, "grade": "INVALID_GRADE"},
            {"name": "Matematik", "credits": 6, "grade": "BA"},
        ],
        "savedExams": [
            {"name": "", "mode": "weird", "mScore": 150, "mWeight": 40, "fWeight": 60, "fCutoff": 50}
        ],
    }

    resp = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["imported_courses"] == 1
    assert body["reconciled_legacy_hours"] == 2  # currentAbsence(4) - valid history(2)
    assert body["imported_schedule_slots"] == 4
    assert body["imported_daily_checkins"] == 1  # only valid matched slot-reversed
    assert body["imported_gpa_courses"] == 2
    assert body["imported_saved_exams"] == 1
    assert len(body["warnings"]) >= 6

    # Verify normalized schedule times in DB
    slots = list((await db_session.scalars(select(ScheduleSlot).where(ScheduleSlot.user_id == user_id))).all())
    slot_map = {s.course_name: s for s in slots}
    assert slot_map["Fizik"].start_time == time(14, 0)
    assert slot_map["Fizik"].end_time == time(16, 0)

    assert slot_map["Matematik"].start_time == time(9, 0)
    assert slot_map["Matematik"].end_time == time(12, 0)
    assert slot_map["Matematik"].day_of_week == 6  # clamped from 99 -> 6

    assert slot_map["Gece Lab"].start_time == time(23, 0)
    assert slot_map["Gece Lab"].end_time == time(23, 59)

    assert slot_map["Kimya"].start_time == time(9, 0)
    assert slot_map["Kimya"].end_time == time(11, 0)

    # Verify letter grade BA parsed to 3.50 and invalid grade became TARGET (None)
    gpa_courses = list((await db_session.scalars(select(GpaCourse).where(GpaCourse.user_id == user_id))).all())
    gpa_map = {g.name: g for g in gpa_courses}
    assert gpa_map["Fizik"].grade_value is None
    assert float(gpa_map["Matematik"].grade_value) == 3.5


@pytest.mark.asyncio
async def test_migration_idempotency_returns_409_conflict(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    user_id, headers = auth_headers

    payload = {
        "courses": [{"id": 1, "name": "Lineer Cebir", "weeklyHours": 3, "totalWeeks": 14, "reqAttendance": 70}]
    }

    first = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert first.status_code == 200

    second = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert second.status_code == 409
    detail = second.json()["detail"]
    assert detail["code"] == "ALREADY_MIGRATED"
    assert detail["migrated_at"] is not None

    # Ensure no duplicate courses were written
    course_count = await db_session.scalar(
        select(func.count(Course.id)).where(Course.user_id == user_id)
    )
    assert course_count == 1


@pytest.mark.asyncio
async def test_migration_atomic_rollback_on_mid_transaction_error(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    user_id, headers = auth_headers

    payload = {
        "courses": [
            {"id": 1, "name": "Veritabanı Sistemleri", "weeklyHours": 3, "totalWeeks": 14, "reqAttendance": 70}
        ],
        "scheduleItems": [
            {"id": 10, "name": "Veritabanı Sistemleri", "day": 1, "startTime": "10:00", "endTime": "13:00", "hours": 3}
        ],
        "gpaCourses": [{"name": "Veritabanı Sistemleri", "credits": 5, "grade": "4.0"}],
    }

    # Trigger an unexpected error mid-migration during GPA grade parsing
    with patch(
        "app.services.migration_service._parse_gpa_grade",
        side_effect=RuntimeError("Simulated mid-transaction crash"),
    ):
        with pytest.raises(RuntimeError, match="Simulated mid-transaction crash"):
            await client.post("/api/v1/migration/import", json=payload, headers=headers)

    # DB must have rolled back completely: 0 courses, 0 slots, has_migrated_legacy_data == False
    course_count = await db_session.scalar(select(func.count(Course.id)).where(Course.user_id == user_id))
    slot_count = await db_session.scalar(select(func.count(ScheduleSlot.id)).where(ScheduleSlot.user_id == user_id))
    user = await db_session.get(User, user_id)

    assert course_count == 0
    assert slot_count == 0
    assert user is not None and user.has_migrated_legacy_data is False

    # Retry after rollback must succeed cleanly!
    retry = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert retry.status_code == 200
    assert retry.json()["imported_courses"] == 1


@pytest.mark.asyncio
async def test_migration_handles_null_top_level_fields(
    client: AsyncClient,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    _, headers = auth_headers
    payload = {
        "courses": None,
        "scheduleItems": None,
        "attendanceLogs": None,
        "gpaCourses": None,
        "gpaSettings": "corrupted",
        "savedExams": None,
    }
    resp = await client.post("/api/v1/migration/import", json=payload, headers=headers)
    assert resp.status_code == 200
    assert resp.json()["imported_courses"] == 0
