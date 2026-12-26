import logging
import re
import sys
from app.core.config import settings

class SensitiveDataFilter(logging.Filter):
    """Filter that masks tokens and auth headers to prevent accidental secret leakage."""
    def __init__(self, token_to_mask: str = ""):
        super().__init__()
        self.token_to_mask = token_to_mask.strip() if token_to_mask else ""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            # Mask Bearer tokens
            record.msg = re.sub(r"Bearer\s+[A-Za-z0-9_\-:]+", "Bearer [REDACTED_TOKEN]", record.msg)
            # Mask specific configured token
            if self.token_to_mask and len(self.token_to_mask) > 6:
                record.msg = record.msg.replace(self.token_to_mask, "[REDACTED_TOKEN]")
        return True

def setup_logging():
    log_level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)
    
    formatter = logging.Formatter(
        fmt="%(asctime)s [%(levelname)s] [%(name)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S"
    )

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)
    handler.addFilter(SensitiveDataFilter(settings.TELECRM_ACCESS_TOKEN))
    # Add SMTP password masking if configured
    if settings.SMTP_PASSWORD:
        handler.addFilter(SensitiveDataFilter(settings.SMTP_PASSWORD))
    if settings.WHATSAPP_BRIDGE_API_KEY:
        handler.addFilter(SensitiveDataFilter(settings.WHATSAPP_BRIDGE_API_KEY))
    if settings.INBOUND_WEBHOOK_SECRET:
        handler.addFilter(SensitiveDataFilter(settings.INBOUND_WEBHOOK_SECRET))
    if settings.SUPER_ADMIN_INITIAL_PASSWORD:
        handler.addFilter(SensitiveDataFilter(settings.SUPER_ADMIN_INITIAL_PASSWORD))

    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)
    # Remove existing handlers to avoid duplicate logs
    root_logger.handlers.clear()
    root_logger.addHandler(handler)

    # Silence overly verbose third-party loggers
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
    logging.getLogger("apscheduler").setLevel(logging.INFO)

logger = logging.getLogger("telecrm_analytics")
