"""
Executive Word (.DOCX) Exporter for TeleCRM Campaign Intelligence.
Uses python-docx to generate genuine, fully editable Microsoft Word documents.
Features:
- Professional styling with consistent typography and heading hierarchy
- Header shading, bold headers, table borders, and bold totals
- Section-level orientation (Landscape for wide matrices, Portrait otherwise)
- Table header repetition across pages (w:tblHeader) and row integrity (w:cantSplit)
- High-resolution embedded charts
- Auditable metadata table and DEMO badge
"""
import io
import logging
from typing import List, Optional

import docx
from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor

from app.services.export.chart_generator import (
    render_donut_chart,
    render_horizontal_bar_chart,
    render_trend_line_chart,
)
from app.services.export.report_schema import ReportPayload, ReportTable

logger = logging.getLogger("telecrm_analytics.docx_exporter")


def _set_cell_background(cell, hex_color: str):
    """Set background color of a table cell."""
    tc_pr = cell._element.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    tc_pr.append(shd)


def _set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
    """Set cell padding in twips."""
    tc_pr = cell._element.get_or_add_tcPr()
    tc_mar = parse_xml(
        f'<w:tcMar {nsdecls("w")}>'
        f'<w:top w:w="{top}" w:type="dxa"/>'
        f'<w:bottom w:w="{bottom}" w:type="dxa"/>'
        f'<w:left w:w="{left}" w:type="dxa"/>'
        f'<w:right w:w="{right}" w:type="dxa"/>'
        f'</w:tcMar>'
    )
    tc_pr.append(tc_mar)


def _set_repeat_header(row):
    """Ensure Word repeats this table header row across pages."""
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:tblHeader"))


def _set_cant_split(row):
    """Ensure Word does not split this row across page breaks."""
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))


