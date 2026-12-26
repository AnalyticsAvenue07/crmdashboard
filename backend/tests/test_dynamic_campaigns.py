import os
import re
from datetime import date, datetime, timezone
from unittest.mock import patch
from zoneinfo import ZoneInfo

import httpx
import pytest

from app.core.database import get_db
from app.core.deps import require_approved_user
from app.models.user import AccountStatus, User, UserRole
from app.core.timezone import APP_TIMEZONE
from app.main import app
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.services.analytics_service import analytics_service
from app.services.organic_analytics_service import organic_analytics_service
from app.services.status_service import compute_event_hash
from app.services.telecrm_sync_service import telecrm_sync_service

IST = ZoneInfo("Asia/Kolkata")


def make_ist_utc(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> datetime:
    ist_dt = datetime(year, month, day, hour, minute, tzinfo=IST)
    return ist_dt.astimezone(timezone.utc)


# ==============================================================================
# Helper fixture for FastAPI HTTP test client
# ==============================================================================
@pytest.fixture
def test_client(db_session):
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
    transport = httpx.ASGITransport(app=app)
    client = httpx.AsyncClient(transport=transport, base_url="http://testserver")
    yield client
    app.dependency_overrides.clear()


# ==============================================================================
# 1. test_campaign_dropdown_dynamic (Section 59.1)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_dropdown_dynamic(db_session, test_client):
    """
    Verify dropdown receives and displays campaigns dynamically returned by the API (not hardcoded).
    """
    c1 = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Sep 01",
        telecrm_campaign_id="camp_fb_sep01",
        platform="Facebook",
        source="Facebook",
        active=True,
    )
    c2 = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Jul 19 2026",
        telecrm_campaign_id="camp_fb_jul19",
        platform="Facebook",
        source="Facebook",
        active=True,
    )
    db_session.add_all([c1, c2])
    db_session.commit()

    # Add 2 leads to c1, 1 lead to c2
    l1 = Lead(
        telecrm_lead_id="FB-L1",
        campaign_id=c1.id,
        created_on=make_ist_utc(2026, 9, 1, 10),
        name="Lead Sep 1",
        current_status="Fresh Leads",
    )
    l2 = Lead(
        telecrm_lead_id="FB-L2",
        campaign_id=c1.id,
        created_on=make_ist_utc(2026, 9, 2, 11),
        name="Lead Sep 2",
        current_status="Presentation Done",
    )
    l3 = Lead(
        telecrm_lead_id="FB-L3",
        campaign_id=c2.id,
        created_on=make_ist_utc(2026, 7, 19, 10),
        name="Lead Jul 19",
        current_status="Fresh Leads",
    )
    db_session.add_all([l1, l2, l3])
    db_session.commit()

    resp = await test_client.get("/api/campaigns")
    assert resp.status_code == 200
    data = resp.json()

    assert data["total_campaigns"] == 2
    camp_ids = [c["telecrm_campaign_id"] for c in data["campaigns"]]
    assert "camp_fb_sep01" in camp_ids
    assert "camp_fb_jul19" in camp_ids

    sep_item = next(c for c in data["campaigns"] if c["telecrm_campaign_id"] == "camp_fb_sep01")
    assert sep_item["lead_count"] == 2
    assert sep_item["earliest_lead_date"] == "2026-09-01"

    jul_item = next(c for c in data["campaigns"] if c["telecrm_campaign_id"] == "camp_fb_jul19")
    assert jul_item["lead_count"] == 1
    assert jul_item["earliest_lead_date"] == "2026-07-19"


