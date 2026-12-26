from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin
from app.core.config import settings
from app.models.campaign import Campaign
from app.services.analytics_service import analytics_service
from app.schemas.lead import PaginatedLeadsResponse, LeadDetailResponse

from app.api.routes_dashboard import resolve_campaign

router = APIRouter(
    prefix="/leads",
    tags=["Leads"],
    dependencies=[Depends(require_admin_or_super_admin)],
)

@router.get("", response_model=PaginatedLeadsResponse)
def get_leads(
    campaign_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    search: Optional[str] = Query(None),
    cohort_date: Optional[date] = Query(None, description="Drill-down: created on date"),
    current_status: Optional[str] = Query(None),
    assignee: Optional[str] = Query(None),
    transition_from: Optional[str] = Query(None),
    transition_to: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Paginated lead drill-down endpoint scoped strictly to the selected campaign.
    Guarantees exact matching counts between dashboard numbers and drilldown records!
    """
    campaign = resolve_campaign(db, campaign_id)

    return analytics_service.get_leads_drilldown(
        db=db,
        campaign_id=campaign.id,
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


@router.get("/{lead_id}", response_model=LeadDetailResponse)
def get_lead_detail(lead_id: int, db: Session = Depends(get_db)):
    """Fetch complete lead profile, current status, and full chronological timeline."""
    lead = analytics_service.get_lead_detail(db, lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead

@router.get("/{lead_id}/timeline")
def get_lead_timeline(lead_id: int, db: Session = Depends(get_db)):
    """Fetch lead status change history timeline."""
    lead = analytics_service.get_lead_detail(db, lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return {"lead_id": lead_id, "timeline": lead.timeline}
