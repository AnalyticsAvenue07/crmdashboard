"""
Lead Summary Query, Analytics & Secure CSV Export Service.

All queries run against `lead_lifecycle_records` / `lead_lifecycle_events`
with SQL indexing, allowlisted sorting, zero N+1 queries, and strict separation
between verified historical durations and unavailable (NULL) values.
"""
import csv
import io
import statistics
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import asc, case, desc, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.timezone import (
    format_ist,
    ist_date_end_of_day_utc,
    ist_date_start_of_day_utc,
)
from app.models.communication_log import CommunicationLog
from app.models.lead_lifecycle import (
    LeadLifecycleCampaign,
    LeadLifecycleEvent,
    LeadLifecycleRecord,
    LifecycleCampaignSyncState,
    LifecycleSyncRun,
)
from app.schemas.lead_summary import (
    AssigneeDurationRow,
    CampaignSyncStateItem,
    DurationAggregate,
    DurationMetric,
    FilterOptionItem,
    LeadLifecycleTimelineResponse,
    LeadSummaryAssigneeResponse,
    LeadSummaryFiltersResponse,
    LeadSummaryItem,
    LeadSummaryStatsResponse,
    LifecycleSyncStatusResponse,
    LifecycleTimelineEventItem,
    PaginatedLeadSummaryResponse,
    RelatedCommunicationItem,
)
from app.services.stage_duration_engine import (
    ensure_utc,
    format_duration_payload,
    format_human_duration,
)

# Allowlisted SQL sort columns (prevents arbitrary column injection)
SORT_COLUMN_MAP = {
    "name": LeadLifecycleRecord.name,
    "email": LeadLifecycleRecord.email,
    "phone": LeadLifecycleRecord.phone,
    "campaign_name": LeadLifecycleRecord.primary_campaign_name,
    "assignee_name": LeadLifecycleRecord.assignee_name,
    "current_status": LeadLifecycleRecord.current_status_canonical,
    "original_created_at": LeadLifecycleRecord.original_created_at,
    "fresh_lead_at": LeadLifecycleRecord.fresh_lead_at,
    "pres_scheduled_at": LeadLifecycleRecord.pres_scheduled_at,
    "pres_done_at": LeadLifecycleRecord.pres_done_at,
    "fee_pending_at": LeadLifecycleRecord.fee_pending_at,
    "won_at": LeadLifecycleRecord.won_at,
    "lost_at": LeadLifecycleRecord.lost_at,
    "dur_fresh_to_pres_sched": LeadLifecycleRecord.dur_fresh_to_pres_sched_sec,
    "dur_fresh_to_pres_done": LeadLifecycleRecord.dur_fresh_to_pres_done_sec,
    "dur_pres_sched_to_done": LeadLifecycleRecord.dur_pres_sched_to_done_sec,
    "dur_pres_done_to_fee_pending": LeadLifecycleRecord.dur_pres_done_to_fee_pending_sec,
    "dur_pres_sched_to_fee_pending": LeadLifecycleRecord.dur_pres_sched_to_fee_pending_sec,
    "dur_fee_pending_to_won": LeadLifecycleRecord.dur_fee_pending_to_won_sec,
    "dur_created_to_won": LeadLifecycleRecord.dur_created_to_won_sec,
    "history_completeness": LeadLifecycleRecord.history_completeness,
    "last_history_synced_at": LeadLifecycleRecord.last_history_synced_at,
    "total_status_events": LeadLifecycleRecord.total_status_events,
}

DURATION_AGG_SPECS = [
    ("dur_fresh_to_pres_sched_sec", "Fresh → Presentation Scheduled", LeadLifecycleRecord.dur_fresh_to_pres_sched_sec),
    ("dur_fresh_to_pres_done_sec", "Fresh → Presentation Done", LeadLifecycleRecord.dur_fresh_to_pres_done_sec),
    ("dur_pres_sched_to_done_sec", "Presentation Scheduled → Presentation Done", LeadLifecycleRecord.dur_pres_sched_to_done_sec),
    ("dur_pres_done_to_fee_pending_sec", "Presentation Done → Fee Pending", LeadLifecycleRecord.dur_pres_done_to_fee_pending_sec),
    ("dur_pres_sched_to_fee_pending_sec", "Presentation Scheduled → Fee Pending", LeadLifecycleRecord.dur_pres_sched_to_fee_pending_sec),
    ("dur_fee_pending_to_won_sec", "Fee Pending → Won", LeadLifecycleRecord.dur_fee_pending_to_won_sec),
    ("dur_created_to_won_sec", "Lead Created → Won", LeadLifecycleRecord.dur_created_to_won_sec),
]

CONVERSION_MILESTONES = {"Presentation Scheduled", "Presentation Done", "Fee Pending", "Won", "Lost"}

ACTOR_LIMITATION_NOTE = (
    "TeleCRM's Sync API returns actor Firebase UIDs on STATUS_CHANGE events, "
    "while /team-members only returns email addresses and names (no UID). "
    "Actor names are therefore left unmapped rather than guessed."
)

API_CAPABILITIES_NOTE = (
    "Authorized TeleCRM v2 Sync API endpoints verified: GET /lead-stage-pipeline (28 statuses), "
    "POST /lead/search (all leads, limit=10/page, supports modified_on incremental watermark & "
    "actions.type=STATUS_CHANGE detection), POST /lead/{id}/action/search (genuine STATUS_CHANGE "
    "events with UTC epoch ms & unique event IDs), GET /team-members (no Firebase UID mapping). "
    "Periodic polling sync — not real-time webhooks."
)


