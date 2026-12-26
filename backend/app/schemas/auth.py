"""
Pydantic schemas for authentication, user profile, super-admin user management, and audit logs.
Never includes `password_hash`, session tokens, or secrets in any response schema.
"""
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


AssignableRoleLiteral = Literal["ADMIN", "ASSIGNEE"]


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)
    confirm_password: str = Field(..., min_length=1, max_length=128)


class RegisterResponse(BaseModel):
    id: int
    full_name: str
    email: str
    account_status: str
    role: Optional[str] = None
    message: str


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: Optional[str] = None
    account_status: str
    must_change_password: bool
    approved_at: Optional[datetime] = None
    approved_by: Optional[int] = None
    last_login_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    rejection_reason: Optional[str] = None
    suspension_reason: Optional[str] = None


class LoginResponse(BaseModel):
    user: UserProfileResponse
    access_token: Optional[str] = None
    csrf_token: str
    expires_at: datetime
    must_change_password: bool
    message: str


class LogoutResponse(BaseModel):
    message: str


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)


class ChangePasswordResponse(BaseModel):
    message: str
    user: UserProfileResponse


# ─────────────────────────────────────────────────────────────────────────────
# Super Admin — User Access Management
# ─────────────────────────────────────────────────────────────────────────────

class AdminUserItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: Optional[str] = None
    account_status: str
    must_change_password: bool
    rejection_reason: Optional[str] = None
    suspension_reason: Optional[str] = None
    approved_at: Optional[datetime] = None
    approved_by: Optional[int] = None
    approved_by_email: Optional[str] = None
    last_login_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class AdminUserSummaryResponse(BaseModel):
    total_users: int
    pending_count: int
    active_count: int
    rejected_count: int
    suspended_count: int
    super_admin_count: int
    admin_count: int
    assignee_count: int


class PaginatedAdminUsersResponse(BaseModel):
    items: List[AdminUserItem]
    total: int
    page: int
    page_size: int
    total_pages: int
    summary: AdminUserSummaryResponse


class ApproveUserRequest(BaseModel):
    role: AssignableRoleLiteral


class RejectUserRequest(BaseModel):
    reason: Optional[str] = Field(None, max_length=500)


class ChangeUserRoleRequest(BaseModel):
    role: AssignableRoleLiteral


class SuspendUserRequest(BaseModel):
    reason: Optional[str] = Field(None, max_length=500)


class AdminUserActionResponse(BaseModel):
    message: str
    user: AdminUserItem


class AuditLogItem(BaseModel):
    id: int
    actor_user_id: Optional[int] = None
    actor_email: Optional[str] = None
    actor_name: Optional[str] = None
    target_user_id: Optional[int] = None
    target_email: Optional[str] = None
    target_name: Optional[str] = None
    action: str
    previous_role: Optional[str] = None
    new_role: Optional[str] = None
    previous_status: Optional[str] = None
    new_status: Optional[str] = None
    details: Optional[Dict[str, Any]] = None
    ip_address: Optional[str] = None
    created_at: datetime


class PaginatedAuditLogsResponse(BaseModel):
    items: List[AuditLogItem]
    total: int
    page: int
    page_size: int
    total_pages: int
