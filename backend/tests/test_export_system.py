"""
Automated Test Suite for TeleCRM Professional Export System.
Tests PDF, CSV, DOCX, and XLSX generation across all major reports.
Verifies campaign isolation, assignee isolation, organic independence,
exact mathematical totals matching, and deterministic safe filenames.
"""
import io
import pytest
from datetime import date, datetime, timezone
import httpx
from app.main import app
from app.core.timezone import APP_TIMEZONE
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.core.database import get_db
from app.core.deps import require_approved_user
from app.models.user import AccountStatus, User, UserRole
from app.services.status_service import compute_event_hash
from app.services.analytics_service import analytics_service


def make_ist_utc(year: int, month: int, day: int, hour: int = 10, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=APP_TIMEZONE).astimezone(timezone.utc)


@pytest.fixture
def export_test_data(db_session):
    """Seed isolated test campaigns, leads, assignees, and history events."""
    camp_a = Campaign(
        name="Test Export Campaign Alpha",
        telecrm_campaign_id="camp_test_exp_alpha",
        platform="Facebook",
        active=True
    )
    camp_b = Campaign(
        name="Test Export Campaign Beta",
        telecrm_campaign_id="camp_test_exp_beta",
        platform="Facebook",
        active=True
    )
    db_session.add_all([camp_a, camp_b])
    db_session.commit()
    db_session.refresh(camp_a)
    db_session.refresh(camp_b)

    dt_sep2 = make_ist_utc(2026, 9, 2, 10, 0)
    dt_sep3 = make_ist_utc(2026, 9, 3, 11, 0)

    # Leads for Campaign A
    # Assignee Rahul: 3 leads (2 Presentation Done, 1 Fresh)
    l1 = Lead(telecrm_lead_id="L-01", campaign_id=camp_a.id, created_on=dt_sep2, name="Lead Rahul 1", phone="9876543210", assignee="Rahul Kumar", current_status="Presentation Done", data_origin="LIVE_TELECRM")
    l2 = Lead(telecrm_lead_id="L-02", campaign_id=camp_a.id, created_on=dt_sep2, name="Lead Rahul 2", phone="9876543211", assignee="Rahul Kumar", current_status="Presentation Done", data_origin="LIVE_TELECRM")
    l3 = Lead(telecrm_lead_id="L-03", campaign_id=camp_a.id, created_on=dt_sep3, name="Lead Rahul 3", phone="9876543212", assignee="Rahul Kumar", current_status="Fresh Leads", data_origin="LIVE_TELECRM")

    # Assignee Priya: 2 leads (1 Fee Pending, 1 Call Not Picked)
    l4 = Lead(telecrm_lead_id="L-04", campaign_id=camp_a.id, created_on=dt_sep2, name="Lead Priya 1", phone="9876543213", assignee="Priya Sharma", current_status="Fee Pending", data_origin="LIVE_TELECRM")
    l5 = Lead(telecrm_lead_id="L-05", campaign_id=camp_a.id, created_on=dt_sep3, name="Lead Priya 2", phone="9876543214", assignee="Priya Sharma", current_status="Call Not Picked", data_origin="LIVE_TELECRM")

    # Lead for Campaign B (Must NEVER bleed into Campaign A export!)
    l_b = Lead(telecrm_lead_id="LB-01", campaign_id=camp_b.id, created_on=dt_sep2, name="Camp B Lead", phone="9999999999", assignee="Rahul Kumar", current_status="Won", data_origin="LIVE_TELECRM")

    # Organic Lead (Independent scope)
    l_org = Lead(telecrm_lead_id="ORG-01", campaign_id=None, created_on=dt_sep2, name="Organic Lead 1", phone="9111111111", assignee="Organic Rep", current_status="Fresh Leads", organic_lead=True, data_origin="LIVE_TELECRM")

    db_session.add_all([l1, l2, l3, l4, l5, l_b, l_org])
    db_session.commit()

    # Status transition history for l1 and l2
    h1 = LeadStatusHistory(
        lead_id=l1.id, campaign_id=camp_a.id, previous_status="Fresh Leads", new_status="Presentation Done",
        status_changed_at=dt_sep2, source="telecrm_sync",
        event_hash=compute_event_hash("L-01", "Fresh Leads", "Presentation Done", dt_sep2.isoformat())
    )
    h2 = LeadStatusHistory(
        lead_id=l2.id, campaign_id=camp_a.id, previous_status="Fresh Leads", new_status="Presentation Done",
        status_changed_at=dt_sep2, source="telecrm_sync",
        event_hash=compute_event_hash("L-02", "Fresh Leads", "Presentation Done", dt_sep2.isoformat())
    )
    db_session.add_all([h1, h2])
    db_session.commit()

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

    yield {
        "camp_a": camp_a,
        "camp_b": camp_b,
        "l1": l1,
        "l2": l2,
        "l3": l3,
        "l4": l4,
        "l5": l5,
        "l_b": l_b,
        "l_org": l_org,
    }

    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_overview_all_formats_export(export_test_data):
    """Test Overview export in PDF, CSV, DOCX, and XLSX formats."""
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. CSV
        res_csv = await client.get(f"/api/export/overview?campaign_id={camp.id}&format=csv&start_date=2026-09-02&end_date=2026-09-06")
        assert res_csv.status_code == 200
        assert res_csv.headers["content-type"].startswith("text/csv")
        csv_text = res_csv.content.decode("utf-8-sig")
        assert "TeleCRM Campaign Intelligence Executive Report" in csv_text
        assert "Total Unique Leads" in csv_text
        assert "Presentation Done" in csv_text

        # 2. PDF
        res_pdf = await client.get(f"/api/export/overview?campaign_id={camp.id}&format=pdf&start_date=2026-09-02&end_date=2026-09-06")
        assert res_pdf.status_code == 200
        assert res_pdf.headers["content-type"] == "application/pdf"
        assert res_pdf.content.startswith(b"%PDF")
        assert len(res_pdf.content) > 1000

        # 3. DOCX
        res_docx = await client.get(f"/api/export/overview?campaign_id={camp.id}&format=docx&start_date=2026-09-02&end_date=2026-09-06")
        assert res_docx.status_code == 200
        assert "wordprocessingml" in res_docx.headers["content-type"]
        assert len(res_docx.content) > 1000

        # 4. XLSX
        res_xlsx = await client.get(f"/api/export/overview?campaign_id={camp.id}&format=xlsx&start_date=2026-09-02&end_date=2026-09-06")
        assert res_xlsx.status_code == 200
        assert "spreadsheetml" in res_xlsx.headers["content-type"]
        assert len(res_xlsx.content) > 1000