# ==============================================================================
# 2. test_discovers_all_facebook_campaigns (Section 59.2)
# ==============================================================================
def test_discovers_all_facebook_campaigns(db_session):
    """
    Sync pulls all leads, identifies distinct fields.fb_campaign values,
    and creates campaign registry entries for each.
    """
    c_sep = telecrm_sync_service.get_or_create_campaign(
        db_session, "AA | Lead | TN | GenAI + Data Analytics | Sep 01"
    )
    c_jul = telecrm_sync_service.get_or_create_campaign(
        db_session, "AA | Lead | TN | GenAI + Data Analytics | Jul 19 2026"
    )
    c_oct = telecrm_sync_service.get_or_create_campaign(
        db_session, "AA | Lead | TN | GenAI + Data Analytics | Oct 01"
    )

    assert c_sep.id is not None
    assert c_jul.id is not None
    assert c_oct.id is not None
    assert c_sep.platform == "Facebook"
    assert c_oct.platform == "Facebook"

    campaigns = db_session.query(Campaign).all()
    assert len(campaigns) == 3
    names = {c.name for c in campaigns}
    assert "AA | Lead | TN | GenAI + Data Analytics | Oct 01" in names


# ==============================================================================
# 3. test_non_facebook_campaign_excluded (Section 59.3)
# ==============================================================================
def test_non_facebook_campaign_excluded():
    """
    Campaigns with source != Facebook (e.g. Google Ads, pure Organic)
    are NOT added as Facebook campaigns.
    """
    from app.services.telecrm_client import TeleCRMClient

    client = TeleCRMClient()

    # Google Ads lead
    google_lead = {
        "id": "101",
        "fields": {
            "lead_source": "Google Ads",
            "campaign_name": "Search GenAI",
        },
    }
    assert client.extract_facebook_campaign(google_lead) is None

    # Pure Organic lead
    organic_lead = {
        "id": "102",
        "fields": {
            "lead_source": "Organic",
            "organic_lead": "Yes",
            "organic_source": "Instagram",
        },
    }
    assert client.extract_facebook_campaign(organic_lead) is None

    # Facebook Lead
    fb_lead = {
        "id": "103",
        "fields": {
            "lead_source": "Facebook",
            "fb_campaign": "AA | Lead | TN | GenAI + Data Analytics | Sep 01",
        },
    }
    extracted = client.extract_facebook_campaign(fb_lead)
    assert extracted is not None
    assert extracted["campaign_name"] == "AA | Lead | TN | GenAI + Data Analytics | Sep 01"
    assert extracted["platform"] == "Facebook"


# ==============================================================================
# 4. test_new_campaign_appears_after_sync (Section 59.4 & Section 61)
# ==============================================================================
@pytest.mark.asyncio
async def test_new_campaign_appears_after_sync(db_session, test_client):
    """
    Simulate new campaign in TeleCRM API, run sync, verify it appears in GET /api/campaigns.
    """
    c_initial = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Sep 01",
        telecrm_campaign_id="camp_fb_sep01",
        platform="Facebook",
        source="Facebook",
        active=True,
    )
    db_session.add(c_initial)
    db_session.commit()

    mock_leads = [
        {
            "id": "OCT-001",
            "name": "Oct Lead",
            "phone": "9888888888",
            "createdAt": 1790832000000,
            "status": "Fresh Leads",
            "fields": {
                "lead_source": "Facebook",
                "fb_campaign": "AA | Lead | TN | GenAI + Data Analytics | Oct 01",
            },
        }
    ]

    async def mock_fetch(page_size=100):
        yield mock_leads

    with patch.object(telecrm_sync_service.client, "fetch_all_leads", side_effect=mock_fetch):
        run_record = await telecrm_sync_service.run_sync(db=db_session)
        assert run_record.status in ("COMPLETE", "COMPLETED")

    resp = await test_client.get("/api/campaigns")
    assert resp.status_code == 200
    data = resp.json()

    c_names = [c["name"] for c in data["campaigns"]]
    assert "AA | Lead | TN | GenAI + Data Analytics | Oct 01" in c_names
    assert len(data["campaigns"]) == 2


