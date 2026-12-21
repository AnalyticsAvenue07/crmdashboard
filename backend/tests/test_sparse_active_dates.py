"""
Comprehensive Test Suite for Sparse Active Created-On Dates (Rules 57 to 70).
Verifies:
- Removal of empty zero-lead dates from Campaign Cohort Matrix
- Removal of empty zero-lead dates from Organic Cohort Matrix
- Sparse trend data for Campaign Lead Status Progression
- Sparse trend data for Organic Leads Created Over Time
- Consistent export payloads across PDF, CSV, DOCX, XLSX
- Campaign switching isolation & Organic independence
- Dynamic behavior of Today & Tomorrow
- Asia/Kolkata timezone boundary precision (23:30 IST)
- Conservation and mathematical integrity invariants
"""
from datetime import date, datetime, timedelta, timezone
import pytest
from app.core.timezone import APP_TIMEZONE, get_ist_now, to_ist_date
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.services.analytics_service import analytics_service
from app.services.organic_analytics_service import organic_analytics_service
from app.services.date_service import get_active_created_on_dates
from app.services.export.export_service import export_service


def make_ist_utc(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> datetime:
    """Helper to construct UTC datetime from IST calendar components."""
    dt_ist = datetime(year, month, day, hour, minute, 0, tzinfo=APP_TIMEZONE)
    return dt_ist.astimezone(timezone.utc)


def test_section_57_campaign_empty_dates(db_session):
    """
    Test 57:
    Fixture:
    Sep 2 = 5 leads
    Sep 3 = 0
    Sep 4 = 0
    Sep 5 = 2
    Sep 6 = 0
    Sep 7 = 3
    Expected matrix dates:
    Sep 2, Sep 5, Sep 7 (no Sep 3, Sep 4, Sep 6).
    """
    camp = Campaign(name="Campaign Sparse Test 57", active=True)
    db_session.add(camp)
    db_session.commit()

    leads = []
    # Sep 2 = 5 leads
    for i in range(5):
        leads.append(Lead(
            telecrm_lead_id=f"T57-SEP2-{i}", campaign_id=camp.id,
            created_on=make_ist_utc(2026, 9, 2, 10, i),
            current_status="Fresh Leads", data_origin="LIVE_TELECRM"
        ))
    # Sep 5 = 2 leads
    for i in range(2):
        leads.append(Lead(
            telecrm_lead_id=f"T57-SEP5-{i}", campaign_id=camp.id,
            created_on=make_ist_utc(2026, 9, 5, 11, i),
            current_status="Fresh Leads", data_origin="LIVE_TELECRM"
        ))
    # Sep 7 = 3 leads
    for i in range(3):
        leads.append(Lead(
            telecrm_lead_id=f"T57-SEP7-{i}", campaign_id=camp.id,
            created_on=make_ist_utc(2026, 9, 7, 12, i),
            current_status="Fresh Leads", data_origin="LIVE_TELECRM"
        ))
    db_session.add_all(leads)
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=date(2026, 9, 1), end_date=date(2026, 9, 10), data_origin="LIVE_TELECRM"
    )

    expected_dates = ["2026-09-02", "2026-09-05", "2026-09-07"]
    assert matrix.dates == expected_dates, f"Expected {expected_dates}, got {matrix.dates}"
    assert matrix.column_totals == [5, 2, 3]
    assert matrix.active_date_count == 3
    for empty_date in ["2026-09-01", "2026-09-03", "2026-09-04", "2026-09-06", "2026-09-08", "2026-09-09", "2026-09-10"]:
        assert empty_date not in matrix.dates


def test_section_58_organic_empty_dates(db_session):
    """
    Test 58:
    Fixture:
    Aug 5 = 1 lead
    Aug 6 = 0
    Aug 7 = 0
    Sep 2 = 1 lead
    Expected:
    Aug 5, Sep 2.
    """
    leads = [
        Lead(
            telecrm_lead_id="T58-AUG5", campaign_id=None,
            created_on=make_ist_utc(2026, 8, 5, 10, 0),
            current_status="Fresh Leads", organic_lead=True, data_origin="LIVE_TELECRM"
        ),
        Lead(
            telecrm_lead_id="T58-SEP2", campaign_id=None,
            created_on=make_ist_utc(2026, 9, 2, 14, 0),
            current_status="Presentation Done", organic_lead=True, data_origin="LIVE_TELECRM"
        ),
    ]
    db_session.add_all(leads)
    db_session.commit()

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session, start_date=date(2026, 8, 1), end_date=date(2026, 9, 10), data_origin="LIVE_TELECRM"
    )

    expected = ["2026-08-05", "2026-09-02"]
    assert matrix.dates == expected, f"Expected {expected}, got {matrix.dates}"
    assert matrix.column_totals == [1, 1]
    assert matrix.active_date_count == 2
    for empty_date in ["2026-08-06", "2026-08-07", "2026-08-20", "2026-09-01", "2026-09-03"]:
        assert empty_date not in matrix.dates


