"""
Super Admin user access management service.
Enforces strict invariants:
  - Only active SUPER_ADMIN can invoke these actions (enforced by router dependency too).
  - No self-approval, self-rejection, self-role-change, or self-suspension.
  - SUPER_ADMIN role cannot be assigned or modified via API.
  - All state transitions are validated, atomic, and recorded in auth_audit_logs.
"""
import math
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.timezone import get_utc_now
from app.models.user import (
    ASSIGNABLE_ROLES,
    ALL_ACCOUNT_STATUSES,
    AccountStatus,
    AuthAuditLog,
    User,
    UserRole,
)
from app.schemas.auth import (
    AdminUserItem,
    AdminUserSummaryResponse,
    AuditLogItem,
    PaginatedAdminUsersResponse,
    PaginatedAuditLogsResponse,
)
from app.services.auth_service import record_audit_event, revoke_all_user_sessions


def _build_user_item(user: User, approver_emails: Dict[int, str]) -> AdminUserItem:
    return AdminUserItem(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        account_status=user.account_status,
        must_change_password=bool(user.must_change_password),
        rejection_reason=user.rejection_reason,
        suspension_reason=user.suspension_reason,
        approved_at=user.approved_at,
        approved_by=user.approved_by,
        approved_by_email=approver_emails.get(user.approved_by) if user.approved_by else None,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


def get_user_summary(db: Session) -> AdminUserSummaryResponse:
    total = db.query(func.count(User.id)).scalar() or 0
    pending = (
        db.query(func.count(User.id))
        .filter(User.account_status == AccountStatus.PENDING.value)
        .scalar()
        or 0
    )
    active = (
        db.query(func.count(User.id))
        .filter(User.account_status == AccountStatus.ACTIVE.value)
        .scalar()
        or 0
    )
    rejected = (
        db.query(func.count(User.id))
        .filter(User.account_status == AccountStatus.REJECTED.value)
        .scalar()
        or 0
    )
    suspended = (
        db.query(func.count(User.id))
        .filter(User.account_status == AccountStatus.SUSPENDED.value)
        .scalar()
        or 0
    )
    super_admins = (
        db.query(func.count(User.id))
        .filter(User.role == UserRole.SUPER_ADMIN.value)
        .scalar()
        or 0
    )
    admins = (
        db.query(func.count(User.id))
        .filter(User.role == UserRole.ADMIN.value)
        .scalar()
        or 0
    )
    assignees = (
        db.query(func.count(User.id))
        .filter(User.role == UserRole.ASSIGNEE.value)
        .scalar()
        or 0
    )
    return AdminUserSummaryResponse(
        total_users=total,
        pending_count=pending,
        active_count=active,
        rejected_count=rejected,
        suspended_count=suspended,
        super_admin_count=super_admins,
        admin_count=admins,
        assignee_count=assignees,
    )


def list_users(
    db: Session,
    *,
    account_status: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
) -> PaginatedAdminUsersResponse:
    query = db.query(User)

    if account_status and account_status.upper() != "ALL":
        normalized_status = account_status.upper().strip()
        if normalized_status not in ALL_ACCOUNT_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid status filter: {account_status}",
            )
        query = query.filter(User.account_status == normalized_status)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(User.full_name).like(term),
                func.lower(User.email).like(term),
            )
        )

    total = query.count()
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size
    users = (
        query.order_by(User.created_at.desc(), User.id.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    approver_ids = {u.approved_by for u in users if u.approved_by}
    approver_emails: Dict[int, str] = {}
    if approver_ids:
        approvers = db.query(User.id, User.email).filter(User.id.in_(approver_ids)).all()
        approver_emails = {row.id: row.email for row in approvers}

    return PaginatedAdminUsersResponse(
        items=[_build_user_item(u, approver_emails) for u in users],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        summary=get_user_summary(db),
    )


def _get_target_user(db: Session, user_id: int) -> User:
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )
    return target


def _ensure_assignable_role(role: str) -> str:
    clean_role = (role or "").upper().strip()
    if clean_role not in ASSIGNABLE_ROLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only ADMIN or ASSIGNEE roles can be assigned.",
        )
    return clean_role


