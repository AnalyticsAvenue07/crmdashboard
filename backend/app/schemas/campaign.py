from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict

class CampaignBase(BaseModel):
    name: str
    campaign_name: Optional[str] = None
    telecrm_campaign_id: Optional[str] = None
    source: Optional[str] = "Facebook"
    platform: Optional[str] = "Facebook"
    active: bool = True

class CampaignResponse(CampaignBase):
    id: int
    created_at: datetime
    updated_at: datetime
    lead_count: int = 0
    earliest_lead_date: Optional[str] = None
    latest_lead_date: Optional[str] = None
    first_seen_at: Optional[datetime] = None
    last_seen_at: Optional[datetime] = None
    last_synced_at: Optional[datetime] = None
    is_new: Optional[bool] = False
    raw_data: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(from_attributes=True)

class CampaignItem(CampaignResponse):
    pass

class CampaignListResponse(BaseModel):
    campaigns: List[CampaignItem]
    total: int
    total_campaigns: Optional[int] = None
    selected_campaign_id: Optional[str] = None

