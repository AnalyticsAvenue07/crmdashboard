"""
Executive PDF Exporter for TeleCRM Campaign Intelligence.
Uses ReportLab to generate print-ready, auditable executive reports.
Features:
- Dynamic orientation (Landscape for wide matrices >6 cols, Portrait otherwise)
- Two-pass NumberedCanvas for 'Page X of Y' and running headers/footers
- Flowable Paragraph cells preventing text clipping or overflow
- Header row repetition across multi-page tables (repeatRows=1)
- High-resolution embedded charts
- Applied filters and auditable metadata banner
- Demo watermark banner when in DEMO mode
"""
import io
import logging
from typing import Any, List, Optional

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape, portrait
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    HRFlowable,
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.services.export.chart_generator import (
    render_donut_chart,
    render_horizontal_bar_chart,
    render_trend_line_chart,
)
from app.services.export.report_schema import ReportPayload, ReportTable

logger = logging.getLogger("telecrm_analytics.pdf_exporter")


class NumberedCanvas(canvas.Canvas):
    """
    Two-pass canvas to accurately compute total pages ('Page X of Y')
    and render running headers and footers with timestamps and branding.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_decorations(self, total_pages: int):
        self.saveState()
        page_w, page_h = self._pagesize

        # Running Header (on pages 2+)
        if self._pageNumber > 1:
            self.setFont("Helvetica-Bold", 7.5)
            self.setFillColor(colors.HexColor("#475569"))
            header_title = getattr(self, "report_title", "TeleCRM Campaign Intelligence")
            scope_name = getattr(self, "scope_name", "")
            self.drawString(36, page_h - 26, f"TeleCRM Campaign Intelligence • {header_title}")
            if scope_name:
                self.setFont("Helvetica", 7)
                self.drawRightString(page_w - 36, page_h - 26, scope_name)

            self.setStrokeColor(colors.HexColor("#CBD5E1"))
            self.setLineWidth(0.5)
            self.line(36, page_h - 30, page_w - 36, page_h - 30)

        # Demo Watermark Banner (if demo mode)
        if getattr(self, "is_demo_mode", False):
            self.setFont("Helvetica-Bold", 8)
            self.setFillColor(colors.HexColor("#EF4444"))
            self.drawCentredString(page_w / 2, page_h - 18, "DEMO MODE — SAMPLE DATA (FOR DEMONSTRATION PURPOSES ONLY)")

        # Running Footer (on all pages)
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.5)
        self.line(36, 32, page_w - 36, 32)

        self.setFont("Helvetica", 7)
        self.setFillColor(colors.HexColor("#64748B"))
        data_as_of = getattr(self, "data_as_of", "")
        as_of_txt = f"Data As Of: {data_as_of} IST" if data_as_of else ""
        left_footer = f"TeleCRM Campaign Intelligence • {as_of_txt} • Asia/Kolkata"
        self.drawString(36, 20, left_footer)

        page_str = f"Page {self._pageNumber} of {total_pages}"
        self.drawRightString(page_w - 36, 20, page_str)

        self.restoreState()


class PdfExporter:

    @classmethod
    def generate(cls, payload: ReportPayload) -> bytes:
        """
        Build an executive-grade PDF document in memory and return the raw bytes.
        """
        buf = io.BytesIO()

        # Decide orientation based on table widths
        is_landscape = False
        for table in payload.tables:
            if table.orientation_hint == "landscape" or len(table.headers) > 6:
                is_landscape = True
                break

        pagesize = landscape(A4) if is_landscape else portrait(A4)
        margin = 36  # 0.5 inch margins

        doc = SimpleDocTemplate(
            buf,
            pagesize=pagesize,
            leftMargin=margin,
            rightMargin=margin,
            topMargin=margin + (10 if is_landscape else 6),
            bottomMargin=margin,
        )

        usable_w = pagesize[0] - (2 * margin)

        # Styles
        styles = getSampleStyleSheet()

        title_style = ParagraphStyle(
            "DocTitle",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=16,
            leading=20,
            textColor=colors.HexColor("#0F172A"),
        )
        subtitle_style = ParagraphStyle(
            "DocSubTitle",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8.5,
            leading=12,
            textColor=colors.HexColor("#475569"),
        )
        section_h_style = ParagraphStyle(
            "SectionHeader",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=10.5,
            leading=14,
            textColor=colors.HexColor("#0F172A"),
            spaceBefore=8,
            spaceAfter=4,
        )
        th_style = ParagraphStyle(
            "TableHeader",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=7.5,
            leading=9.5,
            alignment=TA_CENTER,
            textColor=colors.white,
        )
        cell_l_style = ParagraphStyle(
            "CellLeft",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=7,
            leading=9,
            alignment=TA_LEFT,
            textColor=colors.HexColor("#1E293B"),
        )
        cell_c_style = ParagraphStyle(
            "CellCenter",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=7,
            leading=9,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#1E293B"),
        )
        cell_r_style = ParagraphStyle(
            "CellRight",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=7,
            leading=9,
            alignment=TA_RIGHT,
            textColor=colors.HexColor("#1E293B"),
        )
        total_r_style = ParagraphStyle(
            "TotalRight",
            parent=cell_r_style,
            fontName="Helvetica-Bold",
            textColor=colors.HexColor("#0F172A"),
        )
        total_l_style = ParagraphStyle(
            "TotalLeft",
            parent=cell_l_style,
            fontName="Helvetica-Bold",
            textColor=colors.HexColor("#0F172A"),
        )

        elements = []
        meta = payload.metadata

        # 1. Header Banner & Branding
        meta_left = [
            Paragraph(meta.brand.upper(), ParagraphStyle("Brand", fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=colors.HexColor("#5B8DEF"))),
            Paragraph(meta.title, title_style),
            Paragraph(f"<b>Scope:</b> {meta.scope_name}  •  <b>Platform:</b> {meta.platform or 'Facebook'}", subtitle_style),
            Paragraph(f"<b>Period:</b> {meta.date_range_label}", subtitle_style),
        ]

        # Mode Badge
        mode_badge = "DEMO MODE — SAMPLE DATA" if meta.is_demo_mode else "LIVE TELECRM PRODUCTION DATA"
        mode_color = colors.HexColor("#EF4444") if meta.is_demo_mode else colors.HexColor("#10B981")

        meta_right = [
            Paragraph(f"<b>Generated At:</b> {meta.generated_at} IST", cell_r_style),
            Paragraph(f"<b>Data As Of:</b> {meta.data_as_of} IST", cell_r_style),
            Paragraph(f"<b>Sync Status:</b> {meta.sync_status or 'COMPLETE'}", cell_r_style),
            Paragraph(f"<font color='{mode_color.hexval()}'><b>[ {mode_badge} ]</b></font>", cell_r_style),
        ]

        banner_table = Table([[meta_left, meta_right]], colWidths=[usable_w * 0.65, usable_w * 0.35])
        banner_table.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        elements.append(banner_table)

        # Filter audit line if any filters are active
        if meta.filters:
            filter_items = [f"<b>{k}:</b> {v}" for k, v in meta.filters.items() if v]
            if filter_items:
                f_text = "Applied Filters: " + "  |  ".join(filter_items)
                elements.append(Paragraph(f_text, ParagraphStyle("Filters", fontName="Helvetica", fontSize=7, leading=9, textColor=colors.HexColor("#64748B"))))

        elements.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#CBD5E1"), spaceBefore=6, spaceAfter=8))

        # 2. Executive KPI Summary Cards (if present)
        if payload.kpis:
            elements.append(Paragraph("Executive Performance Summary", section_h_style))
            kpi_cols = len(payload.kpis)
            col_w = usable_w / kpi_cols
            card_cells = []
            for k in payload.kpis:
                sub = f"<br/><font size='6.5' color='#64748B'>{k.subtext}</font>" if k.subtext else ""
                val_color = k.color or "#0F172A"
                card_content = [
                    Paragraph(k.label.upper(), ParagraphStyle("KpiLbl", fontName="Helvetica-Bold", fontSize=6.5, leading=8, textColor=colors.HexColor("#64748B"), alignment=TA_CENTER)),
                    Paragraph(f"<font color='{val_color}'><b>{k.value}</b></font>{sub}", ParagraphStyle("KpiVal", fontName="Helvetica-Bold", fontSize=13, leading=15, alignment=TA_CENTER)),
                ]
                card_cells.append(card_content)

            kpi_table = Table([card_cells], colWidths=[col_w] * kpi_cols)
            kpi_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]))
            elements.append(kpi_table)
            elements.append(Spacer(1, 8))

        # 3. Charts (if any)
        if payload.charts:
            chart_images = []
            for cspec in payload.charts:
                img_buf = None
                if cspec.chart_type == "donut":
                    img_buf = render_donut_chart(cspec.title, cspec.labels, cspec.values, width_in=4.2, height_in=2.4)
                elif cspec.chart_type in ("horizontal_bar", "bar"):
                    img_buf = render_horizontal_bar_chart(cspec.title, cspec.labels, cspec.values, width_in=4.5, height_in=2.4)
                elif cspec.chart_type == "line":
                    img_buf = render_trend_line_chart(cspec.title, cspec.labels, cspec.values, width_in=5.5, height_in=2.4)

                if img_buf:
                    chart_images.append(Image(img_buf, width=280, height=155))

            if len(chart_images) == 1:
                elements.append(chart_images[0])
                elements.append(Spacer(1, 8))
            elif len(chart_images) >= 2:
                # Pair charts 2-up in a table
                chart_row = [chart_images[0], chart_images[1]]
                c_table = Table([chart_row], colWidths=[usable_w / 2, usable_w / 2])
                c_table.setStyle(TableStyle([
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ]))
                elements.append(c_table)
                elements.append(Spacer(1, 8))

        # 4. Tables
        for t_idx, table in enumerate(payload.tables):
            if table.title:
                elements.append(Paragraph(table.title, section_h_style))
            if table.subtitle:
                elements.append(Paragraph(table.subtitle, ParagraphStyle("TSub", fontName="Helvetica", fontSize=7, leading=9, textColor=colors.HexColor("#64748B"), spaceAfter=3)))

            # Compute column widths
            num_cols = len(table.headers)
            if table.col_widths and len(table.col_widths) == num_cols:
                # Normalize col widths
                weight_sum = sum(table.col_widths)
                computed_col_w = [(w / weight_sum) * usable_w for w in table.col_widths]
            else:
                # First col wider (e.g. status or assignee), others even
                if num_cols > 2:
                    first_col_w = min(130, usable_w * 0.28)
                    other_col_w = (usable_w - first_col_w) / (num_cols - 1)
                    computed_col_w = [first_col_w] + [other_col_w] * (num_cols - 1)
                else:
                    computed_col_w = [usable_w / num_cols] * num_cols

            # Build table data
            table_data = []

            # Headers
            header_row = []
            for h_idx, h in enumerate(table.headers):
                align = table.alignments[h_idx] if (table.alignments and h_idx < len(table.alignments)) else "center"
                h_style_use = ParagraphStyle(f"TH_{h_idx}", parent=th_style, alignment=TA_RIGHT if align == "right" else TA_LEFT if align == "left" else TA_CENTER)
                header_row.append(Paragraph(h, h_style_use))
            table_data.append(header_row)

            # Body rows
            for row in table.rows:
                r_cells = []
                for c_idx, cell in enumerate(row.cells):
                    align = cell.align or (table.alignments[c_idx] if (table.alignments and c_idx < len(table.alignments)) else "left")
                    if row.is_total:
                        c_style = total_r_style if align == "right" else total_l_style if align == "left" else cell_c_style
                    else:
                        c_style = cell_r_style if align == "right" else cell_l_style if align == "left" else cell_c_style

                    cell_val = str(cell.value) if cell.value is not None else "—"
                    r_cells.append(Paragraph(cell_val, c_style))
                table_data.append(r_cells)

            # Footer rows
            if table.footers:
                for frow in table.footers:
                    f_cells = []
                    for c_idx, cell in enumerate(frow.cells):
                        align = cell.align or "right"
                        c_style = total_r_style if align == "right" else total_l_style
                        cell_val = str(cell.value) if cell.value is not None else "—"
                        f_cells.append(Paragraph(cell_val, c_style))
                    table_data.append(f_cells)

            # Style Table
            t_style = [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),  # Header dark slate
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
            ]

            # Alternating rows
            for r_i in range(1, len(table_data)):
                if r_i % 2 == 0:
                    t_style.append(("BACKGROUND", (0, r_i), (-1, r_i), colors.HexColor("#F8FAFC")))

            # Total rows highlight
            total_start = len(table.rows) + 1 if table.footers else -1
            if table.footers:
                for fr_i in range(total_start, len(table_data)):
                    t_style.append(("BACKGROUND", (0, fr_i), (-1, fr_i), colors.HexColor("#EDF2F7")))
                    t_style.append(("LINEABOVE", (0, fr_i), (-1, fr_i), 1.2, colors.HexColor("#0F172A")))

            pdf_table = Table(
                table_data,
                colWidths=computed_col_w,
                repeatRows=1 if table.repeat_header else 0,
            )
            pdf_table.setStyle(TableStyle(t_style))

            elements.append(pdf_table)
            elements.append(Spacer(1, 8))

        # Build document with custom canvas
        def make_canvas(*args, **kwargs):
            c = NumberedCanvas(*args, **kwargs)
            c.report_title = meta.title
            c.scope_name = f"{meta.scope_type.upper()}: {meta.scope_name}"
            c.data_as_of = meta.data_as_of
            c.is_demo_mode = meta.is_demo_mode
            return c

        doc.build(elements, canvasmaker=make_canvas)
        return buf.getvalue()
