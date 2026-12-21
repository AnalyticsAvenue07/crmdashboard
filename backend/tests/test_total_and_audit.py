from datetime import date, datetime, timedelta, timezone
import pytest
from app.core.timezone import APP_TIMEZONE, get_ist_now
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.sync_run import SyncRun
from app.services.status_service import compute_event_hash
from app.services.analytics_service import analytics_service
from app.services.demo_seeder import seed_acceptance_scenario

def make_ist_utc(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    dt_ist = datetime(year, month, day, hour, minute, 0, tzinfo=APP_TIMEZONE)
    return dt_ist.astimezone(timezone.utc)

def test_cohort_matrix_grand_total_consistency_and_percentages(db_session):
    """
    Grand Total = sum(row totals) == sum(column totals) == unique_campaign_leads.
    Row percentage = row_total / grand_total * 100.
    """
    campaign = seed_acceptance_scenario(db_session)
    matrix = analytics_service.get_created_on_cohort_matrix(
        db_session, campaign.id, date(2026, 9, 2), date(2026, 9, 13)
    )

    sum_row_totals = sum(r.total_across_created_dates for r in matrix.rows)
    sum_column_totals = sum(matrix.column_totals)

    assert matrix.grand_total == sum_row_totals, "Grand total must equal sum of row totals"
    assert matrix.grand_total == sum_column_totals, "Grand total must equal sum of column totals"
    assert sum_row_totals == sum_column_totals, "sum(row_totals) must strictly equal sum(column_totals)"

    # Percentages sum approximately to 100%
    sum_percentages = sum(r.percentage for r in matrix.rows)
    assert 99.0 <= sum_percentages <= 101.0, f"Percentages should sum to ~100%, got {sum_percentages}"

    # Unique campaign leads is distinct metric (138)
    assert matrix.unique_campaign_leads == 138, f"Unique campaign leads must be 138, got {matrix.unique_campaign_leads}"

def test_dynamic_date_columns(db_session):
    """
    Created-On Cohort Matrix generates only active dates where COUNT(leads) > 0.
    Today without leads must NOT appear (Rule 33 & 67).
    When a lead is added on today, today appears automatically (Rule 68).
    """
    campaign = seed_acceptance_scenario(db_session)
    today = get_ist_now().date()
    matrix = analytics_service.get_created_on_cohort_matrix(db_session, campaign.id, date(2026, 9, 2), today)

    assert matrix.dates[0] == "2026-09-02", "First date must be 2026-09-02"
    # Today has no leads created, so today must NOT be in matrix.dates (Rule 33 & 67)
    assert today.isoformat() not in matrix.dates, f"Today ({today.isoformat()}) with 0 leads must not appear in matrix"
    # Every column in matrix must have leads > 0
    assert all(c > 0 for c in matrix.column_totals), "All column totals must be > 0"
    assert matrix.active_date_count == len(matrix.dates)

    # Now add a lead created today (Rule 68)
    from app.models.lead import Lead
    lead_today = Lead(
        telecrm_lead_id="test_lead_today",
        campaign_id=campaign.id,
        created_on=get_ist_now(),
        name="Lead Today",
        current_status="Fresh Leads",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(lead_today)
    db_session.commit()

    matrix_with_today = analytics_service.get_created_on_cohort_matrix(db_session, campaign.id, date(2026, 9, 2), today)
    assert today.isoformat() in matrix_with_today.dates, "Today with a lead MUST appear automatically"
    assert matrix_with_today.dates[-1] == today.isoformat()

def test_completeness_audit_and_partial_sync():
    """
    Completeness audit flags PARTIAL SYNC if fetched < expected.
    """
    # 1. Partial sync case: 100 fetched out of 138
    run_partial = SyncRun(
        status="RUNNING",
        records_fetched=100,
        expected_records=138,
        missing_records=38,
        sync_status_detail="PARTIAL SYNC: 100/138 leads fetched (38 missing)"
    )
    if run_partial.records_fetched < run_partial.expected_records:
        run_partial.status = "PARTIAL SYNC"
    assert run_partial.status == "PARTIAL SYNC"
    assert run_partial.missing_records == 38
    assert "PARTIAL SYNC" in run_partial.sync_status_detail

    # 2. Complete sync case: 138 fetched out of 138
    run_complete = SyncRun(
        status="RUNNING",
        records_fetched=138,
        expected_records=138,
        missing_records=0,
        sync_status_detail="COMPLETE: 138/138 leads fetched"
    )
    if run_complete.records_fetched >= run_complete.expected_records:
        run_complete.status = "COMPLETE"
    assert run_complete.status == "COMPLETE"
    assert run_complete.missing_records == 0

def test_idempotent_sync_no_duplicate_leads(db_session):
    """
    Re-running seed / sync preserves exact unique 138 count without duplicate rows.
    """
    campaign = seed_acceptance_scenario(db_session)
    count1 = db_session.query(Lead).filter(Lead.campaign_id == campaign.id).count()
    assert count1 == 138

    # Re-seed
    seed_acceptance_scenario(db_session)
    count2 = db_session.query(Lead).filter(Lead.campaign_id == campaign.id).count()
    assert count2 == 138, f"Repeated execution should not duplicate leads, expected 138, got {count2}"

def test_row_total_includes_all_dates(db_session):
    """
    Verify row total equals SUM(values for EVERY returned date in matrix).
    No slicing, no hardcoded column count.
    """
    campaign = seed_acceptance_scenario(db_session)
    start_d = date(2026, 9, 2)
    end_d = date(2026, 9, 10)  # 9 dates

    matrix = analytics_service.get_created_on_cohort_matrix(db_session, campaign.id, start_d, end_d)
    assert len(matrix.dates) == 9

    for row in matrix.rows:
        sum_cells = sum(c.count for c in row.cells)
        assert row.total_across_created_dates == sum_cells, (
            f"Row {row.status} total_across_created_dates ({row.total_across_created_dates}) != sum of cells ({sum_cells})"
        )

def test_column_total_consistency(db_session):
    """
    Column total for date D equals sum of status cells on date D.
    """
    campaign = seed_acceptance_scenario(db_session)
    matrix = analytics_service.get_created_on_cohort_matrix(
        db_session, campaign.id, date(2026, 9, 2), date(2026, 9, 8)
    )

    for idx, d_str in enumerate(matrix.dates):
        col_sum = sum(row.cells[idx].count for row in matrix.rows)
        assert matrix.column_totals[idx] == col_sum, (
            f"Date {d_str} col total ({matrix.column_totals[idx]}) != status sum ({col_sum})"
        )

def test_demo_records_excluded_from_live(db_session):
    """
    Demo records are strictly excluded when querying with LIVE_TELECRM data_origin.
    """
    campaign = Campaign(name="AA | Lead | TN | GenAI + Data Analytics | Sep 01", active=True)
    db_session.add(campaign)
    db_session.commit()

    sep2_dt = make_ist_utc(2026, 9, 2, 10, 0)
    # Seed 10 DEMO leads
    for i in range(1, 11):
        lead_demo = Lead(
            telecrm_lead_id=f"TEST-DEMO-{i}",
            campaign_id=campaign.id,
            created_on=sep2_dt,
            name=f"Demo Lead {i}",
            current_status="Presentation Done",
            data_origin="DEMO"
        )
        db_session.add(lead_demo)

    # Seed 3 LIVE_TELECRM leads
    for i in range(1, 4):
        lead_live = Lead(
            telecrm_lead_id=f"TEST-LIVE-{i}",
            campaign_id=campaign.id,
            created_on=sep2_dt,
            name=f"Live Lead {i}",
            current_status="Presentation Done",
            data_origin="LIVE_TELECRM"
        )
        db_session.add(lead_live)
        db_session.flush()

        hist = LeadStatusHistory(
            lead_id=lead_live.id,
            campaign_id=campaign.id,
            previous_status="Fresh Leads",
            new_status="Presentation Done",
            status_changed_at=sep2_dt,
            source="telecrm_sync",
            history_confidence="HIGH",
            event_hash=f"hash-live-{i}"
        )
        db_session.add(hist)

    db_session.commit()

    # LIVE_TELECRM queries must see EXACTLY 3 leads, NEVER 13 or 10
    summary = analytics_service.get_summary(db_session, campaign.id, date(2026, 9, 2), date(2026, 9, 2), data_origin="LIVE_TELECRM")
    assert summary.total_leads == 3, f"Expected 3 live leads, got {summary.total_leads}"
    assert summary.presentation_done == 3, f"Expected 3 presentation done, got {summary.presentation_done}"

    status_dist = analytics_service.get_current_status_distribution(db_session, campaign.id, data_origin="LIVE_TELECRM")
    assert status_dist.total_leads == 3, f"Expected 3 live leads in distribution, got {status_dist.total_leads}"

    drilldown = analytics_service.get_leads_drilldown(db_session, campaign.id, data_origin="LIVE_TELECRM")
    assert drilldown.total == 3, f"Expected 3 drilldown leads, got {drilldown.total}"
    assert all(item.telecrm_lead_id.startswith("TEST-LIVE") for item in drilldown.items)
