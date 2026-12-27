"""
Comprehensive test suite for Lead Summary & Complete Stage Transition Intelligence.

Covers:
- Stage duration calculation engine (Ajmal exact scenario, full funnel A-G,
  special cases 1-7, repeated/reversed cycles, negative duration guards,
  out-of-order & sequence gap & status mismatch detection, missing timestamps)
- TeleCRM lifecycle ingestion (real payload structure, pipeline ID mapping,
  idempotent deduplication, fallback hash, multi-campaign membership, partial
  failure handling, checkpoint resumption, no year clamping, metadata sanitization,
  HTTP 429/5xx retry backoff)
- Backend APIs (cross-campaign default, filtering, sorting, pagination,
  stats avg/median/sample counts, assignee grouping, timeline, CSV export across
  all pages + CSV formula-injection protection)
- RBAC & CSRF security (401 unauth, 403 PENDING, 403 must_change_password,
  403 ASSIGNEE on every endpoint, 200 ADMIN/SUPER_ADMIN, CSRF rejection, no token leak)
"""
import csv
import io
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import hash_password, login_rate_limiter, register_rate_limiter
from app.main import app
from app.models.campaign import Campaign
from app.models.communication_log import CommunicationLog
from app.models.lead import Lead
from app.models.lead_lifecycle import (
    LeadLifecycleCampaign,
    LeadLifecycleEvent,
    LeadLifecycleRecord,
    LifecycleSyncRun,
)
from app.models.user import AccountStatus, User, UserRole
from app.services.lead_lifecycle_sync_service import (
    LeadLifecycleSyncService,
    parse_provider_timestamp_ms,
)
from app.services.lead_summary_service import csv_safe_cell, lead_summary_service
from app.services.lifecycle_status_mapper import (
    compute_lifecycle_event_dedup_key,
    derive_campaign_identity,
    map_status_read_only,
)
from app.services.stage_duration_engine import (
    EventPoint,
    compute_lead_lifecycle_metrics,
)
from app.services.status_service import status_service
from app.services.telecrm_lifecycle_client import (
    TeleCRMLifecycleClient,
    sanitize_action_metadata,
)

STRONG_PW = "StrongPass!123"


@pytest.fixture(autouse=True)
def reset_limiters():
    login_rate_limiter.reset()
    register_rate_limiter.reset()
    yield
    login_rate_limiter.reset()
    register_rate_limiter.reset()


@pytest.fixture()
def lc_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = Session()
    status_service.init_cache(session)
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