def csv_safe_cell(value: Any) -> Any:
    """Neutralize CSV formula injection for spreadsheet apps (Excel/Sheets/Calc)."""
    if value is None:
        return ""
    if isinstance(value, (int, float, bool)):
        return value
    s = str(value)
    if s and (s[0] in ("=", "+", "-", "@", "\t", "\r") or s.lstrip()[:1] in ("=", "+", "-", "@")):
        return f"'{s}"
    return s


def _fmt_ist_opt(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    return format_ist(ensure_utc(dt))


def _to_duration_metric(details: Optional[Dict[str, Any]], key: str, sec_value: Optional[float]) -> Optional[DurationMetric]:
    if sec_value is None or sec_value < 0:
        return None
    if isinstance(details, dict) and isinstance(details.get(key), dict):
        d = details[key]
        return DurationMetric(
            seconds=float(d.get("seconds", sec_value)),
            elapsed_days=float(d.get("elapsed_days", round(sec_value / 86400.0, 1))),
            calendar_days=d.get("calendar_days"),
            human_readable=d.get("human_readable") or format_human_duration(sec_value),
            display=d.get("display") or f"{sec_value / 86400.0:.1f} days",
            from_at=d.get("from_at"),
            to_at=d.get("to_at"),
            from_event_id=d.get("from_event_id"),
            to_event_id=d.get("to_event_id"),
            from_source=d.get("from_source"),
            note=d.get("note"),
        )
    payload = format_duration_payload(sec_value)
    if not payload:
        return None
    return DurationMetric(**payload)


def _serialize_item(rec: LeadLifecycleRecord) -> LeadSummaryItem:
    dd = rec.duration_details_json or {}
    return LeadSummaryItem(
        id=rec.id,
        enterprise_id=rec.enterprise_id,
        telecrm_lead_id=rec.telecrm_lead_id,
        local_lead_id=rec.local_lead_id,
        name=rec.name or "Unnamed Lead",
        email=rec.email or "",
        phone=rec.phone or "",
        campaign_key=rec.primary_campaign_key,
        campaign_name=rec.primary_campaign_name,
        campaign_source_type=rec.campaign_source_type,
        lead_source=rec.lead_source or "",
        is_organic_lead=bool(rec.is_organic_lead),
        assignee_identifier=rec.assignee_identifier or "",
        assignee_name=rec.assignee_name or "Unassigned",
        sub_assignee=rec.sub_assignee,
        current_status=rec.current_status_canonical,
        current_status_raw=rec.current_status_raw,
        current_stage=rec.current_stage,
        original_created_at=ensure_utc(rec.original_created_at),
        original_created_at_ist=_fmt_ist_opt(rec.original_created_at),
        fresh_lead_at=ensure_utc(rec.fresh_lead_at),
        fresh_lead_at_ist=_fmt_ist_opt(rec.fresh_lead_at),
        fresh_lead_timestamp_source=rec.fresh_lead_timestamp_source,
        fresh_lead_count=rec.fresh_lead_count or 0,
        pres_scheduled_at=ensure_utc(rec.pres_scheduled_at),
        pres_scheduled_at_ist=_fmt_ist_opt(rec.pres_scheduled_at),
        pres_scheduled_count=rec.pres_scheduled_count or 0,
        pres_done_at=ensure_utc(rec.pres_done_at),
        pres_done_at_ist=_fmt_ist_opt(rec.pres_done_at),
        pres_done_count=rec.pres_done_count or 0,
        fee_pending_at=ensure_utc(rec.fee_pending_at),
        fee_pending_at_ist=_fmt_ist_opt(rec.fee_pending_at),
        fee_pending_count=rec.fee_pending_count or 0,
        won_at=ensure_utc(rec.won_at),
        won_at_ist=_fmt_ist_opt(rec.won_at),
        won_count=rec.won_count or 0,
        lost_at=ensure_utc(rec.lost_at),
        lost_at_ist=_fmt_ist_opt(rec.lost_at),
        lost_count=rec.lost_count or 0,
        dur_fresh_to_pres_sched=_to_duration_metric(dd, "dur_fresh_to_pres_sched_sec", rec.dur_fresh_to_pres_sched_sec),
        dur_fresh_to_pres_done=_to_duration_metric(dd, "dur_fresh_to_pres_done_sec", rec.dur_fresh_to_pres_done_sec),
        dur_pres_sched_to_done=_to_duration_metric(dd, "dur_pres_sched_to_done_sec", rec.dur_pres_sched_to_done_sec),
        dur_pres_done_to_fee_pending=_to_duration_metric(dd, "dur_pres_done_to_fee_pending_sec", rec.dur_pres_done_to_fee_pending_sec),
        dur_pres_sched_to_fee_pending=_to_duration_metric(dd, "dur_pres_sched_to_fee_pending_sec", rec.dur_pres_sched_to_fee_pending_sec),
        dur_fee_pending_to_won=_to_duration_metric(dd, "dur_fee_pending_to_won_sec", rec.dur_fee_pending_to_won_sec),
        dur_created_to_won=_to_duration_metric(dd, "dur_created_to_won_sec", rec.dur_created_to_won_sec),
        total_status_events=rec.total_status_events or 0,
        history_sync_status=rec.history_sync_status,
        history_completeness=rec.history_completeness,
        status_mismatch=bool(rec.status_mismatch),
        out_of_order_flag=bool(rec.out_of_order_flag),
        sequence_gap_flag=bool(rec.sequence_gap_flag),
        last_history_synced_at=ensure_utc(rec.last_history_synced_at),
        last_history_synced_at_ist=_fmt_ist_opt(rec.last_history_synced_at),
    )


def _apply_filters(
    query,
    *,
    enterprise_id: str,
    campaign_key: Optional[str] = None,
    assignee: Optional[str] = None,
    current_status: Optional[str] = None,
    completeness: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    search: Optional[str] = None,
    db: Optional[Session] = None,
):
    query = query.filter(LeadLifecycleRecord.enterprise_id == enterprise_id)

    if campaign_key and campaign_key.strip().lower() not in ("all", ""):
        ck = campaign_key.strip()
        if db is not None:
            # Include leads associated via secondary campaign membership table as well
            subq = select(LeadLifecycleCampaign.lifecycle_lead_id).where(
                LeadLifecycleCampaign.campaign_key == ck
            )
            query = query.filter(
                or_(
                    LeadLifecycleRecord.primary_campaign_key == ck,
                    LeadLifecycleRecord.id.in_(subq),
                )
            )
        else:
            query = query.filter(LeadLifecycleRecord.primary_campaign_key == ck)

    if assignee and assignee.strip().lower() not in ("all", ""):
        a = assignee.strip()
        if a.lower() == "unassigned":
            query = query.filter(
                or_(
                    LeadLifecycleRecord.assignee_identifier.is_(None),
                    LeadLifecycleRecord.assignee_identifier == "",
                )
            )
        else:
            query = query.filter(
                or_(
                    LeadLifecycleRecord.assignee_identifier == a,
                    LeadLifecycleRecord.assignee_name == a,
                )
            )

    if current_status and current_status.strip().lower() not in ("all", ""):
        query = query.filter(LeadLifecycleRecord.current_status_canonical == current_status.strip())

    if completeness and completeness.strip().lower() not in ("all", ""):
        c_val = completeness.strip().upper()
        if c_val == "VERIFIED_WITH_EVENTS":
            query = query.filter(LeadLifecycleRecord.total_status_events > 0)
        elif c_val == "INCOMPLETE":
            query = query.filter(
                LeadLifecycleRecord.history_completeness.in_(
                    ["PARTIAL", "MISMATCH", "NO_TRANSITIONS_RECORDED", "UNAVAILABLE", "NOT_SYNCED"]
                )
            )
        else:
            query = query.filter(LeadLifecycleRecord.history_completeness == c_val)

    if start_date:
        query = query.filter(LeadLifecycleRecord.original_created_at >= ist_date_start_of_day_utc(start_date))

    if end_date:
        query = query.filter(LeadLifecycleRecord.original_created_at <= ist_date_end_of_day_utc(end_date))

    if search and search.strip():
        s = f"%{search.strip()}%"
        query = query.filter(
            or_(
                LeadLifecycleRecord.name.ilike(s),
                LeadLifecycleRecord.email.ilike(s),
                LeadLifecycleRecord.phone.ilike(s),
                LeadLifecycleRecord.telecrm_lead_id.ilike(s),
                LeadLifecycleRecord.primary_campaign_name.ilike(s),
            )
        )

    return query


def _compute_duration_aggregates(db: Session, base_query) -> List[DurationAggregate]:
    """Compute exact AVG, MEDIAN, and sample size N excluding NULL / negative values."""
    bind = db.get_bind()
    dialect = bind.dialect.name if bind is not None else "sqlite"
    results: List[DurationAggregate] = []

    for key, label, col in DURATION_AGG_SPECS:
        valid_q = base_query.filter(col.isnot(None), col >= 0)
        if dialect == "postgresql":
            row = valid_q.with_entities(
                func.count(col),
                func.avg(col),
                func.percentile_cont(0.5).within_group(col),
            ).first()
            n = int(row[0] or 0) if row else 0
            avg_s = float(row[1]) if row and row[1] is not None else None
            med_s = float(row[2]) if row and row[2] is not None else None
        else:
            vals = [float(r[0]) for r in valid_q.with_entities(col).all() if r[0] is not None and r[0] >= 0]
            n = len(vals)
            avg_s = (sum(vals) / n) if n > 0 else None
            med_s = statistics.median(vals) if n > 0 else None

        results.append(
            DurationAggregate(
                metric_key=key,
                label=label,
                sample_size=n,
                average_seconds=round(avg_s, 2) if avg_s is not None else None,
                average_days=round(avg_s / 86400.0, 1) if avg_s is not None else None,
                average_display=f"{avg_s / 86400.0:.1f} days ({format_human_duration(avg_s)})" if avg_s is not None else None,
                median_seconds=round(med_s, 2) if med_s is not None else None,
                median_days=round(med_s / 86400.0, 1) if med_s is not None else None,
                median_display=f"{med_s / 86400.0:.1f} days ({format_human_duration(med_s)})" if med_s is not None else None,
            )
        )
    return results


class LeadSummaryService:

    def _enterprise_id(self) -> str:
        return settings.TELECRM_ENTERPRISE_ID

    def get_summary_stats(
        self,
        db: Session,
        *,
        campaign_key: Optional[str] = None,
        assignee: Optional[str] = None,
        current_status: Optional[str] = None,
        completeness: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        search: Optional[str] = None,
    ) -> LeadSummaryStatsResponse:
        eid = self._enterprise_id()
        base_q = _apply_filters(
            db.query(LeadLifecycleRecord),
            enterprise_id=eid,
            campaign_key=campaign_key,
            assignee=assignee,
            current_status=current_status,
            completeness=completeness,
            start_date=start_date,
            end_date=end_date,
            search=search,
            db=db,
        )

        total_leads = base_q.with_entities(func.count(LeadLifecycleRecord.id)).scalar() or 0
        campaigns_covered = (
            base_q.with_entities(func.count(func.distinct(LeadLifecycleRecord.primary_campaign_key))).scalar() or 0
        )
        total_events = base_q.with_entities(func.coalesce(func.sum(LeadLifecycleRecord.total_status_events), 0)).scalar() or 0
        verified_timeline = base_q.filter(LeadLifecycleRecord.total_status_events > 0).with_entities(func.count(LeadLifecycleRecord.id)).scalar() or 0

        comp_rows = (
            base_q.with_entities(LeadLifecycleRecord.history_completeness, func.count(LeadLifecycleRecord.id))
            .group_by(LeadLifecycleRecord.history_completeness)
            .all()
        )
        comp_map = {k: int(v) for k, v in comp_rows}
        out_of_order = base_q.filter(LeadLifecycleRecord.out_of_order_flag == True).with_entities(func.count(LeadLifecycleRecord.id)).scalar() or 0

        status_rows = (
            base_q.with_entities(LeadLifecycleRecord.current_status_canonical, func.count(LeadLifecycleRecord.id))
            .group_by(LeadLifecycleRecord.current_status_canonical)
            .all()
        )
        status_counts = {str(k): int(v) for k, v in status_rows}

        complete_cnt = comp_map.get("COMPLETE", 0)
        coverage_pct = round((complete_cnt / total_leads * 100.0), 1) if total_leads > 0 else 0.0

        dur_aggs = _compute_duration_aggregates(db, base_q)

        last_run = (
            db.query(LifecycleSyncRun)
            .filter(LifecycleSyncRun.enterprise_id == eid)
            .order_by(LifecycleSyncRun.started_at.desc())
            .first()
        )
        last_ok = (
            db.query(LifecycleSyncRun)
            .filter(
                LifecycleSyncRun.enterprise_id == eid,
                LifecycleSyncRun.status.in_(["COMPLETE", "PARTIAL"]),
            )
            .order_by(LifecycleSyncRun.completed_at.desc())
            .first()
        )

        return LeadSummaryStatsResponse(
            total_leads=int(total_leads),
            verified_timeline_leads=int(verified_timeline),
            complete_history_leads=complete_cnt,
            partial_history_leads=comp_map.get("PARTIAL", 0),
            mismatch_leads=comp_map.get("MISMATCH", 0),
            no_transitions_recorded_leads=comp_map.get("NO_TRANSITIONS_RECORDED", 0),
            unavailable_history_leads=comp_map.get("UNAVAILABLE", 0),
            not_synced_leads=comp_map.get("NOT_SYNCED", 0),
            out_of_order_leads=int(out_of_order),
            coverage_percentage=coverage_pct,
            campaigns_covered=int(campaigns_covered),
            total_status_events=int(total_events),
            fresh_leads=status_counts.get("Fresh Leads", 0),
            presentation_scheduled=status_counts.get("Presentation Scheduled", 0),
            presentation_done=status_counts.get("Presentation Done", 0),
            fee_pending=status_counts.get("Fee Pending", 0),
            won=status_counts.get("Won", 0),
            lost=status_counts.get("Lost", 0),
            status_counts=status_counts,
            duration_aggregates=dur_aggs,
            last_successful_sync_at=_fmt_ist_opt(last_ok.completed_at) if last_ok else None,
            sync_status=last_run.status if last_run else "IDLE",
        )

    def get_leads_page(
        self,
        db: Session,
        *,
        page: int = 1,
        page_size: int = 25,
        sort_by: str = "original_created_at",
        sort_dir: str = "desc",
        campaign_key: Optional[str] = None,
        assignee: Optional[str] = None,
        current_status: Optional[str] = None,
        completeness: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        search: Optional[str] = None,
    ) -> PaginatedLeadSummaryResponse:
        eid = self._enterprise_id()
        query = _apply_filters(
            db.query(LeadLifecycleRecord),
            enterprise_id=eid,
            campaign_key=campaign_key,
            assignee=assignee,
            current_status=current_status,
            completeness=completeness,
            start_date=start_date,
            end_date=end_date,
            search=search,
            db=db,
        )

        total = query.with_entities(func.count(LeadLifecycleRecord.id)).scalar() or 0
        total_pages = max(1, (total + page_size - 1) // page_size)

        col = SORT_COLUMN_MAP.get(sort_by, LeadLifecycleRecord.original_created_at)
        order_expr = desc(col).nullslast() if sort_dir.lower() == "desc" else asc(col).nullslast()

        rows = (
            query.order_by(order_expr, LeadLifecycleRecord.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )
        return PaginatedLeadSummaryResponse(
            items=[_serialize_item(r) for r in rows],
            total=int(total),
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_lead_timeline(
        self, db: Session, lifecycle_lead_id: int
    ) -> Optional[LeadLifecycleTimelineResponse]:
        eid = self._enterprise_id()
        rec = (
            db.query(LeadLifecycleRecord)
            .filter(
                LeadLifecycleRecord.id == lifecycle_lead_id,
                LeadLifecycleRecord.enterprise_id == eid,
            )
            .first()
        )
        if not rec:
            return None

        events = (
            db.query(LeadLifecycleEvent)
            .filter(LeadLifecycleEvent.lifecycle_lead_id == rec.id)
            .order_by(LeadLifecycleEvent.event_timestamp.asc(), LeadLifecycleEvent.id.asc())
            .all()
        )
        camp_links = (
            db.query(LeadLifecycleCampaign)
            .filter(LeadLifecycleCampaign.lifecycle_lead_id == rec.id)
            .order_by(LeadLifecycleCampaign.is_primary.desc(), LeadLifecycleCampaign.last_seen_at.desc())
            .all()
        )

        timeline_items: List[LifecycleTimelineEventItem] = []
        seen_target_counts: Dict[str, int] = {}
        prev_ts: Optional[datetime] = None

        for ev in events:
            ts = ensure_utc(ev.event_timestamp)
            dur_since_prev = None
            if prev_ts is not None and ts is not None:
                diff_sec = (ts - prev_ts).total_seconds()
                if diff_sec >= 0:
                    payload = format_duration_payload(diff_sec, from_dt=prev_ts, to_dt=ts)
                    if payload:
                        dur_since_prev = DurationMetric(**payload)
            elif rec.original_created_at is not None and ts is not None and ev.previous_status == "Fresh Leads":
                c_utc = ensure_utc(rec.original_created_at)
                if c_utc and ts >= c_utc:
                    payload = format_duration_payload(
                        (ts - c_utc).total_seconds(),
                        from_dt=c_utc,
                        to_dt=ts,
                        from_source="LEAD_CREATED_ON",
                        note="Elapsed from original lead creation timestamp.",
                    )
                    if payload:
                        dur_since_prev = DurationMetric(**payload)

            seen_target_counts[ev.new_status] = seen_target_counts.get(ev.new_status, 0) + 1
            occ_num = seen_target_counts[ev.new_status]

            timeline_items.append(
                LifecycleTimelineEventItem(
                    id=ev.id,
                    telecrm_event_id=ev.telecrm_event_id,
                    event_category=ev.event_category,
                    previous_status=ev.previous_status,
                    previous_status_raw=ev.previous_status_raw,
                    new_status=ev.new_status,
                    new_status_raw=ev.new_status_raw,
                    event_timestamp=ts,
                    event_date_ist=format_ist(ts, "%d %b %Y"),
                    event_time_ist=format_ist(ts, "%I:%M:%S %p IST"),
                    event_timestamp_ist=format_ist(ts),
                    source_timezone=ev.source_timezone,
                    timestamp_verified=bool(ev.timestamp_verified),
                    duration_since_previous=dur_since_prev,
                    actor_id=ev.actor_id,
                    actor_name=ev.actor_name,
                    actor_note=(
                        "TeleCRM UID (name unavailable via Sync API)"
                        if ev.actor_id and not ev.actor_name
                        else None
                    ),
                    is_bulk_edit=bool(ev.is_bulk_edit),
                    event_source=ev.event_source,
                    is_repeated_target=occ_num > 1,
                    occurrence_number=occ_num,
                    is_conversion_milestone=ev.new_status in CONVERSION_MILESTONES,
                    synchronized_at_ist=format_ist(ensure_utc(ev.synchronized_at)),
                )
            )
            prev_ts = ts

        comms: List[RelatedCommunicationItem] = []
        if rec.local_lead_id:
            logs = (
                db.query(CommunicationLog)
                .filter(CommunicationLog.lead_id == rec.local_lead_id)
                .order_by(CommunicationLog.requested_at.desc())
                .limit(20)
                .all()
            )
            for l in logs:
                ts_c = l.received_at or l.sent_at or l.requested_at
                comms.append(
                    RelatedCommunicationItem(
                        id=l.id,
                        channel=l.channel,
                        direction=l.direction,
                        status=l.status,
                        subject=l.subject,
                        body_preview=(l.body or "")[:180] if l.body else None,
                        timestamp_ist=format_ist(ensure_utc(ts_c)),
                    )
                )

        return LeadLifecycleTimelineResponse(
            lead=_serialize_item(rec),
            campaigns=[
                {
                    "campaign_key": c.campaign_key,
                    "campaign_name": c.campaign_name,
                    "platform": c.platform,
                    "source": c.source,
                    "is_primary": bool(c.is_primary),
                    "first_seen_at_ist": _fmt_ist_opt(c.first_seen_at),
                    "last_seen_at_ist": _fmt_ist_opt(c.last_seen_at),
                }
                for c in camp_links
            ],
            events=timeline_items,
            milestones=rec.milestones_json or {},
            quality_notes=list(rec.quality_notes or []),
            mismatch_detail=rec.mismatch_detail,
            history_error=rec.history_error,
            actor_resolution_note=ACTOR_LIMITATION_NOTE,
            communications=comms,
        )

    def get_assignee_performance(
        self,
        db: Session,
        *,
        campaign_key: Optional[str] = None,
        assignee: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> LeadSummaryAssigneeResponse:
        eid = self._enterprise_id()
        base_q = _apply_filters(
            db.query(LeadLifecycleRecord),
            enterprise_id=eid,
            campaign_key=campaign_key,
            assignee=assignee,
            start_date=start_date,
            end_date=end_date,
            db=db,
        )
        total_leads = base_q.with_entities(func.count(LeadLifecycleRecord.id)).scalar() or 0

        # Single grouped SQL query — avoids N+1 and preserves exact sample counts
        rows = (
            base_q.with_entities(
                func.coalesce(LeadLifecycleRecord.assignee_identifier, ""),
                func.coalesce(LeadLifecycleRecord.assignee_name, "Unassigned"),
                func.count(LeadLifecycleRecord.id),
                func.sum(case((LeadLifecycleRecord.current_stage == "WON", 1), else_=0)),
                func.sum(case((LeadLifecycleRecord.current_stage == "LOST", 1), else_=0)),
                func.sum(case((LeadLifecycleRecord.history_completeness == "COMPLETE", 1), else_=0)),
                func.avg(LeadLifecycleRecord.dur_fresh_to_pres_sched_sec),
                func.count(LeadLifecycleRecord.dur_fresh_to_pres_sched_sec),
                func.avg(LeadLifecycleRecord.dur_pres_sched_to_done_sec),
                func.count(LeadLifecycleRecord.dur_pres_sched_to_done_sec),
                func.avg(LeadLifecycleRecord.dur_pres_done_to_fee_pending_sec),
                func.count(LeadLifecycleRecord.dur_pres_done_to_fee_pending_sec),
                func.avg(LeadLifecycleRecord.dur_fee_pending_to_won_sec),
                func.count(LeadLifecycleRecord.dur_fee_pending_to_won_sec),
                func.avg(LeadLifecycleRecord.dur_created_to_won_sec),
                func.count(LeadLifecycleRecord.dur_created_to_won_sec),
            )
            .group_by(
                func.coalesce(LeadLifecycleRecord.assignee_identifier, ""),
                func.coalesce(LeadLifecycleRecord.assignee_name, "Unassigned"),
            )
            .all()
        )

        items: List[AssigneeDurationRow] = []
        for r in rows:
            aid, aname, tot, won, lost, comp, a_fs, n_fs, a_sd, n_sd, a_df, n_df, a_fw, n_fw, a_cw, n_cw = r
            tot_i = int(tot or 0)
            won_i = int(won or 0)
            lost_i = int(lost or 0)
            comp_i = int(comp or 0)
            active_i = max(0, tot_i - won_i - lost_i)
            won_pct = round((won_i / tot_i * 100.0), 1) if tot_i > 0 else 0.0

            def _to_days(val):
                return round(float(val) / 86400.0, 1) if val is not None else None

            items.append(
                AssigneeDurationRow(
                    assignee_identifier=aid or "unassigned",
                    assignee_name=aname or "Unassigned",
                    total_leads=tot_i,
                    active_leads=active_i,
                    won_leads=won_i,
                    lost_leads=lost_i,
                    won_conversion_rate=won_pct,
                    complete_timelines=comp_i,
                    incomplete_or_pending_timelines=max(0, tot_i - comp_i),
                    avg_fresh_to_pres_sched_days=_to_days(a_fs),
                    n_fresh_to_pres_sched=int(n_fs or 0),
                    avg_pres_sched_to_done_days=_to_days(a_sd),
                    n_pres_sched_to_done=int(n_sd or 0),
                    avg_pres_done_to_fee_pending_days=_to_days(a_df),
                    n_pres_done_to_fee_pending=int(n_df or 0),
                    avg_fee_pending_to_won_days=_to_days(a_fw),
                    n_fee_pending_to_won=int(n_fw or 0),
                    avg_created_to_won_days=_to_days(a_cw),
                    n_created_to_won=int(n_cw or 0),
                )
            )

        items.sort(key=lambda x: (x.assignee_identifier == "unassigned", -x.total_leads))
        return LeadSummaryAssigneeResponse(
            total_leads=int(total_leads),
            assignees=items,
            methodology_note=(
                "Averages include only leads with verified chronological transition timestamps (sample size n shown). "
                "Leads that have not yet reached a stage are excluded from duration averages rather than penalized."
            ),
        )

    def get_filter_options(self, db: Session) -> LeadSummaryFiltersResponse:
        eid = self._enterprise_id()

        camps = (
            db.query(
                LeadLifecycleRecord.primary_campaign_key,
                LeadLifecycleRecord.primary_campaign_name,
                LeadLifecycleRecord.campaign_source_type,
                func.count(LeadLifecycleRecord.id),
            )
            .filter(LeadLifecycleRecord.enterprise_id == eid)
            .group_by(
                LeadLifecycleRecord.primary_campaign_key,
                LeadLifecycleRecord.primary_campaign_name,
                LeadLifecycleRecord.campaign_source_type,
            )
            .order_by(func.count(LeadLifecycleRecord.id).desc())
            .all()
        )
        assignees = (
            db.query(
                func.coalesce(LeadLifecycleRecord.assignee_identifier, ""),
                func.coalesce(LeadLifecycleRecord.assignee_name, "Unassigned"),
                func.count(LeadLifecycleRecord.id),
            )
            .filter(LeadLifecycleRecord.enterprise_id == eid)
            .group_by(
                func.coalesce(LeadLifecycleRecord.assignee_identifier, ""),
                func.coalesce(LeadLifecycleRecord.assignee_name, "Unassigned"),
            )
            .order_by(func.count(LeadLifecycleRecord.id).desc())
            .all()
        )
        statuses = (
            db.query(
                LeadLifecycleRecord.current_status_canonical,
                func.count(LeadLifecycleRecord.id),
            )
            .filter(LeadLifecycleRecord.enterprise_id == eid)
            .group_by(LeadLifecycleRecord.current_status_canonical)
            .order_by(func.count(LeadLifecycleRecord.id).desc())
            .all()
        )
        comps = (
            db.query(
                LeadLifecycleRecord.history_completeness,
                func.count(LeadLifecycleRecord.id),
            )
            .filter(LeadLifecycleRecord.enterprise_id == eid)
            .group_by(LeadLifecycleRecord.history_completeness)
            .all()
        )
        comp_labels = {
            "COMPLETE": "Complete Verified History",
            "PARTIAL": "Partial History (Gap/Order)",
            "MISMATCH": "Status Mismatch",
            "NO_TRANSITIONS_RECORDED": "No Transitions Recorded",
            "UNAVAILABLE": "History Unavailable (API Error)",
            "NOT_SYNCED": "Not Yet Synchronized",
        }

        return LeadSummaryFiltersResponse(
            campaigns=[
                FilterOptionItem(value=k, label=n, count=int(c), source_type=st)
                for k, n, st, c in camps
            ],
            assignees=[
                FilterOptionItem(value=aid if aid else "unassigned", label=aname or "Unassigned", count=int(c))
                for aid, aname, c in assignees
            ],
            statuses=[FilterOptionItem(value=s, label=s, count=int(c)) for s, c in statuses],
            completeness_options=[
                FilterOptionItem(value=k, label=comp_labels.get(k, k), count=int(c))
                for k, c in comps
            ],
        )

    def get_sync_status(self, db: Session, is_running: bool = False, next_scheduled: Optional[str] = None) -> LifecycleSyncStatusResponse:
        eid = self._enterprise_id()
        last_run = (
            db.query(LifecycleSyncRun)
            .filter(LifecycleSyncRun.enterprise_id == eid)
            .order_by(LifecycleSyncRun.started_at.desc())
            .first()
        )
        last_ok = (
            db.query(LifecycleSyncRun)
            .filter(
                LifecycleSyncRun.enterprise_id == eid,
                LifecycleSyncRun.status.in_(["COMPLETE", "PARTIAL"]),
            )
            .order_by(LifecycleSyncRun.completed_at.desc())
            .first()
        )

        total_stored = (
            db.query(func.count(LeadLifecycleRecord.id))
            .filter(LeadLifecycleRecord.enterprise_id == eid)
            .scalar()
            or 0
        )
        comp_rows = (
            db.query(LeadLifecycleRecord.history_completeness, func.count(LeadLifecycleRecord.id))
            .filter(LeadLifecycleRecord.enterprise_id == eid)
            .group_by(LeadLifecycleRecord.history_completeness)
            .all()
        )
        cm = {k: int(v) for k, v in comp_rows}

        pending = (
            db.query(func.count(LeadLifecycleRecord.id))
            .filter(LeadLifecycleRecord.enterprise_id == eid, LeadLifecycleRecord.history_sync_status == "PENDING")
            .scalar()
            or 0
        )
        failed = (
            db.query(func.count(LeadLifecycleRecord.id))
            .filter(LeadLifecycleRecord.enterprise_id == eid, LeadLifecycleRecord.history_sync_status == "FAILED")
            .scalar()
            or 0
        )
        events_total = (
            db.query(func.count(LeadLifecycleEvent.id))
            .filter(LeadLifecycleEvent.enterprise_id == eid)
            .scalar()
            or 0
        )

        camp_states = (
            db.query(LifecycleCampaignSyncState)
            .filter(LifecycleCampaignSyncState.enterprise_id == eid)
            .order_by(LifecycleCampaignSyncState.leads_total.desc())
            .all()
        )
        complete_cnt = cm.get("COMPLETE", 0)
        cov_pct = round((complete_cnt / total_stored * 100.0), 1) if total_stored > 0 else 0.0

        status_str = "RUNNING" if is_running else (last_run.status if last_run else "IDLE")
        return LifecycleSyncStatusResponse(
            status=status_str,
            is_running=is_running,
            sync_mode=last_run.sync_mode if last_run else None,
            phase=last_run.phase if last_run else None,
            last_attempted_sync_at_ist=_fmt_ist_opt(last_run.started_at) if last_run else None,
            last_successful_sync_at_ist=_fmt_ist_opt(last_ok.completed_at) if last_ok else None,
            next_scheduled_sync_at_ist=next_scheduled,
            expected_workspace_total=last_run.expected_workspace_total if last_run else 0,
            leads_total_stored=int(total_stored),
            campaigns_completed=sum(1 for c in camp_states if c.sync_status == "SYNCED"),
            campaigns_total=len(camp_states),
            leads_processed=last_run.leads_processed if last_run else 0,
            events_stored=int(events_total),
            duplicate_events_ignored=last_run.duplicate_events_ignored if last_run else 0,
            history_requests_failed=last_run.history_requests_failed if last_run else 0,
            pending_leads=int(pending),
            failed_leads=int(failed),
            complete_history_leads=complete_cnt,
            partial_history_leads=cm.get("PARTIAL", 0),
            mismatch_leads=cm.get("MISMATCH", 0),
            no_transitions_recorded_leads=cm.get("NO_TRANSITIONS_RECORDED", 0),
            unavailable_history_leads=cm.get("UNAVAILABLE", 0),
            overall_coverage_pct=cov_pct,
            last_error=last_run.last_error if last_run else None,
            detail_message=last_run.detail_message if last_run else None,
            api_capabilities_note=API_CAPABILITIES_NOTE,
            campaigns=[
                CampaignSyncStateItem(
                    campaign_key=c.campaign_key,
                    campaign_name=c.campaign_name,
                    source_type=c.source_type,
                    sync_status=c.sync_status,
                    leads_total=c.leads_total,
                    leads_processed=c.leads_processed,
                    leads_with_events=c.leads_with_events,
                    leads_complete=c.leads_complete,
                    leads_partial=c.leads_partial,
                    leads_unavailable=c.leads_unavailable,
                    events_stored=c.events_stored,
                    last_successful_activity_sync_at_ist=_fmt_ist_opt(c.last_successful_activity_sync_at),
                    last_error=c.last_error,
                )
                for c in camp_states
            ],
        )

    def export_csv_bytes(
        self,
        db: Session,
        *,
        campaign_key: Optional[str] = None,
        assignee: Optional[str] = None,
        current_status: Optional[str] = None,
        completeness: Optional[str] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        search: Optional[str] = None,
        sort_by: str = "original_created_at",
        sort_dir: str = "desc",
    ) -> bytes:
        """
        Export ALL matching Lead Summary rows across all pages as UTF-8 BOM CSV
        with formula-injection protection. Never exposes provider tokens or raw payloads.
        """
        eid = self._enterprise_id()
        query = _apply_filters(
            db.query(LeadLifecycleRecord),
            enterprise_id=eid,
            campaign_key=campaign_key,
            assignee=assignee,
            current_status=current_status,
            completeness=completeness,
            start_date=start_date,
            end_date=end_date,
            search=search,
            db=db,
        )
        col = SORT_COLUMN_MAP.get(sort_by, LeadLifecycleRecord.original_created_at)
        order_expr = desc(col).nullslast() if sort_dir.lower() == "desc" else asc(col).nullslast()

        output = io.StringIO()
        writer = csv.writer(output, lineterminator="\r\n")

        writer.writerow([
            "TeleCRM Lead ID",
            "Lead Name",
            "Email",
            "Phone",
            "Campaign",
            "Source Type",
            "Lead Source",
            "Assignee",
            "Current Status",
            "Current Status (Raw)",
            "Lead Created Date (IST)",
            "Fresh Lead Date (IST)",
            "Fresh Lead Timestamp Source",
            "Presentation Scheduled Date (IST)",
            "Presentation Done Date (IST)",
            "Fees Pending Date (IST)",
            "Won Date (IST)",
            "Lost Date (IST)",
            "Fresh to Pres Scheduled (Days)",
            "Fresh to Pres Scheduled (Readable)",
            "Fresh to Pres Done (Days)",
            "Fresh to Pres Done (Readable)",
            "Pres Scheduled to Done (Days)",
            "Pres Scheduled to Done (Readable)",
            "Pres Done to Fees Pending (Days)",
            "Pres Done to Fees Pending (Readable)",
            "Pres Scheduled to Fees Pending (Days)",
            "Pres Scheduled to Fees Pending (Readable)",
            "Fees Pending to Won (Days)",
            "Fees Pending to Won (Readable)",
            "Lead Created to Won (Days)",
            "Lead Created to Won (Readable)",
            "Status Events Count",
            "History Sync Status",
            "History Completeness",
            "Status Mismatch",
            "Out Of Order Flag",
            "Last History Sync (IST)",
        ])

        def _dur_cols(sec_val: Optional[float]) -> Tuple[Any, Any]:
            if sec_val is None or sec_val < 0:
                return "", ""
            return round(sec_val / 86400.0, 1), format_human_duration(sec_val) or ""

        chunk_size = 500
        offset = 0
        while True:
            batch = (
                query.order_by(order_expr, LeadLifecycleRecord.id.desc())
                .offset(offset)
                .limit(chunk_size)
                .all()
            )
            if not batch:
                break
            for r in batch:
                d_fs_d, d_fs_h = _dur_cols(r.dur_fresh_to_pres_sched_sec)
                d_fd_d, d_fd_h = _dur_cols(r.dur_fresh_to_pres_done_sec)
                d_sd_d, d_sd_h = _dur_cols(r.dur_pres_sched_to_done_sec)
                d_df_d, d_df_h = _dur_cols(r.dur_pres_done_to_fee_pending_sec)
                d_sf_d, d_sf_h = _dur_cols(r.dur_pres_sched_to_fee_pending_sec)
                d_fw_d, d_fw_h = _dur_cols(r.dur_fee_pending_to_won_sec)
                d_cw_d, d_cw_h = _dur_cols(r.dur_created_to_won_sec)

                row_vals = [
                    r.telecrm_lead_id,
                    r.name or "",
                    r.email or "",
                    r.phone or "",
                    r.primary_campaign_name,
                    r.campaign_source_type,
                    r.lead_source or "",
                    r.assignee_name or "Unassigned",
                    r.current_status_canonical,
                    r.current_status_raw or "",
                    _fmt_ist_opt(r.original_created_at) or "",
                    _fmt_ist_opt(r.fresh_lead_at) or "",
                    r.fresh_lead_timestamp_source,
                    _fmt_ist_opt(r.pres_scheduled_at) or "",
                    _fmt_ist_opt(r.pres_done_at) or "",
                    _fmt_ist_opt(r.fee_pending_at) or "",
                    _fmt_ist_opt(r.won_at) or "",
                    _fmt_ist_opt(r.lost_at) or "",
                    d_fs_d, d_fs_h,
                    d_fd_d, d_fd_h,
                    d_sd_d, d_sd_h,
                    d_df_d, d_df_h,
                    d_sf_d, d_sf_h,
                    d_fw_d, d_fw_h,
                    d_cw_d, d_cw_h,
                    r.total_status_events or 0,
                    r.history_sync_status,
                    r.history_completeness,
                    "YES" if r.status_mismatch else "NO",
                    "YES" if r.out_of_order_flag else "NO",
                    _fmt_ist_opt(r.last_history_synced_at) or "",
                ]
                writer.writerow([csv_safe_cell(v) for v in row_vals])
            if len(batch) < chunk_size:
                break
            offset += chunk_size

        return output.getvalue().encode("utf-8-sig")


lead_summary_service = LeadSummaryService()
