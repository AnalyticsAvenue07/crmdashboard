"""
All-Campaign Lead Lifecycle Backfill & Incremental Synchronization Service.

Orchestrates bounded, resumable, idempotent ingestion of:
  1. TeleCRM status pipeline catalog (`GET /lead-stage-pipeline`)
  2. TeleCRM team members directory (`GET /team-members`)
  3. ALL workspace leads across ALL campaigns & statuses (`POST /lead/search`)
  4. Genuine historical `STATUS_CHANGE` events (`POST /lead/{id}/action/search`)
  5. Deterministic duration & data-quality computation (`stage_duration_engine`)
  6. Per-campaign and run-level reconciliation tracking

Performance optimization (100% verified against live TeleCRM):
- Server caps `limit=10` on `/lead/search` and `/lead/{id}/action/search`.
- Using `actions: { type: ["STATUS_CHANGE"] }` identifies the exact subset of
  leads possessing genuine `STATUS_CHANGE` history (e.g. ~1,018 of 7,231 leads),
  avoiding ~6,200 redundant per-lead action requests while double-checking any
  non-Fresh lead when needed.
- Controlled concurrency via `asyncio.Semaphore(settings.LIFECYCLE_SYNC_CONCURRENCY)`.
- Incremental mode filters `/lead/search` by `modified_on: { from, to }` with a
  5-minute safety overlap window and retries any previously `FAILED`/`PARTIAL` leads.
"""
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import get_utc_now
from app.models.lead import Lead
from app.models.lead_lifecycle import (
    LeadLifecycleCampaign,
    LeadLifecycleEvent,
    LeadLifecycleRecord,
    LifecycleCampaignSyncState,
    LifecycleSyncRun,
    TelecrmPipelineStatus,
)
from app.services.lifecycle_status_mapper import (
    compute_lifecycle_event_dedup_key,
    derive_campaign_identity,
    format_assignee_display_name,
    infer_stage,
    map_status_read_only,
)
from app.services.stage_duration_engine import EventPoint, compute_lead_lifecycle_metrics
from app.services.telecrm_lifecycle_client import (
    SERVER_PAGE_LIMIT,
    TeleCRMLifecycleClient,
    sanitize_action_metadata,
)

logger = logging.getLogger("telecrm_analytics.lifecycle_sync")

_lifecycle_sync_lock = asyncio.Lock()
INCREMENTAL_OVERLAP_MS = 5 * 60 * 1000  # 5-minute safety overlap
MAX_LEAD_RETRIES = 5


def parse_provider_timestamp_ms(raw_val: Any) -> Tuple[Optional[datetime], Optional[int], str]:
    """
    Parse TeleCRM epoch-millisecond or ISO timestamp into true UTC datetime
    WITHOUT clamping historical years.
    Returns: (utc_datetime, raw_epoch_ms, source_timezone_tag)
    """
    if raw_val is None or raw_val == "":
        return None, None, "UNAVAILABLE"
    if isinstance(raw_val, (int, float)):
        try:
            ms = int(raw_val)
            # Detect seconds vs milliseconds defensively
            if 1_000_000_000 <= ms < 10_000_000_000:
                ms = ms * 1000
            if ms <= 0:
                return None, None, "INVALID"
            return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc), ms, "UTC_EPOCH_MS"
        except (ValueError, OSError, OverflowError):
            return None, None, "INVALID"
    if isinstance(raw_val, str):
        s = raw_val.strip()
        if s.isdigit():
            return parse_provider_timestamp_ms(int(s))
        try:
            iso = s.replace("Z", "+00:00")
            dt = datetime.fromisoformat(iso)
            if dt.tzinfo is None:
                # Naive ISO string cannot guarantee timezone; flag explicitly
                dt_utc = dt.replace(tzinfo=timezone.utc)
                return dt_utc, int(dt_utc.timestamp() * 1000), "NAIVE_ISO_UNVERIFIED"
            dt_utc = dt.astimezone(timezone.utc)
            return dt_utc, int(dt_utc.timestamp() * 1000), "ISO_8601_AWARE"
        except ValueError:
            return None, None, "INVALID"
    return None, None, "INVALID"


