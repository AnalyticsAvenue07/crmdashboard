"""
Centralized FastAPI authentication & RBAC dependencies.
Every protected endpoint enforces account status, password-change status,
CSRF protection (for cookie-authenticated mutations), and role checks server-side.
"""
from datetime import datetime, timezone
from typing import Optional, Tuple

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import constant_time_equals, hash_session_token
from app.core.timezone import get_utc_now
from app.models.user import AccountStatus, User, UserRole, UserSession

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


def extract_session_token(request: Request) -> Tuple[Optional[str], str]:
    """
    Extract session token from Authorization Bearer header or HttpOnly session cookie.
    Returns (token, source) where source is 'bearer', 'cookie', or 'none'.
    """
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token, "bearer"

    cookie_token = request.cookies.get(settings.AUTH_COOKIE_NAME)
    if cookie_token:
        return cookie_token.strip(), "cookie"

    return None, "none"


def resolve_session_and_user(
    request: Request,
    db: Session,
    *,
    enforce_csrf: bool = True,
) -> Tuple[UserSession, User]:
    token, source = extract_session_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    token_hash = hash_session_token(token)
    session = (
        db.query(UserSession)
        .filter(UserSession.token_hash == token_hash)
        .first()
    )

    if not session or session.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session is invalid or has been revoked.",
        )

    now = get_utc_now()
    expires_at = _as_utc(session.expires_at)
    if expires_at is None or expires_at <= now:
        session.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has expired. Please log in again.",
        )

    # Double-submit CSRF verification for cookie-authenticated state-changing requests
    if enforce_csrf and source == "cookie" and request.method.upper() not in SAFE_METHODS:
        csrf_header = request.headers.get("x-csrf-token")
        csrf_cookie = request.cookies.get(settings.AUTH_CSRF_COOKIE_NAME)
        if (
            not constant_time_equals(csrf_header, session.csrf_token)
            or not constant_time_equals(csrf_cookie, session.csrf_token)
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF validation failed.",
            )

    user = db.query(User).filter(User.id == session.user_id).first()
    if not user:
        session.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )

    # Immediately deny rejected or suspended accounts even if a session existed
    if user.account_status == AccountStatus.REJECTED.value:
        session.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account registration was rejected.",
        )
    if user.account_status == AccountStatus.SUSPENDED.value:
        session.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended. Please contact the Super Admin.",
        )

    return session, user


def get_current_session_and_user(
    request: Request,
    db: Session = Depends(get_db),
) -> Tuple[UserSession, User]:
    """Dependency returning (UserSession, User) including PENDING & must_change_password users."""
    return resolve_session_and_user(request, db, enforce_csrf=True)


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """
    Returns authenticated User (allows PENDING for /auth/me & /auth/logout,
    and ACTIVE users with must_change_password=True for /auth/change-password).
    """
    _, user = resolve_session_and_user(request, db, enforce_csrf=True)
    return user


def require_approved_user(
    user: User = Depends(get_current_user),
) -> User:
    """
    Enforces that the user is ACTIVE, has an assigned valid role,
    and has completed any mandatory temporary password change.
    """
    if user.account_status == AccountStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is pending approval from the Super Admin.",
        )
    if user.account_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account does not have active access.",
        )
    if not user.role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No role has been assigned to your account.",
        )
    if user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password change required before accessing this resource.",
        )
    return user


def require_dashboard_read_access(
    user: User = Depends(require_approved_user),
) -> User:
    """Permits SUPER_ADMIN, ADMIN, and ASSIGNEE (read-only analytics)."""
    if user.role not in {
        UserRole.SUPER_ADMIN.value,
        UserRole.ADMIN.value,
        UserRole.ASSIGNEE.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dashboard read access is not permitted for your role.",
        )
    return user


def require_admin_or_super_admin(
    user: User = Depends(require_approved_user),
) -> User:
    """Permits SUPER_ADMIN and ADMIN only. Rejects ASSIGNEE with HTTP 403."""
    if user.role not in {UserRole.SUPER_ADMIN.value, UserRole.ADMIN.value}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required for this action.",
        )
    return user


def require_super_admin(
    user: User = Depends(require_approved_user),
) -> User:
    """Permits SUPER_ADMIN only. Rejects ADMIN and ASSIGNEE with HTTP 403."""
    if user.role != UserRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin privileges are required for this action.",
        )
    return user
