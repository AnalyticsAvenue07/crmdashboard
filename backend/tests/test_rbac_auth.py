"""
Comprehensive Authentication, Super Admin Bootstrap, RBAC, CSRF, Rate-Limiting,
and Audit Log Test Suite.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import (
    hash_password,
    login_rate_limiter,
    register_rate_limiter,
    verify_password,
)
from app.main import app
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.user import AccountStatus, AuthAuditLog, User, UserRole, UserSession
from app.scripts.bootstrap_super_admin import bootstrap_super_admin
from app.services.status_service import status_service

STRONG_PW = "StrongPass!123"
NEW_STRONG_PW = "UpdatedPass!456"
TEMP_PW = "12345678"


@pytest.fixture(autouse=True)
def reset_rate_limiters():
    login_rate_limiter.reset()
    register_rate_limiter.reset()
    yield
    login_rate_limiter.reset()
    register_rate_limiter.reset()


@pytest.fixture(scope="function")
def rbac_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = Session()
    status_service.init_cache(session)

    # Seed one campaign and one lead for analytics / communication tests
    camp = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Sep 01",
        telecrm_campaign_id="camp_rbac_01",
        platform="Facebook",
        source="Facebook",
        active=True,
    )
    session.add(camp)
    session.flush()
    lead = Lead(
        telecrm_lead_id="LEAD-RBAC-001",
        campaign_id=camp.id,
        created_on=datetime(2026, 9, 2, 10, 0, tzinfo=timezone.utc),
        name="Aarav Test",
        phone="+919876543210",
        email="aarav@example.com",
        assignee="Sales Rep",
        assignee_name="Sales Rep",
        current_status="Fresh Leads",
        data_origin="LIVE_TELECRM",
    )
    session.add(lead)
    session.commit()
    session.refresh(lead)

    try:
        yield {"db": session, "campaign": camp, "lead": lead}
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture(scope="function")
def make_client(rbac_db):
    db = rbac_db["db"]

    def _make():
        app.dependency_overrides[get_db] = lambda: db
        return TestClient(app)

    yield _make
    app.dependency_overrides.clear()


def _login_and_get_csrf(client: TestClient, email: str, password: str):
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    csrf = res.json()["csrf_token"]
    return res, {"X-CSRF-Token": csrf}


def _create_user(db, *, email: str, password: str, full_name: str = "Test User", role=None, status=AccountStatus.PENDING.value, must_change=False):
    u = User(
        full_name=full_name,
        email=email.lower(),
        password_hash=hash_password(password),
        role=role,
        account_status=status,
        must_change_password=must_change,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


# ─────────────────────────────────────────────────────────────────────────────
# 1. Super Admin Bootstrap Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_bootstrap_creates_and_is_idempotent(rbac_db):
    db = rbac_db["db"]
    outcome, user = bootstrap_super_admin(
        db,
        email="indconnect@analyticsavenue.in",
        initial_password=TEMP_PW,
        full_name="Initial Super Admin",
    )
    assert outcome == "CREATED"
    assert user is not None
    assert user.email == "indconnect@analyticsavenue.in"
    assert user.role == UserRole.SUPER_ADMIN.value
    assert user.account_status == AccountStatus.ACTIVE.value
    assert user.must_change_password is True
    assert user.password_hash != TEMP_PW
    assert verify_password(TEMP_PW, user.password_hash) is True

    # Running bootstrap again does NOT duplicate or overwrite password
    user.password_hash = hash_password(NEW_STRONG_PW)
    user.must_change_password = False
    db.commit()

    outcome2, user2 = bootstrap_super_admin(
        db,
        email="indconnect@analyticsavenue.in",
        initial_password=TEMP_PW,
        full_name="Attempted Overwrite",
    )
    assert outcome2 == "ALREADY_EXISTS"
    assert user2.id == user.id
    assert db.query(User).count() == 1
    assert verify_password(NEW_STRONG_PW, user2.password_hash) is True
    assert verify_password(TEMP_PW, user2.password_hash) is False

    audit = db.query(AuthAuditLog).filter(AuthAuditLog.action == "SUPER_ADMIN_BOOTSTRAPPED").all()
    assert len(audit) == 1
    assert TEMP_PW not in str(audit[0].details)


def test_bootstrap_refuses_to_promote_existing_user(rbac_db):
    db = rbac_db["db"]
    existing = _create_user(
        db,
        email="normal@example.com",
        password=STRONG_PW,
        role=UserRole.ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )
    outcome, user = bootstrap_super_admin(
        db,
        email="normal@example.com",
        initial_password=TEMP_PW,
    )
    assert outcome == "CONFLICT_EXISTING_USER"
    assert user is None
    db.refresh(existing)
    assert existing.role == UserRole.ADMIN.value


def test_bootstrap_missing_config(rbac_db):
    db = rbac_db["db"]
    outcome, user = bootstrap_super_admin(db, email="", initial_password="")
    assert outcome == "MISSING_CONFIG"
    assert user is None


# ─────────────────────────────────────────────────────────────────────────────
# 2. Authentication Lifecycle Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_register_login_pending_and_duplicate(make_client, rbac_db):
    db = rbac_db["db"]
    with make_client() as client:
        # Successful registration
        res = client.post(
            "/api/auth/register",
            json={
                "full_name": "New Applicant",
                "email": "Applicant@Example.com",
                "password": STRONG_PW,
                "confirm_password": STRONG_PW,
            },
        )
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["account_status"] == "PENDING"
        assert body["role"] is None
        assert "pending approval from the Super Admin" in body["message"]
        assert "password_hash" not in body

        # Duplicate email blocked
        dup = client.post(
            "/api/auth/register",
            json={
                "full_name": "Duplicate Applicant",
                "email": "applicant@example.com",
                "password": STRONG_PW,
                "confirm_password": STRONG_PW,
            },
        )
        assert dup.status_code == 409

        # Weak password rejected
        weak = client.post(
            "/api/auth/register",
            json={
                "full_name": "Weak User",
                "email": "weak@example.com",
                "password": "short",
                "confirm_password": "short",
            },
        )
        assert weak.status_code == 422

        # Pending user can log in and view /api/auth/me ONLY
        login_res, csrf_hdr = _login_and_get_csrf(client, "applicant@example.com", STRONG_PW)
        assert login_res.json()["user"]["account_status"] == "PENDING"
        assert login_res.json()["user"]["role"] is None
        assert "password_hash" not in login_res.text
        assert login_res.json()["access_token"] is None

        me = client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.json()["account_status"] == "PENDING"

        # Pending user BLOCKED from every protected CRM/lead/comm/admin endpoint
        assert client.get("/api/dashboard/summary").status_code == 403
        assert client.get("/api/campaigns").status_code == 403
        assert client.get("/api/leads").status_code == 403
        assert client.get("/api/organic/summary").status_code == 403
        assert client.get("/api/admin/users").status_code == 403
        assert client.post(
            f"/api/leads/{rbac_db['lead'].id}/communicate/whatsapp",
            json={"body": "hi"},
            headers=csrf_hdr,
        ).status_code == 403

        # Logout revokes session
        assert client.post("/api/auth/logout", headers=csrf_hdr).status_code == 200
        assert client.get("/api/auth/me").status_code == 401

        # Password never stored in plaintext
        user = db.query(User).filter(User.email == "applicant@example.com").first()
        assert user.password_hash != STRONG_PW
        assert verify_password(STRONG_PW, user.password_hash) is True


def test_invalid_password_and_rate_limiting(make_client, rbac_db):
    db = rbac_db["db"]
    _create_user(
        db,
        email="ratelimit@example.com",
        password=STRONG_PW,
        role=UserRole.ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )
    with patch.object(settings, "AUTH_LOGIN_RATE_LIMIT_MAX_ATTEMPTS", 3):
        with make_client() as client:
            for _ in range(3):
                r = client.post(
                    "/api/auth/login",
                    json={"email": "ratelimit@example.com", "password": "WrongPassword!1"},
                )
                assert r.status_code == 401
            r4 = client.post(
                "/api/auth/login",
                json={"email": "ratelimit@example.com", "password": "WrongPassword!1"},
            )
            assert r4.status_code == 429
            assert "Retry-After" in r4.headers


def test_forced_first_login_password_change(make_client, rbac_db):
    db = rbac_db["db"]
    bootstrap_super_admin(
        db,
        email="indconnect@analyticsavenue.in",
        initial_password=TEMP_PW,
    )
    with make_client() as client:
        res, csrf = _login_and_get_csrf(client, "indconnect@analyticsavenue.in", TEMP_PW)
        assert res.json()["must_change_password"] is True

        # Blocked from dashboard and admin routes until password is changed
        assert client.get("/api/dashboard/summary").status_code == 403
        assert client.get("/api/admin/users").status_code == 403

        # Cannot reuse temporary password
        same = client.post(
            "/api/auth/change-password",
            json={
                "current_password": TEMP_PW,
                "new_password": TEMP_PW,
                "confirm_password": TEMP_PW,
            },
            headers=csrf,
        )
        assert same.status_code == 422

        # Change to strong password
        ok = client.post(
            "/api/auth/change-password",
            json={
                "current_password": TEMP_PW,
                "new_password": NEW_STRONG_PW,
                "confirm_password": NEW_STRONG_PW,
            },
            headers=csrf,
        )
        assert ok.status_code == 200
        assert ok.json()["user"]["must_change_password"] is False

        # Now full super-admin access works
        assert client.get("/api/dashboard/summary").status_code == 200
        assert client.get("/api/admin/users").status_code == 200


def test_session_expiry_and_csrf_protection(make_client, rbac_db):
    db = rbac_db["db"]
    admin = _create_user(
        db,
        email="admin.sec@example.com",
        password=STRONG_PW,
        role=UserRole.ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )
    with make_client() as client:
        _, csrf = _login_and_get_csrf(client, admin.email, STRONG_PW)

        # Mutating cookie-authenticated request WITHOUT X-CSRF-Token is rejected
        bad_csrf = client.post("/api/sync/run")
        assert bad_csrf.status_code == 403
        assert "CSRF" in bad_csrf.json()["detail"]

        # Expire session in DB and confirm 401
        sess = db.query(UserSession).filter(UserSession.user_id == admin.id).first()
        sess.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
        assert client.get("/api/dashboard/summary").status_code == 401


def test_unauthenticated_requests_rejected(make_client, rbac_db):
    lead_id = rbac_db["lead"].id
    with make_client() as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/auth/me").status_code == 401
        assert client.get("/api/campaigns").status_code == 401
        assert client.get("/api/dashboard/summary").status_code == 401
        assert client.get("/api/leads").status_code == 401
        assert client.get("/api/organic/summary").status_code == 401
        assert client.get("/api/admin/users").status_code == 401
        assert client.post(f"/api/leads/{lead_id}/communicate/email", json={}).status_code == 401
        assert client.post(f"/api/leads/{lead_id}/communicate/whatsapp", json={}).status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# 3. Super Admin User Management & Lifecycle Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_super_admin_full_user_management_workflow(make_client, rbac_db):
    db = rbac_db["db"]
    sa = _create_user(
        db,
        email="super@example.com",
        password=STRONG_PW,
        full_name="Super Admin",
        role=UserRole.SUPER_ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )
    p_admin = _create_user(db, email="want.admin@example.com", password=STRONG_PW, full_name="Want Admin")
    p_assignee = _create_user(db, email="want.assignee@example.com", password=STRONG_PW, full_name="Want Assignee")
    p_reject = _create_user(db, email="want.reject@example.com", password=STRONG_PW, full_name="Want Reject")

    with make_client() as client:
        _, csrf = _login_and_get_csrf(client, sa.email, STRONG_PW)

        # List pending
        pending_res = client.get("/api/admin/users?status=PENDING")
        assert pending_res.status_code == 200
        assert pending_res.json()["total"] == 3

        # Cannot approve self or assign SUPER_ADMIN
        assert client.post(f"/api/admin/users/{sa.id}/approve", json={"role": "ADMIN"}, headers=csrf).status_code == 400
        assert client.post(f"/api/admin/users/{p_admin.id}/approve", json={"role": "SUPER_ADMIN"}, headers=csrf).status_code == 422

        # Approve as ADMIN
        app_admin = client.post(
            f"/api/admin/users/{p_admin.id}/approve",
            json={"role": "ADMIN"},
            headers=csrf,
        )
        assert app_admin.status_code == 200
        assert app_admin.json()["user"]["account_status"] == "ACTIVE"
        assert app_admin.json()["user"]["role"] == "ADMIN"

        # Approve as ASSIGNEE
        app_assg = client.post(
            f"/api/admin/users/{p_assignee.id}/approve",
            json={"role": "ASSIGNEE"},
            headers=csrf,
        )
        assert app_assg.status_code == 200
        assert app_assg.json()["user"]["account_status"] == "ACTIVE"
        assert app_assg.json()["user"]["role"] == "ASSIGNEE"

        # Reject pending user
        rej = client.post(
            f"/api/admin/users/{p_reject.id}/reject",
            json={"reason": "Not an authorized employee"},
            headers=csrf,
        )
        assert rej.status_code == 200
        assert rej.json()["user"]["account_status"] == "REJECTED"

        # Change ADMIN -> ASSIGNEE
        chg = client.patch(
            f"/api/admin/users/{p_admin.id}/role",
            json={"role": "ASSIGNEE"},
            headers=csrf,
        )
        assert chg.status_code == 200
        assert chg.json()["user"]["role"] == "ASSIGNEE"

        # Suspend & Restore
        susp = client.post(
            f"/api/admin/users/{p_assignee.id}/suspend",
            json={"reason": "Temporary leave"},
            headers=csrf,
        )
        assert susp.status_code == 200
        assert susp.json()["user"]["account_status"] == "SUSPENDED"

        rest = client.post(
            f"/api/admin/users/{p_assignee.id}/restore",
            headers=csrf,
        )
        assert rest.status_code == 200
        assert rest.json()["user"]["account_status"] == "ACTIVE"

        # Cannot suspend self
        assert client.post(f"/api/admin/users/{sa.id}/suspend", json={}, headers=csrf).status_code == 400

        # Audit logs recorded every action
        audit = client.get("/api/admin/audit-logs?page_size=50")
        assert audit.status_code == 200
        actions = {row["action"] for row in audit.json()["items"]}
        assert {
            "USER_APPROVED",
            "USER_REJECTED",
            "ROLE_CHANGED",
            "USER_SUSPENDED",
            "USER_RESTORED",
        }.issubset(actions)


def test_rejected_and_suspended_cannot_access(make_client, rbac_db):
    db = rbac_db["db"]
    rejected = _create_user(
        db,
        email="rej@example.com",
        password=STRONG_PW,
        status=AccountStatus.REJECTED.value,
    )
    active = _create_user(
        db,
        email="susp@example.com",
        password=STRONG_PW,
        role=UserRole.ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )
    sa = _create_user(
        db,
        email="sa2@example.com",
        password=STRONG_PW,
        role=UserRole.SUPER_ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )

    with make_client() as client_rej:
        assert client_rej.post("/api/auth/login", json={"email": rejected.email, "password": STRONG_PW}).status_code == 403

    with make_client() as client_user, make_client() as client_sa:
        _login_and_get_csrf(client_user, active.email, STRONG_PW)
        assert client_user.get("/api/dashboard/summary").status_code == 200

        _, sa_csrf = _login_and_get_csrf(client_sa, sa.email, STRONG_PW)
        assert client_sa.post(f"/api/admin/users/{active.id}/suspend", json={}, headers=sa_csrf).status_code == 200

        # Existing session is immediately revoked!
        assert client_user.get("/api/dashboard/summary").status_code == 401
        # Cannot log in while suspended
        assert client_user.post("/api/auth/login", json={"email": active.email, "password": STRONG_PW}).status_code == 403


# ─────────────────────────────────────────────────────────────────────────────
# 4. ADMIN & ASSIGNEE RBAC Enforcement Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_admin_permissions_and_restrictions(make_client, rbac_db):
    db = rbac_db["db"]
    lead_id = rbac_db["lead"].id
    admin = _create_user(
        db,
        email="admin@example.com",
        password=STRONG_PW,
        role=UserRole.ADMIN.value,
        status=AccountStatus.ACTIVE.value,
    )
    pending = _create_user(db, email="pending2@example.com", password=STRONG_PW)

    with make_client() as client:
        _, csrf = _login_and_get_csrf(client, admin.email, STRONG_PW)

        # Normal CRM & lead access permitted
        assert client.get("/api/campaigns").status_code == 200
        assert client.get("/api/dashboard/summary").status_code == 200
        assert client.get("/api/leads").status_code == 200
        assert client.get(f"/api/leads/{lead_id}").status_code == 200
        assert client.get(f"/api/leads/{lead_id}/communicate").status_code == 200
        assert client.get("/api/organic/leads").status_code == 200

        # Mocked email & WhatsApp allowed for ADMIN
        with patch("app.services.communication_service.send_email") as mock_email:
            mock_email.return_value = (True, "smtp-1", None)
            r_email = client.post(
                f"/api/leads/{lead_id}/communicate/email",
                json={"subject": "Hello", "body": "Welcome", "idempotency_key": "k-admin-email-1"},
                headers=csrf,
            )
            assert r_email.status_code == 200

        with patch("app.services.communication_service.send_whatsapp") as mock_wa:
            mock_wa.return_value = (True, "wa-1", None, "SENT")
            r_wa = client.post(
                f"/api/leads/{lead_id}/communicate/whatsapp",
                json={"body": "Hello WA", "idempotency_key": "k-admin-wa-1"},
                headers=csrf,
            )
            assert r_wa.status_code == 200

        # Super Admin endpoints strictly forbidden (403)
        assert client.get("/api/admin/users").status_code == 403
        assert client.get("/api/admin/audit-logs").status_code == 403
        assert client.post(f"/api/admin/users/{pending.id}/approve", json={"role": "ADMIN"}, headers=csrf).status_code == 403
        assert client.patch(f"/api/admin/users/{pending.id}/role", json={"role": "ASSIGNEE"}, headers=csrf).status_code == 403
        assert client.post(f"/api/admin/users/{pending.id}/suspend", json={}, headers=csrf).status_code == 403
        assert client.get("/api/debug/status-lineage").status_code == 403


def test_assignee_strictly_read_only_analytics(make_client, rbac_db):
    db = rbac_db["db"]
    lead_id = rbac_db["lead"].id
    assignee = _create_user(
        db,
        email="assignee@example.com",
        password=STRONG_PW,
        role=UserRole.ASSIGNEE.value,
        status=AccountStatus.ACTIVE.value,
    )
    pending = _create_user(db, email="pending3@example.com", password=STRONG_PW)

    with make_client() as client:
        _, csrf = _login_and_get_csrf(client, assignee.email, STRONG_PW)

        # Permitted read-only dashboard analytics
        assert client.get("/api/campaigns").status_code == 200
        assert client.get("/api/dashboard/summary").status_code == 200
        assert client.get("/api/dashboard/created-on-cohorts").status_code == 200
        assert client.get("/api/dashboard/current-status").status_code == 200
        assert client.get("/api/dashboard/assignees").status_code == 200
        assert client.get("/api/organic/summary").status_code == 200
        assert client.get("/api/organic/status-distribution").status_code == 200
        assert client.get("/api/sync/status").status_code == 200
        assert client.get("/api/export/overview?format=csv").status_code == 200

        # Strictly FORBIDDEN direct API calls (must all return 403)
        assert client.get("/api/leads").status_code == 403
        assert client.get(f"/api/leads/{lead_id}").status_code == 403
        assert client.get(f"/api/leads/{lead_id}/timeline").status_code == 403
        assert client.get("/api/dashboard/assignees/Sales%20Rep/leads").status_code == 403
        assert client.get("/api/organic/leads").status_code == 403
        assert client.get(f"/api/organic/leads/{lead_id}").status_code == 403
        assert client.get("/api/export/leads?format=csv").status_code == 403
        assert client.get("/api/export/organic-leads?format=csv").status_code == 403
        assert client.get("/api/export/sync-monitor?format=csv").status_code == 403
        assert client.get(f"/api/leads/{lead_id}/communicate").status_code == 403
        assert client.get("/api/leads/communicate/templates").status_code == 403
        assert client.post(
            f"/api/leads/{lead_id}/communicate/email",
            json={"subject": "Hack", "body": "Nope", "idempotency_key": "k-assg-e"},
            headers=csrf,
        ).status_code == 403
        assert client.post(
            f"/api/leads/{lead_id}/communicate/whatsapp",
            json={"body": "Nope", "idempotency_key": "k-assg-w"},
            headers=csrf,
        ).status_code == 403
        assert client.post("/api/sync/run", headers=csrf).status_code == 403
        assert client.post("/api/organic/sync", headers=csrf).status_code == 403
        assert client.post("/api/sync/seed-demo", headers=csrf).status_code == 403
        assert client.get("/api/admin/users").status_code == 403
        assert client.post(f"/api/admin/users/{pending.id}/approve", json={"role": "ADMIN"}, headers=csrf).status_code == 403
        assert client.patch(f"/api/admin/users/{assignee.id}/role", json={"role": "ADMIN"}, headers=csrf).status_code == 403
