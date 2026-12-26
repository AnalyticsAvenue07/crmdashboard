"""
Authentication service: registration, login, session issuance/revocation,
password change, and immutable audit logging.
Never logs or stores plaintext passwords or raw session tokens.
"""
import logging
from datetime import timedelta
from typing import Any, Dict, Optional, Tuple

from fastapi import HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    generate_csrf_token,
    generate_session_token,
    hash_password,
    hash_session_token,
    is_valid_email,
    normalize_email,
    validate_password_strength,
    verify_password,
)
from app.core.timezone import get_utc_now
from app.models.user import AccountStatus, AuthAuditLog, User, UserSession

logger = logging.getLogger("telecrm_analytics.auth")


def record_audit_event(
    db: Session,
    *,
    action: str,
    actor_user_id: Optional[int] = None,
    target_user_id: Optional[int] = None,
    previous_role: Optional[str] = None,
    new_role: Optional[str] = None,
    previous_status: Optional[str] = None,
    new_status: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> AuthAuditLog:
    entry = AuthAuditLog(
        actor_user_id=actor_user_id,
        target_user_id=target_user_id,
        action=action,
        previous_role=previous_role,
        new_role=new_role,
        previous_status=previous_status,
        new_status=new_status,
        details=details,
        ip_address=ip_address,
        created_at=get_utc_now(),
    )
    db.add(entry)
    return entry


def set_auth_cookies(
    response: Response,
    raw_session_token: str,
    csrf_token: str,
    max_age_seconds: int,
) -> None:
    secure = settings.get_cookie_secure()
    samesite = settings.AUTH_COOKIE_SAMESITE or "lax"

    response.set_cookie(
        key=settings.AUTH_COOKIE_NAME,
        value=raw_session_token,
        max_age=max_age_seconds,
        httponly=True,
        secure=secure,
        samesite=samesite,
        path="/",
    )
    response.set_cookie(
        key=settings.AUTH_CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=max_age_seconds,
        httponly=False,
        secure=secure,
        samesite=samesite,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    secure = settings.get_cookie_secure()
    samesite = settings.AUTH_COOKIE_SAMESITE or "lax"
    response.delete_cookie(
        key=settings.AUTH_COOKIE_NAME,
        path="/",
        secure=secure,
        samesite=samesite,
        httponly=True,
    )
    response.delete_cookie(
        key=settings.AUTH_CSRF_COOKIE_NAME,
        path="/",
        secure=secure,
        samesite=samesite,
    )


def revoke_all_user_sessions(
    db: Session,
    user_id: int,
    exclude_session_id: Optional[int] = None,
) -> int:
    now = get_utc_now()
    query = db.query(UserSession).filter(
        UserSession.user_id == user_id,
        UserSession.revoked_at.is_(None),
    )
    if exclude_session_id is not None:
        query = query.filter(UserSession.id != exclude_session_id)
    count = query.update({"revoked_at": now}, synchronize_session=False)
    return count


def register_user(
    db: Session,
    *,
    full_name: str,
    email: str,
    password: str,
    confirm_password: str,
    ip_address: Optional[str] = None,
) -> User:
    clean_name = (full_name or "").strip()
    if len(clean_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Full name must be at least 2 characters.",
        )

    clean_email = normalize_email(email)
    if not is_valid_email(clean_email):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a valid email address.",
        )

    if password != confirm_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Passwords do not match.",
        )

    pw_errors = validate_password_strength(password)
    if pw_errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=" ".join(pw_errors),
        )

    existing = db.query(User).filter(User.email == clean_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    now = get_utc_now()
    user = User(
        full_name=clean_name,
        email=clean_email,
        password_hash=hash_password(password),
        role=None,  # Strictly unassigned until Super Admin approves
        account_status=AccountStatus.PENDING.value,
        must_change_password=False,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    db.flush()

    record_audit_event(
        db,
        action="USER_REGISTERED",
        actor_user_id=user.id,
        target_user_id=user.id,
        new_role=None,
        new_status=AccountStatus.PENDING.value,
        details={"email": clean_email},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(user)
    logger.info("USER_REGISTERED | user_id=%s", user.id)
    return user


def authenticate_user(
    db: Session,
    *,
    email: str,
    password: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> Tuple[User, UserSession, str]:
    clean_email = normalize_email(email)
    user = db.query(User).filter(User.email == clean_email).first()

    # Always run generic error on invalid email/password to prevent user enumeration
    if not user or not verify_password(password, user.password_hash):
        record_audit_event(
            db,
            action="LOGIN_FAILED",
            actor_user_id=user.id if user else None,
            target_user_id=user.id if user else None,
            details={"email": clean_email, "reason": "invalid_credentials"},
            ip_address=ip_address,
        )
        db.commit()
        logger.warning("LOGIN_FAILED | reason=invalid_credentials")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.account_status == AccountStatus.REJECTED.value:
        record_audit_event(
            db,
            action="LOGIN_FAILED",
            actor_user_id=user.id,
            target_user_id=user.id,
            details={"reason": "account_rejected"},
            ip_address=ip_address,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account registration was rejected. Please contact the Super Admin.",
        )

    if user.account_status == AccountStatus.SUSPENDED.value:
        record_audit_event(
            db,
            action="LOGIN_FAILED",
            actor_user_id=user.id,
            target_user_id=user.id,
            details={"reason": "account_suspended"},
            ip_address=ip_address,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended. Please contact the Super Admin.",
        )

    now = get_utc_now()
    expire_minutes = max(15, int(settings.AUTH_SESSION_EXPIRE_MINUTES or 480))
    expires_at = now + timedelta(minutes=expire_minutes)

    raw_token = generate_session_token()
    csrf_token = generate_csrf_token()

    user_session = UserSession(
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        csrf_token=csrf_token,
        ip_address=(ip_address or "")[:64] or None,
        user_agent=(user_agent or "")[:500] or None,
        expires_at=expires_at,
        created_at=now,
        last_seen_at=now,
    )
    db.add(user_session)
    user.last_login_at = now

    record_audit_event(
        db,
        action="LOGIN_SUCCESS",
        actor_user_id=user.id,
        target_user_id=user.id,
        new_role=user.role,
        new_status=user.account_status,
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(user)
    db.refresh(user_session)
    logger.info(
        "LOGIN_SUCCESS | user_id=%s | status=%s | role=%s",
        user.id,
        user.account_status,
        user.role or "UNASSIGNED",
    )
    return user, user_session, raw_token


def logout_session(
    db: Session,
    *,
    session: Optional[UserSession],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> None:
    if session and session.revoked_at is None:
        session.revoked_at = get_utc_now()
    if user:
        record_audit_event(
            db,
            action="LOGOUT",
            actor_user_id=user.id,
            target_user_id=user.id,
            ip_address=ip_address,
        )
    db.commit()


def change_user_password(
    db: Session,
    *,
    user: User,
    current_session: UserSession,
    current_password: str,
    new_password: str,
    confirm_password: str,
    ip_address: Optional[str] = None,
) -> User:
    if user.account_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only active accounts can change passwords.",
        )

    if not verify_password(current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    if new_password != confirm_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New passwords do not match.",
        )

    if current_password == new_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New password must be different from your current password.",
        )

    pw_errors = validate_password_strength(new_password)
    if pw_errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=" ".join(pw_errors),
        )

    was_forced = bool(user.must_change_password)
    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    user.updated_at = get_utc_now()

    # Revoke all OTHER sessions on password change
    revoked_count = revoke_all_user_sessions(
        db,
        user.id,
        exclude_session_id=current_session.id,
    )

    record_audit_event(
        db,
        action="PASSWORD_CHANGED",
        actor_user_id=user.id,
        target_user_id=user.id,
        previous_role=user.role,
        new_role=user.role,
        previous_status=user.account_status,
        new_status=user.account_status,
        details={"forced_initial_change": was_forced, "other_sessions_revoked": revoked_count},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(user)
    logger.info("PASSWORD_CHANGED | user_id=%s | forced=%s", user.id, was_forced)
    return user