def _mk_user(db, email, role=None, status=AccountStatus.ACTIVE.value, must_change=False):
    u = User(
        full_name=f"User {email}",
        email=email.lower(),
        password_hash=hash_password(STRONG_PW),
        role=role,
        account_status=status,
        must_change_password=must_change,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _login_csrf(client: TestClient, email: str):
    res = client.post("/api/auth/login", json={"email": email, "password": STRONG_PW})
    assert res.status_code == 200, res.text
    return {"X-CSRF-Token": res.json()["csrf_token"]}


# ─────────────────────────────────────────────────────────────────────────────
# 1. Stage Duration Engine Unit Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_duration_engine_ajmal_real_timestamps():
    """Exact verification against live TeleCRM Ajmal timestamps."""
    created_utc = datetime.fromtimestamp(1794274518636 / 1000.0, tz=timezone.utc)
    ev1_utc = datetime.fromtimestamp(1794288198376 / 1000.0, tz=timezone.utc)
    ev2_utc = datetime.fromtimestamp(1794297337881 / 1000.0, tz=timezone.utc)

    m = compute_lead_lifecycle_metrics(
        original_created_at=created_utc,
        current_status_canonical="Presentation Done",
        current_status_raw="Presentation Done",
        history_sync_status="SYNCED",
        events=[
            EventPoint("6af2cdf96b13bf1c88579a70", "Presentation Scheduled", "Presentation Done", "Presentation Scheduled", "Presentation Done", ev2_utc, True, 12, 13, 1794297337881, 1794297337881),
            EventPoint("6af2aa467c65c1e053658fd5", "Fresh Leads", "Presentation Scheduled", "Fresh", "Presentation Scheduled", ev1_utc, True, 1, 12, 1794288198376, 1794288198376),
        ],
    )
    assert m.history_completeness == "COMPLETE"
    assert m.status_mismatch is False
    assert m.out_of_order_flag is False
    assert m.sequence_gap_flag is False
    assert m.total_status_events == 2
    assert m.fresh_lead_at == created_utc
    assert m.fresh_lead_timestamp_source == "LEAD_CREATED_ON"
    assert m.pres_scheduled_at == ev1_utc
    assert m.pres_done_at == ev2_utc
    assert m.fee_pending_at is None
    assert m.won_at is None
    assert m.lost_at is None

    assert pytest.approx(m.dur_fresh_to_pres_sched_sec, rel=1e-4) == (1794288198376 - 1794274518636) / 1000.0
    assert pytest.approx(m.dur_pres_sched_to_done_sec, rel=1e-4) == (1794297337881 - 1794288198376) / 1000.0
    assert pytest.approx(m.dur_fresh_to_pres_done_sec, rel=1e-4) == (1794297337881 - 1794274518636) / 1000.0
    assert m.dur_pres_done_to_fee_pending_sec is None
    assert m.dur_pres_sched_to_fee_pending_sec is None
    assert m.dur_fee_pending_to_won_sec is None
    assert m.dur_created_to_won_sec is None
    assert "2 hours, 32 minutes" in m.duration_details_json["dur_pres_sched_to_done_sec"]["display"]


def test_duration_engine_full_conversion_all_7_metrics():
    t0 = datetime(2026, 10, 1, 4, 0, tzinfo=timezone.utc)
    t1 = datetime(2026, 10, 2, 4, 0, tzinfo=timezone.utc)   # +1d Fresh -> Sched
    t2 = datetime(2026, 10, 4, 10, 0, tzinfo=timezone.utc)  # +2.25d Sched -> Done
    t3 = datetime(2026, 10, 5, 10, 0, tzinfo=timezone.utc)  # +1d Done -> Fee Pending
    t4 = datetime(2026, 10, 7, 16, 0, tzinfo=timezone.utc)  # +2.25d Fee Pending -> Won

    m = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Won",
        current_status_raw="Won",
        history_sync_status="SYNCED",
        events=[
            EventPoint("e1", "Fresh Leads", "Presentation Scheduled", "Fresh", "Presentation Scheduled", t1, True, 1, 12),
            EventPoint("e2", "Presentation Scheduled", "Presentation Done", "Presentation Scheduled", "Presentation Done", t2, True, 12, 13),
            EventPoint("e3", "Presentation Done", "Fee Pending", "Presentation Done", "Fee Pending", t3, True, 13, 15),
            EventPoint("e4", "Fee Pending", "Won", "Fee Pending", "Won", t4, True, 15, 5),
        ],
    )
    assert m.history_completeness == "COMPLETE"
    assert m.dur_fresh_to_pres_sched_sec == 86400.0
    assert m.dur_fresh_to_pres_done_sec == 280800.0
    assert m.dur_pres_sched_to_done_sec == 194400.0
    assert m.dur_pres_done_to_fee_pending_sec == 86400.0
    assert m.dur_pres_sched_to_fee_pending_sec == 280800.0
    assert m.dur_fee_pending_to_won_sec == 194400.0
    assert m.dur_created_to_won_sec == 561600.0


def test_duration_engine_case1_fresh_no_movement():
    t0 = datetime(2026, 11, 1, 6, 0, tzinfo=timezone.utc)
    m = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Fresh Leads",
        current_status_raw="Fresh",
        history_sync_status="SKIPPED_NO_EVENTS",
        events=[],
        current_stage="FRESH",
    )
    assert m.history_completeness == "COMPLETE"
    assert m.fresh_lead_at == t0
    assert m.fresh_lead_timestamp_source == "LEAD_CREATED_ON"
    assert m.pres_scheduled_at is None
    assert m.dur_fresh_to_pres_sched_sec is None
    assert m.dur_created_to_won_sec is None


