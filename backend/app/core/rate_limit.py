import time
import uuid
from collections import defaultdict, deque

from fastapi import HTTPException, status


class SlidingWindowRateLimiter:
    """Lightweight in-memory per-user rate limiter (no Redis required)."""

    def __init__(self) -> None:
        self._minute_hits: dict[uuid.UUID, deque[float]] = defaultdict(deque)
        self._day_hits: dict[uuid.UUID, deque[float]] = defaultdict(deque)

    def check_and_record(
        self,
        user_id: uuid.UUID,
        per_minute: int,
        per_day: int,
    ) -> None:
        now = time.monotonic()
        minute_window = 60.0
        day_window = 86400.0

        min_q = self._minute_hits[user_id]
        while min_q and (now - min_q[0]) >= minute_window:
            min_q.popleft()

        if len(min_q) >= per_minute:
            retry_after = max(1, int(minute_window - (now - min_q[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Çok fazla ayrıştırma isteği gönderdiniz. Lütfen {retry_after} saniye sonra tekrar deneyin.",
                headers={"Retry-After": str(retry_after)},
            )

        day_q = self._day_hits[user_id]
        while day_q and (now - day_q[0]) >= day_window:
            day_q.popleft()

        if len(day_q) >= per_day:
            retry_after = max(60, int(day_window - (now - day_q[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Günlük ders programı ayrıştırma limitinize ulaştınız. Yarın tekrar deneyebilirsiniz.",
                headers={"Retry-After": str(retry_after)},
            )

        min_q.append(now)
        day_q.append(now)

    def reset(self) -> None:
        self._minute_hits.clear()
        self._day_hits.clear()


parser_rate_limiter = SlidingWindowRateLimiter()
