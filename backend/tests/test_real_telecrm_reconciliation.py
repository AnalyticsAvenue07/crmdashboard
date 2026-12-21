"""
Unit & Integration tests verifying exact bit-for-bit reconciliation of
TeleCRM Campaign Cohort Sync against real TeleCRM ground truth.
"""
from datetime import date
import pytest
from sqlalchemy import func
from app.core.database import SessionLocal
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.services.status_service import status_service
from app.services.analytics_service import analytics_service

TARGET_CAMPAIGN = "AA | Lead | TN | GenAI + Data Analytics | Sep 01"

EXPECTED_STATUS_COUNTS = {
    "Presentation Scheduled": 40,
    "Presentation Done": 28,
    "Call Back Later": 18,
    "Fresh Leads": 16,
    "Not Interested": 13,
    "Call Not Picked": 11,
    "Fee Pending": 6,
    "Future Prospect": 4,
    "Wrong Number": 2,
}


def test_status_mapping_coverage(db_session):
    """
    Verify all raw TeleCRM statuses map directly to canonical statuses
    without defaulting or remaining unmapped.
    """
    raw_to_canonical = {
        "Presentation Scheduled": "Presentation Scheduled",
        "presentation scheduled": "Presentation Scheduled",
        "Presentation Done": "Presentation Done",
        "presentation done": "Presentation Done",
        "Call Back Later": "Call Back Later",
        "call back later": "Call Back Later",
        "Fresh Leads": "Fresh Leads",
        "fresh leads": "Fresh Leads",
        "Not Interested": "Not Interested",
        "not interested": "Not Interested",
        "Call Not Picked": "Call Not Picked",
        "call not picked": "Call Not Picked",
        "Fee Pending": "Fee Pending",
        "fee pending": "Fee Pending",
        "Future Prospect": "Future Prospect",
        "future prospect": "Future Prospect",
        "Wrong Number": "Wrong Number",
        "wrong number": "Wrong Number",
        "Dead Lead": "Lost",
        "dead lead": "Lost",
        "Call Disconnect": "Call Not Picked",
        "call disconnect": "Call Not Picked",
        "Call Disconnected": "Call Not Picked",
        "Fee Issue": "Fee Pending",
        "Fee Negotation": "Fee Pending",
        "Fee Negotiation": "Fee Pending",
    }
    for raw, expected in raw_to_canonical.items():
        canonical = status_service.normalize_status(raw, db_session)
        assert canonical == expected, f"Mapping failed for raw status '{raw}': got '{canonical}', expected '{expected}'"


def test_postgres_live_telecrm_total_and_status_distribution():
    """
    Verify the live Postgres database contains exactly 138 LIVE_TELECRM leads
    with the exact canonical status distribution matching TeleCRM UI ground truth.
    """
    db = SessionLocal()
    try:
        camp = db.query(Campaign).filter(Campaign.name == TARGET_CAMPAIGN).first()
        if not camp:
            pytest.skip(f"Campaign '{TARGET_CAMPAIGN}' not found in live database")

        leads = (
            db.query(Lead)
            .filter(
                Lead.campaign_id == camp.id,
                Lead.data_origin == "LIVE_TELECRM",
            )
            .all()
        )
        if not leads:
            pytest.skip("No LIVE_TELECRM leads found in live database")

        assert len(leads) == 138, f"Expected 138 LIVE_TELECRM leads, found {len(leads)}"

        # Compute status distribution
        actual_counts = {}
        for lead in leads:
            st = lead.current_status
            actual_counts[st] = actual_counts.get(st, 0) + 1

        assert sum(actual_counts.values()) == 138

        for status, exp_count in EXPECTED_STATUS_COUNTS.items():
            act_count = actual_counts.get(status, 0)
            assert act_count == exp_count, (
                f"Status mismatch for '{status}': expected {exp_count}, got {act_count}"
            )
    finally:
        db.close()


