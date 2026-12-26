from datetime import date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin, require_dashboard_read_access
from app.core.config import settings
from app.core.timezone import get_ist_now, to_ist_date
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.services.analytics_service import analytics_service
from app.services.telecrm_sync_service import generate_telecrm_campaign_id
from app.schemas.dashboard import (
    DashboardSummaryResponse,
    StatusTrendResponse,
    StatusTransitionResponse,
    CohortAnalysisResponse,
    FunnelResponse,
    DataIntegrityResponse,
    CurrentStatusDistributionResponse,
    ReconciliationResponse,
    CreatedOnCohortMatrixResponse,
    AssigneeListResponse,
    AssigneeDetailResponse,
    AssigneeCohortMatrix,
)
from app.schemas.lead import PaginatedLeadsResponse

router = APIRouter(
    prefix="/dashboard",
    tags=["Dashboard"],
    dependencies=[Depends(require_dashboard_read_access)],
)

def resolve_campaign(db: Session, campaign_id: Optional[str] = None) -> Campaign:
    """
    Authoritatively resolve campaign by telecrm_campaign_id, integer ID, or name.
    Falls back to default TARGET_CAMPAIGN_NAME if not specified.
    """
    campaign = None
    if campaign_id:
        cid_str = str(campaign_id).strip()
        if cid_str.isdigit():
            campaign = db.query(Campaign).filter(Campaign.id == int(cid_str)).first()
        if not campaign:
            campaign = db.query(Campaign).filter(Campaign.telecrm_campaign_id == cid_str).first()
        if not campaign:
            campaign = db.query(Campaign).filter(Campaign.name == cid_str).first()
        if not campaign:
            raise HTTPException(status_code=404, detail=f"Campaign '{campaign_id}' not found")

    if not campaign:
        campaign = db.query(Campaign).filter(Campaign.name == settings.TARGET_CAMPAIGN_NAME).first()
        if not campaign:
            campaign = db.query(Campaign).order_by(Campaign.last_seen_at.desc()).first()
        if not campaign:
            tid = generate_telecrm_campaign_id(settings.TARGET_CAMPAIGN_NAME)
            campaign = Campaign(
                name=settings.TARGET_CAMPAIGN_NAME,
                telecrm_campaign_id=tid,
                platform="Facebook",
                source="Facebook",
                active=True
            )
            db.add(campaign)
            db.commit()
            db.refresh(campaign)

    return campaign

def resolve_dates(
    db: Session,
    campaign: Campaign,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None
) -> tuple[date, date]:
    """
    Dynamically resolve reporting date boundaries for the selected campaign.
    Defaults start_date to the campaign's earliest Lead.created_on date.
    """
    # Guard against FastAPI Query objects or unexpected non-date objects if passed directly
    if type(start_date).__name__ == "Query" or (not isinstance(start_date, (date, str)) and start_date is not None):
        start_date = None
    elif isinstance(start_date, str):
        try:
            start_date = date.fromisoformat(start_date)
        except Exception:
            start_date = None

    if type(end_date).__name__ == "Query" or (not isinstance(end_date, (date, str)) and end_date is not None):
        end_date = None
    elif isinstance(end_date, str):
        try:
            end_date = date.fromisoformat(end_date)
        except Exception:
            end_date = None

    today = get_ist_now().date()
    if end_date is None:
        end_date = today

    if start_date is None:
        min_created = (
            db.query(func.min(Lead.created_on))
            .filter(Lead.campaign_id == campaign.id)
            .scalar()
        )
        if min_created:
            start_date = to_ist_date(min_created)
        else:
            start_date = date(2026, 9, 1)
            if start_date > end_date:
                start_date = end_date - timedelta(days=14)

    if start_date > end_date:
        start_date, end_date = end_date, start_date
    return start_date, end_date

