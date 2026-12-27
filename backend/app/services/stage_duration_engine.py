"""
Stage Duration Calculation Engine (Pure Domain Logic).

Computes verified milestone timestamps, elapsed durations, repeated transition
cycles, and data-quality flags for a lead's chronological `STATUS_CHANGE` history.

Core Guarantees:
1. Never fabricates transition dates or uses current time as a placeholder.
2. Missing transitions always return None (never 0 as a substitute).
3. Never returns negative durations; chronological anomalies are flagged.
4. Repeated transitions are preserved and documented with first/latest occurrences
   and paired strictly within valid chronological sequences.
5. Fresh Lead date clearly distinguishes an explicit `-> Fresh` transition event
   (`STATUS_CHANGE_EVENT`) from verified creation timestamp (`LEAD_CREATED_ON`,
   used ONLY when the earliest verified status was Fresh or current status is
   Fresh with zero transitions).
6. Displays elapsed time in UTC-accurate seconds -> elapsed days (1 decimal),
   separate calendar days (IST), and human-readable duration strings.
"""
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.timezone import format_ist, to_ist_date

CLOCK_SKEW_TOLERANCE_SECONDS = 60.0

PRIMARY_STAGES = [
    ("fresh", "Fresh Leads"),
    ("pres_sched", "Presentation Scheduled"),
    ("pres_done", "Presentation Done"),
    ("fee_pending", "Fee Pending"),
    ("won", "Won"),
    ("lost", "Lost"),
]

# Required duration metrics: (field_key, label, from_status, to_status)
DURATION_SPECS = [
    ("dur_fresh_to_pres_sched_sec", "Fresh → Presentation Scheduled", "Fresh Leads", "Presentation Scheduled"),
    ("dur_fresh_to_pres_done_sec", "Fresh → Presentation Done", "Fresh Leads", "Presentation Done"),
    ("dur_pres_sched_to_done_sec", "Presentation Scheduled → Presentation Done", "Presentation Scheduled", "Presentation Done"),
    ("dur_pres_done_to_fee_pending_sec", "Presentation Done → Fee Pending", "Presentation Done", "Fee Pending"),
    ("dur_pres_sched_to_fee_pending_sec", "Presentation Scheduled → Fee Pending", "Presentation Scheduled", "Fee Pending"),
    ("dur_fee_pending_to_won_sec", "Fee Pending → Won", "Fee Pending", "Won"),
]


def ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Normalize aware or naive datetime to UTC timezone-aware datetime."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_human_duration(seconds: Optional[float]) -> Optional[str]:
    """Format elapsed seconds into concise human-readable duration."""
    if seconds is None:
        return None
    if seconds < 0:
        return None
    total_sec = int(round(seconds))
    if total_sec == 0:
        return "0 minutes"
    days, rem = divmod(total_sec, 86400)
    hours, rem = divmod(rem, 3600)
    minutes, secs = divmod(rem, 60)
    parts: List[str] = []
    if days > 0:
        parts.append(f"{days} day" if days == 1 else f"{days} days")
    if hours > 0:
        parts.append(f"{hours} hour" if hours == 1 else f"{hours} hours")
    if days == 0 and minutes > 0:
        parts.append(f"{minutes} minute" if minutes == 1 else f"{minutes} minutes")
    if not parts:
        parts.append(f"{secs} second" if secs == 1 else f"{secs} seconds")
    return ", ".join(parts)


