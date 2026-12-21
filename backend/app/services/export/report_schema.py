"""
Standardized Report Data Schema for Centralized Exporter.
All format exporters (PDF, CSV, DOCX, XLSX) consume this single authoritative schema.
"""
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, Field


class ReportMetadata(BaseModel):
    title: str
    brand: str = "TeleCRM Campaign Intelligence"
    report_type: str
    scope_type: str = "campaign"  # campaign | organic | system
    scope_name: str
    platform: Optional[str] = "Facebook"
    date_range_label: str
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    data_origin: str = "LIVE_TELECRM"
    is_demo_mode: bool = False
    data_as_of: str
    generated_at: str
    sync_status: Optional[str] = "COMPLETE"
    generated_by: str = "TeleCRM Analytics"
    filters: Dict[str, str] = Field(default_factory=dict)
    summary_text: Optional[str] = None


class KpiItem(BaseModel):
    label: str
    value: Union[int, float, str]
    subtext: Optional[str] = None
    color: Optional[str] = None  # e.g. "#5B8DEF" or "#3DD68C"


class ReportTableCell(BaseModel):
    value: Any
    align: str = "left"  # left | center | right
    bold: bool = False
    color: Optional[str] = None
    bg_color: Optional[str] = None


class ReportTableRow(BaseModel):
    cells: List[ReportTableCell]
    is_header: bool = False
    is_total: bool = False


class ReportTable(BaseModel):
    title: Optional[str] = None
    subtitle: Optional[str] = None
    headers: List[str]
    col_widths: Optional[List[float]] = None  # relative weights
    alignments: Optional[List[str]] = None   # left | center | right
    rows: List[ReportTableRow] = Field(default_factory=list)
    footers: Optional[List[ReportTableRow]] = None
    repeat_header: bool = True
    orientation_hint: Optional[str] = None  # landscape | portrait | auto


class ChartSpec(BaseModel):
    chart_type: str  # donut | horizontal_bar | vertical_bar | line | funnel
    title: str
    labels: List[str]
    values: List[Union[int, float]]
    colors: Optional[List[str]] = None
    extra: Optional[Dict[str, Any]] = None


class ReportPayload(BaseModel):
    report_type: str
    filename_base: str
    metadata: ReportMetadata
    kpis: List[KpiItem] = Field(default_factory=list)
    tables: List[ReportTable] = Field(default_factory=list)
    charts: List[ChartSpec] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)
