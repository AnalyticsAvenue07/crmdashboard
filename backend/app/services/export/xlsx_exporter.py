"""
Executive Excel (.XLSX) Exporter for TeleCRM Campaign Intelligence.
Uses openpyxl to generate styled workbooks with frozen panes, auto column widths,
number formatting, bold totals, and clean headers.
"""
import io
import logging
from typing import Any, List, Optional

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.services.export.report_schema import ReportPayload, ReportTable

logger = logging.getLogger("telecrm_analytics.xlsx_exporter")

HEADER_FILL = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
HEADER_FONT = Font(name="Arial", size=9, bold=True, color="FFFFFF")
TOTAL_FILL = PatternFill(start_color="EDF2F7", end_color="EDF2F7", fill_type="solid")
TOTAL_FONT = Font(name="Arial", size=9, bold=True, color="0F172A")
DATA_FONT = Font(name="Arial", size=9, color="1E293B")
TITLE_FONT = Font(name="Arial", size=11, bold=True, color="0F172A")
META_FONT = Font(name="Arial", size=8, italic=True, color="64748B")

THIN_BORDER = Border(
    left=Side(style="thin", color="CBD5E1"),
    right=Side(style="thin", color="CBD5E1"),
    top=Side(style="thin", color="CBD5E1"),
    bottom=Side(style="thin", color="CBD5E1"),
)
TOTAL_BORDER = Border(
    top=Side(style="medium", color="0F172A"),
    bottom=Side(style="double", color="0F172A"),
    left=Side(style="thin", color="CBD5E1"),
    right=Side(style="thin", color="CBD5E1"),
)


