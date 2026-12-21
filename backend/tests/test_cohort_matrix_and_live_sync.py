import pytest
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.services.analytics_service import analytics_service
from app.services.telecrm_client import TeleCRMClient
from app.core.timezone import APP_TIMEZONE

def make_ist_utc(year: int, month: int, day: int, hour: int = 10, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=APP_TIMEZONE).astimezone(timezone.utc)

def test_section_71_acceptance_scenario(db_session):
    """
    Section 71: 5 leads created on Sep 2:
    - 2 Presentation Done
    - 1 Call Not Picked
    - 2 Fresh Leads
    Total = 5.
    Created-On Cohort Matrix for Sep 2 must report:
    - Column Total for Sep 2 = 5
    - Grand Total = 5
    - Presentation Done row total = 2
    - Call Not Picked row total = 1
    - Fresh Leads row total = 2
    - Conservation: Sum(cells) == Sum(row totals) == Sum(col totals) == 5.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()
    db_session.refresh(camp)

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)

    leads_spec = [
        ("L-01", "Presentation Done"),
        ("L-02", "Presentation Done"),
        ("L-03", "Call Not Picked"),
        ("L-04", "Fresh Leads"),
        ("L-05", "Fresh Leads"),
    ]

    for lid, st in leads_spec:
        db_session.add(Lead(
            telecrm_lead_id=lid,
            campaign_id=camp.id,
            created_on=sep2_dt,
            name=f"Lead {lid}",
            current_status=st,
            data_origin="LIVE_TELECRM",
            last_synced_at=sep2_dt
        ))
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db=db_session,
        campaign_id=camp.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6),
        data_origin="LIVE_TELECRM"
    )

    # Validate Sep 2 column total
    sep2_idx = matrix.dates.index("2026-09-02")
    assert matrix.column_totals[sep2_idx] == 5
    assert matrix.grand_total == 5
    assert matrix.unique_campaign_leads == 5

    # Check row totals
    row_map = {r.status: r for r in matrix.rows}
    assert row_map["Presentation Done"].total_across_created_dates == 2
    assert row_map["Call Not Picked"].total_across_created_dates == 1
    assert row_map["Fresh Leads"].total_across_created_dates == 2

    # Check cell values
    assert row_map["Presentation Done"].cells[sep2_idx].count == 2
    assert row_map["Call Not Picked"].cells[sep2_idx].count == 1
    assert row_map["Fresh Leads"].cells[sep2_idx].count == 2

    # Conservation law
    sum_row_totals = sum(r.total_across_created_dates for r in matrix.rows)
    sum_col_totals = sum(matrix.column_totals)
    assert sum_row_totals == sum_col_totals == matrix.grand_total == 5

def test_section_72_second_cohort_addition(db_session):
    """
    Section 72: Add second cohort on Sep 3 (3 leads: 1 Won, 2 Not Interested).
    - Sep 2 column total remains 5
    - Sep 3 column total is 3
    - Grand total becomes 8
    - Each lead appears in EXACTLY ONE cell.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()

    # Sep 2 leads
    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    for lid, st in [("L-01", "Presentation Done"), ("L-02", "Presentation Done"), ("L-03", "Call Not Picked"), ("L-04", "Fresh Leads"), ("L-05", "Fresh Leads")]:
        db_session.add(Lead(telecrm_lead_id=lid, campaign_id=camp.id, created_on=sep2_dt, name=lid, current_status=st, data_origin="LIVE_TELECRM"))

    # Sep 3 leads
    sep3_dt = make_ist_utc(2026, 9, 3, 11, 0)
    for lid, st in [("L-06", "Won"), ("L-07", "Not Interested"), ("L-08", "Not Interested")]:
        db_session.add(Lead(telecrm_lead_id=lid, campaign_id=camp.id, created_on=sep3_dt, name=lid, current_status=st, data_origin="LIVE_TELECRM"))
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db=db_session,
        campaign_id=camp.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6),
        data_origin="LIVE_TELECRM"
    )

    sep2_idx = matrix.dates.index("2026-09-02")
    sep3_idx = matrix.dates.index("2026-09-03")

    assert matrix.column_totals[sep2_idx] == 5
    assert matrix.column_totals[sep3_idx] == 3
    assert matrix.grand_total == 8
    assert matrix.unique_campaign_leads == 8

    sum_row_totals = sum(r.total_across_created_dates for r in matrix.rows)
    sum_col_totals = sum(matrix.column_totals)
    assert sum_row_totals == sum_col_totals == 8

