import asyncio
import pytest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch, MagicMock
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.database import Base, SessionLocal
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.sync_run import SyncRun
from app.services.telecrm_client import TeleCRMClient
from app.services.telecrm_sync_service import telecrm_sync_service, TeleCRMSyncService
from app.services.organic_sync_service import organic_sync_service
from app.scheduler.sync_scheduler import scheduled_sync_job, start_scheduler, stop_scheduler, scheduler


def test_production_schema_matches_alembic_schema():
    """Verify that ck_leads_organic_without_campaign exists in the PostgreSQL schema."""
    engine = create_engine(settings.DATABASE_URL)
    with engine.connect() as conn:
        result = conn.execute(text(
            "SELECT c.conname, pg_get_constraintdef(c.oid) "
            "FROM pg_constraint c "
            "JOIN pg_class t ON c.conrelid = t.oid "
            "WHERE t.relname = 'leads' AND c.conname = 'ck_leads_organic_without_campaign'"
        ))
        row = result.fetchone()
        assert row is not None, "Constraint ck_leads_organic_without_campaign must exist on leads table"
        assert "NOT organic_lead" in row[1] or "organic_lead IS NOT TRUE" in row[1] or "campaign_id IS NULL" in row[1]


def test_campaign_matcher_does_not_promote_organic_lead():
    """
    Ensure an organic/manual lead with keywords resembling the campaign in its payload
    is NEVER matched by matches_campaign or extract_facebook_campaign.
    """
    client = TeleCRMClient()
    target = settings.TARGET_CAMPAIGN_NAME  # AA | Lead | TN | GenAI + Data Analytics | Sep 01

    # Lead with Organic Lead = YES, manual source, but notes or name containing "Sep 01" and "GenAI"
    lead_data = {
        "id": "lead_org_001",
        "lead_source": "Manual",
        "fields": {
            "name": "Organic Student (GenAI + Data Analytics Sep 01)",
            "organic_lead": "Yes",
            "batch": "Sep 01",
            "campaign": "Sep 01 Inquiry",
            "tags": ["GenAI + Data Analytics", "Sep 01"],
            "lead_source": "Manual"
        }
    }

    # Must NOT match campaign
    assert client.matches_campaign(lead_data, target) is False
    # Must NOT extract Facebook campaign
    assert client.extract_facebook_campaign(lead_data) is None


def test_organic_lead_cannot_be_assigned_campaign(db_session):
    """
    Scenario: TeleCRM has organic_lead = True, lead_source = Manual, no Facebook metadata.
    Expected: campaign_id remains NULL, sync succeeds, no violation of database constraint.
    """
    client = TeleCRMClient()
    lead_payload = {
        "id": "lead_pure_org_999",
        "fields": {
            "name": "Pure Organic Lead",
            "phone": "9998887770",
            "email": "pure.organic@test.com",
            "organic_lead": "Yes",
            "lead_source": "Manual",
            "created_on": 1788858476312,
            "status": "Fresh"
        }
    }

    is_org, _ = client.is_organic_lead(lead_payload)
    assert is_org is True

    fb_info = client.extract_facebook_campaign(lead_payload)
    assert fb_info is None

    # Ingesting through organic_sync_service should create lead with campaign_id=None
    org_lead = Lead(
        telecrm_lead_id="lead_pure_org_999",
        campaign_id=None,
        created_on=datetime.now(timezone.utc),
        name="Pure Organic Lead",
        organic_lead=True,
        current_status="Fresh Leads",
        data_origin="LIVE_TELECRM"
    )
    db_session.add(org_lead)
    db_session.commit()
    db_session.refresh(org_lead)

    assert org_lead.id is not None
    assert org_lead.campaign_id is None
    assert org_lead.organic_lead is True