class XlsxExporter:

    @classmethod
    def generate(cls, payload: ReportPayload) -> bytes:
        """
        Generate Microsoft Excel (.xlsx) workbook bytes from ReportPayload.
        """
        wb = openpyxl.Workbook()
        meta = payload.metadata

        # Remove default sheet
        ws_default = wb.active

        # If overview with multiple tables, create multiple sheets
        if len(payload.tables) > 1 and payload.report_type in ("overview", "organic_summary"):
            # Sheet 1: Summary / KPIs
            ws_summary = ws_default
            ws_summary.title = "Summary & KPIs"
            cls._write_summary_sheet(ws_summary, payload)

            # Extra sheets for each major table
            for t_idx, table in enumerate(payload.tables):
                sheet_title = (table.title or f"Table {t_idx + 1}")[:31]
                # Avoid illegal sheet title characters \ / ? * : [ ]
                for ch in ("\\", "/", "?", "*", ":", "[", "]"):
                    sheet_title = sheet_title.replace(ch, "_")
                ws_t = wb.create_sheet(title=sheet_title)
                cls._write_table_sheet(ws_t, meta, table)
        else:
            # Single sheet report
            ws = ws_default
            sheet_title = (meta.title or "Report")[:31]
            for ch in ("\\", "/", "?", "*", ":", "[", "]"):
                sheet_title = sheet_title.replace(ch, "_")
            ws.title = sheet_title

            current_row = 1
            # Metadata block
            current_row = cls._write_metadata_block(ws, meta, current_row)

            # KPIs if present
            if payload.kpis:
                current_row = cls._write_kpis_block(ws, payload.kpis, current_row)

            # Tables
            for table in payload.tables:
                current_row = cls._write_table_block(ws, table, current_row)
                current_row += 2

            cls._auto_fit_columns(ws)

        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    @classmethod
    def _write_metadata_block(cls, ws, meta, start_row: int) -> int:
        ws.cell(row=start_row, column=1, value="TeleCRM Campaign Intelligence").font = Font(name="Arial", size=10, bold=True, color="5B8DEF")
        ws.cell(row=start_row + 1, column=1, value=meta.title).font = TITLE_FONT
        
        mode_str = "DEMO MODE (SAMPLE DATA)" if meta.is_demo_mode else "LIVE TELECRM"
        ws.cell(row=start_row + 2, column=1, value=f"Scope: {meta.scope_name} ({meta.scope_type}) | Platform: {meta.platform or 'Facebook'} | Origin: {mode_str}").font = META_FONT
        ws.cell(row=start_row + 3, column=1, value=f"Period: {meta.date_range_label} | Data As Of: {meta.data_as_of} IST | Generated At: {meta.generated_at} IST").font = META_FONT
        
        if meta.filters:
            f_str = " | ".join(f"{k}: {v}" for k, v in meta.filters.items() if v)
            ws.cell(row=start_row + 4, column=1, value=f"Filters: {f_str}").font = META_FONT
            return start_row + 6
        return start_row + 5

    @classmethod
    def _write_kpis_block(cls, ws, kpis, start_row: int) -> int:
        ws.cell(row=start_row, column=1, value="KEY METRICS").font = Font(name="Arial", size=9, bold=True, color="0F172A")
        start_row += 1
        for idx, k in enumerate(kpis):
            col = idx + 1
            c_lbl = ws.cell(row=start_row, column=col, value=k.label)
            c_lbl.font = Font(name="Arial", size=8, bold=True, color="64748B")
            c_lbl.fill = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
            c_lbl.alignment = Alignment(horizontal="center")

            c_val = ws.cell(row=start_row + 1, column=col, value=k.value)
            c_val.font = Font(name="Arial", size=12, bold=True, color="0F172A")
            c_val.fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
            c_val.alignment = Alignment(horizontal="center")

        return start_row + 3

    @classmethod
    def _write_table_block(cls, ws, table: ReportTable, start_row: int) -> int:
        if table.title:
            ws.cell(row=start_row, column=1, value=table.title).font = TITLE_FONT
            start_row += 1
        if table.subtitle:
            ws.cell(row=start_row, column=1, value=table.subtitle).font = META_FONT
            start_row += 1

        # Header Row
        for col_idx, header in enumerate(table.headers, start=1):
            cell = ws.cell(row=start_row, column=col_idx, value=header)
            cell.font = HEADER_FONT
            cell.fill = HEADER_FILL
            align = table.alignments[col_idx - 1] if (table.alignments and col_idx - 1 < len(table.alignments)) else "center"
            cell.alignment = Alignment(horizontal=align, vertical="center")
            cell.border = THIN_BORDER
        start_row += 1

        # Data Rows
        for r_idx, row in enumerate(table.rows):
            is_alt = (r_idx % 2 == 1)
            row_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid") if is_alt else PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

            for col_idx, cell_data in enumerate(row.cells, start=1):
                c = ws.cell(row=start_row, column=col_idx, value=cell_data.value)
                align = cell_data.align or (table.alignments[col_idx - 1] if (table.alignments and col_idx - 1 < len(table.alignments)) else "left")
                c.alignment = Alignment(horizontal=align, vertical="center")
                c.border = THIN_BORDER

                if row.is_total:
                    c.font = TOTAL_FONT
                    c.fill = TOTAL_FILL
                else:
                    c.font = DATA_FONT
                    c.fill = row_fill

                # Format numbers
                cls._format_number(c, cell_data.value)

            start_row += 1

        # Footer Rows
        if table.footers:
            for frow in table.footers:
                for col_idx, cell_data in enumerate(frow.cells, start=1):
                    c = ws.cell(row=start_row, column=col_idx, value=cell_data.value)
                    align = cell_data.align or "right"
                    c.alignment = Alignment(horizontal=align, vertical="center")
                    c.font = TOTAL_FONT
                    c.fill = TOTAL_FILL
                    c.border = TOTAL_BORDER
                    cls._format_number(c, cell_data.value)
                start_row += 1

        return start_row

    @classmethod
    def _write_summary_sheet(cls, ws, payload: ReportPayload):
        meta = payload.metadata
        r = cls._write_metadata_block(ws, meta, 1)
        if payload.kpis:
            r = cls._write_kpis_block(ws, payload.kpis, r)
        cls._auto_fit_columns(ws)

    @classmethod
    def _write_table_sheet(cls, ws, meta, table: ReportTable):
        r = cls._write_metadata_block(ws, meta, 1)
        cls._write_table_block(ws, table, r)
        ws.freeze_panes = "A6"
        cls._auto_fit_columns(ws)

    @classmethod
    def _format_number(cls, cell, val: Any):
        if isinstance(val, (int, float)):
            if isinstance(val, float):
                cell.number_format = "#,##0.0"
            else:
                cell.number_format = "#,##0"
        elif isinstance(val, str) and val.endswith("%"):
            try:
                num = float(val.replace("%", "").strip())
                cell.value = num / 100.0
                cell.number_format = "0.0%"
            except ValueError:
                pass

    @classmethod
    def _auto_fit_columns(cls, ws):
        for col in ws.columns:
            max_len = 0
            col_letter = get_column_letter(col[0].column)
            for cell in col:
                val = str(cell.value or "")
                if "\n" in val:
                    val = max(val.split("\n"), key=len)
                max_len = max(max_len, len(val))
            ws.column_dimensions[col_letter].width = max(max_len + 3, 10)