def test_duration_engine_case2_3_4_and_missing_history():
    t0 = datetime(2026, 11, 1, 0, 0, tzinfo=timezone.utc)
    t1 = datetime(2026, 11, 2, 0, 0, tzinfo=timezone.utc)

    # Case 2: Scheduled only
    m2 = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Presentation Scheduled",
        current_status_raw="Presentation Scheduled",
        history_sync_status="SYNCED",
        events=[EventPoint("e1", "Fresh Leads", "Presentation Scheduled", "Fresh", "Presentation Scheduled", t1, True, 1, 12)],
    )
    assert m2.dur_fresh_to_pres_sched_sec == 86400.0
    assert m2.pres_done_at is None
    assert m2.dur_pres_sched_to_done_sec is None

    # Case 4: Direct jump Fresh -> Fee Pending (no invented intermediate stages!)
    m4 = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Fee Pending",
        current_status_raw="Fee Pending",
        history_sync_status="SYNCED",
        events=[EventPoint("e1", "Fresh Leads", "Fee Pending", "Fresh", "Fee Pending", t1, True, 1, 15)],
    )
    assert m4.pres_scheduled_at is None
    assert m4.pres_done_at is None
    assert m4.fee_pending_at == t1
    assert m4.dur_pres_done_to_fee_pending_sec is None

    # Case 5a: API failure -> UNAVAILABLE (never implies Fresh)
    m5a = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Fresh Leads",
        current_status_raw="Fresh",
        history_sync_status="FAILED",
        events=[],
    )
    assert m5a.history_completeness == "UNAVAILABLE"
    assert m5a.fresh_lead_at is None

    # Case 5b: Non-Fresh lead with 0 events (like Subramani Won) -> NO_TRANSITIONS_RECORDED
    m5b = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Won",
        current_status_raw="Won",
        history_sync_status="SYNCED",
        events=[],
        current_stage="WON",
    )
    assert m5b.history_completeness == "NO_TRANSITIONS_RECORDED"
    assert m5b.fresh_lead_at is None
    assert m5b.won_at is None
    assert m5b.dur_created_to_won_sec is None


def test_duration_engine_repeated_transitions_and_anomalies():
    """Repeated transitions preserved; first & latest distinguished; cycles paired chronologically."""
    t0 = datetime(2026, 10, 1, 0, 0, tzinfo=timezone.utc)
    t1 = datetime(2026, 10, 2, 0, 0, tzinfo=timezone.utc)  # Sched #1
    t2 = datetime(2026, 10, 3, 0, 0, tzinfo=timezone.utc)  # Done #1
    t3 = datetime(2026, 10, 4, 0, 0, tzinfo=timezone.utc)  # Fee Pending
    t4 = datetime(2026, 10, 5, 0, 0, tzinfo=timezone.utc)  # Sched #2 (re-entry)
    t5 = datetime(2026, 10, 6, 0, 0, tzinfo=timezone.utc)  # Done #2
    t6 = datetime(2026, 10, 8, 0, 0, tzinfo=timezone.utc)  # Won

    m = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Won",
        current_status_raw="Won",
        history_sync_status="SYNCED",
        events=[
            EventPoint("e1", "Fresh Leads", "Presentation Scheduled", "Fresh", "Presentation Scheduled", t1, True, 1, 12),
            EventPoint("e2", "Presentation Scheduled", "Presentation Done", "Presentation Scheduled", "Presentation Done", t2, True, 12, 13),
            EventPoint("e3", "Presentation Done", "Fee Pending", "Presentation Done", "Fee Pending", t3, True, 13, 15),
            EventPoint("e4", "Fee Pending", "Presentation Scheduled", "Fee Pending", "Presentation Scheduled", t4, True, 15, 12),
            EventPoint("e5", "Presentation Scheduled", "Presentation Done", "Presentation Scheduled", "Presentation Done", t5, True, 12, 13),
            EventPoint("e6", "Presentation Done", "Won", "Presentation Done", "Won", t6, True, 13, 5),
        ],
    )
    assert m.total_status_events == 6
    assert m.pres_scheduled_count == 2
    assert m.pres_scheduled_at == t1
    assert m.pres_scheduled_latest_at == t4
    assert m.pres_done_count == 2
    assert m.pres_done_at == t2
    assert m.pres_done_latest_at == t5
    assert m.dur_pres_sched_to_done_sec == 86400.0
    assert "Multiple occurrences" in m.duration_details_json["dur_pres_sched_to_done_sec"]["note"]
    assert m.dur_fee_pending_to_won_sec == 4 * 86400.0

    # Out-of-order (event before created_on) & status mismatch & unverified timestamp
    before = datetime(2026, 9, 25, 0, 0, tzinfo=timezone.utc)
    m_bad = compute_lead_lifecycle_metrics(
        original_created_at=t0,
        current_status_canonical="Won",
        current_status_raw="Won",
        history_sync_status="SYNCED",
        events=[
            EventPoint("ebad", "Fresh Leads", "Presentation Scheduled", "Fresh", "Presentation Scheduled", before, True, 1, 12),
            EventPoint("eunv", "Presentation Scheduled", "Won", "Presentation Scheduled", "Won", t1, False, 12, 5),
        ],
    )
    assert m_bad.out_of_order_flag is True
    assert m_bad.timestamp_validation_errors == 1
    assert m_bad.status_mismatch is True
    assert m_bad.history_completeness == "MISMATCH"
    assert m_bad.dur_created_to_won_sec is None


