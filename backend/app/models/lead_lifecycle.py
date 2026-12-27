"""
Lead Lifecycle & Stage Transition Intelligence database models.

Additive, non-destructive tables designed to capture ALL accessible TeleCRM
leads across ALL campaigns and statuses without modifying existing `leads`,
`campaigns`, or `lead_status_history` invariants (e.g. ck_leads_organic_without_campaign).

Key invariants:
- Compound provider identity on `lead_lifecycle_records`: (enterprise_id, telecrm_lead_id)
- Append-only verified status transition events on `lead_lifecycle_events`
  deduplicated via `event_dedup_key` (SHA-256 of enterprise_id + telecrm_event_id
  when provided, or documented deterministic fallback tuple otherwise)
- Original UTC timestamps preserved without year-clamping
- Derived milestone dates and stage durations stored on `lead_lifecycle_records`
  solely as computed projections from verified events (recomputable at any time)
- Never stores TeleCRM tokens, passwords, or secrets
"""
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.core.timezone import get_utc_now

JsonType = JSON().with_variant(JSONB(), "postgresql")


class TelecrmPipelineStatus(Base):
    """Cached TeleCRM workspace status & stage catalog from GET /lead-stage-pipeline."""

    __tablename__ = "telecrm_pipeline_statuses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    enterprise_id = Column(String(64), nullable=False, index=True)
    telecrm_status_id = Column(Integer, nullable=False, index=True)
    label = Column(String(150), nullable=False)
    stage = Column(String(32), nullable=False, default="ACTIVE")  # FRESH, ACTIVE, WON, LOST
    canonical_status = Column(String(150), nullable=False, index=True)
    archived = Column(Boolean, nullable=False, default=False)
    last_synced_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "enterprise_id",
            "telecrm_status_id",
            name="uq_telecrm_pipeline_enterprise_status_id",
        ),
    )


