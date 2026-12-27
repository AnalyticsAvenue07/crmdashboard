"""
Lead Summary — All-Campaign Lead Lifecycle & Conversion Analytics API Router.

Security:
- EVERY endpoint enforces `require_admin_or_super_admin` server-side.
- ASSIGNEE role is strictly denied (HTTP 403) because responses include lead PII
  (phone numbers, emails) and sensitive cross-campaign conversion metrics.
- Unauthenticated requests return HTTP 401; pending/must_change_password return HTTP 403.
- Mutating POST endpoints enforce double-submit CSRF validation via `deps.py`.
- Never exposes TeleCRM access tokens or raw provider payloads.
"""
import asyncio
import logging
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin
from app.core.timezone import format_ist, get_ist_now
from app.models.lead_lifecycle import LeadLifecycleRecord
from app.scheduler.sync_scheduler import get_next_lifecycle_sync_time
from app.schemas.lead_summary import (
    LeadLifecycleTimelineResponse,
    LeadSummaryAssigneeResponse,
    LeadSummaryFiltersResponse,
    LeadSummaryStatsResponse,
    LifecycleSyncStatusResponse,
    LifecycleSyncTriggerResponse,
    OtherActivitiesResponse,
    OtherActivityItem,
    PaginatedLeadSummaryResponse,
)
from app.services.lead_lifecycle_sync_service import (
    lead_lifecycle_sync_service,
    parse_provider_timestamp_ms,
)
from app.services.lead_summary_service import SORT_COLUMN_MAP, lead_summary_service

logger = logging.getLogger("telecrm_analytics.lead_summary_routes")

router = APIRouter(
    prefix="/lead-summary",
    tags=["Lead Summary"],
    dependencies=[Depends(require_admin_or_super_admin)],
)


@router.get("/stats", response_model=LeadSummaryStatsResponse)
def get_lead_summary_stats(
    campaign_key: Optional[str] = Query(None, description="Campaign key or 'all' (default: all campaigns)"),
    assignee: Optional[str] = Query(None),
    current_status: Optional[str] = Query(None),
    completeness: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Aggregate KPI counts, coverage, and avg/median stage durations across all matching leads."""
    return lead_summary_service.get_summary_stats(
        db,
        campaign_key=campaign_key,
        assignee=assignee,
        current_status=current_status,
        completeness=completeness,
        start_date=start_date,
        end_date=end_date,
        search=search,
    )


@router.get("/leads", response_model=PaginatedLeadSummaryResponse)
def get_lead_summary_leads(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    sort_by: str = Query("original_created_at"),
    sort_dir: Literal["asc", "desc"] = Query("desc"),
    campaign_key: Optional[str] = Query(None),
    assignee: Optional[str] = Query(None),
    current_status: Optional[str] = Query(None),
    completeness: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Server-side paginated, sorted, filtered all-campaign lead lifecycle summary table."""
    if sort_by not in SORT_COLUMN_MAP:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid sort_by field '{sort_by}'. Allowed fields: {', '.join(sorted(SORT_COLUMN_MAP.keys()))}",
        )
    return lead_summary_service.get_leads_page(
        db,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
        campaign_key=campaign_key,
        assignee=assignee,
        current_status=current_status,
        completeness=completeness,
        start_date=start_date,
        end_date=end_date,
        search=search,
    )


@router.get("/leads/{lifecycle_lead_id}/timeline", response_model=LeadLifecycleTimelineResponse)
def get_lead_summary_timeline(
    lifecycle_lead_id: int,
    db: Session = Depends(get_db),
):
    """Complete chronological verified STATUS_CHANGE timeline & metadata for a single lead."""
    data = lead_summary_service.get_lead_timeline(db, lifecycle_lead_id)
    if not data:
        raise HTTPException(status_code=404, detail="Lead lifecycle record not found")
    return data


