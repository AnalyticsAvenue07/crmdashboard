from datetime import date, datetime, timezone
import pytest
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

from app.models.lead import Lead
from app.models.campaign import Campaign
from app.models.lead_status_history import LeadStatusHistory
from app.services.organic_analytics_service import organic_analytics_service
from app.services.organic_sync_service import organic_sync_service
from app.services.telecrm_client import TeleCRMClient

IST = ZoneInfo("Asia/Kolkata")

def make_utc_from_ist(year, month, day, hour=12, minute=0):
    ist_dt = datetime(year, month, day, hour, minute, tzinfo=IST)
    return ist_dt.astimezone(timezone.utc)

def test_organic_fixture_10_leads_cohort_invariants(db_session):
    """
    Requirement 62:
    10 Organic Leads fixture.
    Created: Sep2 = 5, Sep3 = 3, Sep4 = 2.
    Current statuses:
      Sep2 cohort: 2 Fresh Leads, 2 Presentation Done, 1 Call Not Picked
      Sep3 cohort: 1 Fresh Leads, 1 Fee Pending, 1 Future Prospect
      Sep4 cohort: 2 Not Interested
    Grand total = 10.
    """
    leads_spec = [
        # Sep 2 cohort (5 leads)
        ("sep2_1", make_utc_from_ist(2026, 9, 2, 10), "Fresh Leads"),
        ("sep2_2", make_utc_from_ist(2026, 9, 2, 11), "Fresh Leads"),
        ("sep2_3", make_utc_from_ist(2026, 9, 2, 12), "Presentation Done"),
        ("sep2_4", make_utc_from_ist(2026, 9, 2, 13), "Presentation Done"),
        ("sep2_5", make_utc_from_ist(2026, 9, 2, 14), "Call Not Picked"),
        # Sep 3 cohort (3 leads)
        ("sep3_1", make_utc_from_ist(2026, 9, 3, 10), "Fresh Leads"),
        ("sep3_2", make_utc_from_ist(2026, 9, 3, 11), "Fee Pending"),
        ("sep3_3", make_utc_from_ist(2026, 9, 3, 12), "Future Prospect"),
        # Sep 4 cohort (2 leads)
        ("sep4_1", make_utc_from_ist(2026, 9, 4, 10), "Not Interested"),
        ("sep4_2", make_utc_from_ist(2026, 9, 4, 11), "Not Interested"),
    ]

    for lid, created_on, status in leads_spec:
        lead = Lead(
            telecrm_lead_id=lid,
            campaign_id=None,
            created_on=created_on,
            name=f"Lead {lid}",
            phone="9999999999",
            current_status=status,
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        )
        db_session.add(lead)
    db_session.commit()

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 4),
        data_origin="LIVE_TELECRM"
    )

    # Invariants verification
    assert matrix.grand_total == 10
    assert matrix.unique_organic_leads == 10

    # Column totals: Sep2=5, Sep3=3, Sep4=2
    assert matrix.column_totals == [5, 3, 2]
    assert sum(matrix.column_totals) == 10

    # Row totals sum must be 10
    row_sum = sum(r.total for r in matrix.rows)
    assert row_sum == 10

    # Status breakdown checks
    status_row_map = {r.status: r for r in matrix.rows}
    assert status_row_map["Fresh Leads"].total == 3  # 2 on Sep2 + 1 on Sep3
    assert status_row_map["Presentation Done"].total == 2  # 2 on Sep2
    assert status_row_map["Call Not Picked"].total == 1  # 1 on Sep2
    assert status_row_map["Fee Pending"].total == 1  # 1 on Sep3
    assert status_row_map["Future Prospect"].total == 1  # 1 on Sep3
    assert status_row_map["Not Interested"].total == 2  # 2 on Sep4

    # Percentages check
    assert status_row_map["Fresh Leads"].percentage == 30.0
    assert status_row_map["Presentation Done"].percentage == 20.0
    assert status_row_map["Not Interested"].percentage == 20.0


