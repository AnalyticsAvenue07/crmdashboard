"""
Comprehensive test suite for Assignee Performance Dashboard.
Covers Sections 58-62 of requirements:
- Assignee total conservation: SUM(assignee totals) == unique campaign leads
- Dynamic percentage calculations
- Status distribution
- Explicit UNASSIGNED bucket handling
- Created-On cohorts & cohort invariance across status transitions
- Drilldown operations by assignee, status, created date, and composite
- Strict LIVE_TELECRM isolation (demo data exclusion)
- Acceptance scenarios from Sections 59-62
"""
from datetime import date, datetime, timezone
import pytest
from sqlalchemy import func

from app.core.timezone import APP_TIMEZONE
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.assignee import Assignee
from app.models.lead_status_history import LeadStatusHistory
from app.services.analytics_service import analytics_service
from app.services.telecrm_sync_service import get_or_create_assignee, format_assignee_name
from app.services.status_service import compute_event_hash

TARGET_CAMPAIGN = "AA | Lead | TN | GenAI + Data Analytics | Sep 01"

def make_ist_utc(year: int, month: int, day: int, hour: int = 10, minute: int = 0) -> datetime:
    """Create timezone-aware UTC datetime corresponding to given IST time."""
    dt_ist = datetime(year, month, day, hour, minute, 0, tzinfo=APP_TIMEZONE)
    return dt_ist.astimezone(timezone.utc)


@pytest.fixture
def test_campaign(db_session):
    camp = Campaign(name=TARGET_CAMPAIGN, active=True)
    db_session.add(camp)
    db_session.commit()
    db_session.refresh(camp)
    return camp


def test_assignee_totals_equal_campaign_total(db_session, test_campaign):
    """
    Section 7 & 58: SUM(all assignee totals) == COUNT(DISTINCT live campaign leads)
    """
    assignee_a = Assignee(telecrm_assignee_id="emp_a@test.com", name="Alice", email="emp_a@test.com")
    assignee_b = Assignee(telecrm_assignee_id="emp_b@test.com", name="Bob", email="emp_b@test.com")
    db_session.add_all([assignee_a, assignee_b])
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    # 3 leads for Alice, 2 for Bob
    for i in range(3):
        db_session.add(Lead(
            telecrm_lead_id=f"L-A-{i}",
            campaign_id=test_campaign.id,
            created_on=c_dt,
            assignee_id=assignee_a.id,
            telecrm_assignee_id=assignee_a.telecrm_assignee_id,
            assignee_name=assignee_a.name,
            assignee=assignee_a.telecrm_assignee_id,
            current_status="Fresh Leads",
            data_origin="LIVE_TELECRM"
        ))
    for i in range(2):
        db_session.add(Lead(
            telecrm_lead_id=f"L-B-{i}",
            campaign_id=test_campaign.id,
            created_on=c_dt,
            assignee_id=assignee_b.id,
            telecrm_assignee_id=assignee_b.telecrm_assignee_id,
            assignee_name=assignee_b.name,
            assignee=assignee_b.telecrm_assignee_id,
            current_status="Presentation Scheduled",
            data_origin="LIVE_TELECRM"
        ))
    db_session.commit()

    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    assert summary.campaign_unique_leads == 5
    assert summary.reconciliation.sum_assignee_leads == 5
    assert summary.reconciliation.difference == 0
    assert summary.reconciliation.is_reconciled is True
    assert sum(a.total_leads for a in summary.assignees) == 5


