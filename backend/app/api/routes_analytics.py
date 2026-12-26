from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.core.database import get_db
from app.core.deps import require_dashboard_read_access
from app.core.config import settings
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.status_mapping import StatusMapping
from app.services.status_service import CANONICAL_STATUSES
from app.schemas.analytics import AssigneeAnalyticsResponse, AssigneePerformance
from app.api.routes_dashboard import resolve_campaign

router = APIRouter(
    tags=["Analytics & Metadata"],
    dependencies=[Depends(require_dashboard_read_access)],
)

@router.get("/statuses")
def get_statuses(db: Session = Depends(get_db)):
    """List all canonical dashboard statuses and active source mappings."""
    mappings = db.query(StatusMapping).filter(StatusMapping.active == True).all()
    return {
        "canonical_statuses": CANONICAL_STATUSES,
        "mappings": [
            {"source": m.source_status, "canonical": m.canonical_status}
            for m in mappings
        ]
    }

@router.get("/analytics/assignee", response_model=AssigneeAnalyticsResponse)
def get_assignee_performance(
    campaign_id: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Breakdown of campaign performance by sales assignee scoped to selected campaign."""
    campaign = resolve_campaign(db, campaign_id)
    if not campaign:
        return AssigneeAnalyticsResponse(assignees=[])


    leads = db.query(Lead).filter(Lead.campaign_id == campaign.id).all()
    assignee_groups = {}
    for l in leads:
        a = l.assignee or "Unassigned"
        assignee_groups.setdefault(a, []).append(l)

    items = []
    for a, group in assignee_groups.items():
        total = len(group)
        fresh = sum(1 for l in group if l.current_status == "Fresh Leads")
        done = sum(1 for l in group if l.current_status == "Presentation Done")
        fee = sum(1 for l in group if l.current_status == "Fee Pending")
        conv = round((done / total * 100) if total > 0 else 0.0, 1)

        items.append(AssigneePerformance(
            assignee=a,
            total_leads=total,
            fresh_leads=fresh,
            presentation_done=done,
            fee_pending=fee,
            conversion_rate=conv
        ))

    items.sort(key=lambda x: x.total_leads, reverse=True)
    return AssigneeAnalyticsResponse(assignees=items)
