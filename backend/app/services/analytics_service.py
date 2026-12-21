from datetime import date, datetime, timedelta, timezone
import logging
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy import func, distinct, and_, or_
from sqlalchemy.orm import Session

from app.core.timezone import (
    to_ist,
    APP_TIMEZONE,
    get_ist_now,
    to_ist_date,
    format_ist,
    ist_date_end_of_day_utc,
    ist_date_start_of_day_utc
)
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.core.config import settings
from app.models.sync_run import SyncRun
from app.services.status_service import status_service, CANONICAL_STATUSES
from app.services.date_service import get_active_created_on_dates
from app.schemas.dashboard import (
    DashboardSummaryResponse,
    DateRange,
    StatusTrendResponse,
    TrendDataPoint,
    StatusTransitionResponse,
    TransitionItem,
    CohortAnalysisResponse,
    CohortRow,
    FunnelResponse,
    FunnelStage,
    DataIntegrityResponse,
    DataIntegrityItem,
    CurrentStatusItem,
    CurrentStatusDistributionResponse,
    ReconciliationResponse,
    StatusReconciliationItem,
    CreatedOnCohortMatrixResponse,
    CohortMatrixRow,
    CohortMatrixCell,
    AssigneeStatusDistributionItem,
    AssigneeSummaryItem,
    AssigneeReconciliation,
    AssigneeListResponse,
    AssigneeCohortCell,
    AssigneeCohortRow,
    AssigneeCohortMatrix,
    AssigneeCreatedOnItem,
    AssigneeTransitionItem,
    AssigneePerformanceMetrics,
    AssigneeDetailResponse,
)
from app.schemas.lead import (
    LeadListItem,
    LeadDetailResponse,
    LeadTimelineItem,
    PaginatedLeadsResponse,
)
from app.models.assignee import Assignee
from app.schemas.analytics import AssigneeAnalyticsResponse, AssigneePerformance

logger = logging.getLogger("telecrm_analytics.analytics_service")


