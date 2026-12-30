import json
import uuid
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from httpx import AsyncClient

from app.core.database import prepare_async_database_connection
from tests.conftest import make_test_token


def test_prepare_async_database_connection_supabase_and_local() -> None:
    # Supabase Transaction Pooler URL with postgresql:// and sslmode=require
    url, args = prepare_async_database_connection(
        "postgresql://postgres.ref:pass%401@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require"
    )
    assert url == "postgresql+asyncpg://postgres.ref:pass%401@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
    assert args == {"ssl": "require", "statement_cache_size": 0}

    # Legacy postgres:// prefix without explicit sslmode on supabase.co
    url2, args2 = prepare_async_database_connection("postgres://u:p@db.demo.supabase.co:5432/postgres")
    assert url2 == "postgresql+asyncpg://u:p@db.demo.supabase.co:5432/postgres"
    assert args2 == {"ssl": "require", "statement_cache_size": 0}

    # Local Docker Postgres keeps default prepared statements & no forced SSL
    url3, args3 = prepare_async_database_connection("postgresql+asyncpg://unitool:pw@postgres:5432/unitool")
    assert url3 == "postgresql+asyncpg://unitool:pw@postgres:5432/unitool"
    assert args3 == {}


@pytest.mark.asyncio
async def test_health_and_auth_guards(client: AsyncClient) -> None:
    health = await client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # Missing Bearer token
    unauth = await client.get("/api/v1/me")
    assert unauth.status_code == 401

    # Expired token
    expired_token = make_test_token(uuid.uuid4(), expired=True)
    expired = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert expired.status_code == 401

    # Invalid signature
    wrong_sig = make_test_token(uuid.uuid4(), secret="completely-wrong-secret-key-32-bytes!!")
    bad_sig = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {wrong_sig}"})
    assert bad_sig.status_code == 401

    # Valid token auto-provisions user & active semester
    uid = uuid.uuid4()
    valid_token = make_test_token(uid, email="ali@itu.edu.tr")
    me = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {valid_token}"})
    assert me.status_code == 200
    data = me.json()
    assert data["id"] == str(uid)
    assert data["email"] == "ali@itu.edu.tr"
    assert data["has_migrated_legacy_data"] is False
    assert data["active_semester"]["is_active"] is True


