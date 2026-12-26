import asyncio
from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin, require_dashboard_read_access
from app.core.timezone import format_ist
from app.models.sync_run import SyncRun
from app.schemas.sync import SyncStatusResponse, SyncTriggerResponse
from app.scheduler.sync_scheduler import get_next_sync_time
from app.services.telecrm_sync_service import telecrm_sync_service, _sync_lock
from app.services.demo_seeder import seed_acceptance_scenario

router = APIRouter(prefix="/sync", tags=["Sync"])

@router.get("/status", response_model=SyncStatusResponse, dependencies=[Depends(require_dashboard_read_access)])
def get_sync_status(db: Session = Depends(get_db)):
    """Returns the current synchronization status, last success, and next scheduled run."""
    last_run = db.query(SyncRun).order_by(SyncRun.started_at.desc()).first()
    last_success = (
        db.query(SyncRun)
        .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE"]))
        .order_by(SyncRun.completed_at.desc())
        .first()
    )

    is_syncing = _sync_lock.locked() or (last_run and last_run.status == "RUNNING")
    status = "SYNCING" if is_syncing else (last_run.status if last_run else "IDLE")

    duration = None
    if last_success and last_success.completed_at and last_success.started_at:
        duration = round((last_success.completed_at - last_success.started_at).total_seconds(), 2)

    return SyncStatusResponse(
        status=status,
        sync_run_id=last_run.id if last_run else None,
        trigger_source=getattr(last_run, "trigger_source", "MANUAL") if last_run else None,
        last_run_started_at=format_ist(last_run.started_at) if last_run else None,
        last_successful_sync_at=format_ist(last_success.completed_at) if last_success else None,
        last_sync_duration_seconds=duration,
        next_scheduled_sync_at=get_next_sync_time(),
        leads_fetched=last_run.records_fetched if last_run else 0,
        workspace_fetched=getattr(last_run, "workspace_fetched", (last_run.records_fetched if last_run else 0)),
        campaign_matched=getattr(last_run, "campaign_matched", 0) if last_run else 0,
        campaign_records=getattr(last_run, "campaign_records", 0) if last_run else 0,
        organic_records=getattr(last_run, "organic_records", 0) if last_run else 0,
        organic_detected=getattr(last_run, "organic_detected", 0) if last_run else 0,
        organic_conflicts=getattr(last_run, "organic_conflicts", 0) if last_run else 0,
        organic_inserted=getattr(last_run, "organic_inserted", 0) if last_run else 0,
        organic_updated=getattr(last_run, "organic_updated", 0) if last_run else 0,
        organic_skipped=getattr(last_run, "organic_skipped", 0) if last_run else 0,
        organic_failed=getattr(last_run, "organic_failed", 0) if last_run else 0,
        records_processed=getattr(last_run, "records_processed", 0) if last_run else 0,
        leads_inserted=last_run.records_inserted if last_run else 0,
        leads_updated=last_run.records_updated if last_run else 0,
        records_failed=getattr(last_run, "records_failed", 0) if last_run else 0,
        warnings=getattr(last_run, "warnings", 0) if last_run else 0,
        warning_details=getattr(last_run, "warning_details", None) if last_run else None,
        history_records_inserted=last_run.history_records_inserted if last_run else 0,
        expected_leads=last_run.expected_records if (last_run and hasattr(last_run, 'expected_records')) else 0,
        telecrm_total_count=last_run.telecrm_total_count if (last_run and hasattr(last_run, 'telecrm_total_count')) else 0,
        missing_leads=last_run.missing_records if (last_run and hasattr(last_run, 'missing_records')) else 0,
        duplicate_leads=last_run.duplicate_records if (last_run and hasattr(last_run, 'duplicate_records')) else 0,
        sync_status_detail=last_run.sync_status_detail if (last_run and hasattr(last_run, 'sync_status_detail')) else None,
        error_count=last_run.error_count if last_run else 0,
        error_message=last_run.error_message if last_run and last_run.status == "FAILED" else None,
    )

@router.post("/run", response_model=SyncTriggerResponse, dependencies=[Depends(require_admin_or_super_admin)])
async def trigger_manual_sync(
    background_tasks: BackgroundTasks,
    full_historical: bool = Query(False, description="Whether to run full historical sync")
):
    """Manually triggers TeleCRM synchronization in background."""
    if _sync_lock.locked():
        return SyncTriggerResponse(
            status="BUSY",
            message="A synchronization run is already actively in progress."
        )

    # Launch in background with trigger_source="MANUAL"
    asyncio.create_task(telecrm_sync_service.run_sync(full_historical=full_historical, trigger_source="MANUAL"))

    return SyncTriggerResponse(
        status="TRIGGERED",
        message="Manual synchronization initiated. Check /api/sync/status for progress."
    )

@router.post("/seed-demo", response_model=SyncTriggerResponse, dependencies=[Depends(require_admin_or_super_admin)])
def seed_demo_data(db: Session = Depends(get_db)):
    """Seeds the exact 5-lead acceptance test fixture and realistic demo dataset."""
    from app.core.config import settings
    from fastapi import HTTPException
    if settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(status_code=403, detail="Demo seeding is disabled in production mode")

    campaign = seed_acceptance_scenario(db)
    return SyncTriggerResponse(
        status="SEEDED",
        message=f"Acceptance test scenario and demo data successfully seeded for campaign: {campaign.name}"
    )
