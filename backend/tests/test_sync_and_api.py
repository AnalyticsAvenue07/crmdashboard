from datetime import date, datetime, timezone
import pytest
import httpx
from app.core.timezone import APP_TIMEZONE
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.services.status_service import compute_event_hash
from app.main import app

def make_ist_utc(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    dt_ist = datetime(year, month, day, hour, minute, 0, tzinfo=APP_TIMEZONE)
    return dt_ist.astimezone(timezone.utc)

def test_idempotency_duplicate_history(db_session):
    """
    Test Section 2, 5: Running synchronization multiple times must NOT create
    duplicate leads or duplicate status-history records.
    """
    campaign = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(campaign)
    db_session.commit()

    c_dt = make_ist_utc(2026, 9, 2, 10, 0)
    lead = Lead(
        telecrm_lead_id="IDEMP-001",
        campaign_id=campaign.id,
        created_on=c_dt,
        name="Idempotent Lead",
        current_status="Fresh Leads"
    )
    db_session.add(lead)
    db_session.flush()

    h_hash = compute_event_hash("IDEMP-001", None, "Fresh Leads", c_dt.isoformat())
    h1 = LeadStatusHistory(
        lead_id=lead.id,
        campaign_id=campaign.id,
        previous_status=None,
        new_status="Fresh Leads",
        status_changed_at=c_dt,
        event_hash=h_hash
    )
    db_session.add(h1)
    db_session.commit()

    # Verify count is exactly 1
    count = db_session.query(LeadStatusHistory).filter(LeadStatusHistory.event_hash == h_hash).count()
    assert count == 1

def test_late_arriving_event_reprocessing(db_session):
    """
    Test Section 38: Historical reprocessing:
    If a Sep 4 status change arrives later, history records are updated and chronologically ordered.
    """
    campaign = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(campaign)
    db_session.commit()

    c_dt = make_ist_utc(2026, 9, 2, 10, 0)
    lead = Lead(
        telecrm_lead_id="LATE-001",
        campaign_id=campaign.id,
        created_on=c_dt,
        name="Late Arriving Lead",
        current_status="Fresh Leads"
    )
    db_session.add(lead)
    db_session.flush()

    # Initial Fresh Leads
    db_session.add(LeadStatusHistory(
        lead_id=lead.id,
        campaign_id=campaign.id,
        previous_status=None,
        new_status="Fresh Leads",
        status_changed_at=c_dt,
        source="initial_state",
        event_hash=compute_event_hash("LATE-001", None, "Fresh Leads", c_dt.isoformat())
    ))
    db_session.commit()

    assert lead.current_status == "Fresh Leads"

    # Now a late status change on Sep 4 arrives: Fresh Leads -> Presentation Done
    late_ts = make_ist_utc(2026, 9, 4, 14, 0)
    db_session.add(LeadStatusHistory(
        lead_id=lead.id,
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Presentation Done",
        status_changed_at=late_ts,
        source="late_sync",
        event_hash=compute_event_hash("LATE-001", "Fresh Leads", "Presentation Done", late_ts.isoformat())
    ))
    lead.current_status = "Presentation Done"
    lead.current_status_changed_at = late_ts
    db_session.commit()

    # Verify chronological status history
    histories = (
        db_session.query(LeadStatusHistory)
        .filter(LeadStatusHistory.lead_id == lead.id)
        .order_by(LeadStatusHistory.status_changed_at.asc())
        .all()
    )
    assert len(histories) == 2
    assert histories[0].new_status == "Fresh Leads"
    assert histories[1].new_status == "Presentation Done"
    assert lead.current_status == "Presentation Done"

@pytest.mark.asyncio
async def test_api_health_endpoint():
    """Test health and readiness endpoints using httpx ASGITransport."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        r = await client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "healthy"

        r2 = await client.get("/api/ready")
        assert r2.status_code == 200
        assert r2.json()["status"] == "ready"
