from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


def prepare_async_database_connection(raw_url: str) -> tuple[str, dict[str, Any]]:
    """
    Normalizes PostgreSQL URLs for SQLAlchemy 2.0 + asyncpg (Supabase/Render friendly):
    - Converts postgres:// or postgresql:// -> postgresql+asyncpg://
    - Strips psycopg-only 'sslmode' query param and maps it to asyncpg connect_args['ssl']
    - Disables asyncpg prepared statement cache on Supabase/PgBouncer poolers (port 6543 / *.pooler.supabase.com)
    """
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    connect_args: dict[str, Any] = {}
    if not url.startswith("postgresql+asyncpg://"):
        return url, connect_args

    parsed = urlsplit(url)
    query_pairs = parse_qsl(parsed.query, keep_blank_values=True)
    filtered_pairs: list[tuple[str, str]] = []
    sslmode_val: str | None = None

    for key, val in query_pairs:
        if key.lower() == "sslmode":
            sslmode_val = val.lower()
            continue
        filtered_pairs.append((key, val))

    hostname = (parsed.hostname or "").lower()
    is_local = hostname in ("localhost", "127.0.0.1", "postgres", "")

    if sslmode_val in ("require", "verify-ca", "verify-full") or (
        sslmode_val is None and (hostname.endswith(".supabase.co") or hostname.endswith(".supabase.com"))
    ):
        connect_args["ssl"] = "require"

    # Prevent DuplicatePreparedStatementError on Supabase PgBouncer / Transaction Pooler
    if not is_local or parsed.port == 6543 or "pooler.supabase" in hostname:
        connect_args["statement_cache_size"] = 0

    clean_url = urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, urlencode(filtered_pairs), parsed.fragment)
    )
    return clean_url, connect_args


settings = get_settings()
_db_url, _db_connect_args = prepare_async_database_connection(settings.database_url)

engine: AsyncEngine = create_async_engine(
    _db_url,
    echo=False,
    pool_pre_ping=True,
    connect_args=_db_connect_args,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