# ==============================================================================
# 5. test_campaign_switch_changes_dashboard (Section 59.5)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_dashboard(db_session, test_client):
    """
    Switching selected campaign returns different data for all dashboard endpoints.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    db_session.add_all([
        Lead(telecrm_lead_id="A1", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A1", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="A2", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A2", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="A3", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 3), name="A3", current_status="Presentation Done"),
        Lead(telecrm_lead_id="B1", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name="B1", current_status="Fee Pending"),
    ])
    db_session.commit()

    resp_a = await test_client.get("/api/dashboard/summary?campaign_id=camp_a")
    resp_b = await test_client.get("/api/dashboard/summary?campaign_id=camp_b")
    assert resp_a.status_code == 200
    assert resp_b.status_code == 200

    sum_a = resp_a.json()
    sum_b = resp_b.json()

    assert sum_a["total_leads"] == 3
    assert sum_b["total_leads"] == 1
    assert sum_a["campaign"] == "Campaign A"
    assert sum_b["campaign"] == "Campaign B"


# ==============================================================================
# 6. test_campaign_switch_changes_kpis (Section 59.6)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_kpis(db_session, test_client):
    """
    KPIs (total leads, contacted, etc.) change to reflect selected campaign only.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    db_session.add_all([
        Lead(telecrm_lead_id="A1", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A1", current_status="Presentation Done"),
        Lead(telecrm_lead_id="B1", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name="B1", current_status="Fresh Leads"),
    ])
    db_session.commit()

    res_a = await test_client.get("/api/dashboard/summary?campaign_id=camp_a")
    res_b = await test_client.get("/api/dashboard/summary?campaign_id=camp_b")

    data_a = res_a.json()
    data_b = res_b.json()

    assert data_a["presentation_done"] == 1
    assert data_a["fresh_leads"] == 0

    assert data_b["fresh_leads"] == 1
    assert data_b["presentation_done"] == 0


# ==============================================================================
# 7. test_campaign_switch_changes_status_distribution (Section 59.7)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_status_distribution(db_session, test_client):
    """
    Status breakdown matches only leads in selected campaign.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    db_session.add_all([
        Lead(telecrm_lead_id="A1", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A1", current_status="Call Not Picked"),
        Lead(telecrm_lead_id="B1", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name="B1", current_status="Enrolled"),
    ])
    db_session.commit()

    res_a = await test_client.get("/api/dashboard/current-status?campaign_id=camp_a")
    res_b = await test_client.get("/api/dashboard/current-status?campaign_id=camp_b")

    dist_a = res_a.json()
    dist_b = res_b.json()

    assert dist_a["total_leads"] == 1
    assert dist_a["status_counts"].get("Call Not Picked") == 1

    assert dist_b["total_leads"] == 1
    assert dist_b["status_counts"].get("Enrolled") == 1


# ==============================================================================
# 8. test_campaign_switch_changes_cohort_matrix (Section 59.8)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_cohort_matrix(db_session, test_client):
    """
    Created-on cohorts only include leads from selected campaign.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    db_session.add_all([
        Lead(telecrm_lead_id="A1", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A1", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="A2", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A2", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="B1", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 3), name="B1", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="B2", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 3), name="B2", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="B3", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 3), name="B3", current_status="Fresh Leads"),
    ])
    db_session.commit()

    res_a = await test_client.get("/api/dashboard/created-on-cohorts?campaign_id=camp_a&start_date=2026-09-02&end_date=2026-09-04")
    res_b = await test_client.get("/api/dashboard/created-on-cohorts?campaign_id=camp_b&start_date=2026-09-02&end_date=2026-09-04")

    mat_a = res_a.json()
    mat_b = res_b.json()

    assert mat_a["grand_total"] == 2
    assert mat_b["grand_total"] == 3