def test_section_73_status_change_preserves_created_cohort(db_session):
    """
    Section 73: Lead L-04 was created on Sep 2 as Fresh Leads.
    On Sep 4, its status changes to Presentation Scheduled.
    INVARIANT:
    - The lead STILL belongs to the Sep 2 Created-On column!
    - The column total for Sep 2 remains 5!
    - The column total for Sep 4 is 0 (assuming no new leads created on Sep 4).
    - In row 'Fresh Leads', cell Sep 2 drops from 2 to 1.
    - In row 'Presentation Scheduled', cell Sep 2 increases from 0 to 1.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    leads = [
        Lead(telecrm_lead_id="L-01", campaign_id=camp.id, created_on=sep2_dt, name="L-01", current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="L-02", campaign_id=camp.id, created_on=sep2_dt, name="L-02", current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="L-03", campaign_id=camp.id, created_on=sep2_dt, name="L-03", current_status="Call Not Picked", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="L-04", campaign_id=camp.id, created_on=sep2_dt, name="L-04", current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="L-05", campaign_id=camp.id, created_on=sep2_dt, name="L-05", current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    # Status change on Sep 4 for L-04
    l4 = db_session.query(Lead).filter(Lead.telecrm_lead_id == "L-04").first()
    l4.current_status = "Presentation Scheduled"
    l4.current_status_changed_at = make_ist_utc(2026, 9, 4, 14, 0)
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db=db_session,
        campaign_id=camp.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6),
        data_origin="LIVE_TELECRM"
    )

    assert "2026-09-02" in matrix.dates
    assert "2026-09-04" not in matrix.dates, "Empty date Sep 4 must not appear in matrix columns"
    sep2_idx = matrix.dates.index("2026-09-02")

    # Column total for Sep 2 MUST REMAIN 5!
    assert matrix.column_totals[sep2_idx] == 5
    assert matrix.grand_total == 5

    row_map = {r.status: r for r in matrix.rows}
    assert row_map["Fresh Leads"].cells[sep2_idx].count == 1
    assert row_map["Presentation Scheduled"].cells[sep2_idx].count == 1
    assert row_map["Presentation Done"].cells[sep2_idx].count == 2
    assert row_map["Call Not Picked"].cells[sep2_idx].count == 1

def test_dynamic_new_date_column(db_session):
    """
    Test dynamic expansion to Sep 14:
    Adding a lead on Sep 14 dynamically expands date range and creates Sep 14 column.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    db_session.add(Lead(telecrm_lead_id="L-01", campaign_id=camp.id, created_on=sep2_dt, name="L-01", current_status="Fresh Leads", data_origin="LIVE_TELECRM"))

    sep14_dt = make_ist_utc(2026, 9, 14, 10, 0)
    db_session.add(Lead(telecrm_lead_id="L-14", campaign_id=camp.id, created_on=sep14_dt, name="L-14", current_status="Presentation Scheduled", data_origin="LIVE_TELECRM"))
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db=db_session,
        campaign_id=camp.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 14),
        data_origin="LIVE_TELECRM"
    )

    assert "2026-09-14" in matrix.dates
    assert "Sep 14" in matrix.date_labels
    sep14_idx = matrix.dates.index("2026-09-14")
    assert matrix.column_totals[sep14_idx] == 1
    assert matrix.grand_total == 2

def test_demo_records_strictly_excluded_from_live(db_session):
    """
    Test DEMO records never leak into LIVE_TELECRM analytics.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()

    # Add LIVE lead
    db_session.add(Lead(
        telecrm_lead_id="LIVE-001",
        campaign_id=camp.id,
        created_on=make_ist_utc(2026, 9, 2, 10, 0),
        name="Live Lead",
        current_status="Won",
        data_origin="LIVE_TELECRM"
    ))

    # Add DEMO lead
    db_session.add(Lead(
        telecrm_lead_id="DEMO-001",
        campaign_id=camp.id,
        created_on=make_ist_utc(2026, 9, 2, 10, 0),
        name="Demo Lead",
        current_status="Lost",
        data_origin="DEMO"
    ))
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db=db_session,
        campaign_id=camp.id,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 6),
        data_origin="LIVE_TELECRM"
    )

    assert matrix.grand_total == 1
    assert matrix.unique_campaign_leads == 1
    row_map = {r.status: r for r in matrix.rows}
    assert row_map["Won"].total_across_created_dates == 1
    assert row_map["Lost"].total_across_created_dates == 0

def test_exact_drilldown_matching(db_session):
    """
    Test drilldown queries return exact matching leads for cohort_date + current_status.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    db_session.add(Lead(telecrm_lead_id="L-D1", campaign_id=camp.id, created_on=sep2_dt, name="Alice", current_status="Presentation Done", data_origin="LIVE_TELECRM"))
    db_session.add(Lead(telecrm_lead_id="L-D2", campaign_id=camp.id, created_on=sep2_dt, name="Bob", current_status="Presentation Done", data_origin="LIVE_TELECRM"))
    db_session.add(Lead(telecrm_lead_id="L-D3", campaign_id=camp.id, created_on=sep2_dt, name="Charlie", current_status="Fresh Leads", data_origin="LIVE_TELECRM"))
    db_session.commit()

    drilldown = analytics_service.get_leads_drilldown(
        db=db_session,
        campaign_id=camp.id,
        cohort_date=date(2026, 9, 2),
        current_status="Presentation Done",
        data_origin="LIVE_TELECRM"
    )

    assert drilldown.total == 2
    ids = {item.telecrm_lead_id for item in drilldown.items}
    assert ids == {"L-D1", "L-D2"}

