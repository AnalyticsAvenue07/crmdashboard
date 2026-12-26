import asyncio
from datetime import date
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin, require_dashboard_read_access
from app.services.organic_analytics_service import organic_analytics_service
from app.services.organic_sync_service import organic_sync_service, _organic_sync_lock
from app.schemas.organic import (
    OrganicSummaryResponse,
    OrganicStatusDistributionResponse,
    OrganicCohortMatrixResponse,
    OrganicReconciliationResponse,
    PaginatedOrganicLeadsResponse,
    OrganicLeadDetailResponse,
    OrganicSyncStatusResponse,
)
from app.schemas.sync import SyncTriggerResponse

router = APIRouter(
    prefix="/organic",
    tags=["Organic Leads"],
    dependencies=[Depends(require_dashboard_read_access)],
)


@router.get("/summary", response_model=OrganicSummaryResponse)
def get_organic_summary(
    start_date: Optional[date] = Query(None, description="Start date (YYYY-MM-DD) in IST"),
    end_date: Optional[date] = Query(None, description="End date (YYYY-MM-DD) in IST"),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Authoritative Organic Leads summary and KPI metrics."""
    return organic_analytics_service.get_organic_summary(
        db, start_date=start_date, end_date=end_date, data_origin=data_origin
    )


@router.get("/status-distribution", response_model=OrganicStatusDistributionResponse)
def get_organic_status_distribution(
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Live current status distribution for Organic Leads (powers donut and bar charts)."""
    return organic_analytics_service.get_organic_status_distribution(db, data_origin=data_origin)


@router.get("/cohorts", response_model=OrganicCohortMatrixResponse)
def get_organic_cohort_matrix(
    start_date: Optional[date] = Query(None, description="Cohort start date in IST"),
    end_date: Optional[date] = Query(None, description="Cohort end date in IST"),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Authoritative Created-On Cohort Status Matrix for Organic Leads.
    Strictly preserves Created-On anchor immutability and mathematical invariants:
    sum(rows) == sum(columns) == grand_total == unique_organic_leads.
    """
    return organic_analytics_service.get_organic_cohort_matrix(
        db, start_date=start_date, end_date=end_date, data_origin=data_origin
    )


@router.get("/reconciliation", response_model=OrganicReconciliationResponse)
def get_organic_reconciliation(
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Reconciles TeleCRM Organic leads vs local database records and per-status counts."""
    return organic_analytics_service.get_organic_reconciliation(db, data_origin=data_origin)


@router.get("/leads", response_model=PaginatedOrganicLeadsResponse, dependencies=[Depends(require_admin_or_super_admin)])
def get_organic_leads(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search name, phone, email, or TeleCRM ID"),
    cohort_date: Optional[date] = Query(None, description="Filter by created-on cohort date in IST"),
    current_status: Optional[str] = Query(None, description="Filter by current status"),
    assignee: Optional[str] = Query(None, description="Filter by assignee"),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Paginated drilldown for Organic Leads.
    Guarantees exact count match between cohort cells/KPI cards and returned lead items.
    """
    return organic_analytics_service.get_organic_leads_drilldown(
        db=db,
        page=page,
        page_size=page_size,
        search=search,
        cohort_date=cohort_date,
        current_status=current_status,
        assignee=assignee,
        data_origin=data_origin,
    )


@router.get("/leads/{lead_id}", response_model=OrganicLeadDetailResponse, dependencies=[Depends(require_admin_or_super_admin)])
def get_organic_lead_detail(lead_id: int, db: Session = Depends(get_db)):
    """Fetch complete profile and status change history for an Organic Lead."""
    lead = organic_analytics_service.get_organic_lead_detail(db, lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Organic lead not found")
    return lead


@router.get("/sync/status", response_model=OrganicSyncStatusResponse)
def get_organic_sync_status(db: Session = Depends(get_db)):
    """Returns independent sync status for Organic Leads."""
    return organic_analytics_service.get_organic_sync_status(db)


@router.post("/sync", response_model=SyncTriggerResponse, dependencies=[Depends(require_admin_or_super_admin)])
async def trigger_organic_sync(
    background_tasks: BackgroundTasks,
    full_historical: bool = Query(False, description="Whether to run full historical sync")
):
    """Manually triggers TeleCRM Organic Leads synchronization in background."""
    if _organic_sync_lock.locked():
        return SyncTriggerResponse(
            status="BUSY",
            message="An Organic synchronization run is already actively in progress."
        )

    # Launch background task
    asyncio.create_task(organic_sync_service.run_organic_sync(full_historical=full_historical))

    return SyncTriggerResponse(
        status="TRIGGERED",
        message="Organic synchronization initiated. Check /api/organic/sync/status for progress."
    )
