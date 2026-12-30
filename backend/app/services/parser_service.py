import base64
import json
import random
import re
from datetime import datetime, time, timedelta
from typing import Any

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings
from app.schemas.parser import ParsedScheduleItem, ScheduleParseResponse

ALLOWED_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
}

COURSE_CODE_PREFIX_RE = re.compile(
    r"^[A-ZÇĞİÖŞÜ]{2,5}\s*[-.]?\s*\d{3,4}[A-Z]?\s*[-:]?\s*",
    flags=re.IGNORECASE,
)

SCHEDULE_PROMPT = """Sen Türkiye'deki üniversitelerin (OBS, ÜBYS, Proliz vb.) haftalık ders programı tablolarını (görsel veya PDF) okuyan uzman bir asistansın.
Belgedeki haftalık ders programını incele ve sadece gerçek dersleri JSON dizisi olarak çıkar.

KESİN KURALLAR:
1. "name" alanına SADECE dersin temiz Türkçe adını yaz. Ders kodlarını (örn: BIL101, YZO203), şube numaralarını, derslik/amfi/lab kodlarını (örn: D-201, Lab-2) ve öğretim elemanı isimlerini/unvanlarını (Prof., Doç., Dr., Öğr. Gör.) KESİNLİKLE YAZMA.
2. Tabloda aynı gün içinde aynı ders alt alta birden fazla saat satırında tekrar ediyorsa tek bir ders olarak birleştir, "hours" alanına toplam saati yaz (örn: 3), ilk başlangıç saatini "startTime", son bitiş saatini "endTime" yap.
3. Gün numaraları: Pazartesi=1, Salı=2, Çarşamba=3, Perşembe=4, Cuma=5, Cumartesi=6, Pazar=0.
4. Saatleri HH:MM (24 saat) formatında yaz (örn: 09:00, 14:30).
5. Öğle arası veya boş saatleri dahil etme."""


def _parse_hhmm(raw: Any, fallback: time) -> time:
    if not isinstance(raw, str):
        return fallback
    text = raw.strip().replace(".", ":")
    match = re.match(r"^(\d{1,2}):(\d{2})(?::\d{2})?$", text)
    if not match:
        return fallback
    hour, minute = int(match.group(1)), int(match.group(2))
    if 0 <= hour <= 23 and 0 <= minute <= 59:
        return time(hour=hour, minute=minute)
    return fallback


def _normalize_time_range(start_raw: Any, end_raw: Any, hours: int) -> tuple[time, time]:
    start_t = _parse_hhmm(start_raw, time(9, 0))
    end_t = _parse_hhmm(end_raw, time(0, 0))
    if end_t <= start_t:
        computed = datetime.combine(datetime(2000, 1, 1).date(), start_t) + timedelta(hours=hours)
        if computed.date() > datetime(2000, 1, 1).date():
            if start_t >= time(23, 59):
                start_t = time(23, 0)
            end_t = time(23, 59)
        else:
            end_t = computed.time()
    return start_t, end_t


def extract_array_from_text(raw_text: str) -> list[dict[str, Any]] | None:
    if not raw_text:
        return None
    cleaned = re.sub(r"```json\s*", "", raw_text, flags=re.IGNORECASE)
    cleaned = re.sub(r"```\s*", "", cleaned).strip()
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        return None

    if isinstance(parsed, list):
        return [item for item in parsed if isinstance(item, dict)]
    if isinstance(parsed, dict):
        for val in parsed.values():
            if isinstance(val, list):
                return [item for item in val if isinstance(item, dict)]
    return None