def test_telecrm_client_matches_target_campaign():
    """
    Test TeleCRM client campaign identification logic.
    """
    client = TeleCRMClient()
    target = "AA | Lead | TN | GenAI + Data Analytics | Sep 01"

    # Match by fb_campaign (real TeleCRM field)
    assert client.matches_campaign({"fields": {"fb_campaign": target}}, target) is True
    assert client.matches_campaign({"fb_campaign": target}, target) is True

    # Match by batch Sept 1 / Sep 01
    assert client.matches_campaign({"fields": {"batch": "Sept 1"}}, target) is True
    assert client.matches_campaign({"fields": {"batch": "Sep 01"}}, target) is True

    # Match by campaign name
    assert client.matches_campaign({"fields": {"campaign": target}}, target) is True

    # Non-matching: different campaign (e.g. July batch)
    assert client.matches_campaign({
        "id": "jul123",
        "fields": {"fb_campaign": "AA | Lead | TN | GenAI + Data Analytics | Jul 19 2026"}
    }, target) is False

    # Non-matching: unrelated lead without campaign field
    assert client.matches_campaign({
        "id": "xyz999",
        "fields": {"name": "Other Person"}
    }, target) is False

def test_canonical_totals_consistency_across_all_endpoints(db_session):
    """
    Verify that every analytics endpoint agrees on the exact same canonical total,
    Funnel Fresh Leads and lateral dispositions match Cohort Matrix row totals,
    and Data Integrity Audit reports 0 violations.
    """
    camp = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(camp)
    db_session.commit()

    # Seed 5 distinct live leads across different dates and statuses
    leads_data = [
        ("L1", make_ist_utc(2026, 9, 1, 10, 0), "Fresh Leads"),
        ("L2", make_ist_utc(2026, 9, 2, 11, 0), "Presentation Scheduled"),
        ("L3", make_ist_utc(2026, 9, 3, 12, 0), "Presentation Done"),
        ("L4", make_ist_utc(2026, 9, 4, 13, 0), "Call Not Picked"),
        ("L5", make_ist_utc(2026, 9, 5, 14, 0), "Not Interested"),
    ]
    for lid, dt, st in leads_data:
        db_session.add(Lead(
            telecrm_lead_id=lid,
            campaign_id=camp.id,
            created_on=dt,
            name=f"Lead {lid}",
            current_status=st,
            data_origin="LIVE_TELECRM",
        ))
    # Also add 1 DEMO lead to verify strict exclusion
    db_session.add(Lead(
        telecrm_lead_id="DEMO-1",
        campaign_id=camp.id,
        created_on=make_ist_utc(2026, 9, 2, 10, 0),
        name="Demo Lead",
        current_status="Fresh Leads",
        data_origin="DEMO",
    ))
    db_session.commit()

    start_date = date(2026, 9, 1)
    end_date = date(2026, 9, 5)

    summary = analytics_service.get_summary(db_session, camp.id, start_date, end_date, data_origin="LIVE_TELECRM")
    matrix = analytics_service.get_created_on_cohort_matrix(db_session, camp.id, start_date, end_date, data_origin="LIVE_TELECRM")
    funnel = analytics_service.get_executive_funnel(db_session, camp.id, start_date, end_date, data_origin="LIVE_TELECRM")
    cohort = analytics_service.get_cohort_analysis(db_session, camp.id, start_date, end_date, data_origin="LIVE_TELECRM")
    dist = analytics_service.get_current_status_distribution(db_session, camp.id, data_origin="LIVE_TELECRM")
    recon = analytics_service.get_reconciliation(db_session, camp.id, data_origin="LIVE_TELECRM")
    audit = analytics_service.get_data_integrity(db_session, camp.id, start_date, end_date, data_origin="LIVE_TELECRM")

    # 1. Total leads agree across all widgets
    canonical_total = 5
    assert summary.total_leads == canonical_total
    assert matrix.grand_total == canonical_total
    assert matrix.unique_campaign_leads == canonical_total
    assert funnel.total_leads == canonical_total
    assert cohort.total_cohort_leads == canonical_total
    assert dist.total_leads == canonical_total
    assert recon.db_total_unique_leads == canonical_total
    assert recon.demo_records_excluded == 1

    # 2. Funnel Fresh Leads matches cohort matrix row total
    matrix_rows = {r.status: r.total_across_created_dates for r in matrix.rows}
    funnel_core = {s.stage: s.count for s in funnel.core_stages}
    funnel_lateral = {s.stage: s.count for s in funnel.lateral_dispositions}

    assert funnel_core["Fresh Leads"] == matrix_rows["Fresh Leads"] == 1

    # 3. Funnel lateral dispositions match cohort matrix row totals
    assert funnel_lateral["Call Not Picked"] == matrix_rows["Call Not Picked"] == 1
    assert funnel_lateral["Call Back Later"] == matrix_rows["Call Back Later"] == 0
    assert funnel_lateral["Future Prospect"] == matrix_rows["Future Prospect"] == 0
    assert funnel_lateral["Not Interested"] == matrix_rows["Not Interested"] == 1

    # 4. Data Integrity Audit reports 0 violations
    assert audit.days_with_issues == 0
    assert audit.is_fully_valid is True
