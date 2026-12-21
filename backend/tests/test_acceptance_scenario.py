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

def test_acceptance_scenario_sep2_to_sep6(db_session):
    """
    EXACT SCENARIO FROM SECTION 14 & 60:
    
    On Sep 2:
      Create 5 campaign leads.
    
    On Sep 4:
      Lead 1 -> Presentation Done
      Lead 2 -> Presentation Done
      Lead 3 -> Call Not Picked
    
    On Sep 6:
      Lead 4 -> Presentation Scheduled
    
    Final Status:
      Fresh = 1
      Presentation Scheduled = 1
      Presentation Done = 2
      Call Not Picked = 1
      Total = 5
    """
    campaign = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(campaign)
    db_session.commit()

    sep2_created = make_ist_utc(2026, 9, 2, 10, 0)
    lead_ids = []

    # 1. Create 5 leads on Sep 2
    for i in range(1, 6):
        lid = f"LEAD-SEP02-00{i}"
        lead = Lead(
            telecrm_lead_id=lid,
            campaign_id=campaign.id,
            created_on=sep2_created,
            name=f"Lead {i}",
            phone=f"91900000000{i}",
            current_status="Fresh Leads",
            current_status_changed_at=sep2_created,
        )
        db_session.add(lead)
        db_session.flush()
        lead_ids.append(lead.id)

        # Explicit initial state
        init_h = LeadStatusHistory(
            lead_id=lead.id,
            campaign_id=campaign.id,
            previous_status=None,
            new_status="Fresh Leads",
            status_changed_at=sep2_created,
            source="initial_state",
            event_hash=compute_event_hash(lid, None, "Fresh Leads", sep2_created.isoformat())
        )
        db_session.add(init_h)

    db_session.commit()

    # 2. Add Sep 4 transitions
    # Lead 1 & 2 -> Presentation Done at 14:00 IST
    sep4_1400 = make_ist_utc(2026, 9, 4, 14, 0)
    for idx in (0, 1):
        l_id = lead_ids[idx]
        h = LeadStatusHistory(
            lead_id=l_id,
            campaign_id=campaign.id,
            previous_status="Fresh Leads",
            new_status="Presentation Done",
            status_changed_at=sep4_1400,
            source="telecrm_sync",
            event_hash=compute_event_hash(f"LEAD-SEP02-00{idx+1}", "Fresh Leads", "Presentation Done", sep4_1400.isoformat())
        )
        db_session.add(h)

    # Lead 3 -> Call Not Picked at 15:00 IST
    sep4_1500 = make_ist_utc(2026, 9, 4, 15, 0)
    h3 = LeadStatusHistory(
        lead_id=lead_ids[2],
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Call Not Picked",
        status_changed_at=sep4_1500,
        source="telecrm_sync",
        event_hash=compute_event_hash("LEAD-SEP02-003", "Fresh Leads", "Call Not Picked", sep4_1500.isoformat())
    )
    db_session.add(h3)

    # 3. Add Sep 6 transition
    # Lead 4 -> Presentation Scheduled at 10:30 IST
    sep6_1030 = make_ist_utc(2026, 9, 6, 10, 30)
    h4 = LeadStatusHistory(
        lead_id=lead_ids[3],
        campaign_id=campaign.id,
        previous_status="Fresh Leads",
        new_status="Presentation Scheduled",
        status_changed_at=sep6_1030,
        source="telecrm_sync",
        event_hash=compute_event_hash("LEAD-SEP02-004", "Fresh Leads", "Presentation Scheduled", sep6_1030.isoformat())
    )
    db_session.add(h4)

    # Update leads' current status to reflect latest state
    leads_map = {l.telecrm_lead_id: l for l in db_session.query(Lead).all()}
    leads_map["LEAD-SEP02-001"].current_status = "Presentation Done"
    leads_map["LEAD-SEP02-002"].current_status = "Presentation Done"
    leads_map["LEAD-SEP02-003"].current_status = "Call Not Picked"
    leads_map["LEAD-SEP02-004"].current_status = "Presentation Scheduled"
    db_session.commit()

    # VERIFY CREATED-ON COHORT MATRIX:
    cohort_matrix = analytics_service.get_created_on_cohort_matrix(
        db=db_session,
        campaign_id=campaign.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6)
    )
    assert cohort_matrix.grand_total == 5
    assert cohort_matrix.unique_campaign_leads == 5

    status_row_map = {r.status: r.total_across_created_dates for r in cohort_matrix.rows}
    assert status_row_map.get("Fresh Leads") == 1
    assert status_row_map.get("Presentation Scheduled") == 1
    assert status_row_map.get("Presentation Done") == 2
    assert status_row_map.get("Call Not Picked") == 1

    # VERIFY SUMMARY:
    summary = analytics_service.get_summary(
        db=db_session,
        campaign_id=campaign.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6)
    )
    assert summary.total_leads == 5
    assert summary.fresh_leads == 1
    assert summary.presentation_scheduled == 1
    assert summary.presentation_done == 2
    assert summary.call_not_picked == 1

    # VERIFY DRILL-DOWN:
    # Drilldown for current_status="Presentation Done" MUST return exactly 2 leads
    drill_done = analytics_service.get_leads_drilldown(
        db=db_session,
        campaign_id=campaign.id,
        current_status="Presentation Done"
    )
    assert drill_done.total == 2
    returned_ids = {item.telecrm_lead_id for item in drill_done.items}
    assert returned_ids == {"LEAD-SEP02-001", "LEAD-SEP02-002"}

    # Drilldown for cohort_date=Sep 2 MUST return all 5 leads
    drill_cohort = analytics_service.get_leads_drilldown(
        db=db_session,
        campaign_id=campaign.id,
        cohort_date=date(2026, 9, 2)
    )
    assert drill_cohort.total == 5

    # Verify Data Integrity Check passes
    integrity = analytics_service.get_data_integrity(
        db=db_session,
        campaign_id=campaign.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6)
    )
    assert integrity.is_fully_valid is True
    assert integrity.days_with_issues == 0