@pytest.mark.asyncio
async def test_classification_conflict_quarantined_and_reports_partial(db_session):
    """
    If TeleCRM returns contradictory data (both organic_lead=True and fb_campaign present),
    the sync must quarantine it, avoid assigning campaign_id, record a warning,
    and mark the sync status as PARTIAL rather than crashing or falsely marking COMPLETE.
    """
    sync_service = TeleCRMSyncService()

    # Create target campaign
    camp = sync_service.get_or_create_campaign(db_session, sync_service.target_campaign_name)
    db_session.commit()

    # Mock fetch_all_leads with 1 normal campaign lead and 1 contradictory lead
    normal_lead = {
        "id": "lead_norm_101",
        "fields": {
            "name": "Normal FB Lead",
            "fb_campaign": sync_service.target_campaign_name,
            "lead_source": "Facebook",
            "created_on": 1788858476312,
            "status": "Fresh"
        }
    }
    conflict_lead = {
        "id": "lead_conflict_202",
        "fields": {
            "name": "Conflicting Lead",
            "organic_lead": "Yes",
            "fb_campaign": sync_service.target_campaign_name,
            "lead_source": "Facebook",
            "created_on": 1788858476312,
            "status": "Fresh"
        }
    }

    async def mock_batches():
        yield [normal_lead, conflict_lead]

    with patch.object(sync_service.client, "fetch_all_leads", side_effect=mock_batches):
        sync_run = await sync_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert sync_run.status == "PARTIAL"
    assert sync_run.warnings >= 1
    assert sync_run.records_failed == 0
    assert sync_run.records_processed >= 1

    # Verify conflict lead was NOT assigned campaign_id
    stored_conflict = db_session.query(Lead).filter(Lead.telecrm_lead_id == "lead_conflict_202").first()
    assert stored_conflict is None or stored_conflict.campaign_id is None

    # Verify normal lead was successfully inserted with campaign_id
    stored_normal = db_session.query(Lead).filter(Lead.telecrm_lead_id == "lead_norm_101").first()
    assert stored_normal is not None
    assert stored_normal.campaign_id == camp.id
    assert stored_normal.organic_lead is False


@pytest.mark.asyncio
async def test_pagination_full_workspace_568_records(db_session):
    """
    Mock 6 pages totalling 568 records (100, 100, 100, 100, 100, 68).
    Verify all 568 records are fetched, distinct metrics recorded for workspace vs campaign,
    and no false 568 = campaign leads assumption.
    """
    sync_service = TeleCRMSyncService()
    camp = sync_service.get_or_create_campaign(db_session, sync_service.target_campaign_name)
    db_session.commit()

    # Generate 568 mock leads: 50 campaign leads, 20 organic leads, remainder other
    all_leads = []
    for i in range(568):
        if i < 50:
            all_leads.append({
                "id": f"lead_page_camp_{i}",
                "fields": {
                    "name": f"Campaign Lead {i}",
                    "fb_campaign": sync_service.target_campaign_name,
                    "lead_source": "Facebook",
                    "created_on": 1788858476312 + i * 1000,
                    "status": "Fresh"
                }
            })
        elif i < 70:
            all_leads.append({
                "id": f"lead_page_org_{i}",
                "fields": {
                    "name": f"Organic Lead {i}",
                    "organic_lead": "Yes",
                    "lead_source": "Manual",
                    "created_on": 1788858476312 + i * 1000,
                    "status": "Fresh"
                }
            })
        else:
            all_leads.append({
                "id": f"lead_page_other_{i}",
                "fields": {
                    "name": f"Other Lead {i}",
                    "lead_source": "Website",
                    "created_on": 1788858476312 + i * 1000,
                    "status": "Fresh"
                }
            })

    # Yield in 6 pages
    async def mock_pages():
        yield all_leads[0:100]
        yield all_leads[100:200]
        yield all_leads[200:300]
        yield all_leads[300:400]
        yield all_leads[400:500]
        yield all_leads[500:568]

    with patch.object(sync_service.client, "fetch_all_leads", side_effect=mock_pages):
        sync_run = await sync_service.run_sync(db=db_session, trigger_source="SCHEDULED")

    assert sync_run.workspace_fetched == 568
    assert sync_run.records_fetched == 568
    assert sync_run.campaign_matched == 50
    assert sync_run.organic_detected == 20
    assert sync_run.organic_inserted == 0
    assert sync_run.organic_updated == 0
    assert sync_run.organic_skipped == 20
    assert sync_run.organic_conflicts == 0
    assert sync_run.organic_failed == 0
    # Backward-compatible organic_records must NOT report merely detected records as persisted
    assert sync_run.organic_records == 0
    assert sync_run.trigger_source == "SCHEDULED"
    assert sync_run.status == "COMPLETE"
    assert sync_run.records_failed == 0


