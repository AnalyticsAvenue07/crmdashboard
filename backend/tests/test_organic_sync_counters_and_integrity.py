"""Unit and integration tests for TeleCRM campaign and organic sync fixes.

Covers all 10 required scenarios:
1. Normal Facebook campaign lead.
2. Normal organic lead.
3. Organic lead with conflicting Facebook campaign data.
4. Existing campaign lead encountered by organic sync.
5. Existing organic lead encountered by campaign sync.
6. Duplicate TeleCRM IDs.
7. Failed database insertion.
8. Pagination across multiple TeleCRM pages (and incomplete pagination detection).
9. Empty organic results (must not revoke existing organic leads).
10. Accurate synchronization counters, status transitions, and reconciliation reporting.
"""

from datetime import datetime, timezone
from unittest.mock import patch
import pytest

from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.organic_sync_run import OrganicSyncRun
from app.models.sync_run import SyncRun
from app.services.organic_analytics_service import organic_analytics_service
from app.services.organic_sync_service import OrganicSyncService
from app.services.telecrm_client import TeleCRMClient
from app.services.telecrm_sync_service import TeleCRMSyncService


def _fb_lead(lead_id: str, campaign_name: str, status: str = "Fresh", name: str = "FB Lead"):
    return {
        "id": lead_id,
        "fields": {
            "name": name,
            "phone": "9000000001",
            "email": f"{lead_id}@example.com",
            "fb_campaign": campaign_name,
            "lead_source": "Facebook",
            "created_on": 1788858476312,
            "status": status,
        },
    }


def _organic_lead(lead_id: str, status: str = "Fresh", name: str = "Org Lead"):
    return {
        "id": lead_id,
        "fields": {
            "name": name,
            "phone": "9000000002",
            "email": f"{lead_id}@example.com",
            "organic_lead": "Yes",
            "lead_source": "Manual",
            "created_on": 1788858476312,
            "status": status,
        },
    }


def _conflict_lead(lead_id: str, campaign_name: str):
    return {
        "id": lead_id,
        "fields": {
            "name": "Conflict Lead",
            "organic_lead": "Yes",
            "fb_campaign": campaign_name,
            "lead_source": "Facebook",
            "created_on": 1788858476312,
            "status": "Fresh",
        },
    }


@pytest.mark.asyncio
async def test_1_normal_facebook_campaign_lead(db_session):
    service = TeleCRMSyncService()
    lead_payload = _fb_lead("fb_normal_1", service.target_campaign_name)

    async def mock_batches():
        yield [lead_payload]

    with patch.object(service.client, "fetch_all_leads", side_effect=mock_batches):
        run = await service.run_sync(db=db_session, trigger_source="MANUAL")

    assert run.status == "COMPLETE"
    assert run.workspace_fetched == 1
    assert run.campaign_matched == 1
    assert run.records_inserted == 1
    assert run.records_updated == 0
    assert run.records_failed == 0
    assert run.organic_detected == 0
    assert run.organic_conflicts == 0
    assert run.organic_inserted == 0
    assert run.organic_updated == 0
    assert run.organic_skipped == 0
    assert run.organic_failed == 0
    assert run.organic_records == 0

    stored = db_session.query(Lead).filter_by(telecrm_lead_id="fb_normal_1").one()
    assert stored.campaign_id is not None
    assert stored.organic_lead is False


@pytest.mark.asyncio
async def test_2_normal_organic_lead(db_session):
    service = OrganicSyncService()
    lead_payload = _organic_lead("org_normal_1")

    async def mock_batches():
        yield [lead_payload]

    with patch.object(service.client, "fetch_organic_leads", side_effect=mock_batches):
        run = await service.run_organic_sync(db=db_session)

    assert run.status == "COMPLETE"
    assert run.records_fetched == 1
    assert run.unique_records == 1
    assert run.organic_detected == 1
    assert run.organic_inserted == 1
    assert run.organic_updated == 0
    assert run.organic_conflicts == 0
    assert run.organic_skipped == 0
    assert run.organic_failed == 0
    assert run.records_inserted == 1
    assert run.records_updated == 0
    assert run.records_missing == 0
    assert run.last_successful_sync is not None

    stored = db_session.query(Lead).filter_by(telecrm_lead_id="org_normal_1").one()
    assert stored.campaign_id is None
    assert stored.organic_lead is True


