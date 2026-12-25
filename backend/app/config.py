"""Settings, read from environment variables or backend/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str
    environment: str = "development"
    app_url: str = "http://localhost:5173"
    frontend_dist: Path = BACKEND_DIR.parent / "frontend" / "dist"

    # Set to true only behind a proxy you control (Render, Fly, Nginx), so that
    # visitors cannot forge the address used for sign-in throttling.
    trust_proxy: bool = False

    session_days: int = 30
    default_weekly_goal: int = 150

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = "FitPlan <no-reply@localhost>"

    # Optional AI coach. Any service with an OpenAI-style chat API works.
    ai_api_key: str = ""
    ai_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model: str = "gemini-3.8-flash"

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, value: str) -> str:
        """Hosts hand out postgres:// or postgresql:// URLs; select the psycopg 3 driver."""
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix) :]
        if not value.startswith("postgresql+psycopg://"):
            raise ValueError("DATABASE_URL must point at a PostgreSQL database")
        return value

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