def test_section_59_status_zero_cell(db_session):
    """
    Test 59:
    Sep 2 has 5 leads:
    Fresh = 2
    Presentation Done = 3
    Call Not Picked = 0
    Sep 2 MUST appear.
    The Call Not Picked cell remains 0.
    """
    camp = Campaign(name="Campaign Status Zero Test 59", active=True)
    db_session.add(camp)
    db_session.commit()

    leads = [
        Lead(telecrm_lead_id="T59-1", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 9, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T59-2", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 9, 30), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T59-3", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 10, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T59-4", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 10, 30), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T59-5", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 11, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=date(2026, 9, 1), end_date=date(2026, 9, 5), data_origin="LIVE_TELECRM"
    )

    assert "2026-09-02" in matrix.dates
    sep2_idx = matrix.dates.index("2026-09-02")
    row_map = {r.status: r for r in matrix.rows}

    # Sep 2 column total = 5
    assert matrix.column_totals[sep2_idx] == 5
    # Fresh Leads = 2
    assert row_map["Fresh Leads"].cells[sep2_idx].count == 2
    # Presentation Done = 3
    assert row_map["Presentation Done"].cells[sep2_idx].count == 3
    # Call Not Picked = 0 (remains 0 in matrix, not omitted)
    assert row_map["Call Not Picked"].cells[sep2_idx].count == 0


def test_section_60_and_61_totals_and_row_totals(db_session):
    """
    Test 60 & 61:
    Sep 2 = 5 leads (Fresh=2, Presentation Done=3)
    Sep 5 = 2 leads (Fresh=1, Presentation Done=1)
    Sep 7 = 3 leads (Fresh=2, Won=1)
    Grand total: 10 (not calendar day count of 6 days).
    Row totals:
    Fresh: Sep2(2) + Sep5(1) + Sep7(2) = 5.
    Presentation Done: Sep2(3) + Sep5(1) = 4.
    Won: Sep7(1) = 1.
    SUM(row totals) = 5 + 4 + 1 = 10 == Grand Total.
    """
    camp = Campaign(name="Campaign Totals Test 60_61", active=True)
    db_session.add(camp)
    db_session.commit()

    leads = [
        # Sep 2
        Lead(telecrm_lead_id="T60-1", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 8, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-2", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 9, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-3", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 10, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-4", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 11, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-5", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 12, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        # Sep 5
        Lead(telecrm_lead_id="T60-6", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 5, 8, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-7", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 5, 9, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        # Sep 7
        Lead(telecrm_lead_id="T60-8", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 7, 8, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-9", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 7, 9, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T60-10", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 7, 10, 0), current_status="Won", data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=date(2026, 9, 2), end_date=date(2026, 9, 7), data_origin="LIVE_TELECRM"
    )

    # Grand total must be 10, NOT 6 (calendar days)
    assert matrix.grand_total == 10
    assert matrix.unique_campaign_leads == 10
    assert sum(matrix.column_totals) == 10

    row_map = {r.status: r for r in matrix.rows}
    assert row_map["Fresh Leads"].total_across_created_dates == 5
    assert row_map["Fresh Leads"].percentage == 50.0

    assert row_map["Presentation Done"].total_across_created_dates == 4
    assert row_map["Presentation Done"].percentage == 40.0

    assert row_map["Won"].total_across_created_dates == 1
    assert row_map["Won"].percentage == 10.0

    sum_rows = sum(r.total_across_created_dates for r in matrix.rows)
    assert sum_rows == 10


def test_section_62_campaign_chart_data(db_session):
    """
    Test 62:
    Campaign trend input must contain only active creation dates:
    Sep 2, Sep 5, Sep 7.
    No zero-value Sep 3/Sep 4/Sep 6 records.
    """
    camp = Campaign(name="Campaign Chart Trend Test 62", active=True)
    db_session.add(camp)
    db_session.commit()

    leads = [
        Lead(telecrm_lead_id="T62-1", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 10, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T62-2", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 5, 10, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T62-3", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 7, 10, 0), current_status="Won", data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    trends_resp = analytics_service.get_status_trends(
        db_session, camp.id, start_date=date(2026, 9, 1), end_date=date(2026, 9, 10), data_origin="LIVE_TELECRM"
    )

    trend_dates = [t.date for t in trends_resp.trends]
    assert trend_dates == ["2026-09-02", "2026-09-05", "2026-09-07"]
    for t in trends_resp.trends:
        assert t.total > 0, f"Date {t.date} has zero total, must not appear in chart dataset"


def test_section_63_organic_chart_data(db_session):
    """
    Test 63:
    Organic chart input:
    Aug 5 = 1
    Sep 2 = 1
    No intermediate zero dates.
    """
    leads = [
        Lead(telecrm_lead_id="T63-1", campaign_id=None, created_on=make_ist_utc(2026, 8, 5, 10, 0), current_status="Fresh Leads", organic_lead=True, data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T63-2", campaign_id=None, created_on=make_ist_utc(2026, 9, 2, 10, 0), current_status="Presentation Done", organic_lead=True, data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session, start_date=date(2026, 8, 1), end_date=date(2026, 9, 10), data_origin="LIVE_TELECRM"
    )

    chart_dates = [pt.date for pt in matrix.created_over_time]
    assert chart_dates == ["2026-08-05", "2026-09-02"]
    for pt in matrix.created_over_time:
        assert pt.count > 0


def test_section_64_export_sparse_dates(db_session):
    """
    Test 64:
    Exported matrix must contain exactly the same sparse dates as the UI.
    Verify PDF, CSV, DOCX, XLSX all consume report payload with active dates only.
    """
    camp = Campaign(name="Export Sparse Test 64", active=True)
    db_session.add(camp)
    db_session.commit()

    leads = [
        Lead(telecrm_lead_id="T64-1", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 10, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T64-2", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 6, 10, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="T64-3", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 11, 10, 0), current_status="Fee Pending", data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    payload = export_service.build_cohort_report(
        db_session, camp, start_date=date(2026, 9, 1), end_date=date(2026, 9, 15), data_origin="LIVE_TELECRM"
    )

    # Check table headers: ["Status", "Sep 2", "Sep 6", "Sep 11", "Total", "%"]
    matrix_table = payload.tables[0]
    expected_headers = ["Status", "Sep 2", "Sep 6", "Sep 11", "Total", "%"]
    assert matrix_table.headers == expected_headers

    # Verify all format renderers work without crashing and generate content
    for fmt in ["csv", "pdf", "docx", "xlsx"]:
        content, media_type, filename = export_service.render_format(payload, fmt)
        assert len(content) > 0, f"Export format {fmt} returned empty content"
        if fmt == "csv":
            csv_str = content.decode("utf-8")
            assert "Sep 2" in csv_str
            assert "Sep 6" in csv_str
            assert "Sep 11" in csv_str
            assert "Sep 3" not in csv_str
            assert "Sep 4" not in csv_str


def test_section_65_campaign_switch(db_session):
    """
    Test 65:
    Campaign A active dates: Jul 2, Jul 5, Jul 9.
    Campaign B active dates: Aug 1, Aug 10.
    Select A: only Jul dates.
    Select B: only Aug dates.
    No leakage.
    """
    camp_a = Campaign(name="Campaign A Switch Test", active=True)
    camp_b = Campaign(name="Campaign B Switch Test", active=True)
    db_session.add_all([camp_a, camp_b])
    db_session.commit()

    leads_a = [
        Lead(telecrm_lead_id="TA-1", campaign_id=camp_a.id, created_on=make_ist_utc(2026, 7, 2, 10, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="TA-2", campaign_id=camp_a.id, created_on=make_ist_utc(2026, 7, 5, 10, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="TA-3", campaign_id=camp_a.id, created_on=make_ist_utc(2026, 7, 9, 10, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM"),
    ]
    leads_b = [
        Lead(telecrm_lead_id="TB-1", campaign_id=camp_b.id, created_on=make_ist_utc(2026, 8, 1, 10, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="TB-2", campaign_id=camp_b.id, created_on=make_ist_utc(2026, 8, 10, 10, 0), current_status="Presentation Done", data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads_a + leads_b)
    db_session.commit()

    matrix_a = analytics_service.get_created_on_cohort_matrix(
        db_session, camp_a.id, start_date=date(2026, 7, 1), end_date=date(2026, 8, 31), data_origin="LIVE_TELECRM"
    )
    matrix_b = analytics_service.get_created_on_cohort_matrix(
        db_session, camp_b.id, start_date=date(2026, 7, 1), end_date=date(2026, 8, 31), data_origin="LIVE_TELECRM"
    )

    assert matrix_a.dates == ["2026-07-02", "2026-07-05", "2026-07-09"]
    assert "2026-08-01" not in matrix_a.dates

    assert matrix_b.dates == ["2026-08-01", "2026-08-10"]
    assert "2026-07-02" not in matrix_b.dates


def test_section_66_organic_independence(db_session):
    """
    Test 66:
    Changing selected campaign must NOT change Organic active dates.
    """
    camp = Campaign(name="Campaign For Organic Isolation Test", active=True)
    db_session.add(camp)
    db_session.commit()

    leads = [
        # Campaign lead on Sep 2
        Lead(telecrm_lead_id="CAMP-L1", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 2, 10, 0), current_status="Fresh Leads", organic_lead=False, data_origin="LIVE_TELECRM"),
        # Organic leads on Aug 15 and Sep 10
        Lead(telecrm_lead_id="ORG-L1", campaign_id=None, created_on=make_ist_utc(2026, 8, 15, 10, 0), current_status="Fresh Leads", organic_lead=True, data_origin="LIVE_TELECRM"),
        Lead(telecrm_lead_id="ORG-L2", campaign_id=None, created_on=make_ist_utc(2026, 9, 10, 10, 0), current_status="Presentation Done", organic_lead=True, data_origin="LIVE_TELECRM"),
    ]
    db_session.add_all(leads)
    db_session.commit()

    organic_matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session, start_date=date(2026, 8, 1), end_date=date(2026, 9, 30), data_origin="LIVE_TELECRM"
    )
    assert organic_matrix.dates == ["2026-08-15", "2026-09-10"]
    # Sep 2 campaign lead MUST NOT leak into organic active dates
    assert "2026-09-02" not in organic_matrix.dates


def test_section_67_and_68_today_behavior(db_session):
    """
    Test 67 & 68:
    Today has 0 leads: Today must NOT be added to Created-On Cohort matrix.
    Today has 1 lead created: Today appears automatically.
    """
    camp = Campaign(name="Today Dynamic Test", active=True)
    db_session.add(camp)
    db_session.commit()

    past_date = date(2026, 9, 1)
    leads = [
        Lead(telecrm_lead_id="PAST-1", campaign_id=camp.id, created_on=make_ist_utc(2026, 9, 1, 10, 0), current_status="Fresh Leads", data_origin="LIVE_TELECRM")
    ]
    db_session.add_all(leads)
    db_session.commit()

    today_ist = get_ist_now().date()
    # 1. Today with 0 leads
    matrix_before = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=past_date, end_date=today_ist, data_origin="LIVE_TELECRM"
    )
    if today_ist != past_date:
        assert today_ist.isoformat() not in matrix_before.dates

    # 2. Add lead created today
    lead_today = Lead(
        telecrm_lead_id="TODAY-LEAD", campaign_id=camp.id,
        created_on=get_ist_now(),
        current_status="Presentation Scheduled", data_origin="LIVE_TELECRM"
    )
    db_session.add(lead_today)
    db_session.commit()

    matrix_after = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=past_date, end_date=today_ist, data_origin="LIVE_TELECRM"
    )
    assert today_ist.isoformat() in matrix_after.dates
    assert matrix_after.dates[-1] == today_ist.isoformat()


def test_section_69_dynamic_tomorrow(db_session):
    """
    Test 69:
    Tomorrow with 0 leads: Tomorrow absent.
    After lead created tomorrow: Tomorrow appears.
    """
    camp = Campaign(name="Tomorrow Test", active=True)
    db_session.add(camp)
    db_session.commit()

    today_ist = get_ist_now().date()
    tomorrow_ist = today_ist + timedelta(days=1)

    lead_today = Lead(
        telecrm_lead_id="T69-TODAY", campaign_id=camp.id,
        created_on=get_ist_now(),
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    )
    db_session.add(lead_today)
    db_session.commit()

    matrix_1 = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=today_ist, end_date=tomorrow_ist, data_origin="LIVE_TELECRM"
    )
    assert tomorrow_ist.isoformat() not in matrix_1.dates

    # Add lead tomorrow
    tomorrow_dt = datetime.combine(tomorrow_ist, datetime.min.time(), tzinfo=APP_TIMEZONE)
    lead_tomorrow = Lead(
        telecrm_lead_id="T69-TOMORROW", campaign_id=camp.id,
        created_on=tomorrow_dt.astimezone(timezone.utc),
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    )
    db_session.add(lead_tomorrow)
    db_session.commit()

    matrix_2 = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=today_ist, end_date=tomorrow_ist, data_origin="LIVE_TELECRM"
    )
    assert tomorrow_ist.isoformat() in matrix_2.dates


def test_section_70_timezone_boundary_precision(db_session):
    """
    Test 70:
    Lead Created On: 23:30 IST.
    Must belong to that IST calendar date.
    A UTC conversion must not accidentally place it on the next date.
    """
    camp = Campaign(name="Timezone Boundary Test", active=True)
    db_session.add(camp)
    db_session.commit()

    # 23:30 IST on Sep 2 is 18:00 UTC on Sep 2
    late_lead_utc = make_ist_utc(2026, 9, 2, 23, 30)
    lead = Lead(
        telecrm_lead_id="TZ-LATE", campaign_id=camp.id,
        created_on=late_lead_utc,
        current_status="Fresh Leads", data_origin="LIVE_TELECRM"
    )
    db_session.add(lead)
    db_session.commit()

    active_dates = analytics_service.get_active_created_on_dates(
        db_session, camp.id, start_date=date(2026, 9, 1), end_date=date(2026, 9, 5), data_origin="LIVE_TELECRM"
    )

    assert active_dates == [date(2026, 9, 2)], f"Expected Sep 2, got {active_dates}"
    assert date(2026, 9, 3) not in active_dates


def test_section_71_mathematical_invariants(db_session):
    """
    Test 71:
    Invariant:
    SUM(matrix cells) == SUM(row totals) == SUM(column totals) == COUNT(DISTINCT relevant leads).
    Every column total > 0.
    """
    camp = Campaign(name="Mathematical Invariant Test", active=True)
    db_session.add(camp)
    db_session.commit()

    # 15 leads spread across 4 active dates
    dates_to_seed = [
        (date(2026, 9, 2), 4),
        (date(2026, 9, 6), 3),
        (date(2026, 9, 11), 5),
        (date(2026, 9, 15), 3),
    ]
    statuses = ["Fresh Leads", "Presentation Scheduled", "Presentation Done", "Fee Pending"]

    for d, count in dates_to_seed:
        for i in range(count):
            st = statuses[(i + d.day) % len(statuses)]
            db_session.add(Lead(
                telecrm_lead_id=f"INV-{d.isoformat()}-{i}",
                campaign_id=camp.id,
                created_on=make_ist_utc(d.year, d.month, d.day, 10, i),
                current_status=st,
                data_origin="LIVE_TELECRM",
            ))
    db_session.commit()

    matrix = analytics_service.get_created_on_cohort_matrix(
        db_session, camp.id, start_date=date(2026, 9, 1), end_date=date(2026, 9, 30), data_origin="LIVE_TELECRM"
    )

    assert len(matrix.dates) == 4
    assert matrix.grand_total == 15
    assert matrix.unique_campaign_leads == 15

    # Every column total > 0
    assert all(c > 0 for c in matrix.column_totals)

    # Invariant: sum of cells in each row equals row total
    for r in matrix.rows:
        assert sum(c.count for c in r.cells) == r.total_across_created_dates

    # Invariant: sum of cells in each column equals column total
    for col_idx, col_total in enumerate(matrix.column_totals):
        col_cell_sum = sum(r.cells[col_idx].count for r in matrix.rows)
        assert col_cell_sum == col_total

    # Grand total consistency
    assert sum(r.total_across_created_dates for r in matrix.rows) == 15
    assert sum(matrix.column_totals) == 15