@pytest.mark.asyncio
async def test_3_organic_lead_with_conflicting_fb_campaign_data(db_session):
    camp_service = TeleCRMSyncService()
    org_service = OrganicSyncService()
    conflict_payload = _conflict_lead("conflict_both_1", camp_service.target_campaign_name)

    # Campaign sync must quarantine and NOT persist
    async def mock_camp_batches():
        yield [conflict_payload]

    with patch.object(camp_service.client, "fetch_all_leads", side_effect=mock_camp_batches):
        camp_run = await camp_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert camp_run.status == "PARTIAL"
    assert camp_run.organic_detected == 1
    assert camp_run.organic_conflicts == 1
    assert camp_run.organic_skipped == 1
    assert camp_run.organic_inserted == 0
    assert camp_run.organic_updated == 0
    assert camp_run.organic_records == 0
    assert camp_run.records_inserted == 0
    assert db_session.query(Lead).filter_by(telecrm_lead_id="conflict_both_1").first() is None

    # Organic sync must also quarantine and NOT mark COMPLETE or update last_successful_sync
    async def mock_org_batches():
        yield [conflict_payload]

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_org_batches):
        org_run = await org_service.run_organic_sync(db=db_session)

    assert org_run.status == "PARTIAL"
    assert org_run.organic_detected == 1
    assert org_run.organic_conflicts == 1
    assert org_run.organic_skipped == 1
    assert org_run.organic_inserted == 0
    assert org_run.organic_updated == 0
    assert org_run.last_successful_sync is None
    assert org_run.duplicate_records == 0
    assert db_session.query(Lead).filter_by(telecrm_lead_id="conflict_both_1").first() is None


@pytest.mark.asyncio
async def test_4_existing_campaign_lead_encountered_by_organic_sync(db_session):
    camp = Campaign(name="Existing FB Camp", telecrm_campaign_id="camp_exist_1", active=True)
    db_session.add(camp)
    db_session.flush()

    existing_created = datetime(2026, 9, 1, 10, 0, tzinfo=timezone.utc)
    existing = Lead(
        telecrm_lead_id="shared_camp_1",
        campaign_id=camp.id,
        created_on=existing_created,
        name="Campaign Owner",
        current_status="Fresh Leads",
        organic_lead=False,
        data_origin="LIVE_TELECRM",
    )
    db_session.add(existing)
    db_session.commit()
    original_id = existing.id

    org_service = OrganicSyncService()

    async def mock_batches():
        yield [_organic_lead("shared_camp_1")]

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_batches):
        run = await org_service.run_organic_sync(db=db_session)

    assert run.status == "PARTIAL"
    assert run.organic_detected == 1
    assert run.organic_conflicts == 1
    assert run.organic_skipped == 1
    assert run.organic_inserted == 0
    assert run.organic_updated == 0
    # Conflict must NOT pollute duplicate_records
    assert run.duplicate_records == 0
    assert run.last_successful_sync is None

    db_session.refresh(existing)
    assert existing.id == original_id
    assert existing.campaign_id == camp.id
    assert existing.organic_lead is False
    assert existing.created_on.replace(tzinfo=None) == existing_created.replace(tzinfo=None)