def normalize_and_merge_schedule(raw_items: list[dict[str, Any]]) -> list[ParsedScheduleItem]:
    merged: list[dict[str, Any]] = []

    for item in raw_items:
        raw_name = str(item.get("name") or "Ders").strip()
        clean_name = COURSE_CODE_PREFIX_RE.sub("", raw_name).strip() or "Ders"

        try:
            day = int(item.get("day", 1))
        except (ValueError, TypeError):
            day = 1
        if day < 0 or day > 6:
            day = 1

        try:
            hours = max(1, min(12, int(item.get("hours", 1))))
        except (ValueError, TypeError):
            hours = 1

        start_t, end_t = _normalize_time_range(item.get("startTime"), item.get("endTime"), hours)

        existing = next(
            (m for m in merged if m["day"] == day and m["name"].lower() == clean_name.lower()),
            None,
        )
        if existing is not None:
            existing["hours"] = min(12, existing["hours"] + hours)
            if start_t < existing["start_t"]:
                existing["start_t"] = start_t
            if end_t > existing["end_t"]:
                existing["end_t"] = end_t
        else:
            merged.append(
                {
                    "name": clean_name[:150],
                    "day": day,
                    "start_t": start_t,
                    "end_t": end_t,
                    "hours": hours,
                }
            )

    return [
        ParsedScheduleItem(
            course_name=m["name"],
            day_of_week=m["day"],
            start_time=m["start_t"].strftime("%H:%M"),
            end_time=m["end_t"].strftime("%H:%M"),
            hours=m["hours"],
        )
        for m in merged
    ]


async def parse_schedule_file(
    file_bytes: bytes,
    mime_type: str,
    settings: Settings,
) -> ScheduleParseResponse:
    if mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Desteklenmeyen dosya türü. Yalnızca JPEG, PNG, WEBP veya PDF yükleyebilirsiniz.",
        )

    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yüklenen dosya boş.",
        )

    if len(file_bytes) > settings.parser_max_file_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Dosya boyutu en fazla {settings.parser_max_file_size_mb} MB olabilir.",
        )

    key_pool = settings.gemini_api_keys_list
    if not key_pool:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sunucuda GEMINI_API_KEYS yapılandırılmamış.",
        )

    encoded_data = base64.b64encode(file_bytes).decode("ascii")
    shuffled_keys = list(key_pool)
    random.shuffle(shuffled_keys)
    keys_to_try = shuffled_keys[:2]

    request_body = {
        "contents": [
            {
                "parts": [
                    {"text": SCHEDULE_PROMPT},
                    {"inline_data": {"mime_type": mime_type, "data": encoded_data}},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "response_mime_type": "application/json",
            "response_schema": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "name": {"type": "STRING"},
                        "day": {"type": "INTEGER"},
                        "startTime": {"type": "STRING"},
                        "endTime": {"type": "STRING"},
                        "hours": {"type": "INTEGER"},
                    },
                    "required": ["name", "day", "startTime", "endTime", "hours"],
                },
            },
        },
    }

    last_error = "Gemini servisi yanıt vermedi."

    async with httpx.AsyncClient(timeout=settings.gemini_timeout_seconds) as client:
        for api_key in keys_to_try:
            for model_name in settings.gemini_models_list:
                endpoint = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{model_name}:generateContent"
                )
                try:
                    resp = await client.post(
                        endpoint,
                        headers={
                            "Content-Type": "application/json",
                            "x-goog-api-key": api_key,
                        },
                        json=request_body,
                    )
                    if resp.status_code != 200:
                        err_body = resp.json() if resp.content else {}
                        last_error = (
                            err_body.get("error", {}).get("message")
                            or f"HTTP {resp.status_code} ({model_name})"
                        )
                        continue

                    result = resp.json()
                    raw_text = (
                        result.get("candidates", [{}])[0]
                        .get("content", {})
                        .get("parts", [{}])[0]
                        .get("text", "")
                    )
                    parsed = extract_array_from_text(raw_text)
                    if parsed is not None:
                        return ScheduleParseResponse(
                            items=normalize_and_merge_schedule(parsed),
                            model=model_name,
                        )
                    last_error = f"Geçersiz JSON çıktısı ({model_name})."
                except httpx.HTTPError as exc:
                    last_error = str(exc)

    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Ders programı ayrıştırılamadı: {last_error}",
    )
