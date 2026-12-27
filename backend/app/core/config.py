import os
from typing import List, Optional
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    TELECRM_ENTERPRISE_ID: str = "6a5763a305690c11ab7c6e32"
    TELECRM_ACCESS_TOKEN: str = ""
    TELECRM_SYNC_API_URL: str = ""
    TARGET_CAMPAIGN_NAME: str = "AA | Lead | TN | GenAI + Data Analytics | Sep 01"
    SYNC_INTERVAL_HOURS: int = 6
    LIFECYCLE_SYNC_INTERVAL_HOURS: int = 6
    LIFECYCLE_SYNC_CONCURRENCY: int = 3
    DATABASE_URL: str = "postgresql+psycopg2://postgres:bdf3d54a8d3954e1db17872b6e0ab8a3d17a136da0d3cf47d01aa7d3021eeb2d@localhost:5432/telecrm_dashboard_db"
    TIMEZONE: str = "Asia/Kolkata"
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    ENABLE_DEMO_SEED: bool = True
    DOMAIN_NAME: str = ""

    # ── Email / SMTP Configuration ───────────────────────────────────────────
    # Required for email delivery. Never expose values in logs or API responses.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_TLS: bool = True          # True = use STARTTLS (port 587) or SMTPS (port 465)
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "TeleCRM Analytics"

    # ── WhatsApp Bridge Configuration ────────────────────────────────────────
    # Set WHATSAPP_BRIDGE_URL to the base URL of your HTTP WhatsApp bridge.
    # Example: http://localhost:3000  or  https://wa.yourdomain.com
    WHATSAPP_BRIDGE_URL: str = ""
    WHATSAPP_BRIDGE_API_KEY: str = ""               # API key / bearer token
    WHATSAPP_BRIDGE_HEADER_NAME: str = "Authorization"  # header carrying the key
    WHATSAPP_BRIDGE_SEND_ENDPOINT: str = "/send"         # POST endpoint for sending
    WHATSAPP_BRIDGE_HEALTH_ENDPOINT: str = "/health"     # GET endpoint for health check
    # Field names used in the bridge POST payload (the Baileys bridge in whatsapp-bridge expects "to"):
    WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY: str = "to"
    WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY: str = "message"

    # ── IMAP Configuration (for receiving email replies) ─────────────────────
    # Must point to the same inbox used by SMTP_FROM_EMAIL.
    IMAP_HOST: str = ""
    IMAP_PORT: int = 993
    IMAP_USERNAME: str = ""
    IMAP_PASSWORD: str = ""
    IMAP_USE_SSL: bool = True
    IMAP_MAILBOX: str = "INBOX"
    IMAP_POLL_INTERVAL_SECONDS: int = 30   # how often to check for new emails

    # ── Inbound webhook security ──────────────────────────────────────────────
    # Secret shared between the WhatsApp bridge and the FastAPI backend.
    # The bridge sends this in the X-Inbound-Secret header when pushing
    # incoming WhatsApp messages to /api/communicate/inbound/whatsapp.
    INBOUND_WEBHOOK_SECRET: str = ""

    # ── Authentication & RBAC Configuration ───────────────────────────────────
    # Session tokens are cryptographically random and stored hashed in PostgreSQL.
    AUTH_SESSION_EXPIRE_MINUTES: int = 480
    AUTH_COOKIE_NAME: str = "telecrm_session"
    AUTH_CSRF_COOKIE_NAME: str = "telecrm_csrf"
    # None = auto (True in production, False otherwise)
    AUTH_COOKIE_SECURE: Optional[bool] = None
    AUTH_COOKIE_SAMESITE: str = "lax"
    AUTH_LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 10
    AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 900
    AUTH_REGISTER_RATE_LIMIT_MAX_ATTEMPTS: int = 10
    AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS: int = 900
    BCRYPT_ROUNDS: int = 12

    # ── One-time Super Admin Bootstrap (read from environment only) ───────────
    # Never hardcode bootstrap credentials in source code or commit real values.
    SUPER_ADMIN_EMAIL: str = ""
    SUPER_ADMIN_INITIAL_PASSWORD: str = ""
    SUPER_ADMIN_FULL_NAME: str = "Super Admin"

    def get_cookie_secure(self) -> bool:
        if self.AUTH_COOKIE_SECURE is not None:
            return bool(self.AUTH_COOKIE_SECURE)
        return self.ENVIRONMENT.lower() == "production"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Ensure bare postgresql:// URLs explicitly use the installed psycopg2 driver.

        SQLAlchemy 2.1+ defaults bare postgresql:// URLs to psycopg (v3), while
        this project installs psycopg2-binary.
        """
        if isinstance(value, str) and value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg2://", 1)
        return value

    def get_cors_origins(self) -> List[str]:
        origins = [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        if self.DOMAIN_NAME:
            clean_domain = self.DOMAIN_NAME.strip().rstrip("/")
            # If protocol omitted, add both https and http
            if not clean_domain.startswith("http://") and not clean_domain.startswith("https://"):
                https_origin = f"https://{clean_domain}"
                http_origin = f"http://{clean_domain}"
                if https_origin not in origins:
                    origins.append(https_origin)
                if http_origin not in origins:
                    origins.append(http_origin)
            else:
                if clean_domain not in origins:
                    origins.append(clean_domain)
        return origins

    def get_sync_url(self) -> str:
        if self.TELECRM_SYNC_API_URL:
            return self.TELECRM_SYNC_API_URL
        eid = self.TELECRM_ENTERPRISE_ID
        return f"https://next.telecrm.in/autoupdate/v2/enterprise/{eid}/lead/search"

settings = Settings()
