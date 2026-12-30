import re
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.attendance_log import AttendanceLog
from app.models.base import utcnow
from app.models.course import Course
from app.models.daily_checkin import DailyCheckin
from app.models.gpa import GpaCourse, GpaSettings
from app.models.saved_exam import SavedExam
from app.models.schedule_slot import ScheduleSlot
from app.models.semester import Semester
from app.models.user import User
from app.schemas.migration import LegacyMigrationImportRequest, LegacyMigrationImportResponse
from app.services.course_service import normalize_course_name
from app.services.user_service import DEFAULT_SEMESTER_NAME

TR_MONTH_MAP: dict[str, int] = {
    "oca": 1, "ocak": 1,
    "şub": 2, "sub": 2, "şubat": 2, "subat": 2,
    "mar": 3, "mart": 3,
    "nis": 4, "nisan": 4,
    "may": 5, "mayıs": 5, "mayis": 5,
    "haz": 6, "haziran": 6,
    "tem": 7, "temmuz": 7,
    "ağu": 8, "agu": 8, "ağustos": 8, "agustos": 8,
    "eyl": 9, "eylül": 9, "eylul": 9,
    "eki": 10, "ekim": 10,
    "kas": 11, "kasım": 11, "kasim": 11,
    "ara": 12, "aralık": 12, "aralik": 12,
}

LETTER_TO_GPA: dict[str, Decimal] = {
    "AA": Decimal("4.00"),
    "A": Decimal("4.00"),
    "A-": Decimal("3.70"),
    "BA": Decimal("3.50"),
    "B+": Decimal("3.30"),
    "BB": Decimal("3.00"),
    "B": Decimal("3.00"),
    "B-": Decimal("2.70"),
    "CB": Decimal("2.50"),
    "C+": Decimal("2.30"),
    "CC": Decimal("2.00"),
    "C": Decimal("2.00"),
    "C-": Decimal("1.70"),
    "DC": Decimal("1.50"),
    "D+": Decimal("1.30"),
    "DD": Decimal("1.00"),
    "D": Decimal("1.00"),
    "FD": Decimal("0.50"),
    "FF": Decimal("0.00"),
    "F": Decimal("0.00"),
}

ISO_DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
TR_DATE_RE = re.compile(r"^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(\d{4})$")
HHMM_RE = re.compile(r"^(\d{1,2})[:.](\d{2})(?::\d{2})?$")


def _safe_int(value: Any, default: int, min_val: int, max_val: int) -> int:
    try:
        num = int(round(float(value)))
    except (ValueError, TypeError):
        return default
    return max(min_val, min(max_val, num))


def _safe_decimal(
    value: Any,
    default: Decimal,
    min_val: Decimal,
    max_val: Decimal,
    quantize_exp: str = "0.01",
) -> Decimal:
    try:
        dec = Decimal(str(value).strip().replace(",", "."))
        if dec.is_nan() or dec.is_infinite():
            return default
    except (InvalidOperation, ValueError, TypeError, AttributeError):
        return default
    dec = max(min_val, min(max_val, dec))
    return dec.quantize(Decimal(quantize_exp))


def _safe_name(value: Any, default: str) -> str:
    if value is None:
        return default
    cleaned = str(value).strip()
    return cleaned[:150] if cleaned else default


def _parse_legacy_date(raw: Any) -> tuple[date | None, str | None]:
    if raw is None:
        return None, "Güncelleme Öncesi"
    text = str(raw).strip()
    if not text:
        return None, "Güncelleme Öncesi"

    iso_m = ISO_DATE_RE.match(text)
    if iso_m:
        try:
            return date(int(iso_m.group(1)), int(iso_m.group(2)), int(iso_m.group(3))), None
        except ValueError:
            return None, text[:64]

    tr_m = TR_DATE_RE.match(text)
    if tr_m:
        day_num = int(tr_m.group(1))
        month_key = tr_m.group(2).replace("İ", "i").replace("I", "ı").lower()
        year_num = int(tr_m.group(3))
        month_num = TR_MONTH_MAP.get(month_key)
        if month_num is not None:
            try:
                return date(year_num, month_num, day_num), None
            except ValueError:
                return None, text[:64]

    return None, text[:64]