def test_organic_status_change_does_not_move_created_on_cohort(db_session):
    """
    Requirement 63:
    Lead Created on Sep 2. Initially Fresh Leads.
    Status changed on Sep 4 to Presentation Done.
    Today: Presentation Done.
    Organic matrix must show:
      Sep 2 / Presentation Done = 1
      NOT Sep 4 / Presentation Done = 1.
    """
    lead = Lead(
        telecrm_lead_id="test_move_1",
        campaign_id=None,
        created_on=make_utc_from_ist(2026, 9, 2, 10),
        name="Cohort Anchor Lead",
        current_status="Presentation Done",
        current_status_changed_at=make_utc_from_ist(2026, 9, 4, 15),
        organic_lead=True,
        organic_lead_raw="Yes",
        data_origin="LIVE_TELECRM",
    )
    db_session.add(lead)
    db_session.commit()

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 4),
        data_origin="LIVE_TELECRM"
    )

    status_row_map = {r.status: r for r in matrix.rows}
    pres_done_row = status_row_map["Presentation Done"]

    # Cell 0 (Sep 2) must be 1
    assert pres_done_row.cells[0].date == "2026-09-02"
    assert pres_done_row.cells[0].count == 1

    # Sparse active dates: Sep 3 and Sep 4 had 0 leads created, so they MUST NOT appear
    assert matrix.dates == ["2026-09-02"]
    assert "2026-09-04" not in matrix.dates
    assert matrix.column_totals == [1]
    assert matrix.grand_total == 1


def test_organic_and_campaign_isolation(db_session):
    """
    Requirement 64:
    If a campaign lead has Organic Lead = NO, it must NOT appear in Organic Leads.
    If an organic lead has Organic Lead = YES, it MUST appear in Organic Leads,
    regardless of whether it belongs to any campaign.
    """
    camp = Campaign(name="Test Campaign", active=True)
    db_session.add(camp)
    db_session.flush()

    # Lead 1: In Campaign, but NOT organic
    l1 = Lead(
        telecrm_lead_id="camp_only_1",
        campaign_id=camp.id,
        created_on=make_utc_from_ist(2026, 9, 2),
        current_status="Fresh Leads",
        organic_lead=False,
        organic_lead_raw="No",
        data_origin="LIVE_TELECRM",
    )
    # Lead 2: Organic only (no campaign)
    l2 = Lead(
        telecrm_lead_id="organic_only_2",
        campaign_id=None,
        created_on=make_utc_from_ist(2026, 9, 2),
        current_status="Presentation Done",
        organic_lead=True,
        organic_lead_raw="Yes",
        data_origin="LIVE_TELECRM",
    )
    # Lead 3: Another Organic lead (campaign_id is NULL)
    l3 = Lead(
        telecrm_lead_id="organic_lead_3",
        campaign_id=None,
        created_on=make_utc_from_ist(2026, 9, 2),
        current_status="Won",
        organic_lead=True,
        organic_lead_raw="Yes",
        data_origin="LIVE_TELECRM",
    )
    db_session.add_all([l1, l2, l3])
    db_session.commit()

    summary = organic_analytics_service.get_organic_summary(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 2),
        data_origin="LIVE_TELECRM"
    )

    # Only l2 and l3 qualify for Organic
    assert summary.unique_organic_leads == 2

    # Verify drilldown returns only organic leads
    drilldown = organic_analytics_service.get_organic_leads_drilldown(
        db_session,
        cohort_date=date(2026, 9, 2),
        data_origin="LIVE_TELECRM"
    )
    returned_ids = {item.telecrm_lead_id for item in drilldown.items}
    assert "camp_only_1" not in returned_ids
    assert "organic_only_2" in returned_ids
    assert "organic_lead_3" in returned_ids


def test_demo_isolation_test(db_session):
    """
    Requirement 65:
    Given: 100 LIVE Organic Leads, 20 DEMO Organic Leads.
    Organic dashboard shows 100, not 120.
    """
    live_leads = [
        Lead(
            telecrm_lead_id=f"live_{i}",
            created_on=make_utc_from_ist(2026, 9, 2),
            current_status="Fresh Leads",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        )
        for i in range(100)
    ]
    demo_leads = [
        Lead(
            telecrm_lead_id=f"demo_{i}",
            created_on=make_utc_from_ist(2026, 9, 2),
            current_status="Fresh Leads",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="DEMO",
        )
        for i in range(20)
    ]
    db_session.add_all(live_leads + demo_leads)
    db_session.commit()

    summary = organic_analytics_service.get_organic_summary(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 2),
        data_origin="LIVE_TELECRM"
    )
    assert summary.unique_organic_leads == 100
    assert summary.total_organic_leads == 100

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 2),
        data_origin="LIVE_TELECRM"
    )
    assert matrix.grand_total == 100