@pytest.mark.asyncio
async def test_5_existing_organic_lead_encountered_by_campaign_sync(db_session):
    existing_created = datetime(2026, 9, 2, 10, 0, tzinfo=timezone.utc)
    existing = Lead(
        telecrm_lead_id="shared_org_1",
        campaign_id=None,
        created_on=existing_created,
        name="Organic Owner",
        current_status="Presentation Done",
        organic_lead=True,
        organic_lead_raw="Yes",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(existing)
    db_session.commit()
    original_id = existing.id

    camp_service = TeleCRMSyncService()

    async def mock_batches():
        # Campaign feed erroneously contains existing organic lead without organic_lead flag
        yield [_fb_lead("shared_org_1", camp_service.target_campaign_name)]

    with patch.object(camp_service.client, "fetch_all_leads", side_effect=mock_batches):
        run = await camp_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert run.status == "PARTIAL"
    assert run.warnings == 1
    assert run.organic_conflicts == 1
    assert run.organic_skipped == 1
    assert run.records_inserted == 0
    assert run.records_updated == 0

    db_session.refresh(existing)
    assert existing.id == original_id
    assert existing.campaign_id is None
    assert existing.organic_lead is True
    assert existing.current_status == "Presentation Done"


@pytest.mark.asyncio
async def test_6_duplicate_telecrm_ids(db_session):
    # Campaign sync deduplication
    camp_service = TeleCRMSyncService()
    dup_fb = _fb_lead("dup_fb_1", camp_service.target_campaign_name)

    async def mock_camp_batches():
        yield [dup_fb, dup_fb, dup_fb]

    with patch.object(camp_service.client, "fetch_all_leads", side_effect=mock_camp_batches):
        camp_run = await camp_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert camp_run.workspace_fetched == 3
    assert camp_run.duplicate_records == 2
    assert camp_run.campaign_matched == 1
    assert camp_run.records_inserted == 1
    assert camp_run.records_updated == 0
    assert db_session.query(Lead).filter_by(telecrm_lead_id="dup_fb_1").count() == 1

    # Organic sync deduplication
    org_service = OrganicSyncService()
    dup_org = _organic_lead("dup_org_1")

    async def mock_org_batches():
        yield [dup_org, dup_org]

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_org_batches):
        org_run = await org_service.run_organic_sync(db=db_session)

    assert org_run.records_fetched == 2
    assert org_run.unique_records == 1
    assert org_run.duplicate_records == 1
    assert org_run.organic_detected == 1
    assert org_run.organic_inserted == 1
    assert org_run.organic_updated == 0
    assert db_session.query(Lead).filter_by(telecrm_lead_id="dup_org_1").count() == 1


@pytest.mark.asyncio
async def test_7_failed_database_insertion(db_session):
    # Campaign sync row failure
    camp_service = TeleCRMSyncService()

    async def mock_camp_batches():
        yield [_fb_lead("fail_fb_1", camp_service.target_campaign_name)]

    with patch.object(camp_service.client, "fetch_all_leads", side_effect=mock_camp_batches):
        with patch("app.services.telecrm_sync_service.status_service.normalize_status_with_confidence", side_effect=RuntimeError("DB insert boom")):
            camp_run = await camp_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert camp_run.status == "PARTIAL"
    assert camp_run.records_failed == 1
    assert camp_run.records_inserted == 0
    assert camp_run.error_count >= 1
    assert db_session.query(Lead).filter_by(telecrm_lead_id="fail_fb_1").first() is None

    # Organic sync row failure (flush error inside savepoint)
    org_service = OrganicSyncService()

    async def mock_org_batches():
        yield [_organic_lead("fail_org_1")]

    original_flush = db_session.flush

    def failing_flush(*args, **kwargs):
        if any(isinstance(obj, Lead) and obj.telecrm_lead_id == "fail_org_1" for obj in db_session.new):
            raise RuntimeError("Simulated organic DB failure")
        return original_flush(*args, **kwargs)

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_org_batches):
        with patch.object(db_session, "flush", side_effect=failing_flush):
            org_run = await org_service.run_organic_sync(db=db_session)

    assert org_run.status == "PARTIAL"
    assert org_run.organic_detected == 1
    assert org_run.organic_inserted == 0
    assert org_run.organic_failed == 1
    assert org_run.error_count >= 1
    assert org_run.last_successful_sync is None
    assert db_session.query(Lead).filter_by(telecrm_lead_id="fail_org_1").first() is None


