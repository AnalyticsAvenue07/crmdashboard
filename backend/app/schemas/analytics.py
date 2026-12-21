from typing import List, Optional
from pydantic import BaseModel

class AssigneePerformance(BaseModel):
    assignee: str
    total_leads: int
    fresh_leads: int
    presentation_done: int
    fee_pending: int
    conversion_rate: float

class AssigneeAnalyticsResponse(BaseModel):
    assignees: List[AssigneePerformance]
