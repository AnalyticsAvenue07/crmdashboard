"""
Authentication & RBAC database models.
Dedicated tables separate from TeleCRM's synced `assignees` table.
"""
from enum import Enum
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.core.timezone import get_utc_now

JsonType = JSON().with_variant(JSONB(), "postgresql")


class UserRole(str, Enum):
    SUPER_ADMIN = "SUPER_ADMIN"
    ADMIN = "ADMIN"
    ASSIGNEE = "ASSIGNEE"


class AccountStatus(str, Enum):
    PENDING = "PENDING"
    ACTIVE = "ACTIVE"
    REJECTED = "REJECTED"
    SUSPENDED = "SUSPENDED"


ASSIGNABLE_ROLES = {UserRole.ADMIN.value, UserRole.ASSIGNEE.value}
ALL_ROLES = {r.value for r in UserRole}
ALL_ACCOUNT_STATUSES = {s.value for s in AccountStatus}


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=True, index=True)
    account_status = Column(
        String(20),
        nullable=False,
        default=AccountStatus.PENDING.value,
        index=True,
    )
    must_change_password = Column(Boolean, nullable=False, default=False)
    rejection_reason = Column(String(500), nullable=True)
    suspension_reason = Column(String(500), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    approved_by = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=get_utc_now,
        onupdate=get_utc_now,
        nullable=False,
    )

    sessions = relationship(
        "UserSession",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    approver = relationship("User", remote_side=[id], foreign_keys=[approved_by])

    __table_args__ = (
        CheckConstraint(
            "role IS NULL OR role IN ('SUPER_ADMIN', 'ADMIN', 'ASSIGNEE')",
            name="ck_users_role_valid",
        ),
        CheckConstraint(
            "account_status IN ('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED')",
            name="ck_users_status_valid",
        ),
        CheckConstraint(
            "account_status != 'ACTIVE' OR role IS NOT NULL",
            name="ck_users_active_has_role",
        ),
        Index("ix_users_status_role", "account_status", "role"),
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    csrf_token = Column(String(64), nullable=False)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(500), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    last_seen_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    user = relationship("User", back_populates="sessions")

    __table_args__ = (
        Index("ix_user_sessions_user_active", "user_id", "revoked_at"),
    )


class AuthAuditLog(Base):
    __tablename__ = "auth_audit_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    actor_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    target_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    action = Column(String(64), nullable=False, index=True)
    previous_role = Column(String(20), nullable=True)
    new_role = Column(String(20), nullable=True)
    previous_status = Column(String(20), nullable=True)
    new_status = Column(String(20), nullable=True)
    details = Column(JsonType, nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=get_utc_now,
        nullable=False,
        index=True,
    )

    actor = relationship("User", foreign_keys=[actor_user_id])
    target = relationship("User", foreign_keys=[target_user_id])

    __table_args__ = (
        Index("ix_auth_audit_target_created", "target_user_id", "created_at"),
        Index("ix_auth_audit_action_created", "action", "created_at"),
    )
