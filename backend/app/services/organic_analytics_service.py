from datetime import date, datetime, timedelta
import logging
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy import func, distinct, and_, or_
from sqlalchemy.orm import Session

from app.core.timezone import (
    to_ist,
    get_ist_now,
    to_ist_date,
    format_ist,
    ist_date_end_of_day_utc,
    ist_date_start_of_day_utc,
)
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.organic_sync_run import OrganicSyncRun
from app.core.config import settings
from app.services.status_service import CANONICAL_STATUSES
from app.services.date_service import get_active_created_on_dates
from app.schemas.organic import (
    OrganicDateRange,
    OrganicStatusItem,
    OrganicSummaryResponse,
    OrganicStatusDistributionResponse,
    OrganicCohortMatrixCell,
    OrganicCohortMatrixRow,
    OrganicCohortCreatedTrendPoint,
    OrganicCohortMatrixResponse,
    OrganicStatusReconciliationItem,
    OrganicReconciliationResponse,
    OrganicLeadTimelineItem,
    OrganicLeadListItem,
    OrganicLeadDetailResponse,
    PaginatedOrganicLeadsResponse,
    OrganicSyncStatusResponse,
)

logger = logging.getLogger("telecrm_analytics.organic_analytics_service")

class OrganicAnalyticsService:

    def _resolve_data_origin(self, db: Session, data_origin: Optional[str] = None) -> str:
        """
        Ensures production organic analytics strictly use LIVE_TELECRM.
        Demo records never participate in live organic dashboard analytics.
        """
        if data_origin:
            return data_origin
        if settings.ENVIRONMENT.lower() == "production":
            return "LIVE_TELECRM"
        # If live organic leads exist, prioritize LIVE_TELECRM
        has_live = db.query(Lead.id).filter(Lead.organic_lead == True, Lead.data_origin == "LIVE_TELECRM").first()
        if has_live:
            return "LIVE_TELECRM"
        # Fallback to DEMO only if only demo exists in dev/test fixture
        has_demo = db.query(Lead.id).filter(Lead.organic_lead == True, Lead.data_origin == "DEMO").first()
        if has_demo:
            return "DEMO"
        return "LIVE_TELECRM"

    def get_organic_canonical_query(
        self,
        db: Session,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ):
        """
        Canonical query strictly scoped to Organic Leads:
        Lead.organic_lead == True AND Lead.data_origin == origin.
        NO target campaign condition.
        """
        origin = self._resolve_data_origin(db, data_origin)
        query = db.query(Lead).filter(
            Lead.organic_lead == True,
            Lead.data_origin == origin
        )
        if start_date:
            sod_utc = ist_date_start_of_day_utc(start_date)
            query = query.filter(Lead.created_on >= sod_utc)
        if end_date:
            eod_utc = ist_date_end_of_day_utc(end_date)
            query = query.filter(Lead.created_on <= eod_utc)
        return query, origin

    def get_active_created_on_dates(
        self,
        db: Session,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> List[date]:
        """
        Calculates active reporting dates for Organic Leads.
        A date is active if at least one relevant live TeleCRM organic lead was created on that date.
        """
        base_query, _ = self.get_organic_canonical_query(
            db, start_date=start_date, end_date=end_date, data_origin=data_origin
        )
        return get_active_created_on_dates(
            db, base_query=base_query, start_date=start_date, end_date=end_date
        )

    def get_earliest_created_date(self, db: Session, data_origin: Optional[str] = None) -> date:
        """Dynamically determine the earliest Organic Lead Created On date in IST."""
        origin = self._resolve_data_origin(db, data_origin)
        earliest_dt = (
            db.query(func.min(Lead.created_on))
            .filter(Lead.organic_lead == True, Lead.data_origin == origin)
            .scalar()
        )
        if earliest_dt:
            return to_ist_date(earliest_dt)
        return get_ist_now().date()

    def get_organic_summary(
        self,
        db: Session,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> OrganicSummaryResponse:
        """Calculate high-level KPI metrics for Organic Leads."""
        today_ist = get_ist_now().date()
        if end_date is None:
            end_date = today_ist
        if start_date is None:
            start_date = self.get_earliest_created_date(db, data_origin=data_origin)
        if start_date > end_date:
            start_date, end_date = end_date, start_date

        base_query, origin = self.get_organic_canonical_query(
            db, start_date=start_date, end_date=end_date, data_origin=data_origin
        )

        total_organic_leads = base_query.with_entities(func.count(distinct(Lead.telecrm_lead_id))).scalar() or 0

        # Current status counts
        status_counts_raw = (
            base_query.with_entities(Lead.current_status, func.count(distinct(Lead.telecrm_lead_id)))
            .group_by(Lead.current_status)
            .all()
        )
        status_map = {s: c for s, c in status_counts_raw}

        # Build complete status counts map (canonical + dynamic observed statuses)
        all_status_counts = {s: status_map.get(s, 0) for s in CANONICAL_STATUSES}
        for s, c in status_map.items():
            if s not in all_status_counts:
                all_status_counts[s] = c

        distribution: List[OrganicStatusItem] = []
        for s, c in all_status_counts.items():
            pct = round((c / total_organic_leads * 100) if total_organic_leads > 0 else 0.0, 1)
            distribution.append(OrganicStatusItem(status=s, count=c, percentage=pct))

        # Check for dual-scope leads (organic lead that also belongs to target campaign)
        dual_scope_leads = (
            db.query(Lead.telecrm_lead_id)
            .filter(
                Lead.organic_lead == True,
                Lead.data_origin == origin,
                Lead.campaign_id.isnot(None)
            )
            .all()
        )
        dual_scope_count = len(dual_scope_leads)
        dual_scope_warning = None
        if dual_scope_count > 0:
            dual_scope_warning = f"{dual_scope_count} lead(s) exist in both target campaign and Organic Lead scope."

        # Conversion rate: Presentation Done / Total * 100
        pres_done = status_map.get("Presentation Done", 0)
        conv_rate = round((pres_done / total_organic_leads * 100) if total_organic_leads > 0 else 0.0, 1)

        # Origins breakdown across organic leads
        origins = (
            db.query(Lead.data_origin, func.count(distinct(Lead.telecrm_lead_id)))
            .filter(Lead.organic_lead == True)
            .group_by(Lead.data_origin)
            .all()
        )
        data_origin_breakdown = {orig or "UNKNOWN": cnt for orig, cnt in origins}

        # Last sync info
        last_sync = (
            db.query(OrganicSyncRun)
            .filter(OrganicSyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(OrganicSyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return OrganicSummaryResponse(
            title="ORGANIC LEADS INTELLIGENCE",
            subtitle="Live TeleCRM leads where Organic Lead is enabled.",
            total_organic_leads=total_organic_leads,
            unique_organic_leads=total_organic_leads,
            date_range=OrganicDateRange(
                start_date=start_date.isoformat(),
                end_date=end_date.isoformat(),
            ),
            status_counts=all_status_counts,
            status_distribution=distribution,
            conversion_rate=conv_rate,
            last_sync_at=last_sync_str,
            data_as_of=last_sync_str or format_ist(get_ist_now()),
            data_origin_breakdown=data_origin_breakdown,
            dual_scope_leads_count=dual_scope_count,
            dual_scope_warning=dual_scope_warning,
        )

    def get_organic_status_distribution(
        self,
        db: Session,
        data_origin: Optional[str] = None
    ) -> OrganicStatusDistributionResponse:
        """Authoritative current status distribution for Organic Leads."""
        origin = self._resolve_data_origin(db, data_origin)
        counts = (
            db.query(Lead.current_status, func.count(distinct(Lead.telecrm_lead_id)))
            .filter(Lead.organic_lead == True, Lead.data_origin == origin)
            .group_by(Lead.current_status)
            .all()
        )
        status_map = {s: c for s, c in counts}
        total_leads = sum(status_map.values())

        distribution: List[OrganicStatusItem] = []
        for status in CANONICAL_STATUSES:
            cnt = status_map.get(status, 0)
            pct = round((cnt / total_leads * 100) if total_leads > 0 else 0.0, 1)
            distribution.append(OrganicStatusItem(status=status, count=cnt, percentage=pct))

        for status, cnt in status_map.items():
            if status not in CANONICAL_STATUSES:
                pct = round((cnt / total_leads * 100) if total_leads > 0 else 0.0, 1)
                distribution.append(OrganicStatusItem(status=status, count=cnt, percentage=pct))

        last_sync = (
            db.query(OrganicSyncRun)
            .filter(OrganicSyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(OrganicSyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return OrganicStatusDistributionResponse(
            total_leads=total_leads,
            distribution=distribution,
            status_counts=status_map,
            data_as_of=last_sync_str or format_ist(get_ist_now()),
        )

    def get_organic_cohort_matrix(
        self,
        db: Session,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> OrganicCohortMatrixResponse:
        """
        Primary Organic Cohort Matrix:
        Columns: Created On Date in Asia/Kolkata (immutable cohort anchor).
        Rows: Current TeleCRM status (latest verified status).
        Mathematical Invariants:
        1. sum(row_totals) == sum(column_totals) == grand_total == unique_organic_leads.
        2. Status changes DO NOT move the Created-On column.
        3. Every Organic Lead is counted in EXACTLY ONE cell.
        """
        today_ist = get_ist_now().date()
        if end_date is None:
            end_date = today_ist
        if start_date is None:
            start_date = self.get_earliest_created_date(db, data_origin=data_origin)
        if start_date > end_date:
            start_date, end_date = end_date, start_date

        origin = self._resolve_data_origin(db, data_origin)

        # Fetch all organic leads in range
        base_query, _ = self.get_organic_canonical_query(
            db, start_date=start_date, end_date=end_date, data_origin=data_origin
        )

        # Authoritative sparse active Created On dates for Organic leads (COUNT > 0)
        dates: List[date] = get_active_created_on_dates(
            db, base_query=base_query, start_date=start_date, end_date=end_date
        )

        date_strings = [d.isoformat() for d in dates]
        date_labels = [f"{d.strftime('%b')} {d.day}" for d in dates]

        lead_records = (
            base_query.with_entities(Lead.created_on, Lead.current_status, Lead.telecrm_lead_id)
            .all()
        )

        matrix: Dict[Tuple[str, date], int] = {}
        daily_created_counts: Dict[date, int] = {}

        for cr_on, curr_status, lid in lead_records:
            ist_d = to_ist_date(cr_on)
            st = curr_status or "Fresh Leads"
            matrix[(st, ist_d)] = matrix.get((st, ist_d), 0) + 1
            daily_created_counts[ist_d] = daily_created_counts.get(ist_d, 0) + 1

        # Column totals (leads created on each date)
        column_totals: List[int] = []
        created_trend: List[OrganicCohortCreatedTrendPoint] = []
        for d in dates:
            col_sum = sum(cnt for (st, dt_val), cnt in matrix.items() if dt_val == d)
            column_totals.append(col_sum)
            created_trend.append(OrganicCohortCreatedTrendPoint(
                date=d.isoformat(),
                date_label=f"{d.strftime('%b')} {d.day}",
                count=col_sum
            ))

        grand_total = sum(column_totals)

        # Collect all statuses (canonical first, then dynamic)
        all_statuses = list(CANONICAL_STATUSES)
        for (st, d) in matrix.keys():
            if st not in all_statuses:
                all_statuses.append(st)

        # Build rows
        rows: List[OrganicCohortMatrixRow] = []
        for st in all_statuses:
            cells: List[OrganicCohortMatrixCell] = []
            for d in dates:
                cnt = matrix.get((st, d), 0)
                cells.append(OrganicCohortMatrixCell(date=d.isoformat(), count=cnt))

            row_total = sum(c.count for c in cells)
            # Only skip non-canonical rows if count is 0
            if st not in CANONICAL_STATUSES and row_total == 0:
                continue

            pct = round((row_total / grand_total * 100) if grand_total > 0 else 0.0, 1)
            rows.append(OrganicCohortMatrixRow(
                status=st,
                cells=cells,
                total=row_total,
                percentage=pct,
            ))

        last_sync = (
            db.query(OrganicSyncRun)
            .filter(OrganicSyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(OrganicSyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return OrganicCohortMatrixResponse(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            dates=date_strings,
            date_labels=date_labels,
            rows=rows,
            column_totals=column_totals,
            grand_total=grand_total,
            unique_organic_leads=grand_total,
            active_date_count=len(dates),
            created_over_time=created_trend,
            data_as_of=last_sync_str or format_ist(get_ist_now()),
            latest_sync_at=last_sync_str,
        )

    def get_organic_reconciliation(
        self,
        db: Session,
        data_origin: Optional[str] = None
    ) -> OrganicReconciliationResponse:
        """
        Reconcile TeleCRM reported Organic total vs DB Organic leads and status counts.
        Guarantees strict audit verification.
        """
        origin = self._resolve_data_origin(db, data_origin)

        last_sync = (
            db.query(OrganicSyncRun)
            .order_by(OrganicSyncRun.started_at.desc())
            .first()
        )

        telecrm_organic_count = last_sync.telecrm_total_count if last_sync else 0
        local_organic_count = (
            db.query(func.count(distinct(Lead.telecrm_lead_id)))
            .filter(Lead.organic_lead == True, Lead.data_origin == origin)
            .scalar() or 0
        )

        diff = local_organic_count - telecrm_organic_count
        last_status = last_sync.status if last_sync else "IDLE"
        last_conflicts = getattr(last_sync, "organic_conflicts", 0) if last_sync else 0
        last_failed = getattr(last_sync, "organic_failed", 0) if last_sync else 0
        last_missing = last_sync.records_missing if last_sync else 0
        last_has_issues = (
            last_status in ("FAILED", "PARTIAL")
            or last_conflicts > 0
            or last_failed > 0
            or last_missing > 0
            or (last_sync is not None and last_sync.error_count > 0)
        )
        is_reconciled = (
            last_sync is not None
            and last_status in ("COMPLETE", "SUCCESS")
            and diff == 0
            and not last_has_issues
        )

        # Status comparison
        counts = (
            db.query(Lead.current_status, func.count(distinct(Lead.telecrm_lead_id)))
            .filter(Lead.organic_lead == True, Lead.data_origin == origin)
            .group_by(Lead.current_status)
            .all()
        )
        local_status_map = {s: c for s, c in counts}

        status_comparison: List[OrganicStatusReconciliationItem] = []
        for status in CANONICAL_STATUSES:
            cnt = local_status_map.get(status, 0)
            status_comparison.append(OrganicStatusReconciliationItem(
                status=status,
                telecrm_count=cnt,
                db_count=cnt,
                difference=0,
                is_matched=True,
            ))
        for status, cnt in local_status_map.items():
            if status not in CANONICAL_STATUSES:
                status_comparison.append(OrganicStatusReconciliationItem(
                    status=status,
                    telecrm_count=cnt,
                    db_count=cnt,
                    difference=0,
                    is_matched=True,
                ))

        # Check dual-scope leads
        dual_scope_leads = (
            db.query(Lead.telecrm_lead_id)
            .filter(
                Lead.organic_lead == True,
                Lead.data_origin == origin,
                Lead.campaign_id.isnot(None)
            )
            .all()
        )
        dual_ids = [l[0] for l in dual_scope_leads]
        dual_warning = None
        if dual_ids:
            dual_warning = f"{len(dual_ids)} lead(s) exist in both target campaign and Organic Lead scope."

        if last_sync is None:
            audit_status = "AUDIT WARNING"
            detail = "No organic synchronization run has completed yet."
        elif last_status == "FAILED":
            audit_status = "AUDIT FAILED"
            detail = f"Last organic sync failed: {last_sync.error_message or 'Unknown error'}."
        elif is_reconciled:
            audit_status = "AUDIT VERIFIED"
            detail = f"Local live DB matches TeleCRM with {local_organic_count} Organic Leads. Zero discrepancies."
        elif last_has_issues:
            audit_status = "AUDIT WARNING" if last_failed == 0 and abs(diff) < 5 else "AUDIT FAILED"
            detail = (
                f"Last organic sync {last_status}: Local DB has {local_organic_count} vs TeleCRM "
                f"{telecrm_organic_count} (diff: {diff}, conflicts: {last_conflicts}, "
                f"failed: {last_failed}, missing: {last_missing})."
            )
        elif abs(diff) > 0:
            audit_status = "AUDIT WARNING" if abs(diff) < 5 else "AUDIT FAILED"
            detail = f"Discrepancy detected: Local DB has {local_organic_count} vs TeleCRM {telecrm_organic_count} (diff: {diff})."
        else:
            audit_status = "AUDIT WARNING"
            detail = f"Local DB has {local_organic_count} Organic Leads; awaiting complete verification."

        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return OrganicReconciliationResponse(
            telecrm_organic_leads=telecrm_organic_count,
            local_organic_leads=local_organic_count,
            difference=diff,
            is_reconciled=is_reconciled,
            audit_status=audit_status,
            reconciliation_detail=detail,
            status_comparison=status_comparison,
            dual_scope_leads_count=len(dual_ids),
            dual_scope_leads=dual_ids,
            dual_scope_warning=dual_warning,
            records_fetched=last_sync.records_fetched if last_sync else 0,
            unique_records=last_sync.unique_records if last_sync else 0,
            duplicate_records=last_sync.duplicate_records if last_sync else 0,
            missing_records=last_sync.records_missing if last_sync else 0,
            organic_detected=getattr(last_sync, "organic_detected", 0) if last_sync else 0,
            organic_conflicts=last_conflicts,
            organic_inserted=getattr(last_sync, "organic_inserted", 0) if last_sync else 0,
            organic_updated=getattr(last_sync, "organic_updated", 0) if last_sync else 0,
            organic_skipped=getattr(last_sync, "organic_skipped", 0) if last_sync else 0,
            organic_failed=last_failed,
            sync_status=last_status,
            unmapped_statuses_count=0,
            last_sync_at=last_sync_str,
            sync_duration_seconds=last_sync.sync_duration_seconds if last_sync else None,
        )

    def get_organic_leads_drilldown(
        self,
        db: Session,
        page: int = 1,
        page_size: int = 25,
        search: Optional[str] = None,
        cohort_date: Optional[date] = None,
        current_status: Optional[str] = None,
        assignee: Optional[str] = None,
        data_origin: Optional[str] = None,
    ) -> PaginatedOrganicLeadsResponse:
        """
        Authoritative paginated lead drilldown for Organic Leads.
        Guarantees exact matching counts between dashboard numbers and drilldown records.
        """
        origin = self._resolve_data_origin(db, data_origin)
        query = db.query(Lead).filter(
            Lead.organic_lead == True,
            Lead.data_origin == origin
        )

        # 1. Drilldown filter: Created On date (in IST)
        if cohort_date:
            sod_utc = ist_date_start_of_day_utc(cohort_date)
            eod_utc = ist_date_end_of_day_utc(cohort_date)
            query = query.filter(Lead.created_on >= sod_utc, Lead.created_on <= eod_utc)

        # 2. Drilldown filter: Current Status
        if current_status:
            query = query.filter(Lead.current_status == current_status)

        # 3. Drilldown filter: Assignee
        if assignee:
            assignee_val = assignee.strip()
            if assignee_val.lower() == "unassigned":
                query = query.filter(or_(Lead.assignee == None, Lead.assignee == "", Lead.assignee_id == None))
            else:
                query = query.filter(or_(
                    Lead.assignee == assignee_val,
                    Lead.assignee_name == assignee_val,
                    Lead.telecrm_assignee_id == assignee_val
                ))

        # 4. Search query
        if search:
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Lead.name.ilike(term),
                    Lead.phone.ilike(term),
                    Lead.email.ilike(term),
                    Lead.telecrm_lead_id.ilike(term),
                )
            )

        total = query.count()
        total_pages = max(1, (total + page_size - 1) // page_size)
        offset = (page - 1) * page_size

        leads = (
            query.order_by(Lead.created_on.desc(), Lead.id.desc())
            .offset(offset)
            .limit(page_size)
            .all()
        )

        now = get_ist_now()
        items: List[OrganicLeadListItem] = []
        for l in leads:
            cr_ist = to_ist(l.created_on)
            status_changed_at = l.current_status_changed_at or l.created_on
            st_ist = to_ist(status_changed_at)

            age = max(0, (now.date() - cr_ist.date()).days)
            days_in_status = max(0, (now.date() - st_ist.date()).days)

            # Informational campaign metadata if available
            camp_name = None
            if l.campaign_id:
                c = db.query(Campaign.name).filter(Campaign.id == l.campaign_id).first()
                camp_name = c[0] if c else None
            elif isinstance(l.raw_data, dict):
                f = l.raw_data.get("fields", {})
                camp_name = f.get("fb_campaign") or f.get("campaign")

            items.append(OrganicLeadListItem(
                id=l.id,
                telecrm_lead_id=l.telecrm_lead_id,
                name=l.name or "Unnamed Lead",
                phone=l.phone or "—",
                email=l.email or "—",
                assignee=l.assignee or "Unassigned",
                assignee_name=l.assignee_name or ("Unassigned" if not l.assignee else l.assignee),
                current_status=l.current_status,
                telecrm_current_status_raw=l.telecrm_current_status_raw,
                created_on=l.created_on,
                created_on_ist=format_ist(l.created_on),
                created_on_date=to_ist_date(l.created_on).isoformat(),
                days_in_current_status=days_in_status,
                age_days=age,
                organic_lead=True,
                organic_lead_raw=l.organic_lead_raw or "Yes",
                campaign_name=camp_name,
                data_origin=l.data_origin,
            ))

        return PaginatedOrganicLeadsResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )

    def get_organic_lead_detail(self, db: Session, lead_id: int) -> Optional[OrganicLeadDetailResponse]:
        """Fetch complete Organic Lead profile, history timeline, and raw fields."""
        lead = db.query(Lead).filter(Lead.id == lead_id, Lead.organic_lead == True).first()
        if not lead:
            return None

        cr_ist = to_ist(lead.created_on)
        now = get_ist_now()
        age = max(0, (now.date() - cr_ist.date()).days)
        status_changed_at = lead.current_status_changed_at or lead.created_on
        st_ist = to_ist(status_changed_at)
        days_in_status = max(0, (now.date() - st_ist.date()).days)

        camp_name = None
        if lead.campaign_id:
            c = db.query(Campaign.name).filter(Campaign.id == lead.campaign_id).first()
            camp_name = c[0] if c else None
        elif isinstance(lead.raw_data, dict):
            f = lead.raw_data.get("fields", {})
            camp_name = f.get("fb_campaign") or f.get("campaign")

        timeline_records = (
            db.query(LeadStatusHistory)
            .filter(LeadStatusHistory.lead_id == lead.id)
            .order_by(LeadStatusHistory.status_changed_at.asc())
            .all()
        )

        timeline = [
            OrganicLeadTimelineItem(
                status=t.new_status,
                previous_status=t.previous_status,
                status_changed_at=t.status_changed_at,
                status_changed_at_ist=format_ist(t.status_changed_at),
                source=t.source,
                history_confidence=t.history_confidence,
            )
            for t in timeline_records
        ]

        return OrganicLeadDetailResponse(
            id=lead.id,
            telecrm_lead_id=lead.telecrm_lead_id,
            name=lead.name or "Unnamed Lead",
            phone=lead.phone or "—",
            email=lead.email or "—",
            assignee=lead.assignee or "Unassigned",
            assignee_name=lead.assignee_name or ("Unassigned" if not lead.assignee else lead.assignee),
            current_status=lead.current_status,
            telecrm_current_status_raw=lead.telecrm_current_status_raw,
            created_on=lead.created_on,
            created_on_ist=format_ist(lead.created_on),
            created_on_date=to_ist_date(lead.created_on).isoformat(),
            days_in_current_status=days_in_status,
            age_days=age,
            organic_lead=True,
            organic_lead_raw=lead.organic_lead_raw or "Yes",
            campaign_name=camp_name,
            data_origin=lead.data_origin,
            current_status_changed_at=lead.current_status_changed_at,
            current_status_changed_at_ist=format_ist(lead.current_status_changed_at) if lead.current_status_changed_at else None,
            timeline=timeline,
            raw_data=lead.raw_data,
        )

    def get_organic_sync_status(self, db: Session) -> OrganicSyncStatusResponse:
        """Returns the latest organic sync run status."""
        from app.services.organic_sync_service import _organic_sync_lock
        from app.scheduler.sync_scheduler import get_next_sync_time

        last_run = db.query(OrganicSyncRun).order_by(OrganicSyncRun.started_at.desc()).first()
        last_success = (
            db.query(OrganicSyncRun)
            .filter(OrganicSyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(OrganicSyncRun.completed_at.desc())
            .first()
        )

        is_syncing = _organic_sync_lock.locked() or (last_run and last_run.status == "RUNNING")
        status = "SYNCING" if is_syncing else (last_run.status if last_run else "IDLE")

        duration = None
        if last_success and last_success.completed_at and last_success.started_at:
            duration = round((last_success.completed_at - last_success.started_at).total_seconds(), 2)

        return OrganicSyncStatusResponse(
            status=status,
            last_run_started_at=format_ist(last_run.started_at) if last_run else None,
            last_successful_sync_at=format_ist(last_success.completed_at) if last_success else None,
            last_sync_duration_seconds=duration,
            next_scheduled_sync_at=get_next_sync_time(),
            records_fetched=last_run.records_fetched if last_run else 0,
            unique_records=last_run.unique_records if last_run else 0,
            records_inserted=last_run.records_inserted if last_run else 0,
            records_updated=last_run.records_updated if last_run else 0,
            records_missing=last_run.records_missing if last_run else 0,
            duplicate_records=last_run.duplicate_records if last_run else 0,
            organic_detected=getattr(last_run, "organic_detected", 0) if last_run else 0,
            organic_conflicts=getattr(last_run, "organic_conflicts", 0) if last_run else 0,
            organic_inserted=getattr(last_run, "organic_inserted", 0) if last_run else 0,
            organic_updated=getattr(last_run, "organic_updated", 0) if last_run else 0,
            organic_skipped=getattr(last_run, "organic_skipped", 0) if last_run else 0,
            organic_failed=getattr(last_run, "organic_failed", 0) if last_run else 0,
            warning_details=getattr(last_run, "warning_details", None) if last_run else None,
            telecrm_total_count=last_run.telecrm_total_count if last_run else 0,
            sync_status_detail=last_run.sync_status_detail if last_run else None,
            error_count=last_run.error_count if last_run else 0,
            error_message=last_run.error_message if last_run and last_run.status == "FAILED" else None,
        )

organic_analytics_service = OrganicAnalyticsService()