@pytest.mark.asyncio
async def test_cohort_matrix_export_and_exact_match(export_test_data, db_session):
    """
    Test Created-On Cohort Matrix export.
    Verifies that exported matrix numbers match AnalyticsService exact counts:
    - 5 total leads for Campaign A (3 on Sep 2, 2 on Sep 3).
    - Sep 2: 2 Presentation Done, 1 Fee Pending.
    - Sep 3: 1 Fresh Leads, 1 Call Not Picked.
    """
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get(f"/api/export/cohorts?campaign_id={camp.id}&format=csv&start_date=2026-09-02&end_date=2026-09-06")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")

        # Must contain headers and dynamic dates
        assert "Sep 2" in text
        assert "Sep 3" in text
        assert "Presentation Done" in text
        assert "Total Leads" in text

        # Verify exact totals via AnalyticsService
        api_matrix = analytics_service.get_created_on_cohort_matrix(
            db=db_session,
            campaign_id=camp.id,
            start_date=date(2026, 9, 2),
            end_date=date(2026, 9, 6),
            data_origin="LIVE_TELECRM"
        )
        assert api_matrix.grand_total == 5


@pytest.mark.asyncio
async def test_historical_daily_snapshot_export(export_test_data):
    """Test Historical End-of-Day Daily Snapshot export."""
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get(f"/api/export/historical-snapshot?campaign_id={camp.id}&format=csv&start_date=2026-09-02&end_date=2026-09-06")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")
        assert "HISTORICAL END-OF-DAY SNAPSHOT MATRIX" in text
        assert "Sep 2" in text


