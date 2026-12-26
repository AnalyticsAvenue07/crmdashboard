"""
Export Endpoints for TeleCRM Campaign Intelligence.
Provides secure, validated, multi-format (PDF, CSV, DOCX, XLSX) file download endpoints.
All endpoints use the authoritative AnalyticsService and ExportService layers.
"""
import time
import logging
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Query, HTTPException, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin, require_dashboard_read_access
from app.core.timezone import get_ist_now
from app.api.routes_dashboard import resolve_campaign, resolve_dates
from app.services.export.export_service import export_service

logger = logging.getLogger("telecrm_analytics.export_routes")

router = APIRouter(
    prefix="/export",
    tags=["Export & Download"],
    dependencies=[Depends(require_dashboard_read_access)],
)


def _respond_file(payload, fmt: str) -> Response:
    """Helper to render format, log audit info, and return FastAPI Response."""
    start_time = time.time()
    try:
        content, media_type, filename = export_service.render_format(payload, fmt)
        duration_ms = round((time.time() - start_time) * 1000, 1)

        # Audit logging (Section 60)
        logger.info(
            f"EXPORT_GENERATED | report={payload.report_type} format={fmt} "
            f"scope={payload.metadata.scope_name} duration_ms={duration_ms} bytes={len(content)}"
        )

        from urllib.parse import quote
        encoded_filename = quote(filename)

        headers = {
            "Content-Disposition": f'attachment; filename="{filename}"; filename*=UTF-8\'\'{encoded_filename}',
            "Content-Length": str(len(content)),
            "Content-Type": media_type,
            "X-Content-Type-Options": "nosniff",
            "Access-Control-Expose-Headers": "Content-Disposition, Content-Length, X-Export-Report-Type, X-Export-Format",
            "X-Export-Report-Type": payload.report_type,
            "X-Export-Format": fmt,
        }

        return Response(
            content=content,
            media_type=media_type,
            headers=headers,
        )
    except Exception as e:
        logger.error(f"EXPORT_ERROR | report={payload.report_type} format={fmt} error={str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to generate {fmt.upper()} export: {str(e)}")


@router.get("/overview")
def export_overview(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Executive Performance Dashboard Report (PDF, CSV, DOCX, XLSX)."""
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    payload = export_service.build_overview_report(db, campaign, s_date, e_date, data_origin)
    return _respond_file(payload, format)


@router.get("/cohorts")
def export_cohorts(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Created-On Cohort Status Matrix (PDF, CSV, DOCX, XLSX)."""
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    payload = export_service.build_cohort_report(db, campaign, s_date, e_date, data_origin)
    return _respond_file(payload, format)


@router.get("/historical-snapshot")
def export_historical_snapshot(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Historical End-of-Day Daily Snapshot Matrix (PDF, CSV, DOCX, XLSX)."""
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    payload = export_service.build_historical_snapshot_report(db, campaign, s_date, e_date, data_origin)
    return _respond_file(payload, format)


@router.get("/assignees")
def export_assignees(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    assignee_id: Optional[str] = Query(None, description="Specific assignee ID or 'all'"),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Assignee Performance Report (Single Assignee or All Assignees)."""
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    payload = export_service.build_assignee_report(db, campaign, s_date, e_date, assignee_id, data_origin)
    return _respond_file(payload, format)


@router.get("/status-changes", dependencies=[Depends(require_admin_or_super_admin)])
def export_status_changes(
    format: str = Query("csv", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Lead Status Transition Activity Register."""
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    payload = export_service.build_status_changes_report(db, campaign, s_date, e_date, data_origin)
    return _respond_file(payload, format)


@router.get("/leads", dependencies=[Depends(require_admin_or_super_admin)])
def export_leads(
    format: str = Query("csv", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(5000, ge=1, le=10000),
    search: Optional[str] = Query(None),
    cohort_date: Optional[date] = Query(None),
    current_status: Optional[str] = Query(None),
    assignee: Optional[str] = Query(None),
    transition_from: Optional[str] = Query(None),
    transition_to: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Filtered Lead Register matching drilldown filters."""
    campaign = resolve_campaign(db, campaign_id)
    payload = export_service.build_leads_report(
        db=db,
        campaign=campaign,
        page=page,
        page_size=page_size,
        search=search,
        cohort_date=cohort_date,
        current_status=current_status,
        assignee=assignee,
        transition_from=transition_from,
        transition_to=transition_to,
        data_origin=data_origin,
    )
    return _respond_file(payload, format)


@router.get("/reconciliation")
def export_reconciliation(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export TeleCRM Data Reconciliation Audit Report."""
    campaign = resolve_campaign(db, campaign_id)
    payload = export_service.build_reconciliation_report(db, campaign, data_origin)
    return _respond_file(payload, format)


@router.get("/sync-monitor", dependencies=[Depends(require_admin_or_super_admin)])
def export_sync_monitor(
    format: str = Query("csv", description="Export format: pdf, csv, docx, xlsx"),
    db: Session = Depends(get_db),
):
    """Export Synchronization Runs Audit Report."""
    payload = export_service.build_sync_monitor_report(db)
    return _respond_file(payload, format)


@router.get("/current-status")
def export_current_status(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Live Current Status Distribution."""
    campaign = resolve_campaign(db, campaign_id)
    payload = export_service.build_current_status_report(db, campaign, data_origin)
    return _respond_file(payload, format)


@router.get("/organic")
def export_organic(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Organic Leads Intelligence Executive Report."""
    payload = export_service.build_organic_report(db, start_date=start_date, end_date=end_date, data_origin=data_origin)
    return _respond_file(payload, format)


@router.get("/organic-cohorts")
def export_organic_cohorts(
    format: str = Query("pdf", description="Export format: pdf, csv, docx, xlsx"),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Organic Created-On Cohort Status Matrix."""
    payload = export_service.build_organic_cohorts_report(db, start_date=start_date, end_date=end_date, data_origin=data_origin)
    return _respond_file(payload, format)


@router.get("/organic-leads", dependencies=[Depends(require_admin_or_super_admin)])
def export_organic_leads(
    format: str = Query("csv", description="Export format: pdf, csv, docx, xlsx"),
    page: int = Query(1, ge=1),
    page_size: int = Query(5000, ge=1, le=10000),
    search: Optional[str] = Query(None),
    cohort_date: Optional[date] = Query(None),
    current_status: Optional[str] = Query(None),
    assignee: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Export Filtered Organic Lead Register matching drilldown filters."""
    payload = export_service.build_organic_leads_report(
        db=db,
        page=page,
        page_size=page_size,
        search=search,
        cohort_date=cohort_date,
        current_status=current_status,
        assignee=assignee,
        data_origin=data_origin,
    )
    return _respond_file(payload, format)