# ==============================================================================
# 9. test_campaign_switch_changes_assignee_data (Section 59.9 & Section 64)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_assignee_data(db_session, test_client):
    """
    Assignee lead counts and metrics reflect only selected campaign.
    Rahul: 20 leads in Camp A, 5 leads in Camp B.
    Never shows 25 leads under either campaign view.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    leads_a = [
        Lead(
            telecrm_lead_id=f"RAHUL-A-{i}",
            campaign_id=c_a.id,
            created_on=make_ist_utc(2026, 9, 2),
            name=f"Rahul A {i}",
            current_status="Fresh Leads",
            assignee="Rahul",
            assignee_name="Rahul",
            telecrm_assignee_id="USR-RAHUL",
        )
        for i in range(20)
    ]
    leads_b = [
        Lead(
            telecrm_lead_id=f"RAHUL-B-{i}",
            campaign_id=c_b.id,
            created_on=make_ist_utc(2026, 9, 2),
            name=f"Rahul B {i}",
            current_status="Fresh Leads",
            assignee="Rahul",
            assignee_name="Rahul",
            telecrm_assignee_id="USR-RAHUL",
        )
        for i in range(5)
    ]
    db_session.add_all(leads_a + leads_b)
    db_session.commit()

    res_a = await test_client.get("/api/dashboard/assignees?campaign_id=camp_a")
    res_b = await test_client.get("/api/dashboard/assignees?campaign_id=camp_b")

    data_a = res_a.json()
    data_b = res_b.json()

    rahul_a = next(a for a in data_a["assignees"] if a["assignee_name"] == "Rahul")
    rahul_b = next(a for a in data_b["assignees"] if a["assignee_name"] == "Rahul")

    assert rahul_a["total_leads"] == 20
    assert rahul_b["total_leads"] == 5
    assert data_a["campaign_unique_leads"] == 20
    assert data_b["campaign_unique_leads"] == 5


# ==============================================================================
# 10. test_campaign_switch_changes_reconciliation (Section 59.10)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_reconciliation(db_session, test_client):
    """
    Reconciliation numbers match selected campaign's TeleCRM lead count.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    db_session.add_all([
        Lead(telecrm_lead_id="A1", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A1", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="A2", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="A2", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="B1", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name="B1", current_status="Fresh Leads"),
    ])
    db_session.commit()

    res_a = await test_client.get("/api/dashboard/reconciliation?campaign_id=camp_a")
    res_b = await test_client.get("/api/dashboard/reconciliation?campaign_id=camp_b")

    recon_a = res_a.json()
    recon_b = res_b.json()

    assert recon_a["db_total_unique_leads"] == 2
    assert recon_b["db_total_unique_leads"] == 1