@pytest.mark.asyncio
async def test_8_pagination_across_multiple_pages_and_mid_failure():
    client = TeleCRMClient()

    # Normal 3-page pagination with mixed organic & non-organic leads
    page1 = [_organic_lead(f"pg1_o_{i}") if i < 40 else _fb_lead(f"pg1_f_{i}", "Camp") for i in range(100)]
    page2 = [_organic_lead(f"pg2_o_{i}") if i < 30 else _fb_lead(f"pg2_f_{i}", "Camp") for i in range(100)]
    page3 = [_organic_lead(f"pg3_o_{i}") for i in range(15)]

    responses = [
        {"data": page1, "total_count": 215},
        {"data": page2, "total_count": 215},
        {"data": page3, "total_count": 215},
    ]
    idx = 0

    async def mock_post(body, params=None, retry_count=0):
        nonlocal idx
        if idx < len(responses):
            r = responses[idx]
            idx += 1
            return r
        return {"data": [], "total_count": 215}

    with patch.object(client, "_post", side_effect=mock_post):
        out = []
        async for batch in client.fetch_organic_leads(page_size=100):
            out.extend(batch)

    assert len(out) == 85
    assert client.organic_total_count == 85
    assert client.last_fetch_pages == 3
    assert client.last_fetch_failed is False

    # Mid-pagination API failure must set last_fetch_failed = True
    idx2 = 0

    async def mock_post_fail_page2(body, params=None, retry_count=0):
        nonlocal idx2
        idx2 += 1
        if idx2 == 1:
            return {"data": page1, "total_count": 215}
        return None  # Simulated API error / timeout

    with patch.object(client, "_post", side_effect=mock_post_fail_page2):
        out2 = []
        async for batch in client.fetch_organic_leads(page_size=100):
            out2.extend(batch)

    assert len(out2) == 40
    assert client.last_fetch_failed is True


@pytest.mark.asyncio
async def test_9_empty_organic_results_do_not_revoke_existing_leads(db_session):
    existing = Lead(
        telecrm_lead_id="keep_me_org_1",
        campaign_id=None,
        created_on=datetime(2026, 9, 2, 10, 0, tzinfo=timezone.utc),
        name="Keep Me Organic",
        current_status="Fresh Leads",
        organic_lead=True,
        organic_lead_raw="Yes",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(existing)
    db_session.commit()

    org_service = OrganicSyncService()

    async def mock_empty():
        if False:
            yield []

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_empty):
        run = await org_service.run_organic_sync(db=db_session)

    assert run.status == "COMPLETE"
    assert run.organic_detected == 0
    assert run.organic_inserted == 0
    assert run.organic_updated == 0

    db_session.refresh(existing)
    assert existing.organic_lead is True
    assert existing.campaign_id is None


@pytest.mark.asyncio
async def test_10_accurate_status_and_reconciliation_reporting(db_session):
    # IDLE state before any sync runs
    idle_status = organic_analytics_service.get_organic_sync_status(db_session)
    assert idle_status.status == "IDLE"
    assert idle_status.last_successful_sync_at is None

    idle_recon = organic_analytics_service.get_organic_reconciliation(db_session)
    assert idle_recon.is_reconciled is False
    assert idle_recon.audit_status == "AUDIT WARNING"

    # Successful organic sync
    org_service = OrganicSyncService()

    async def mock_ok():
        yield [_organic_lead("rep_org_1")]

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_ok):
        ok_run = await org_service.run_organic_sync(db=db_session)

    assert ok_run.status == "COMPLETE"
    assert ok_run.last_successful_sync is not None

    ok_recon = organic_analytics_service.get_organic_reconciliation(db_session)
    assert ok_recon.is_reconciled is True
    assert ok_recon.audit_status == "AUDIT VERIFIED"
    assert ok_recon.organic_detected == 1
    assert ok_recon.organic_inserted == 1

    # Subsequent FAILED fetch must mark FAILED and keep previous last_successful_sync
    async def mock_fail():
        org_service.client.last_fetch_failed = True
        if False:
            yield []

    with patch.object(org_service.client, "fetch_organic_leads", side_effect=mock_fail):
        fail_run = await org_service.run_organic_sync(db=db_session)

    assert fail_run.status == "FAILED"
    assert fail_run.last_successful_sync is None

    fail_status = organic_analytics_service.get_organic_sync_status(db_session)
    assert fail_status.status == "FAILED"
    assert fail_status.last_successful_sync_at is not None  # From prior COMPLETE run

    fail_recon = organic_analytics_service.get_organic_reconciliation(db_session)
    assert fail_recon.is_reconciled is False
    assert fail_recon.audit_status == "AUDIT FAILED"