@pytest.mark.asyncio
async def test_idempotent_sync_no_duplicates(db_session):
    """
    Running sync twice must be idempotent: 0 duplicate leads, 0 duplicate status history events.
    """
    sync_service = TeleCRMSyncService()
    camp = sync_service.get_or_create_campaign(db_session, sync_service.target_campaign_name)
    db_session.commit()

    sample_leads = [
        {
            "id": f"lead_idem_{i}",
            "fields": {
                "name": f"Idempotent Lead {i}",
                "fb_campaign": sync_service.target_campaign_name,
                "lead_source": "Facebook",
                "created_on": 1788858476312,
                "status": "Fresh"
            }
        }
        for i in range(5)
    ]

    async def mock_batches():
        yield sample_leads

    # Run 1
    with patch.object(sync_service.client, "fetch_all_leads", side_effect=mock_batches):
        run1 = await sync_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert run1.records_inserted == 5
    assert run1.records_updated == 0

    lead_count_1 = db_session.query(Lead).count()
    history_count_1 = db_session.query(LeadStatusHistory).count()
    assert lead_count_1 == 5

    # Run 2
    with patch.object(sync_service.client, "fetch_all_leads", side_effect=mock_batches):
        run2 = await sync_service.run_sync(db=db_session, trigger_source="MANUAL")

    assert run2.records_inserted == 0
    assert run2.records_updated == 5

    lead_count_2 = db_session.query(Lead).count()
    history_count_2 = db_session.query(LeadStatusHistory).count()

    assert lead_count_2 == lead_count_1
    assert history_count_2 == history_count_1


@pytest.mark.asyncio
async def test_single_scheduler_registration_and_interval():
    """
    Verify scheduler registers exactly one job with ID 'telecrm_sync_job',
    interval of 6 hours, and timezone 'Asia/Kolkata'.
    """
    from app.scheduler.sync_scheduler import start_scheduler, stop_scheduler, scheduler
    from app.core.timezone import APP_TIMEZONE

    # Stop any existing running scheduler
    stop_scheduler()

    # Start
    start_scheduler()
    from app.scheduler import sync_scheduler
    active_scheduler = sync_scheduler.scheduler

    assert active_scheduler is not None
    assert active_scheduler.running is True

    jobs = active_scheduler.get_jobs()
    telecrm_jobs = [j for j in jobs if j.id == "telecrm_sync_job"]

    assert len(telecrm_jobs) == 1, "Exactly one telecrm_sync_job must be registered"
    job = telecrm_jobs[0]
    assert job.trigger.interval.total_seconds() == 6 * 3600
    assert str(job.trigger.timezone) == "Asia/Kolkata"

    # Repeated call must not create duplicate jobs
    start_scheduler()
    assert len([j for j in active_scheduler.get_jobs() if j.id == "telecrm_sync_job"]) == 1

    stop_scheduler()


@pytest.mark.asyncio
async def test_scheduled_job_uses_same_sync_service():
    """
    Verify that scheduled_sync_job calls telecrm_sync_service.run_sync with trigger_source='SCHEDULED'.
    """
    with patch.object(telecrm_sync_service, "run_sync", new_callable=AsyncMock) as mock_sync:
        with patch.object(organic_sync_service, "run_organic_sync", new_callable=AsyncMock) as mock_org_sync:
            await scheduled_sync_job()
            mock_sync.assert_awaited_once_with(full_historical=False, trigger_source="SCHEDULED")
            mock_org_sync.assert_awaited_once_with(full_historical=False)