# ==============================================================================
# 11. test_campaign_switch_changes_drilldown (Section 59.11)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_switch_changes_drilldown(db_session, test_client):
    """
    Lead drilldown returns only leads belonging to selected campaign.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    db_session.add_all([
        Lead(telecrm_lead_id="LEAD-A-1", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name="Unique Lead A", current_status="Fresh Leads"),
        Lead(telecrm_lead_id="LEAD-B-1", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name="Unique Lead B", current_status="Fresh Leads"),
    ])
    db_session.commit()

    res_a = await test_client.get("/api/leads?campaign_id=camp_a")
    res_b = await test_client.get("/api/leads?campaign_id=camp_b")

    leads_a = res_a.json()["items"]
    leads_b = res_b.json()["items"]

    assert len(leads_a) == 1
    assert leads_a[0]["telecrm_lead_id"] == "LEAD-A-1"

    assert len(leads_b) == 1
    assert leads_b[0]["telecrm_lead_id"] == "LEAD-B-1"


# ==============================================================================
# 12. test_campaign_state_persists_in_url (Section 59.12)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_state_persists_in_url(db_session, test_client):
    """
    Deep linking by telecrm_campaign_id or single campaign fetch loads correct campaign.
    """
    c = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Sep 01",
        telecrm_campaign_id="camp_fb_sep01",
        platform="Facebook",
        active=True,
    )
    db_session.add(c)
    db_session.commit()

    resp = await test_client.get("/api/campaigns/camp_fb_sep01")
    assert resp.status_code == 200
    camp_item = resp.json()
    assert camp_item["telecrm_campaign_id"] == "camp_fb_sep01"
    assert camp_item["name"] == "AA | Lead | TN | GenAI + Data Analytics | Sep 01"


# ==============================================================================
# 13. test_campaign_state_persists_on_refresh (Section 59.13)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_state_persists_on_refresh(db_session, test_client):
    """
    Page refresh with campaign in URL preserves selection (idempotent lookup).
    """
    c = Campaign(name="Campaign Test", telecrm_campaign_id="camp_test", platform="Facebook", active=True)
    db_session.add(c)
    db_session.commit()

    for _ in range(3):
        res = await test_client.get("/api/dashboard/summary?campaign_id=camp_test")
        assert res.status_code == 200
        assert res.json()["campaign"] == "Campaign Test"


# ==============================================================================
# 14. test_no_cross_campaign_data_leak (Section 59.14 & Section 60)
# ==============================================================================
@pytest.mark.asyncio
async def test_no_cross_campaign_data_leak(db_session, test_client):
    """
    Campaign A has 100 leads, Campaign B has 50 leads. Total = 150.
    Neither dashboard shows 150 leads.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    leads_a = [
        Lead(telecrm_lead_id=f"LEAD-A-{i}", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name=f"Lead A {i}", current_status="Fresh Leads")
        for i in range(100)
    ]
    leads_b = [
        Lead(telecrm_lead_id=f"LEAD-B-{i}", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name=f"Lead B {i}", current_status="Fresh Leads")
        for i in range(50)
    ]
    db_session.add_all(leads_a + leads_b)
    db_session.commit()

    assert db_session.query(Lead).count() == 150

    res_a = await test_client.get("/api/dashboard/summary?campaign_id=camp_a")
    res_b = await test_client.get("/api/dashboard/summary?campaign_id=camp_b")

    assert res_a.json()["total_leads"] == 100
    assert res_b.json()["total_leads"] == 50


# ==============================================================================
# 15. test_historical_campaign_remains_selectable (Section 59.15)
# ==============================================================================
@pytest.mark.asyncio
async def test_historical_campaign_remains_selectable(db_session, test_client):
    """
    Older campaigns (e.g., July 19 2026) remain in registry and selectable.
    """
    c_jul = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Jul 19 2026",
        telecrm_campaign_id="camp_fb_jul19",
        platform="Facebook",
        active=True,
    )
    db_session.add(c_jul)
    db_session.commit()

    lead_jul = Lead(
        telecrm_lead_id="JUL-01",
        campaign_id=c_jul.id,
        created_on=make_ist_utc(2026, 7, 19, 9, 30),
        name="Historical July Lead",
        current_status="Enrolled",
    )
    db_session.add(lead_jul)
    db_session.commit()

    res = await test_client.get("/api/dashboard/summary?campaign_id=camp_fb_jul19")
    assert res.status_code == 200
    data = res.json()
    assert data["total_leads"] == 1
    assert data["campaign"] == "AA | Lead | TN | GenAI + Data Analytics | Jul 19 2026"


# ==============================================================================
# 16. test_campaign_lead_counts_dynamic (Section 59.16)
# ==============================================================================
@pytest.mark.asyncio
async def test_campaign_lead_counts_dynamic(db_session, test_client):
    """
    Lead counts in dropdown match actual DB count per campaign dynamically.
    """
    c = Campaign(name="Dynamic Count Campaign", telecrm_campaign_id="camp_dyn", platform="Facebook", active=True)
    db_session.add(c)
    db_session.commit()

    res1 = await test_client.get("/api/campaigns")
    camp1 = next(item for item in res1.json()["campaigns"] if item["telecrm_campaign_id"] == "camp_dyn")
    assert camp1["lead_count"] == 0

    # Add 7 leads
    for i in range(7):
        db_session.add(Lead(
            telecrm_lead_id=f"DYN-{i}",
            campaign_id=c.id,
            created_on=make_ist_utc(2026, 9, 2),
            name=f"Lead {i}",
            current_status="Fresh Leads",
        ))
    db_session.commit()

    res2 = await test_client.get("/api/campaigns")
    camp2 = next(item for item in res2.json()["campaigns"] if item["telecrm_campaign_id"] == "camp_dyn")
    assert camp2["lead_count"] == 7


