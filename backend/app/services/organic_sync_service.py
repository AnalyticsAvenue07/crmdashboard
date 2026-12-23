import asyncio
from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import get_utc_now, to_ist, to_ist_date, get_ist_now
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.organic_sync_run import OrganicSyncRun
from app.services.status_service import status_service, compute_event_hash
from app.services.telecrm_client import TeleCRMClient
from app.services.telecrm_sync_service import get_or_create_assignee, normalize_campaign_timestamp

logger = logging.getLogger("telecrm_analytics.organic_sync")

_organic_sync_lock = asyncio.Lock()

class OrganicSyncService:
    def __init__(self):
        self.client = TeleCRMClient()
        self.target_campaign_name = settings.TARGET_CAMPAIGN_NAME

    async def run_organic_sync(
        self,
        full_historical: bool = False,
        db: Optional[Session] = None
    ) -> OrganicSyncRun:
        """
        Executes an independent synchronization run for Organic Leads.
        Paginates through ALL TeleCRM leads where organic_lead == Yes/True.
        Idempotent, safe, enforces ck_leads_organic_without_campaign, and guarantees
        accurate counters, conflict quarantine, and status transitions.
        """
        if _organic_sync_lock.locked():
            logger.warning("ORGANIC_SYNC_SKIPPED | reason=another_organic_sync_is_already_running")
            s_db = db or SessionLocal()
            try:
                running_run = (
                    s_db.query(OrganicSyncRun)
                    .filter(OrganicSyncRun.status == "RUNNING")
                    .order_by(OrganicSyncRun.started_at.desc())
                    .first()
                )
                return running_run or OrganicSyncRun(status="RUNNING")
            finally:
                if db is None:
                    s_db.close()

        async with _organic_sync_lock:
            should_close = False
            if db is None:
                db = SessionLocal()
                should_close = True
            started_at = get_utc_now()
            sync_run = OrganicSyncRun(
                started_at=started_at,
                status="RUNNING",
                records_fetched=0,
                unique_records=0,
                records_inserted=0,
                records_updated=0,
                records_missing=0,
                duplicate_records=0,
                organic_detected=0,
                organic_conflicts=0,
                organic_inserted=0,
                organic_updated=0,
                organic_skipped=0,
                organic_failed=0,
                warning_details=[],
                telecrm_total_count=0,
                sync_status_detail="Organic sync in progress"
            )
            db.add(sync_run)
            db.commit()
            db.refresh(sync_run)

            logger.info(f"ORGANIC_SYNC_STARTED | run_id={sync_run.id}")

            try:
                # 1. Fetch all qualifying organic leads from TeleCRM with full pagination
                fetched_organic_leads: List[Dict[str, Any]] = []
                seen_ids: set = set()
                duplicate_count = 0

                async for batch in self.client.fetch_organic_leads():
                    for lead in batch:
                        lid = str(lead.get("id") or lead.get("_id") or "").strip()
                        if not lid:
                            continue
                        if lid in seen_ids:
                            duplicate_count += 1
                        else:
                            seen_ids.add(lid)
                        fetched_organic_leads.append(lead)

                fetch_failed = bool(getattr(self.client, "last_fetch_failed", False))
                unique_fetched_count = len(seen_ids)
                sync_run.records_fetched = len(fetched_organic_leads)
                sync_run.unique_records = unique_fetched_count
                sync_run.duplicate_records = duplicate_count
                sync_run.organic_detected = unique_fetched_count
                sync_run.telecrm_total_count = getattr(self.client, "organic_total_count", 0) or unique_fetched_count

                logger.info(
                    f"ORGANIC_LEADS_FETCHED | total={len(fetched_organic_leads)} | "
                    f"unique={unique_fetched_count} | duplicates={duplicate_count} | "
                    f"fetch_failed={fetch_failed}"
                )

                synced_telecrm_ids: set = set()
                warning_list: List[Dict[str, Any]] = []
                organic_conflicts = 0
                organic_inserted = 0
                organic_updated = 0
                organic_skipped = 0
                organic_failed = 0

                # 2. Ingest or update unique organic leads in the shared leads table
                for raw_lead in fetched_organic_leads:
                    telecrm_id = str(raw_lead.get("id") or raw_lead.get("_id") or "").strip()
                    if not telecrm_id:
                        continue

                    # Deduplicate within the same run so duplicate IDs are not inserted/updated twice
                    if telecrm_id in synced_telecrm_ids:
                        continue
                    synced_telecrm_ids.add(telecrm_id)

                    fields = raw_lead.get("fields", {})
                    if not isinstance(fields, dict):
                        fields = {}

                    # Inspect raw organic value
                    is_org, raw_organic_val = self.client.is_organic_lead(raw_lead)
                    if not is_org:
                        organic_skipped += 1
                        continue

                    # Check if raw payload carries conflicting Facebook campaign metadata
                    fb_info = self.client.extract_facebook_campaign(raw_lead)
                    if fb_info:
                        warn_item = {
                            "lead_id": telecrm_id,
                            "type": "CLASSIFICATION_CONFLICT",
                            "detail": (
                                f"DATA CONFLICT: Organic lead {telecrm_id} also contains Facebook campaign "
                                f"'{fb_info.get('campaign_name')}'. Quarantining to preserve classification integrity."
                            ),
                        }
                        logger.warning(warn_item["detail"])
                        warning_list.append(warn_item)
                        organic_conflicts += 1
                        organic_skipped += 1
                        continue

                    # Parse timestamps
                    created_ts_raw = fields.get("created_on") or raw_lead.get("created_on") or raw_lead.get("createdAt")
                    created_on = normalize_campaign_timestamp(created_ts_raw)

                    modified_ts_raw = fields.get("modified_on") or raw_lead.get("modified_on")
                    modified_on = normalize_campaign_timestamp(modified_ts_raw) if modified_ts_raw else created_on

                    raw_status = raw_lead.get("status") or fields.get("status") or "Fresh"
                    canonical_status, status_conf = status_service.normalize_status_with_confidence(raw_status, db)

                    name = str(fields.get("name") or "").strip()
                    phone = str(fields.get("phone") or "").strip()
                    email = str(fields.get("email") or "").strip()
                    assignee = str(fields.get("assignee") or raw_lead.get("employeeid") or "").strip()
                    assignee_obj = get_or_create_assignee(db, assignee, raw_lead) if assignee else None
                    assignee_name = assignee_obj.name if assignee_obj else ("Unassigned" if not assignee else assignee)

                    # Savepoint-protected ingestion for each organic lead
                    try:
                        with db.begin_nested():
                            # Check if lead already exists in DB
                            existing_lead = db.query(Lead).filter(Lead.telecrm_lead_id == telecrm_id).first()

                            if not existing_lead:
                                # NEW LEAD INSERTION: campaign_id remains None (organic scope is completely independent)
                                new_lead = Lead(
                                    telecrm_lead_id=telecrm_id,
                                    campaign_id=None,
                                    created_on=created_on,
                                    name=name,
                                    phone=phone,
                                    email=email,
                                    assignee=assignee,
                                    assignee_id=assignee_obj.id if assignee_obj else None,
                                    telecrm_assignee_id=assignee_obj.telecrm_assignee_id if assignee_obj else None,
                                    assignee_name=assignee_name,
                                    assignee_raw_data={"employeeid": assignee, "name": assignee_name} if assignee else None,
                                    current_status=canonical_status,
                                    telecrm_current_status_raw=str(raw_status),
                                    data_origin="LIVE_TELECRM",
                                    current_status_changed_at=modified_on,
                                    raw_data=raw_lead,
                                    organic_lead=True,
                                    organic_lead_raw=raw_organic_val or "Yes",
                                    organic_synced_at=get_utc_now(),
                                    last_synced_at=get_utc_now(),
                                )
                                db.add(new_lead)
                                db.flush()
                                sync_run.records_inserted += 1
                                organic_inserted += 1

                                # Record initial status in status history
                                initial_hash = compute_event_hash(
                                    lead_id=telecrm_id,
                                    prev_status=None,
                                    new_status="Fresh Leads",
                                    changed_at_iso=created_on.isoformat()
                                )
                                initial_history = LeadStatusHistory(
                                    lead_id=new_lead.id,
                                    campaign_id=None,
                                    previous_status=None,
                                    new_status="Fresh Leads",
                                    status_changed_at=created_on,
                                    source="organic_initial",
                                    history_confidence="HIGH",
                                    raw_event={"initial": True, "created_on": created_on.isoformat()},
                                    event_hash=initial_hash
                                )
                                db.add(initial_history)

                                if canonical_status != "Fresh Leads":
                                    trans_hash = compute_event_hash(
                                        lead_id=telecrm_id,
                                        prev_status="Fresh Leads",
                                        new_status=canonical_status,
                                        changed_at_iso=modified_on.isoformat()
                                    )
                                    if not db.query(LeadStatusHistory).filter(LeadStatusHistory.event_hash == trans_hash).first():
                                        trans_history = LeadStatusHistory(
                                            lead_id=new_lead.id,
                                            campaign_id=None,
                                            previous_status="Fresh Leads",
                                            new_status=canonical_status,
                                            status_changed_at=modified_on,
                                            source="organic_sync",
                                            history_confidence="HIGH" if modified_ts_raw else "LOW",
                                            raw_event=raw_lead,
                                            event_hash=trans_hash
                                        )
                                        db.add(trans_history)

                            else:
                                # PRE-VALIDATION: If existing lead already belongs to a campaign,
                                # marking it organic would violate the ck_leads_organic_without_campaign invariant.
                                if existing_lead.campaign_id is not None:
                                    warn_item = {
                                        "lead_id": telecrm_id,
                                        "type": "CLASSIFICATION_CONFLICT",
                                        "detail": (
                                            f"DATA CONFLICT: Lead {telecrm_id} already belongs to campaign_id="
                                            f"{existing_lead.campaign_id}. Refusing to overwrite as organic."
                                        ),
                                    }
                                    logger.warning(warn_item["detail"])
                                    warning_list.append(warn_item)
                                    organic_conflicts += 1
                                    organic_skipped += 1
                                    continue

                                # EXISTING ORGANIC LEAD UPDATE (Deduplication / Enrichment)
                                existing_lead.organic_lead = True
                                existing_lead.organic_lead_raw = raw_organic_val or "Yes"
                                existing_lead.organic_synced_at = get_utc_now()
                                existing_lead.name = name or existing_lead.name
                                existing_lead.phone = phone or existing_lead.phone
                                existing_lead.email = email or existing_lead.email
                                if assignee:
                                    existing_lead.assignee = assignee
                                    existing_lead.assignee_id = assignee_obj.id if assignee_obj else None
                                    existing_lead.telecrm_assignee_id = assignee_obj.telecrm_assignee_id if assignee_obj else None
                                    existing_lead.assignee_name = assignee_name
                                existing_lead.raw_data = raw_lead
                                existing_lead.data_origin = "LIVE_TELECRM"
                                existing_lead.telecrm_current_status_raw = str(raw_status)
                                existing_lead.last_synced_at = get_utc_now()

                                sync_run.records_updated += 1
                                organic_updated += 1

                                # Detect status transition
                                if existing_lead.current_status != canonical_status:
                                    prev_status = existing_lead.current_status
                                    existing_lead.current_status = canonical_status
                                    existing_lead.current_status_changed_at = modified_on

                                    trans_hash = compute_event_hash(
                                        lead_id=telecrm_id,
                                        prev_status=prev_status,
                                        new_status=canonical_status,
                                        changed_at_iso=modified_on.isoformat()
                                    )
                                    if not db.query(LeadStatusHistory).filter(LeadStatusHistory.event_hash == trans_hash).first():
                                        trans_history = LeadStatusHistory(
                                            lead_id=existing_lead.id,
                                            campaign_id=existing_lead.campaign_id,
                                            previous_status=prev_status,
                                            new_status=canonical_status,
                                            status_changed_at=modified_on,
                                            source="organic_diff_detection",
                                            history_confidence="HIGH" if status_conf in ("EXACT", "NORMALIZED") else "LOW",
                                            raw_event=raw_lead,
                                            event_hash=trans_hash
                                        )
                                        db.add(trans_history)
                    except Exception as org_err:
                        logger.error(f"ORGANIC_LEAD_INGEST_ERROR | lead_id={telecrm_id} | error={type(org_err).__name__}: {str(org_err)}")
                        sync_run.error_count += 1
                        organic_failed += 1
                        warning_list.append({
                            "lead_id": telecrm_id,
                            "type": "ROW_INGEST_ERROR",
                            "detail": f"{type(org_err).__name__}: {str(org_err)}",
                        })

                # 3. Reconciliation: Flag previously organic leads missing from a clean, complete fetch.
                # NEVER silently overwrite/revoke organic classification on empty, failed, or partial runs.
                if not fetch_failed and len(fetched_organic_leads) > 0 and organic_failed == 0 and organic_conflicts == 0:
                    previously_organic = (
                        db.query(Lead)
                        .filter(Lead.organic_lead == True, Lead.data_origin == "LIVE_TELECRM")
                        .all()
                    )
                    for prev_lead in previously_organic:
                        if prev_lead.telecrm_lead_id not in synced_telecrm_ids:
                            warn_item = {
                                "lead_id": prev_lead.telecrm_lead_id,
                                "type": "ORGANIC_MISSING_IN_SOURCE",
                                "detail": (
                                    f"Lead {prev_lead.telecrm_lead_id} is locally marked organic but was not "
                                    f"returned by TeleCRM organic fetch. Preserving existing classification for manual review."
                                ),
                            }
                            logger.warning(warn_item["detail"])
                            warning_list.append(warn_item)

                db.commit()

                # 4. Persist accurate granular counters
                sync_run.organic_detected = unique_fetched_count
                sync_run.organic_conflicts = organic_conflicts
                sync_run.organic_inserted = organic_inserted
                sync_run.organic_updated = organic_updated
                sync_run.organic_skipped = organic_skipped
                sync_run.organic_failed = organic_failed
                sync_run.warning_details = warning_list

                # 5. Calculate completeness and finish run
                completed_at = get_utc_now()
                duration = round((completed_at - started_at).total_seconds(), 2)

                local_organic_count = (
                    db.query(Lead)
                    .filter(Lead.organic_lead == True, Lead.data_origin == "LIVE_TELECRM")
                    .count()
                )
                persisted_in_run = organic_inserted + organic_updated
                missing_in_run = max(0, unique_fetched_count - persisted_in_run)

                sync_run.completed_at = completed_at
                sync_run.sync_duration_seconds = duration
                sync_run.records_missing = missing_in_run

                if fetch_failed and unique_fetched_count == 0 and persisted_in_run == 0:
                    sync_run.status = "FAILED"
                    sync_run.error_count += 1
                    sync_run.error_message = "TeleCRM organic fetch failed with zero records returned"
                    sync_run.sync_status_detail = "FAILED: Unable to fetch organic leads from TeleCRM API"
                elif fetch_failed or organic_failed > 0 or organic_conflicts > 0 or sync_run.error_count > 0 or missing_in_run > 0:
                    sync_run.status = "PARTIAL"
                    sync_run.sync_status_detail = (
                        f"PARTIAL: {persisted_in_run}/{unique_fetched_count} Organic Leads persisted "
                        f"({organic_inserted} inserted, {organic_updated} updated, "
                        f"{organic_conflicts} conflicts, {organic_skipped} skipped, {organic_failed} failed)"
                    )
                else:
                    sync_run.status = "COMPLETE"
                    sync_run.records_missing = 0
                    sync_run.last_successful_sync = completed_at
                    sync_run.sync_status_detail = (
                        f"COMPLETE: {persisted_in_run}/{unique_fetched_count} Organic Leads synchronized "
                        f"({organic_inserted} inserted, {organic_updated} updated; local DB total={local_organic_count})"
                    )

                db.commit()
                db.refresh(sync_run)

                logger.info(
                    f"ORGANIC_SYNC_COMPLETED | run_id={sync_run.id} | status={sync_run.status} | "
                    f"detected={unique_fetched_count} | inserted={organic_inserted} | updated={organic_updated} | "
                    f"conflicts={organic_conflicts} | skipped={organic_skipped} | failed={organic_failed} | "
                    f"local_count={local_organic_count} | duration={duration}s"
                )
                return sync_run

            except Exception as e:
                db.rollback()
                sync_run.status = "FAILED"
                sync_run.completed_at = get_utc_now()
                sync_run.error_count += 1
                sync_run.error_message = f"{type(e).__name__}: {str(e)}"
                db.commit()
                logger.error(f"ORGANIC_SYNC_FAILED | run_id={sync_run.id} | error={sync_run.error_message}")
                return sync_run
            finally:
                if should_close:
                    db.close()

organic_sync_service = OrganicSyncService()