def approve_user(
    db: Session,
    *,
    actor: User,
    target_user_id: int,
    role: str,
    ip_address: Optional[str] = None,
) -> AdminUserItem:
    if actor.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Users cannot approve their own account.",
        )

    clean_role = _ensure_assignable_role(role)
    target = _get_target_user(db, target_user_id)

    if target.role == UserRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin accounts cannot be modified through this endpoint.",
        )

    if target.account_status != AccountStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only PENDING accounts can be approved (current status: {target.account_status}).",
        )

    prev_role = target.role
    prev_status = target.account_status
    now = get_utc_now()

    target.role = clean_role
    target.account_status = AccountStatus.ACTIVE.value
    target.rejection_reason = None
    target.suspension_reason = None
    target.approved_at = now
    target.approved_by = actor.id
    target.updated_at = now

    record_audit_event(
        db,
        action="USER_APPROVED",
        actor_user_id=actor.id,
        target_user_id=target.id,
        previous_role=prev_role,
        new_role=clean_role,
        previous_status=prev_status,
        new_status=AccountStatus.ACTIVE.value,
        details={"target_email": target.email},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(target)
    return _build_user_item(target, {actor.id: actor.email})


def reject_user(
    db: Session,
    *,
    actor: User,
    target_user_id: int,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> AdminUserItem:
    if actor.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Users cannot reject their own account.",
        )

    target = _get_target_user(db, target_user_id)
    if target.role == UserRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin accounts cannot be rejected.",
        )

    if target.account_status != AccountStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only PENDING accounts can be rejected (current status: {target.account_status}).",
        )

    clean_reason = (reason or "").strip()[:500] or None
    prev_role = target.role
    prev_status = target.account_status

    target.account_status = AccountStatus.REJECTED.value
    target.role = None
    target.rejection_reason = clean_reason
    target.updated_at = get_utc_now()

    revoked_count = revoke_all_user_sessions(db, target.id)

    record_audit_event(
        db,
        action="USER_REJECTED",
        actor_user_id=actor.id,
        target_user_id=target.id,
        previous_role=prev_role,
        new_role=None,
        previous_status=prev_status,
        new_status=AccountStatus.REJECTED.value,
        details={"reason": clean_reason, "sessions_revoked": revoked_count},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(target)
    return _build_user_item(target, {})


def change_user_role(
    db: Session,
    *,
    actor: User,
    target_user_id: int,
    new_role: str,
    ip_address: Optional[str] = None,
) -> AdminUserItem:
    if actor.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Users cannot modify their own role.",
        )

    clean_role = _ensure_assignable_role(new_role)
    target = _get_target_user(db, target_user_id)

    if target.role == UserRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin role cannot be modified through this endpoint.",
        )

    if target.account_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only ACTIVE users can have their role changed.",
        )

    if target.role == clean_role:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"User already has the {clean_role} role.",
        )

    prev_role = target.role
    target.role = clean_role
    target.updated_at = get_utc_now()

    record_audit_event(
        db,
        action="ROLE_CHANGED",
        actor_user_id=actor.id,
        target_user_id=target.id,
        previous_role=prev_role,
        new_role=clean_role,
        previous_status=target.account_status,
        new_status=target.account_status,
        details={"target_email": target.email},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(target)

    approver_emails: Dict[int, str] = {}
    if target.approved_by:
        approver = db.query(User.email).filter(User.id == target.approved_by).first()
        if approver:
            approver_emails[target.approved_by] = approver.email
    return _build_user_item(target, approver_emails)


def suspend_user(
    db: Session,
    *,
    actor: User,
    target_user_id: int,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> AdminUserItem:
    if actor.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Users cannot suspend their own account.",
        )

    target = _get_target_user(db, target_user_id)
    if target.role == UserRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin accounts cannot be suspended.",
        )

    if target.account_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only ACTIVE accounts can be suspended (current status: {target.account_status}).",
        )

    clean_reason = (reason or "").strip()[:500] or None
    prev_status = target.account_status

    target.account_status = AccountStatus.SUSPENDED.value
    target.suspension_reason = clean_reason
    target.updated_at = get_utc_now()

    revoked_count = revoke_all_user_sessions(db, target.id)

    record_audit_event(
        db,
        action="USER_SUSPENDED",
        actor_user_id=actor.id,
        target_user_id=target.id,
        previous_role=target.role,
        new_role=target.role,
        previous_status=prev_status,
        new_status=AccountStatus.SUSPENDED.value,
        details={"reason": clean_reason, "sessions_revoked": revoked_count},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(target)

    approver_emails: Dict[int, str] = {}
    if target.approved_by:
        approver = db.query(User.email).filter(User.id == target.approved_by).first()
        if approver:
            approver_emails[target.approved_by] = approver.email
    return _build_user_item(target, approver_emails)


def restore_user(
    db: Session,
    *,
    actor: User,
    target_user_id: int,
    ip_address: Optional[str] = None,
) -> AdminUserItem:
    if actor.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Users cannot restore their own account.",
        )

    target = _get_target_user(db, target_user_id)
    if target.role == UserRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin accounts cannot be modified through this endpoint.",
        )

    if target.account_status != AccountStatus.SUSPENDED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only SUSPENDED accounts can be restored (current status: {target.account_status}).",
        )

    if target.role not in ASSIGNABLE_ROLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account does not have a valid assignable role to restore.",
        )

    prev_status = target.account_status
    target.account_status = AccountStatus.ACTIVE.value
    target.suspension_reason = None
    target.updated_at = get_utc_now()

    record_audit_event(
        db,
        action="USER_RESTORED",
        actor_user_id=actor.id,
        target_user_id=target.id,
        previous_role=target.role,
        new_role=target.role,
        previous_status=prev_status,
        new_status=AccountStatus.ACTIVE.value,
        details={"target_email": target.email},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(target)

    approver_emails: Dict[int, str] = {}
    if target.approved_by:
        approver = db.query(User.email).filter(User.id == target.approved_by).first()
        if approver:
            approver_emails[target.approved_by] = approver.email
    return _build_user_item(target, approver_emails)


def list_audit_logs(
    db: Session,
    *,
    action: Optional[str] = None,
    target_user_id: Optional[int] = None,
    page: int = 1,
    page_size: int = 25,
) -> PaginatedAuditLogsResponse:
    query = db.query(AuthAuditLog)
    if action and action.strip() and action.upper() != "ALL":
        query = query.filter(AuthAuditLog.action == action.strip().upper())
    if target_user_id is not None:
        query = query.filter(AuthAuditLog.target_user_id == target_user_id)

    total = query.count()
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    rows = (
        query.order_by(AuthAuditLog.created_at.desc(), AuthAuditLog.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    user_ids = set()
    for r in rows:
        if r.actor_user_id:
            user_ids.add(r.actor_user_id)
        if r.target_user_id:
            user_ids.add(r.target_user_id)

    user_map: Dict[int, Dict[str, str]] = {}
    if user_ids:
        for uid, email, full_name in (
            db.query(User.id, User.email, User.full_name)
            .filter(User.id.in_(user_ids))
            .all()
        ):
            user_map[uid] = {"email": email, "full_name": full_name}

    items: List[AuditLogItem] = []
    for r in rows:
        actor_info = user_map.get(r.actor_user_id, {}) if r.actor_user_id else {}
        target_info = user_map.get(r.target_user_id, {}) if r.target_user_id else {}
        items.append(
            AuditLogItem(
                id=r.id,
                actor_user_id=r.actor_user_id,
                actor_email=actor_info.get("email"),
                actor_name=actor_info.get("full_name"),
                target_user_id=r.target_user_id,
                target_email=target_info.get("email"),
                target_name=target_info.get("full_name"),
                action=r.action,
                previous_role=r.previous_role,
                new_role=r.new_role,
                previous_status=r.previous_status,
                new_status=r.new_status,
                details=r.details,
                ip_address=r.ip_address,
                created_at=r.created_at,
            )
        )

    return PaginatedAuditLogsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