def test_assignee_percentages(db_session, test_campaign):
    """
    Section 6 & 58: Formula: percentage_of_campaign = (assignee_total / campaign_unique_leads) * 100
    """
    a1 = Assignee(telecrm_assignee_id="emp_1@test.com", name="User 1")
    a2 = Assignee(telecrm_assignee_id="emp_2@test.com", name="User 2")
    db_session.add_all([a1, a2])
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    # User 1: 1 lead (25%), User 2: 3 leads (75%) -> Total: 4
    db_session.add(Lead(
        telecrm_lead_id="L-1", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a1.id, telecrm_assignee_id=a1.telecrm_assignee_id, assignee_name=a1.name,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    for i in range(3):
        db_session.add(Lead(
            telecrm_lead_id=f"L-2-{i}", campaign_id=test_campaign.id, created_on=c_dt,
            assignee_id=a2.id, telecrm_assignee_id=a2.telecrm_assignee_id, assignee_name=a2.name,
            current_status="Presentation Done", data_origin="LIVE_TELECRM"
        ))
    db_session.commit()

    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    map_pct = {a.telecrm_assignee_id: a.percentage_of_campaign for a in summary.assignees}
    assert map_pct["emp_1@test.com"] == 25.0
    assert map_pct["emp_2@test.com"] == 75.0


def test_assignee_status_distribution(db_session, test_campaign):
    """
    Section 13 & 58: Status percentages within an assignee must use assignee_total as denominator.
    """
    a = Assignee(telecrm_assignee_id="emp_dist@test.com", name="Dist User")
    db_session.add(a)
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    # Total 4 leads: 1 Fresh (25%), 2 Presentation Done (50%), 1 Fee Pending (25%)
    statuses = ["Fresh Leads", "Presentation Done", "Presentation Done", "Fee Pending"]
    for i, st in enumerate(statuses):
        db_session.add(Lead(
            telecrm_lead_id=f"L-DIST-{i}", campaign_id=test_campaign.id, created_on=c_dt,
            assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
            current_status=st, data_origin="LIVE_TELECRM"
        ))
    db_session.commit()

    detail = analytics_service.get_assignee_detail(db_session, test_campaign.id, str(a.id), data_origin="LIVE_TELECRM")
    assert detail.total_leads == 4
    st_map = {d.status: (d.count, d.percentage) for d in detail.status_distribution}
    assert st_map["Fresh Leads"] == (1, 25.0)
    assert st_map["Presentation Done"] == (2, 50.0)
    assert st_map["Fee Pending"] == (1, 25.0)


def test_unassigned_leads(db_session, test_campaign):
    """
    Section 7, 35 & 58: Unassigned leads must be preserved in explicit UNASSIGNED bucket.
    SUM(all assignee totals including UNASSIGNED) = Unique Campaign Leads.
    """
    a = Assignee(telecrm_assignee_id="emp_a@test.com", name="Alice")
    db_session.add(a)
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    db_session.add(Lead(
        telecrm_lead_id="L-ASSIGNED", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="L-UNASSIGNED", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=None, telecrm_assignee_id=None, assignee=None, assignee_name=None,
        current_status="Call Not Picked", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    assert summary.campaign_unique_leads == 2
    assert summary.reconciliation.assigned_leads == 1
    assert summary.reconciliation.unassigned_leads == 1
    assert summary.reconciliation.difference == 0

    unassigned_item = next((item for item in summary.assignees if item.assignee_id == "unassigned"), None)
    assert unassigned_item is not None
    assert unassigned_item.assignee_name == "UNASSIGNED"
    assert unassigned_item.total_leads == 1
    assert unassigned_item.percentage_of_campaign == 50.0


def test_assignee_created_on_cohort(db_session, test_campaign):
    """
    Section 16, 17, 18 & 58: Created On date must use DATE(leads.created_on in Asia/Kolkata).
    """
    a = Assignee(telecrm_assignee_id="emp_cohort@test.com", name="Cohort User")
    db_session.add(a)
    db_session.flush()

    sep2_dt = make_ist_utc(2026, 9, 2, 14, 0)
    sep3_dt = make_ist_utc(2026, 9, 3, 11, 0)

    db_session.add(Lead(
        telecrm_lead_id="C-1", campaign_id=test_campaign.id, created_on=sep2_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="C-2", campaign_id=test_campaign.id, created_on=sep3_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Presentation Done", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    detail = analytics_service.get_assignee_detail(db_session, test_campaign.id, str(a.id), data_origin="LIVE_TELECRM")
    c_map = {item.date: item.count for item in detail.created_on_distribution}
    assert c_map.get("2026-09-02") == 1
    assert c_map.get("2026-09-03") == 1


def test_assignee_status_drilldown(db_session, test_campaign):
    """
    Section 20 & 58: Clicking status count returns exact matching leads for that assignee and status.
    """
    a = Assignee(telecrm_assignee_id="emp_s_drill@test.com", name="Status Drill")
    db_session.add(a)
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    # 2 Presentation Done, 1 Fresh Leads
    db_session.add(Lead(
        telecrm_lead_id="SD-1", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Presentation Done", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="SD-2", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Presentation Done", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="SD-3", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    leads_res = analytics_service.get_leads_drilldown(
        db=db_session, campaign_id=test_campaign.id,
        assignee=str(a.id), current_status="Presentation Done", data_origin="LIVE_TELECRM"
    )
    assert leads_res.total == 2
    ids = {item.telecrm_lead_id for item in leads_res.items}
    assert ids == {"SD-1", "SD-2"}


def test_assignee_created_date_drilldown(db_session, test_campaign):
    """
    Section 21 & 58: Clicking date returns exact live campaign leads created on that date for assignee.
    """
    a = Assignee(telecrm_assignee_id="emp_d_drill@test.com", name="Date Drill")
    db_session.add(a)
    db_session.flush()

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    sep3_dt = make_ist_utc(2026, 9, 3, 10, 0)

    db_session.add(Lead(
        telecrm_lead_id="DD-1", campaign_id=test_campaign.id, created_on=sep2_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="DD-2", campaign_id=test_campaign.id, created_on=sep3_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    leads_res = analytics_service.get_leads_drilldown(
        db=db_session, campaign_id=test_campaign.id,
        assignee=str(a.id), cohort_date=date(2026, 9, 2), data_origin="LIVE_TELECRM"
    )
    assert leads_res.total == 1
    assert leads_res.items[0].telecrm_lead_id == "DD-1"


def test_assignee_status_and_cohort_drilldown(db_session, test_campaign):
    """
    Section 22 & 58: Clicking cell in matrix (Assignee + Created Date + Status) returns exact matching lead.
    """
    a = Assignee(telecrm_assignee_id="emp_cell@test.com", name="Cell Drill")
    db_session.add(a)
    db_session.flush()

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    sep3_dt = make_ist_utc(2026, 9, 3, 10, 0)

    db_session.add(Lead(
        telecrm_lead_id="CD-1", campaign_id=test_campaign.id, created_on=sep2_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Presentation Done", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="CD-2", campaign_id=test_campaign.id, created_on=sep2_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="CD-3", campaign_id=test_campaign.id, created_on=sep3_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        assignee=a.telecrm_assignee_id, current_status="Presentation Done", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    leads_res = analytics_service.get_leads_drilldown(
        db=db_session, campaign_id=test_campaign.id,
        assignee=str(a.id), cohort_date=date(2026, 9, 2), current_status="Presentation Done",
        data_origin="LIVE_TELECRM"
    )
    assert leads_res.total == 1
    assert leads_res.items[0].telecrm_lead_id == "CD-1"


def test_live_data_only(db_session, test_campaign):
    """
    Section 1, 45 & 58: Live queries must enforce data_origin == LIVE_TELECRM.
    """
    a = Assignee(telecrm_assignee_id="emp_live@test.com", name="Live User")
    db_session.add(a)
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    db_session.add(Lead(
        telecrm_lead_id="LIVE-001", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="LIVE-002", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    assert summary.campaign_unique_leads == 2
    assert summary.assignees[0].total_leads == 2


def test_demo_excluded(db_session, test_campaign):
    """
    Section 1 & 58: Demo records must NEVER contaminate LIVE_TELECRM assignee analytics.
    """
    a = Assignee(telecrm_assignee_id="emp_mix@test.com", name="Mix User")
    db_session.add(a)
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    db_session.add(Lead(
        telecrm_lead_id="LIVE-EX-1", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.add(Lead(
        telecrm_lead_id="DEMO-EX-1", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Presentation Done", data_origin="DEMO"
    ))
    db_session.commit()

    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    assert summary.campaign_unique_leads == 1
    assert summary.assignees[0].total_leads == 1
    assert summary.assignees[0].status_summary.get("Fresh Leads") == 1
    assert summary.assignees[0].status_summary.get("Presentation Done") == 0


def test_dynamic_assignees(db_session, test_campaign):
    """
    Section 29, 44 & 58: Assignees are discovered dynamically from DB, never hardcoded.
    """
    names = ["Kavitha", "Suresh", "Manikandan", "Preethi"]
    c_dt = make_ist_utc(2026, 9, 2)
    for n in names:
        a = Assignee(telecrm_assignee_id=f"{n.lower()}@test.com", name=n)
        db_session.add(a)
        db_session.flush()
        db_session.add(Lead(
            telecrm_lead_id=f"DYN-{n}", campaign_id=test_campaign.id, created_on=c_dt,
            assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
            current_status="Fresh Leads", data_origin="LIVE_TELECRM"
        ))
    db_session.commit()

    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    found_names = {item.assignee_name for item in summary.assignees}
    assert found_names == set(names)


def test_assignee_current_status_from_telecrm(db_session, test_campaign):
    """
    Section 26, 53 & 58: Assignee dashboard reflects verified current status.
    """
    a = Assignee(telecrm_assignee_id="emp_curr@test.com", name="Current Test")
    db_session.add(a)
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)
    mod_dt = make_ist_utc(2026, 9, 4)
    lead = Lead(
        telecrm_lead_id="CURR-001", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=a.id, telecrm_assignee_id=a.telecrm_assignee_id, assignee_name=a.name,
        current_status="Presentation Done", current_status_changed_at=mod_dt,
        data_origin="LIVE_TELECRM"
    )
    db_session.add(lead)
    db_session.commit()

    detail = analytics_service.get_assignee_detail(db_session, test_campaign.id, str(a.id), data_origin="LIVE_TELECRM")
    assert detail.status_summary["Presentation Done"] == 1
    assert detail.status_summary["Fresh Leads"] == 0


def test_assignee_sync_refresh(db_session, test_campaign):
    """
    Section 2, 58: Helper get_or_create_assignee correctly creates/resolves assignees.
    """
    emp_id = "new.consultant@analyticsavenue.in"
    assignee = get_or_create_assignee(db_session, emp_id)
    assert assignee is not None
    assert assignee.telecrm_assignee_id == emp_id
    assert assignee.name == "New Consultant"
    assert assignee.email == emp_id

    # Second call returns existing record (idempotent)
    assignee2 = get_or_create_assignee(db_session, emp_id)
    assert assignee2.id == assignee.id


# ========================================================
# ACCEPTANCE TEST SCENARIOS (Sections 59 - 62)
# ========================================================

def test_acceptance_scenario_section_59(db_session, test_campaign):
    """
    Section 59: Acceptance Test Scenario
    Campaign total = 10
    Assignees:
      A = 4 leads
      B = 3 leads
      C = 2 leads
      Unassigned = 1 lead

    Expected percentages:
      A = 40%
      B = 30%
      C = 20%
      Unassigned = 10%
      Sum = 100%

    Then: A's current statuses:
      Fresh = 1 (25%)
      Presentation Done = 2 (50%)
      Fee Pending = 1 (25%)
      A total = 4
    """
    assignee_a = Assignee(telecrm_assignee_id="emp_a@test.com", name="Assignee A")
    assignee_b = Assignee(telecrm_assignee_id="emp_b@test.com", name="Assignee B")
    assignee_c = Assignee(telecrm_assignee_id="emp_c@test.com", name="Assignee C")
    db_session.add_all([assignee_a, assignee_b, assignee_c])
    db_session.flush()

    c_dt = make_ist_utc(2026, 9, 2)

    # Assignee A: 4 leads (1 Fresh, 2 Presentation Done, 1 Fee Pending)
    a_statuses = ["Fresh Leads", "Presentation Done", "Presentation Done", "Fee Pending"]
    for i, st in enumerate(a_statuses):
        db_session.add(Lead(
            telecrm_lead_id=f"ACC-A-{i}", campaign_id=test_campaign.id, created_on=c_dt,
            assignee_id=assignee_a.id, telecrm_assignee_id=assignee_a.telecrm_assignee_id,
            assignee_name=assignee_a.name, assignee=assignee_a.telecrm_assignee_id,
            current_status=st, data_origin="LIVE_TELECRM"
        ))

    # Assignee B: 3 leads
    for i in range(3):
        db_session.add(Lead(
            telecrm_lead_id=f"ACC-B-{i}", campaign_id=test_campaign.id, created_on=c_dt,
            assignee_id=assignee_b.id, telecrm_assignee_id=assignee_b.telecrm_assignee_id,
            assignee_name=assignee_b.name, assignee=assignee_b.telecrm_assignee_id,
            current_status="Presentation Scheduled", data_origin="LIVE_TELECRM"
        ))

    # Assignee C: 2 leads
    for i in range(2):
        db_session.add(Lead(
            telecrm_lead_id=f"ACC-C-{i}", campaign_id=test_campaign.id, created_on=c_dt,
            assignee_id=assignee_c.id, telecrm_assignee_id=assignee_c.telecrm_assignee_id,
            assignee_name=assignee_c.name, assignee=assignee_c.telecrm_assignee_id,
            current_status="Call Not Picked", data_origin="LIVE_TELECRM"
        ))

    # Unassigned: 1 lead
    db_session.add(Lead(
        telecrm_lead_id="ACC-UNASSIGNED-1", campaign_id=test_campaign.id, created_on=c_dt,
        assignee_id=None, telecrm_assignee_id=None, assignee=None, assignee_name=None,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    ))
    db_session.commit()

    # Verify Campaign Summary
    summary = analytics_service.get_assignees_summary(db_session, test_campaign.id, data_origin="LIVE_TELECRM")
    assert summary.campaign_unique_leads == 10
    assert summary.reconciliation.sum_assignee_leads == 10
    assert summary.reconciliation.difference == 0
    assert summary.reconciliation.is_reconciled is True

    pct_map = {item.assignee_name: item.percentage_of_campaign for item in summary.assignees}
    assert pct_map["Assignee A"] == 40.0
    assert pct_map["Assignee B"] == 30.0
    assert pct_map["Assignee C"] == 20.0
    assert pct_map["UNASSIGNED"] == 10.0
    assert round(sum(pct_map.values()), 1) == 100.0

    # Verify Assignee A's status breakdown
    detail_a = analytics_service.get_assignee_detail(db_session, test_campaign.id, str(assignee_a.id), data_origin="LIVE_TELECRM")
    assert detail_a.total_leads == 4
    a_st_map = {item.status: (item.count, item.percentage) for item in detail_a.status_distribution}
    assert a_st_map["Fresh Leads"] == (1, 25.0)
    assert a_st_map["Presentation Done"] == (2, 50.0)
    assert a_st_map["Fee Pending"] == (1, 25.0)


def test_created_on_acceptance_scenario_sections_60_to_62(db_session, test_campaign):
    """
    Sections 60, 61, 62: Created On Invariance & Status Drilldown Acceptance Test
    Assignee A:
      Lead 1: Created Sep 2, Presentation Done Sep 4, Current = Presentation Done
      Lead 2: Created Sep 2, Fresh
      Lead 3: Created Sep 3, Call Not Picked
      Lead 4: Created Sep 3, Fee Pending

    Expected Today:
      Sep 2: Fresh = 1, Presentation Done = 1, Total = 2
      Sep 3: Call Not Picked = 1, Fee Pending = 1, Total = 2
      Assignee total = 4

    Critical rule (Section 61):
      Lead 1 status change on Sep 4 MUST remain in Sep 2 column! Must NOT move to Sep 4.

    Status drilldown test (Section 62):
      Click Assignee A + Sep 2 + Presentation Done -> Returns exactly Lead 1!
    """
    assignee_a = Assignee(telecrm_assignee_id="emp_a_cohort@test.com", name="Assignee A")
    db_session.add(assignee_a)
    db_session.flush()

    sep2 = make_ist_utc(2026, 9, 2, 9, 30)
    sep3 = make_ist_utc(2026, 9, 3, 10, 0)
    sep4 = make_ist_utc(2026, 9, 4, 15, 0)

    # Lead 1: Created Sep 2, status changed to Presentation Done on Sep 4
    lead1 = Lead(
        telecrm_lead_id="LEAD-1", campaign_id=test_campaign.id, created_on=sep2,
        assignee_id=assignee_a.id, telecrm_assignee_id=assignee_a.telecrm_assignee_id,
        assignee_name=assignee_a.name, assignee=assignee_a.telecrm_assignee_id,
        current_status="Presentation Done", current_status_changed_at=sep4,
        data_origin="LIVE_TELECRM"
    )
    # Lead 2: Created Sep 2, Fresh
    lead2 = Lead(
        telecrm_lead_id="LEAD-2", campaign_id=test_campaign.id, created_on=sep2,
        assignee_id=assignee_a.id, telecrm_assignee_id=assignee_a.telecrm_assignee_id,
        assignee_name=assignee_a.name, assignee=assignee_a.telecrm_assignee_id,
        current_status="Fresh Leads", current_status_changed_at=sep2,
        data_origin="LIVE_TELECRM"
    )
    # Lead 3: Created Sep 3, Call Not Picked
    lead3 = Lead(
        telecrm_lead_id="LEAD-3", campaign_id=test_campaign.id, created_on=sep3,
        assignee_id=assignee_a.id, telecrm_assignee_id=assignee_a.telecrm_assignee_id,
        assignee_name=assignee_a.name, assignee=assignee_a.telecrm_assignee_id,
        current_status="Call Not Picked", current_status_changed_at=sep3,
        data_origin="LIVE_TELECRM"
    )
    # Lead 4: Created Sep 3, Fee Pending
    lead4 = Lead(
        telecrm_lead_id="LEAD-4", campaign_id=test_campaign.id, created_on=sep3,
        assignee_id=assignee_a.id, telecrm_assignee_id=assignee_a.telecrm_assignee_id,
        assignee_name=assignee_a.name, assignee=assignee_a.telecrm_assignee_id,
        current_status="Fee Pending", current_status_changed_at=sep3,
        data_origin="LIVE_TELECRM"
    )
    db_session.add_all([lead1, lead2, lead3, lead4])
    db_session.flush()

    # Status history transition for Lead 1 on Sep 4
    db_session.add(LeadStatusHistory(
        lead_id=lead1.id, campaign_id=test_campaign.id, previous_status=None,
        new_status="Fresh Leads", status_changed_at=sep2, source="initial",
        event_hash=compute_event_hash("LEAD-1", None, "Fresh Leads", sep2.isoformat())
    ))
    db_session.add(LeadStatusHistory(
        lead_id=lead1.id, campaign_id=test_campaign.id, previous_status="Fresh Leads",
        new_status="Presentation Done", status_changed_at=sep4, source="sync",
        event_hash=compute_event_hash("LEAD-1", "Fresh Leads", "Presentation Done", sep4.isoformat())
    ))
    db_session.commit()

    detail = analytics_service.get_assignee_detail(db_session, test_campaign.id, str(assignee_a.id), data_origin="LIVE_TELECRM")
    matrix = detail.cohort_matrix

    # Verify cohort dates in matrix: Sep 2 and Sep 3 (NOT Sep 4!)
    assert "2026-09-02" in matrix.dates
    assert "2026-09-03" in matrix.dates
    assert "2026-09-04" not in matrix.dates, "Lead 1 status change on Sep 4 must NOT create or move lead to Sep 4 cohort!"

    # Find row cells for Fresh Leads and Presentation Done
    row_fresh = next((r for r in matrix.rows if r.status == "Fresh Leads"), None)
    row_done = next((r for r in matrix.rows if r.status == "Presentation Done"), None)
    row_not_picked = next((r for r in matrix.rows if r.status == "Call Not Picked"), None)
    row_fee = next((r for r in matrix.rows if r.status == "Fee Pending"), None)

    # Sep 2 column: Fresh = 1, Presentation Done = 1, Total = 2
    cell_sep2_fresh = next((c.count for c in row_fresh.cells if c.date == "2026-09-02"), 0)
    cell_sep2_done = next((c.count for c in row_done.cells if c.date == "2026-09-02"), 0)
    assert cell_sep2_fresh == 1
    assert cell_sep2_done == 1

    # Sep 3 column: Call Not Picked = 1, Fee Pending = 1, Total = 2
    cell_sep3_not_picked = next((c.count for c in row_not_picked.cells if c.date == "2026-09-03"), 0)
    cell_sep3_fee = next((c.count for c in row_fee.cells if c.date == "2026-09-03"), 0)
    assert cell_sep3_not_picked == 1
    assert cell_sep3_fee == 1

    # Grand total = 4
    assert matrix.grand_total == 4

    # SECTION 62 TEST: Drilldown Assignee A + Sep 2 + Presentation Done -> Expected exactly Lead 1!
    drilldown = analytics_service.get_leads_drilldown(
        db=db_session, campaign_id=test_campaign.id, assignee=str(assignee_a.id),
        cohort_date=date(2026, 9, 2), current_status="Presentation Done",
        data_origin="LIVE_TELECRM"
    )
    assert drilldown.total == 1
    assert drilldown.items[0].telecrm_lead_id == "LEAD-1"


@pytest.mark.asyncio
async def test_assignee_cohorts_api_without_dates(test_campaign, db_session):
    """
    Regression test:
    Verify that GET /api/dashboard/assignees/{id}/cohorts?campaign_id={id}
    without start_date/end_date/from_date/to_date works and does not raise
    TypeError: '>' not supported between instances of 'Query' and 'Query'.
    """
    import httpx
    from app.main import app
    from app.core.database import get_db

    assignee = Assignee(name="Test Assignee", telecrm_assignee_id="rep_999")
    db_session.add(assignee)
    db_session.commit()
    db_session.refresh(assignee)

    lead = Lead(
        telecrm_lead_id="LEAD-API-1",
        campaign_id=test_campaign.id,
        assignee_id=assignee.id,
        assignee=assignee.name,
        created_on=make_ist_utc(2026, 9, 2, 10, 0),
        current_status="Fresh Leads",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(lead)
    db_session.commit()

    from app.core.deps import require_approved_user
    from app.models.user import AccountStatus, User, UserRole
    test_user = User(
        id=999,
        full_name="Test Admin",
        email="testadmin@example.com",
        password_hash="x",
        role=UserRole.ADMIN.value,
        account_status=AccountStatus.ACTIVE.value,
        must_change_password=False,
    )
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[require_approved_user] = lambda: test_user
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            res = await client.get(
                f"/api/dashboard/assignees/{assignee.id}/cohorts?campaign_id={test_campaign.id}"
            )
            assert res.status_code == 200
            data = res.json()
            assert "dates" in data
            assert "rows" in data
            assert data["grand_total"] == 1
            assert "2026-09-02" in data["dates"]
    finally:
        app.dependency_overrides.clear()