@pytest.mark.asyncio
async def test_courses_absences_schedule_checkins_gpa_exams_crud(
    client: AsyncClient,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    _, headers = auth_headers

    # 1. Create course + add/decrement/delete absence
    c_resp = await client.post(
        "/api/v1/courses",
        json={"name": "Ayrık Matematik", "weekly_hours": 3, "total_weeks": 14, "required_attendance_pct": 70},
        headers=headers,
    )
    assert c_resp.status_code == 201
    course_id = c_resp.json()["id"]

    add_abs = await client.post(
        f"/api/v1/courses/{course_id}/absences",
        json={"hours": 3, "occurred_on": "2026-12-18"},
        headers=headers,
    )
    assert add_abs.status_code == 201
    assert add_abs.json()["current_absence"] == 3
    log_id = add_abs.json()["absence_logs"][0]["id"]

    dec_abs = await client.post(f"/api/v1/courses/{course_id}/absences/decrement", headers=headers)
    assert dec_abs.status_code == 200
    assert dec_abs.json()["current_absence"] == 2

    del_abs = await client.delete(f"/api/v1/courses/{course_id}/absences/{log_id}", headers=headers)
    assert del_abs.status_code == 200
    assert del_abs.json()["current_absence"] == 0

    # 2. Schedule bulk create + sync + daily checkin (absent creates absence log!)
    bulk_resp = await client.post(
        "/api/v1/schedule/bulk",
        json={
            "items": [
                {
                    "course_name": "Ayrık Matematik",
                    "day_of_week": 1,
                    "start_time": "09:00",
                    "end_time": "11:00",
                    "hours": 2,
                },
                {
                    "course_name": "Ayrık Matematik",
                    "day_of_week": 3,
                    "start_time": "13:00",
                    "end_time": "15:00",
                    "hours": 2,
                },
            ],
            "sync_to_attendance": True,
        },
        headers=headers,
    )
    assert bulk_resp.status_code == 201
    slot_id = bulk_resp.json()[0]["id"]

    # Sync should have updated weekly_hours from 3 to 4 (2 + 2)
    courses_list = (await client.get("/api/v1/courses", headers=headers)).json()
    assert courses_list[0]["weekly_hours"] == 4

    # Answer daily check-in as absent -> creates AttendanceLog(hours=2)
    checkin_resp = await client.post(
        "/api/v1/checkins",
        json={"schedule_slot_id": slot_id, "checkin_date": "2026-12-18", "status": "absent"},
        headers=headers,
    )
    assert checkin_resp.status_code == 201
    assert checkin_resp.json()["attendance_log_id"] is not None

    # Duplicate check-in on same date returns 409
    dup_checkin = await client.post(
        "/api/v1/checkins",
        json={"schedule_slot_id": slot_id, "checkin_date": "2026-12-18", "status": "present"},
        headers=headers,
    )
    assert dup_checkin.status_code == 409

    # Course absence should now be 2
    courses_after = (await client.get("/api/v1/courses", headers=headers)).json()
    assert courses_after[0]["current_absence"] == 2

    # 3. GPA import from attendance & settings update
    imp_gpa = await client.post("/api/v1/gpa/courses/import-from-attendance", headers=headers)
    assert imp_gpa.status_code == 200
    assert imp_gpa.json()["added_count"] == 1

    upd_set = await client.put(
        "/api/v1/gpa/settings",
        json={"scale": "standard", "prev_credits": 30, "prev_gpa": 3.2, "target_gpa": 3.5},
        headers=headers,
    )
    assert upd_set.status_code == 200
    assert upd_set.json()["target_gpa"] == 3.5

    # 4. Saved exam CRUD
    exam_resp = await client.post(
        "/api/v1/exams",
        json={
            "name": "Ayrık Matematik",
            "mode": "absolute",
            "midterm_score": 70,
            "midterm_weight": 40,
            "extra_score": 0,
            "extra_weight": 0,
            "final_weight": 60,
            "final_cutoff": 50,
        },
        headers=headers,
    )
    assert exam_resp.status_code == 201
    exam_id = exam_resp.json()["id"]
    del_exam = await client.delete(f"/api/v1/exams/{exam_id}", headers=headers)
    assert del_exam.status_code == 204


@pytest.mark.asyncio
async def test_gemini_parser_image_pdf_and_rate_limit(
    client: AsyncClient,
    auth_headers: tuple[uuid.UUID, dict[str, str]],
) -> None:
    _, headers = auth_headers

    gemini_payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": json.dumps(
                                [
                                    {
                                        "name": "BIL201 - Veri Yapıları",
                                        "day": 1,
                                        "startTime": "09:00",
                                        "endTime": "10:00",
                                        "hours": 1,
                                    },
                                    {
                                        "name": "BIL201 Veri Yapıları",
                                        "day": 1,
                                        "startTime": "10:00",
                                        "endTime": "12:00",
                                        "hours": 2,
                                    },
                                ]
                            )
                        }
                    ]
                }
            }
        ]
    }
    mock_resp = httpx.Response(200, json=gemini_payload)
    mock_http_client = AsyncMock()
    mock_http_client.post = AsyncMock(return_value=mock_resp)
    mock_http_client.__aenter__ = AsyncMock(return_value=mock_http_client)
    mock_http_client.__aexit__ = AsyncMock(return_value=False)

    with patch("app.services.parser_service.httpx.AsyncClient", return_value=mock_http_client):
        # Unsupported MIME type should return 400
        bad_mime = await client.post(
            "/api/v1/parser/schedule",
            files={"file": ("notes.txt", b"hello", "text/plain")},
            headers=headers,
        )
        assert bad_mime.status_code == 400

        # 1st valid request: JPEG image (note: bad_mime already used 1 slot of rate limiter, so test 2nd valid + 3rd 429)
        resp1 = await client.post(
            "/api/v1/parser/schedule",
            files={"file": ("program.jpg", b"\xff\xd8\xff\xe0fakejpeg", "image/jpeg")},
            headers=headers,
        )
        assert resp1.status_code == 200, resp1.text
        data1 = resp1.json()
        assert data1["model"] == "gemini-2.5-flash-lite"
        assert len(data1["items"]) == 1  # merged same-day duplicates + stripped BIL201!
        assert data1["items"][0]["course_name"] == "Veri Yapıları"
        assert data1["items"][0]["hours"] == 3
        assert data1["items"][0]["start_time"] == "09:00"
        assert data1["items"][0]["end_time"] == "12:00"

        # 3rd request within 1 minute hits per_minute=2 rate limit -> 429
        resp3 = await client.post(
            "/api/v1/parser/schedule",
            files={"file": ("program2.pdf", b"%PDF-1.4 fakepdf", "application/pdf")},
            headers=headers,
        )
        assert resp3.status_code == 429
        assert "retry-after" in resp3.headers

    # Separate user should succeed with PDF file (proving rate limit is per-user!)
    other_uid = uuid.uuid4()
    other_headers = {"Authorization": f"Bearer {make_test_token(other_uid)}"}
    with patch("app.services.parser_service.httpx.AsyncClient", return_value=mock_http_client):
        pdf_resp = await client.post(
            "/api/v1/parser/schedule",
            files={"file": ("program.pdf", b"%PDF-1.4 fakepdf", "application/pdf")},
            headers=other_headers,
        )
        assert pdf_resp.status_code == 200
        assert len(pdf_resp.json()["items"]) == 1
