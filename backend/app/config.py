from __future__ import annotations

from functools import lru_cache
from urllib.parse import quote_plus

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_CORS_ORIGINS = "https://localhost:3443,https://127.0.0.1:3443"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    stake_session_token: str | None = None
    stake_username: str | None = None
    stake_password: str | None = None
    stake_otp: str | None = None
    fmp_api_key: str | None = None
    token_encryption_key: str | None = None
    postgres_user: str = "stake"
    postgres_password: str | None = None
    postgres_db: str = "stake_dashboard"
    redis_password: str | None = None
    database_url: str = ""
    redis_url: str = ""
    cors_origins: str = _DEFAULT_CORS_ORIGINS

    @model_validator(mode="after")
    def _assemble_urls(self) -> Settings:
        if not self.database_url:
            if self.postgres_password:
                user = quote_plus(self.postgres_user)
                password = quote_plus(self.postgres_password)
                self.database_url = (
                    f"postgresql+asyncpg://{user}:{password}@db:5432/{self.postgres_db}"
                )
            else:
                self.database_url = (
                    f"postgresql+asyncpg://{quote_plus(self.postgres_user)}"
                    f"@db:5432/{self.postgres_db}"
                )
        if not self.redis_url:
            if self.redis_password:
                password = quote_plus(self.redis_password)
                self.redis_url = f"redis://:{password}@redis:6379/0"
            else:
                self.redis_url = "redis://redis:6379/0"
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