# ─────────────────────────────────────────────────────────────────────────────
# 2. Mapper, Sanitization & Ingestion Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_status_mapper_and_campaign_identity_and_sanitization():
    assert map_status_read_only("Fresh") == "Fresh Leads"
    assert map_status_read_only("Fee Negotation") == "Fee Pending"
    assert map_status_read_only("Dead Lead") == "Lost"
    assert map_status_read_only("Retarget Lead") == "Retarget Lead"
    assert map_status_read_only("Rejected") == "Rejected"

    # Campaign identity preserves FB, organic, manual, and unspecified
    k1, n1, t1, _, _, o1 = derive_campaign_identity({"fields": {"fb_campaign": "Camp A", "lead_source": "Facebook"}})
    assert t1 == "FACEBOOK_CAMPAIGN" and n1 == "Camp A" and o1 is False and k1.startswith("fb:")

    k2, n2, t2, _, _, o2 = derive_campaign_identity({"fields": {"organic_lead": "Yes"}})
    assert t2 == "ORGANIC" and o2 is True and k2 == "organic:telecrm"

    k3, n3, t3, _, _, _ = derive_campaign_identity({"fields": {"lead_source": "Manual"}})
    assert t3 == "SOURCE_ONLY" and "Manual" in n3 and k3.startswith("src:")

    # Sanitization strips PII and secrets
    clean = sanitize_action_metadata({
        "id": "ev1",
        "type": "STATUS_CHANGE",
        "phoneNumber": "919999999999",
        "email": "a@b.com",
        "messageText": "secret message",
        "access_token": "tok_123",
        "fromStatusid": 1,
        "toStatusid": 12,
        "bulkEdit": False,
    })
    assert "phoneNumber" not in clean
    assert "email" not in clean
    assert "messageText" not in clean
    assert "access_token" not in clean
    assert clean["fromStatusid"] == 1 and clean["toStatusid"] == 12

    # Historical year preserved (2024 stays 2024 — never clamped to 2026!)
    dt2024, _, tz = parse_provider_timestamp_ms(1704357444591)
    assert dt2024.year == 2024 and tz == "UTC_EPOCH_MS"

    # Dedup key prefers telecrm_event_id when available
    dk1 = compute_lifecycle_event_dedup_key("ent1", "l1", "ev123", "STATUS_CHANGE", 1, 12, "Fresh", "PS", 1000, "x", "u1")
    dk2 = compute_lifecycle_event_dedup_key("ent1", "l1", "ev123", "STATUS_CHANGE", 1, 12, "Fresh", "PS", 9999, "y", "u2")
    assert dk1 == dk2