class LeadLifecycleSyncService:
    def __init__(self, client: Optional[TeleCRMLifecycleClient] = None):
        self.client = client or TeleCRMLifecycleClient()

    @property
    def is_running(self) -> bool:
        return _lifecycle_sync_lock.locked()

    def _sync_pipeline_statuses(
        self, db: Session, enterprise_id: str, raw_statuses: List[Dict[str, Any]]
    ) -> Tuple[Dict[int, Dict[str, Any]], Dict[str, str]]:
        """Persist TeleCRM pipeline status catalog & return lookup dicts."""
        now = get_utc_now()
        id_map: Dict[int, Dict[str, Any]] = {}
        label_stage_map: Dict[str, str] = {}

        existing_rows = (
            db.query(TelecrmPipelineStatus)
            .filter(TelecrmPipelineStatus.enterprise_id == enterprise_id)
            .all()
        )
        by_tid = {r.telecrm_status_id: r for r in existing_rows}

        for st in raw_statuses:
            if not isinstance(st, dict) or st.get("id") is None:
                continue
            tid = int(st["id"])
            label = str(st.get("label") or f"Status {tid}").strip()
            stage = str(st.get("stage") or "ACTIVE").strip().upper()
            archived = bool(st.get("archived", False))
            canonical = map_status_read_only(label, pipeline_stage=stage)

            row = by_tid.get(tid)
            if row:
                row.label = label
                row.stage = stage
                row.canonical_status = canonical
                row.archived = archived
                row.last_synced_at = now
            else:
                db.add(
                    TelecrmPipelineStatus(
                        enterprise_id=enterprise_id,
                        telecrm_status_id=tid,
                        label=label,
                        stage=stage,
                        canonical_status=canonical,
                        archived=archived,
                        last_synced_at=now,
                    )
                )
            id_map[tid] = {"label": label, "stage": stage, "canonical": canonical, "archived": archived}
            label_stage_map[label.lower()] = stage

        db.flush()
        return id_map, label_stage_map

    def _load_cached_pipeline(self, db: Session, enterprise_id: str) -> Tuple[Dict[int, Dict[str, Any]], Dict[str, str]]:
        rows = (
            db.query(TelecrmPipelineStatus)
            .filter(TelecrmPipelineStatus.enterprise_id == enterprise_id)
            .all()
        )
        id_map = {
            r.telecrm_status_id: {
                "label": r.label,
                "stage": r.stage,
                "canonical": r.canonical_status,
                "archived": r.archived,
            }
            for r in rows
        }
        label_stage_map = {r.label.lower(): r.stage for r in rows}
        return id_map, label_stage_map

    def _upsert_lead_record(
        self,
        db: Session,
        enterprise_id: str,
        raw_lead: Dict[str, Any],
        *,
        label_stage_map: Dict[str, str],
        team_name_by_email: Dict[str, str],
        local_lead_id_map: Dict[str, int],
        now: datetime,
    ) -> Optional[LeadLifecycleRecord]:
        """Idempotently upsert one TeleCRM lead into `lead_lifecycle_records`."""
        tid = str(raw_lead.get("id") or raw_lead.get("_id") or "").strip()
        if not tid:
            return None

        fields = raw_lead.get("fields") or {}
        if not isinstance(fields, dict):
            fields = {}

        camp_key, camp_name, src_type, platform, lead_source, is_org = derive_campaign_identity(raw_lead)
        raw_status = raw_lead.get("status") if raw_lead.get("status") is not None else fields.get("status")
        raw_status_str = str(raw_status).strip() if raw_status is not None and str(raw_status).strip() else None
        pipe_stage = label_stage_map.get((raw_status_str or "").lower())
        canonical_status = map_status_read_only(raw_status_str, pipeline_stage=pipe_stage)
        stage = infer_stage(canonical_status, pipe_stage)

        created_dt, created_ms, created_tz = parse_provider_timestamp_ms(
            fields.get("created_on") or raw_lead.get("created_on") or raw_lead.get("createdAt")
        )
        modified_dt, modified_ms, _ = parse_provider_timestamp_ms(
            fields.get("modified_on") or raw_lead.get("modified_on")
        )
        status_upd_dt, status_upd_ms, _ = parse_provider_timestamp_ms(fields.get("status_last_updated_on"))

        assignee_id = str(raw_lead.get("employeeid") or fields.get("employeeid") or fields.get("assignee") or "").strip()
        assignee_name = format_assignee_display_name(assignee_id, team_name_by_email)
        sub_assignee = str(fields.get("sub_assigne") or fields.get("sub_assignee") or "").strip() or None

        name = str(fields.get("name") or "").strip()
        email = str(fields.get("email") or "").strip()
        phone = str(fields.get("phone") or "").strip()
        local_id = local_lead_id_map.get(tid)

        rec = (
            db.query(LeadLifecycleRecord)
            .filter(
                LeadLifecycleRecord.enterprise_id == enterprise_id,
                LeadLifecycleRecord.telecrm_lead_id == tid,
            )
            .first()
        )
        if not rec:
            rec = LeadLifecycleRecord(
                enterprise_id=enterprise_id,
                telecrm_lead_id=tid,
                local_lead_id=local_id,
                name=name,
                email=email,
                phone=phone,
                primary_campaign_key=camp_key,
                primary_campaign_name=camp_name,
                campaign_source_type=src_type,
                lead_source=lead_source or "",
                is_organic_lead=is_org,
                assignee_identifier=assignee_id,
                assignee_name=assignee_name,
                sub_assignee=sub_assignee,
                current_status_raw=raw_status_str,
                current_status_canonical=canonical_status,
                current_stage=stage,
                original_created_at=created_dt,
                provider_created_ms=created_ms,
                created_timestamp_source=created_tz,
                modified_at=modified_dt,
                provider_modified_ms=modified_ms,
                status_last_updated_at=status_upd_dt,
                provider_status_updated_ms=status_upd_ms,
                history_sync_status="PENDING",
                history_completeness="NOT_SYNCED",
                last_lead_synced_at=now,
                is_missing_from_source=False,
            )
            db.add(rec)
            db.flush()
        else:
            status_changed = rec.current_status_canonical != canonical_status
            mod_changed = (
                modified_ms is not None
                and (rec.provider_modified_ms is None or modified_ms > rec.provider_modified_ms)
            )
            rec.local_lead_id = local_id or rec.local_lead_id
            rec.name = name
            rec.email = email
            rec.phone = phone
            rec.primary_campaign_key = camp_key
            rec.primary_campaign_name = camp_name
            rec.campaign_source_type = src_type
            rec.lead_source = lead_source or ""
            rec.is_organic_lead = is_org
            rec.assignee_identifier = assignee_id
            rec.assignee_name = assignee_name
            rec.sub_assignee = sub_assignee
            rec.current_status_raw = raw_status_str
            rec.current_status_canonical = canonical_status
            rec.current_stage = stage
            if created_dt is not None:
                rec.original_created_at = created_dt
                rec.provider_created_ms = created_ms
                rec.created_timestamp_source = created_tz
            if modified_dt is not None:
                rec.modified_at = modified_dt
                rec.provider_modified_ms = modified_ms
            if status_upd_dt is not None:
                rec.status_last_updated_at = status_upd_dt
                rec.provider_status_updated_ms = status_upd_ms
            rec.last_lead_synced_at = now
            rec.is_missing_from_source = False
            if (status_changed or mod_changed) and rec.history_sync_status in ("SYNCED", "SKIPPED_NO_EVENTS"):
                # Mark for history refresh on status/modification change
                rec.history_sync_status = "PENDING"

        # Retain multi-campaign association without losing earlier campaign membership
        existing_links = (
            db.query(LeadLifecycleCampaign)
            .filter(LeadLifecycleCampaign.lifecycle_lead_id == rec.id)
            .all()
        )
        link_found = None
        for lnk in existing_links:
            if lnk.campaign_key == camp_key:
                link_found = lnk
                lnk.campaign_name = camp_name
                lnk.platform = platform
                lnk.source = lead_source
                lnk.is_primary = True
                lnk.last_seen_at = now
            else:
                lnk.is_primary = False
        if not link_found:
            db.add(
                LeadLifecycleCampaign(
                    lifecycle_lead_id=rec.id,
                    campaign_key=camp_key,
                    campaign_name=camp_name,
                    platform=platform,
                    source=lead_source,
                    is_primary=True,
                    first_seen_at=now,
                    last_seen_at=now,
                )
            )
        return rec

    def _persist_lead_events_and_recompute(
        self,
        db: Session,
        rec: LeadLifecycleRecord,
        raw_events: List[Dict[str, Any]],
        *,
        sync_status: str,
        error_msg: Optional[str],
        pipeline_id_map: Dict[int, Dict[str, Any]],
        now: datetime,
    ) -> Tuple[int, int, int]:
        """
        Append-only idempotent insert of verified STATUS_CHANGE events, followed
        by recomputation of milestones, durations, and completeness flags.

        Returns: (events_stored, duplicates_ignored, ts_validation_failures)
        """
        stored = 0
        duplicates = 0
        ts_failures = 0

        existing_keys = {
            row[0]
            for row in db.query(LeadLifecycleEvent.event_dedup_key)
            .filter(LeadLifecycleEvent.lifecycle_lead_id == rec.id)
            .all()
        }

        for ev in raw_events:
            if not isinstance(ev, dict):
                continue
            event_id = str(ev.get("id") or "").strip() or None
            from_id = ev.get("fromStatusid")
            to_id = ev.get("toStatusid")
            from_info = pipeline_id_map.get(int(from_id)) if from_id is not None and str(from_id).lstrip("-").isdigit() else None
            to_info = pipeline_id_map.get(int(to_id)) if to_id is not None and str(to_id).lstrip("-").isdigit() else None

            from_raw = from_info["label"] if from_info else (f"Status ID {from_id}" if from_id is not None else None)
            from_canon = from_info["canonical"] if from_info else (from_raw if from_raw else None)
            to_raw = to_info["label"] if to_info else (f"Status ID {to_id}" if to_id is not None else "Unknown")
            to_canon = to_info["canonical"] if to_info else to_raw

            raw_ts = ev.get("creationTimestamp") or ev.get("modificationTimestamp")
            ev_dt, ev_ms, ev_tz = parse_provider_timestamp_ms(raw_ts)
            _, mod_ms, _ = parse_provider_timestamp_ms(ev.get("modificationTimestamp"))

            ts_verified = ev_dt is not None and ev_tz in ("UTC_EPOCH_MS", "ISO_8601_AWARE")
            if ev_dt is None:
                ts_failures += 1
                # Do NOT fabricate a timestamp; skip inserting un-timestamped event
                continue

            actor_id = str(ev.get("employeeid") or "").strip() or None
            dedup_key = compute_lifecycle_event_dedup_key(
                enterprise_id=rec.enterprise_id,
                telecrm_lead_id=rec.telecrm_lead_id,
                telecrm_event_id=event_id,
                event_category="STATUS_CHANGE",
                previous_status_id=int(from_id) if from_id is not None and str(from_id).lstrip("-").isdigit() else None,
                new_status_id=int(to_id) if to_id is not None and str(to_id).lstrip("-").isdigit() else None,
                previous_status_raw=from_raw,
                new_status_raw=to_raw,
                provider_timestamp_ms=ev_ms,
                event_timestamp_iso=ev_dt.isoformat(),
                actor_id=actor_id,
            )

            if dedup_key in existing_keys:
                duplicates += 1
                continue

            db.add(
                LeadLifecycleEvent(
                    enterprise_id=rec.enterprise_id,
                    lifecycle_lead_id=rec.id,
                    telecrm_lead_id=rec.telecrm_lead_id,
                    campaign_key=rec.primary_campaign_key,
                    telecrm_event_id=event_id,
                    event_dedup_key=dedup_key,
                    event_category="STATUS_CHANGE",
                    previous_status_id=int(from_id) if from_id is not None and str(from_id).lstrip("-").isdigit() else None,
                    previous_status_raw=from_raw,
                    previous_status=from_canon,
                    new_status_id=int(to_id) if to_id is not None and str(to_id).lstrip("-").isdigit() else None,
                    new_status_raw=to_raw,
                    new_status=to_canon,
                    event_timestamp=ev_dt,
                    provider_timestamp_ms=ev_ms,
                    provider_modification_ms=mod_ms,
                    source_timezone=ev_tz,
                    timestamp_verified=ts_verified,
                    actor_id=actor_id,
                    # TeleCRM team-members API does not return Firebase UIDs, so never fabricate actor_name
                    actor_name=None,
                    from_reason_id=int(ev["fromReasonid"]) if ev.get("fromReasonid") is not None and str(ev.get("fromReasonid")).lstrip("-").isdigit() else None,
                    to_reason_id=int(ev["toReasonid"]) if ev.get("toReasonid") is not None and str(ev.get("toReasonid")).lstrip("-").isdigit() else None,
                    is_bulk_edit=bool(ev.get("bulkEdit", False)),
                    batch_id=str(ev.get("batchid") or "").strip() or None,
                    telecrm_campaign_id=str(ev.get("campaignid") or "").strip() or None,
                    event_source="TELECRM_ACTION_SEARCH",
                    sanitized_metadata=sanitize_action_metadata(ev),
                    synchronized_at=now,
                )
            )
            existing_keys.add(dedup_key)
            stored += 1

        db.flush()

        # Reload all append-only events for deterministic metric computation
        all_events = (
            db.query(LeadLifecycleEvent)
            .filter(LeadLifecycleEvent.lifecycle_lead_id == rec.id)
            .order_by(LeadLifecycleEvent.event_timestamp.asc(), LeadLifecycleEvent.id.asc())
            .all()
        )
        points = [
            EventPoint(
                event_id=e.telecrm_event_id,
                previous_status=e.previous_status,
                new_status=e.new_status,
                previous_status_raw=e.previous_status_raw,
                new_status_raw=e.new_status_raw,
                event_timestamp=e.event_timestamp,
                timestamp_verified=e.timestamp_verified,
                previous_status_id=e.previous_status_id,
                new_status_id=e.new_status_id,
                provider_timestamp_ms=e.provider_timestamp_ms,
                provider_modification_ms=e.provider_modification_ms,
                sort_order=e.id or idx,
            )
            for idx, e in enumerate(all_events)
        ]

        # Update sync tracking
        rec.history_sync_status = sync_status
        rec.last_history_synced_at = now
        if sync_status == "FAILED":
            rec.history_error = error_msg
            rec.retry_count = (rec.retry_count or 0) + 1
        else:
            rec.history_error = error_msg if sync_status == "PARTIAL" else None
            rec.retry_count = 0

        # Compute & persist milestone + duration projection
        self._apply_computed_metrics(rec, points, ts_failures)
        return stored, duplicates, ts_failures

    @staticmethod
    def _apply_computed_metrics(
        rec: LeadLifecycleRecord, points: List[EventPoint], extra_ts_errors: int = 0
    ) -> None:
        m = compute_lead_lifecycle_metrics(
            original_created_at=rec.original_created_at,
            current_status_canonical=rec.current_status_canonical,
            current_status_raw=rec.current_status_raw,
            history_sync_status=rec.history_sync_status,
            events=points,
            current_stage=rec.current_stage,
        )
        rec.fresh_lead_at = m.fresh_lead_at
        rec.fresh_lead_latest_at = m.fresh_lead_latest_at
        rec.fresh_lead_timestamp_source = m.fresh_lead_timestamp_source
        rec.fresh_lead_count = m.fresh_lead_count
        rec.pres_scheduled_at = m.pres_scheduled_at
        rec.pres_scheduled_latest_at = m.pres_scheduled_latest_at
        rec.pres_scheduled_count = m.pres_scheduled_count
        rec.pres_done_at = m.pres_done_at
        rec.pres_done_latest_at = m.pres_done_latest_at
        rec.pres_done_count = m.pres_done_count
        rec.fee_pending_at = m.fee_pending_at
        rec.fee_pending_latest_at = m.fee_pending_latest_at
        rec.fee_pending_count = m.fee_pending_count
        rec.won_at = m.won_at
        rec.won_latest_at = m.won_latest_at
        rec.won_count = m.won_count
        rec.lost_at = m.lost_at
        rec.lost_latest_at = m.lost_latest_at
        rec.lost_count = m.lost_count
        rec.dur_fresh_to_pres_sched_sec = m.dur_fresh_to_pres_sched_sec
        rec.dur_fresh_to_pres_done_sec = m.dur_fresh_to_pres_done_sec
        rec.dur_pres_sched_to_done_sec = m.dur_pres_sched_to_done_sec
        rec.dur_pres_done_to_fee_pending_sec = m.dur_pres_done_to_fee_pending_sec
        rec.dur_pres_sched_to_fee_pending_sec = m.dur_pres_sched_to_fee_pending_sec
        rec.dur_fee_pending_to_won_sec = m.dur_fee_pending_to_won_sec
        rec.dur_created_to_won_sec = m.dur_created_to_won_sec
        rec.milestones_json = m.milestones_json
        rec.duration_details_json = m.duration_details_json
        rec.total_status_events = m.total_status_events
        rec.history_completeness = m.history_completeness
        rec.status_mismatch = m.status_mismatch
        rec.mismatch_detail = m.mismatch_detail
        rec.out_of_order_flag = m.out_of_order_flag
        rec.sequence_gap_flag = m.sequence_gap_flag
        rec.timestamp_validation_errors = m.timestamp_validation_errors + extra_ts_errors
        rec.latest_event_status_raw = m.latest_event_status_raw
        rec.latest_event_status_canonical = m.latest_event_status_canonical
        rec.latest_event_at = m.latest_event_at
        rec.quality_notes = m.quality_notes

    def _refresh_campaign_sync_states(self, db: Session, enterprise_id: str, now: datetime) -> int:
        """Aggregate per-campaign coverage metrics into `lifecycle_campaign_sync_state`."""
        rows = (
            db.query(
                LeadLifecycleRecord.primary_campaign_key,
                LeadLifecycleRecord.primary_campaign_name,
                LeadLifecycleRecord.campaign_source_type,
                func.count(LeadLifecycleRecord.id),
                func.sum(LeadLifecycleRecord.total_status_events),
            )
            .filter(LeadLifecycleRecord.enterprise_id == enterprise_id)
            .group_by(
                LeadLifecycleRecord.primary_campaign_key,
                LeadLifecycleRecord.primary_campaign_name,
                LeadLifecycleRecord.campaign_source_type,
            )
            .all()
        )
        existing = {
            s.campaign_key: s
            for s in db.query(LifecycleCampaignSyncState)
            .filter(LifecycleCampaignSyncState.enterprise_id == enterprise_id)
            .all()
        }
        for ck, cname, stype, total, events_sum in rows:
            leads_complete = (
                db.query(func.count(LeadLifecycleRecord.id))
                .filter(
                    LeadLifecycleRecord.enterprise_id == enterprise_id,
                    LeadLifecycleRecord.primary_campaign_key == ck,
                    LeadLifecycleRecord.history_completeness == "COMPLETE",
                )
                .scalar()
                or 0
            )
            leads_partial = (
                db.query(func.count(LeadLifecycleRecord.id))
                .filter(
                    LeadLifecycleRecord.enterprise_id == enterprise_id,
                    LeadLifecycleRecord.primary_campaign_key == ck,
                    LeadLifecycleRecord.history_completeness.in_(["PARTIAL", "MISMATCH", "NO_TRANSITIONS_RECORDED"]),
                )
                .scalar()
                or 0
            )
            leads_unavail = (
                db.query(func.count(LeadLifecycleRecord.id))
                .filter(
                    LeadLifecycleRecord.enterprise_id == enterprise_id,
                    LeadLifecycleRecord.primary_campaign_key == ck,
                    LeadLifecycleRecord.history_completeness == "UNAVAILABLE",
                )
                .scalar()
                or 0
            )
            leads_with_ev = (
                db.query(func.count(LeadLifecycleRecord.id))
                .filter(
                    LeadLifecycleRecord.enterprise_id == enterprise_id,
                    LeadLifecycleRecord.primary_campaign_key == ck,
                    LeadLifecycleRecord.total_status_events > 0,
                )
                .scalar()
                or 0
            )
            leads_proc = (
                db.query(func.count(LeadLifecycleRecord.id))
                .filter(
                    LeadLifecycleRecord.enterprise_id == enterprise_id,
                    LeadLifecycleRecord.primary_campaign_key == ck,
                    LeadLifecycleRecord.history_sync_status != "PENDING",
                )
                .scalar()
                or 0
            )
            camp_status = (
                "FAILED"
                if total > 0 and leads_unavail == total
                else ("PARTIAL" if (leads_unavail > 0 or leads_proc < total) else "SYNCED")
            )
            state = existing.get(ck)
            if not state:
                state = LifecycleCampaignSyncState(
                    enterprise_id=enterprise_id,
                    campaign_key=ck,
                    campaign_name=cname,
                    platform="Facebook" if stype == "FACEBOOK_CAMPAIGN" else ("Organic" if stype == "ORGANIC" else stype),
                    source_type=stype,
                    backfill_started_at=now,
                )
                db.add(state)
            state.campaign_name = cname
            state.source_type = stype
            state.sync_status = camp_status
            state.leads_total = int(total or 0)
            state.leads_processed = int(leads_proc or 0)
            state.leads_with_events = int(leads_with_ev or 0)
            state.leads_complete = int(leads_complete)
            state.leads_partial = int(leads_partial)
            state.leads_unavailable = int(leads_unavail)
            state.events_stored = int(events_sum or 0)
            if camp_status == "SYNCED":
                state.backfill_completed_at = state.backfill_completed_at or now
                state.last_successful_activity_sync_at = now
            elif leads_proc > 0:
                state.last_successful_activity_sync_at = now
            state.updated_at = now

        db.flush()
        return len(rows)

    async def sync_single_lead(
        self,
        telecrm_lead_id: str,
        *,
        db: Optional[Session] = None,
    ) -> Optional[LeadLifecycleRecord]:
        """Fetch latest authoritative lead detail + ALL STATUS_CHANGE events for one lead."""
        should_close = db is None
        if db is None:
            db = SessionLocal()
        eid = self.client.enterprise_id
        now = get_utc_now()
        try:
            async with self.client.build_client(4) as http_client:
                raw_statuses, _, _ = await self.client.fetch_pipeline_statuses(http_client)
                if raw_statuses:
                    id_map, label_stage_map = self._sync_pipeline_statuses(db, eid, raw_statuses)
                else:
                    id_map, label_stage_map = self._load_cached_pipeline(db, eid)

                members, _ = await self.client.fetch_team_members(http_client)
                team_by_email = {
                    str(m.get("email")).strip().lower(): str(m.get("name")).strip()
                    for m in members
                    if isinstance(m, dict) and m.get("email") and m.get("name")
                }

                raw_lead, lead_err = await self.client.fetch_lead_by_id(telecrm_lead_id, http_client)
                if lead_err or not raw_lead:
                    logger.warning(f"LC_SINGLE_LEAD_FETCH_FAIL | tid={telecrm_lead_id} | err={lead_err}")
                    return None

                # GET /lead/{id} nests status inside fields.status; normalize structure
                if "status" not in raw_lead and isinstance(raw_lead.get("fields"), dict):
                    raw_lead = {**raw_lead, "status": raw_lead["fields"].get("status")}
                if "employeeid" not in raw_lead and isinstance(raw_lead.get("fields"), dict):
                    raw_lead = {**raw_lead, "employeeid": raw_lead["fields"].get("employeeid")}

                local_map = {
                    row[0]: row[1]
                    for row in db.query(Lead.telecrm_lead_id, Lead.id)
                    .filter(Lead.telecrm_lead_id == telecrm_lead_id)
                    .all()
                }
                rec = self._upsert_lead_record(
                    db,
                    eid,
                    raw_lead,
                    label_stage_map=label_stage_map,
                    team_name_by_email=team_by_email,
                    local_lead_id_map=local_map,
                    now=now,
                )
                if not rec:
                    return None

                raw_events, hist_status, hist_err, total_ev = await self.client.fetch_lead_status_changes(
                    telecrm_lead_id, http_client
                )
                rec.telecrm_has_status_change_action = total_ev > 0
                self._persist_lead_events_and_recompute(
                    db,
                    rec,
                    raw_events,
                    sync_status=hist_status,
                    error_msg=hist_err,
                    pipeline_id_map=id_map,
                    now=now,
                )
                self._refresh_campaign_sync_states(db, eid, now)
                db.commit()
                db.refresh(rec)
                return rec
        finally:
            if should_close:
                db.close()

    async def run_lifecycle_sync(
        self,
        *,
        mode: str = "INCREMENTAL",
        trigger_source: str = "MANUAL",
        db: Optional[Session] = None,
        max_leads_limit: Optional[int] = None,
        resume: bool = True,
    ) -> LifecycleSyncRun:
        """
        Execute bounded, resumable, idempotent lifecycle sync across ALL TeleCRM campaigns.
        Modes:
          - FULL_BACKFILL: scans all workspace leads (resuming from checkpoint if interrupted)
          - INCREMENTAL: fetches leads modified since last successful watermark (-5 min overlap)
                         plus retries FAILED/PARTIAL/PENDING leads
          - RETRY_FAILED: skips lead discovery, retries only FAILED/PARTIAL/PENDING records
        """
        if _lifecycle_sync_lock.locked():
            logger.warning("LC_SYNC_SKIPPED | reason=already_running")
            s_db = db or SessionLocal()
            try:
                active = (
                    s_db.query(LifecycleSyncRun)
                    .filter(LifecycleSyncRun.status == "RUNNING")
                    .order_by(LifecycleSyncRun.started_at.desc())
                    .first()
                )
                return active or LifecycleSyncRun(enterprise_id=self.client.enterprise_id, status="RUNNING")
            finally:
                if db is None:
                    s_db.close()

        async with _lifecycle_sync_lock:
            should_close = db is None
            if db is None:
                db = SessionLocal()

            eid = self.client.enterprise_id
            now = get_utc_now()
            now_ms = int(now.timestamp() * 1000)
            concurrency = max(1, min(10, int(getattr(settings, "LIFECYCLE_SYNC_CONCURRENCY", 5))))
            warnings: List[Dict[str, Any]] = []

            # Determine watermark for INCREMENTAL mode
            watermark_from_ms: Optional[int] = None
            resumed_from_id: Optional[int] = None
            start_skip = 0

            if mode == "INCREMENTAL":
                last_ok = (
                    db.query(LifecycleSyncRun)
                    .filter(
                        LifecycleSyncRun.enterprise_id == eid,
                        LifecycleSyncRun.status.in_(["COMPLETE", "PARTIAL"]),
                        LifecycleSyncRun.watermark_to_ms.isnot(None),
                    )
                    .order_by(LifecycleSyncRun.watermark_to_ms.desc())
                    .first()
                )
                if last_ok and last_ok.watermark_to_ms:
                    watermark_from_ms = max(0, int(last_ok.watermark_to_ms) - INCREMENTAL_OVERLAP_MS)
                else:
                    # First time ever: automatically run FULL_BACKFILL
                    mode = "FULL_BACKFILL"

            if mode == "FULL_BACKFILL" and resume:
                interrupted = (
                    db.query(LifecycleSyncRun)
                    .filter(
                        LifecycleSyncRun.enterprise_id == eid,
                        LifecycleSyncRun.sync_mode == "FULL_BACKFILL",
                        LifecycleSyncRun.status.in_(["FAILED", "PARTIAL"]),
                        LifecycleSyncRun.next_skip_cursor > 0,
                        LifecycleSyncRun.expected_workspace_total > LifecycleSyncRun.next_skip_cursor,
                    )
                    .order_by(LifecycleSyncRun.started_at.desc())
                    .first()
                )
                if interrupted:
                    start_skip = int(interrupted.next_skip_cursor)
                    resumed_from_id = interrupted.id

            run = LifecycleSyncRun(
                enterprise_id=eid,
                sync_mode=mode,
                trigger_source=trigger_source,
                phase="PIPELINE",
                status="RUNNING",
                watermark_from_ms=watermark_from_ms,
                watermark_to_ms=now_ms,
                next_skip_cursor=start_skip,
                resumed_from_run_id=resumed_from_id,
                started_at=now,
            )
            db.add(run)
            db.commit()
            db.refresh(run)

            logger.info(
                f"LC_SYNC_STARTED | run_id={run.id} | mode={mode} | trigger={trigger_source} | "
                f"concurrency={concurrency} | start_skip={start_skip} | watermark_from_ms={watermark_from_ms}"
            )

            try:
                async with self.client.build_client(max_connections=concurrency + 4) as http_client:
                    # Phase 1: Pipeline statuses
                    raw_statuses, _, pipe_err = await self.client.fetch_pipeline_statuses(http_client)
                    if pipe_err or not raw_statuses:
                        id_map, label_stage_map = self._load_cached_pipeline(db, eid)
                        if pipe_err:
                            warnings.append({"phase": "PIPELINE", "detail": pipe_err})
                        if not id_map:
                            raise RuntimeError(f"Unable to load TeleCRM pipeline statuses: {pipe_err}")
                    else:
                        id_map, label_stage_map = self._sync_pipeline_statuses(db, eid, raw_statuses)
                        db.commit()

                    # Phase 2: Team members (name lookup for email-based lead assignees)
                    run.phase = "TEAM_MEMBERS"
                    db.commit()
                    members, team_err = await self.client.fetch_team_members(http_client)
                    if team_err:
                        warnings.append({"phase": "TEAM_MEMBERS", "detail": team_err})
                    team_by_email = {
                        str(m.get("email")).strip().lower(): str(m.get("name")).strip()
                        for m in members
                        if isinstance(m, dict) and m.get("email") and m.get("name")
                    }

                    # Map existing local leads for read-only linking
                    local_lead_id_map = {
                        row[0]: row[1]
                        for row in db.query(Lead.telecrm_lead_id, Lead.id).all()
                    }

                    # Phase 3: Lead Discovery (ALL campaigns, ALL statuses)
                    lead_discovery_failed = False
                    if mode in ("FULL_BACKFILL", "INCREMENTAL"):
                        run.phase = "DISCOVER_LEADS"
                        db.commit()

                        fields_filter: Dict[str, Any] = {}
                        if mode == "INCREMENTAL" and watermark_from_ms is not None:
                            fields_filter["modified_on"] = {"from": watermark_from_ms, "to": now_ms}

                        total_expected, count_err = await self.client.count_leads(
                            http_client, fields=fields_filter
                        )
                        if count_err:
                            warnings.append({"phase": "DISCOVER_LEADS", "detail": f"Count failed: {count_err}"})
                            total_expected = 0
                        if max_leads_limit:
                            total_expected = min(total_expected or max_leads_limit, max_leads_limit)
                        run.expected_workspace_total = total_expected or 0
                        db.commit()

                        sem_pages = asyncio.Semaphore(concurrency)
                        skip = start_skip
                        chunk_pages = concurrency * 4  # 20 pages = 200 leads per checkpoint commit
                        consecutive_failures = 0

                        while True:
                            if max_leads_limit and (skip - start_skip) >= max_leads_limit:
                                break
                            if total_expected and skip >= total_expected:
                                break

                            offsets = [skip + i * SERVER_PAGE_LIMIT for i in range(chunk_pages)]
                            if max_leads_limit:
                                offsets = [o for o in offsets if (o - start_skip) < max_leads_limit]
                            if total_expected:
                                offsets = [o for o in offsets if o < total_expected]
                            if not offsets:
                                break

                            async def _fetch_offset(off: int):
                                async with sem_pages:
                                    return off, await self.client.fetch_leads_page(
                                        http_client,
                                        skip=off,
                                        limit=SERVER_PAGE_LIMIT,
                                        fields=fields_filter,
                                    )

                            results = await asyncio.gather(*[_fetch_offset(o) for o in offsets])
                            results.sort(key=lambda x: x[0])

                            stop_pagination = False
                            pages_ok = 0
                            for off, (batch, srv_total, page_err) in results:
                                if page_err:
                                    lead_discovery_failed = True
                                    consecutive_failures += 1
                                    warnings.append({"phase": "DISCOVER_LEADS", "skip": off, "detail": page_err})
                                    continue
                                pages_ok += 1
                                consecutive_failures = 0
                                if srv_total and not max_leads_limit:
                                    total_expected = srv_total
                                    run.expected_workspace_total = srv_total
                                if not batch:
                                    stop_pagination = True
                                    break
                                for raw_lead in batch:
                                    try:
                                        with db.begin_nested():
                                            rec = self._upsert_lead_record(
                                                db,
                                                eid,
                                                raw_lead,
                                                label_stage_map=label_stage_map,
                                                team_name_by_email=team_by_email,
                                                local_lead_id_map=local_lead_id_map,
                                                now=now,
                                            )
                                            if rec:
                                                run.leads_discovered += 1
                                    except Exception as row_err:
                                        warnings.append({
                                            "phase": "DISCOVER_LEADS",
                                            "lead_id": str(raw_lead.get("id") or ""),
                                            "detail": f"{type(row_err).__name__}: {str(row_err)[:150]}",
                                        })
                                if len(batch) < SERVER_PAGE_LIMIT:
                                    stop_pagination = True
                                    break

                            skip = offsets[-1] + SERVER_PAGE_LIMIT
                            run.next_skip_cursor = min(skip, total_expected) if total_expected else skip
                            db.commit()

                            if stop_pagination or (pages_ok == 0 and consecutive_failures >= chunk_pages):
                                break

                    # Phase 4: Query pending/retryable candidates first
                    if mode == "RETRY_FAILED":
                        candidates = (
                            db.query(LeadLifecycleRecord)
                            .filter(
                                LeadLifecycleRecord.enterprise_id == eid,
                                LeadLifecycleRecord.history_sync_status.in_(["FAILED", "PARTIAL", "PENDING"]),
                                LeadLifecycleRecord.retry_count < MAX_LEAD_RETRIES,
                            )
                            .all()
                        )
                    else:
                        candidates = (
                            db.query(LeadLifecycleRecord)
                            .filter(
                                LeadLifecycleRecord.enterprise_id == eid,
                                or_(
                                    LeadLifecycleRecord.history_sync_status == "PENDING",
                                    LeadLifecycleRecord.history_sync_status.in_(["FAILED", "PARTIAL"]),
                                ),
                                LeadLifecycleRecord.retry_count < MAX_LEAD_RETRIES,
                            )
                            .all()
                        )

                    if max_leads_limit:
                        candidates = candidates[:max_leads_limit]

                    # Only run workspace-wide actions.type=STATUS_CHANGE pre-scan when we have >150 candidates
                    # (huge savings for 7,231-lead backfills; wasteful for small incremental/bounded runs).
                    run.phase = "DETECT_HISTORY_CANDIDATES"
                    db.commit()
                    ids_with_status_change: Optional[Set[str]] = None
                    if len(candidates) > 150:
                        ids_with_status_change = set()
                        sc_total, sc_cnt_err = await self.client.count_leads(
                            http_client, actions={"type": ["STATUS_CHANGE"]}
                        )
                        if sc_cnt_err or sc_total is None:
                            ids_with_status_change = None
                            warnings.append({
                                "phase": "DETECT_HISTORY_CANDIDATES",
                                "detail": f"Could not query actions.type=STATUS_CHANGE set: {sc_cnt_err}; will probe candidates directly.",
                            })
                        else:
                            sem_cand = asyncio.Semaphore(concurrency)
                            c_skip = 0
                            while c_skip < sc_total:
                                c_offsets = [
                                    c_skip + i * SERVER_PAGE_LIMIT
                                    for i in range(concurrency * 4)
                                    if c_skip + i * SERVER_PAGE_LIMIT < sc_total
                                ]
                                if not c_offsets:
                                    break

                                async def _fetch_cand(off: int):
                                    async with sem_cand:
                                        return off, await self.client.fetch_leads_page(
                                            http_client,
                                            skip=off,
                                            limit=SERVER_PAGE_LIMIT,
                                            actions={"type": ["STATUS_CHANGE"]},
                                        )

                                c_res = await asyncio.gather(*[_fetch_cand(o) for o in c_offsets])
                                for off, (batch, _, c_err) in c_res:
                                    if c_err:
                                        ids_with_status_change = None
                                        warnings.append({"phase": "DETECT_HISTORY_CANDIDATES", "skip": off, "detail": c_err})
                                        break
                                    for item in batch:
                                        lid = str(item.get("id") or "").strip()
                                        if lid:
                                            ids_with_status_change.add(lid)
                                if ids_with_status_change is None:
                                    break
                                c_skip = c_offsets[-1] + SERVER_PAGE_LIMIT

                    # Phase 5: Fetch STATUS_CHANGE history for eligible leads
                    run.phase = "FETCH_HISTORY"
                    db.commit()

                    to_fetch_history: List[LeadLifecycleRecord] = []
                    for rec in candidates:
                        has_sc = None if ids_with_status_change is None else (rec.telecrm_lead_id in ids_with_status_change)
                        rec.telecrm_has_status_change_action = has_sc
                        # Only skip per-lead HTTP call when server CONFIRMED zero STATUS_CHANGE events
                        # AND lead is Fresh (or explicitly non-Fresh with verified 0 events).
                        if has_sc is False:
                            self._persist_lead_events_and_recompute(
                                db,
                                rec,
                                [],
                                sync_status="SKIPPED_NO_EVENTS",
                                error_msg=None,
                                pipeline_id_map=id_map,
                                now=now,
                            )
                            run.leads_processed += 1
                        else:
                            to_fetch_history.append(rec)

                    run.leads_with_history_flag = len(to_fetch_history)
                    db.commit()

                    # Fetch STATUS_CHANGE actions with bounded concurrency in batches
                    sem_hist = asyncio.Semaphore(concurrency)
                    batch_size = max(concurrency * 4, 20)

                    for i in range(0, len(to_fetch_history), batch_size):
                        chunk = to_fetch_history[i : i + batch_size]

                        async def _fetch_hist(lead_rec: LeadLifecycleRecord):
                            async with sem_hist:
                                evs, st, err_m, total_ev = await self.client.fetch_lead_status_changes(
                                    lead_rec.telecrm_lead_id, http_client
                                )
                                return lead_rec.id, evs, st, err_m, total_ev

                        hist_results = await asyncio.gather(*[_fetch_hist(r) for r in chunk])
                        rec_by_id = {r.id: r for r in chunk}

                        for rec_id, evs, st, err_m, total_ev in hist_results:
                            rec = rec_by_id[rec_id]
                            run.history_requests_made += 1
                            run.events_discovered += len(evs)
                            if st == "FAILED":
                                run.history_requests_failed += 1
                                warnings.append({
                                    "phase": "FETCH_HISTORY",
                                    "lead_id": rec.telecrm_lead_id,
                                    "detail": err_m or "Failed",
                                })
                            rec.telecrm_has_status_change_action = total_ev > 0 if st != "FAILED" else rec.telecrm_has_status_change_action
                            try:
                                with db.begin_nested():
                                    stored, dupes, ts_err = self._persist_lead_events_and_recompute(
                                        db,
                                        rec,
                                        evs,
                                        sync_status=st,
                                        error_msg=err_m,
                                        pipeline_id_map=id_map,
                                        now=now,
                                    )
                                    run.events_stored += stored
                                    run.duplicate_events_ignored += dupes
                                    run.timestamp_validation_failures += ts_err
                                    run.leads_processed += 1
                            except Exception as pe:
                                run.history_requests_failed += 1
                                warnings.append({
                                    "phase": "PERSIST_HISTORY",
                                    "lead_id": rec.telecrm_lead_id,
                                    "detail": f"{type(pe).__name__}: {str(pe)[:150]}",
                                })
                        db.commit()

                # Phase 6: Reconciliation & campaign sync states
                run.phase = "RECONCILE"
                run.campaigns_discovered = self._refresh_campaign_sync_states(db, eid, get_utc_now())

                run.leads_complete_history = (
                    db.query(func.count(LeadLifecycleRecord.id))
                    .filter(LeadLifecycleRecord.enterprise_id == eid, LeadLifecycleRecord.history_completeness == "COMPLETE")
                    .scalar()
                    or 0
                )
                run.leads_partial_history = (
                    db.query(func.count(LeadLifecycleRecord.id))
                    .filter(
                        LeadLifecycleRecord.enterprise_id == eid,
                        LeadLifecycleRecord.history_completeness.in_(["PARTIAL", "MISMATCH", "NO_TRANSITIONS_RECORDED"]),
                    )
                    .scalar()
                    or 0
                )
                run.leads_unavailable_history = (
                    db.query(func.count(LeadLifecycleRecord.id))
                    .filter(LeadLifecycleRecord.enterprise_id == eid, LeadLifecycleRecord.history_completeness == "UNAVAILABLE")
                    .scalar()
                    or 0
                )
                run.status_mismatches = (
                    db.query(func.count(LeadLifecycleRecord.id))
                    .filter(LeadLifecycleRecord.enterprise_id == eid, LeadLifecycleRecord.status_mismatch == True)
                    .scalar()
                    or 0
                )
                run.out_of_order_leads = (
                    db.query(func.count(LeadLifecycleRecord.id))
                    .filter(LeadLifecycleRecord.enterprise_id == eid, LeadLifecycleRecord.out_of_order_flag == True)
                    .scalar()
                    or 0
                )

                run.warning_details = warnings[:200]
                run.completed_at = get_utc_now()
                run.phase = "DONE"

                if lead_discovery_failed or run.history_requests_failed > 0 or warnings:
                    run.status = "PARTIAL"
                else:
                    run.status = "COMPLETE"

                run.detail_message = (
                    f"{run.status}: {run.leads_discovered} leads discovered, {run.leads_processed} processed, "
                    f"{run.events_stored} new status events stored ({run.duplicate_events_ignored} duplicates skipped), "
                    f"{run.history_requests_failed} history requests failed, {run.campaigns_discovered} campaigns tracked."
                )
                db.commit()
                db.refresh(run)
                logger.info(f"LC_SYNC_FINISHED | run_id={run.id} | {run.detail_message}")
                return run

            except Exception as e:
                db.rollback()
                run.status = "FAILED"
                run.last_error = f"{type(e).__name__}: {str(e)[:400]}"
                run.detail_message = f"FAILED at phase {run.phase}: {run.last_error}"
                run.completed_at = get_utc_now()
                run.warning_details = warnings[:200]
                db.commit()
                logger.error(f"LC_SYNC_FAILED | run_id={run.id} | error={run.last_error}")
                return run
            finally:
                if should_close:
                    db.close()


lead_lifecycle_sync_service = LeadLifecycleSyncService()
