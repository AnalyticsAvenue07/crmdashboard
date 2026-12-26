import pytest
import httpx
from app.main import app
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import get_utc_now
from app.models.lead import Lead
from app.models.sync_run import SyncRun
from app.models.campaign import Campaign
from app.models.status_mapping import StatusMapping
from app.services.status_service import status_service, CANONICAL_STATUSES

def test_no_hardcoded_138_in_config_or_sync_run():
    # 1. Config must not have EXPECTED_CAMPAIGN_LEADS
    assert not hasattr(settings, "EXPECTED_CAMPAIGN_LEADS")

    # 2. SyncRun expected_records default must be 0
    sync_run = SyncRun()
    assert sync_run.expected_records == 0
    assert hasattr(sync_run, "telecrm_total_count")
    assert sync_run.telecrm_total_count == 0

def test_won_lost_wrong_number_preservation():
    db = SessionLocal()
    try:
        status_service.init_cache(db)

        # Won preservation
        canon_won, conf_won = status_service.normalize_status_with_confidence("Won", db)
        assert canon_won == "Won"
        assert conf_won == "EXACT"

        canon_cw, conf_cw = status_service.normalize_status_with_confidence("closed won", db)
        assert canon_cw == "Won"
        assert conf_cw == "NORMALIZED"

        # Lost preservation (MUST NOT be Not Interested)
        canon_lost, conf_lost = status_service.normalize_status_with_confidence("Lost", db)
        assert canon_lost == "Lost"
        assert conf_lost == "EXACT"

        canon_cl, conf_cl = status_service.normalize_status_with_confidence("closed lost", db)
        assert canon_cl == "Lost"
        assert conf_cl == "NORMALIZED"

        # Wrong Number preservation
        canon_wn, conf_wn = status_service.normalize_status_with_confidence("Wrong Number", db)
        assert canon_wn == "Wrong Number"
        assert conf_wn == "EXACT"

        # Fresh Leads
        canon_fr, conf_fr = status_service.normalize_status_with_confidence("Fresh", db)
        assert canon_fr == "Fresh Leads"
        assert conf_fr == "NORMALIZED"

        import uuid
        test_raw = f"Unseen Raw Status {uuid.uuid4().hex[:8]}"
        canon_unk, conf_unk = status_service.normalize_status_with_confidence(test_raw, db)
        assert canon_unk != "Fresh Leads"
        assert canon_unk == test_raw.title()
        assert conf_unk == "RAW"

        # Canonical statuses list must include Won, Lost, Wrong Number
        for required in ["Won", "Lost", "Wrong Number", "Fresh Leads"]:
            assert required in CANONICAL_STATUSES
    finally:
        # Clean up test artifact mapping
        db.query(StatusMapping).filter(StatusMapping.source_status.like("%completely unseen%")).delete(synchronize_session=False)
        db.commit()
        db.close()

def test_lead_model_has_data_origin_and_raw_status():
    lead = Lead(
        telecrm_lead_id="TEST-CORR-01",
        campaign_id=1,
        created_on=get_utc_now(),
        data_origin="LIVE_TELECRM",
        telecrm_current_status_raw="Fresh Lead"
    )
    assert lead.data_origin == "LIVE_TELECRM"
    assert lead.telecrm_current_status_raw == "Fresh Lead"

@pytest.mark.asyncio
async def test_current_status_distribution_endpoint():
    from app.core.deps import require_approved_user
    from app.models.user import AccountStatus, User, UserRole
    test_user = User(id=999, full_name="Test Admin", email="testadmin@example.com", password_hash="x", role=UserRole.ADMIN.value, account_status=AccountStatus.ACTIVE.value, must_change_password=False)
    app.dependency_overrides[require_approved_user] = lambda: test_user
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            response = await client.get("/api/dashboard/current-status")
            assert response.status_code == 200
            data = response.json()
            assert "total_leads" in data
            assert "distribution" in data
            assert "data_origin_breakdown" in data
            assert "status_counts" in data
            assert isinstance(data["distribution"], list)
    finally:
        app.dependency_overrides.clear()

@pytest.mark.asyncio
async def test_reconciliation_endpoints():
    from app.core.deps import require_approved_user
    from app.models.user import AccountStatus, User, UserRole
    test_user = User(id=999, full_name="Test Super Admin", email="testsa@example.com", password_hash="x", role=UserRole.SUPER_ADMIN.value, account_status=AccountStatus.ACTIVE.value, must_change_password=False)
    app.dependency_overrides[require_approved_user] = lambda: test_user
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Summary reconciliation
            resp_sum = await client.get("/api/reconciliation/summary")
            assert resp_sum.status_code == 200
            data_sum = resp_sum.json()
            assert "telecrm_reported_total" in data_sum
            assert "db_total_unique_leads" in data_sum
            assert "live_leads_count" in data_sum
            assert "demo_leads_count" in data_sum
            assert "is_reconciled" in data_sum

            # 2. Current status reconciliation
            resp_st = await client.get("/api/reconciliation/current-status")
            assert resp_st.status_code == 200
            data_st = resp_st.json()
            assert "distribution" in data_st

            # 3. Status lineage debug
            resp_lin = await client.get("/api/debug/status-lineage")
            assert resp_lin.status_code == 200
            data_lin = resp_lin.json()
            assert "lineage" in data_lin

            # 4. Current status lead lineage debug
            resp_curr_lin = await client.get("/api/debug/current-status-lineage")
            assert resp_curr_lin.status_code == 200
            data_curr_lin = resp_curr_lin.json()
            assert "origin" in data_curr_lin
            assert "total_leads" in data_curr_lin
            assert "status_summary" in data_curr_lin
            assert "details" in data_curr_lin
    finally:
        app.dependency_overrides.clear()