@router.get("/leads/{lifecycle_lead_id}/other-activities", response_model=OtherActivitiesResponse)
async def get_lead_other_activities(
    lifecycle_lead_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=10),
    db: Session = Depends(get_db),
):
    """
    On-demand read-only view of non-STATUS_CHANGE TeleCRM activities (calls, notes,
    WhatsApp, assignments), strictly separated from status transitions.
    """
    rec = (
        db.query(LeadLifecycleRecord)
        .filter(
            LeadLifecycleRecord.id == lifecycle_lead_id,
            LeadLifecycleRecord.enterprise_id == settings.TELECRM_ENTERPRISE_ID,
        )
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Lead lifecycle record not found")

    raw_items, total, err = await lead_lifecycle_sync_service.client.fetch_lead_other_activities(
        rec.telecrm_lead_id, skip=skip, limit=limit
    )
    items = []
    for it in raw_items:
        dt_utc, _, _ = parse_provider_timestamp_ms(it.get("creation_timestamp_ms"))
        items.append(
            OtherActivityItem(
                event_id=it.get("event_id"),
                type=it.get("type", "ACTIVITY"),
                creation_timestamp_ms=it.get("creation_timestamp_ms"),
                timestamp_ist=format_ist(dt_utc) if dt_utc else None,
                actor_id=it.get("actor_id"),
                summary=it.get("summary", ""),
            )
        )
    return OtherActivitiesResponse(
        telecrm_lead_id=rec.telecrm_lead_id,
        total_provider_actions=total,
        items=items,
        note="Non-status TeleCRM activities retrieved on demand; never counted as stage transitions.",
        error=err,
    )


@router.get("/assignees", response_model=LeadSummaryAssigneeResponse)
def get_lead_summary_assignees(
    campaign_key: Optional[str] = Query(None),
    assignee: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    """Assignee conversion & stage-duration breakdown with sample counts."""
    return lead_summary_service.get_assignee_performance(
        db,
        campaign_key=campaign_key,
        assignee=assignee,
        start_date=start_date,
        end_date=end_date,
    )


@router.get("/filters", response_model=LeadSummaryFiltersResponse)
def get_lead_summary_filters(db: Session = Depends(get_db)):
    """Dynamic campaign, assignee, status, and completeness filter options across ALL campaigns."""
    return lead_summary_service.get_filter_options(db)


@router.get("/sync/status", response_model=LifecycleSyncStatusResponse)
def get_lifecycle_sync_status(db: Session = Depends(get_db)):
    """Historical synchronization run status, per-campaign coverage, and provider capability metadata."""
    return lead_summary_service.get_sync_status(
        db,
        is_running=lead_lifecycle_sync_service.is_running,
        next_scheduled=get_next_lifecycle_sync_time(),
    )


@router.post("/sync/run", response_model=LifecycleSyncTriggerResponse)
async def trigger_lifecycle_sync(
    mode: Literal["INCREMENTAL", "FULL_BACKFILL", "RETRY_FAILED"] = Query("INCREMENTAL"),
):
    """Trigger bounded background lifecycle sync (admin/super-admin + CSRF protected)."""
    if lead_lifecycle_sync_service.is_running:
        return LifecycleSyncTriggerResponse(
            status="BUSY",
            mode=mode,
            message="A lifecycle historical synchronization run is already in progress.",
        )

    asyncio.create_task(
        lead_lifecycle_sync_service.run_lifecycle_sync(
            mode=mode,
            trigger_source="MANUAL",
            resume=(mode == "FULL_BACKFILL"),
        )
    )
    return LifecycleSyncTriggerResponse(
        status="TRIGGERED",
        mode=mode,
        message=f"Lifecycle {mode} synchronization started in background. Monitor /api/lead-summary/sync/status.",
    )


@router.post("/sync/lead/{telecrm_lead_id}")
async def refresh_single_lead_lifecycle(
    telecrm_lead_id: str,
    db: Session = Depends(get_db),
):
    """Refresh authoritative details & complete STATUS_CHANGE history for one TeleCRM lead."""
    tid = telecrm_lead_id.strip()
    if not tid or len(tid) > 64:
        raise HTTPException(status_code=400, detail="Invalid TeleCRM lead ID")

    rec = await lead_lifecycle_sync_service.sync_single_lead(tid, db=db)
    if not rec:
        raise HTTPException(status_code=404, detail=f"TeleCRM lead '{tid}' could not be retrieved")
    timeline = lead_summary_service.get_lead_timeline(db, rec.id)
    return timeline


@router.get("/export")
def export_lead_summary_csv(
    campaign_key: Optional[str] = Query(None),
    assignee: Optional[str] = Query(None),
    current_status: Optional[str] = Query(None),
    completeness: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    sort_by: str = Query("original_created_at"),
    sort_dir: Literal["asc", "desc"] = Query("desc"),
    db: Session = Depends(get_db),
):
    """Secure filtered CSV export covering ALL matching leads across all pages."""
    if sort_by not in SORT_COLUMN_MAP:
        raise HTTPException(status_code=400, detail=f"Invalid sort_by field '{sort_by}'")

    csv_bytes = lead_summary_service.export_csv_bytes(
        db,
        campaign_key=campaign_key,
        assignee=assignee,
        current_status=current_status,
        completeness=completeness,
        start_date=start_date,
        end_date=end_date,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    stamp = get_ist_now().strftime("%Y%m%d_%H%M")
    filename = f"telecrm_lead_summary_{stamp}.csv"
    logger.info(
        f"LEAD_SUMMARY_EXPORT | bytes={len(csv_bytes)} campaign={campaign_key or 'all'} status={current_status or 'all'}"
    )
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Length": str(len(csv_bytes)),
            "X-Content-Type-Options": "nosniff",
        },
    )
