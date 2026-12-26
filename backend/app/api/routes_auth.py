"""
Authentication routes: registration, login, logout, current profile, password change.
No public endpoint allows creating a SUPER_ADMIN or assigning a role.
"""
from typing import Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import (
    get_client_ip,
    get_current_session_and_user,
    get_current_user,
    resolve_session_and_user,
)
from app.core.security import (
    login_rate_limiter,
    normalize_email,
    register_rate_limiter,
)
from app.models.user import User, UserSession
from app.schemas.auth import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    LoginResponse,
    LogoutResponse,
    RegisterRequest,
    RegisterResponse,
    UserProfileResponse,
)
from app.services.auth_service import (
    authenticate_user,
    change_user_password,
    clear_auth_cookies,
    logout_session,
    register_user,
    set_auth_cookies,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

PENDING_REGISTRATION_MESSAGE = (
    "Your account has been created successfully. "
    "Access is pending approval from the Super Admin."
)


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Public self-registration endpoint.
    Always assigns account_status='PENDING' and role=None.
    """
    ip = get_client_ip(request)
    allowed, retry_after = register_rate_limiter.check_and_record(
        f"register:ip:{ip}",
        max_attempts=settings.AUTH_REGISTER_RATE_LIMIT_MAX_ATTEMPTS,
        window_seconds=settings.AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many registration attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = register_user(
        db,
        full_name=payload.full_name,
        email=payload.email,
        password=payload.password,
        confirm_password=payload.confirm_password,
        ip_address=ip,
    )
    return RegisterResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        account_status=user.account_status,
        role=user.role,
        message=PENDING_REGISTRATION_MESSAGE,
    )


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Authenticate user credentials and issue an HttpOnly session cookie + CSRF cookie.
    - ACTIVE users receive full session scoped to their DB role.
    - PENDING users receive a restricted session allowing only /auth/me and /auth/logout.
    - REJECTED / SUSPENDED users receive HTTP 403.
    """
    ip = get_client_ip(request)
    clean_email = normalize_email(payload.email)
    window = settings.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS
    max_attempts = settings.AUTH_LOGIN_RATE_LIMIT_MAX_ATTEMPTS

    allowed_ip, retry_ip = login_rate_limiter.check_and_record(
        f"login:ip:{ip}",
        max_attempts=max_attempts * 3,
        window_seconds=window,
    )
    if not allowed_ip:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please try again later.",
            headers={"Retry-After": str(retry_ip)},
        )

    allowed_acct, retry_acct = login_rate_limiter.check_and_record(
        f"login:acct:{ip}:{clean_email}",
        max_attempts=max_attempts,
        window_seconds=window,
    )
    if not allowed_acct:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts for this account. Please try again later.",
            headers={"Retry-After": str(retry_acct)},
        )

    user, user_session, raw_token = authenticate_user(
        db,
        email=payload.email,
        password=payload.password,
        ip_address=ip,
        user_agent=request.headers.get("user-agent"),
    )

    # Clear per-account rate limit bucket on successful login
    login_rate_limiter.reset(f"login:acct:{ip}:{clean_email}")

    max_age = max(15, int(settings.AUTH_SESSION_EXPIRE_MINUTES or 480)) * 60
    set_auth_cookies(response, raw_token, user_session.csrf_token, max_age)

    if user.account_status == "PENDING":
        msg = "Your account is pending approval from the Super Admin."
    elif user.must_change_password:
        msg = "Password change required before accessing the dashboard."
    else:
        msg = "Login successful."

    return LoginResponse(
        user=UserProfileResponse.model_validate(user),
        access_token=None,  # Session token stays strictly inside HttpOnly cookie
        csrf_token=user_session.csrf_token,
        expires_at=user_session.expires_at,
        must_change_password=bool(user.must_change_password),
        message=msg,
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Revoke the current session (if active) and clear auth cookies."""
    session: Optional[UserSession] = None
    user: Optional[User] = None
    try:
        session, user = resolve_session_and_user(request, db, enforce_csrf=True)
    except HTTPException as exc:
        # If CSRF explicitly failed on an active cookie session, surface the 403
        if exc.status_code == status.HTTP_403_FORBIDDEN and "CSRF" in str(exc.detail):
            raise
        # Otherwise clear stale cookies gracefully
        clear_auth_cookies(response)
        return LogoutResponse(message="Logged out successfully.")

    logout_session(db, session=session, user=user, ip_address=get_client_ip(request))
    clear_auth_cookies(response)
    return LogoutResponse(message="Logged out successfully.")


@router.get("/me", response_model=UserProfileResponse)
def get_me(user: User = Depends(get_current_user)):
    """Return the authenticated user's profile and current account status/role."""
    return UserProfileResponse.model_validate(user)


@router.post("/change-password", response_model=ChangePasswordResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    session_and_user: Tuple[UserSession, User] = Depends(get_current_session_and_user),
):
    """
    Change the authenticated ACTIVE user's password.
    Clears must_change_password and revokes all other active sessions.
    """
    current_session, user = session_and_user
    updated = change_user_password(
        db,
        user=user,
        current_session=current_session,
        current_password=payload.current_password,
        new_password=payload.new_password,
        confirm_password=payload.confirm_password,
        ip_address=get_client_ip(request),
    )
    return ChangePasswordResponse(
        message="Password updated successfully.",
        user=UserProfileResponse.model_validate(updated),
    )