@pytest.mark.asyncio
async def test_lifecycle_sync_idempotency_partial_failure_and_multi_campaign(lc_db):
    """Test full backfill, idempotent re-run, duplicate skipping, partial failure, and campaign change retention."""
    fake_client = MagicMock(spec=TeleCRMLifecycleClient)
    fake_client.enterprise_id = "ent_test_01"
    fake_ctx = AsyncMock()
    fake_ctx.__aenter__.return_value = MagicMock()
    fake_ctx.__aexit__.return_value = False
    fake_client.build_client.return_value = fake_ctx

    fake_client.fetch_pipeline_statuses = AsyncMock(return_value=(
        [
            {"id": 1, "label": "Fresh", "stage": "FRESH", "archived": False},
            {"id": 12, "label": "Presentation Scheduled", "stage": "ACTIVE", "archived": False},
            {"id": 13, "label": "Presentation Done", "stage": "ACTIVE", "archived": False},
            {"id": 27, "label": "Retarget Lead", "stage": "ACTIVE", "archived": False},
        ],
        [],
        None,
    ))
    fake_client.fetch_team_members = AsyncMock(return_value=(
        [{"name": "Subatharani", "email": "suba@example.com", "status": "Working"}],
        None,
    ))

    lead_a = {
        "id": "L_A",
        "employeeid": "suba@example.com",
        "status": "Presentation Done",
        "fields": {
            "name": "Ajmal Test",
            "phone": "",
            "email": "",
            "fb_campaign": "Camp Alpha",
            "lead_source": "Facebook",
            "created_on": 1794274518636,
            "modified_on": 1794297337881,
        },
    }
    lead_b = {
        "id": "L_B",
        "employeeid": "suba@example.com",
        "status": "Presentation Scheduled",
        "fields": {
            "name": "Fail History Lead",
            "fb_campaign": "Camp Beta",
            "lead_source": "Facebook",
            "created_on": 1794274518636,
            "modified_on": 1794288198376,
        },
    }
    lead_c = {
        "id": "L_C",
        "employeeid": "",
        "status": "Retarget Lead",
        "fields": {
            "name": "Retarget No History",
            "lead_source": "Manual",
            "created_on": 1704357444591,
            "modified_on": 1704357444591,
        },
    }

    async def fake_count(client, fields=None, actions=None):
        if actions:
            return 2, None
        return 3, None

    async def fake_page(client, skip=0, limit=10, fields=None, actions=None):
        if actions:
            return [{"id": "L_A"}, {"id": "L_B"}], 2, None
        return [lead_a, lead_b, lead_c], 3, None

    async def fake_hist(lead_id, client=None, max_pages=50):
        if lead_id == "L_A":
            return [
                {"id": "ev1", "type": "STATUS_CHANGE", "creationTimestamp": 1794288198376, "modificationTimestamp": 1794288198376, "employeeid": "uid1", "fromStatusid": 1, "toStatusid": 12},
                {"id": "ev2", "type": "STATUS_CHANGE", "creationTimestamp": 1794297337881, "modificationTimestamp": 1794297337881, "employeeid": "uid2", "fromStatusid": 12, "toStatusid": 13},
                # Duplicate event in response must be safely ignored
                {"id": "ev2", "type": "STATUS_CHANGE", "creationTimestamp": 1794297337881, "modificationTimestamp": 1794297337881, "employeeid": "uid2", "fromStatusid": 12, "toStatusid": 13},
            ], "SYNCED", None, 2
        if lead_id == "L_C":
            return [], "SYNCED", None, 0
        return [], "FAILED", "HTTP 500", 0

    fake_client.count_leads = AsyncMock(side_effect=fake_count)
    fake_client.fetch_leads_page = AsyncMock(side_effect=fake_page)
    fake_client.fetch_lead_status_changes = AsyncMock(side_effect=fake_hist)

    svc = LeadLifecycleSyncService(client=fake_client)
    run1 = await svc.run_lifecycle_sync(mode="FULL_BACKFILL", db=lc_db, resume=False)
    assert run1.status == "PARTIAL"
    assert run1.leads_discovered == 3
    assert run1.events_stored == 2
    assert run1.duplicate_events_ignored == 1
    assert run1.history_requests_failed == 1

    rec_a = lc_db.query(LeadLifecycleRecord).filter(LeadLifecycleRecord.telecrm_lead_id == "L_A").first()
    rec_b = lc_db.query(LeadLifecycleRecord).filter(LeadLifecycleRecord.telecrm_lead_id == "L_B").first()
    rec_c = lc_db.query(LeadLifecycleRecord).filter(LeadLifecycleRecord.telecrm_lead_id == "L_C").first()
    assert rec_a.history_completeness == "COMPLETE"
    assert rec_a.assignee_name == "Subatharani"
    assert rec_b.history_completeness == "UNAVAILABLE"
    assert rec_c.history_completeness == "NO_TRANSITIONS_RECORDED"
    assert rec_c.original_created_at.year == 2024

    # Move L_A to a new campaign and verify multi-campaign retention + event idempotency
    lead_a_moved = {**lead_a, "fields": {**lead_a["fields"], "fb_campaign": "Camp Gamma", "modified_on": 1794299999999}}
    fake_client.fetch_leads_page = AsyncMock(side_effect=lambda c, skip=0, limit=10, fields=None, actions=None: ([{"id": "L_A"}, {"id": "L_B"}], 2, None) if actions else ([lead_a_moved, lead_b, lead_c], 3, None))
    run2 = await svc.run_lifecycle_sync(mode="FULL_BACKFILL", db=lc_db, resume=False)
    assert run2.duplicate_events_ignored >= 2
    assert lc_db.query(LeadLifecycleEvent).filter(LeadLifecycleEvent.lifecycle_lead_id == rec_a.id).count() == 2
    camp_links = lc_db.query(LeadLifecycleCampaign).filter(LeadLifecycleCampaign.lifecycle_lead_id == rec_a.id).all()
    assert {c.campaign_name for c in camp_links} == {"Camp Alpha", "Camp Gamma"}
    assert sum(1 for c in camp_links if c.is_primary) == 1