@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_summary(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/created-on-cohorts", response_model=CreatedOnCohortMatrixResponse)
def get_created_on_cohort_matrix(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_created_on_cohort_matrix(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/status-trends", response_model=StatusTrendResponse)
def get_status_trends(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_status_trends(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/status-transitions", response_model=StatusTransitionResponse)
def get_status_transitions(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_status_transitions(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/cohorts", response_model=CohortAnalysisResponse)
def get_cohort_analysis(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_cohort_analysis(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/funnel", response_model=FunnelResponse)
def get_funnel_analytics(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_executive_funnel(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/integrity", response_model=DataIntegrityResponse)
def get_data_integrity(
    campaign_id: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, start_date, end_date)
    return analytics_service.get_data_integrity(db, campaign.id, s_date, e_date, data_origin=data_origin)

@router.get("/current-status", response_model=CurrentStatusDistributionResponse)
def get_current_status(
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Authoritative live current status distribution scoped to the selected campaign."""
    campaign = resolve_campaign(db, campaign_id)
    return analytics_service.get_current_status_distribution(db, campaign.id, data_origin=data_origin)

@router.get("/reconciliation", response_model=ReconciliationResponse)
def get_reconciliation_status(
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Reconcile TeleCRM reported total vs DB leads scoped strictly to the selected campaign."""
    campaign = resolve_campaign(db, campaign_id)
    return analytics_service.get_reconciliation(db, campaign.id, data_origin=data_origin)

@router.get("/assignees", response_model=AssigneeListResponse)
def get_assignees(
    campaign_id: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Authoritative assignee summary list scoped strictly to selected campaign.
    Enforces LIVE_TELECRM isolation and mathematical conservation across assignees.
    """
    campaign = resolve_campaign(db, campaign_id)
    s_date, e_date = resolve_dates(db, campaign, from_date or start_date, to_date or end_date)

    return analytics_service.get_assignees_summary(
        db=db,
        campaign_id=campaign.id,
        start_date=s_date,
        end_date=e_date,
        data_origin=data_origin,
    )

@router.get("/assignees/{assignee_id}", response_model=AssigneeDetailResponse)
def get_assignee_detail(
    assignee_id: str,
    campaign_id: Optional[str] = None,
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    data_origin: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Detailed assignee performance breakdown scoped to selected campaign."""
    # Guard against FastAPI Query objects if passed directly
    if type(campaign_id).__name__ == "Query":
        campaign_id = None
    if type(from_date).__name__ == "Query":
        from_date = None
    if type(to_date).__name__ == "Query":
        to_date = None
    if type(start_date).__name__ == "Query":
        start_date = None
    if type(end_date).__name__ == "Query":
        end_date = None
    if type(data_origin).__name__ == "Query":
        data_origin = None

    campaign = resolve_campaign(db, campaign_id)
    effective_start = from_date if from_date is not None else start_date
    effective_end = to_date if to_date is not None else end_date
    s_date, e_date = resolve_dates(db, campaign, effective_start, effective_end)

    detail = analytics_service.get_assignee_detail(
        db=db,
        campaign_id=campaign.id,
        assignee_identifier=assignee_id,
        start_date=s_date,
        end_date=e_date,
        data_origin=data_origin,
    )
    if not detail:
        raise HTTPException(status_code=404, detail=f"Assignee '{assignee_id}' not found")
    return detail

@router.get("/assignees/{assignee_id}/status")
def get_assignee_status_distribution(
    assignee_id: str,
    campaign_id: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    detail = get_assignee_detail(
        assignee_id=assignee_id,
        campaign_id=campaign.telecrm_campaign_id,
        from_date=from_date or start_date,
        to_date=to_date or end_date,
        data_origin=data_origin,
        db=db
    )
    return {
        "assignee_id": assignee_id,
        "assignee_name": detail.assignee_name,
        "total_leads": detail.total_leads,
        "status_distribution": detail.status_distribution,
        "status_summary": detail.status_summary,
    }

@router.get("/assignees/{assignee_id}/cohorts", response_model=AssigneeCohortMatrix)
def get_assignee_cohorts(
    assignee_id: str,
    campaign_id: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    detail = get_assignee_detail(
        assignee_id=assignee_id,
        campaign_id=campaign.telecrm_campaign_id,
        from_date=from_date or start_date,
        to_date=to_date or end_date,
        data_origin=data_origin,
        db=db
    )
    return detail.cohort_matrix

@router.get("/assignees/{assignee_id}/transitions")
def get_assignee_transitions(
    assignee_id: str,
    campaign_id: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)
    detail = get_assignee_detail(
        assignee_id=assignee_id,
        campaign_id=campaign.telecrm_campaign_id,
        from_date=from_date or start_date,
        to_date=to_date or end_date,
        data_origin=data_origin,
        db=db
    )
    return {
        "assignee_id": assignee_id,
        "assignee_name": detail.assignee_name,
        "transitions": detail.transitions,
    }

@router.get(
    "/assignees/{assignee_id}/leads",
    response_model=PaginatedLeadsResponse,
    dependencies=[Depends(require_admin_or_super_admin)],
)
def get_assignee_leads(
    assignee_id: str,
    campaign_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    search: Optional[str] = Query(None),
    cohort_date: Optional[date] = Query(None),
    current_status: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    campaign = resolve_campaign(db, campaign_id)

    return analytics_service.get_leads_drilldown(
        db=db,
        campaign_id=campaign.id,
        page=page,
        page_size=page_size,
        search=search,
        cohort_date=cohort_date,
        current_status=current_status,
        assignee=assignee_id,
        data_origin=data_origin,
    )


