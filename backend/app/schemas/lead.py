from datetime import datetime, date
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict

class LeadTimelineItem(BaseModel):
    status: str
    previous_status: Optional[str] = None
    status_changed_at: datetime
    status_changed_at_ist: str
    source: str
    history_confidence: str  # HIGH or LOW
    telecrm_event_id: Optional[str] = None

class LeadListItem(BaseModel):
    id: int
    telecrm_lead_id: str
    name: str
    phone: str
    email: str
    assignee: str
    assignee_name: Optional[str] = None
    telecrm_assignee_id: Optional[str] = None
    assignee_id: Optional[int] = None
    current_status: str
    created_on: datetime
    created_on_ist: str
    days_in_current_status: int
    age_days: int


    model_config = ConfigDict(from_attributes=True)

class LeadDetailResponse(LeadListItem):
    current_status_changed_at: Optional[datetime] = None
    current_status_changed_at_ist: Optional[str] = None
    campaign_name: str
    timeline: List[LeadTimelineItem] = []
    raw_data: Optional[Dict[str, Any]] = None

class PaginatedLeadsResponse(BaseModel):
    items: List[LeadListItem]
    total: int
    page: int
    page_size: int
    total_pages: int