def _parse_hhmm(raw: Any) -> time | None:
    if raw is None:
        return None
    text = str(raw).strip()
    match = HHMM_RE.match(text)
    if not match:
        return None
    hour, minute = int(match.group(1)), int(match.group(2))
    if 0 <= hour <= 23 and 0 <= minute <= 59:
        return time(hour=hour, minute=minute)
    return None


def _normalize_schedule_times(
    course_name: str,
    start_raw: Any,
    end_raw: Any,
    hours: int,
    warnings: list[str],
) -> tuple[time, time]:
    start_t = _parse_hhmm(start_raw)
    if start_t is None:
        start_t = time(9, 0)
        warnings.append(
            f"Program '{course_name}': geçersiz başlangıç saati ({start_raw!r}), 09:00 olarak ayarlandı."
        )

    end_t = _parse_hhmm(end_raw)
    if end_t is None or end_t <= start_t:
        base_day = date(2000, 1, 1)
        computed_dt = datetime.combine(base_day, start_t) + timedelta(hours=hours)
        if computed_dt.date() > base_day:
            if start_t >= time(23, 59):
                start_t = time(23, 0)
            end_t = time(23, 59)
        else:
            end_t = computed_dt.time()
        warnings.append(
            f"Program '{course_name}': end_time ({end_raw!r}) <= start_time ({start_raw!r}) "
            f"olduğu için start_time + {hours}s -> {end_t.strftime('%H:%M')} olarak normalize edildi."
        )

    return start_t, end_t


def _canonical_legacy_id_keys(raw_id: Any) -> list[str]:
    if raw_id is None:
        return []
    raw_str = str(raw_id).strip()
    if not raw_str:
        return []
    keys = [raw_str]
    try:
        num = float(raw_str)
        if num.is_integer():
            int_str = str(int(num))
            if int_str not in keys:
                keys.append(int_str)
    except ValueError:
        pass
    return keys


def _chunk_hours(total_hours: int, max_chunk: int = 40) -> list[int]:
    chunks: list[int] = []
    remaining = total_hours
    while remaining > 0:
        step = min(max_chunk, remaining)
        chunks.append(step)
        remaining -= step
    return chunks


def _parse_gpa_grade(raw: Any, course_name: str, warnings: list[str]) -> Decimal | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text or text.upper() == "TARGET":
        return None
    if text.upper() in LETTER_TO_GPA:
        return LETTER_TO_GPA[text.upper()]
    try:
        dec = Decimal(text.replace(",", "."))
        if dec.is_nan() or dec.is_infinite():
            raise InvalidOperation
        if dec < Decimal("0") or dec > Decimal("4"):
            clamped = max(Decimal("0"), min(Decimal("4"), dec)).quantize(Decimal("0.01"))
            warnings.append(f"GPA dersi '{course_name}': not ({raw!r}) 0.00-4.00 aralığına kırpıldı.")
            return clamped
        return dec.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        warnings.append(
            f"GPA dersi '{course_name}': tanınmayan harf/not değeri ({raw!r}), TARGET olarak aktarıldı."
        )
        return None


