"""
Authoritative Central Export Service for TeleCRM Campaign Intelligence.
Consolidates business analytics from AnalyticsService and OrganicAnalyticsService,
builds standardized ReportPayload instances, and dispatches to format-specific exporters.
Zero duplication of business logic; 100% mathematical consistency with the dashboard.
"""
import re
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.config import settings
from app.core.timezone import format_ist, get_ist_now, to_ist_date
from app.models.campaign import Campaign
from app.models.lead import Lead
from app.models.lead_status_history import LeadStatusHistory
from app.models.sync_run import SyncRun
from app.services.analytics_service import analytics_service
from app.services.organic_analytics_service import organic_analytics_service
from app.services.export.report_schema import (
    ChartSpec,
    KpiItem,
    ReportMetadata,
    ReportPayload,
    ReportTable,
    ReportTableCell,
    ReportTableRow,
)
from app.services.export.pdf_exporter import PdfExporter
from app.services.export.csv_exporter import CsvExporter
from app.services.export.docx_exporter import DocxExporter
from app.services.export.xlsx_exporter import XlsxExporter


def sanitize_filename(name: str) -> str:
    """Sanitize string for safe filenames across all operating systems."""
    # Replace illegal chars: / \ : * ? " < > | and spaces
    clean = re.sub(r'[/\\:*?"<>|]', '', name)
    clean = re.sub(r'\s+', '_', clean.strip())
    return clean[:80]