# ==============================================================================
# 17. test_no_hardcoded_campaign_names (Section 59.17)
# ==============================================================================
def test_no_hardcoded_campaign_names():
    """
    Inspect python backend route query definitions to ensure no hardcoded campaign string filters exist.
    """
    backend_dir = os.path.join(os.path.dirname(__file__), "..", "app", "api")
    route_files = [os.path.join(backend_dir, f) for f in os.listdir(backend_dir) if f.endswith(".py")]

    hardcoded_filter_patterns = [
        re.compile(r"Lead\.campaign_id\s*==\s*1\b"),
        re.compile(r"Campaign\.name\s*==\s*['\"]AA \| Lead"),
        re.compile(r"filter\(.*['\"]AA \| Lead.*\)"),
    ]

    for rf in route_files:
        with open(rf, "r", encoding="utf-8") as f:
            content = f.read()
            for pat in hardcoded_filter_patterns:
                match = pat.search(content)
                assert match is None, f"Found hardcoded campaign query pattern '{match.group(0)}' in {rf}"


# ==============================================================================
# Acceptance Scenario 1: Campaign A (100) vs Campaign B (50) (Section 60)
# ==============================================================================
@pytest.mark.asyncio
async def test_acceptance_scenario_1_isolation(db_session, test_client):
    """
    Acceptance Scenario 1:
    - Campaign A: 100 leads
    - Campaign B: 50 leads
    - Switch to A: Dashboard shows 100 leads, status distribution sums to 100, cohort matrix sums to 100.
    - Switch to B: Dashboard shows 50 leads, status distribution sums to 50, cohort matrix sums to 50.
    - Neither dashboard shows 150 leads.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    leads_a = []
    for i in range(50):
        leads_a.append(Lead(telecrm_lead_id=f"A-F-{i}", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name=f"A-F-{i}", current_status="Fresh Leads"))
    for i in range(30):
        leads_a.append(Lead(telecrm_lead_id=f"A-P-{i}", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name=f"A-P-{i}", current_status="Presentation Done"))
    for i in range(20):
        leads_a.append(Lead(telecrm_lead_id=f"A-E-{i}", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 3), name=f"A-E-{i}", current_status="Enrolled"))

    leads_b = []
    for i in range(20):
        leads_b.append(Lead(telecrm_lead_id=f"B-F-{i}", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 2), name=f"B-F-{i}", current_status="Fresh Leads"))
    for i in range(20):
        leads_b.append(Lead(telecrm_lead_id=f"B-P-{i}", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 3), name=f"B-P-{i}", current_status="Presentation Done"))
    for i in range(10):
        leads_b.append(Lead(telecrm_lead_id=f"B-E-{i}", campaign_id=c_b.id, created_on=make_ist_utc(2026, 9, 3), name=f"B-E-{i}", current_status="Enrolled"))

    db_session.add_all(leads_a + leads_b)
    db_session.commit()

    # Verify Campaign A
    res_sum_a = await test_client.get("/api/dashboard/summary?campaign_id=camp_a")
    sum_a = res_sum_a.json()
    assert sum_a["total_leads"] == 100

    res_status_a = await test_client.get("/api/dashboard/current-status?campaign_id=camp_a")
    status_a = res_status_a.json()
    assert status_a["total_leads"] == 100
    assert sum(status_a["status_counts"].values()) == 100

    res_matrix_a = await test_client.get("/api/dashboard/created-on-cohorts?campaign_id=camp_a&start_date=2026-09-02&end_date=2026-09-04")
    matrix_a = res_matrix_a.json()
    assert matrix_a["grand_total"] == 100

    # Verify Campaign B
    res_sum_b = await test_client.get("/api/dashboard/summary?campaign_id=camp_b")
    sum_b = res_sum_b.json()
    assert sum_b["total_leads"] == 50

    res_status_b = await test_client.get("/api/dashboard/current-status?campaign_id=camp_b")
    status_b = res_status_b.json()
    assert status_b["total_leads"] == 50
    assert sum(status_b["status_counts"].values()) == 50

    res_matrix_b = await test_client.get("/api/dashboard/created-on-cohorts?campaign_id=camp_b&start_date=2026-09-02&end_date=2026-09-04")
    matrix_b = res_matrix_b.json()
    assert matrix_b["grand_total"] == 50


# ==============================================================================
# Acceptance Scenario 2: October Campaign Auto-Discovery (Section 61)
# ==============================================================================
@pytest.mark.asyncio
async def test_acceptance_scenario_2_october_auto_discovery(db_session, test_client):
    """
    Acceptance Scenario 2:
    - Initial state: September campaign exists with leads.
    - TeleCRM returns new leads for 'AA | Lead | TN | GenAI + Data Analytics | Oct 01'.
    - Trigger sync.
    - Verify October campaign is auto-created in campaigns registry.
    - Verify dropdown now has both September and October.
    - No code change or migration needed.
    """
    c_sep = Campaign(
        name="AA | Lead | TN | GenAI + Data Analytics | Sep 01",
        telecrm_campaign_id="camp_fb_sep01",
        platform="Facebook",
        source="Facebook",
        active=True,
    )
    db_session.add(c_sep)
    db_session.commit()

    mock_leads = [
        {
            "id": "OCT-LEAD-1",
            "name": "Oct First Lead",
            "phone": "9777777777",
            "createdAt": 1790832000000,
            "status": "Fresh Leads",
            "fields": {
                "lead_source": "Facebook",
                "fb_campaign": "AA | Lead | TN | GenAI + Data Analytics | Oct 01",
            },
        }
    ]

    async def mock_fetch(page_size=100):
        yield mock_leads

    with patch.object(telecrm_sync_service.client, "fetch_all_leads", side_effect=mock_fetch):
        run_record = await telecrm_sync_service.run_sync(db=db_session)
        assert run_record.status in ("COMPLETE", "COMPLETED")

    resp = await test_client.get("/api/campaigns")
    assert resp.status_code == 200
    data = resp.json()

    assert data["total_campaigns"] == 2
    camp_names = [c["name"] for c in data["campaigns"]]
    assert "AA | Lead | TN | GenAI + Data Analytics | Sep 01" in camp_names
    assert "AA | Lead | TN | GenAI + Data Analytics | Oct 01" in camp_names


# ==============================================================================
# Acceptance Scenario 5: Assignee Isolation (Section 64)
# ==============================================================================
@pytest.mark.asyncio
async def test_acceptance_scenario_5_assignee_isolation(db_session, test_client):
    """
    Acceptance Scenario 5:
    - Rahul has 20 leads in Campaign A, 5 leads in Campaign B.
    - Camp A view shows Rahul with 20 leads.
    - Camp B view shows Rahul with 5 leads.
    - Neither view shows 25 leads.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    leads_a = [
        Lead(
            telecrm_lead_id=f"RAHUL-ISO-A-{i}",
            campaign_id=c_a.id,
            created_on=make_ist_utc(2026, 9, 2),
            name=f"Rahul A {i}",
            current_status="Fresh Leads",
            assignee="Rahul",
            assignee_name="Rahul",
            telecrm_assignee_id="USR-RAHUL",
        )
        for i in range(20)
    ]
    leads_b = [
        Lead(
            telecrm_lead_id=f"RAHUL-ISO-B-{i}",
            campaign_id=c_b.id,
            created_on=make_ist_utc(2026, 9, 2),
            name=f"Rahul B {i}",
            current_status="Fresh Leads",
            assignee="Rahul",
            assignee_name="Rahul",
            telecrm_assignee_id="USR-RAHUL",
        )
        for i in range(5)
    ]
    db_session.add_all(leads_a + leads_b)
    db_session.commit()

    res_a = await test_client.get("/api/dashboard/assignees?campaign_id=camp_a")
    res_b = await test_client.get("/api/dashboard/assignees?campaign_id=camp_b")

    assignees_a = res_a.json()["assignees"]
    assignees_b = res_b.json()["assignees"]

    rahul_a = next(a for a in assignees_a if a["assignee_name"] == "Rahul")
    rahul_b = next(a for a in assignees_b if a["assignee_name"] == "Rahul")

    assert rahul_a["total_leads"] == 20
    assert rahul_b["total_leads"] == 5
    assert res_a.json()["campaign_unique_leads"] == 20
    assert res_b.json()["campaign_unique_leads"] == 5


