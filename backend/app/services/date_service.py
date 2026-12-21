"""
Authoritative Shared Active Created-On Dates Service for TeleCRM Campaign Intelligence.

Central definition of Active Reporting Dates:
A date D is active if at least one relevant live TeleCRM lead was created on that date.
active_date(D) = COUNT(DISTINCT relevant_telecrm_lead_id WHERE created_on_local_date = D) > 0

Where created_on_local_date is Lead.created_on converted to Asia/Kolkata and extracted as a calendar date.
Zero-lead creation dates are strictly omitted from reporting axes.
"""
from datetime import date
import logging
from typing import Any, List, Optional
from sqlalchemy import func, distinct
from sqlalchemy.orm import Session, Query

from app.core.timezone import (
    to_ist_date,
    ist_date_start_of_day_utc,
    ist_date_end_of_day_utc,
)
from app.models.lead import Lead

logger = logging.getLogger("telecrm_analytics.date_service")


def get_active_created_on_dates(
    db: Session,
    base_query: Optional[Query] = None,
    campaign_id: Optional[int] = None,
    organic_lead: Optional[bool] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    data_origin: Optional[str] = "LIVE_TELECRM",
    assignee: Optional[str] = None,
) -> List[date]:
    """
    Authoritative shared calculation for active Created On dates.
    Returns a sorted list of calendar date objects in ascending chronological order.

    A date D appears in the returned list IF AND ONLY IF:
    COUNT(DISTINCT relevant_telecrm_lead_id WHERE created_on in Asia/Kolkata == D) > 0.
    """
    # 1. Build or utilize base query
    if base_query is not None:
        query = base_query
    else:
        query = db.query(Lead)
        if campaign_id is not None:
            query = query.filter(Lead.campaign_id == campaign_id)
        if organic_lead is not None:
            query = query.filter(Lead.organic_lead == organic_lead)
        if data_origin:
            query = query.filter(Lead.data_origin == data_origin)
        if start_date:
            sod_utc = ist_date_start_of_day_utc(start_date)
            query = query.filter(Lead.created_on >= sod_utc)
        if end_date:
            eod_utc = ist_date_end_of_day_utc(end_date)
            query = query.filter(Lead.created_on <= eod_utc)
        if assignee:
            query = query.filter(Lead.assignee == assignee)

    # 2. Database dialect-aware calculation
    dialect_name = ""
    try:
        if db.bind is not None:
            dialect_name = getattr(db.bind.dialect, "name", "")
    except Exception:
        dialect_name = ""

    # In PostgreSQL, use grouped database aggregation with AT TIME ZONE 'Asia/Kolkata'
    if dialect_name == "postgresql":
        try:
            ist_date_expr = func.date(func.timezone("Asia/Kolkata", Lead.created_on))
            rows = (
                query.with_entities(
                    ist_date_expr.label("created_date"),
                    func.count(distinct(Lead.telecrm_lead_id)).label("lead_count")
                )
                .filter(Lead.created_on.isnot(None))
                .group_by(ist_date_expr)
                .having(func.count(distinct(Lead.telecrm_lead_id)) > 0)
                .order_by(ist_date_expr.asc())
                .all()
            )
            active_dates: List[date] = []
            for r in rows:
                val = r[0]
                if isinstance(val, date):
                    active_dates.append(val)
                elif isinstance(val, str):
                    active_dates.append(date.fromisoformat(val))

            # Apply boundary guard if bounds were specified
            if start_date or end_date:
                active_dates = [
                    d for d in active_dates
                    if (start_date is None or d >= start_date) and (end_date is None or d <= end_date)
                ]
            return sorted(active_dates)
        except Exception as e:
            logger.warning(f"PostgreSQL grouped aggregation fallback to python iteration: {e}")

    # Universal / SQLite compatibility (also used in tests):
    # Retrieve created_on timestamps of scoped leads, convert to Asia/Kolkata date via to_ist_date
    created_dates_set = set()
    records = query.with_entities(Lead.created_on).filter(Lead.created_on.isnot(None)).all()
    for (cr_on,) in records:
        ist_d = to_ist_date(cr_on)
        if ist_d:
            if start_date and ist_d < start_date:
                continue
            if end_date and ist_d > end_date:
                continue
            created_dates_set.add(ist_d)

    return sorted(list(created_dates_set))