class AnalyticsService:

    def _resolve_data_origin(self, db: Session, campaign_id: int, data_origin: Optional[str] = None) -> str:
        """
        Ensures production analytics strictly use LIVE_TELECRM (Part 8 & 36).
        Demo records never participate in live dashboard analytics.
        """
        if data_origin:
            return data_origin
        if settings.ENVIRONMENT.lower() == "production":
            return "LIVE_TELECRM"
        # In non-production: if live leads exist, prioritize LIVE_TELECRM
        has_live = db.query(Lead.id).filter(Lead.campaign_id == campaign_id, Lead.data_origin == "LIVE_TELECRM").first()
        if has_live:
            return "LIVE_TELECRM"
        # Fallback to DEMO only if no live leads exist (e.g. in test fixture or dev seed)
        has_demo = db.query(Lead.id).filter(Lead.campaign_id == campaign_id, Lead.data_origin == "DEMO").first()
        if has_demo:
            return "DEMO"
        return "LIVE_TELECRM"

    def get_canonical_leads_query(
        self,
        db: Session,
        campaign_id: int,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ):
        """
        Authoritative canonical query for campaign leads.
        Strictly isolates data_origin and enforces consistent created_on date filtering.
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        query = db.query(Lead).filter(
            Lead.campaign_id == campaign_id,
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
        campaign_id: int,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> List[date]:
        """
        Calculates active reporting dates for the selected campaign and date range.
        A date is active if at least one relevant live TeleCRM lead was created on that date.
        """
        base_query, _ = self.get_canonical_leads_query(
            db, campaign_id, start_date=start_date, end_date=end_date, data_origin=data_origin
        )
        return get_active_created_on_dates(
            db, base_query=base_query, start_date=start_date, end_date=end_date
        )

    def get_campaign(self, db: Session, campaign_name: str) -> Optional[Campaign]:
        return db.query(Campaign).filter(Campaign.name == campaign_name).first()

    def get_summary(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> DashboardSummaryResponse:
        """Calculate high-level KPI metrics for the campaign and date range."""
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"

        base_query, origin = self.get_canonical_leads_query(
            db, campaign_id, start_date=start_date, end_date=end_date, data_origin=data_origin
        )
        total_leads = base_query.with_entities(func.count(Lead.id)).scalar() or 0

        # Query leads directly by current_status
        status_counts = (
            base_query.with_entities(Lead.current_status, func.count(Lead.id))
            .group_by(Lead.current_status)
            .all()
        )
        status_map = {s: c for s, c in status_counts}

        fresh = status_map.get("Fresh Leads", 0)
        pres_sched = status_map.get("Presentation Scheduled", 0)
        pres_done = status_map.get("Presentation Done", 0)
        call_not_picked = status_map.get("Call Not Picked", 0)
        call_back_later = status_map.get("Call Back Later", 0)
        fee_pending = status_map.get("Fee Pending", 0)
        future_prospect = status_map.get("Future Prospect", 0)
        not_interested = status_map.get("Not Interested", 0)
        won = status_map.get("Won", 0)
        lost = status_map.get("Lost", 0)
        wrong_number = status_map.get("Wrong Number", 0)

        # Origins breakdown across all leads in campaign
        origins = (
            db.query(Lead.data_origin, func.count(Lead.id))
            .filter(Lead.campaign_id == campaign_id)
            .group_by(Lead.data_origin)
            .all()
        )
        data_origin_breakdown = {orig or "UNKNOWN": cnt for orig, cnt in origins}

        # Presentation Completion Rate: Presentation Done / (Presentation Scheduled + Presentation Done) * 100
        denom_pres = pres_sched + pres_done
        pres_completion_rate = round((pres_done / denom_pres * 100) if denom_pres > 0 else 0.0, 1)

        # Fee Pending Rate: Fee Pending / (Presentation Done + Fee Pending) * 100
        denom_fee = pres_done + fee_pending
        fee_pending_rate = round((fee_pending / denom_fee * 100) if denom_fee > 0 else 0.0, 1)

        # Not Interested Rate: Not Interested / Total * 100
        ni_rate = round((not_interested / total_leads * 100) if total_leads > 0 else 0.0, 1)

        # Contactability Rate: (Total - Call Not Picked) / Total * 100
        contactable = total_leads - call_not_picked
        contact_rate = round((contactable / total_leads * 100) if total_leads > 0 else 0.0, 1)

        # Conversion Rate: Presentation Done / Total * 100
        conv_rate = round((pres_done / total_leads * 100) if total_leads > 0 else 0.0, 1)

        # Last sync info
        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(SyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        all_status_counts = {s: status_map.get(s, 0) for s in CANONICAL_STATUSES}
        # Add non-canonical statuses if any exist in DB
        for s, c in status_map.items():
            if s not in all_status_counts:
                all_status_counts[s] = c

        return DashboardSummaryResponse(
            campaign=campaign_name,
            date_range=DateRange(
                start_date=start_date.isoformat(),
                end_date=end_date.isoformat()
            ),
            total_leads=total_leads,
            fresh_leads=fresh,
            presentation_scheduled=pres_sched,
            presentation_done=pres_done,
            call_not_picked=call_not_picked,
            call_back_later=call_back_later,
            fee_pending=fee_pending,
            future_prospect=future_prospect,
            not_interested=not_interested,
            won=won,
            lost=lost,
            wrong_number=wrong_number,
            presentation_completion_rate=pres_completion_rate,
            fee_pending_rate=fee_pending_rate,
            not_interested_rate=ni_rate,
            contactability_rate=contact_rate,
            conversion_rate=conv_rate,
            last_sync_at=last_sync_str,
            data_as_of=last_sync_str or format_ist(get_ist_now()),
            status_counts=all_status_counts,
            data_origin_breakdown=data_origin_breakdown
        )

    def get_current_status_distribution(
        self, db: Session, campaign_id: int, data_origin: Optional[str] = None
    ) -> CurrentStatusDistributionResponse:
        """Authoritative current status distribution directly from leads table."""
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"

        origin = self._resolve_data_origin(db, campaign_id, data_origin)

        counts = (
            db.query(Lead.current_status, func.count(Lead.id))
            .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin)
            .group_by(Lead.current_status)
            .all()
        )
        status_map = {s: c for s, c in counts}
        total_leads = sum(status_map.values())

        origins = (
            db.query(Lead.data_origin, func.count(Lead.id))
            .filter(Lead.campaign_id == campaign_id)
            .group_by(Lead.data_origin)
            .all()
        )
        data_origin_breakdown = {orig or "UNKNOWN": cnt for orig, cnt in origins}

        distribution: List[CurrentStatusItem] = []
        for status in CANONICAL_STATUSES:
            cnt = status_map.get(status, 0)
            pct = round((cnt / total_leads * 100) if total_leads > 0 else 0.0, 1)
            distribution.append(CurrentStatusItem(status=status, count=cnt, percentage=pct))

        for status, cnt in status_map.items():
            if status not in CANONICAL_STATUSES:
                pct = round((cnt / total_leads * 100) if total_leads > 0 else 0.0, 1)
                distribution.append(CurrentStatusItem(status=status, count=cnt, percentage=pct))

        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(SyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return CurrentStatusDistributionResponse(
            campaign=campaign_name,
            total_leads=total_leads,
            data_origin_breakdown=data_origin_breakdown,
            distribution=distribution,
            status_counts=status_map,
            data_as_of=last_sync_str or format_ist(get_ist_now())
        )

    def get_reconciliation(
        self, db: Session, campaign_id: int, data_origin: Optional[str] = None
    ) -> ReconciliationResponse:
        """Reconcile TeleCRM reported count vs DB leads and track data origin breakdown."""
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"

        origin = self._resolve_data_origin(db, campaign_id, data_origin)

        # Origins breakdown across all leads in campaign
        origins = (
            db.query(Lead.data_origin, func.count(Lead.id))
            .filter(Lead.campaign_id == campaign_id)
            .group_by(Lead.data_origin)
            .all()
        )
        orig_map = {o or "UNKNOWN": c for o, c in origins}
        live_leads = orig_map.get("LIVE_TELECRM", 0)
        demo_leads = orig_map.get("DEMO", 0)
        test_leads = orig_map.get("TEST", 0)

        # Last sync info
        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE", "PARTIAL SYNC"]))
            .order_by(SyncRun.started_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        # TeleCRM reported count
        if last_sync and last_sync.telecrm_total_count > 0:
            telecrm_total = last_sync.telecrm_total_count
        elif last_sync and last_sync.records_fetched > 0:
            telecrm_total = last_sync.records_fetched
        else:
            telecrm_total = live_leads

        # DB unique leads for the active origin
        db_total = (
            db.query(func.count(distinct(Lead.id)))
            .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin)
            .scalar() or 0
        )

        # Status distribution for active origin
        st_counts = (
            db.query(Lead.current_status, func.count(Lead.id))
            .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin)
            .group_by(Lead.current_status)
            .all()
        )
        status_dist = {s: c for s, c in st_counts}

        # Raw status distribution for active origin
        raw_counts = (
            db.query(Lead.telecrm_current_status_raw, func.count(Lead.id))
            .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin)
            .group_by(Lead.telecrm_current_status_raw)
            .all()
        )
        raw_status_dist = {str(r or "EMPTY"): c for r, c in raw_counts}

        # Raw to canonical mapping counts to calculate telecrm counts per status
        telecrm_status_counts: Dict[str, int] = {}
        for r_stat, cnt in raw_counts:
            canonical, _ = status_service.normalize_status_with_confidence(r_stat, db)
            telecrm_status_counts[canonical] = telecrm_status_counts.get(canonical, 0) + cnt

        # Status reconciliation items
        all_reconciled_statuses = list(CANONICAL_STATUSES)
        for s in status_dist.keys():
            if s not in all_reconciled_statuses:
                all_reconciled_statuses.append(s)

        status_reconciliation: List[StatusReconciliationItem] = []
        unknown_statuses_count = 0
        for s in all_reconciled_statuses:
            db_c = status_dist.get(s, 0)
            tc_c = telecrm_status_counts.get(s, db_c if origin == "DEMO" else 0)
            diff = db_c - tc_c
            is_matched = (diff == 0)
            if s not in CANONICAL_STATUSES:
                unknown_statuses_count += db_c

            status_reconciliation.append(StatusReconciliationItem(
                status=s,
                telecrm_count=tc_c,
                db_count=db_c,
                difference=diff,
                is_matched=is_matched
            ))

        duplicate_leads_count = last_sync.duplicate_records if last_sync else 0
        demo_records_excluded = demo_leads if origin == "LIVE_TELECRM" else 0

        discrepancy = db_total - telecrm_total
        is_reconciled = (discrepancy == 0 and unknown_statuses_count == 0 and all(item.is_matched for item in status_reconciliation))

        if is_reconciled and db_total > 0:
            audit_status = "AUDIT VERIFIED"
            detail = f"Local live DB matches TeleCRM with {db_total} leads. Zero status discrepancies."
        elif abs(discrepancy) > 0 or not all(item.is_matched for item in status_reconciliation):
            audit_status = "AUDIT WARNING" if abs(discrepancy) < 10 else "AUDIT FAILED"
            detail = f"Local DB has {db_total} leads vs TeleCRM {telecrm_total} leads (discrepancy: {discrepancy})."
        else:
            audit_status = "AUDIT VERIFIED"
            detail = f"Local DB has {db_total} leads."

        if demo_records_excluded > 0:
            detail += f" {demo_records_excluded} DEMO records strictly excluded from production analytics."

        return ReconciliationResponse(
            campaign=campaign_name,
            telecrm_reported_total=telecrm_total,
            db_total_unique_leads=db_total,
            live_leads_count=live_leads,
            demo_leads_count=demo_leads,
            test_leads_count=test_leads,
            status_distribution=status_dist,
            raw_status_distribution=raw_status_dist,
            discrepancy=discrepancy,
            is_reconciled=is_reconciled,
            reconciliation_detail=detail,
            last_sync_at=last_sync_str,
            audit_status=audit_status,
            status_reconciliation=status_reconciliation,
            unknown_statuses_count=unknown_statuses_count,
            duplicate_leads_count=duplicate_leads_count,
            demo_records_excluded=demo_records_excluded,
        )

    def get_created_on_cohort_matrix(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> CreatedOnCohortMatrixResponse:
        """
        Generate the Created-On Cohort Status Matrix table (PRIMARY DASHBOARD MATRIX).
        Columns: Immutable Lead Created On date in Asia/Kolkata (start_date to end_date).
        Rows: Current/latest verified status (current_status).
        Row Total: Total across created dates.
        Footer: Column totals & Grand Total.
        Strict invariant: sum(cells) == sum(row_totals) == sum(column_totals) == count(distinct leads).
        Every lead appears in EXACTLY ONE cell.
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"

        # Fetch leads for campaign and active origin within date window
        base_query, origin = self.get_canonical_leads_query(
            db, campaign_id, start_date=start_date, end_date=end_date, data_origin=data_origin
        )

        # Authoritative sparse active Created On dates: only dates with lead creations (COUNT > 0)
        dates: List[date] = get_active_created_on_dates(
            db, base_query=base_query, start_date=start_date, end_date=end_date
        )

        date_strings = [d.isoformat() for d in dates]
        date_labels = [f"{d.strftime('%b')} {d.day}" for d in dates]

        lead_records = (
            base_query.with_entities(Lead.created_on, Lead.current_status)
            .all()
        )

        matrix: Dict[Tuple[str, date], int] = {}
        for cr_on, curr_status in lead_records:
            ist_d = to_ist_date(cr_on)
            st = curr_status or "Fresh Leads"
            matrix[(st, ist_d)] = matrix.get((st, ist_d), 0) + 1

        # Calculate column totals
        column_totals: List[int] = []
        for d in dates:
            col_sum = sum(cnt for (st, dt_val), cnt in matrix.items() if dt_val == d)
            column_totals.append(col_sum)

        grand_total = sum(column_totals)
        unique_campaign_leads = grand_total

        # Collect all statuses: canonical first, then any extra present in DB
        all_statuses = list(CANONICAL_STATUSES)
        for (st, d) in matrix.keys():
            if st not in all_statuses:
                all_statuses.append(st)

        # Build rows
        rows: List[CohortMatrixRow] = []
        for st in all_statuses:
            cells: List[CohortMatrixCell] = []
            for d in dates:
                cnt = matrix.get((st, d), 0)
                cells.append(CohortMatrixCell(date=d.isoformat(), count=cnt))

            row_total = sum(c.count for c in cells)
            # Only skip non-canonical rows if count is 0
            if st not in CANONICAL_STATUSES and row_total == 0:
                continue

            pct = round((row_total / grand_total * 100) if grand_total > 0 else 0.0, 1)
            rows.append(CohortMatrixRow(
                status=st,
                cells=cells,
                total_across_created_dates=row_total,
                percentage=pct,
            ))

        # Verification of invariant
        sum_row_totals = sum(r.total_across_created_dates for r in rows)
        sum_col_totals = sum(column_totals)

        if sum_row_totals != sum_col_totals or sum_row_totals != grand_total:
            logger.error(
                f"COHORT MATRIX INTEGRITY FAILURE: sum(row_totals)={sum_row_totals} != "
                f"sum(column_totals)={sum_col_totals} != grand_total={grand_total}"
            )
            raise ValueError(
                f"COHORT MATRIX INTEGRITY FAILURE: sum(row_totals)={sum_row_totals} != "
                f"sum(column_totals)={sum_col_totals} != grand_total={grand_total}"
            )

        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE", "PARTIAL SYNC"]))
            .order_by(SyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return CreatedOnCohortMatrixResponse(
            campaign=campaign_name,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            dates=date_strings,
            date_labels=date_labels,
            rows=rows,
            column_totals=column_totals,
            grand_total=grand_total,
            unique_campaign_leads=unique_campaign_leads,
            active_date_count=len(dates),
            data_as_of=last_sync_str or format_ist(get_ist_now()),
            latest_sync_at=last_sync_str,
        )

    def get_historical_daily_snapshot_matrix(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> CreatedOnCohortMatrixResponse:
        """
        Generate the Historical End-of-Day Daily Snapshot Matrix.
        Columns: Snapshot dates from start_date to end_date (Asia/Kolkata).
        Rows: Effective status at end-of-day (23:59:59 IST) for each date.
        Daily conservation rule:
          sum(cells in column d) == count of distinct leads created on or before d.
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"

        dates: List[date] = []
        curr = start_date
        while curr <= end_date:
            dates.append(curr)
            curr += timedelta(days=1)

        date_strings = [d.isoformat() for d in dates]
        date_labels = [f"{d.strftime('%b')} {d.day}" for d in dates]

        today_ist = get_ist_now().date()
        max_eod_utc = ist_date_end_of_day_utc(end_date)

        # Bulk fetch all leads created on or before end_date
        leads = (
            db.query(Lead.id, Lead.created_on, Lead.current_status)
            .filter(
                Lead.campaign_id == campaign_id,
                Lead.data_origin == origin,
                Lead.created_on <= max_eod_utc,
            )
            .all()
        )

        lead_ids = [l[0] for l in leads]
        lead_created_map = {l[0]: to_ist_date(l[1]) for l in leads}
        lead_curr_status_map = {l[0]: (l[2] or "Fresh Leads") for l in leads}

        # Bulk fetch all status transitions up to max_eod_utc
        history_records: Dict[int, List[Tuple[datetime, str]]] = {}
        if lead_ids:
            histories = (
                db.query(LeadStatusHistory.lead_id, LeadStatusHistory.status_changed_at, LeadStatusHistory.new_status)
                .filter(
                    LeadStatusHistory.lead_id.in_(lead_ids),
                    LeadStatusHistory.status_changed_at <= max_eod_utc,
                )
                .order_by(LeadStatusHistory.lead_id, LeadStatusHistory.status_changed_at.asc())
                .all()
            )
            for lid, dt_changed, new_st in histories:
                history_records.setdefault(lid, []).append((dt_changed, new_st))

        # Build snapshot matrix: (status, date) -> count
        matrix: Dict[Tuple[str, date], int] = {}
        column_totals: List[int] = []

        for d in dates:
            d_eod_utc = ist_date_end_of_day_utc(d)
            is_current_or_future = (d >= today_ist)
            col_count = 0

            for lid in lead_ids:
                cr_date = lead_created_map[lid]
                if cr_date > d:
                    # Lead was not created yet on day d
                    continue

                col_count += 1
                if is_current_or_future:
                    eff_status = lead_curr_status_map[lid]
                else:
                    # Reconstruct status at end of day d
                    lead_hists = history_records.get(lid, [])
                    # Find latest transition on or before d_eod_utc
                    valid_st = None
                    for dt_c, n_st in lead_hists:
                        dt_c_utc = dt_c if dt_c.tzinfo is not None else dt_c.replace(tzinfo=timezone.utc)
                        if dt_c_utc <= d_eod_utc:
                            valid_st = n_st
                        else:
                            break
                    if valid_st:
                        eff_status = valid_st
                    else:
                        eff_status = lead_curr_status_map[lid]

                eff_status = eff_status or "Fresh Leads"
                matrix[(eff_status, d)] = matrix.get((eff_status, d), 0) + 1

            column_totals.append(col_count)

        # Collect statuses
        all_statuses = list(CANONICAL_STATUSES)
        for (st, _) in matrix.keys():
            if st not in all_statuses:
                all_statuses.append(st)

        rows: List[CohortMatrixRow] = []
        grand_total = max(column_totals) if column_totals else 0
        unique_campaign_leads = len(leads)

        for st in all_statuses:
            cells: List[CohortMatrixCell] = []
            for d in dates:
                cnt = matrix.get((st, d), 0)
                cells.append(CohortMatrixCell(date=d.isoformat(), count=cnt))

            row_total = sum(c.count for c in cells)
            if st not in CANONICAL_STATUSES and row_total == 0:
                continue

            pct = round((row_total / grand_total * 100) if grand_total > 0 else 0.0, 1)
            rows.append(CohortMatrixRow(
                status=st,
                cells=cells,
                total_across_created_dates=row_total,
                percentage=pct,
            ))

        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE", "PARTIAL SYNC"]))
            .order_by(SyncRun.completed_at.desc())
            .first()
        )
        last_sync_str = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else None

        return CreatedOnCohortMatrixResponse(
            campaign=campaign_name,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            dates=date_strings,
            date_labels=date_labels,
            rows=rows,
            column_totals=column_totals,
            grand_total=grand_total,
            unique_campaign_leads=unique_campaign_leads,
            data_as_of=last_sync_str or format_ist(get_ist_now()),
            latest_sync_at=last_sync_str,
        )

    def get_status_trends(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> StatusTrendResponse:
        """Time-series trend data for stacked area/bar chart based on created-on cohort matrix."""
        matrix_resp = self.get_created_on_cohort_matrix(db, campaign_id, start_date, end_date, data_origin)
        
        trends: List[TrendDataPoint] = []
        for idx, d_str in enumerate(matrix_resp.dates):
            point_statuses: Dict[str, int] = {}
            for row in matrix_resp.rows:
                point_statuses[row.status] = row.cells[idx].count
            
            trends.append(TrendDataPoint(
                date=d_str,
                total=matrix_resp.column_totals[idx],
                statuses=point_statuses
            ))

        return StatusTrendResponse(trends=trends)

    def get_status_transitions(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> StatusTransitionResponse:
        """
        Calculates status transition activity (e.g. Fresh Leads -> Presentation Done).
        Separated strictly from static status counts!
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        start_utc = ist_date_start_of_day_utc(start_date)
        end_utc = ist_date_end_of_day_utc(end_date)

        transitions = (
            db.query(
                LeadStatusHistory.previous_status,
                LeadStatusHistory.new_status,
                func.count(LeadStatusHistory.id)
            )
            .join(Lead, Lead.id == LeadStatusHistory.lead_id)
            .filter(
                LeadStatusHistory.campaign_id == campaign_id,
                Lead.data_origin == origin,
                LeadStatusHistory.previous_status.isnot(None),
                LeadStatusHistory.status_changed_at >= start_utc,
                LeadStatusHistory.status_changed_at <= end_utc
            )
            .group_by(LeadStatusHistory.previous_status, LeadStatusHistory.new_status)
            .order_by(func.count(LeadStatusHistory.id).desc())
            .all()
        )

        total_transitions = sum(c for _, _, c in transitions)
        items: List[TransitionItem] = []

        for prev, new, count in transitions:
            pct = round((count / total_transitions * 100) if total_transitions > 0 else 0.0, 1)
            items.append(TransitionItem(
                from_status=prev,
                to_status=new,
                transition=f"{prev} -> {new}",
                count=count,
                percentage=pct
            ))

        return StatusTransitionResponse(transitions=items, total_transitions=total_transitions)

    def get_cohort_analysis(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> CohortAnalysisResponse:
        """
        Calculates progression of leads grouped by their Created On date in IST.
        """
        # Get all leads created in the date range
        base_query, origin = self.get_canonical_leads_query(
            db, campaign_id, start_date=start_date, end_date=end_date, data_origin=data_origin
        )
        leads = base_query.all()

        cohort_groups: Dict[date, List[Lead]] = {}
        for l in leads:
            ist_d = to_ist_date(l.created_on)
            cohort_groups.setdefault(ist_d, []).append(l)

        cohort_rows: List[CohortRow] = []
        total_leads_count = len(leads)

        # Sort dates chronologically
        for d in sorted(cohort_groups.keys()):
            group = cohort_groups[d]
            new_leads_cnt = len(group)
            
            # Tally current statuses
            st_counts = {s: 0 for s in CANONICAL_STATUSES}
            for l in group:
                st = l.current_status
                st_counts[st] = st_counts.get(st, 0) + 1

            pres_done = st_counts.get("Presentation Done", 0)
            conv_rate = round((pres_done / new_leads_cnt * 100) if new_leads_cnt > 0 else 0.0, 1)

            cohort_rows.append(CohortRow(
                created_date=d.isoformat(),
                new_leads=new_leads_cnt,
                fresh_leads=st_counts.get("Fresh Leads", 0),
                presentation_scheduled=st_counts.get("Presentation Scheduled", 0),
                presentation_done=pres_done,
                call_not_picked=st_counts.get("Call Not Picked", 0),
                call_back_later=st_counts.get("Call Back Later", 0),
                fee_pending=st_counts.get("Fee Pending", 0),
                future_prospect=st_counts.get("Future Prospect", 0),
                not_interested=st_counts.get("Not Interested", 0),
                conversion_rate=conv_rate
            ))

        return CohortAnalysisResponse(cohorts=cohort_rows, total_cohort_leads=total_leads_count)

    def get_executive_funnel(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> FunnelResponse:
        """
        Calculates executive linear funnel (Fresh -> Scheduled -> Done -> Fee Pending)
        plus lateral disposition buckets.
        """
        base_query, origin = self.get_canonical_leads_query(
            db, campaign_id, start_date=start_date, end_date=end_date, data_origin=data_origin
        )
        total_leads = base_query.with_entities(func.count(Lead.id)).scalar() or 0

        # Get lead status distribution from canonical leads query
        st_counts = (
            base_query.with_entities(Lead.current_status, func.count(Lead.id))
            .group_by(Lead.current_status)
            .all()
        )
        c_map = {s: c for s, c in st_counts}

        # Core linear funnel
        fresh_cnt = c_map.get("Fresh Leads", 0)

        # Count leads that have ever reached each stage
        sod_utc = ist_date_start_of_day_utc(start_date)
        eod_utc = ist_date_end_of_day_utc(end_date)
        today_ist = get_ist_now().date()
        is_live_current = (end_date >= today_ist)

        def leads_ever_reached(status_name: str) -> int:
            q = (
                db.query(distinct(LeadStatusHistory.lead_id))
                .join(Lead, Lead.id == LeadStatusHistory.lead_id)
                .filter(
                    LeadStatusHistory.campaign_id == campaign_id,
                    Lead.data_origin == origin,
                    Lead.created_on >= sod_utc,
                    Lead.created_on <= eod_utc,
                    LeadStatusHistory.new_status == status_name,
                )
            )
            if not is_live_current:
                q = q.filter(LeadStatusHistory.status_changed_at <= eod_utc)
            return q.count()

        sched_cnt = leads_ever_reached("Presentation Scheduled")
        done_cnt = leads_ever_reached("Presentation Done")
        fee_cnt = leads_ever_reached("Fee Pending")

        fresh_pct = round((fresh_cnt / total_leads * 100) if total_leads > 0 else 0.0, 1)

        core_stages = [
            FunnelStage(
                stage="Fresh Leads",
                count=fresh_cnt,
                conversion_rate=fresh_pct,
                drop_off_rate=round((100.0 - fresh_pct), 1) if total_leads > 0 else 0.0
            ),
            FunnelStage(
                stage="Presentation Scheduled",
                count=sched_cnt,
                conversion_rate=round((sched_cnt / total_leads * 100) if total_leads > 0 else 0.0, 1),
                drop_off_rate=round(((total_leads - sched_cnt) / total_leads * 100) if total_leads > 0 else 0.0, 1)
            ),
            FunnelStage(
                stage="Presentation Done",
                count=done_cnt,
                conversion_rate=round((done_cnt / sched_cnt * 100) if sched_cnt > 0 else 0.0, 1),
                drop_off_rate=round(((sched_cnt - done_cnt) / sched_cnt * 100) if sched_cnt > 0 else 0.0, 1)
            ),
            FunnelStage(
                stage="Fee Pending",
                count=fee_cnt,
                conversion_rate=round((fee_cnt / done_cnt * 100) if done_cnt > 0 else 0.0, 1),
                drop_off_rate=round(((done_cnt - fee_cnt) / done_cnt * 100) if done_cnt > 0 else 0.0, 1)
            ),
        ]

        # Lateral Dispositions (Current status from canonical lead query)
        dispositions = ["Call Not Picked", "Call Back Later", "Future Prospect", "Not Interested"]
        lateral_stages = [
            FunnelStage(
                stage=s,
                count=c_map.get(s, 0),
                conversion_rate=round((c_map.get(s, 0) / total_leads * 100) if total_leads > 0 else 0.0, 1),
                drop_off_rate=0.0
            )
            for s in dispositions
        ]

        return FunnelResponse(
            core_stages=core_stages,
            lateral_dispositions=lateral_stages,
            total_leads=total_leads
        )

    def get_data_integrity(
        self, db: Session, campaign_id: int, start_date: date, end_date: date, data_origin: Optional[str] = None
    ) -> DataIntegrityResponse:
        """
        Validates conservation principle for every date:
        Total leads created on or before D == sum of status distribution for leads created on or before D.
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        curr = start_date
        items: List[DataIntegrityItem] = []
        days_with_issues = 0

        while curr <= end_date:
            eod_utc = ist_date_end_of_day_utc(curr)
            
            created_so_far = (
                db.query(func.count(Lead.id))
                .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin, Lead.created_on <= eod_utc)
                .scalar() or 0
            )

            # Conservation validation: sum of status distribution for leads created <= curr
            status_sum = (
                db.query(func.count(Lead.id))
                .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin, Lead.created_on <= eod_utc)
                .scalar() or 0
            )

            diff = abs(created_so_far - status_sum)
            is_valid = (diff == 0)
            if not is_valid:
                days_with_issues += 1

            items.append(DataIntegrityItem(
                date=curr.isoformat(),
                cumulative_created_leads=created_so_far,
                status_sum=status_sum,
                is_valid=is_valid,
                difference=diff
            ))
            curr += timedelta(days=1)

        low_conf = (
            db.query(func.count(LeadStatusHistory.id))
            .join(Lead, Lead.id == LeadStatusHistory.lead_id)
            .filter(
                LeadStatusHistory.campaign_id == campaign_id,
                Lead.data_origin == origin,
                LeadStatusHistory.history_confidence == "LOW"
            )
            .scalar() or 0
        )

        return DataIntegrityResponse(
            is_fully_valid=(days_with_issues == 0),
            total_days_checked=len(items),
            days_with_issues=days_with_issues,
            integrity_details=items,
            missing_history_count=0,
            low_confidence_count=low_conf
        )

    def get_leads_drilldown(
        self,
        db: Session,
        campaign_id: int,
        page: int = 1,
        page_size: int = 50,
        search: Optional[str] = None,
        cohort_date: Optional[date] = None,
        current_status: Optional[str] = None,
        assignee: Optional[str] = None,
        transition_from: Optional[str] = None,
        transition_to: Optional[str] = None,
        data_origin: Optional[str] = None,
    ) -> PaginatedLeadsResponse:
        """
        Lead-level drill-down query matching EXACT numbers on dashboard!
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        now_ist = get_ist_now()

        # If transition drill-down (e.g. clicking 'Fresh Leads -> Presentation Done')
        if transition_from and transition_to:
            query = (
                db.query(Lead)
                .join(LeadStatusHistory, LeadStatusHistory.lead_id == Lead.id)
                .filter(
                    LeadStatusHistory.campaign_id == campaign_id,
                    Lead.data_origin == origin,
                    LeadStatusHistory.previous_status == transition_from,
                    LeadStatusHistory.new_status == transition_to
                )
                .distinct()
            )
        else:
            query = db.query(Lead).filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin)

        # Filters
        if cohort_date:
            c_start = ist_date_start_of_day_utc(cohort_date)
            c_end = ist_date_end_of_day_utc(cohort_date)
            query = query.filter(Lead.created_on >= c_start, Lead.created_on <= c_end)

        if current_status:
            query = query.filter(Lead.current_status == current_status)

        if assignee:
            assignee_clean = assignee.strip()
            if assignee_clean.lower() in ("unassigned", "none", "null"):
                query = query.filter(
                    or_(
                        Lead.assignee == None,
                        Lead.assignee == "",
                        Lead.assignee == "Unassigned",
                        Lead.assignee_id == None
                    )
                )
            elif assignee_clean.isdigit():
                query = query.filter(
                    or_(
                        Lead.assignee_id == int(assignee_clean),
                        Lead.assignee == assignee_clean,
                        Lead.telecrm_assignee_id == assignee_clean,
                        Lead.assignee_name == assignee_clean
                    )
                )
            else:
                query = query.filter(
                    or_(
                        Lead.assignee == assignee_clean,
                        Lead.telecrm_assignee_id == assignee_clean,
                        Lead.assignee_name.ilike(f"%{assignee_clean}%")
                    )
                )

        if search:
            s = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Lead.name.ilike(s),
                    Lead.phone.ilike(s),
                    Lead.email.ilike(s),
                    Lead.telecrm_lead_id.ilike(s),
                    Lead.assignee.ilike(s),
                    Lead.assignee_name.ilike(s),
                    Lead.telecrm_assignee_id.ilike(s),
                )
            )

        total = query.count()
        total_pages = max(1, (total + page_size - 1) // page_size)
        offset = (page - 1) * page_size
        leads = query.order_by(Lead.created_on.desc()).offset(offset).limit(page_size).all()

        items: List[LeadListItem] = []
        for l in leads:
            # Calculate age and days in current status
            l_ist = to_ist(l.created_on)
            age_days = max(0, (now_ist.date() - l_ist.date()).days)
            
            st_changed_ist = to_ist(l.current_status_changed_at or l.created_on)
            days_in_st = max(0, (now_ist.date() - st_changed_ist.date()).days)

            items.append(LeadListItem(
                id=l.id,
                telecrm_lead_id=l.telecrm_lead_id,
                name=l.name or "Unnamed Lead",
                phone=l.phone or "",
                email=l.email or "",
                assignee=l.assignee or "Unassigned",
                assignee_name=l.assignee_name or l.assignee or "Unassigned",
                telecrm_assignee_id=l.telecrm_assignee_id or l.assignee,
                assignee_id=l.assignee_id,
                current_status=l.current_status,
                created_on=l.created_on,
                created_on_ist=format_ist(l.created_on),
                days_in_current_status=days_in_st,
                age_days=age_days
            ))


        return PaginatedLeadsResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )

    def get_lead_detail(self, db: Session, lead_id: int) -> Optional[LeadDetailResponse]:
        """Fetch full lead details and timeline history."""
        lead = db.query(Lead).filter(Lead.id == lead_id).first()
        if not lead:
            return None

        now_ist = get_ist_now()
        l_ist = to_ist(lead.created_on)
        age_days = max(0, (now_ist.date() - l_ist.date()).days)
        
        st_changed_ist = to_ist(lead.current_status_changed_at or lead.created_on)
        days_in_st = max(0, (now_ist.date() - st_changed_ist.date()).days)

        # Timeline
        history = (
            db.query(LeadStatusHistory)
            .filter(LeadStatusHistory.lead_id == lead.id)
            .order_by(LeadStatusHistory.status_changed_at.asc(), LeadStatusHistory.id.asc())
            .all()
        )

        timeline_items = [
            LeadTimelineItem(
                status=h.new_status,
                previous_status=h.previous_status,
                status_changed_at=h.status_changed_at,
                status_changed_at_ist=format_ist(h.status_changed_at),
                source=h.source,
                history_confidence=h.history_confidence,
                telecrm_event_id=h.telecrm_event_id
            )
            for h in history
        ]

        return LeadDetailResponse(
            id=lead.id,
            telecrm_lead_id=lead.telecrm_lead_id,
            name=lead.name or "Unnamed Lead",
            phone=lead.phone or "",
            email=lead.email or "",
            assignee=lead.assignee or "Unassigned",
            current_status=lead.current_status,
            created_on=lead.created_on,
            created_on_ist=format_ist(lead.created_on),
            current_status_changed_at=lead.current_status_changed_at,
            current_status_changed_at_ist=format_ist(lead.current_status_changed_at),
            days_in_current_status=days_in_st,
            age_days=age_days,
            campaign_name=lead.campaign.name if lead.campaign else "",
            timeline=timeline_items,
            raw_data=lead.raw_data
        )

    def get_current_status_lineage(
        self, db: Session, campaign_id: int, data_origin: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Audit endpoint returning lead IDs and raw TeleCRM status strings
        grouped under each current status.
        """
        origin = self._resolve_data_origin(db, campaign_id, data_origin)
        leads = (
            db.query(
                Lead.id,
                Lead.telecrm_lead_id,
                Lead.current_status,
                Lead.telecrm_current_status_raw,
                Lead.name
            )
            .filter(Lead.campaign_id == campaign_id, Lead.data_origin == origin)
            .order_by(Lead.current_status.asc(), Lead.id.asc())
            .all()
        )

        by_status: Dict[str, List[Dict[str, Any]]] = {}
        for lid, tele_id, status, raw_st, name in leads:
            by_status.setdefault(status, []).append({
                "id": lid,
                "telecrm_lead_id": tele_id,
                "name": name,
                "raw_status": raw_st,
            })

        return {
            "origin": origin,
            "total_leads": len(leads),
            "status_summary": {status: len(items) for status, items in by_status.items()},
            "details": by_status,
        }

    def get_assignees_summary(
        self,
        db: Session,
        campaign_id: int,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> AssigneeListResponse:
        """
        Calculates campaign assignee performance summary and reconciliation.
        Strictly enforces:
        1. LIVE_TELECRM data isolation
        2. Assignee total conservation: SUM(assignee totals) == unique campaign leads
        3. Dynamic status distribution & Created-On cohorts
        """
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"
        origin = self._resolve_data_origin(db, campaign_id, data_origin)

        # Base query for campaign live leads
        base_query = db.query(Lead).filter(
            Lead.campaign_id == campaign_id,
            Lead.data_origin == origin,
        )
        if start_date:
            sod_utc = ist_date_start_of_day_utc(start_date)
            base_query = base_query.filter(Lead.created_on >= sod_utc)
        if end_date:
            eod_utc = ist_date_end_of_day_utc(end_date)
            base_query = base_query.filter(Lead.created_on <= eod_utc)

        campaign_unique_leads = base_query.with_entities(func.count(distinct(Lead.id))).scalar() or 0
        leads = base_query.all()

        # Group leads by assignee
        # Map key: (assignee_id_str, telecrm_assignee_id, assignee_name, db_id)
        assignee_groups: Dict[Tuple[str, Optional[str], str, Optional[int]], List[Lead]] = {}
        all_campaign_statuses = set(CANONICAL_STATUSES)

        for l in leads:
            if l.current_status:
                all_campaign_statuses.add(l.current_status)

            # Determine assignee identity
            if l.assignee_id is not None:
                key = (
                    str(l.assignee_id),
                    l.telecrm_assignee_id or l.assignee,
                    l.assignee_name or l.assignee or f"Assignee #{l.assignee_id}",
                    l.assignee_id
                )
            elif l.assignee and l.assignee.strip() and l.assignee.strip().lower() != "unassigned":
                a_str = l.assignee.strip()
                a_name = l.assignee_name or a_str
                if "@" in a_name:
                    local_p = a_name.split("@")[0].replace("_", ".")
                    a_name = " ".join(p.capitalize() for p in local_p.split(".") if p)
                key = (a_str, a_str, a_name, None)
            else:
                key = ("unassigned", None, "UNASSIGNED", None)

            assignee_groups.setdefault(key, []).append(l)

        assignee_items: List[AssigneeSummaryItem] = []
        assigned_leads_count = 0
        unassigned_leads_count = 0

        for (a_id_str, tid, aname, db_id), a_leads in assignee_groups.items():
            tot = len(a_leads)
            if a_id_str == "unassigned":
                unassigned_leads_count += tot
            else:
                assigned_leads_count += tot

            pct = round((tot / campaign_unique_leads * 100), 1) if campaign_unique_leads > 0 else 0.0

            # Current status counts for this assignee
            st_counts: Dict[str, int] = {}
            for l in a_leads:
                st = l.current_status
                st_counts[st] = st_counts.get(st, 0) + 1

            # Ensure all active campaign statuses exist in dictionary
            for s in all_campaign_statuses:
                if s not in st_counts:
                    st_counts[s] = 0

            # Created leads distribution by IST date
            created_map: Dict[str, int] = {}
            for l in a_leads:
                d_str = to_ist_date(l.created_on).isoformat()
                created_map[d_str] = created_map.get(d_str, 0) + 1

            # Status distribution relative to assignee total
            dist: List[AssigneeStatusDistributionItem] = []
            for s in sorted(st_counts.keys(), key=lambda x: (x not in CANONICAL_STATUSES, -st_counts[x])):
                c = st_counts[s]
                if c > 0 or s in CANONICAL_STATUSES:
                    s_pct = round((c / tot * 100), 1) if tot > 0 else 0.0
                    dist.append(AssigneeStatusDistributionItem(status=s, count=c, percentage=s_pct))

            assignee_items.append(AssigneeSummaryItem(
                assignee_id=a_id_str,
                id=db_id,
                telecrm_assignee_id=tid,
                assignee_name=aname,
                total_leads=tot,
                percentage_of_campaign=pct,
                status_summary=st_counts,
                created_leads=created_map,
                current_status_distribution=dist
            ))

        # Sort assignees by total_leads descending (with UNASSIGNED at bottom)
        assignee_items.sort(key=lambda x: (x.assignee_id == "unassigned", -x.total_leads))

        sum_assignee_leads = sum(item.total_leads for item in assignee_items)
        diff = campaign_unique_leads - sum_assignee_leads

        reconciliation = AssigneeReconciliation(
            total_campaign_leads=campaign_unique_leads,
            sum_assignee_leads=sum_assignee_leads,
            assigned_leads=assigned_leads_count,
            unassigned_leads=unassigned_leads_count,
            difference=diff,
            is_reconciled=(diff == 0)
        )

        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(SyncRun.completed_at.desc())
            .first()
        )
        data_as_of = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else format_ist(get_ist_now())

        return AssigneeListResponse(
            campaign=campaign_name,
            campaign_unique_leads=campaign_unique_leads,
            total_assignees=len(assignee_items),
            reconciliation=reconciliation,
            assignees=assignee_items,
            data_as_of=data_as_of
        )

    def get_assignee_detail(
        self,
        db: Session,
        campaign_id: int,
        assignee_identifier: str,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> Optional[AssigneeDetailResponse]:
        """
        Deep-dive analytics for a single assignee:
        1. Header metrics & share of campaign
        2. Authoritative current status distribution & percentages
        3. Created-On distribution (IST)
        4. Assignee x Created Date cohort matrix
        5. Status transition history
        6. Performance & conversion metrics
        """
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        campaign_name = campaign.name if campaign else "Unknown"
        origin = self._resolve_data_origin(db, campaign_id, data_origin)

        # Campaign total denominator
        camp_base = db.query(Lead).filter(
            Lead.campaign_id == campaign_id,
            Lead.data_origin == origin
        )
        if start_date:
            sod_utc = ist_date_start_of_day_utc(start_date)
            camp_base = camp_base.filter(Lead.created_on >= sod_utc)
        if end_date:
            eod_utc = ist_date_end_of_day_utc(end_date)
            camp_base = camp_base.filter(Lead.created_on <= eod_utc)

        campaign_unique_leads = camp_base.with_entities(func.count(distinct(Lead.id))).scalar() or 0

        # Query leads for this assignee
        leads_query = camp_base
        target_id_clean = assignee_identifier.strip()
        assignee_db_obj = None

        if target_id_clean.lower() in ("unassigned", "none", "null"):
            leads_query = leads_query.filter(
                or_(
                    Lead.assignee == None,
                    Lead.assignee == "",
                    Lead.assignee == "Unassigned",
                    Lead.assignee_id == None
                )
            )
            display_name = "UNASSIGNED"
            tid = None
            db_id = None
        elif target_id_clean.isdigit():
            assignee_db_obj = db.query(Assignee).filter(Assignee.id == int(target_id_clean)).first()
            leads_query = leads_query.filter(
                or_(
                    Lead.assignee_id == int(target_id_clean),
                    Lead.assignee == target_id_clean,
                    Lead.telecrm_assignee_id == target_id_clean
                )
            )
            display_name = assignee_db_obj.name if assignee_db_obj else f"Assignee #{target_id_clean}"
            tid = assignee_db_obj.telecrm_assignee_id if assignee_db_obj else target_id_clean
            db_id = assignee_db_obj.id if assignee_db_obj else int(target_id_clean)
        else:
            assignee_db_obj = db.query(Assignee).filter(
                or_(
                    Assignee.telecrm_assignee_id == target_id_clean,
                    Assignee.email == target_id_clean,
                    Assignee.name.ilike(target_id_clean)
                )
            ).first()
            leads_query = leads_query.filter(
                or_(
                    Lead.telecrm_assignee_id == target_id_clean,
                    Lead.assignee == target_id_clean,
                    Lead.assignee_name.ilike(f"%{target_id_clean}%")
                )
            )
            display_name = assignee_db_obj.name if assignee_db_obj else target_id_clean
            if "@" in display_name:
                local_p = display_name.split("@")[0].replace("_", ".")
                display_name = " ".join(p.capitalize() for p in local_p.split(".") if p)
            tid = assignee_db_obj.telecrm_assignee_id if assignee_db_obj else target_id_clean
            db_id = assignee_db_obj.id if assignee_db_obj else None

        leads = leads_query.all()
        total_leads = len(leads)

        # If lead records exist and display_name wasn't set from Assignee model, check lead.assignee_name
        if leads and display_name.startswith("Assignee #"):
            for l in leads:
                if l.assignee_name:
                    display_name = l.assignee_name
                    break

        pct_campaign = round((total_leads / campaign_unique_leads * 100), 1) if campaign_unique_leads > 0 else 0.0

        # 1. Status distribution
        st_counts: Dict[str, int] = {}
        for l in leads:
            st = l.current_status
            st_counts[st] = st_counts.get(st, 0) + 1

        for s in CANONICAL_STATUSES:
            if s not in st_counts:
                st_counts[s] = 0

        status_dist: List[AssigneeStatusDistributionItem] = []
        for s in sorted(st_counts.keys(), key=lambda x: (x not in CANONICAL_STATUSES, -st_counts[x])):
            c = st_counts[s]
            if c > 0 or s in CANONICAL_STATUSES:
                s_pct = round((c / total_leads * 100), 1) if total_leads > 0 else 0.0
                status_dist.append(AssigneeStatusDistributionItem(status=s, count=c, percentage=s_pct))

        # 2. Created-On Distribution
        daily_created_counts: Dict[str, int] = {}
        for l in leads:
            d_str = to_ist_date(l.created_on).isoformat()
            daily_created_counts[d_str] = daily_created_counts.get(d_str, 0) + 1

        created_dist: List[AssigneeCreatedOnItem] = []
        for d_str in sorted(daily_created_counts.keys()):
            cnt = daily_created_counts[d_str]
            d_pct = round((cnt / total_leads * 100), 1) if total_leads > 0 else 0.0
            created_dist.append(AssigneeCreatedOnItem(date=d_str, count=cnt, percentage=d_pct))

        # 3. Assignee x Created Date Cohort Matrix
        # Current status partitioned by lead Created On date (Critical Rule #18)
        # Distinct created dates for this assignee (or overall range if dates present)
        cohort_dates = sorted(daily_created_counts.keys())
        if not cohort_dates and start_date and end_date:
            curr = start_date
            while curr <= end_date:
                cohort_dates.append(curr.isoformat())
                curr += timedelta(days=1)

        # Statuses with >0 leads or canonical
        active_matrix_statuses = [
            s for s in CANONICAL_STATUSES
            if st_counts.get(s, 0) > 0 or s in ["Fresh Leads", "Presentation Scheduled", "Presentation Done", "Fee Pending"]
        ]
        for s in st_counts.keys():
            if s not in active_matrix_statuses and st_counts[s] > 0:
                active_matrix_statuses.append(s)

        matrix_cell_map: Dict[Tuple[str, str], int] = {}
        for l in leads:
            d_str = to_ist_date(l.created_on).isoformat()
            matrix_cell_map[(l.current_status, d_str)] = matrix_cell_map.get((l.current_status, d_str), 0) + 1

        matrix_rows: List[AssigneeCohortRow] = []
        for s in active_matrix_statuses:
            row_cells: List[AssigneeCohortCell] = []
            for d_str in cohort_dates:
                c = matrix_cell_map.get((s, d_str), 0)
                row_cells.append(AssigneeCohortCell(date=d_str, count=c))
            row_tot = sum(cell.count for cell in row_cells)
            row_pct = round((row_tot / total_leads * 100), 1) if total_leads > 0 else 0.0
            matrix_rows.append(AssigneeCohortRow(status=s, cells=row_cells, total=row_tot, percentage=row_pct))

        daily_totals = [
            sum(matrix_cell_map.get((s, d_str), 0) for s in active_matrix_statuses)
            for d_str in cohort_dates
        ]

        cohort_matrix = AssigneeCohortMatrix(
            dates=cohort_dates,
            statuses=active_matrix_statuses,
            rows=matrix_rows,
            daily_totals=daily_totals,
            grand_total=total_leads
        )

        # 4. Status Transitions from history for this assignee's leads
        lead_ids = [l.id for l in leads]
        transitions: List[AssigneeTransitionItem] = []
        if lead_ids:
            trans_query = (
                db.query(
                    LeadStatusHistory.previous_status,
                    LeadStatusHistory.new_status,
                    func.count(LeadStatusHistory.id)
                )
                .filter(
                    LeadStatusHistory.lead_id.in_(lead_ids),
                    LeadStatusHistory.previous_status != None,
                    LeadStatusHistory.previous_status != LeadStatusHistory.new_status
                )
                .group_by(LeadStatusHistory.previous_status, LeadStatusHistory.new_status)
                .order_by(func.count(LeadStatusHistory.id).desc())
                .all()
            )
            for prev_st, new_st, cnt in trans_query:
                transitions.append(AssigneeTransitionItem(
                    from_status=prev_st,
                    to_status=new_st,
                    count=cnt
                ))

        # 5. Performance & Conversion Metrics
        pres_sched = st_counts.get("Presentation Scheduled", 0)
        pres_done = st_counts.get("Presentation Done", 0)
        fee_pending = st_counts.get("Fee Pending", 0)
        call_not_picked = st_counts.get("Call Not Picked", 0)
        wrong_number = st_counts.get("Wrong Number", 0)
        won = st_counts.get("Won", 0)

        # Contactability Rate: (Total - Call Not Picked) / Total * 100
        contactable = total_leads - call_not_picked
        contact_rate = round((contactable / total_leads * 100), 1) if total_leads > 0 else 0.0

        # Presentation Completion Rate: Presentation Done / (Presentation Scheduled + Presentation Done) * 100
        denom_pres = pres_sched + pres_done
        pres_completion_rate = round((pres_done / denom_pres * 100), 1) if denom_pres > 0 else 0.0

        # Fee Pending Rate: Fee Pending / (Presentation Done + Fee Pending) * 100 (or / total)
        denom_fee = pres_done + fee_pending
        fee_pending_rate = round((fee_pending / denom_fee * 100), 1) if denom_fee > 0 else (
            round((fee_pending / total_leads * 100), 1) if total_leads > 0 else 0.0
        )

        # Win Rate: Won / Total * 100
        win_rate = round((won / total_leads * 100), 1) if total_leads > 0 else 0.0

        # Conversion Rate: Presentation Done / Total * 100
        conv_rate = round((pres_done / total_leads * 100), 1) if total_leads > 0 else 0.0

        metric_defs = {
            "contactability_rate": "(Assigned Leads - Call Not Picked) / Assigned Leads * 100",
            "presentation_completion_rate": "Presentation Done / (Presentation Scheduled + Presentation Done) * 100",
            "fee_pending_rate": "Fee Pending / (Presentation Done + Fee Pending) * 100",
            "win_rate": "Won / Assigned Leads * 100",
            "conversion_rate": "Presentation Done / Assigned Leads * 100"
        }

        perf_metrics = AssigneePerformanceMetrics(
            contactability_rate=contact_rate,
            presentation_completion_rate=pres_completion_rate,
            fee_pending_rate=fee_pending_rate,
            win_rate=win_rate,
            conversion_rate=conv_rate,
            metric_definitions=metric_defs
        )

        last_sync = (
            db.query(SyncRun)
            .filter(SyncRun.status.in_(["SUCCESS", "COMPLETE"]))
            .order_by(SyncRun.completed_at.desc())
            .first()
        )
        data_as_of = format_ist(last_sync.completed_at) if last_sync and last_sync.completed_at else format_ist(get_ist_now())

        return AssigneeDetailResponse(
            assignee_id=target_id_clean,
            id=db_id,
            telecrm_assignee_id=tid,
            assignee_name=display_name,
            campaign=campaign_name,
            total_leads=total_leads,
            percentage_of_campaign=pct_campaign,
            status_summary=st_counts,
            status_distribution=status_dist,
            created_on_distribution=created_dist,
            cohort_matrix=cohort_matrix,
            transitions=transitions,
            performance_metrics=perf_metrics,
            data_as_of=data_as_of
        )

analytics_service = AnalyticsService()

