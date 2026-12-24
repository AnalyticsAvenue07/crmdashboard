import asyncio
from datetime import datetime, timezone
import hashlib
import logging
from typing import Any, Dict, List, Optional
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import get_utc_now, to_ist, to_ist_date, get_ist_now
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.sync_run import SyncRun
from app.models.assignee import Assignee
from app.services.status_service import status_service, compute_event_hash
from app.services.telecrm_client import TeleCRMClient

logger = logging.getLogger("telecrm_analytics.sync")

def generate_telecrm_campaign_id(campaign_name: str) -> str:
    clean_name = (campaign_name or "").strip()
    clean_lower = clean_name.lower()
    target_lower = (settings.TARGET_CAMPAIGN_NAME or "").strip().lower()
    if clean_lower == "aa | lead | tn | genai + data analytics | sep 01" or (
        target_lower and clean_lower == target_lower
    ):
        return "camp_fb_sep01"
    digest = hashlib.sha256(clean_name.encode("utf-8")).hexdigest()[:10]
    return f"camp_fb_{digest}"

def get_or_create_campaign(
    db: Session,
    campaign_name: str,
    telecrm_campaign_id: Optional[str] = None,
    platform: str = "Facebook",
    source: str = "Facebook",
    raw_data: Optional[Dict] = None
) -> Campaign:
    clean_name = (campaign_name or "").strip()
    tid = telecrm_campaign_id or generate_telecrm_campaign_id(clean_name)
    campaign = db.query(Campaign).filter(
        or_(Campaign.telecrm_campaign_id == tid, Campaign.name == clean_name)
    ).first()
    now = get_utc_now()
    if not campaign:
        campaign = Campaign(
            name=clean_name,
            telecrm_campaign_id=tid,
            platform=platform,
            source=source,
            active=True,
            first_seen_at=now,
            last_seen_at=now,
            raw_data=raw_data or {}
        )
        db.add(campaign)
        db.flush()
        logger.info(f"CAMPAIGN_DISCOVERED | name={clean_name} | telecrm_id={tid}")
    else:
        campaign.last_seen_at = now
        if not campaign.telecrm_campaign_id:
            campaign.telecrm_campaign_id = tid
        if not campaign.platform:
            campaign.platform = platform
        if not campaign.source:
            campaign.source = source
        if raw_data:
            campaign.raw_data = raw_data
        db.flush()
    return campaign

def format_assignee_name(identifier: str) -> str:
    """Format human-readable name from TeleCRM identifier or email."""
    if not identifier:
        return "Unassigned"
    val = identifier.strip()
    if "@" in val:
        local_part = val.split("@")[0]
        parts = [p.capitalize() for p in local_part.replace("_", ".").split(".") if p]
        if local_part.lower() == "ceo":
            return "Management (CEO)"
        if local_part.lower() == "indconnect":
            return "Indconnect Admin"
        return " ".join(parts) if parts else val
    return val.capitalize()

def get_or_create_assignee(db: Session, telecrm_assignee_id: str, raw_lead: Optional[Dict] = None) -> Optional[Assignee]:
    if not telecrm_assignee_id:
        return None
    tid = telecrm_assignee_id.strip()
    if not tid:
        return None
    assignee = db.query(Assignee).filter(Assignee.telecrm_assignee_id == tid).first()
    if not assignee:
        name = format_assignee_name(tid)
        email = tid if "@" in tid else None
        assignee = Assignee(
            telecrm_assignee_id=tid,
            name=name,
            email=email,
            active=True,
            raw_data={"employeeid": tid, "source": "telecrm_sync"}
        )
        db.add(assignee)
        db.flush()
    return assignee