class DocxExporter:

    @classmethod
    def generate(cls, payload: ReportPayload) -> bytes:
        """
        Generate Microsoft Word (.docx) document bytes from ReportPayload.
        """
        doc = Document()
        meta = payload.metadata

        # Check if wide matrix requires landscape
        has_wide_table = any(len(t.headers) > 6 or t.orientation_hint == "landscape" for t in payload.tables)

        section = doc.sections[0]
        if has_wide_table:
            section.orientation = WD_ORIENT.LANDSCAPE
            section.page_width = Inches(11.69)
            section.page_height = Inches(8.27)
        else:
            section.orientation = WD_ORIENT.PORTRAIT
            section.page_width = Inches(8.27)
            section.page_height = Inches(11.69)

        section.top_margin = Inches(0.5)
        section.bottom_margin = Inches(0.5)
        section.left_margin = Inches(0.5)
        section.right_margin = Inches(0.5)

        # Base font styling
        style = doc.styles["Normal"]
        font = style.font
        font.name = "Arial"
        font.size = Pt(8.5)
        font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

        # 1. Header & Title Block
        brand_p = doc.add_paragraph()
        brand_run = brand_p.add_run(meta.brand.upper())
        brand_run.font.size = Pt(9)
        brand_run.font.bold = True
        brand_run.font.color.rgb = RGBColor(0x5B, 0x8D, 0xEF)
        brand_p.paragraph_format.space_after = Pt(2)

        title_p = doc.add_paragraph()
        title_run = title_p.add_run(meta.title)
        title_run.font.size = Pt(16)
        title_run.font.bold = True
        title_run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        title_p.paragraph_format.space_after = Pt(4)

        # Demo Banner if Demo Mode
        if meta.is_demo_mode:
            demo_p = doc.add_paragraph()
            demo_run = demo_p.add_run("DEMO MODE — SAMPLE DATA (FOR DEMONSTRATION PURPOSES ONLY)")
            demo_run.font.size = Pt(9)
            demo_run.font.bold = True
            demo_run.font.color.rgb = RGBColor(0xEF, 0x44, 0x44)
            demo_p.paragraph_format.space_after = Pt(4)

        # Metadata Table
        meta_table = doc.add_table(rows=2, cols=2)
        meta_table.alignment = WD_TABLE_ALIGNMENT.CENTER
        meta_table.autofit = False

        # Left Column: Scope & Date Range
        c00 = meta_table.cell(0, 0)
        p00 = c00.paragraphs[0]
        r = p00.add_run(f"Scope: {meta.scope_name}\n")
        r.bold = True
        p00.add_run(f"Platform: {meta.platform or 'Facebook'}  |  Period: {meta.date_range_label}")
        p00.paragraph_format.space_after = Pt(2)

        # Right Column: Generated At & Data As Of
        c01 = meta_table.cell(0, 1)
        p01 = c01.paragraphs[0]
        p01.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        p01.add_run(f"Generated At: {meta.generated_at} IST\n")
        p01.add_run(f"Data As Of: {meta.data_as_of} IST  |  Sync: {meta.sync_status or 'COMPLETE'}")
        p01.paragraph_format.space_after = Pt(2)

        # Filters line if any
        c10 = meta_table.cell(1, 0)
        p10 = c10.paragraphs[0]
        if meta.filters:
            f_str = " | ".join(f"{k}: {v}" for k, v in meta.filters.items() if v)
            f_run = p10.add_run(f"Applied Filters: {f_str}")
            f_run.font.size = Pt(7.5)
            f_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

        c11 = meta_table.cell(1, 1)
        p11 = c11.paragraphs[0]
        p11.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        mode_str = "DEMO MODE (SAMPLE DATA)" if meta.is_demo_mode else "LIVE TELECRM"
        mode_run = p11.add_run(f"Data Origin: {mode_str}")
        mode_run.font.size = Pt(7.5)
        mode_run.font.bold = True
        mode_run.font.color.rgb = RGBColor(0xEF, 0x44, 0x44) if meta.is_demo_mode else RGBColor(0x10, 0xB9, 0x81)

        doc.add_paragraph().paragraph_format.space_after = Pt(6)

        # 2. Key Performance Indicators
        if payload.kpis:
            kpi_p = doc.add_paragraph()
            kpi_run = kpi_p.add_run("Key Performance Indicators")
            kpi_run.font.size = Pt(11)
            kpi_run.font.bold = True
            kpi_run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
            kpi_p.paragraph_format.space_after = Pt(4)

            kpi_cols = len(payload.kpis)
            k_tbl = doc.add_table(rows=1, cols=kpi_cols)
            k_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            k_tbl.autofit = True

            for idx, k in enumerate(payload.kpis):
                cell = k_tbl.cell(0, idx)
                _set_cell_background(cell, "F8FAFC")
                _set_cell_margins(cell, 80, 80, 100, 100)
                cp = cell.paragraphs[0]
                cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
                
                lbl_r = cp.add_run(f"{k.label.upper()}\n")
                lbl_r.font.size = Pt(7)
                lbl_r.font.bold = True
                lbl_r.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

                val_r = cp.add_run(f"{k.value}")
                val_r.font.size = Pt(13)
                val_r.font.bold = True
                val_r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

                if k.subtext:
                    sub_r = cp.add_run(f"\n{k.subtext}")
                    sub_r.font.size = Pt(6.5)
                    sub_r.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

            doc.add_paragraph().paragraph_format.space_after = Pt(8)

        # 3. Charts (if any)
        if payload.charts:
            for cspec in payload.charts:
                img_buf = None
                if cspec.chart_type == "donut":
                    img_buf = render_donut_chart(cspec.title, cspec.labels, cspec.values, width_in=4.8, height_in=2.5)
                elif cspec.chart_type in ("horizontal_bar", "bar"):
                    img_buf = render_horizontal_bar_chart(cspec.title, cspec.labels, cspec.values, width_in=5.2, height_in=2.5)
                elif cspec.chart_type == "line":
                    img_buf = render_trend_line_chart(cspec.title, cspec.labels, cspec.values, width_in=6.2, height_in=2.5)

                if img_buf:
                    chart_p = doc.add_paragraph()
                    chart_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    chart_p.paragraph_format.space_before = Pt(4)
                    chart_p.paragraph_format.space_after = Pt(8)
                    chart_p.add_run().add_picture(img_buf, width=Inches(5.0))

        # 4. Tables
        for table in payload.tables:
            if table.title:
                tp = doc.add_paragraph()
                trun = tp.add_run(table.title)
                trun.font.size = Pt(11)
                trun.font.bold = True
                trun.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
                tp.paragraph_format.space_before = Pt(8)
                tp.paragraph_format.space_after = Pt(2)

            if table.subtitle:
                sp = doc.add_paragraph()
                srun = sp.add_run(table.subtitle)
                srun.font.size = Pt(7.5)
                srun.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
                sp.paragraph_format.space_after = Pt(4)

            num_cols = len(table.headers)
            total_rows = 1 + len(table.rows) + (len(table.footers) if table.footers else 0)
            t = doc.add_table(rows=total_rows, cols=num_cols)
            t.alignment = WD_TABLE_ALIGNMENT.CENTER
            t.autofit = True

            # Header Row
            hdr_row = t.rows[0]
            _set_repeat_header(hdr_row)
            _set_cant_split(hdr_row)

            for c_i, header_text in enumerate(table.headers):
                cell = hdr_row.cells[c_i]
                _set_cell_background(cell, "1E293B")
                _set_cell_margins(cell, 60, 60, 80, 80)
                cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
                p = cell.paragraphs[0]
                align = table.alignments[c_i] if (table.alignments and c_i < len(table.alignments)) else "center"
                p.alignment = WD_ALIGN_PARAGRAPH.RIGHT if align == "right" else WD_ALIGN_PARAGRAPH.LEFT if align == "left" else WD_ALIGN_PARAGRAPH.CENTER
                p.paragraph_format.space_after = Pt(0)
                r = p.add_run(header_text)
                r.font.size = Pt(7.5)
                r.font.bold = True
                r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

            # Data Rows
            row_cursor = 1
            for r_idx, row in enumerate(table.rows):
                tbl_row = t.rows[row_cursor]
                _set_cant_split(tbl_row)
                bg_color = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"

                for c_i, cell_data in enumerate(row.cells):
                    cell = tbl_row.cells[c_i]
                    _set_cell_background(cell, bg_color)
                    _set_cell_margins(cell, 40, 40, 70, 70)
                    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
                    p = cell.paragraphs[0]
                    p.paragraph_format.space_after = Pt(0)

                    align = cell_data.align or (table.alignments[c_i] if (table.alignments and c_i < len(table.alignments)) else "left")
                    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT if align == "right" else WD_ALIGN_PARAGRAPH.LEFT if align == "left" else WD_ALIGN_PARAGRAPH.CENTER

                    val_str = str(cell_data.value) if cell_data.value is not None else "—"
                    r = p.add_run(val_str)
                    r.font.size = Pt(7.5)
                    if row.is_total or cell_data.bold:
                        r.font.bold = True
                        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

                row_cursor += 1

            # Footers / Totals
            if table.footers:
                for frow in table.footers:
                    tbl_row = t.rows[row_cursor]
                    _set_cant_split(tbl_row)
                    for c_i, cell_data in enumerate(frow.cells):
                        cell = tbl_row.cells[c_i]
                        _set_cell_background(cell, "EDF2F7")
                        _set_cell_margins(cell, 50, 50, 70, 70)
                        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
                        p = cell.paragraphs[0]
                        p.paragraph_format.space_after = Pt(0)
                        align = cell_data.align or "right"
                        p.alignment = WD_ALIGN_PARAGRAPH.RIGHT if align == "right" else WD_ALIGN_PARAGRAPH.LEFT
                        val_str = str(cell_data.value) if cell_data.value is not None else "—"
                        r = p.add_run(val_str)
                        r.font.size = Pt(7.5)
                        r.font.bold = True
                        r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
                    row_cursor += 1

            doc.add_paragraph().paragraph_format.space_after = Pt(8)

        # Footer
        footer = section.footer
        fp = footer.paragraphs[0]
        fp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        f_run = fp.add_run(f"TeleCRM Campaign Intelligence • Data As Of: {meta.data_as_of} IST • Asia/Kolkata")
        f_run.font.size = Pt(7)
        f_run.font.color.rgb = RGBColor(0x8A, 0x8F, 0x9C)

        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue()