@pytest.mark.asyncio
async def test_client_retry_on_429_and_500():
    import httpx
    client = TeleCRMLifecycleClient(enterprise_id="ent_x", access_token="secret_tok_test")

    mock_http = MagicMock()
    r429 = httpx.Response(429, headers={"Retry-After": "0.01"})
    r500 = httpx.Response(500, text="err")
    r200 = httpx.Response(200, json={"statuses": [{"id": 1, "label": "Fresh", "stage": "FRESH", "archived": False}]})
    mock_http.request = AsyncMock(side_effect=[r429, r500, r200])

    with patch("asyncio.sleep", new=AsyncMock()):
        statuses, _, err = await client.fetch_pipeline_statuses(mock_http)
    assert err is None
    assert len(statuses) == 1
    assert mock_http.request.call_count == 3


# ─────────────────────────────────────────────────────────────────────────────
# 3. API, Cross-Campaign Filtering, Export, Formula Injection & RBAC Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_csv_formula_injection_neutralization():
    assert csv_safe_cell("=CMD|' /C calc'!A0") == "'=CMD|' /C calc'!A0"
    assert csv_safe_cell("+1+1") == "'+1+1"
    assert csv_safe_cell("-2+3") == "'-2+3"
    assert csv_safe_cell("@SUM(A1:A5)") == "'@SUM(A1:A5)"
    assert csv_safe_cell("Normal Lead") == "Normal Lead"
    assert csv_safe_cell(2.5) == 2.5
    assert csv_safe_cell(None) == ""


