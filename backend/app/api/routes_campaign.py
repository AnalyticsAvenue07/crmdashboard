from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_dashboard_read_access
from app.core.config import settings
from app.core.timezone import get_utc_now, to_ist_date
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.schemas.campaign import CampaignResponse, CampaignItem, CampaignListResponse
from app.services.telecrm_sync_service import generate_telecrm_campaign_id

router = APIRouter(
    tags=["Campaigns"],
    dependencies=[Depends(require_dashboard_read_access)],
)

def build_campaign_item(c: Campaign, db: Session) -> CampaignItem:
    # Calculate live lead count (with fallback to any origin if 0)
    live_count = (
        db.query(func.count(Lead.id))
        .filter(Lead.campaign_id == c.id, Lead.data_origin == "LIVE_TELECRM")
        .scalar()
    ) or 0
    total_count = live_count
    if total_count == 0:
        total_count = (
            db.query(func.count(Lead.id))
            .filter(Lead.campaign_id == c.id)
            .scalar()
        ) or 0

    # Earliest & latest lead dates
    min_created = db.query(func.min(Lead.created_on)).filter(Lead.campaign_id == c.id).scalar()
    max_created = db.query(func.max(Lead.created_on)).filter(Lead.campaign_id == c.id).scalar()
    last_synced = db.query(func.max(Lead.last_synced_at)).filter(Lead.campaign_id == c.id).scalar()

    earliest_date_str = to_ist_date(min_created).isoformat() if min_created else None
    latest_date_str = to_ist_date(max_created).isoformat() if max_created else None

    # Calculate is_new (seen within last 7 days)
    now = get_utc_now()
    is_new = False
    if c.first_seen_at:
        first_seen = c.first_seen_at
        if first_seen.tzinfo is None:
            first_seen = first_seen.replace(tzinfo=timezone.utc)
        is_new = (now - first_seen).total_seconds() < 86400 * 7

    tid = c.telecrm_campaign_id or generate_telecrm_campaign_id(c.name)

    return CampaignItem(
        id=c.id,
        telecrm_campaign_id=tid,
        name=c.name,
        campaign_name=c.name,
        platform=c.platform or "Facebook",
        source=c.source or "Facebook",
        active=c.active,
        lead_count=total_count,
        earliest_lead_date=earliest_date_str,
        latest_lead_date=latest_date_str,
        first_seen_at=c.first_seen_at or c.created_at,
        last_seen_at=c.last_seen_at or c.updated_at,
        last_synced_at=last_synced,
        is_new=is_new,
        raw_data=c.raw_data,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )

@router.get("/campaigns", response_model=CampaignListResponse)
def list_facebook_campaigns(
    platform: Optional[str] = Query("Facebook", description="Filter by platform, default Facebook"),
    db: Session = Depends(get_db)
):
    """
    Authoritative list of all Facebook campaigns available in TeleCRM.
    Excludes non-Facebook campaigns (Google, Referral, pure Organic).
    Calculates dynamic lead counts and date boundaries per campaign.
    """
    query = db.query(Campaign)
    if platform:
        # Strict Facebook platform filtering: exclude non-Facebook
        query = query.filter(
            or_(
                Campaign.platform == platform,
                Campaign.source == platform,
                Campaign.platform.is_(None)
            )
        )

    # Order by last_seen_at descending, then created_at descending
    campaigns = query.order_by(Campaign.last_seen_at.desc(), Campaign.created_at.desc()).all()

    # If no campaign exists, ensure default campaign is initialized
    if not campaigns:
        def_name = settings.TARGET_CAMPAIGN_NAME
        def_tid = generate_telecrm_campaign_id(def_name)
        c = Campaign(
            name=def_name,
            telecrm_campaign_id=def_tid,
            platform="Facebook",
            source="Facebook",
            active=True
        )
        db.add(c)
        db.commit()
        db.refresh(c)
        campaigns = [c]

    items = [build_campaign_item(c, db) for c in campaigns]

    # Resolve default selected campaign
    default_cid = items[0].telecrm_campaign_id
    for item in items:
        if item.name == settings.TARGET_CAMPAIGN_NAME:
            default_cid = item.telecrm_campaign_id
            break

    return CampaignListResponse(
        campaigns=items,
        total=len(items),
        total_campaigns=len(items),
        selected_campaign_id=default_cid
    )

@router.get("/campaigns/{campaign_id}", response_model=CampaignItem)
def get_campaign_by_id(campaign_id: str, db: Session = Depends(get_db)):
    """Fetch specific campaign by telecrm_campaign_id or integer ID."""
    campaign = None
    if campaign_id.isdigit():
        campaign = db.query(Campaign).filter(Campaign.id == int(campaign_id)).first()
    if not campaign:
        campaign = db.query(Campaign).filter(Campaign.telecrm_campaign_id == campaign_id).first()
    if not campaign:
        campaign = db.query(Campaign).filter(Campaign.name == campaign_id).first()

    if not campaign:
        raise HTTPException(status_code=404, detail=f"Campaign '{campaign_id}' not found")

    return build_campaign_item(campaign, db)

@router.get("/campaign", response_model=CampaignResponse)
def get_current_campaign(db: Session = Depends(get_db)):
    """Backward compatibility: Get default target campaign configuration."""
    campaign = db.query(Campaign).filter(Campaign.name == settings.TARGET_CAMPAIGN_NAME).first()
    if not campaign:
        tid = generate_telecrm_campaign_id(settings.TARGET_CAMPAIGN_NAME)
        campaign = Campaign(name=settings.TARGET_CAMPAIGN_NAME, telecrm_campaign_id=tid, active=True)
        db.add(campaign)
        db.commit()
        db.refresh(campaign)
    return build_campaign_item(campaign, db)

@router.get("/campaign/all", response_model=List[CampaignResponse])
def list_campaigns_legacy(db: Session = Depends(get_db)):
    """Backward compatibility: List all campaigns."""
    campaigns = db.query(Campaign).order_by(Campaign.created_at.desc()).all()
    return [build_campaign_item(c, db) for c in campaigns]

