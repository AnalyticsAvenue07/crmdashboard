"""Add Lead Summary lifecycle intelligence tables.

Revision ID: e8f9a0b1c2d3
Revises: d7e8f9a0b1c2
Create Date: 2026-12-27 13:00:00+00:00

Non-destructive, strictly additive migration:
- Creates `telecrm_pipeline_statuses`
- Creates `lead_lifecycle_records`
- Creates `lead_lifecycle_campaigns`
- Creates `lead_lifecycle_events`
- Creates `lifecycle_sync_runs`
- Creates `lifecycle_campaign_sync_state`
- Leaves all existing CRM, Organic, Communication, and RBAC tables untouched.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "e8f9a0b1c2d3"
down_revision: Union[str, None] = "d7e8f9a0b1c2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _json_type():
    return sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing = set(inspector.get_table_names())
    json_type = _json_type()

    if "telecrm_pipeline_statuses" not in existing:
        op.create_table(
            "telecrm_pipeline_statuses",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("enterprise_id", sa.String(length=64), nullable=False),
            sa.Column("telecrm_status_id", sa.Integer(), nullable=False),
            sa.Column("label", sa.String(length=150), nullable=False),
            sa.Column("stage", sa.String(length=32), nullable=False, server_default=sa.text("'ACTIVE'")),
            sa.Column("canonical_status", sa.String(length=150), nullable=False),
            sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "enterprise_id",
                "telecrm_status_id",
                name="uq_telecrm_pipeline_enterprise_status_id",
            ),
        )
        op.create_index("ix_telecrm_pipeline_statuses_enterprise_id", "telecrm_pipeline_statuses", ["enterprise_id"])
        op.create_index("ix_telecrm_pipeline_statuses_telecrm_status_id", "telecrm_pipeline_statuses", ["telecrm_status_id"])
        op.create_index("ix_telecrm_pipeline_statuses_canonical_status", "telecrm_pipeline_statuses", ["canonical_status"])

    if "lead_lifecycle_records" not in existing:
        op.create_table(
            "lead_lifecycle_records",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("enterprise_id", sa.String(length=64), nullable=False),
            sa.Column("telecrm_lead_id", sa.String(length=64), nullable=False),
            sa.Column("local_lead_id", sa.Integer(), nullable=True),
            sa.Column("name", sa.String(length=255), nullable=True),
            sa.Column("email", sa.String(length=255), nullable=True),
            sa.Column("phone", sa.String(length=64), nullable=True),
            sa.Column("primary_campaign_key", sa.String(length=128), nullable=False, server_default=sa.text("'uncategorized'")),
            sa.Column("primary_campaign_name", sa.String(length=255), nullable=False, server_default=sa.text("'No Campaign / Unspecified'")),
            sa.Column("campaign_source_type", sa.String(length=40), nullable=False, server_default=sa.text("'UNSPECIFIED'")),
            sa.Column("lead_source", sa.String(length=100), nullable=True),
            sa.Column("is_organic_lead", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("assignee_identifier", sa.String(length=255), nullable=True),
            sa.Column("assignee_name", sa.String(length=255), nullable=True),
            sa.Column("sub_assignee", sa.String(length=255), nullable=True),
            sa.Column("current_status_raw", sa.String(length=150), nullable=True),
            sa.Column("current_status_canonical", sa.String(length=150), nullable=False, server_default=sa.text("'Unknown'")),
            sa.Column("current_stage", sa.String(length=32), nullable=True),
            sa.Column("original_created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("provider_created_ms", sa.BigInteger(), nullable=True),
            sa.Column("created_timestamp_source", sa.String(length=40), nullable=False, server_default=sa.text("'UTC_EPOCH_MS'")),
            sa.Column("modified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("provider_modified_ms", sa.BigInteger(), nullable=True),
            sa.Column("status_last_updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("provider_status_updated_ms", sa.BigInteger(), nullable=True),
            sa.Column("telecrm_has_status_change_action", sa.Boolean(), nullable=True),
            sa.Column("fresh_lead_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("fresh_lead_latest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("fresh_lead_timestamp_source", sa.String(length=40), nullable=False, server_default=sa.text("'UNAVAILABLE'")),
            sa.Column("fresh_lead_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("pres_scheduled_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("pres_scheduled_latest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("pres_scheduled_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("pres_done_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("pres_done_latest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("pres_done_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("fee_pending_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("fee_pending_latest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("fee_pending_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("won_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("won_latest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("won_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("lost_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("lost_latest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("lost_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("dur_fresh_to_pres_sched_sec", sa.Float(), nullable=True),
            sa.Column("dur_fresh_to_pres_done_sec", sa.Float(), nullable=True),
            sa.Column("dur_pres_sched_to_done_sec", sa.Float(), nullable=True),
            sa.Column("dur_pres_done_to_fee_pending_sec", sa.Float(), nullable=True),
            sa.Column("dur_pres_sched_to_fee_pending_sec", sa.Float(), nullable=True),
            sa.Column("dur_fee_pending_to_won_sec", sa.Float(), nullable=True),
            sa.Column("dur_created_to_won_sec", sa.Float(), nullable=True),
            sa.Column("milestones_json", json_type, nullable=True),
            sa.Column("duration_details_json", json_type, nullable=True),
            sa.Column("total_status_events", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("history_sync_status", sa.String(length=32), nullable=False, server_default=sa.text("'PENDING'")),
            sa.Column("history_completeness", sa.String(length=32), nullable=False, server_default=sa.text("'NOT_SYNCED'")),
            sa.Column("status_mismatch", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("mismatch_detail", sa.Text(), nullable=True),
            sa.Column("out_of_order_flag", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("sequence_gap_flag", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("timestamp_validation_errors", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("latest_event_status_raw", sa.String(length=150), nullable=True),
            sa.Column("latest_event_status_canonical", sa.String(length=150), nullable=True),
            sa.Column("latest_event_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("quality_notes", json_type, nullable=True),
            sa.Column("last_lead_synced_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_history_synced_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("history_error", sa.Text(), nullable=True),
            sa.Column("retry_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("is_missing_from_source", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["local_lead_id"], ["leads.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("enterprise_id", "telecrm_lead_id", name="uq_lifecycle_record_enterprise_lead"),
            sa.CheckConstraint("dur_fresh_to_pres_sched_sec IS NULL OR dur_fresh_to_pres_sched_sec >= 0", name="ck_lifecycle_dur_fresh_sched_nonneg"),
            sa.CheckConstraint("dur_fresh_to_pres_done_sec IS NULL OR dur_fresh_to_pres_done_sec >= 0", name="ck_lifecycle_dur_fresh_done_nonneg"),
            sa.CheckConstraint("dur_pres_sched_to_done_sec IS NULL OR dur_pres_sched_to_done_sec >= 0", name="ck_lifecycle_dur_sched_done_nonneg"),
            sa.CheckConstraint("dur_pres_done_to_fee_pending_sec IS NULL OR dur_pres_done_to_fee_pending_sec >= 0", name="ck_lifecycle_dur_done_fee_nonneg"),
            sa.CheckConstraint("dur_pres_sched_to_fee_pending_sec IS NULL OR dur_pres_sched_to_fee_pending_sec >= 0", name="ck_lifecycle_dur_sched_fee_nonneg"),
            sa.CheckConstraint("dur_fee_pending_to_won_sec IS NULL OR dur_fee_pending_to_won_sec >= 0", name="ck_lifecycle_dur_fee_won_nonneg"),
            sa.CheckConstraint("dur_created_to_won_sec IS NULL OR dur_created_to_won_sec >= 0", name="ck_lifecycle_dur_created_won_nonneg"),
        )
        for col in [
            "id", "enterprise_id", "telecrm_lead_id", "local_lead_id", "name", "email", "phone",
            "primary_campaign_key", "primary_campaign_name", "campaign_source_type", "is_organic_lead",
            "assignee_identifier", "assignee_name", "current_status_canonical", "current_stage",
            "original_created_at", "modified_at", "fresh_lead_at", "pres_scheduled_at", "pres_done_at",
            "fee_pending_at", "won_at", "lost_at", "dur_fresh_to_pres_sched_sec", "dur_fresh_to_pres_done_sec",
            "dur_pres_sched_to_done_sec", "dur_pres_done_to_fee_pending_sec", "dur_pres_sched_to_fee_pending_sec",
            "dur_fee_pending_to_won_sec", "dur_created_to_won_sec", "history_sync_status",
            "history_completeness", "status_mismatch", "out_of_order_flag", "last_history_synced_at",
        ]:
            op.create_index(f"ix_lead_lifecycle_records_{col}", "lead_lifecycle_records", [col])
        op.create_index("ix_lifecycle_campaign_created", "lead_lifecycle_records", ["primary_campaign_key", "original_created_at"])
        op.create_index("ix_lifecycle_campaign_status", "lead_lifecycle_records", ["primary_campaign_key", "current_status_canonical"])
        op.create_index("ix_lifecycle_assignee_status", "lead_lifecycle_records", ["assignee_identifier", "current_status_canonical"])
        op.create_index("ix_lifecycle_completeness_sync", "lead_lifecycle_records", ["history_completeness", "history_sync_status"])
        op.create_index("ix_lifecycle_enterprise_modified", "lead_lifecycle_records", ["enterprise_id", "provider_modified_ms"])

    if "lead_lifecycle_campaigns" not in existing:
        op.create_table(
            "lead_lifecycle_campaigns",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("lifecycle_lead_id", sa.Integer(), nullable=False),
            sa.Column("campaign_key", sa.String(length=128), nullable=False),
            sa.Column("campaign_name", sa.String(length=255), nullable=False),
            sa.Column("platform", sa.String(length=64), nullable=True),
            sa.Column("source", sa.String(length=100), nullable=True),
            sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["lifecycle_lead_id"], ["lead_lifecycle_records.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("lifecycle_lead_id", "campaign_key", name="uq_lifecycle_lead_campaign_pair"),
        )
        op.create_index("ix_lead_lifecycle_campaigns_lifecycle_lead_id", "lead_lifecycle_campaigns", ["lifecycle_lead_id"])
        op.create_index("ix_lead_lifecycle_campaigns_campaign_key", "lead_lifecycle_campaigns", ["campaign_key"])

    if "lead_lifecycle_events" not in existing:
        op.create_table(
            "lead_lifecycle_events",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("enterprise_id", sa.String(length=64), nullable=False),
            sa.Column("lifecycle_lead_id", sa.Integer(), nullable=False),
            sa.Column("telecrm_lead_id", sa.String(length=64), nullable=False),
            sa.Column("campaign_key", sa.String(length=128), nullable=True),
            sa.Column("telecrm_event_id", sa.String(length=128), nullable=True),
            sa.Column("event_dedup_key", sa.String(length=64), nullable=False),
            sa.Column("event_category", sa.String(length=40), nullable=False, server_default=sa.text("'STATUS_CHANGE'")),
            sa.Column("previous_status_id", sa.Integer(), nullable=True),
            sa.Column("previous_status_raw", sa.String(length=150), nullable=True),
            sa.Column("previous_status", sa.String(length=150), nullable=True),
            sa.Column("new_status_id", sa.Integer(), nullable=True),
            sa.Column("new_status_raw", sa.String(length=150), nullable=True),
            sa.Column("new_status", sa.String(length=150), nullable=False),
            sa.Column("event_timestamp", sa.DateTime(timezone=True), nullable=False),
            sa.Column("provider_timestamp_ms", sa.BigInteger(), nullable=True),
            sa.Column("provider_modification_ms", sa.BigInteger(), nullable=True),
            sa.Column("source_timezone", sa.String(length=40), nullable=False, server_default=sa.text("'UTC_EPOCH_MS'")),
            sa.Column("timestamp_verified", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("actor_id", sa.String(length=128), nullable=True),
            sa.Column("actor_name", sa.String(length=255), nullable=True),
            sa.Column("from_reason_id", sa.Integer(), nullable=True),
            sa.Column("to_reason_id", sa.Integer(), nullable=True),
            sa.Column("is_bulk_edit", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("batch_id", sa.String(length=128), nullable=True),
            sa.Column("telecrm_campaign_id", sa.String(length=128), nullable=True),
            sa.Column("event_source", sa.String(length=48), nullable=False, server_default=sa.text("'TELECRM_ACTION_SEARCH'")),
            sa.Column("sanitized_metadata", json_type, nullable=True),
            sa.Column("synchronized_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["lifecycle_lead_id"], ["lead_lifecycle_records.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_lead_lifecycle_events_id", "lead_lifecycle_events", ["id"])
        op.create_index("ix_lead_lifecycle_events_enterprise_id", "lead_lifecycle_events", ["enterprise_id"])
        op.create_index("ix_lead_lifecycle_events_lifecycle_lead_id", "lead_lifecycle_events", ["lifecycle_lead_id"])
        op.create_index("ix_lead_lifecycle_events_telecrm_lead_id", "lead_lifecycle_events", ["telecrm_lead_id"])
        op.create_index("ix_lead_lifecycle_events_campaign_key", "lead_lifecycle_events", ["campaign_key"])
        op.create_index("ix_lead_lifecycle_events_telecrm_event_id", "lead_lifecycle_events", ["telecrm_event_id"])
        op.create_index("ix_lead_lifecycle_events_event_dedup_key", "lead_lifecycle_events", ["event_dedup_key"], unique=True)
        op.create_index("ix_lead_lifecycle_events_event_category", "lead_lifecycle_events", ["event_category"])
        op.create_index("ix_lead_lifecycle_events_previous_status", "lead_lifecycle_events", ["previous_status"])
        op.create_index("ix_lead_lifecycle_events_new_status", "lead_lifecycle_events", ["new_status"])
        op.create_index("ix_lead_lifecycle_events_event_timestamp", "lead_lifecycle_events", ["event_timestamp"])
        op.create_index("ix_lead_lifecycle_events_actor_id", "lead_lifecycle_events", ["actor_id"])
        op.create_index("ix_lc_events_lead_ts", "lead_lifecycle_events", ["lifecycle_lead_id", "event_timestamp"])
        op.create_index("ix_lc_events_campaign_ts", "lead_lifecycle_events", ["campaign_key", "event_timestamp"])
        op.create_index("ix_lc_events_status_ts", "lead_lifecycle_events", ["new_status", "event_timestamp"])
        op.create_index("ix_lc_events_enterprise_event", "lead_lifecycle_events", ["enterprise_id", "telecrm_event_id"])

    if "lifecycle_sync_runs" not in existing:
        op.create_table(
            "lifecycle_sync_runs",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("enterprise_id", sa.String(length=64), nullable=False),
            sa.Column("sync_mode", sa.String(length=32), nullable=False, server_default=sa.text("'INCREMENTAL'")),
            sa.Column("trigger_source", sa.String(length=32), nullable=False, server_default=sa.text("'MANUAL'")),
            sa.Column("phase", sa.String(length=32), nullable=False, server_default=sa.text("'INITIALIZING'")),
            sa.Column("status", sa.String(length=24), nullable=False, server_default=sa.text("'RUNNING'")),
            sa.Column("watermark_from_ms", sa.BigInteger(), nullable=True),
            sa.Column("watermark_to_ms", sa.BigInteger(), nullable=True),
            sa.Column("next_skip_cursor", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("expected_workspace_total", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("resumed_from_run_id", sa.Integer(), nullable=True),
            sa.Column("campaigns_discovered", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_discovered", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_processed", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_with_history_flag", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("history_requests_made", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("history_requests_failed", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("events_discovered", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("events_stored", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("duplicate_events_ignored", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("timestamp_validation_failures", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("status_mismatches", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("out_of_order_leads", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_complete_history", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_partial_history", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_unavailable_history", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("detail_message", sa.Text(), nullable=True),
            sa.Column("warning_details", json_type, nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["resumed_from_run_id"], ["lifecycle_sync_runs.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_lifecycle_sync_runs_id", "lifecycle_sync_runs", ["id"])
        op.create_index("ix_lifecycle_sync_runs_enterprise_id", "lifecycle_sync_runs", ["enterprise_id"])
        op.create_index("ix_lifecycle_sync_runs_status", "lifecycle_sync_runs", ["status"])

    if "lifecycle_campaign_sync_state" not in existing:
        op.create_table(
            "lifecycle_campaign_sync_state",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("enterprise_id", sa.String(length=64), nullable=False),
            sa.Column("campaign_key", sa.String(length=128), nullable=False),
            sa.Column("campaign_name", sa.String(length=255), nullable=False),
            sa.Column("platform", sa.String(length=64), nullable=True),
            sa.Column("source_type", sa.String(length=40), nullable=False, server_default=sa.text("'UNSPECIFIED'")),
            sa.Column("sync_status", sa.String(length=24), nullable=False, server_default=sa.text("'PENDING'")),
            sa.Column("backfill_started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("backfill_completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_successful_activity_sync_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("leads_total", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_processed", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_with_events", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_complete", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_partial", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("leads_unavailable", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("events_stored", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("records_skipped", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("enterprise_id", "campaign_key", name="uq_lc_campaign_sync_state_ent_key"),
        )
        op.create_index("ix_lifecycle_campaign_sync_state_enterprise_id", "lifecycle_campaign_sync_state", ["enterprise_id"])
        op.create_index("ix_lifecycle_campaign_sync_state_campaign_key", "lifecycle_campaign_sync_state", ["campaign_key"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing = set(inspector.get_table_names())

    for table in [
        "lifecycle_campaign_sync_state",
        "lifecycle_sync_runs",
        "lead_lifecycle_events",
        "lead_lifecycle_campaigns",
        "lead_lifecycle_records",
        "telecrm_pipeline_statuses",
    ]:
        if table in existing:
            op.drop_table(table)
