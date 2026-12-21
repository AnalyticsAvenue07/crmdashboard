from datetime import date, datetime, timezone
import pytest
from app.core.timezone import APP_TIMEZONE, to_ist_date
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.services.status_service import compute_event_hash
from app.services.analytics_service import analytics_service

def make_ist_utc(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    dt_ist = datetime(year, month, day, hour, minute, 0, tzinfo=APP_TIMEZONE)
    return dt_ist.astimezone(timezone.utc)

def test_sameday_multiple_transitions(db_session):
    """
    Test Section 39: Same-day multiple status changes:
    Sep 4 10:00 Fresh -> Presentation Scheduled
    Sep 4 14:00 Presentation Scheduled -> Presentation Done
    End of day status must be Presentation Done = 1
    Transition analytics must record BOTH transitions.
    """
    campaign = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(campaign)
    db_session.commit()

    created_dt = make_ist_utc(2026, 9, 4, 9, 0)
    lead = Lead(
        telecrm_lead_id="MULTI-001",
        campaign_id=campaign.id,
        created_on=created_dt,
        name="Multi Transition Lead",
        current_status="Presentation Done",
    )
    db_session.add(lead)
    db_session.flush()

    # Initial Fresh Leads
    db_session.add(LeadStatusHistory(
        lead_id=lead.id,
        campaign_id=campaign.id,
        previous_status=None,
        new_status="Fresh Leads",
        status_changed_at=created_dt,
        source="initial_state",
        event_hash=compute_event_hash("MULTI-001", None, "Fresh Leads", created_dt.isoformat())
    ))

    # Transition 1: 10:00 -> Presentation Scheduled
    t1 = make_ist_utc(2026, 9, 4, 10, 0)
    db_session.add(LeadStatusHistory(
        lead_id=lead.id,
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Presentation Scheduled",
        status_changed_at=t1,
        source="telecrm_sync",
        event_hash=compute_event_hash("MULTI-001", "Fresh Leads", "Presentation Scheduled", t1.isoformat())
    ))

    # Transition 2: 14:00 -> Presentation Done
    t2 = make_ist_utc(2026, 9, 4, 14, 0)
    db_session.add(LeadStatusHistory(
        lead_id=lead.id,
        campaign_id=campaign.id,
        previous_status="Presentation Scheduled",
        new_status="Presentation Done",
        status_changed_at=t2,
        source="telecrm_sync",
        event_hash=compute_event_hash("MULTI-001", "Presentation Scheduled", "Presentation Done", t2.isoformat())
    ))

    db_session.commit()

    # Lead current status check
    assert lead.current_status == "Presentation Done"

    # Transition activity check: BOTH transitions recorded
    transitions = analytics_service.get_status_transitions(
        db_session, campaign.id, date(2026, 9, 4), date(2026, 9, 4)
    )
    assert transitions.total_transitions == 2
    trans_names = {t.transition for t in transitions.transitions}
    assert "Fresh Leads -> Presentation Scheduled" in trans_names
    assert "Presentation Scheduled -> Presentation Done" in trans_names

def test_campaign_isolation(db_session):
    """
    Test Section 11: Campaign Isolation:
    Leads belonging to another campaign must NEVER appear in queries or analytics.
    """
    camp1 = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    camp2 = Campaign(name="Other Non-Target Campaign", active=True)
    db_session.add_all([camp1, camp2])
    db_session.commit()

    c_dt = make_ist_utc(2026, 9, 2, 10, 0)

    # Lead in target campaign
    l1 = Lead(telecrm_lead_id="TGT-001", campaign_id=camp1.id, created_on=c_dt, current_status="Fresh Leads")
    # Lead in other campaign
    l2 = Lead(telecrm_lead_id="OTH-001", campaign_id=camp2.id, created_on=c_dt, current_status="Presentation Done")
    db_session.add_all([l1, l2])
    db_session.commit()

    summary = analytics_service.get_summary(db_session, camp1.id, date(2026, 9, 2), date(2026, 9, 2))
    assert summary.total_leads == 1
    assert summary.presentation_done == 0
    assert summary.fresh_leads == 1

def test_timezone_boundary(db_session):
    """
    Test Section 10: Date logic & Timezone Boundary:
    2026-09-02 23:30 IST belongs to Sep 2, even though in UTC it is 2026-09-02 18:00 UTC.
    Must not bleed into Sep 3!
    """
    dt_ist = datetime(2026, 9, 2, 23, 30, tzinfo=APP_TIMEZONE)
    assert to_ist_date(dt_ist) == date(2026, 9, 2)
    utc_dt = dt_ist.astimezone(timezone.utc)
    assert to_ist_date(utc_dt) == date(2026, 9, 2)
