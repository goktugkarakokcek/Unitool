import asyncio
import time
import uuid
from dataclasses import dataclass
from typing import Any

import httpx
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class TokenClaims:
    user_id: uuid.UUID
    email: str | None = None


class SupabaseJWKSCache:
    def __init__(self) -> None:
        self._keys: list[dict[str, Any]] = []
        self._fetched_at: float = 0.0
        self._lock = asyncio.Lock()

    async def get_keys(self, supabase_url: str, ttl_seconds: int, force_refresh: bool = False) -> list[dict[str, Any]]:
        now = time.monotonic()
        if not force_refresh and self._keys and (now - self._fetched_at) < ttl_seconds:
            return self._keys

        async with self._lock:
            now = time.monotonic()
            if not force_refresh and self._keys and (now - self._fetched_at) < ttl_seconds:
                return self._keys

            jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(jwks_url)
                resp.raise_for_status()
                data = resp.json()

            self._keys = data.get("keys", [])
            self._fetched_at = time.monotonic()
            return self._keys

    def clear(self) -> None:
        self._keys = []
        self._fetched_at = 0.0


jwks_cache = SupabaseJWKSCache()


def _find_jwk(keys: list[dict[str, Any]], kid: str | None) -> dict[str, Any] | None:
    if not keys:
        return None
    if kid:
        for key in keys:
            if key.get("kid") == kid:
                return key
    return keys[0] if len(keys) == 1 else None


async def verify_supabase_jwt(token: str, settings: Settings) -> TokenClaims:
    try:
        unverified_header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Geçersiz yetkilendirme belirteci (JWT header).",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    alg = unverified_header.get("alg", "")
    kid = unverified_header.get("kid")
    decode_options = {"require": ["exp", "sub"]}

    try:
        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Sunucu HS256 JWT doğrulaması için yapılandırılmamış.",
                )
            payload = jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience=settings.supabase_jwt_audience,
                options=decode_options,
            )
        elif alg in ("RS256", "ES256"):
            if not settings.supabase_url:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Sunucu Supabase JWKS doğrulaması için yapılandırılmamış.",
                )
            keys = await jwks_cache.get_keys(
                settings.supabase_url,
                settings.supabase_jwks_cache_ttl_seconds,
            )
            jwk_dict = _find_jwk(keys, kid)
            if jwk_dict is None:
                keys = await jwks_cache.get_keys(
                    settings.supabase_url,
                    settings.supabase_jwks_cache_ttl_seconds,
                    force_refresh=True,
                )
                jwk_dict = _find_jwk(keys, kid)

            if jwk_dict is None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="JWT imza anahtarı (kid) doğrulanamadı.",
                    headers={"WWW-Authenticate": "Bearer"},
                )

            signing_key = jwt.PyJWK.from_dict(jwk_dict).key
            payload = jwt.decode(
                token,
                signing_key,
                algorithms=[alg],
                audience=settings.supabase_jwt_audience,
                options=decode_options,
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Desteklenmeyen JWT algoritması.",
                headers={"WWW-Authenticate": "Bearer"},
            )
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Oturum süresi doldu, lütfen yeniden giriş yapın.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Geçersiz veya doğrulanamayan JWT.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase kimlik doğrulama anahtarlarına ulaşılamadı.",
        ) from exc

    sub = payload.get("sub")
    try:
        user_id = uuid.UUID(str(sub))
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="JWT içinde geçerli kullanıcı kimliği (sub) bulunamadı.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    email = payload.get("email")
    return TokenClaims(user_id=user_id, email=str(email) if email else None)


async def get_token_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> TokenClaims:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Eksik Authorization: Bearer <token> başlığı.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return await verify_supabase_jwt(credentials.credentials, settings)


async def get_current_user(
    claims: TokenClaims = Depends(get_token_claims),
    db: AsyncSession = Depends(get_db),
) -> User:
    from app.services.user_service import ensure_user_initialized

    return await ensure_user_initialized(db, claims.user_id, claims.email)