async def import_legacy_data(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: LegacyMigrationImportRequest,
) -> LegacyMigrationImportResponse:
    """
    Atomically imports v1-v4.4 localStorage data into PostgreSQL.
    - Enforces idempotency via users.has_migrated_legacy_data (409 Conflict if already migrated).
    - Rolls back everything on any error.
    - Reconciles undated legacy currentAbsence delta into AttendanceLog(source='legacy').
    - Migrates unitool_att_logs into daily_checkins WITHOUT creating new attendance_logs (no double-counting).
    - Normalizes malformed schedule end_time <= start_time via start_time + hours with warnings.
    """
    warnings: list[str] = []

    try:
        # Lock user row to prevent concurrent duplicate imports
        stmt = select(User).where(User.id == user_id)
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            stmt = stmt.with_for_update()

        user = await db.scalar(stmt)
        if user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kullanıcı bulunamadı.")

        if user.has_migrated_legacy_data:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "ALREADY_MIGRATED",
                    "message": "Bu hesap için eski yerel veriler daha önce buluta aktarılmış.",
                    "migrated_at": user.legacy_migrated_at.isoformat() if user.legacy_migrated_at else None,
                },
            )

        # Ensure active semester inside the same transaction
        semester = await db.scalar(
            select(Semester).where(Semester.user_id == user_id, Semester.is_active.is_(True))
        )
        if semester is None:
            semester = Semester(user_id=user_id, name=DEFAULT_SEMESTER_NAME, is_active=True)
            db.add(semester)
            await db.flush()

        # 1. Import Courses + Attendance Logs (with legacy delta reconciliation)
        course_by_norm_name: dict[str, Course] = {}
        imported_courses = 0
        imported_absence_logs = 0
        reconciled_legacy_hours = 0

        for idx, legacy_course in enumerate(payload.courses):
            course_name = _safe_name(legacy_course.name, f"İsimsiz Ders {idx + 1}")
            if not legacy_course.name or not str(legacy_course.name).strip():
                warnings.append(f"Ders #{idx + 1}: isim boştu, '{course_name}' olarak aktarıldı.")

            weekly_hours = _safe_int(legacy_course.weeklyHours, default=3, min_val=1, max_val=40)
            total_weeks = _safe_int(legacy_course.totalWeeks, default=14, min_val=1, max_val=52)
            req_att = _safe_decimal(
                legacy_course.reqAttendance,
                default=Decimal("70.00"),
                min_val=Decimal("1.00"),
                max_val=Decimal("100.00"),
            )

            course = Course(
                user_id=user_id,
                semester_id=semester.id,
                name=course_name,
                weekly_hours=weekly_hours,
                total_weeks=total_weeks,
                required_attendance_pct=req_att,
            )
            db.add(course)
            await db.flush()
            imported_courses += 1

            norm_key = normalize_course_name(course_name)
            course_by_norm_name.setdefault(norm_key, course)

            history_hours_sum = 0
            for entry in legacy_course.absenceHistory or []:
                try:
                    raw_hours = int(round(float(entry.hours)))
                except (ValueError, TypeError):
                    warnings.append(f"Ders '{course_name}': geçersiz devamsızlık saati ({entry.hours!r}) atlandı.")
                    continue

                if raw_hours <= 0:
                    warnings.append(f"Ders '{course_name}': 0 veya negatif devamsızlık kaydı ({raw_hours}) atlandı.")
                    continue

                occurred_on, date_label = _parse_legacy_date(entry.date)
                entry_id_str = str(entry.id or "")
                source_text = str(entry.source or "").lower()
                if entry.type == "legacy" or date_label == "Güncelleme Öncesi":
                    source = "legacy"
                    occurred_on = None
                    date_label = date_label or "Güncelleme Öncesi"
                elif "yoklama" in source_text or entry_id_str.startswith("checkin_"):
                    source = "daily_checkin"
                else:
                    source = "manual"

                for chunk in _chunk_hours(raw_hours):
                    db.add(
                        AttendanceLog(
                            user_id=user_id,
                            course_id=course.id,
                            occurred_on=occurred_on,
                            date_label=date_label,
                            hours=chunk,
                            source=source,
                            note=entry.source[:255] if entry.source else None,
                        )
                    )
                    imported_absence_logs += 1
                    history_hours_sum += chunk

            try:
                legacy_current_abs = max(0, int(round(float(legacy_course.currentAbsence or 0))))
            except (ValueError, TypeError):
                legacy_current_abs = 0

            if legacy_current_abs > history_hours_sum:
                delta = legacy_current_abs - history_hours_sum
                for chunk in _chunk_hours(delta):
                    db.add(
                        AttendanceLog(
                            user_id=user_id,
                            course_id=course.id,
                            occurred_on=None,
                            date_label="Güncelleme Öncesi",
                            hours=chunk,
                            source="legacy",
                            note="Eski sürümden aktarılan tarihsiz devamsızlık farkı",
                        )
                    )
                    imported_absence_logs += 1
                reconciled_legacy_hours += delta

        # 2. Import Schedule Slots (with time normalization)
        legacy_slot_id_map: dict[str, ScheduleSlot] = {}
        imported_schedule_slots = 0

        for idx, legacy_slot in enumerate(payload.scheduleItems):
            slot_name = _safe_name(legacy_slot.name, f"Ders {idx + 1}")
            day_of_week = _safe_int(legacy_slot.day, default=1, min_val=0, max_val=6)
            if str(legacy_slot.day).strip() not in {"0", "1", "2", "3", "4", "5", "6"}:
                warnings.append(
                    f"Program '{slot_name}': geçersiz gün değeri ({legacy_slot.day!r}), {day_of_week} olarak ayarlandı."
                )

            hours = _safe_int(legacy_slot.hours, default=1, min_val=1, max_val=12)
            start_t, end_t = _normalize_schedule_times(
                slot_name,
                legacy_slot.startTime,
                legacy_slot.endTime,
                hours,
                warnings,
            )

            linked_course = course_by_norm_name.get(normalize_course_name(slot_name))
            slot = ScheduleSlot(
                user_id=user_id,
                semester_id=semester.id,
                course_id=linked_course.id if linked_course else None,
                course_name=slot_name,
                day_of_week=day_of_week,
                start_time=start_t,
                end_time=end_t,
                hours=hours,
            )
            db.add(slot)
            await db.flush()
            imported_schedule_slots += 1

            for id_key in _canonical_legacy_id_keys(legacy_slot.id):
                legacy_slot_id_map[id_key] = slot

        # 3. Import Daily Check-ins (unitool_att_logs) WITHOUT creating new attendance_logs!
        imported_daily_checkins = 0
        seen_checkins: set[tuple[uuid.UUID, date]] = set()

        for raw_key, raw_status in payload.attendanceLogs.items():
            status_val = str(raw_status).strip().lower()
            if status_val not in ("present", "absent"):
                warnings.append(f"Yoklama kaydı '{raw_key}': geçersiz durum ({raw_status!r}) atlandı.")
                continue

            parts = str(raw_key).split("_", 1)
            if len(parts) != 2:
                warnings.append(f"Yoklama kaydı '{raw_key}': geçersiz anahtar formatı atlandı.")
                continue

            date_part, legacy_slot_ref = parts[0].strip(), parts[1].strip()
            parsed_date, _ = _parse_legacy_date(date_part)
            if parsed_date is None:
                warnings.append(f"Yoklama kaydı '{raw_key}': geçersiz tarih ({date_part!r}) atlandı.")
                continue

            matched_slot = None
            for ref_candidate in _canonical_legacy_id_keys(legacy_slot_ref):
                matched_slot = legacy_slot_id_map.get(ref_candidate)
                if matched_slot is not None:
                    break

            if matched_slot is None:
                warnings.append(
                    f"Yoklama kaydı '{raw_key}': eşleşen program bloğu bulunamadı (silinmiş ders), atlandı."
                )
                continue

            dedupe_key = (matched_slot.id, parsed_date)
            if dedupe_key in seen_checkins:
                continue
            seen_checkins.add(dedupe_key)

            # IMPORTANT: attendance_log_id stays None and NO AttendanceLog is created here
            # because legacy 'absent' responses are already accounted for in absenceHistory/currentAbsence.
            db.add(
                DailyCheckin(
                    user_id=user_id,
                    schedule_slot_id=matched_slot.id,
                    checkin_date=parsed_date,
                    status=status_val,
                    attendance_log_id=None,
                )
            )
            imported_daily_checkins += 1

        # 4. Upsert GPA Settings
        if payload.gpaSettings is not None:
            raw_scale = str(payload.gpaSettings.scale or "standard").strip().lower()
            scale = raw_scale if raw_scale in ("standard", "plusminus") else "standard"
            if raw_scale not in ("standard", "plusminus"):
                warnings.append(f"GPA ölçeği ({payload.gpaSettings.scale!r}) geçersiz, 'standard' seçildi.")

            prev_credits = _safe_decimal(
                payload.gpaSettings.prevCredits,
                default=Decimal("0.00"),
                min_val=Decimal("0.00"),
                max_val=Decimal("500.00"),
            )
            prev_gpa = _safe_decimal(
                payload.gpaSettings.prevGpa,
                default=Decimal("0.00"),
                min_val=Decimal("0.00"),
                max_val=Decimal("4.00"),
            )
            target_gpa = _safe_decimal(
                payload.gpaSettings.targetGpa,
                default=Decimal("3.00"),
                min_val=Decimal("0.00"),
                max_val=Decimal("4.00"),
            )

            gpa_settings = await db.scalar(select(GpaSettings).where(GpaSettings.user_id == user_id))
            if gpa_settings is None:
                db.add(
                    GpaSettings(
                        user_id=user_id,
                        scale=scale,
                        prev_credits=prev_credits,
                        prev_gpa=prev_gpa,
                        target_gpa=target_gpa,
                    )
                )
            else:
                gpa_settings.scale = scale
                gpa_settings.prev_credits = prev_credits
                gpa_settings.prev_gpa = prev_gpa
                gpa_settings.target_gpa = target_gpa

        # 5. Import GPA Courses
        imported_gpa_courses = 0
        for idx, legacy_gpa in enumerate(payload.gpaCourses):
            gpa_name = _safe_name(legacy_gpa.name, f"GPA Dersi {idx + 1}")
            credits = _safe_decimal(
                legacy_gpa.credits,
                default=Decimal("5.0"),
                min_val=Decimal("0.5"),
                max_val=Decimal("30.0"),
                quantize_exp="0.1",
            )
            grade_value = _parse_gpa_grade(legacy_gpa.grade, gpa_name, warnings)
            linked_course = course_by_norm_name.get(normalize_course_name(gpa_name))

            db.add(
                GpaCourse(
                    user_id=user_id,
                    semester_id=semester.id,
                    course_id=linked_course.id if linked_course else None,
                    name=gpa_name,
                    credits=credits,
                    grade_value=grade_value,
                )
            )
            imported_gpa_courses += 1

        # 6. Import Saved Exams
        imported_saved_exams = 0
        for idx, legacy_exam in enumerate(payload.savedExams):
            exam_name = _safe_name(legacy_exam.name, f"Sınav {idx + 1}")
            raw_mode = str(legacy_exam.mode or "absolute").strip().lower()
            mode = raw_mode if raw_mode in ("absolute", "curve") else "absolute"

            m_score = _safe_decimal(legacy_exam.mScore, Decimal("0.00"), Decimal("0.00"), Decimal("100.00"))
            m_weight = _safe_decimal(legacy_exam.mWeight, Decimal("40.00"), Decimal("0.00"), Decimal("100.00"))
            e_score = _safe_decimal(legacy_exam.eScore, Decimal("0.00"), Decimal("0.00"), Decimal("100.00"))
            e_weight = _safe_decimal(legacy_exam.eWeight, Decimal("0.00"), Decimal("0.00"), Decimal("100.00"))
            f_weight = _safe_decimal(legacy_exam.fWeight, Decimal("60.00"), Decimal("0.00"), Decimal("100.00"))
            f_cutoff = _safe_decimal(legacy_exam.fCutoff, Decimal("50.00"), Decimal("0.00"), Decimal("100.00"))

            class_mean = (
                _safe_decimal(legacy_exam.classMean, Decimal("45.00"), Decimal("0.00"), Decimal("100.00"))
                if legacy_exam.classMean is not None
                else None
            )
            class_std = (
                _safe_decimal(legacy_exam.classStdDev, Decimal("15.00"), Decimal("1.00"), Decimal("100.00"))
                if legacy_exam.classStdDev is not None
                else None
            )

            linked_course = course_by_norm_name.get(normalize_course_name(exam_name))
            db.add(
                SavedExam(
                    user_id=user_id,
                    semester_id=semester.id,
                    course_id=linked_course.id if linked_course else None,
                    name=exam_name,
                    mode=mode,
                    midterm_score=m_score,
                    midterm_weight=m_weight,
                    extra_score=e_score,
                    extra_weight=e_weight,
                    final_weight=f_weight,
                    final_cutoff=f_cutoff,
                    class_mean=class_mean,
                    class_std_dev=class_std,
                )
            )
            imported_saved_exams += 1

        # Mark user as migrated ONLY at the end of the single transaction
        user.has_migrated_legacy_data = True
        user.legacy_migrated_at = utcnow()

        await db.commit()

        return LegacyMigrationImportResponse(
            semester_id=semester.id,
            imported_courses=imported_courses,
            imported_absence_logs=imported_absence_logs,
            reconciled_legacy_hours=reconciled_legacy_hours,
            imported_schedule_slots=imported_schedule_slots,
            imported_daily_checkins=imported_daily_checkins,
            imported_gpa_courses=imported_gpa_courses,
            imported_saved_exams=imported_saved_exams,
            warnings=warnings,
        )
    except HTTPException:
        await db.rollback()
        raise
    except Exception:
        await db.rollback()
        raise
