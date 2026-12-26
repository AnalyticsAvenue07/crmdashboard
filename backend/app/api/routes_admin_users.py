"""
Super Admin User Access Management routes.
Every endpoint strictly requires an active SUPER_ADMIN session (HTTP 403 for ADMIN/ASSIGNEE).
"""
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_client_ip, require_super_admin
from app.models.user import User
from app.schemas.auth import (
    AdminUserActionResponse,
    AdminUserSummaryResponse,
    ApproveUserRequest,
    ChangeUserRoleRequest,
    PaginatedAdminUsersResponse,
    PaginatedAuditLogsResponse,
    RejectUserRequest,
    SuspendUserRequest,
)
from app.services.admin_user_service import (
    approve_user,
    change_user_role,
    get_user_summary,
    list_audit_logs,
    list_users,
    reject_user,
    restore_user,
    suspend_user,
)

router = APIRouter(prefix="/admin", tags=["User Access Management (Super Admin)"])


@router.get("/users/summary", response_model=AdminUserSummaryResponse)
def get_users_summary(
    db: Session = Depends(get_db),
    _actor: User = Depends(require_super_admin),
):
    return get_user_summary(db)


@router.get("/users", response_model=PaginatedAdminUsersResponse)
def get_users(
    status: Optional[str] = Query(
        None,
        description="Filter by account status: PENDING, ACTIVE, REJECTED, SUSPENDED, or ALL",
    ),
    search: Optional[str] = Query(None, description="Search by full name or email"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    _actor: User = Depends(require_super_admin),
):
    return list_users(
        db,
        account_status=status,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.post("/users/{user_id}/approve", response_model=AdminUserActionResponse)
def approve_pending_user(
    user_id: int,
    payload: ApproveUserRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_super_admin),
):
    item = approve_user(
        db,
        actor=actor,
        target_user_id=user_id,
        role=payload.role,
        ip_address=get_client_ip(request),
    )
    return AdminUserActionResponse(
        message=f"User approved with {item.role} access.",
        user=item,
    )


@router.post("/users/{user_id}/reject", response_model=AdminUserActionResponse)
def reject_pending_user(
    user_id: int,
    request: Request,
    payload: Optional[RejectUserRequest] = None,
    db: Session = Depends(get_db),
    actor: User = Depends(require_super_admin),
):
    item = reject_user(
        db,
        actor=actor,
        target_user_id=user_id,
        reason=payload.reason if payload else None,
        ip_address=get_client_ip(request),
    )
    return AdminUserActionResponse(
        message="User registration rejected.",
        user=item,
    )


@router.patch("/users/{user_id}/role", response_model=AdminUserActionResponse)
def update_user_role(
    user_id: int,
    payload: ChangeUserRoleRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_super_admin),
):
    item = change_user_role(
        db,
        actor=actor,
        target_user_id=user_id,
        new_role=payload.role,
        ip_address=get_client_ip(request),
    )
    return AdminUserActionResponse(
        message=f"User role updated to {item.role}.",
        user=item,
    )


@router.post("/users/{user_id}/suspend", response_model=AdminUserActionResponse)
def suspend_active_user(
    user_id: int,
    request: Request,
    payload: Optional[SuspendUserRequest] = None,
    db: Session = Depends(get_db),
    actor: User = Depends(require_super_admin),
):
    item = suspend_user(
        db,
        actor=actor,
        target_user_id=user_id,
        reason=payload.reason if payload else None,
        ip_address=get_client_ip(request),
    )
    return AdminUserActionResponse(
        message="User account suspended and active sessions revoked.",
        user=item,
    )


@router.post("/users/{user_id}/restore", response_model=AdminUserActionResponse)
def restore_suspended_user(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_super_admin),
):
    item = restore_user(
        db,
        actor=actor,
        target_user_id=user_id,
        ip_address=get_client_ip(request),
    )
    return AdminUserActionResponse(
        message="User account restored to ACTIVE status.",
        user=item,
    )


@router.get("/audit-logs", response_model=PaginatedAuditLogsResponse)
def get_audit_logs(
    action: Optional[str] = Query(None),
    target_user_id: Optional[int] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    _actor: User = Depends(require_super_admin),
):
    return list_audit_logs(
        db,
        action=action,
        target_user_id=target_user_id,
        page=page,
        page_size=page_size,
    )