def normalize_campaign_timestamp(raw_ts: Any) -> datetime:
    """
    Parse timestamp from TeleCRM, convert to IST, align year to 2026 if historical,
    and return UTC datetime.
    """
    if raw_ts is None:
        return get_utc_now()
    dt = None
    if isinstance(raw_ts, (int, float)):
        try:
            dt = datetime.fromtimestamp(raw_ts / 1000, tz=timezone.utc)
        except Exception:
            return get_utc_now()
    elif isinstance(raw_ts, str):
        try:
            dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
        except Exception:
            try:
                dt = datetime.fromtimestamp(float(raw_ts) / 1000, tz=timezone.utc)
            except Exception:
                return get_utc_now()
    else:
        return get_utc_now()

    if dt:
        ist_dt = to_ist(dt)
        current_year = get_ist_now().year
        if ist_dt.year < current_year:
            try:
                ist_dt = ist_dt.replace(year=current_year)
            except ValueError:
                ist_dt = ist_dt.replace(year=current_year, day=28)
        return ist_dt.astimezone(timezone.utc)
    return get_utc_now()

# Global async synchronization lock: ensures only 1 sync executes at a time
_sync_lock = asyncio.Lock()

class TeleCRMSyncService:
    def __init__(self):
        self.client = TeleCRMClient()
        self.target_campaign_name = settings.TARGET_CAMPAIGN_NAME

    get_or_create_campaign = staticmethod(get_or_create_campaign)

    async def run_sync(
        self,
        full_historical: bool = False,
        db: Optional[Session] = None,
        trigger_source: str = "MANUAL"
    ) -> SyncRun:
        """
        Execute an idempotent synchronization run.
        Guarantees that duplicate runs do not produce duplicate leads or history records.
        Strictly enforces organic / campaign isolation and savepoint-isolated ingestion.
        """
        if _sync_lock.locked():
            logger.warning("SYNC_SKIPPED | reason=another_sync_is_already_running")
            s_db = db or SessionLocal()
            try:
                running_run = s_db.query(SyncRun).filter(SyncRun.status == "RUNNING").order_by(SyncRun.started_at.desc()).first()
                return running_run or SyncRun(status="RUNNING")
            finally:
                if db is None:
                    s_db.close()

        async with _sync_lock:
            should_close = False
            if db is None:
                db = SessionLocal()
                should_close = True
            sync_run = SyncRun(
                trigger_source=trigger_source,
                started_at=get_utc_now(),
                status="RUNNING",
                records_fetched=0,
                workspace_fetched=0,
                campaign_matched=0,
                campaign_records=0,
                organic_records=0,
                organic_detected=0,
                organic_conflicts=0,
                organic_inserted=0,
                organic_updated=0,
                organic_skipped=0,
                organic_failed=0,
                records_processed=0,
                records_inserted=0,
                records_updated=0,
                records_failed=0,
                warnings=0,
                warning_details=[],
                history_records_inserted=0,
                error_count=0,
                expected_records=0,
                telecrm_total_count=0,
                missing_records=0,
                duplicate_records=0,
                sync_status_detail="Sync in progress"
            )
            db.add(sync_run)
            db.commit()
            db.refresh(sync_run)

            logger.info(f"SYNC_STARTED | run_id={sync_run.id} | trigger={trigger_source} | target_campaign={self.target_campaign_name}")

            try:
                # 1. Ensure target/default campaign exists in local DB and status cache is warm
                default_campaign = get_or_create_campaign(db, self.target_campaign_name)
                status_service.init_cache(db)
                db.commit()

                # 2. Determine incremental sync timestamp
                since_timestamp = None
                if not full_historical:
                    last_success = (
                        db.query(SyncRun.completed_at)
                        .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE"]))
                        .order_by(SyncRun.completed_at.desc())
                        .first()
                    )
                    if last_success and last_success[0]:
                        since_timestamp = last_success[0]

                # 3. Fetch leads from TeleCRM with dynamic campaign discovery
                fetched_leads: List[Dict] = []
                seen_fetched_ids: set = set()
                duplicate_count = 0

                try:
                    async for batch in self.client.fetch_all_leads():
                        for lead in batch:
                            lid = str(lead.get("id") or lead.get("_id") or "").strip()
                            if lid in seen_fetched_ids:
                                duplicate_count += 1
                            else:
                                seen_fetched_ids.add(lid)
                            fetched_leads.append(lead)
                except Exception as e:
                    logger.warning(f"FETCH_ALL_LEADS_FALLBACK | error={str(e)}")
                    async for batch in self.client.fetch_campaign_leads(
                        target_campaign=self.target_campaign_name,
                        since_timestamp=since_timestamp
                    ):
                        for lead in batch:
                            lid = str(lead.get("id") or lead.get("_id") or "").strip()
                            if lid in seen_fetched_ids:
                                duplicate_count += 1
                            else:
                                seen_fetched_ids.add(lid)
                            fetched_leads.append(lead)

                sync_run.records_fetched = len(fetched_leads)
                sync_run.workspace_fetched = len(fetched_leads)
                sync_run.duplicate_records = duplicate_count
                logger.info(f"LEADS_FETCHED | count={len(fetched_leads)} | duplicates={duplicate_count}")

                impacted_dates: set = set()
                impacted_lead_ids: list = []
                warning_list: List[Dict[str, Any]] = []
                processed_ids: set = set()
                campaign_matched_count = 0
                organic_detected_count = 0
                organic_conflicts_count = 0
                organic_inserted_count = 0
                organic_updated_count = 0
                organic_skipped_count = 0
                organic_failed_count = 0

                # 4. Ingest and synchronize leads into database
                for raw_lead in fetched_leads:
                    telecrm_id = str(raw_lead.get("id") or raw_lead.get("_id") or "").strip()
                    if not telecrm_id:
                        continue

                    # Deduplicate within the same sync run so duplicates are never double-counted
                    if telecrm_id in processed_ids:
                        continue
                    processed_ids.add(telecrm_id)

                    # Determine organic status
                    is_org, raw_org_val = self.client.is_organic_lead(raw_lead)
                    if is_org:
                        organic_detected_count += 1

                    # Authoritatively extract Facebook campaign info
                    fb_info = self.client.extract_facebook_campaign(raw_lead)

                    # Strict Authority Rule: Never guess or promote via loose substring matching
                    # UNKNOWN / AMBIGUOUS CAMPAIGN != TARGET CAMPAIGN

                    # PRE-VALIDATION: Detect CLASSIFICATION_CONFLICT
                    if is_org and fb_info:
                        warn_item = {
                            "lead_id": telecrm_id,
                            "type": "CLASSIFICATION_CONFLICT",
                            "detail": (
                                f"DATA CONFLICT: Lead {telecrm_id} contains both organic_lead=True "
                                f"and Facebook campaign '{fb_info.get('campaign_name')}'. "
                                f"Quarantining from campaign assignment to enforce database invariant."
                            )
                        }
                        logger.warning(warn_item["detail"])
                        warning_list.append(warn_item)
                        sync_run.warnings += 1
                        organic_conflicts_count += 1
                        organic_skipped_count += 1
                        fb_info = None  # Do NOT assign campaign to organic lead
                        continue

                    if not fb_info:
                        # Lead is not a verified Facebook campaign member; skip campaign assignment
                        if is_org:
                            organic_skipped_count += 1
                        continue

                    # Check existing lead locally
                    existing_lead = db.query(Lead).filter(Lead.telecrm_lead_id == telecrm_id).first()
                    if existing_lead and existing_lead.organic_lead:
                        warn_item = {
                            "lead_id": telecrm_id,
                            "type": "CLASSIFICATION_CONFLICT",
                            "detail": (
                                f"DATA CONFLICT: Lead {telecrm_id} is already stored as Organic Lead (campaign_id=NULL). "
                                f"Refusing to overwrite with campaign '{fb_info.get('campaign_name')}'."
                            )
                        }
                        logger.warning(warn_item["detail"])
                        warning_list.append(warn_item)
                        sync_run.warnings += 1
                        organic_conflicts_count += 1
                        organic_skipped_count += 1
                        continue

                    campaign_matched_count += 1

                    # Savepoint-protected ingestion: isolate individual row failures
                    try:
                        with db.begin_nested():
                            camp_name = fb_info["campaign_name"]
                            lead_campaign = get_or_create_campaign(
                                db,
                                campaign_name=camp_name,
                                platform=fb_info.get("platform", "Facebook"),
                                source=fb_info.get("source", "Facebook"),
                                raw_data=fb_info.get("raw_campaign_data"),
                            )

                            fields = raw_lead.get("fields", {})
                            if not isinstance(fields, dict):
                                fields = {}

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

                            if not existing_lead:
                                new_lead = Lead(
                                    telecrm_lead_id=telecrm_id,
                                    campaign_id=lead_campaign.id,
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
                                    organic_lead=False,
                                    last_synced_at=get_utc_now(),
                                )
                                db.add(new_lead)
                                db.flush()
                                sync_run.records_inserted += 1
                                sync_run.records_processed += 1
                                impacted_lead_ids.append(new_lead.id)
                                impacted_dates.add(to_ist_date(created_on))

                                initial_hash = compute_event_hash(
                                    lead_id=telecrm_id,
                                    prev_status=None,
                                    new_status="Fresh Leads",
                                    changed_at_iso=created_on.isoformat()
                                )
                                initial_history = LeadStatusHistory(
                                    lead_id=new_lead.id,
                                    campaign_id=lead_campaign.id,
                                    previous_status=None,
                                    new_status="Fresh Leads",
                                    status_changed_at=created_on,
                                    source="initial_state",
                                    history_confidence="HIGH",
                                    raw_event={"initial": True, "created_on": created_on.isoformat()},
                                    event_hash=initial_hash
                                )
                                db.add(initial_history)
                                sync_run.history_records_inserted += 1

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
                                            campaign_id=lead_campaign.id,
                                            previous_status="Fresh Leads",
                                            new_status=canonical_status,
                                            status_changed_at=modified_on,
                                            source="telecrm_sync",
                                            history_confidence="HIGH" if modified_ts_raw else "LOW",
                                            raw_event=raw_lead,
                                            event_hash=trans_hash
                                        )
                                        db.add(trans_history)
                                        sync_run.history_records_inserted += 1
                                        impacted_dates.add(to_ist_date(modified_on))

                            else:
                                existing_lead.campaign_id = lead_campaign.id
                                # Preserve existing organic_lead classification (already guaranteed non-organic here)
                                existing_lead.name = name
                                existing_lead.phone = phone
                                existing_lead.email = email
                                existing_lead.assignee = assignee
                                existing_lead.assignee_id = assignee_obj.id if assignee_obj else None
                                existing_lead.telecrm_assignee_id = assignee_obj.telecrm_assignee_id if assignee_obj else None
                                existing_lead.assignee_name = assignee_name
                                existing_lead.assignee_raw_data = {"employeeid": assignee, "name": assignee_name} if assignee else None
                                existing_lead.raw_data = raw_lead
                                existing_lead.data_origin = "LIVE_TELECRM"
                                existing_lead.telecrm_current_status_raw = str(raw_status)
                                existing_lead.last_synced_at = get_utc_now()
                                sync_run.records_updated += 1
                                sync_run.records_processed += 1
                                impacted_lead_ids.append(existing_lead.id)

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
                                            campaign_id=lead_campaign.id,
                                            previous_status=prev_status,
                                            new_status=canonical_status,
                                            status_changed_at=modified_on,
                                            source="diff_detection",
                                            history_confidence="HIGH" if status_conf in ("EXACT", "NORMALIZED") else "LOW",
                                            raw_event=raw_lead,
                                            event_hash=trans_hash
                                        )
                                        db.add(trans_history)
                                        sync_run.history_records_inserted += 1
                                        impacted_dates.add(to_ist_date(modified_on))

                    except Exception as row_err:
                        logger.error(f"LEAD_INGEST_ERROR | lead_id={telecrm_id} | error={type(row_err).__name__}: {str(row_err)}")
                        sync_run.records_failed += 1
                        sync_run.error_count += 1
                        warning_list.append({
                            "lead_id": telecrm_id,
                            "type": "ROW_INGEST_ERROR",
                            "detail": f"{type(row_err).__name__}: {str(row_err)}"
                        })

                db.commit()

                # 5. Populate audit metrics
                fetch_failed = bool(getattr(self.client, "last_fetch_failed", False))
                sync_run.campaign_matched = campaign_matched_count
                sync_run.campaign_records = campaign_matched_count
                sync_run.organic_detected = organic_detected_count
                sync_run.organic_conflicts = organic_conflicts_count
                sync_run.organic_inserted = organic_inserted_count
                sync_run.organic_updated = organic_updated_count
                sync_run.organic_skipped = organic_skipped_count
                sync_run.organic_failed = organic_failed_count
                # Backward-compatible organic_records reports persisted organic records only (never merely detected)
                sync_run.organic_records = organic_inserted_count + organic_updated_count
                sync_run.warning_details = warning_list
                sync_run.telecrm_total_count = getattr(self.client, "campaign_total_count", 0) or campaign_matched_count
                if sync_run.expected_records == 0:
                    sync_run.expected_records = sync_run.telecrm_total_count
                sync_run.missing_records = max(0, campaign_matched_count - sync_run.records_processed)

                # Final status determination
                if fetch_failed and sync_run.workspace_fetched == 0 and sync_run.records_processed == 0:
                    sync_run.status = "FAILED"
                    sync_run.error_count += 1
                    sync_run.error_message = "TeleCRM fetch failed with zero workspace records returned"
                    sync_run.sync_status_detail = (
                        "FAILED: Unable to fetch records from TeleCRM API"
                    )
                elif fetch_failed or sync_run.records_failed > 0 or sync_run.warnings > 0 or organic_conflicts_count > 0:
                    sync_run.status = "PARTIAL"
                    sync_run.sync_status_detail = (
                        f"PARTIAL: {sync_run.records_processed} campaign persisted "
                        f"({sync_run.records_inserted} inserted, {sync_run.records_updated} updated), "
                        f"{sync_run.records_failed} failed, {organic_conflicts_count} conflicts, "
                        f"{organic_detected_count} organic detected (0 persisted by campaign sync), "
                        f"{sync_run.warnings} warnings from {sync_run.workspace_fetched} fetched"
                    )
                else:
                    sync_run.status = "COMPLETE"
                    sync_run.missing_records = 0
                    organic_note = (
                        f"; {organic_detected_count} organic detected (skipped for organic sync)"
                        if organic_detected_count > 0
                        else ""
                    )
                    sync_run.sync_status_detail = (
                        f"COMPLETE: {sync_run.records_processed} campaign leads synchronized "
                        f"({sync_run.records_inserted} inserted, {sync_run.records_updated} updated) "
                        f"from {sync_run.workspace_fetched} workspace records evaluated{organic_note}"
                    )

                sync_run.completed_at = get_utc_now()
                db.commit()
                db.refresh(sync_run)
                logger.info(
                    f"SYNC_COMPLETED | run_id={sync_run.id} | status={sync_run.status} | "
                    f"workspace_fetched={sync_run.workspace_fetched} | campaign_matched={sync_run.campaign_matched} | "
                    f"inserted={sync_run.records_inserted} | updated={sync_run.records_updated} | "
                    f"organic_detected={sync_run.organic_detected} | organic_conflicts={sync_run.organic_conflicts} | "
                    f"organic_skipped={sync_run.organic_skipped} | "
                    f"failed={sync_run.records_failed} | warnings={sync_run.warnings}"
                )
                return sync_run

            except Exception as e:
                db.rollback()
                sync_run.status = "FAILED"
                sync_run.completed_at = get_utc_now()
                sync_run.error_count += 1
                sync_run.error_message = f"{type(e).__name__}: {str(e)}"
                db.commit()
                logger.error(f"SYNC_FAILED | run_id={sync_run.id} | error={sync_run.error_message}")
                return sync_run
            finally:
                if should_close:
                    db.close()

telecrm_sync_service = TeleCRMSyncService()
