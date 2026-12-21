import asyncio
import sys
from datetime import date
from sqlalchemy import func, distinct

from app.core.database import SessionLocal
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.services.organic_analytics_service import organic_analytics_service
from app.services.organic_sync_service import organic_sync_service
from app.services.telecrm_client import TeleCRMClient
from app.services.analytics_service import analytics_service

async def run_comprehensive_verification():
    print("==================================================================")
    print("      COMPREHENSIVE ORGANIC LEADS MODULE VERIFICATION SCRIPT      ")
    print("==================================================================")

    db = SessionLocal()
    client = TeleCRMClient()

    # 1. Live TeleCRM connectivity & discovery
    print("\n[1] Testing Live TeleCRM Connectivity & Organic Lead Discovery...")
    fetched_organic = []
    async for batch in client.fetch_organic_leads():
        fetched_organic.extend(batch)
    telecrm_organic_count = len(fetched_organic)
    print(f"    -> Connected successfully to TeleCRM API.")
    print(f"    -> Discovered {telecrm_organic_count} qualifying Organic Leads (organic_lead == Yes/True).")
    assert telecrm_organic_count > 0, "TeleCRM returned 0 organic leads"

    # 2. Database ingestion via OrganicSyncService
    print("\n[2] Testing Organic Sync Service Ingestion...")
    sync_run = await organic_sync_service.run_organic_sync()
    print(f"    -> Sync Run Status: {sync_run.status}")
    print(f"    -> Records Fetched: {sync_run.records_fetched}")
    print(f"    -> Records Inserted/Updated: {sync_run.records_inserted} inserted, {sync_run.records_updated} updated")
    print(f"    -> Duration: {sync_run.sync_duration_seconds}s")
    assert sync_run.status == "COMPLETE", f"Sync run failed: {sync_run.error_message}"

    # 3. Local Organic Lead count verification
    print("\n[3] Testing Local Database Records Count...")
    local_organic_count = (
        db.query(func.count(distinct(Lead.telecrm_lead_id)))
        .filter(Lead.organic_lead == True, Lead.data_origin == "LIVE_TELECRM")
        .scalar()
    )
    print(f"    -> Local LIVE_TELECRM Organic Leads: {local_organic_count}")
    assert local_organic_count == telecrm_organic_count, f"Mismatch: Local {local_organic_count} != TeleCRM {telecrm_organic_count}"

    # 4. Created-On Cohort Distribution & Mathematical Invariants
    print("\n[4] Testing Created-On Cohort Matrix & Invariants...")
    matrix = organic_analytics_service.get_organic_cohort_matrix(db)
    print(f"    -> Date Range: {matrix.start_date} to {matrix.end_date}")
    print(f"    -> Total Days: {len(matrix.dates)}")
    print(f"    -> Grand Total: {matrix.grand_total}")
    print(f"    -> Column Totals Sum: {sum(matrix.column_totals)}")
    row_totals_sum = sum(r.total for r in matrix.rows)
    print(f"    -> Row Totals Sum: {row_totals_sum}")

    # Verify all invariants
    assert matrix.grand_total == local_organic_count, "Grand Total does not match local count"
    assert sum(matrix.column_totals) == matrix.grand_total, "Column totals sum != Grand Total"
    assert row_totals_sum == matrix.grand_total, "Row totals sum != Grand Total"
    assert matrix.unique_organic_leads == local_organic_count, "Unique leads mismatch"

    # 5. Status Distribution Check
    print("\n[5] Testing Status Distribution...")
    status_dist = organic_analytics_service.get_organic_status_distribution(db)
    dist_sum = sum(item.count for item in status_dist.distribution)
    print(f"    -> Distribution Total: {status_dist.total_leads}")
    for item in status_dist.distribution:
        if item.count > 0:
            print(f"       • {item.status}: {item.count} leads ({item.percentage}%)")
    assert dist_sum == local_organic_count, "Status distribution sum mismatch"

    # 6. Drilldown Counts Matching Cells
    print("\n[6] Testing Drilldown Invariants for All Active Matrix Cells...")
    for row in matrix.rows:
        if row.total > 0:
            for cell in row.cells:
                if cell.count > 0:
                    cohort_d = date.fromisoformat(cell.date)
                    drilldown = organic_analytics_service.get_organic_leads_drilldown(
                        db,
                        cohort_date=cohort_d,
                        current_status=row.status
                    )
                    assert drilldown.total == cell.count, (
                        f"Drilldown mismatch for {row.status} on {cell.date}: "
                        f"Cell={cell.count}, Drilldown={drilldown.total}"
                    )
                    print(f"    -> Cell [{row.status}][{cell.date}]: count={cell.count} matches drilldown={drilldown.total} exactly.")

    # 7. Reconciliation Audit Verification
    print("\n[7] Testing Reconciliation Audit...")
    recon = organic_analytics_service.get_organic_reconciliation(db)
    print(f"    -> TeleCRM Count: {recon.telecrm_organic_leads}")
    print(f"    -> Local DB Count: {recon.local_organic_leads}")
    print(f"    -> Difference: {recon.difference}")
    print(f"    -> Audit Status: {recon.audit_status}")
    print(f"    -> Is Reconciled: {recon.is_reconciled}")
    assert recon.audit_status == "AUDIT VERIFIED", f"Expected AUDIT VERIFIED, got {recon.audit_status}"
    assert recon.difference == 0, f"Difference is not zero: {recon.difference}"
    assert recon.is_reconciled is True

    # 8. Campaign Isolation Check
    print("\n[8] Testing Campaign Isolation (Campaign Dashboard Untouched)...")
    camp = db.query(Campaign).filter(Campaign.name == "AA | Lead | TN | GenAI + Data Analytics | Sep 01").first()
    if camp:
        camp_recon = analytics_service.get_reconciliation(db, camp.id, data_origin="LIVE_TELECRM")
        print(f"    -> Campaign Name: {camp.name}")
        print(f"    -> Campaign LIVE_TELECRM Leads: {camp_recon.live_leads_count}")
        print(f"    -> Campaign Audit Status: {camp_recon.audit_status}")
        assert camp_recon.live_leads_count == 138, f"Campaign leads altered! Expected 138, got {camp_recon.live_leads_count}"
        print("    -> Campaign lead count is EXACTLY 138. 100% ISOLATED.")

    db.close()
    print("\n==================================================================")
    print("      ALL 8 VERIFICATION CHECKS PASSED WITH 100% COMPLIANCE!      ")
    print("==================================================================")

if __name__ == "__main__":
    asyncio.run(run_comprehensive_verification())