def test_postgres_live_cohort_matrix():
    """
    Verify the Created-On Cohort Matrix on live data has exact status row totals
    matching the TeleCRM ground truth.
    """
    db = SessionLocal()
    try:
        camp = db.query(Campaign).filter(Campaign.name == TARGET_CAMPAIGN).first()
        if not camp:
            pytest.skip("Campaign not found")

        matrix = analytics_service.get_created_on_cohort_matrix(
            db=db,
            campaign_id=camp.id,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 14),
            data_origin="LIVE_TELECRM",
        )

        assert matrix.grand_total == 136  # 136 in Sep window + 2 July test leads = 138 total
        assert matrix.unique_campaign_leads == 136

        # Check row totals
        row_map = {row.status: row.total_across_created_dates for row in matrix.rows}
        assert row_map["Presentation Scheduled"] == 40
        assert row_map["Presentation Done"] == 28
        assert row_map["Call Back Later"] == 18
        assert row_map["Fresh Leads"] == 16
        assert row_map["Not Interested"] == 13
        assert row_map["Call Not Picked"] == 11
        assert row_map["Fee Pending"] == 6
        assert row_map["Future Prospect"] == 4
    finally:
        db.close()


def test_postgres_live_funnel_and_lateral_dispositions():
    """
    Verify Funnel widget counts and Lateral Dispositions match the ground truth.
    """
    db = SessionLocal()
    try:
        camp = db.query(Campaign).filter(Campaign.name == TARGET_CAMPAIGN).first()
        if not camp:
            pytest.skip("Campaign not found")

        funnel = analytics_service.get_executive_funnel(
            db=db,
            campaign_id=camp.id,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 14),
            data_origin="LIVE_TELECRM",
        )

        # Main funnel stages
        stages = {s.stage: s.count for s in funnel.core_stages}
        assert stages.get("Fresh Leads") == EXPECTED_STATUS_COUNTS["Fresh Leads"]
        assert stages.get("Presentation Scheduled") == EXPECTED_STATUS_COUNTS["Presentation Scheduled"]
        assert stages.get("Presentation Done") == EXPECTED_STATUS_COUNTS["Presentation Done"]
        assert stages.get("Fee Pending") == EXPECTED_STATUS_COUNTS["Fee Pending"]

        # Lateral dispositions
        lat_map = {l.stage: l.count for l in funnel.lateral_dispositions}
        assert lat_map.get("Call Not Picked") == EXPECTED_STATUS_COUNTS["Call Not Picked"]
        assert lat_map.get("Call Back Later") == EXPECTED_STATUS_COUNTS["Call Back Later"]
        assert lat_map.get("Future Prospect") == EXPECTED_STATUS_COUNTS["Future Prospect"]
        assert lat_map.get("Not Interested") == EXPECTED_STATUS_COUNTS["Not Interested"]
    finally:
        db.close()


def test_postgres_live_reconciliation_endpoint():
    """
    Verify the Reconciliation endpoint (/api/dashboard/reconciliation) returns
    complete agreement across widgets for LIVE_TELECRM.
    """
    db = SessionLocal()
    try:
        camp = db.query(Campaign).filter(Campaign.name == TARGET_CAMPAIGN).first()
        if not camp:
            pytest.skip("Campaign not found")

        rec = analytics_service.get_reconciliation(
            db=db,
            campaign_id=camp.id,
            data_origin="LIVE_TELECRM",
        )

        assert rec.live_leads_count == 138
        assert rec.is_reconciled is True
        assert rec.unknown_statuses_count == 0
        assert rec.duplicate_leads_count == 0

        for status, exp_count in EXPECTED_STATUS_COUNTS.items():
            assert rec.status_distribution.get(status, 0) == exp_count, (
                f"Reconciliation status mismatch for '{status}': expected {exp_count}, got {rec.status_distribution.get(status)}"
            )
    finally:
        db.close()


def test_postgres_demo_vs_live_isolation():
    """
    Verify DEMO and LIVE_TELECRM leads are strictly segregated with 0 cross-contamination.
    """
    db = SessionLocal()
    try:
        camp = db.query(Campaign).filter(Campaign.name == TARGET_CAMPAIGN).first()
        if not camp:
            pytest.skip("Campaign not found")

        live_leads = (
            db.query(Lead)
            .filter(Lead.campaign_id == camp.id, Lead.data_origin == "LIVE_TELECRM")
            .all()
        )
        demo_leads = (
            db.query(Lead)
            .filter(Lead.campaign_id == camp.id, Lead.data_origin == "DEMO")
            .all()
        )

        assert len(live_leads) == 138

        live_ids = {l.id for l in live_leads}
        demo_ids = {l.id for l in demo_leads}
        intersection = live_ids.intersection(demo_ids)
        assert len(intersection) == 0, f"Cross contamination detected: {intersection}"
    finally:
        db.close()