@pytest.mark.asyncio
async def test_complete_pagination_no_early_stopping():
    """
    Requirement 66:
    Mock 3 pages:
      Page 1: 100 records
      Page 2: 100 records
      Page 3: 27 records
    Total: 227 records.
    Verify: 227 unique TeleCRM lead IDs fetched. No early stopping.
    """
    client = TeleCRMClient()

    # Generate mock batches
    page1 = [{"id": f"p1_{i}", "fields": {"organic_lead": "Yes"}} for i in range(100)]
    page2 = [{"id": f"p2_{i}", "fields": {"organic_lead": "Yes"}} for i in range(100)]
    page3 = [{"id": f"p3_{i}", "fields": {"organic_lead": "Yes"}} for i in range(27)]

    mock_responses = [
        {"data": page1, "total_count": 227},
        {"data": page2, "total_count": 227},
        {"data": page3, "total_count": 227},
    ]

    call_index = 0
    async def mock_post(body, params=None, retry_count=0):
        nonlocal call_index
        if call_index < len(mock_responses):
            resp = mock_responses[call_index]
            call_index += 1
            return resp
        return {"data": [], "total_count": 227}

    with patch.object(client, "_post", side_effect=mock_post):
        fetched = []
        async for batch in client.fetch_organic_leads(page_size=100):
            fetched.extend(batch)

        assert len(fetched) == 227
        unique_ids = {l["id"] for l in fetched}
        assert len(unique_ids) == 227
        assert client.organic_total_count == 227


def test_final_acceptance_test_scenario(db_session):
    """
    Requirement 81:
    Lead 1: Created Sep2, Current Presentation Done
    Lead 2: Created Sep2, Current Fresh Leads
    Lead 3: Created Sep2, Current Call Not Picked
    Lead 4: Created Sep3, Current Fresh Leads
    Lead 5: Created Sep3, Current Fee Pending
    Expected:
                  Sep2 Sep3 Total
    Fresh           1    1    2
    Presentation    1    0    1
    Call Not Picked 1    0    1
    Fee Pending     0    1    1
    Column total: Sep2 = 3, Sep3 = 2
    Grand total: 5
    """
    leads = [
        Lead(
            telecrm_lead_id="lead_1",
            created_on=make_utc_from_ist(2026, 9, 2, 9),
            current_status="Presentation Done",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        ),
        Lead(
            telecrm_lead_id="lead_2",
            created_on=make_utc_from_ist(2026, 9, 2, 10),
            current_status="Fresh Leads",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        ),
        Lead(
            telecrm_lead_id="lead_3",
            created_on=make_utc_from_ist(2026, 9, 2, 11),
            current_status="Call Not Picked",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        ),
        Lead(
            telecrm_lead_id="lead_4",
            created_on=make_utc_from_ist(2026, 9, 3, 9),
            current_status="Fresh Leads",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        ),
        Lead(
            telecrm_lead_id="lead_5",
            created_on=make_utc_from_ist(2026, 9, 3, 10),
            current_status="Fee Pending",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        ),
    ]
    db_session.add_all(leads)
    db_session.commit()

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 3),
        data_origin="LIVE_TELECRM"
    )

    assert matrix.column_totals == [3, 2]
    assert matrix.grand_total == 5

    status_row_map = {r.status: r for r in matrix.rows}
    assert status_row_map["Fresh Leads"].cells[0].count == 1
    assert status_row_map["Fresh Leads"].cells[1].count == 1
    assert status_row_map["Fresh Leads"].total == 2

    assert status_row_map["Presentation Done"].cells[0].count == 1
    assert status_row_map["Presentation Done"].cells[1].count == 0
    assert status_row_map["Presentation Done"].total == 1

    assert status_row_map["Call Not Picked"].cells[0].count == 1
    assert status_row_map["Call Not Picked"].cells[1].count == 0
    assert status_row_map["Call Not Picked"].total == 1

    assert status_row_map["Fee Pending"].cells[0].count == 0
    assert status_row_map["Fee Pending"].cells[1].count == 1
    assert status_row_map["Fee Pending"].total == 1


def test_drilldown_invariant(db_session):
    """
    Requirement 60:
    Every visible count must equal its drilldown count.
    If Sep 2 / Presentation Done = 2, drilldown must return exactly 2 leads.
    """
    for i in range(2):
        l = Lead(
            telecrm_lead_id=f"drill_pres_{i}",
            created_on=make_utc_from_ist(2026, 9, 2, 10 + i),
            current_status="Presentation Done",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
        )
        db_session.add(l)
    db_session.commit()

    matrix = organic_analytics_service.get_organic_cohort_matrix(
        db_session,
        start_date=date(2026, 9, 2),
        end_date=date(2026, 9, 2),
        data_origin="LIVE_TELECRM"
    )
    status_row_map = {r.status: r for r in matrix.rows}
    cell_count = status_row_map["Presentation Done"].cells[0].count
    assert cell_count == 2

    drilldown = organic_analytics_service.get_organic_leads_drilldown(
        db_session,
        cohort_date=date(2026, 9, 2),
        current_status="Presentation Done",
        data_origin="LIVE_TELECRM"
    )
    assert drilldown.total == 2
    assert len(drilldown.items) == 2
