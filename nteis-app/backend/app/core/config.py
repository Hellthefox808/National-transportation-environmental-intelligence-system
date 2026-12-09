"""NTEIS Application Configuration."""

from typing import Optional

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "info"
    DATABASE_URL: str
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    AUTH_RATE_LIMIT_PER_MIN: int = 30
    API_V1_STR: str = "/api/v1"
    CORS_ORIGINS: list[str] = ["http://localhost:3000"]
    ALLOWED_HOSTS: list[str] = ["localhost", "127.0.0.1", "backend", "testserver"]
    PROTOTYPE_MODE: bool = True
    QUICK_EMAIL_LOGIN: bool = True
    SYNTHETIC_DATA_ONLY: bool = True
    LIVE_GOV_DB_ACCESS: bool = False

    # Optional Supabase managed PostgreSQL / Auth / Storage integration
    SUPABASE_URL: Optional[str] = None
    SUPABASE_PUBLISHABLE_KEY: Optional[str] = None
    SUPABASE_SECRET_KEY: Optional[str] = None
    SUPABASE_JWT_SECRET: Optional[str] = None
    AUTH_JWKS_URL: Optional[str] = None
    SUPABASE_STORAGE_BUCKET: str = "nteis-stata-uploads"

    # Optional MongoDB Atlas bounded document metadata persistence
    MONGODB_URI: Optional[str] = None
    MONGODB_DB_NAME: str = "nteis_metadata"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    @property
    def normalized_env(self) -> str:
        val = self.ENVIRONMENT.strip().lower()
        if val in {"prod", "production"}:
            return "production"
        if val in {"stage", "staging"}:
            return "staging"
        return "development"

    @property
    def is_production(self) -> bool:
        return self.normalized_env == "production"

    @property
    def is_development(self) -> bool:
        return self.normalized_env == "development"

    @model_validator(mode="after")
    def validate_security_and_integrations(self) -> "Settings":
        if self.normalized_env in {"staging", "production"}:
            if (
                self.SECRET_KEY == "dev-only-change-in-production"
                or len(self.SECRET_KEY.strip()) < 32
            ):
                raise ValueError(
                    "SECRET_KEY must be >= 32 chars and non-default in staging/production."
                )

            db_url_lower = self.DATABASE_URL.strip().lower()
            is_local_db = "localhost" in db_url_lower or "127.0.0.1" in db_url_lower
            if db_url_lower.startswith("postgres") and not is_local_db:
                if not any(
                    opt in db_url_lower
                    for opt in ("sslmode=require", "sslmode=verify-full", "ssl=true")
                ):
                    raise ValueError(
                        "Remote DATABASE_URL must enforce SSL (sslmode=require) in prod."
                    )

        if self.SUPABASE_URL:
            url = self.SUPABASE_URL.strip()
            if self.normalized_env in {"staging", "production"} and not url.startswith("https://"):
                raise ValueError("SUPABASE_URL must use https:// in staging/production.")
            if not (url.startswith("https://") or url.startswith("http://")):
                raise ValueError("SUPABASE_URL must start with https:// or http://.")

        if self.AUTH_JWKS_URL:
            jwks = self.AUTH_JWKS_URL.strip()
            if self.normalized_env in {"staging", "production"} and not jwks.startswith("https://"):
                raise ValueError("AUTH_JWKS_URL must use https:// in staging/production.")

        if self.MONGODB_URI:
            uri = self.MONGODB_URI.strip()
            if not (uri.startswith("mongodb://") or uri.startswith("mongodb+srv://")):
                raise ValueError("MONGODB_URI must start with mongodb:// or mongodb+srv://.")
            if self.normalized_env in {"staging", "production"}:
                has_tls = uri.startswith("mongodb+srv://") or "tls=true" in uri.lower()
                has_ssl = "ssl=true" in uri.lower()
                if not (has_tls or has_ssl):
                    raise ValueError(
                        "MONGODB_URI must enforce TLS (mongodb+srv:// or tls=true) in prod."
                    )

        return self


settings = Settings()  # type: ignore[call-arg]
