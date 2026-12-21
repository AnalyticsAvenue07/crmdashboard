from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from app.core.config import settings

APP_TIMEZONE = ZoneInfo(settings.TIMEZONE)
UTC_TIMEZONE = timezone.utc

def get_ist_now() -> datetime:
    """Return current datetime in application timezone (IST)."""
    return datetime.now(APP_TIMEZONE)

def get_utc_now() -> datetime:
    """Return current datetime in UTC timezone."""
    return datetime.now(UTC_TIMEZONE)

def to_ist(dt: datetime) -> datetime:
    """Convert any aware or naive datetime to application timezone (IST)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        # Assume naive datetime is in UTC
        dt = dt.replace(tzinfo=UTC_TIMEZONE)
    return dt.astimezone(APP_TIMEZONE)

def to_utc(dt: datetime) -> datetime:
    """Convert any datetime to UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=APP_TIMEZONE)
    return dt.astimezone(UTC_TIMEZONE)

def to_ist_date(dt: datetime) -> date:
    """
    Convert a datetime to calendar date in IST.
    Critical for avoiding UTC date boundary errors!
    Example: 2026-09-02 23:30 IST -> date(2026, 9, 2)
    """
    if dt is None:
        return None
    ist_dt = to_ist(dt)
    return ist_dt.date()

def ist_date_start_of_day_utc(d: date) -> datetime:
    """
    Given a calendar date in IST, return the start of day (00:00:00.000000 IST) converted to UTC.
    """
    start_ist = datetime.combine(d, time.min, tzinfo=APP_TIMEZONE)
    return start_ist.astimezone(UTC_TIMEZONE)

def ist_date_end_of_day_utc(d: date) -> datetime:
    """
    Given a calendar date in IST, return the end of day (23:59:59.999999 IST) converted to UTC.
    This defines the end-of-day evaluation boundary!
    """
    end_ist = datetime.combine(d, time(23, 59, 59, 999999), tzinfo=APP_TIMEZONE)
    return end_ist.astimezone(UTC_TIMEZONE)

def format_ist(dt: datetime, fmt: str = "%d %b %Y, %I:%M %p IST") -> str:
    """Format datetime in IST."""
    if dt is None:
        return ""
    ist_dt = to_ist(dt)
    return ist_dt.strftime(fmt)