class ExportService:

    # -------------------------------------------------------------------------
    # Format Dispatcher
    # -------------------------------------------------------------------------
    @staticmethod
    def render_format(payload: ReportPayload, fmt: str) -> Tuple[bytes, str, str]:
        """
        Renders the ReportPayload in the requested format.
        Returns (content_bytes, content_type, filename).
        """
        fmt = (fmt or "csv").lower().strip()
        base_name = payload.filename_base

        if fmt == "pdf":
            content = PdfExporter.generate(payload)
            media_type = "application/pdf"
            filename = f"{base_name}.pdf"
        elif fmt in ("docx", "word"):
            content = DocxExporter.generate(payload)
            media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            filename = f"{base_name}.docx"
        elif fmt in ("xlsx", "excel"):
            content = XlsxExporter.generate(payload)
            media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            filename = f"{base_name}.xlsx"
        else:
            # Default to CSV
            content = CsvExporter.generate(payload)
            media_type = "text/csv; charset=utf-8"
            filename = f"{base_name}.csv"

        return content, media_type, filename

    # -------------------------------------------------------------------------
    # Report Builders
    # -------------------------------------------------------------------------
    def build_overview_report(
        self,
        db: Session,
        campaign: Campaign,
        start_date: date,
        end_date: date,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Executive Overview Performance Report."""
        now_ist = format_ist(get_ist_now())
        summary = analytics_service.get_summary(db, campaign.id, start_date, end_date, data_origin)
        matrix = analytics_service.get_created_on_cohort_matrix(db, campaign.id, start_date, end_date, data_origin)
        curr_dist = analytics_service.get_current_status_distribution(db, campaign.id, data_origin)
        funnel = analytics_service.get_executive_funnel(db, campaign.id, start_date, end_date, data_origin)

        is_demo = bool(summary.data_origin_breakdown.get("DEMO"))
        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}"
        safe_camp = sanitize_filename(campaign.name)
        safe_date = end_date.strftime("%Y%m%d")

        meta = ReportMetadata(
            title="TeleCRM Campaign Intelligence Executive Report",
            report_type="overview",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label=date_str,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            data_origin="DEMO" if is_demo else "LIVE_TELECRM",
            is_demo_mode=is_demo,
            data_as_of=summary.data_as_of or now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Campaign": campaign.name, "Date Range": date_str},
        )

        kpis = [
            KpiItem(label="Total Unique Leads", value=summary.total_leads, subtext="Distinct Campaign Leads", color="#5B8DEF"),
            KpiItem(label="Presentation Done", value=summary.presentation_done, subtext=f"{summary.presentation_completion_rate}% Completion", color="#3DD68C"),
            KpiItem(label="Scheduled", value=summary.presentation_scheduled, subtext="Active Pipeline", color="#818CF8"),
            KpiItem(label="Fee Pending", value=summary.fee_pending, subtext=f"{summary.fee_pending_rate}% Conversion", color="#C084FC"),
            KpiItem(label="Call Not Picked", value=summary.call_not_picked, subtext="Needs Follow-up", color="#F59E0B"),
            KpiItem(label="Call Back Later", value=summary.call_back_later, subtext="Callback Queue", color="#FB923C"),
        ]

        tables = []

        # Table 1: Current Status Distribution
        status_rows = []
        for item in curr_dist.distribution:
            status_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=item.status, align="left"),
                ReportTableCell(value=item.count, align="right"),
                ReportTableCell(value=f"{item.percentage:.1f}%", align="right"),
            ]))
        status_footer = [ReportTableRow(is_total=True, cells=[
            ReportTableCell(value="Total Verified Leads", align="left", bold=True),
            ReportTableCell(value=curr_dist.total_leads, align="right", bold=True),
            ReportTableCell(value="100.0%", align="right", bold=True),
        ])]
        tables.append(ReportTable(
            title="Current Status Distribution",
            subtitle="Authoritative breakdown of active leads by canonical status",
            headers=["Status", "Leads", "Percentage"],
            col_widths=[0.5, 0.25, 0.25],
            alignments=["left", "right", "right"],
            rows=status_rows,
            footers=status_footer,
            orientation_hint="portrait",
        ))

        # Table 2: Created-On Cohort Matrix
        matrix_table = self._convert_cohort_matrix_to_table(matrix, title="Created-On Cohort Status Matrix")
        tables.append(matrix_table)

        # Charts: Donut for Status Distribution
        charts = []
        if curr_dist.distribution:
            top_statuses = [d for d in curr_dist.distribution if d.count > 0]
            charts.append(ChartSpec(
                chart_type="donut",
                title="Current Status Distribution",
                labels=[d.status for d in top_statuses],
                values=[d.count for d in top_statuses],
            ))

        return ReportPayload(
            report_type="overview",
            filename_base=f"telecrm_overview_{safe_camp}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
            charts=charts,
        )

    def build_cohort_report(
        self,
        db: Session,
        campaign: Campaign,
        start_date: date,
        end_date: date,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Created-On Cohort Status Matrix Report."""
        now_ist = format_ist(get_ist_now())
        matrix = analytics_service.get_created_on_cohort_matrix(db, campaign.id, start_date, end_date, data_origin)
        summary = analytics_service.get_summary(db, campaign.id, start_date, end_date, data_origin)
        is_demo = bool(summary.data_origin_breakdown.get("DEMO"))

        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}"
        safe_camp = sanitize_filename(campaign.name)
        safe_date = end_date.strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Created-On Cohort Status Report",
            report_type="cohorts",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label=date_str,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            data_origin="DEMO" if is_demo else "LIVE_TELECRM",
            is_demo_mode=is_demo,
            data_as_of=matrix.data_as_of or now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Campaign": campaign.name, "Grouping": "Created On (IST) + Current Status"},
        )

        dates_subtext = f"{matrix.dates[0]} to {matrix.dates[-1]}" if matrix.dates else "No active dates"
        kpis = [
            KpiItem(label="Total Cohort Leads", value=matrix.grand_total, subtext="100% Invariant Inactive/Active", color="#5B8DEF"),
            KpiItem(label="Active Date Columns", value=len(matrix.dates), subtext=dates_subtext, color="#3DD68C"),
            KpiItem(label="Statuses Tracked", value=len(matrix.rows), subtext="Canonical + Custom", color="#818CF8"),
        ]

        matrix_table = self._convert_cohort_matrix_to_table(matrix, title="Created-On Cohort Status Matrix")

        return ReportPayload(
            report_type="cohorts",
            filename_base=f"telecrm_created_on_cohort_{safe_camp}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=[matrix_table],
        )

    def build_historical_snapshot_report(
        self,
        db: Session,
        campaign: Campaign,
        start_date: date,
        end_date: date,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Historical End-of-Day Daily Snapshot Matrix Report."""
        now_ist = format_ist(get_ist_now())
        matrix = analytics_service.get_historical_daily_snapshot_matrix(db, campaign.id, start_date, end_date, data_origin)
        summary = analytics_service.get_summary(db, campaign.id, start_date, end_date, data_origin)
        is_demo = bool(summary.data_origin_breakdown.get("DEMO"))

        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}"
        safe_camp = sanitize_filename(campaign.name)
        safe_date = end_date.strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Historical End-of-Day Snapshot Report",
            report_type="historical_snapshot",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label=date_str,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            data_origin="DEMO" if is_demo else "LIVE_TELECRM",
            is_demo_mode=is_demo,
            data_as_of=matrix.data_as_of or now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Campaign": campaign.name, "Analysis": "Historical End-of-Day Status Snapshot"},
        )

        kpis = [
            KpiItem(label="Cumulative Leads", value=matrix.unique_campaign_leads, subtext="Total Leads As Of Today", color="#5B8DEF"),
            KpiItem(label="Snapshot Days", value=len(matrix.dates), subtext=f"{matrix.dates[0]} to {matrix.dates[-1]}", color="#3DD68C"),
        ]

        matrix_table = self._convert_cohort_matrix_to_table(
            matrix,
            title="HISTORICAL END-OF-DAY SNAPSHOT MATRIX",
            subtitle="Cumulative lead counts and effective status at 23:59:59 IST for each date",
        )

        return ReportPayload(
            report_type="historical_snapshot",
            filename_base=f"telecrm_historical_snapshot_{safe_camp}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=[matrix_table],
        )

    def build_assignee_report(
        self,
        db: Session,
        campaign: Campaign,
        start_date: date,
        end_date: date,
        assignee_id: Optional[str] = None,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Assignee Performance Report (Single Assignee or All Assignees)."""
        now_ist = format_ist(get_ist_now())
        assignees_summary = analytics_service.get_assignees_summary(
            db, campaign.id, start_date=start_date, end_date=end_date, data_origin=data_origin
        )
        summary = analytics_service.get_summary(db, campaign.id, start_date, end_date, data_origin)
        is_demo = bool(summary.data_origin_breakdown.get("DEMO"))

        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}"
        safe_camp = sanitize_filename(campaign.name)
        safe_date = end_date.strftime("%Y%m%d")

        # Check if single assignee selected
        single_detail = None
        if assignee_id and assignee_id != "all":
            single_detail = analytics_service.get_assignee_detail(
                db, campaign.id, assignee_id, start_date=start_date, end_date=end_date, data_origin=data_origin
            )

        target_assignee_name = single_detail.assignee_name if single_detail else "All Assignees"
        safe_assignee = sanitize_filename(target_assignee_name)

        meta = ReportMetadata(
            title="Assignee Performance Report",
            report_type="assignees",
            scope_type="campaign",
            scope_name=f"{campaign.name} ({target_assignee_name})",
            platform=campaign.platform or "Facebook",
            date_range_label=date_str,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            data_origin="DEMO" if is_demo else "LIVE_TELECRM",
            is_demo_mode=is_demo,
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Campaign": campaign.name, "Assignee": target_assignee_name, "Date Range": date_str},
        )

        tables = []
        charts = []

        if single_detail:
            st_sum = single_detail.status_summary or {}
            pm = single_detail.performance_metrics
            kpis = [
                KpiItem(label="Assigned Leads", value=single_detail.total_leads, subtext="Total Assigned", color="#5B8DEF"),
                KpiItem(label="Campaign Share", value=f"{single_detail.percentage_of_campaign:.1f}%", subtext="Share of Campaign", color="#818CF8"),
                KpiItem(label="Presentation Done", value=st_sum.get("Presentation Done", 0), subtext=f"{pm.presentation_completion_rate:.1f}% Done", color="#3DD68C"),
                KpiItem(label="Fee Pending", value=st_sum.get("Fee Pending", 0), subtext=f"{pm.fee_pending_rate:.1f}% Pending", color="#C084FC"),
            ]

            # Status Breakdown Table
            st_rows = []
            for item in single_detail.status_distribution:
                st_rows.append(ReportTableRow(cells=[
                    ReportTableCell(value=item.status, align="left"),
                    ReportTableCell(value=item.count, align="right"),
                    ReportTableCell(value=f"{item.percentage:.1f}%", align="right"),
                ]))
            st_footer = [ReportTableRow(is_total=True, cells=[
                ReportTableCell(value="Total Assigned", align="left", bold=True),
                ReportTableCell(value=single_detail.total_leads, align="right", bold=True),
                ReportTableCell(value="100.0%", align="right", bold=True),
            ])]
            tables.append(ReportTable(
                title=f"Status Distribution: {single_detail.assignee_name}",
                headers=["Status", "Leads", "Percentage"],
                col_widths=[0.5, 0.25, 0.25],
                alignments=["left", "right", "right"],
                rows=st_rows,
                footers=st_footer,
            ))

            # Created-On Date × Current Status Matrix
            # Uses the SAME cohort_matrix that drives the AssigneeStatusMatrix UI component.
            # Single source of truth: no independent recalculation.
            cohort_matrix = single_detail.cohort_matrix
            if cohort_matrix and cohort_matrix.dates:
                matrix_table = self._convert_assignee_cohort_matrix_to_table(
                    cohort_matrix,
                    title=f"Created-On Date × Current Status Matrix: {single_detail.assignee_name}",
                )
                tables.append(matrix_table)

            # Transitions Table
            if single_detail.transitions:
                tot_trans = sum(t.count for t in single_detail.transitions) or 1
                tr_rows = []
                for tr in single_detail.transitions:
                    tr_pct = round((tr.count / tot_trans) * 100, 1)
                    tr_rows.append(ReportTableRow(cells=[
                        ReportTableCell(value=f"{tr.from_status} → {tr.to_status}", align="left"),
                        ReportTableCell(value=tr.count, align="right"),
                        ReportTableCell(value=f"{tr_pct:.1f}%", align="right"),
                    ]))
                tables.append(ReportTable(
                    title=f"Status Transition Activity: {single_detail.assignee_name}",
                    headers=["Transition", "Count", "% Share"],
                    col_widths=[0.6, 0.2, 0.2],
                    alignments=["left", "right", "right"],
                    rows=tr_rows,
                ))

            # Donut chart
            active_st = [s for s in single_detail.status_distribution if s.count > 0]
            if active_st:
                charts.append(ChartSpec(
                    chart_type="donut",
                    title=f"{single_detail.assignee_name} Status Distribution",
                    labels=[s.status for s in active_st],
                    values=[s.count for s in active_st],
                ))

        else:
            # All Assignees Summary Table
            kpis = [
                KpiItem(label="Total Assignees", value=assignees_summary.total_assignees, color="#5B8DEF"),
                KpiItem(label="Total Assigned Leads", value=assignees_summary.campaign_unique_leads, color="#3DD68C"),
            ]

            summary_rows = []
            for a in assignees_summary.assignees:
                st = a.status_summary
                summary_rows.append(ReportTableRow(cells=[
                    ReportTableCell(value=a.assignee_name, align="left", bold=True),
                    ReportTableCell(value=a.total_leads, align="right"),
                    ReportTableCell(value=f"{a.percentage_of_campaign:.1f}%", align="right"),
                    ReportTableCell(value=st.get("Fresh Leads", 0), align="right"),
                    ReportTableCell(value=st.get("Presentation Scheduled", 0), align="right"),
                    ReportTableCell(value=st.get("Presentation Done", 0), align="right"),
                    ReportTableCell(value=st.get("Call Not Picked", 0), align="right"),
                    ReportTableCell(value=st.get("Call Back Later", 0), align="right"),
                    ReportTableCell(value=st.get("Fee Pending", 0), align="right"),
                    ReportTableCell(value=st.get("Future Prospect", 0), align="right"),
                    ReportTableCell(value=st.get("Not Interested", 0), align="right"),
                ]))

            summary_footer = [ReportTableRow(is_total=True, cells=[
                ReportTableCell(value="Total Campaign Leads", align="left", bold=True),
                ReportTableCell(value=assignees_summary.campaign_unique_leads, align="right", bold=True),
                ReportTableCell(value="100.0%", align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Fresh Leads", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Presentation Scheduled", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Presentation Done", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Call Not Picked", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Call Back Later", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Fee Pending", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Future Prospect", 0) for a in assignees_summary.assignees), align="right", bold=True),
                ReportTableCell(value=sum(a.status_summary.get("Not Interested", 0) for a in assignees_summary.assignees), align="right", bold=True),
            ])]

            tables.append(ReportTable(
                title="Assignee Performance Roster",
                subtitle="Complete comparative breakdown of all sales representatives",
                headers=["Assignee", "Total", "Share %", "Fresh", "Sched", "Done", "No Pick", "CallBk", "Fee Pend", "Prospect", "Not Int"],
                alignments=["left", "right", "right", "right", "right", "right", "right", "right", "right", "right", "right"],
                rows=summary_rows,
                footers=summary_footer,
                orientation_hint="landscape",
            ))

            # Horizontal Bar Chart of assignees by total leads
            if assignees_summary.assignees:
                charts.append(ChartSpec(
                    chart_type="horizontal_bar",
                    title="Leads Assigned by Representative",
                    labels=[a.assignee_name for a in assignees_summary.assignees[:8]],
                    values=[a.total_leads for a in assignees_summary.assignees[:8]],
                ))

        return ReportPayload(
            report_type="assignees",
            filename_base=f"telecrm_assignee_performance_{safe_assignee}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
            charts=charts,
        )

    def build_status_changes_report(
        self,
        db: Session,
        campaign: Campaign,
        start_date: date,
        end_date: date,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Lead Status Transition Activity Register."""
        now_ist = format_ist(get_ist_now())
        transitions_resp = analytics_service.get_status_transitions(db, campaign.id, start_date, end_date, data_origin)
        summary = analytics_service.get_summary(db, campaign.id, start_date, end_date, data_origin)
        is_demo = bool(summary.data_origin_breakdown.get("DEMO"))

        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}"
        safe_camp = sanitize_filename(campaign.name)
        safe_date = end_date.strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Lead Status Transition Activity Report",
            report_type="status_changes",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label=date_str,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            data_origin="DEMO" if is_demo else "LIVE_TELECRM",
            is_demo_mode=is_demo,
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Campaign": campaign.name, "Date Range": date_str},
        )

        kpis = [
            KpiItem(label="Total Status Changes", value=transitions_resp.total_transitions, color="#5B8DEF"),
            KpiItem(label="Unique Transition Types", value=len(transitions_resp.transitions), color="#3DD68C"),
        ]

        # Table 1: Transition Summary
        tr_rows = []
        for t in transitions_resp.transitions:
            tr_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=t.from_status, align="left"),
                ReportTableCell(value=t.to_status, align="left"),
                ReportTableCell(value=t.count, align="right"),
                ReportTableCell(value=f"{t.percentage:.1f}%", align="right"),
            ]))
        tr_footer = [ReportTableRow(is_total=True, cells=[
            ReportTableCell(value="Total Transitions", align="left", bold=True),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value=transitions_resp.total_transitions, align="right", bold=True),
            ReportTableCell(value="100.0%", align="right", bold=True),
        ])]

        tables = [
            ReportTable(
                title="Status Transition Summary",
                headers=["From Status", "To Status", "Transitions", "Percentage"],
                col_widths=[0.35, 0.35, 0.15, 0.15],
                alignments=["left", "left", "right", "right"],
                rows=tr_rows,
                footers=tr_footer,
            )
        ]

        # Table 2: Detailed transition log (up to 200 events)
        origin = analytics_service._resolve_data_origin(db, campaign.id, data_origin)
        from app.core.timezone import ist_date_start_of_day_utc, ist_date_end_of_day_utc
        start_utc = ist_date_start_of_day_utc(start_date)
        end_utc = ist_date_end_of_day_utc(end_date)

        history_events = (
            db.query(LeadStatusHistory, Lead)
            .join(Lead, Lead.id == LeadStatusHistory.lead_id)
            .filter(
                LeadStatusHistory.campaign_id == campaign.id,
                Lead.data_origin == origin,
                LeadStatusHistory.previous_status.isnot(None),
                LeadStatusHistory.status_changed_at >= start_utc,
                LeadStatusHistory.status_changed_at <= end_utc,
            )
            .order_by(LeadStatusHistory.status_changed_at.desc())
            .limit(200)
            .all()
        )

        if history_events:
            log_rows = []
            for h, l in history_events:
                changed_ist = format_ist(h.status_changed_at)
                log_rows.append(ReportTableRow(cells=[
                    ReportTableCell(value=changed_ist, align="center"),
                    ReportTableCell(value=l.telecrm_lead_id or str(l.id), align="left"),
                    ReportTableCell(value=l.name or "Unknown", align="left"),
                    ReportTableCell(value=h.previous_status or "—", align="left"),
                    ReportTableCell(value=h.new_status, align="left", bold=True),
                    ReportTableCell(value=l.assignee or "Unassigned", align="left"),
                ]))
            tables.append(ReportTable(
                title="Transition Audit Register (Recent Events)",
                headers=["Timestamp (IST)", "Lead ID", "Name", "From Status", "To Status", "Assignee"],
                alignments=["center", "left", "left", "left", "left", "left"],
                rows=log_rows,
            ))

        return ReportPayload(
            report_type="status_changes",
            filename_base=f"telecrm_status_changes_{safe_camp}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
        )

    def build_leads_report(
        self,
        db: Session,
        campaign: Campaign,
        page: int = 1,
        page_size: int = 1000,
        search: Optional[str] = None,
        cohort_date: Optional[date] = None,
        current_status: Optional[str] = None,
        assignee: Optional[str] = None,
        transition_from: Optional[str] = None,
        transition_to: Optional[str] = None,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Filtered Campaign Leads Register Report."""
        now_ist = format_ist(get_ist_now())
        paginated_leads = analytics_service.get_leads_drilldown(
            db=db,
            campaign_id=campaign.id,
            page=page,
            page_size=page_size,
            search=search,
            cohort_date=cohort_date,
            current_status=current_status,
            assignee=assignee,
            transition_from=transition_from,
            transition_to=transition_to,
            data_origin=data_origin,
        )

        filter_dict = {"Campaign": campaign.name}
        if current_status:
            filter_dict["Status"] = current_status
        if assignee:
            filter_dict["Assignee"] = assignee
        if cohort_date:
            filter_dict["Created On"] = cohort_date.isoformat()
        if search:
            filter_dict["Search"] = search
        if transition_from and transition_to:
            filter_dict["Transition"] = f"{transition_from} -> {transition_to}"

        safe_camp = sanitize_filename(campaign.name)
        safe_filter = sanitize_filename(current_status or assignee or "register")
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Campaign Lead Register Report",
            report_type="leads",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label=f"Created On: {cohort_date.isoformat()}" if cohort_date else "All Dates",
            data_origin="LIVE_TELECRM",
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters=filter_dict,
        )

        kpis = [
            KpiItem(label="Matching Leads", value=paginated_leads.total, subtext="Filtered Query Result", color="#5B8DEF"),
            KpiItem(label="Current Status", value=current_status or "All Statuses", color="#3DD68C"),
            KpiItem(label="Assignee", value=assignee or "All Assignees", color="#818CF8"),
        ]

        lead_rows = []
        for l in paginated_leads.items:
            lead_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=l.telecrm_lead_id or str(l.id), align="left"),
                ReportTableCell(value=l.name or "—", align="left", bold=True),
                ReportTableCell(value=l.phone or "—", align="left"),
                ReportTableCell(value=l.email or "—", align="left"),
                ReportTableCell(value=l.created_on_ist, align="center"),
                ReportTableCell(value=l.assignee or "Unassigned", align="left"),
                ReportTableCell(value=l.current_status, align="left", bold=True),
                ReportTableCell(value=f"{l.days_in_current_status}d", align="right"),
                ReportTableCell(value=l.age_days, align="right"),
                ReportTableCell(value="LIVE_TELECRM", align="center"),
            ]))

        lead_footer = [ReportTableRow(is_total=True, cells=[
            ReportTableCell(value=f"Total Leads: {paginated_leads.total}", align="left", bold=True),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
        ])]

        tables = [ReportTable(
            title="Campaign Lead Register",
            subtitle=f"Exact filtered leads corresponding to active UI context ({paginated_leads.total} total)",
            headers=["Lead ID", "Name", "Phone", "Email", "Created On", "Assignee", "Status", "Days in Status", "Age (d)", "Origin"],
            alignments=["left", "left", "left", "left", "center", "left", "left", "right", "right", "center"],
            rows=lead_rows,
            footers=lead_footer,
            orientation_hint="landscape",
        )]

        return ReportPayload(
            report_type="leads",
            filename_base=f"telecrm_leads_{safe_camp}_{safe_filter}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
        )

    def build_reconciliation_report(
        self,
        db: Session,
        campaign: Campaign,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build TeleCRM vs Local DB Reconciliation Audit Report."""
        now_ist = format_ist(get_ist_now())
        recon = analytics_service.get_reconciliation(db, campaign.id, data_origin)
        safe_camp = sanitize_filename(campaign.name)
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="TeleCRM Data Reconciliation Audit Report",
            report_type="reconciliation",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label="Full Historical Campaign Audit",
            data_origin="LIVE_TELECRM",
            data_as_of=recon.last_sync_at or now_ist,
            generated_at=now_ist,
            sync_status=recon.audit_status,
            filters={"Campaign": campaign.name, "Audit Status": recon.audit_status},
        )

        kpis = [
            KpiItem(label="TeleCRM Reported", value=recon.telecrm_reported_total, color="#5B8DEF"),
            KpiItem(label="Local DB Verified", value=recon.db_total_unique_leads, color="#3DD68C"),
            KpiItem(label="Discrepancy", value=recon.discrepancy, color="#EF4444" if recon.discrepancy != 0 else "#10B981"),
            KpiItem(label="Audit Status", value=recon.audit_status, color="#10B981" if recon.is_reconciled else "#EF4444"),
        ]

        tables = []
        if recon.status_reconciliation:
            recon_rows = []
            for item in recon.status_reconciliation:
                match_val = "MATCHED" if item.is_matched else "DISCREPANCY"
                recon_rows.append(ReportTableRow(cells=[
                    ReportTableCell(value=item.status, align="left", bold=True),
                    ReportTableCell(value=item.telecrm_count, align="right"),
                    ReportTableCell(value=item.db_count, align="right"),
                    ReportTableCell(value=item.difference, align="right"),
                    ReportTableCell(value=match_val, align="center", bold=True),
                ]))
            tables.append(ReportTable(
                title="Status-by-Status Reconciliation",
                subtitle="Side-by-side comparison of TeleCRM counts vs local database verified leads",
                headers=["Canonical Status", "TeleCRM Count", "DB Count", "Variance", "Match Status"],
                alignments=["left", "right", "right", "right", "center"],
                rows=recon_rows,
            ))

        return ReportPayload(
            report_type="reconciliation",
            filename_base=f"telecrm_reconciliation_{safe_camp}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
        )

    def build_sync_monitor_report(self, db: Session) -> ReportPayload:
        """Build Sync Monitor Synchronization Runs Audit Report."""
        now_ist = format_ist(get_ist_now())
        sync_runs = db.query(SyncRun).order_by(desc(SyncRun.started_at)).limit(50).all()
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="TeleCRM Synchronization Audit Report",
            report_type="sync_monitor",
            scope_type="system",
            scope_name="TeleCRM Synchronization Engine",
            date_range_label="Recent 50 Synchronization Cycles",
            data_origin="LIVE_TELECRM",
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
        )

        successful_runs = sum(1 for r in sync_runs if r.status in ("SUCCESS", "COMPLETE"))
        kpis = [
            KpiItem(label="Total Runs Audited", value=len(sync_runs), color="#5B8DEF"),
            KpiItem(label="Successful Syncs", value=successful_runs, color="#3DD68C"),
            KpiItem(label="Failed Syncs", value=len(sync_runs) - successful_runs, color="#EF4444" if (len(sync_runs) - successful_runs) > 0 else "#10B981"),
        ]

        run_rows = []
        for r in sync_runs:
            started_ist = format_ist(r.started_at) if r.started_at else "—"
            duration = round((r.completed_at - r.started_at).total_seconds(), 1) if (r.completed_at and r.started_at) else "—"
            run_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=r.id, align="center"),
                ReportTableCell(value=started_ist, align="center"),
                ReportTableCell(value=duration, align="right"),
                ReportTableCell(value=r.status, align="center", bold=True),
                ReportTableCell(value=r.records_fetched or 0, align="right"),
                ReportTableCell(value=r.records_inserted or 0, align="right"),
                ReportTableCell(value=r.records_updated or 0, align="right"),
                ReportTableCell(value=r.history_records_inserted or 0, align="right"),
                ReportTableCell(value=r.error_count or 0, align="right"),
            ]))

        tables = [ReportTable(
            title="Synchronization History Log",
            headers=["Run ID", "Started At (IST)", "Duration (s)", "Status", "Fetched", "Inserted", "Updated", "History Events", "Errors"],
            alignments=["center", "center", "right", "center", "right", "right", "right", "right", "right"],
            rows=run_rows,
            orientation_hint="landscape",
        )]

        return ReportPayload(
            report_type="sync_monitor",
            filename_base=f"telecrm_sync_monitor_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
        )

    def build_organic_report(
        self,
        db: Session,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Organic Leads Intelligence Executive Report."""
        now_ist = format_ist(get_ist_now())
        summary = organic_analytics_service.get_organic_summary(db, start_date=start_date, end_date=end_date, data_origin=data_origin)
        dist = organic_analytics_service.get_organic_status_distribution(db, data_origin=data_origin)
        matrix = organic_analytics_service.get_organic_cohort_matrix(db, start_date=start_date, end_date=end_date, data_origin=data_origin)

        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}" if (start_date and end_date) else "All Time"
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Organic Leads Intelligence Report",
            report_type="organic",
            scope_type="organic",
            scope_name="Organic Leads (Independent Scope)",
            platform="Organic / Direct",
            date_range_label=date_str,
            start_date=start_date.isoformat() if start_date else None,
            end_date=end_date.isoformat() if end_date else None,
            data_origin="LIVE_TELECRM",
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Scope": "Organic Leads (organic_lead = true)", "Date Range": date_str},
        )

        st_counts = summary.status_counts or {}
        pres_done = st_counts.get("Presentation Done", 0)
        pres_sched = st_counts.get("Presentation Scheduled", 0)
        fee_pending = st_counts.get("Fee Pending", 0)
        call_not_picked = st_counts.get("Call Not Picked", 0)

        kpis = [
            KpiItem(label="Total Organic Leads", value=summary.total_organic_leads, color="#5B8DEF"),
            KpiItem(label="Presentation Done", value=pres_done, subtext=f"{summary.conversion_rate:.1f}%", color="#3DD68C"),
            KpiItem(label="Scheduled", value=pres_sched, color="#818CF8"),
            KpiItem(label="Fee Pending", value=fee_pending, color="#C084FC"),
            KpiItem(label="Call Not Picked", value=call_not_picked, color="#F59E0B"),
        ]

        tables = []
        # Status Distribution Table
        st_rows = []
        for item in dist.distribution:
            st_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=item.status, align="left", bold=True),
                ReportTableCell(value=item.count, align="right"),
                ReportTableCell(value=f"{item.percentage:.1f}%", align="right"),
            ]))
        st_footer = [ReportTableRow(is_total=True, cells=[
            ReportTableCell(value="Total Organic Leads", align="left", bold=True),
            ReportTableCell(value=dist.total_leads, align="right", bold=True),
            ReportTableCell(value="100.0%", align="right", bold=True),
        ])]
        tables.append(ReportTable(
            title="Organic Leads Status Distribution",
            headers=["Status", "Count", "Percentage"],
            col_widths=[0.5, 0.25, 0.25],
            alignments=["left", "right", "right"],
            rows=st_rows,
            footers=st_footer,
        ))

        # Organic Cohort Matrix Table
        matrix_table = self._convert_cohort_matrix_to_table(matrix, title="Organic Created-On Cohort Status Matrix")
        tables.append(matrix_table)

        # Charts: Donut
        charts = []
        top_organic = [d for d in dist.distribution if d.count > 0]
        if top_organic:
            charts.append(ChartSpec(
                chart_type="donut",
                title="Organic Status Breakdown",
                labels=[d.status for d in top_organic],
                values=[d.count for d in top_organic],
            ))

        return ReportPayload(
            report_type="organic",
            filename_base=f"telecrm_organic_leads_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
            charts=charts,
        )

    def build_organic_cohorts_report(
        self,
        db: Session,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Organic Created-On Cohort Matrix Report."""
        now_ist = format_ist(get_ist_now())
        matrix = organic_analytics_service.get_organic_cohort_matrix(db, start_date=start_date, end_date=end_date, data_origin=data_origin)
        date_str = f"{start_date.strftime('%d %b %Y')} – {end_date.strftime('%d %b %Y')}" if (start_date and end_date) else "All Time"
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Organic Created-On Cohort Status Matrix",
            report_type="organic_cohorts",
            scope_type="organic",
            scope_name="Organic Leads (Created-On Anchor)",
            platform="Organic / Direct",
            date_range_label=date_str,
            start_date=start_date.isoformat() if start_date else None,
            end_date=end_date.isoformat() if end_date else None,
            data_origin="LIVE_TELECRM",
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Scope": "Organic Leads", "Grouping": "Created On (IST) + Current Status"},
        )

        kpis = [
            KpiItem(label="Total Organic Cohort Leads", value=matrix.grand_total, color="#5B8DEF"),
            KpiItem(label="Cohort Dates", value=len(matrix.dates), color="#3DD68C"),
        ]

        matrix_table = self._convert_cohort_matrix_to_table(matrix, title="Organic Created-On Cohort Status Matrix")

        return ReportPayload(
            report_type="organic_cohorts",
            filename_base=f"telecrm_organic_cohorts_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=[matrix_table],
        )

    def build_current_status_report(
        self,
        db: Session,
        campaign: Campaign,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Live Current Status Distribution Report."""
        now_ist = format_ist(get_ist_now())
        curr_dist = analytics_service.get_current_status_distribution(db, campaign.id, data_origin)
        safe_camp = sanitize_filename(campaign.name)
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Live Current Status Distribution Report",
            report_type="current_status",
            scope_type="campaign",
            scope_name=campaign.name,
            platform=campaign.platform or "Facebook",
            date_range_label="Current Active Statuses",
            data_origin="LIVE_TELECRM",
            data_as_of=curr_dist.data_as_of or now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters={"Campaign": campaign.name},
        )

        kpis = [
            KpiItem(label="Total Verified Leads", value=curr_dist.total_leads, color="#5B8DEF"),
            KpiItem(label="Statuses Tracked", value=len(curr_dist.distribution), color="#3DD68C"),
        ]

        status_rows = []
        for item in curr_dist.distribution:
            status_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=item.status, align="left", bold=True),
                ReportTableCell(value=item.count, align="right"),
                ReportTableCell(value=f"{item.percentage:.1f}%", align="right"),
            ]))
        status_footer = [ReportTableRow(is_total=True, cells=[
            ReportTableCell(value="Total Leads", align="left", bold=True),
            ReportTableCell(value=curr_dist.total_leads, align="right", bold=True),
            ReportTableCell(value="100.0%", align="right", bold=True),
        ])]

        tables = [ReportTable(
            title="Live Current Status Distribution",
            headers=["Status", "Leads", "Percentage"],
            col_widths=[0.5, 0.25, 0.25],
            alignments=["left", "right", "right"],
            rows=status_rows,
            footers=status_footer,
        )]

        charts = []
        top_s = [d for d in curr_dist.distribution if d.count > 0]
        if top_s:
            charts.append(ChartSpec(
                chart_type="donut",
                title="Status Share",
                labels=[d.status for d in top_s],
                values=[d.count for d in top_s],
            ))

        return ReportPayload(
            report_type="current_status",
            filename_base=f"telecrm_current_status_{safe_camp}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
            charts=charts,
        )

    def build_organic_leads_report(
        self,
        db: Session,
        page: int = 1,
        page_size: int = 1000,
        search: Optional[str] = None,
        cohort_date: Optional[date] = None,
        current_status: Optional[str] = None,
        assignee: Optional[str] = None,
        data_origin: Optional[str] = None,
    ) -> ReportPayload:
        """Build Filtered Organic Leads Register Report."""
        now_ist = format_ist(get_ist_now())
        paginated_leads = organic_analytics_service.get_organic_leads_drilldown(
            db=db,
            page=page,
            page_size=page_size,
            search=search,
            cohort_date=cohort_date,
            current_status=current_status,
            assignee=assignee,
            data_origin=data_origin,
        )

        filter_dict = {"Module": "Organic Leads (Scope: Organic Lead = YES)"}
        if current_status:
            filter_dict["Status"] = current_status
        if assignee:
            filter_dict["Assignee"] = assignee
        if cohort_date:
            filter_dict["Created On"] = cohort_date.isoformat()
        if search:
            filter_dict["Search"] = search

        safe_filter = sanitize_filename(current_status or assignee or "register")
        safe_date = date.today().strftime("%Y%m%d")

        meta = ReportMetadata(
            title="Organic Leads Register Report",
            report_type="organic_leads",
            scope_type="organic",
            scope_name="Organic Leads (All Unattributed & Direct)",
            platform="TeleCRM Organic",
            date_range_label=f"Created On: {cohort_date.isoformat()}" if cohort_date else "All Dates",
            data_origin="LIVE_TELECRM",
            data_as_of=now_ist,
            generated_at=now_ist,
            sync_status="COMPLETE",
            filters=filter_dict,
        )

        kpis = [
            KpiItem(label="Matching Organic Leads", value=paginated_leads.total, subtext="Filtered Query Result", color="#3DD68C"),
            KpiItem(label="Current Status", value=current_status or "All Statuses", color="#5B8DEF"),
            KpiItem(label="Assignee", value=assignee or "All Assignees", color="#818CF8"),
        ]

        lead_rows = []
        for l in paginated_leads.items:
            lead_rows.append(ReportTableRow(cells=[
                ReportTableCell(value=l.telecrm_lead_id or str(l.id), align="left"),
                ReportTableCell(value=l.name or "—", align="left", bold=True),
                ReportTableCell(value=l.phone or "—", align="left"),
                ReportTableCell(value=l.email or "—", align="left"),
                ReportTableCell(value=l.created_on_ist, align="center"),
                ReportTableCell(value=l.assignee or "Unassigned", align="left"),
                ReportTableCell(value=l.current_status, align="left", bold=True),
                ReportTableCell(value=f"{l.days_in_current_status}d", align="right"),
                ReportTableCell(value=l.age_days, align="right"),
                ReportTableCell(value="LIVE_TELECRM", align="center"),
            ]))

        lead_footer = [ReportTableRow(is_total=True, cells=[
            ReportTableCell(value=f"Total Organic Leads: {paginated_leads.total}", align="left", bold=True),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
            ReportTableCell(value="", align="left"),
        ])]

        tables = [ReportTable(
            title="Organic Lead Register",
            subtitle=f"Exact filtered organic leads corresponding to active UI context ({paginated_leads.total} total)",
            headers=["Lead ID", "Name", "Phone", "Email", "Created On", "Assignee", "Status", "Days in Status", "Age (d)", "Origin"],
            alignments=["left", "left", "left", "left", "center", "left", "left", "right", "right", "center"],
            rows=lead_rows,
            footers=lead_footer,
            orientation_hint="landscape",
        )]

        return ReportPayload(
            report_type="organic_leads",
            filename_base=f"telecrm_organic_leads_{safe_filter}_{safe_date}",
            metadata=meta,
            kpis=kpis,
            tables=tables,
        )

    # -------------------------------------------------------------------------
    # Helper: Convert Cohort Matrix to ReportTable
    # -------------------------------------------------------------------------
    @staticmethod
    def _convert_cohort_matrix_to_table(matrix, title: str, subtitle: Optional[str] = None) -> ReportTable:
        """Convert CreatedOnCohortMatrixResponse into a structured ReportTable."""
        # Header: Status, Sep 2, Sep 3, ..., Total, %
        headers = ["Status"] + matrix.date_labels + ["Total", "%"]
        alignments = ["left"] + ["right"] * len(matrix.date_labels) + ["right", "right"]

        rows = []
        for r in matrix.rows:
            row_cells = [ReportTableCell(value=r.status, align="left", bold=True)]
            for c in r.cells:
                row_cells.append(ReportTableCell(value=c.count, align="right"))
            row_tot = getattr(r, "total_across_created_dates", getattr(r, "total", 0))
            row_cells.append(ReportTableCell(value=row_tot, align="right", bold=True))
            row_cells.append(ReportTableCell(value=f"{r.percentage:.1f}%", align="right"))
            rows.append(ReportTableRow(cells=row_cells))

        # Footer row: Column totals
        footer_cells = [ReportTableCell(value="Total Leads", align="left", bold=True)]
        for col_tot in matrix.column_totals:
            footer_cells.append(ReportTableCell(value=col_tot, align="right", bold=True))
        footer_cells.append(ReportTableCell(value=matrix.grand_total, align="right", bold=True))
        footer_cells.append(ReportTableCell(value="100.0%", align="right", bold=True))

        return ReportTable(
            title=title,
            subtitle=subtitle or "Unique live leads grouped by created date (columns) and current status (rows)",
            headers=headers,
            alignments=alignments,
            rows=rows,
            footers=[ReportTableRow(is_total=True, cells=footer_cells)],
            repeat_header=True,
            orientation_hint="landscape",
        )


    @staticmethod
    def _convert_assignee_cohort_matrix_to_table(matrix, title: str) -> ReportTable:
        """
        Convert an AssigneeCohortMatrix (from get_assignee_detail) into a ReportTable.

        AssigneeCohortMatrix field differences vs CreatedOnCohortMatrixResponse:
          - matrix.dates        → ISO date strings (no pre-formatted date_labels)
          - matrix.daily_totals → column totals list
          - row.total           → row total (not total_across_created_dates)
          - No column_totals attribute; use daily_totals instead.

        Date labels are formatted identically to the UI AssigneeStatusMatrix component:
          "2026-09-02" → "Sep 2"  (month abbrev + integer day, no leading zero)

        This is the SINGLE SOURCE OF TRUTH for the export.
        All data comes directly from the API-computed AssigneeCohortMatrix.
        """
        def _fmt_date(date_str: str) -> str:
            """Format ISO date string to short label matching the UI (e.g. 'Sep 2')."""
            try:
                parts = date_str.split("-")
                if len(parts) == 3:
                    months = [
                        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
                        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
                    ]
                    m = months[int(parts[1]) - 1]
                    return f"{m} {int(parts[2])}"
            except Exception:
                pass
            return date_str

        date_labels = [_fmt_date(d) for d in matrix.dates]

        # Headers: Status | Sep 2 | Sep 5 | ... | Total | % Share
        headers = ["Current Status"] + date_labels + ["Total", "% Share"]
        alignments = ["left"] + ["right"] * len(date_labels) + ["right", "right"]

        rows = []
        for row in matrix.rows:
            row_cells = [ReportTableCell(value=row.status, align="left", bold=True)]
            for cell in row.cells:
                row_cells.append(ReportTableCell(value=cell.count, align="right"))
            row_cells.append(ReportTableCell(value=row.total, align="right", bold=True))
            row_cells.append(ReportTableCell(value=f"{row.percentage:.1f}%", align="right"))
            rows.append(ReportTableRow(cells=row_cells))

        # Footer: column totals + grand total
        footer_cells = [ReportTableCell(value="Total Leads", align="left", bold=True)]
        for col_tot in matrix.daily_totals:
            footer_cells.append(ReportTableCell(value=col_tot, align="right", bold=True))
        footer_cells.append(ReportTableCell(value=matrix.grand_total, align="right", bold=True))
        footer_cells.append(ReportTableCell(value="100.0%", align="right", bold=True))

        return ReportTable(
            title=title,
            subtitle=(
                "Unique live leads assigned to this representative, grouped by Created On date (columns) "
                "and current status (rows). Each lead appears exactly once. "
                "Sparse date columns — only dates with at least one lead are shown."
            ),
            headers=headers,
            alignments=alignments,
            rows=rows,
            footers=[ReportTableRow(is_total=True, cells=footer_cells)],
            repeat_header=True,
            orientation_hint="landscape",
        )


export_service = ExportService()
