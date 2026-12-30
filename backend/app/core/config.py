from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "UniTool API"
    app_version: str = "2.0.0"

    database_url: str = "postgresql+asyncpg://unitool:unitool_dev_password@localhost:5432/unitool"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Supabase Auth JWT verification
    supabase_url: str = ""
    supabase_jwt_secret: str = ""
    supabase_jwt_audience: str = "authenticated"
    supabase_jwks_cache_ttl_seconds: int = 3600

    # Gemini Vision / PDF Parser
    gemini_api_keys: str = ""
    gemini_models: str = "gemini-2.5-flash-lite,gemini-2.5-flash"
    gemini_timeout_seconds: float = 30.0

    # Per-user rate limit & file upload constraints
    parser_rate_limit_per_minute: int = 5
    parser_rate_limit_per_day: int = 20
    parser_max_file_size_mb: int = 10

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def gemini_api_keys_list(self) -> list[str]:
        return [key.strip() for key in self.gemini_api_keys.split(",") if key.strip()]

    @property
    def gemini_models_list(self) -> list[str]:
        models = [m.strip() for m in self.gemini_models.split(",") if m.strip()]
        return models or ["gemini-2.5-flash-lite", "gemini-2.5-flash"]

    @property
    def parser_max_file_bytes(self) -> int:
        return self.parser_max_file_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