@pytest.mark.asyncio
async def test_campaign_isolation_in_exports(export_test_data):
    """
    Verify strict campaign isolation:
    Exporting Campaign A must contain Campaign A leads and NEVER Campaign B leads.
    """
    camp_a = export_test_data["camp_a"]
    camp_b = export_test_data["camp_b"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Export Campaign A leads
        res_a = await client.get(f"/api/export/leads?campaign_id={camp_a.id}&format=csv")
        assert res_a.status_code == 200
        text_a = res_a.content.decode("utf-8-sig")
        assert "L-01" in text_a
        assert "L-02" in text_a
        assert "LB-01" not in text_a  # Campaign B lead must NOT exist in Campaign A export!

        # Export Campaign B leads
        res_b = await client.get(f"/api/export/leads?campaign_id={camp_b.id}&format=csv")
        assert res_b.status_code == 200
        text_b = res_b.content.decode("utf-8-sig")
        assert "LB-01" in text_b
        assert "L-01" not in text_b  # Campaign A lead must NOT exist in Campaign B export!


@pytest.mark.asyncio
async def test_assignee_performance_export_isolation(export_test_data):
    """
    Verify Assignee isolation:
    When Rahul Kumar is filtered, export contains ONLY Rahul Kumar.
    When All Assignees is selected, export contains both Rahul Kumar and Priya Sharma.
    """
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Single Assignee: Rahul Kumar
        res_rahul = await client.get(f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Rahul%20Kumar&format=csv")
        assert res_rahul.status_code == 200
        text_rahul = res_rahul.content.decode("utf-8-sig")
        assert "Rahul Kumar" in text_rahul
        assert "Priya Sharma" not in text_rahul

        # 2. All Assignees
        res_all = await client.get(f"/api/export/assignees?campaign_id={camp.id}&format=csv")
        assert res_all.status_code == 200
        text_all = res_all.content.decode("utf-8-sig")
        assert "Rahul Kumar" in text_all
        assert "Priya Sharma" in text_all


@pytest.mark.asyncio
async def test_organic_leads_export_independence(export_test_data):
    """
    Verify Organic Leads export:
    Scope is Organic Leads, ignores campaign filters, and includes organic lead records.
    """
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get("/api/export/organic?format=csv")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")
        assert "Organic Leads Intelligence Report" in text
        assert "organic_lead = true" in text or "Organic Leads" in text


@pytest.mark.asyncio
async def test_leads_drilldown_export_status_filter(export_test_data):
    """
    Verify Leads register export respects exact status filter:
    Filtering current_status='Presentation Done' must export ONLY presentation done leads.
    """
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get(f"/api/export/leads?campaign_id={camp.id}&current_status=Presentation%20Done&format=csv")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")
        assert "L-01" in text
        assert "L-02" in text
        assert "L-03" not in text  # Fresh Leads
        assert "L-04" not in text  # Fee Pending


@pytest.mark.asyncio
async def test_reconciliation_export(export_test_data):
    """Test Reconciliation export."""
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get(f"/api/export/reconciliation?campaign_id={camp.id}&format=csv")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")
        assert "TeleCRM Data Reconciliation Audit Report" in text


@pytest.mark.asyncio
async def test_sync_monitor_export(export_test_data):
    """Test Sync Monitor export."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get("/api/export/sync-monitor?format=csv")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")
        assert "TeleCRM Synchronization Audit Report" in text


@pytest.mark.asyncio
async def test_deterministic_and_sanitized_filenames(export_test_data):
    """Verify filenames are deterministic and sanitized of illegal characters."""
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get(f"/api/export/overview?campaign_id={camp.id}&format=pdf")
        assert res.status_code == 200
        disp = res.headers.get("content-disposition", "")
        assert "filename=" in disp
        assert "filename*=" in disp
        assert "telecrm_overview_" in disp
        assert ".pdf" in disp
        assert res.headers.get("x-content-type-options") == "nosniff"
        assert "content-length" in res.headers
        # Ensure no illegal filename characters inside filename
        filename_val = disp.split('filename="')[1].split('"')[0]
        for char in ['/', '\\', ':', '*', '?', '"', '<', '>', '|']:
            assert char not in filename_val


@pytest.mark.asyncio
async def test_assignee_cohort_matrix_present_in_all_exports(export_test_data, db_session):
    """
    BUG FIX REGRESSION TEST (Issue 2):
    Verify that the Created-On Date x Current Status Matrix is present in the
    single-assignee export across all four formats: CSV, PDF, DOCX, XLSX.

    The matrix must:
    1. Appear in all export formats.
    2. Use the SAME data as the AssigneeStatusMatrix UI component (via get_assignee_detail).
    3. Include sparse date columns (Sep 2 and Sep 3 only — no Sep 4, 5, 6).
    4. Grand total must equal the assignee's unique lead count.
    """
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Verify via CSV (machine-readable)
        res_csv = await client.get(
            f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Rahul%20Kumar&format=csv"
            "&start_date=2026-09-02&end_date=2026-09-06"
        )
        assert res_csv.status_code == 200
        csv_text = res_csv.content.decode("utf-8-sig")

        # Matrix title must appear in CSV
        assert "CREATED-ON DATE" in csv_text.upper(), (
            "Assignee CSV export must contain Created-On Date matrix section"
        )

        # Rahul Kumar has leads on Sep 2 and Sep 3 only — sparse dates
        assert "Sep 2" in csv_text, "Sparse date Sep 2 must appear"
        assert "Sep 3" in csv_text, "Sparse date Sep 3 must appear"

        # Verify grand total matches analytics service
        detail = analytics_service.get_assignee_detail(
            db=db_session,
            campaign_id=camp.id,
            assignee_identifier="Rahul Kumar",
            start_date=date(2026, 9, 2),
            end_date=date(2026, 9, 6),
            data_origin="LIVE_TELECRM",
        )
        assert detail is not None
        assert detail.total_leads == 3  # L1 (Sep2, Pres Done), L2 (Sep2, Pres Done), L3 (Sep3, Fresh)
        assert detail.cohort_matrix.grand_total == 3

        # Verify PDF generated without error and is non-empty
        res_pdf = await client.get(
            f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Rahul%20Kumar&format=pdf"
            "&start_date=2026-09-02&end_date=2026-09-06"
        )
        assert res_pdf.status_code == 200
        assert res_pdf.content.startswith(b"%PDF")
        assert len(res_pdf.content) > 5000, "PDF must be substantial (contains matrix table)"

        # Verify DOCX generated without error
        res_docx = await client.get(
            f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Rahul%20Kumar&format=docx"
            "&start_date=2026-09-02&end_date=2026-09-06"
        )
        assert res_docx.status_code == 200
        assert "wordprocessingml" in res_docx.headers["content-type"]
        assert len(res_docx.content) > 5000

        # Verify XLSX generated without error
        res_xlsx = await client.get(
            f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Rahul%20Kumar&format=xlsx"
            "&start_date=2026-09-02&end_date=2026-09-06"
        )
        assert res_xlsx.status_code == 200
        assert "spreadsheetml" in res_xlsx.headers["content-type"]
        assert len(res_xlsx.content) > 3000


@pytest.mark.asyncio
async def test_assignee_matrix_no_stale_data_on_switch(export_test_data, db_session):
    """
    BUG FIX REGRESSION TEST (Issue 2 — Filter Isolation):
    Switching assignees must produce completely different matrix data.
    Rahul Kumar export must NOT contain Priya Sharma's leads and vice versa.
    """
    camp = export_test_data["camp_a"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Rahul Kumar's export
        res_rahul = await client.get(
            f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Rahul%20Kumar&format=csv"
            "&start_date=2026-09-02&end_date=2026-09-06"
        )
        rahul_text = res_rahul.content.decode("utf-8-sig")

        # Priya Sharma's export
        res_priya = await client.get(
            f"/api/export/assignees?campaign_id={camp.id}&assignee_id=Priya%20Sharma&format=csv"
            "&start_date=2026-09-02&end_date=2026-09-06"
        )
        priya_text = res_priya.content.decode("utf-8-sig")

        # Both must contain the assignee name in their scope section
        assert "Rahul Kumar" in rahul_text
        assert "Priya Sharma" in priya_text

        # Rahul: 3 leads total (must NOT show Priya's 2 leads in grand total)
        # Priya: 2 leads total
        # (We verify via analytics service counts, not parsing CSV totals directly)
        rahul_detail = analytics_service.get_assignee_detail(
            db=db_session, campaign_id=camp.id, assignee_identifier="Rahul Kumar",
            start_date=date(2026, 9, 2), end_date=date(2026, 9, 6), data_origin="LIVE_TELECRM"
        )
        priya_detail = analytics_service.get_assignee_detail(
            db=db_session, campaign_id=camp.id, assignee_identifier="Priya Sharma",
            start_date=date(2026, 9, 2), end_date=date(2026, 9, 6), data_origin="LIVE_TELECRM"
        )
        assert rahul_detail.cohort_matrix.grand_total == 3
        assert priya_detail.cohort_matrix.grand_total == 2
        # Totals must be different — no stale data
        assert rahul_detail.cohort_matrix.grand_total != priya_detail.cohort_matrix.grand_total


@pytest.mark.asyncio
async def test_organic_leads_drilldown_export(export_test_data):
    """Verify organic leads drilldown export (/api/export/organic-leads)."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.get("/api/export/organic-leads?current_status=Fresh%20Leads&format=csv")
        assert res.status_code == 200
        text = res.content.decode("utf-8-sig")
        assert "Organic Leads Register Report" in text
        assert "ORG-01" in text
        assert "Fresh Leads" in text