def format_duration_payload(
    seconds: Optional[float],
    from_dt: Optional[datetime] = None,
    to_dt: Optional[datetime] = None,
    from_event_id: Optional[str] = None,
    to_event_id: Optional[str] = None,
    from_source: Optional[str] = None,
    note: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Build standardized duration representation with elapsed & calendar days."""
    if seconds is None or seconds < 0:
        return None
    f_utc = ensure_utc(from_dt)
    t_utc = ensure_utc(to_dt)
    elapsed_days = round(seconds / 86400.0, 1)
    calendar_days = None
    if f_utc and t_utc:
        calendar_days = (to_ist_date(t_utc) - to_ist_date(f_utc)).days
    human = format_human_duration(seconds)
    display = f"{elapsed_days:.1f} days ({human})" if human else f"{elapsed_days:.1f} days"
    return {
        "seconds": round(seconds, 3),
        "elapsed_days": elapsed_days,
        "calendar_days": calendar_days,
        "human_readable": human,
        "display": display,
        "from_at": f_utc.isoformat() if f_utc else None,
        "to_at": t_utc.isoformat() if t_utc else None,
        "from_event_id": from_event_id,
        "to_event_id": to_event_id,
        "from_source": from_source,
        "note": note,
    }


@dataclass
class EventPoint:
    """Minimal immutable input representing one verified status-change event."""

    event_id: Optional[str]
    previous_status: Optional[str]
    new_status: str
    previous_status_raw: Optional[str]
    new_status_raw: Optional[str]
    event_timestamp: datetime
    timestamp_verified: bool = True
    previous_status_id: Optional[int] = None
    new_status_id: Optional[int] = None
    provider_timestamp_ms: Optional[int] = None
    provider_modification_ms: Optional[int] = None
    sort_order: int = 0


@dataclass
class ComputedLifecycleMetrics:
    # Milestones
    fresh_lead_at: Optional[datetime] = None
    fresh_lead_latest_at: Optional[datetime] = None
    fresh_lead_timestamp_source: str = "UNAVAILABLE"
    fresh_lead_count: int = 0

    pres_scheduled_at: Optional[datetime] = None
    pres_scheduled_latest_at: Optional[datetime] = None
    pres_scheduled_count: int = 0

    pres_done_at: Optional[datetime] = None
    pres_done_latest_at: Optional[datetime] = None
    pres_done_count: int = 0

    fee_pending_at: Optional[datetime] = None
    fee_pending_latest_at: Optional[datetime] = None
    fee_pending_count: int = 0

    won_at: Optional[datetime] = None
    won_latest_at: Optional[datetime] = None
    won_count: int = 0

    lost_at: Optional[datetime] = None
    lost_latest_at: Optional[datetime] = None
    lost_count: int = 0

    # Durations (exact seconds)
    dur_fresh_to_pres_sched_sec: Optional[float] = None
    dur_fresh_to_pres_done_sec: Optional[float] = None
    dur_pres_sched_to_done_sec: Optional[float] = None
    dur_pres_done_to_fee_pending_sec: Optional[float] = None
    dur_pres_sched_to_fee_pending_sec: Optional[float] = None
    dur_fee_pending_to_won_sec: Optional[float] = None
    dur_created_to_won_sec: Optional[float] = None

    # Rich metadata
    milestones_json: Dict[str, Any] = field(default_factory=dict)
    duration_details_json: Dict[str, Any] = field(default_factory=dict)

    # Data quality & reconciliation
    total_status_events: int = 0
    history_completeness: str = "NOT_SYNCED"
    status_mismatch: bool = False
    mismatch_detail: Optional[str] = None
    out_of_order_flag: bool = False
    sequence_gap_flag: bool = False
    timestamp_validation_errors: int = 0
    latest_event_status_raw: Optional[str] = None
    latest_event_status_canonical: Optional[str] = None
    latest_event_at: Optional[datetime] = None
    quality_notes: List[str] = field(default_factory=list)


def _find_valid_forward_pair(
    from_occurrences: Sequence[Tuple[datetime, Optional[str], str]],
    to_occurrences: Sequence[Tuple[datetime, Optional[str], str]],
) -> Tuple[Optional[Tuple[datetime, Optional[str], str]], Optional[Tuple[datetime, Optional[str], str]], bool]:
    """
    Pair the earliest `from` occurrence with the earliest `to` occurrence at or
    after it within the same chronological lifecycle sequence.
    Returns: (from_tuple, to_tuple, has_multiple_valid_paths)
    """
    if not from_occurrences or not to_occurrences:
        return None, None, False

    valid_pairs: List[Tuple[Tuple[datetime, Optional[str], str], Tuple[datetime, Optional[str], str]]] = []
    used_to_indices = set()
    for f_occ in from_occurrences:
        f_dt = f_occ[0]
        for idx, t_occ in enumerate(to_occurrences):
            if idx in used_to_indices:
                continue
            if t_occ[0] >= f_dt:
                valid_pairs.append((f_occ, t_occ))
                used_to_indices.add(idx)
                break

    if not valid_pairs:
        return None, None, False

    first_from, first_to = valid_pairs[0]
    has_multiple = len(valid_pairs) > 1 or len(from_occurrences) > 1 or len(to_occurrences) > 1
    return first_from, first_to, has_multiple


def compute_lead_lifecycle_metrics(
    *,
    original_created_at: Optional[datetime],
    current_status_canonical: str,
    current_status_raw: Optional[str],
    history_sync_status: str,
    events: Sequence[EventPoint],
    current_stage: Optional[str] = None,
) -> ComputedLifecycleMetrics:
    """
    Compute milestone timestamps, stage durations, and completeness/data-quality
    flags purely from verified TeleCRM status-change events and lead metadata.
    """
    result = ComputedLifecycleMetrics()
    created_utc = ensure_utc(original_created_at)

    # Filter/validate timestamps and sort deterministically
    valid_events: List[EventPoint] = []
    for ev in events:
        ts = ensure_utc(ev.event_timestamp)
        if ts is None or not ev.timestamp_verified:
            result.timestamp_validation_errors += 1
            result.quality_notes.append(
                f"Event {ev.event_id or 'unknown'} has an unverified or missing timestamp."
            )
            continue
        valid_events.append(
            EventPoint(
                event_id=ev.event_id,
                previous_status=ev.previous_status,
                new_status=ev.new_status,
                previous_status_raw=ev.previous_status_raw,
                new_status_raw=ev.new_status_raw,
                event_timestamp=ts,
                timestamp_verified=ev.timestamp_verified,
                previous_status_id=ev.previous_status_id,
                new_status_id=ev.new_status_id,
                provider_timestamp_ms=ev.provider_timestamp_ms,
                provider_modification_ms=ev.provider_modification_ms,
                sort_order=ev.sort_order,
            )
        )

    valid_events.sort(
        key=lambda e: (
            e.event_timestamp,
            e.provider_timestamp_ms if e.provider_timestamp_ms is not None else 0,
            e.event_id or "",
            e.sort_order,
        )
    )

    result.total_status_events = len(valid_events)

    # Check chronological integrity and sequence continuity
    if created_utc is not None:
        for ev in valid_events:
            delta_from_created = (ev.event_timestamp - created_utc).total_seconds()
            if delta_from_created < -CLOCK_SKEW_TOLERANCE_SECONDS:
                result.out_of_order_flag = True
                result.quality_notes.append(
                    f"Event '{ev.previous_status} → {ev.new_status}' ({format_ist(ev.event_timestamp)}) "
                    f"occurred before lead creation timestamp ({format_ist(created_utc)})."
                )
            if (
                ev.provider_modification_ms is not None
                and ev.provider_timestamp_ms is not None
                and ev.provider_modification_ms < ev.provider_timestamp_ms - 60000
            ):
                result.out_of_order_flag = True
                result.quality_notes.append(
                    f"Event {ev.event_id or ''} modificationTimestamp precedes creationTimestamp."
                )

    for idx in range(1, len(valid_events)):
        prev_ev = valid_events[idx - 1]
        curr_ev = valid_events[idx]
        if curr_ev.previous_status_id is not None and prev_ev.new_status_id is not None:
            if curr_ev.previous_status_id != prev_ev.new_status_id:
                result.sequence_gap_flag = True
                result.quality_notes.append(
                    f"Status sequence gap between '{prev_ev.new_status_raw}' and '{curr_ev.previous_status_raw}' "
                    f"at {format_ist(curr_ev.event_timestamp)}."
                )
        elif curr_ev.previous_status and prev_ev.new_status and curr_ev.previous_status != prev_ev.new_status:
            result.sequence_gap_flag = True
            result.quality_notes.append(
                f"Status sequence gap between '{prev_ev.new_status}' and '{curr_ev.previous_status}' "
                f"at {format_ist(curr_ev.event_timestamp)}."
            )

    # Record latest event info & detect status mismatch against authoritative lead status
    if valid_events:
        latest_ev = valid_events[-1]
        result.latest_event_status_raw = latest_ev.new_status_raw
        result.latest_event_status_canonical = latest_ev.new_status
        result.latest_event_at = latest_ev.event_timestamp

        norm_curr = (current_status_canonical or "").strip().lower()
        norm_latest = (latest_ev.new_status or "").strip().lower()
        if norm_curr and norm_latest and norm_curr != norm_latest:
            result.status_mismatch = True
            result.mismatch_detail = (
                f"Authoritative current status is '{current_status_canonical}' "
                f"({current_status_raw or ''}), but latest verified event ended at "
                f"'{latest_ev.new_status}' ({latest_ev.new_status_raw or ''}) on "
                f"{format_ist(latest_ev.event_timestamp)}."
            )
            result.quality_notes.append(result.mismatch_detail)

    # Group occurrences for ALL statuses (never hardcode incomplete taxonomy)
    status_occurrences: Dict[str, List[Tuple[datetime, Optional[str], str]]] = {}
    for ev in valid_events:
        status_occurrences.setdefault(ev.new_status, []).append(
            (ev.event_timestamp, ev.event_id, "STATUS_CHANGE_EVENT")
        )

    # Build full milestones_json map
    milestones: Dict[str, Any] = {}
    for status_name, occs in status_occurrences.items():
        milestones[status_name] = {
            "first_at": occs[0][0].isoformat(),
            "first_at_ist": format_ist(occs[0][0]),
            "first_event_id": occs[0][1],
            "latest_at": occs[-1][0].isoformat(),
            "latest_at_ist": format_ist(occs[-1][0]),
            "latest_event_id": occs[-1][1],
            "count": len(occs),
            "source": "STATUS_CHANGE_EVENT",
            "occurrences": [
                {"at": o[0].isoformat(), "at_ist": format_ist(o[0]), "event_id": o[1]}
                for o in occs
            ],
        }

    # Special transparent handling for Fresh Lead entry timestamp:
    # TeleCRM normally does NOT emit a separate `None -> Fresh` action when a lead is created fresh.
    # Only use `original_created_at` as Fresh Lead timestamp when verified by either:
    #   (a) earliest verified STATUS_CHANGE event has previous_status == "Fresh Leads", OR
    #   (b) history sync succeeded with 0 events AND authoritative current status is "Fresh Leads".
    fresh_explicit_occs = list(status_occurrences.get("Fresh Leads", []))
    fresh_for_duration: List[Tuple[datetime, Optional[str], str]] = list(fresh_explicit_occs)

    if fresh_explicit_occs:
        result.fresh_lead_at = fresh_explicit_occs[0][0]
        result.fresh_lead_latest_at = fresh_explicit_occs[-1][0]
        result.fresh_lead_count = len(fresh_explicit_occs)
        result.fresh_lead_timestamp_source = "STATUS_CHANGE_EVENT"
        # If the earliest event left Fresh (e.g. Fresh -> Presentation Scheduled) and occurred after created_on,
        # prepend created_on as the initial cycle start for Fresh -> X durations only (explicitly sourced!).
        if (
            created_utc is not None
            and valid_events
            and valid_events[0].previous_status == "Fresh Leads"
            and created_utc <= valid_events[0].event_timestamp
            and created_utc < fresh_explicit_occs[0][0]
        ):
            fresh_for_duration.insert(0, (created_utc, None, "LEAD_CREATED_ON"))
            result.fresh_lead_at = created_utc
            result.fresh_lead_timestamp_source = "LEAD_CREATED_ON"
            result.fresh_lead_count = len(fresh_explicit_occs) + 1
    elif created_utc is not None:
        started_fresh_by_event = bool(valid_events and valid_events[0].previous_status == "Fresh Leads")
        stayed_fresh_verified = (
            len(valid_events) == 0
            and history_sync_status in ("SYNCED", "SKIPPED_NO_EVENTS")
            and (current_status_canonical == "Fresh Leads" or (current_stage or "").upper() == "FRESH")
        )
        if started_fresh_by_event or stayed_fresh_verified:
            result.fresh_lead_at = created_utc
            result.fresh_lead_latest_at = created_utc
            result.fresh_lead_timestamp_source = "LEAD_CREATED_ON"
            result.fresh_lead_count = 1
            fresh_for_duration = [(created_utc, None, "LEAD_CREATED_ON")]
            milestones["Fresh Leads"] = {
                "first_at": created_utc.isoformat(),
                "first_at_ist": format_ist(created_utc),
                "first_event_id": None,
                "latest_at": created_utc.isoformat(),
                "latest_at_ist": format_ist(created_utc),
                "latest_event_id": None,
                "count": 1,
                "source": "LEAD_CREATED_ON",
                "note": "Derived from lead creation timestamp; TeleCRM does not emit a separate initial '→ Fresh' action event.",
                "occurrences": [
                    {"at": created_utc.isoformat(), "at_ist": format_ist(created_utc), "event_id": None, "source": "LEAD_CREATED_ON"}
                ],
            }

    # Populate primary milestone columns
    def _assign_milestone(prefix: str, canonical: str):
        occs = status_occurrences.get(canonical, [])
        if occs:
            setattr(result, f"{prefix}_at", occs[0][0])
            setattr(result, f"{prefix}_latest_at", occs[-1][0])
            setattr(result, f"{prefix}_count", len(occs))

    _assign_milestone("pres_scheduled", "Presentation Scheduled")
    _assign_milestone("pres_done", "Presentation Done")
    _assign_milestone("fee_pending", "Fee Pending")
    _assign_milestone("won", "Won")
    _assign_milestone("lost", "Lost")

    result.milestones_json = milestones

    # Compute duration metrics A..F strictly from valid chronological pairs
    duration_details: Dict[str, Any] = {}
    for field_key, label, from_st, to_st in DURATION_SPECS:
        from_occs = fresh_for_duration if from_st == "Fresh Leads" else status_occurrences.get(from_st, [])
        to_occs = status_occurrences.get(to_st, [])
        f_occ, t_occ, has_multi = _find_valid_forward_pair(from_occs, to_occs)

        if f_occ and t_occ:
            secs = (t_occ[0] - f_occ[0]).total_seconds()
            if secs >= 0:
                setattr(result, field_key, secs)
                note = None
                if f_occ[2] == "LEAD_CREATED_ON":
                    note = "Start timestamp uses verified lead creation date (earliest verified stage was Fresh)."
                if has_multi:
                    cycle_note = "Multiple occurrences exist; duration reflects the first valid chronological cycle."
                    note = f"{note} {cycle_note}".strip() if note else cycle_note
                duration_details[field_key] = format_duration_payload(
                    secs,
                    from_dt=f_occ[0],
                    to_dt=t_occ[0],
                    from_event_id=f_occ[1],
                    to_event_id=t_occ[1],
                    from_source=f_occ[2],
                    note=note,
                )
            else:
                result.out_of_order_flag = True
                result.quality_notes.append(f"Rejected negative duration for '{label}'.")
        elif from_occs and to_occs:
            # Both stages exist, but no valid chronological from -> to pair (e.g. reversed order)
            result.quality_notes.append(
                f"Skipped '{label}': no chronological pair where '{from_st}' preceded '{to_st}'."
            )

    # Duration G: Complete Lead Conversion Duration (Won - Original Lead Created)
    won_occs = status_occurrences.get("Won", [])
    if created_utc is not None and won_occs:
        valid_wons = [w for w in won_occs if w[0] >= created_utc]
        if valid_wons:
            w_occ = valid_wons[0]
            secs = (w_occ[0] - created_utc).total_seconds()
            result.dur_created_to_won_sec = secs
            note = "Multiple Won transitions exist; duration uses the first valid Won event." if len(won_occs) > 1 else None
            duration_details["dur_created_to_won_sec"] = format_duration_payload(
                secs,
                from_dt=created_utc,
                to_dt=w_occ[0],
                from_event_id=None,
                to_event_id=w_occ[1],
                from_source="LEAD_CREATED_ON",
                note=note,
            )
        else:
            result.out_of_order_flag = True
            result.quality_notes.append(
                "Skipped 'Lead Created → Won': Won event timestamp precedes original Lead Created timestamp."
            )

    result.duration_details_json = duration_details

    # Classify history completeness accurately (never lie about missing history)
    if history_sync_status == "PENDING":
        result.history_completeness = "NOT_SYNCED"
    elif history_sync_status == "FAILED":
        result.history_completeness = "UNAVAILABLE"
    elif history_sync_status == "PARTIAL":
        result.history_completeness = "PARTIAL"
    elif result.status_mismatch:
        result.history_completeness = "MISMATCH"
    elif len(valid_events) == 0:
        if current_status_canonical == "Fresh Leads" or (current_stage or "").upper() == "FRESH":
            # Case 1: verified Fresh lead with no movement yet
            result.history_completeness = "COMPLETE"
        else:
            # Case 5: e.g. Retarget Lead / Won / Presentation Done imported directly without STATUS_CHANGE events
            result.history_completeness = "NO_TRANSITIONS_RECORDED"
            result.quality_notes.append(
                f"TeleCRM returned 0 STATUS_CHANGE events for current status '{current_status_canonical}'. "
                "Historical transition dates are unavailable."
            )
    elif result.sequence_gap_flag or result.out_of_order_flag or result.timestamp_validation_errors > 0:
        result.history_completeness = "PARTIAL"
    else:
        result.history_completeness = "COMPLETE"

    return result