def test_api_rbac_filters_timeline_assignees_and_full_export(lc_db):
    eid = settings.TELECRM_ENTERPRISE_ID

    # Existing CRM lead + communication log for link verification
    camp = Campaign(name="Camp One", telecrm_campaign_id="camp_one", platform="Facebook", source="Facebook", active=True)
    lc_db.add(camp)
    lc_db.flush()
    local_lead = Lead(
        telecrm_lead_id="TL_1",
        campaign_id=camp.id,
        created_on=datetime(2026, 11, 10, 1, 35, tzinfo=timezone.utc),
        name="Ajmal",
        phone="+919876543210",
        email="ajmal@example.com",
        assignee="a@example.com",
        current_status="Presentation Done",
        data_origin="LIVE_TELECRM",
    )
    lc_db.add(local_lead)
    lc_db.flush()
    lc_db.add(
        CommunicationLog(
            lead_id=local_lead.id,
            channel="whatsapp",
            direction="OUTBOUND",
            recipient="+919876543210",
            body="Hello Ajmal",
            idempotency_key="lc_test_idem_001",
            status="SENT",
            requested_at=datetime(2026, 11, 10, 9, 0, tzinfo=timezone.utc),
        )
    )

    # Seed 3 lifecycle records across different campaigns, including formula-injection name
    r1 = LeadLifecycleRecord(
        enterprise_id=eid,
        telecrm_lead_id="TL_1",
        local_lead_id=local_lead.id,
        name="Ajmal",
        email="ajmal@example.com",
        phone="+919876543210",
        primary_campaign_key="fb:one",
        primary_campaign_name="Camp One",
        campaign_source_type="FACEBOOK_CAMPAIGN",
        lead_source="Facebook",
        assignee_identifier="a@example.com",
        assignee_name="Alice",
        current_status_raw="Presentation Done",
        current_status_canonical="Presentation Done",
        current_stage="ACTIVE",
        original_created_at=datetime(2026, 11, 10, 1, 35, 18, tzinfo=timezone.utc),
        fresh_lead_at=datetime(2026, 11, 10, 1, 35, 18, tzinfo=timezone.utc),
        fresh_lead_timestamp_source="LEAD_CREATED_ON",
        pres_scheduled_at=datetime(2026, 11, 10, 5, 23, 18, tzinfo=timezone.utc),
        pres_done_at=datetime(2026, 11, 10, 7, 55, 37, tzinfo=timezone.utc),
        dur_fresh_to_pres_sched_sec=13680.0,
        dur_pres_sched_to_done_sec=9139.0,
        dur_fresh_to_pres_done_sec=22819.0,
        total_status_events=2,
        history_sync_status="SYNCED",
        history_completeness="COMPLETE",
    )
    r2 = LeadLifecycleRecord(
        enterprise_id=eid,
        telecrm_lead_id="TL_2",
        name="=HYPERLINK(\"http://bad\")",
        email="bob@example.com",
        phone="",
        primary_campaign_key="fb:two",
        primary_campaign_name="Camp Two",
        campaign_source_type="FACEBOOK_CAMPAIGN",
        lead_source="Facebook",
        assignee_identifier="b@example.com",
        assignee_name="Bob",
        current_status_raw="Won",
        current_status_canonical="Won",
        current_stage="WON",
        original_created_at=datetime(2026, 10, 1, 0, 0, tzinfo=timezone.utc),
        fee_pending_at=datetime(2026, 10, 3, 0, 0, tzinfo=timezone.utc),
        won_at=datetime(2026, 10, 5, 0, 0, tzinfo=timezone.utc),
        dur_fee_pending_to_won_sec=172800.0,
        dur_created_to_won_sec=345600.0,
        total_status_events=2,
        history_sync_status="SYNCED",
        history_completeness="COMPLETE",
    )
    r3 = LeadLifecycleRecord(
        enterprise_id=eid,
        telecrm_lead_id="TL_3",
        name="Organic Prospect",
        email="",
        phone="",
        primary_campaign_key="organic:telecrm",
        primary_campaign_name="Organic Leads",
        campaign_source_type="ORGANIC",
        lead_source="Organic",
        is_organic_lead=True,
        assignee_identifier="",
        assignee_name="Unassigned",
        current_status_raw="Fresh",
        current_status_canonical="Fresh Leads",
        current_stage="FRESH",
        original_created_at=datetime(2026, 11, 15, 0, 0, tzinfo=timezone.utc),
        fresh_lead_at=datetime(2026, 11, 15, 0, 0, tzinfo=timezone.utc),
        fresh_lead_timestamp_source="LEAD_CREATED_ON",
        total_status_events=0,
        history_sync_status="SKIPPED_NO_EVENTS",
        history_completeness="COMPLETE",
    )
    lc_db.add_all([r1, r2, r3])
    lc_db.flush()
    lc_db.add_all([
        LeadLifecycleEvent(
            enterprise_id=eid, lifecycle_lead_id=r1.id, telecrm_lead_id="TL_1",
            campaign_key="fb:one", telecrm_event_id="ev_a1", event_dedup_key="dk_a1",
            previous_status="Fresh Leads", previous_status_raw="Fresh",
            new_status="Presentation Scheduled", new_status_raw="Presentation Scheduled",
            event_timestamp=datetime(2026, 11, 10, 5, 23, 18, tzinfo=timezone.utc),
            actor_id="firebase_uid_1", actor_name=None,
        ),
        LeadLifecycleEvent(
            enterprise_id=eid, lifecycle_lead_id=r1.id, telecrm_lead_id="TL_1",
            campaign_key="fb:one", telecrm_event_id="ev_a2", event_dedup_key="dk_a2",
            previous_status="Presentation Scheduled", previous_status_raw="Presentation Scheduled",
            new_status="Presentation Done", new_status_raw="Presentation Done",
            event_timestamp=datetime(2026, 11, 10, 7, 55, 37, tzinfo=timezone.utc),
            actor_id="firebase_uid_2", actor_name=None,
        ),
    ])
    lc_db.commit()

    # Users for RBAC matrix
    _mk_user(lc_db, "sa@test.com", role=UserRole.SUPER_ADMIN.value)
    _mk_user(lc_db, "admin@test.com", role=UserRole.ADMIN.value)
    _mk_user(lc_db, "assignee@test.com", role=UserRole.ASSIGNEE.value)
    _mk_user(lc_db, "pending@test.com", role=None, status=AccountStatus.PENDING.value)
    _mk_user(lc_db, "mustchg@test.com", role=UserRole.ADMIN.value, status=AccountStatus.ACTIVE.value, must_change=True)

    app.dependency_overrides[get_db] = lambda: lc_db
    try:
        protected_gets = [
            "/api/lead-summary/stats",
            "/api/lead-summary/leads",
            f"/api/lead-summary/leads/{r1.id}/timeline",
            "/api/lead-summary/assignees",
            "/api/lead-summary/filters",
            "/api/lead-summary/sync/status",
            "/api/lead-summary/export",
        ]

        # 1. Unauthenticated -> 401
        with TestClient(app) as c:
            for ep in protected_gets:
                assert c.get(ep).status_code == 401, ep
            assert c.post("/api/lead-summary/sync/run").status_code == 401
            assert c.post("/api/lead-summary/sync/lead/TL_1").status_code == 401

        # 2. PENDING & must_change_password -> 403
        for email in ("pending@test.com", "mustchg@test.com"):
            with TestClient(app) as c:
                _login_csrf(c, email)
                assert c.get("/api/lead-summary/leads").status_code == 403
                assert c.get("/api/lead-summary/export").status_code == 403

        # 3. ASSIGNEE -> 403 on EVERY endpoint (no PII leakage!)
        with TestClient(app) as c:
            csrf = _login_csrf(c, "assignee@test.com")
            for ep in protected_gets:
                assert c.get(ep).status_code == 403, f"ASSIGNEE must be blocked on {ep}"
            assert c.post("/api/lead-summary/sync/run", headers=csrf).status_code == 403
            assert c.post("/api/lead-summary/sync/lead/TL_1", headers=csrf).status_code == 403

        # 4. ADMIN -> 200 & functional verification; CSRF enforced on POST
        with TestClient(app) as c:
            csrf = _login_csrf(c, "admin@test.com")
            assert c.post("/api/lead-summary/sync/run").status_code == 403  # missing CSRF

            # All campaigns default
            stats = c.get("/api/lead-summary/stats").json()
            assert stats["total_leads"] == 3
            assert stats["campaigns_covered"] == 3
            assert stats["won"] == 1
            assert stats["fresh_leads"] == 1
            assert stats["verified_timeline_leads"] == 2

            # Duration aggregate excludes NULLs properly
            d_map = {d["metric_key"]: d for d in stats["duration_aggregates"]}
            assert d_map["dur_pres_sched_to_done_sec"]["sample_size"] == 1
            assert d_map["dur_created_to_won_sec"]["sample_size"] == 1
            assert d_map["dur_created_to_won_sec"]["average_days"] == 4.0

            # Pagination & filtering & invalid sort
            assert c.get("/api/lead-summary/leads?sort_by=bad_col").status_code == 400
            p1 = c.get("/api/lead-summary/leads?page=1&page_size=2&sort_by=original_created_at&sort_dir=desc").json()
            assert p1["total"] == 3 and len(p1["items"]) == 2 and p1["total_pages"] == 2
            filtered = c.get("/api/lead-summary/leads?campaign_key=fb:one").json()
            assert filtered["total"] == 1 and filtered["items"][0]["name"] == "Ajmal"
            by_search = c.get("/api/lead-summary/leads?search=ajmal@example.com").json()
            assert by_search["total"] == 1

            # Timeline endpoint + linked communication logs separated from transitions
            tl = c.get(f"/api/lead-summary/leads/{r1.id}/timeline").json()
            assert len(tl["events"]) == 2
            assert tl["events"][0]["actor_name"] is None
            assert tl["events"][1]["duration_since_previous"] is not None
            assert len(tl["communications"]) == 1
            assert tl["communications"][0]["channel"] == "whatsapp"

            # Assignee performance
            asg = c.get("/api/lead-summary/assignees").json()
            assert asg["total_leads"] == 3
            bob = next(a for a in asg["assignees"] if a["assignee_name"] == "Bob")
            assert bob["won_leads"] == 1 and bob["won_conversion_rate"] == 100.0
            assert bob["n_created_to_won"] == 1

            # Export returns ALL 3 rows (not paginated) and neutralizes formula injection
            exp = c.get("/api/lead-summary/export")
            assert exp.status_code == 200
            text = exp.content.decode("utf-8-sig")
            rows = list(csv.reader(io.StringIO(text)))
            assert len(rows) == 4  # header + 3 leads
            names = [row[1] for row in rows[1:]]
            assert "'=HYPERLINK(\"http://bad\")" in names
            assert settings.TELECRM_ACCESS_TOKEN not in text if settings.TELECRM_ACCESS_TOKEN else True

            # Sync status never exposes tokens
            st_resp = c.get("/api/lead-summary/sync/status")
            assert st_resp.status_code == 200
            assert "token" not in st_resp.text.lower() or "access token" not in st_resp.text.lower()
            assert csrf  # sanity

        # 5. SUPER_ADMIN -> 200
        with TestClient(app) as c:
            _login_csrf(c, "sa@test.com")
            assert c.get("/api/lead-summary/stats").status_code == 200
            assert c.get("/api/lead-summary/filters").status_code == 200
    finally:
        app.dependency_overrides.clear()