class LeadLifecycleRecord(Base):
    """
    One row per unique TeleCRM lead `(enterprise_id, telecrm_lead_id)` across
    ALL campaigns, sources, and statuses.

    Includes derived milestone timestamps & elapsed-second durations computed
    exclusively by `stage_duration_engine` from verified `lead_lifecycle_events`
    (never from current time or fabricated history) to power fast indexed SQL
    sorting, filtering, aggregation, median calculations, and CSV exports.
    """

    __tablename__ = "lead_lifecycle_records"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    enterprise_id = Column(String(64), nullable=False, index=True)
    telecrm_lead_id = Column(String(64), nullable=False, index=True)
    local_lead_id = Column(
        Integer,
        ForeignKey("leads.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    # Lead profile
    name = Column(String(255), nullable=True, default="", index=True)
    email = Column(String(255), nullable=True, default="", index=True)
    phone = Column(String(64), nullable=True, default="", index=True)

    # Primary campaign association (additional associations retained in lead_lifecycle_campaigns)
    primary_campaign_key = Column(String(128), nullable=False, default="uncategorized", index=True)
    primary_campaign_name = Column(String(255), nullable=False, default="No Campaign / Unspecified", index=True)
    campaign_source_type = Column(String(40), nullable=False, default="UNSPECIFIED", index=True)
    lead_source = Column(String(100), nullable=True, default="")
    is_organic_lead = Column(Boolean, nullable=False, default=False, index=True)

    # Authoritative assignee info
    assignee_identifier = Column(String(255), nullable=True, default="", index=True)
    assignee_name = Column(String(255), nullable=True, default="Unassigned", index=True)
    sub_assignee = Column(String(255), nullable=True)

    # Authoritative current status from TeleCRM lead record
    current_status_raw = Column(String(150), nullable=True)
    current_status_canonical = Column(String(150), nullable=False, default="Unknown", index=True)
    current_stage = Column(String(32), nullable=True, index=True)  # FRESH, ACTIVE, WON, LOST

    # Authoritative provider timestamps (UTC, never year-clamped)
    original_created_at = Column(DateTime(timezone=True), nullable=True, index=True)
    provider_created_ms = Column(BigInteger, nullable=True)
    created_timestamp_source = Column(String(40), nullable=False, default="UTC_EPOCH_MS")
    modified_at = Column(DateTime(timezone=True), nullable=True, index=True)
    provider_modified_ms = Column(BigInteger, nullable=True)
    status_last_updated_at = Column(DateTime(timezone=True), nullable=True)
    provider_status_updated_ms = Column(BigInteger, nullable=True)
    telecrm_has_status_change_action = Column(Boolean, nullable=True)

    # Derived milestone timestamps (UTC) computed from verified events
    fresh_lead_at = Column(DateTime(timezone=True), nullable=True, index=True)
    fresh_lead_latest_at = Column(DateTime(timezone=True), nullable=True)
    fresh_lead_timestamp_source = Column(String(40), nullable=False, default="UNAVAILABLE")
    fresh_lead_count = Column(Integer, nullable=False, default=0)

    pres_scheduled_at = Column(DateTime(timezone=True), nullable=True, index=True)
    pres_scheduled_latest_at = Column(DateTime(timezone=True), nullable=True)
    pres_scheduled_count = Column(Integer, nullable=False, default=0)

    pres_done_at = Column(DateTime(timezone=True), nullable=True, index=True)
    pres_done_latest_at = Column(DateTime(timezone=True), nullable=True)
    pres_done_count = Column(Integer, nullable=False, default=0)

    fee_pending_at = Column(DateTime(timezone=True), nullable=True, index=True)
    fee_pending_latest_at = Column(DateTime(timezone=True), nullable=True)
    fee_pending_count = Column(Integer, nullable=False, default=0)

    won_at = Column(DateTime(timezone=True), nullable=True, index=True)
    won_latest_at = Column(DateTime(timezone=True), nullable=True)
    won_count = Column(Integer, nullable=False, default=0)

    lost_at = Column(DateTime(timezone=True), nullable=True, index=True)
    lost_latest_at = Column(DateTime(timezone=True), nullable=True)
    lost_count = Column(Integer, nullable=False, default=0)

    # Derived durations in exact elapsed seconds (NULL when unavailable or invalid; NEVER 0 as substitute)
    dur_fresh_to_pres_sched_sec = Column(Float, nullable=True, index=True)
    dur_fresh_to_pres_done_sec = Column(Float, nullable=True, index=True)
    dur_pres_sched_to_done_sec = Column(Float, nullable=True, index=True)
    dur_pres_done_to_fee_pending_sec = Column(Float, nullable=True, index=True)
    dur_pres_sched_to_fee_pending_sec = Column(Float, nullable=True, index=True)
    dur_fee_pending_to_won_sec = Column(Float, nullable=True, index=True)
    dur_created_to_won_sec = Column(Float, nullable=True, index=True)

    # Full milestone & repeated cycle metadata JSON (for tooltip/detail display)
    milestones_json = Column(JsonType, nullable=True)
    duration_details_json = Column(JsonType, nullable=True)

    # Data quality & reconciliation flags
    total_status_events = Column(Integer, nullable=False, default=0)
    history_sync_status = Column(
        String(32),
        nullable=False,
        default="PENDING",
        index=True,
    )  # PENDING, SYNCED, SKIPPED_NO_EVENTS, PARTIAL, FAILED
    history_completeness = Column(
        String(32),
        nullable=False,
        default="NOT_SYNCED",
        index=True,
    )  # COMPLETE, PARTIAL, MISMATCH, NO_TRANSITIONS_RECORDED, UNAVAILABLE, NOT_SYNCED
    status_mismatch = Column(Boolean, nullable=False, default=False, index=True)
    mismatch_detail = Column(Text, nullable=True)
    out_of_order_flag = Column(Boolean, nullable=False, default=False, index=True)
    sequence_gap_flag = Column(Boolean, nullable=False, default=False)
    timestamp_validation_errors = Column(Integer, nullable=False, default=0)
    latest_event_status_raw = Column(String(150), nullable=True)
    latest_event_status_canonical = Column(String(150), nullable=True)
    latest_event_at = Column(DateTime(timezone=True), nullable=True)
    quality_notes = Column(JsonType, nullable=True)

    # Sync state & retry tracking
    last_lead_synced_at = Column(DateTime(timezone=True), nullable=True)
    last_history_synced_at = Column(DateTime(timezone=True), nullable=True, index=True)
    history_error = Column(Text, nullable=True)
    retry_count = Column(Integer, nullable=False, default=0)
    next_retry_at = Column(DateTime(timezone=True), nullable=True)
    is_missing_from_source = Column(Boolean, nullable=False, default=False)

    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=get_utc_now,
        onupdate=get_utc_now,
        nullable=False,
    )

    campaigns = relationship(
        "LeadLifecycleCampaign",
        back_populates="lifecycle_lead",
        cascade="all, delete-orphan",
    )
    events = relationship(
        "LeadLifecycleEvent",
        back_populates="lifecycle_lead",
        cascade="all, delete-orphan",
        order_by="LeadLifecycleEvent.event_timestamp.asc(), LeadLifecycleEvent.id.asc()",
    )

    __table_args__ = (
        UniqueConstraint(
            "enterprise_id",
            "telecrm_lead_id",
            name="uq_lifecycle_record_enterprise_lead",
        ),
        Index("ix_lifecycle_campaign_created", "primary_campaign_key", "original_created_at"),
        Index("ix_lifecycle_campaign_status", "primary_campaign_key", "current_status_canonical"),
        Index("ix_lifecycle_assignee_status", "assignee_identifier", "current_status_canonical"),
        Index("ix_lifecycle_completeness_sync", "history_completeness", "history_sync_status"),
        Index("ix_lifecycle_enterprise_modified", "enterprise_id", "provider_modified_ms"),
        CheckConstraint(
            "dur_fresh_to_pres_sched_sec IS NULL OR dur_fresh_to_pres_sched_sec >= 0",
            name="ck_lifecycle_dur_fresh_sched_nonneg",
        ),
        CheckConstraint(
            "dur_fresh_to_pres_done_sec IS NULL OR dur_fresh_to_pres_done_sec >= 0",
            name="ck_lifecycle_dur_fresh_done_nonneg",
        ),
        CheckConstraint(
            "dur_pres_sched_to_done_sec IS NULL OR dur_pres_sched_to_done_sec >= 0",
            name="ck_lifecycle_dur_sched_done_nonneg",
        ),
        CheckConstraint(
            "dur_pres_done_to_fee_pending_sec IS NULL OR dur_pres_done_to_fee_pending_sec >= 0",
            name="ck_lifecycle_dur_done_fee_nonneg",
        ),
        CheckConstraint(
            "dur_pres_sched_to_fee_pending_sec IS NULL OR dur_pres_sched_to_fee_pending_sec >= 0",
            name="ck_lifecycle_dur_sched_fee_nonneg",
        ),
        CheckConstraint(
            "dur_fee_pending_to_won_sec IS NULL OR dur_fee_pending_to_won_sec >= 0",
            name="ck_lifecycle_dur_fee_won_nonneg",
        ),
        CheckConstraint(
            "dur_created_to_won_sec IS NULL OR dur_created_to_won_sec >= 0",
            name="ck_lifecycle_dur_created_won_nonneg",
        ),
    )


class LeadLifecycleCampaign(Base):
    """
    Preserves multi-campaign relationships if a lead belongs to or moves across
    more than one campaign over its lifecycle.
    """

    __tablename__ = "lead_lifecycle_campaigns"

    id = Column(Integer, primary_key=True, autoincrement=True)
    lifecycle_lead_id = Column(
        Integer,
        ForeignKey("lead_lifecycle_records.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    campaign_key = Column(String(128), nullable=False, index=True)
    campaign_name = Column(String(255), nullable=False)
    platform = Column(String(64), nullable=True)
    source = Column(String(100), nullable=True)
    is_primary = Column(Boolean, nullable=False, default=True)
    first_seen_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    last_seen_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    lifecycle_lead = relationship("LeadLifecycleRecord", back_populates="campaigns")

    __table_args__ = (
        UniqueConstraint(
            "lifecycle_lead_id",
            "campaign_key",
            name="uq_lifecycle_lead_campaign_pair",
        ),
    )


class LeadLifecycleEvent(Base):
    """
    Append-only historical status transition events retrieved from TeleCRM's
    authorized action search endpoint (`POST /lead/{leadId}/action/search`).

    Repeated transitions and backward transitions are preserved verbatim;
    never collapsed or overwritten.
    """

    __tablename__ = "lead_lifecycle_events"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    enterprise_id = Column(String(64), nullable=False, index=True)
    lifecycle_lead_id = Column(
        Integer,
        ForeignKey("lead_lifecycle_records.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    telecrm_lead_id = Column(String(64), nullable=False, index=True)
    campaign_key = Column(String(128), nullable=True, index=True)

    # Provider event identity & deterministic idempotency key
    telecrm_event_id = Column(String(128), nullable=True, index=True)
    event_dedup_key = Column(String(64), unique=True, nullable=False, index=True)
    event_category = Column(String(40), nullable=False, default="STATUS_CHANGE", index=True)

    # Transition payload
    previous_status_id = Column(Integer, nullable=True)
    previous_status_raw = Column(String(150), nullable=True)
    previous_status = Column(String(150), nullable=True, index=True)
    new_status_id = Column(Integer, nullable=True)
    new_status_raw = Column(String(150), nullable=True)
    new_status = Column(String(150), nullable=False, index=True)

    # Exact timestamps (UTC)
    event_timestamp = Column(DateTime(timezone=True), nullable=False, index=True)
    provider_timestamp_ms = Column(BigInteger, nullable=True)
    provider_modification_ms = Column(BigInteger, nullable=True)
    source_timezone = Column(String(40), nullable=False, default="UTC_EPOCH_MS")
    timestamp_verified = Column(Boolean, nullable=False, default=True)

    # Actor info (TeleCRM action.employeeid is a Firebase UID; actor_name stays NULL unless verified)
    actor_id = Column(String(128), nullable=True, index=True)
    actor_name = Column(String(255), nullable=True)

    # Extra provider status-change metadata (non-PII, non-secret)
    from_reason_id = Column(Integer, nullable=True)
    to_reason_id = Column(Integer, nullable=True)
    is_bulk_edit = Column(Boolean, nullable=False, default=False)
    batch_id = Column(String(128), nullable=True)
    telecrm_campaign_id = Column(String(128), nullable=True)
    event_source = Column(String(48), nullable=False, default="TELECRM_ACTION_SEARCH")
    sanitized_metadata = Column(JsonType, nullable=True)
    synchronized_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    lifecycle_lead = relationship("LeadLifecycleRecord", back_populates="events")

    __table_args__ = (
        Index("ix_lc_events_lead_ts", "lifecycle_lead_id", "event_timestamp"),
        Index("ix_lc_events_campaign_ts", "campaign_key", "event_timestamp"),
        Index("ix_lc_events_status_ts", "new_status", "event_timestamp"),
        Index("ix_lc_events_enterprise_event", "enterprise_id", "telecrm_event_id"),
    )


class LifecycleSyncRun(Base):
    """Audit & checkpoint log for all-campaign historical lifecycle backfills and incremental syncs."""

    __tablename__ = "lifecycle_sync_runs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    enterprise_id = Column(String(64), nullable=False, index=True)
    sync_mode = Column(String(32), nullable=False, default="INCREMENTAL")  # FULL_BACKFILL, INCREMENTAL, RETRY_FAILED, SINGLE_LEAD
    trigger_source = Column(String(32), nullable=False, default="MANUAL")  # MANUAL, SCHEDULED, CLI
    phase = Column(String(32), nullable=False, default="INITIALIZING")
    status = Column(String(24), nullable=False, default="RUNNING", index=True)  # RUNNING, COMPLETE, PARTIAL, FAILED

    # Resumable pagination & incremental watermark checkpoints
    watermark_from_ms = Column(BigInteger, nullable=True)
    watermark_to_ms = Column(BigInteger, nullable=True)
    next_skip_cursor = Column(Integer, nullable=False, default=0)
    expected_workspace_total = Column(Integer, nullable=False, default=0)
    resumed_from_run_id = Column(
        Integer,
        ForeignKey("lifecycle_sync_runs.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Counters
    campaigns_discovered = Column(Integer, nullable=False, default=0)
    leads_discovered = Column(Integer, nullable=False, default=0)
    leads_processed = Column(Integer, nullable=False, default=0)
    leads_with_history_flag = Column(Integer, nullable=False, default=0)
    history_requests_made = Column(Integer, nullable=False, default=0)
    history_requests_failed = Column(Integer, nullable=False, default=0)
    events_discovered = Column(Integer, nullable=False, default=0)
    events_stored = Column(Integer, nullable=False, default=0)
    duplicate_events_ignored = Column(Integer, nullable=False, default=0)
    timestamp_validation_failures = Column(Integer, nullable=False, default=0)
    status_mismatches = Column(Integer, nullable=False, default=0)
    out_of_order_leads = Column(Integer, nullable=False, default=0)
    leads_complete_history = Column(Integer, nullable=False, default=0)
    leads_partial_history = Column(Integer, nullable=False, default=0)
    leads_unavailable_history = Column(Integer, nullable=False, default=0)

    last_error = Column(Text, nullable=True)
    detail_message = Column(Text, nullable=True)
    warning_details = Column(JsonType, nullable=True)

    started_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)


class LifecycleCampaignSyncState(Base):
    """Per-campaign backfill and activity synchronization tracking."""

    __tablename__ = "lifecycle_campaign_sync_state"

    id = Column(Integer, primary_key=True, autoincrement=True)
    enterprise_id = Column(String(64), nullable=False, index=True)
    campaign_key = Column(String(128), nullable=False, index=True)
    campaign_name = Column(String(255), nullable=False)
    platform = Column(String(64), nullable=True)
    source_type = Column(String(40), nullable=False, default="UNSPECIFIED")
    sync_status = Column(String(24), nullable=False, default="PENDING")  # PENDING, SYNCED, PARTIAL, FAILED
    backfill_started_at = Column(DateTime(timezone=True), nullable=True)
    backfill_completed_at = Column(DateTime(timezone=True), nullable=True)
    last_successful_activity_sync_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(Text, nullable=True)
    leads_total = Column(Integer, nullable=False, default=0)
    leads_processed = Column(Integer, nullable=False, default=0)
    leads_with_events = Column(Integer, nullable=False, default=0)
    leads_complete = Column(Integer, nullable=False, default=0)
    leads_partial = Column(Integer, nullable=False, default=0)
    leads_unavailable = Column(Integer, nullable=False, default=0)
    events_stored = Column(Integer, nullable=False, default=0)
    records_skipped = Column(Integer, nullable=False, default=0)
    updated_at = Column(
        DateTime(timezone=True),
        default=get_utc_now,
        onupdate=get_utc_now,
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint(
            "enterprise_id",
            "campaign_key",
            name="uq_lc_campaign_sync_state_ent_key",
        ),
    )
