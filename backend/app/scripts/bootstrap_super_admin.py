"""
One-time, idempotent CLI bootstrap for the initial Super Admin account.

Usage inside the backend container (credentials come from environment variables):
    python -m app.scripts.bootstrap_super_admin

Security guarantees:
  - Reads SUPER_ADMIN_EMAIL, SUPER_ADMIN_INITIAL_PASSWORD, SUPER_ADMIN_FULL_NAME
    from environment / settings only. No credentials are hardcoded in source code.
  - Stores only a bcrypt hash in PostgreSQL.
  - Sets must_change_password=True so the temporary password must be changed
    immediately after first login.
  - Idempotent: if the exact SUPER_ADMIN account already exists and is ACTIVE,
    exits cleanly without modifying the account or overwriting its password.
  - Never silently promotes an existing non-super-admin account.
  - Never prints passwords, hashes, or secrets to stdout or logs.
"""
import logging
import sys
from typing import Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password, is_valid_email, normalize_email
from app.core.timezone import get_utc_now
from app.models.user import AccountStatus, User, UserRole
from app.services.auth_service import record_audit_event

logger = logging.getLogger("telecrm_analytics.bootstrap")


def bootstrap_super_admin(
    db: Session,
    *,
    email: Optional[str] = None,
    initial_password: Optional[str] = None,
    full_name: Optional[str] = None,
) -> Tuple[str, Optional[User]]:
    """
    Create the initial Super Admin account idempotently.

    Returns (outcome, user) where outcome is one of:
      - "CREATED"
      - "ALREADY_EXISTS"
      - "MISSING_CONFIG"
      - "INVALID_EMAIL"
      - "CONFLICT_EXISTING_USER"
      - "CONFLICT_OTHER_SUPER_ADMIN"
    """
    raw_email = email if email is not None else settings.SUPER_ADMIN_EMAIL
    raw_password = (
        initial_password
        if initial_password is not None
        else settings.SUPER_ADMIN_INITIAL_PASSWORD
    )
    raw_name = (
        full_name
        if full_name is not None
        else (settings.SUPER_ADMIN_FULL_NAME or "Super Admin")
    )

    clean_email = normalize_email(raw_email)
    clean_name = (raw_name or "Super Admin").strip() or "Super Admin"

    if not clean_email or not raw_password:
        return "MISSING_CONFIG", None

    if not is_valid_email(clean_email):
        return "INVALID_EMAIL", None

    existing = db.query(User).filter(User.email == clean_email).first()
    if existing:
        if (
            existing.role == UserRole.SUPER_ADMIN.value
            and existing.account_status == AccountStatus.ACTIVE.value
        ):
            # Idempotent: do NOT overwrite password or fields
            return "ALREADY_EXISTS", existing
        # Refuse to silently promote or overwrite a conflicting account
        return "CONFLICT_EXISTING_USER", None

    other_super_admin = (
        db.query(User).filter(User.role == UserRole.SUPER_ADMIN.value).first()
    )
    if other_super_admin:
        # Refuse to silently create a second super admin or overwrite existing config
        return "CONFLICT_OTHER_SUPER_ADMIN", None

    now = get_utc_now()
    user = User(
        full_name=clean_name,
        email=clean_email,
        password_hash=hash_password(raw_password),
        role=UserRole.SUPER_ADMIN.value,
        account_status=AccountStatus.ACTIVE.value,
        must_change_password=True,
        approved_at=now,
        approved_by=None,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    db.flush()

    record_audit_event(
        db,
        action="SUPER_ADMIN_BOOTSTRAPPED",
        actor_user_id=None,
        target_user_id=user.id,
        new_role=UserRole.SUPER_ADMIN.value,
        new_status=AccountStatus.ACTIVE.value,
        details={"email": clean_email, "must_change_password": True},
        ip_address="cli-bootstrap",
    )
    db.commit()
    db.refresh(user)
    return "CREATED", user


def main() -> int:
    db = SessionLocal()
    try:
        outcome, user = bootstrap_super_admin(db)
        if outcome == "CREATED":
            print(
                f"Super Admin bootstrapped successfully (id={user.id}, email={user.email}). "
                "Password change is required on first login."
            )
            return 0
        if outcome == "ALREADY_EXISTS":
            print(
                f"Super Admin already exists (id={user.id}, email={user.email}). "
                "No changes were made."
            )
            return 0
        if outcome == "MISSING_CONFIG":
            print(
                "ERROR: SUPER_ADMIN_EMAIL and SUPER_ADMIN_INITIAL_PASSWORD must be set "
                "in the environment before running bootstrap.",
                file=sys.stderr,
            )
            return 1
        if outcome == "INVALID_EMAIL":
            print(
                "ERROR: SUPER_ADMIN_EMAIL is not a valid email address.",
                file=sys.stderr,
            )
            return 1
        if outcome == "CONFLICT_EXISTING_USER":
            print(
                "ERROR: An account with SUPER_ADMIN_EMAIL already exists with a different "
                "role or status. Refusing to promote or overwrite it.",
                file=sys.stderr,
            )
            return 1
        if outcome == "CONFLICT_OTHER_SUPER_ADMIN":
            print(
                "ERROR: Another SUPER_ADMIN account already exists. Refusing to overwrite "
                "existing super-admin configuration.",
                file=sys.stderr,
            )
            return 1
        print(f"ERROR: Unexpected bootstrap outcome: {outcome}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
