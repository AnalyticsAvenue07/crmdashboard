from typing import Optional, Dict, Any, List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import distinct, func

from app.core.database import get_db
from app.core.deps import require_dashboard_read_access, require_super_admin
from app.core.config import settings
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.services.analytics_service import analytics_service
from app.services.status_service import status_service, CANONICAL_STATUSES
from app.schemas.dashboard import ReconciliationResponse, CurrentStatusDistributionResponse

from app.api.routes_dashboard import resolve_campaign

router = APIRouter(tags=["Reconciliation"])

@router.get("/reconciliation/summary", response_model=ReconciliationResponse, dependencies=[Depends(require_dashboard_read_access)])
def get_reconciliation_summary(
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Comprehensive reconciliation comparing TeleCRM total, DB leads, and live vs demo counts."""
    campaign = resolve_campaign(db, campaign_id)
    return analytics_service.get_reconciliation(db, campaign.id, data_origin=data_origin)

@router.get("/reconciliation/current-status", response_model=CurrentStatusDistributionResponse, dependencies=[Depends(require_dashboard_read_access)])
def get_reconciliation_current_status(
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Current live status distribution from database leads."""
    campaign = resolve_campaign(db, campaign_id)
    return analytics_service.get_current_status_distribution(db, campaign.id, data_origin=data_origin)


@router.get("/debug/status-lineage", dependencies=[Depends(require_super_admin)])
def get_status_lineage(
    campaign_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Debug endpoint in development mode to audit status normalization lineage.
    Shows raw string -> canonical status -> confidence level.
    """
    if settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(status_code=403, detail="Debug lineage endpoint is disabled in production")

    campaign = resolve_campaign(db, campaign_id)
    
    query = db.query(
        Lead.telecrm_current_status_raw,
        Lead.current_status,
        func.count(Lead.id)
    ).filter(Lead.campaign_id == campaign.id)

    if status:
        query = query.filter(Lead.current_status == status)

    records = query.group_by(Lead.telecrm_current_status_raw, Lead.current_status).all()

    lineage = []
    for raw, canonical, count in records:
        norm_canonical, conf = status_service.normalize_status_with_confidence(raw, db)
        lineage.append({
            "raw_status": raw or "(empty)",
            "db_canonical_status": canonical,
            "normalized_canonical_status": norm_canonical,
            "confidence": conf,
            "lead_count": count
        })

    return {
        "campaign": campaign.name,
        "total_lineage_entries": len(lineage),
        "lineage": lineage
    }

@router.get("/debug/current-status-lineage", dependencies=[Depends(require_super_admin)])
def get_current_status_lineage(
    campaign_id: Optional[str] = Query(None),
    data_origin: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Debug endpoint returning lead IDs and raw TeleCRM status strings grouped under each current status.
    """
    if settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(status_code=403, detail="Debug lineage endpoint is disabled in production")

    campaign = resolve_campaign(db, campaign_id)
    return analytics_service.get_current_status_lineage(db, campaign.id, data_origin=data_origin)

