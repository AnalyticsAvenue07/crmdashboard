"""
Core cryptographic, password-validation, session-token, and rate-limiting utilities.
Uses bcrypt directly (cost configurable via settings.BCRYPT_ROUNDS) and stdlib secrets/hashlib.
"""
import hashlib
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict, List, Optional, Tuple

import bcrypt

from app.core.config import settings

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def is_valid_email(email: str) -> bool:
    normalized = normalize_email(email)
    return bool(normalized and len(normalized) <= 255 and EMAIL_RE.match(normalized))


def validate_password_strength(password: str) -> List[str]:
    """Return a list of unmet password strength rules (empty list means valid)."""
    errors: List[str] = []
    if not password or len(password) < 8:
        errors.append("Password must be at least 8 characters long.")
    if len(password) > 128:
        errors.append("Password must not exceed 128 characters.")
    if not re.search(r"[A-Z]", password):
        errors.append("Password must include at least one uppercase letter.")
    if not re.search(r"[a-z]", password):
        errors.append("Password must include at least one lowercase letter.")
    if not re.search(r"\d", password):
        errors.append("Password must include at least one number.")
    if not re.search(r"[^A-Za-z0-9\s]", password):
        errors.append("Password must include at least one special character.")
    return errors


def _to_bcrypt_bytes(plain_password: str) -> bytes:
    """Encode password to UTF-8 and enforce bcrypt's 72-byte limit safely."""
    return plain_password.encode("utf-8")[:72]


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using bcrypt with configurable cost factor."""
    rounds = max(4, min(14, int(settings.BCRYPT_ROUNDS or 12)))
    salt = bcrypt.gensalt(rounds=rounds)
    return bcrypt.hashpw(_to_bcrypt_bytes(plain_password), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return bcrypt.checkpw(
            _to_bcrypt_bytes(plain_password),
            password_hash.encode("utf-8"),
        )
    except (ValueError, TypeError):
        return False


def generate_session_token() -> str:
    """Generate a cryptographically random 256-bit opaque session token."""
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str) -> str:
    """Store only the SHA-256 hex digest of session tokens in the database."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_csrf_token() -> str:
    """Generate a cryptographically random CSRF double-submit token."""
    return secrets.token_urlsafe(32)


def constant_time_equals(a: Optional[str], b: Optional[str]) -> bool:
    if not a or not b:
        return False
    return secrets.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for auth endpoints."""

    def __init__(self) -> None:
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float, window_seconds: int) -> Deque[float]:
        bucket = self._buckets[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def check_and_record(
        self,
        key: str,
        max_attempts: int,
        window_seconds: int,
    ) -> Tuple[bool, int]:
        """
        Check if key is allowed and record this attempt.
        Returns (allowed, retry_after_seconds).
        """
        now = time.monotonic()
        with self._lock:
            bucket = self._prune(key, now, window_seconds)
            if len(bucket) >= max_attempts:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self, key: Optional[str] = None) -> None:
        with self._lock:
            if key is None:
                self._buckets.clear()
            else:
                self._buckets.pop(key, None)


login_rate_limiter = SlidingWindowRateLimiter()
register_rate_limiter = SlidingWindowRateLimiter()