# ==============================================================================
# Acceptance Scenario 6: Organic Leads Independence (Section 65)
# ==============================================================================
@pytest.mark.asyncio
async def test_acceptance_scenario_6_organic_leads_unaffected(db_session, test_client):
    """
    Acceptance Scenario 6:
    - System has 50 organic leads (organic_lead = true).
    - Switching between Campaign A and Campaign B does NOT change organic lead count.
    - Organic leads remain 50 regardless of Facebook campaign selection.
    - Facebook campaign views NEVER include organic leads.
    """
    c_a = Campaign(name="Campaign A", telecrm_campaign_id="camp_a", platform="Facebook", active=True)
    c_b = Campaign(name="Campaign B", telecrm_campaign_id="camp_b", platform="Facebook", active=True)
    db_session.add_all([c_a, c_b])
    db_session.commit()

    # 10 Facebook leads in Camp A
    db_session.add_all([
        Lead(telecrm_lead_id=f"FB-A-{i}", campaign_id=c_a.id, created_on=make_ist_utc(2026, 9, 2), name=f"FB A {i}", current_status="Fresh Leads")
        for i in range(10)
    ])

    # 50 pure Organic leads (no campaign_id, organic_lead=True)
    organic_leads = [
        Lead(
            telecrm_lead_id=f"ORG-{i}",
            campaign_id=None,
            created_on=make_ist_utc(2026, 9, 2),
            name=f"Organic {i}",
            current_status="Fresh Leads",
            organic_lead=True,
            organic_lead_raw="Yes",
            data_origin="LIVE_TELECRM",
            raw_data={"source": "Instagram"},
        )
        for i in range(50)
    ]
    db_session.add_all(organic_leads)
    db_session.commit()

    assert db_session.query(Lead).filter(Lead.organic_lead == True).count() == 50

    # Organic summary
    org_sum = await test_client.get("/api/organic/summary")
    assert org_sum.status_code == 200
    assert org_sum.json()["total_organic_leads"] == 50

    # Facebook Campaign A summary
    fb_sum_a = await test_client.get("/api/dashboard/summary?campaign_id=camp_a")
    assert fb_sum_a.json()["total_leads"] == 10  # Only Facebook leads, NEVER organic!

    # Facebook Campaign B summary
    fb_sum_b = await test_client.get("/api/dashboard/summary?campaign_id=camp_b")
    assert fb_sum_b.json()["total_leads"] == 0   # B has 0 leads

    # Organic summary remains 50
    org_sum_again = await test_client.get("/api/organic/summary")
    assert org_sum_again.json()["total_organic_leads"] == 50
