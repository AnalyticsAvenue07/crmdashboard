"""
High-Resolution Chart Generator for PDF and DOCX exports.
Renders print-quality vector-like raster graphics (300 DPI) into in-memory byte buffers using headless Matplotlib.
"""
import io
import logging
from typing import Dict, List, Optional, Union

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.ticker as ticker

logger = logging.getLogger("telecrm_analytics.chart_generator")

# Semantic status color palette matching the application
STATUS_COLORS: Dict[str, str] = {
    "Fresh Leads": "#5B8DEF",
    "Presentation Scheduled": "#818CF8",
    "Presentation Done": "#3DD68C",
    "Call Not Picked": "#F59E0B",
    "Call Back Later": "#FB923C",
    "Fee Pending": "#C084FC",
    "Future Prospect": "#38BDF8",
    "Not Interested": "#94A3B8",
    "Won": "#10B981",
    "Lost": "#EF4444",
    "Wrong Number": "#64748B",
}

DEFAULT_PALETTE = [
    "#5B8DEF", "#3DD68C", "#818CF8", "#F59E0B", "#C084FC",
    "#38BDF8", "#FB923C", "#94A3B8", "#10B981", "#EF4444"
]


def _get_color(label: str, idx: int) -> str:
    return STATUS_COLORS.get(label, DEFAULT_PALETTE[idx % len(DEFAULT_PALETTE)])


def render_donut_chart(
    title: str,
    labels: List[str],
    values: List[Union[int, float]],
    center_text: Optional[str] = None,
    width_in: float = 4.5,
    height_in: float = 3.0,
) -> Optional[io.BytesIO]:
    """Render an executive-styled donut chart."""
    if not labels or not values or sum(values) == 0:
        return None

    try:
        colors = [_get_color(lbl, i) for i, lbl in enumerate(labels)]
        fig, ax = plt.subplots(figsize=(width_in, height_in), dpi=300)
        
        # Donut wedge
        wedges, texts, autotexts = ax.pie(
            values,
            labels=None,
            autopct=lambda pct: f"{pct:.1f}%" if pct >= 4.0 else "",
            pctdistance=0.75,
            colors=colors,
            startangle=140,
            wedgeprops=dict(width=0.45, edgecolor="white", linewidth=1.5),
        )
        
        for autotext in autotexts:
            autotext.set_fontsize(7.5)
            autotext.set_fontweight("bold")
            autotext.set_color("#1E293B")

        if center_text:
            ax.text(0, 0, center_text, ha="center", va="center", fontsize=9, fontweight="bold", color="#0F172A")

        ax.set_title(title, fontsize=10, fontweight="bold", pad=8, color="#0F172A")

        # Legend on the side
        legend_labels = [f"{lbl} ({val})" for lbl, val in zip(labels, values)]
        ax.legend(
            wedges,
            legend_labels,
            title="Statuses",
            loc="center left",
            bbox_to_anchor=(1, 0, 0.5, 1),
            fontsize=7,
            title_fontsize=8,
            frameon=False,
        )

        buf = io.BytesIO()
        plt.savefig(buf, format="png", bbox_inches="tight", dpi=300, transparent=False, facecolor="white")
        plt.close(fig)
        buf.seek(0)
        return buf
    except Exception as e:
        logger.error(f"Error rendering donut chart: {e}")
        plt.close("all")
        return None


def render_horizontal_bar_chart(
    title: str,
    labels: List[str],
    values: List[Union[int, float]],
    x_label: str = "Leads",
    width_in: float = 5.0,
    height_in: float = 3.0,
) -> Optional[io.BytesIO]:
    """Render a clean horizontal bar chart."""
    if not labels or not values or sum(values) == 0:
        return None

    try:
        # Invert to have highest on top
        rev_labels = list(reversed(labels))
        rev_values = list(reversed(values))
        colors = [STATUS_COLORS.get(lbl, "#5B8DEF") for lbl in rev_labels]

        fig, ax = plt.subplots(figsize=(width_in, height_in), dpi=300)
        bars = ax.barh(rev_labels, rev_values, color=colors, height=0.6, edgecolor="none")

        # Add data labels
        for bar in bars:
            val = bar.get_width()
            if val > 0:
                ax.annotate(
                    f"{int(val) if isinstance(val, int) or val.is_integer() else val}",
                    xy=(val, bar.get_y() + bar.get_height() / 2),
                    xytext=(4, 0),
                    textcoords="offset points",
                    ha="left",
                    va="center",
                    fontsize=7.5,
                    fontweight="bold",
                    color="#334155",
                )

        ax.set_title(title, fontsize=10, fontweight="bold", pad=8, color="#0F172A")
        ax.set_xlabel(x_label, fontsize=8, color="#475569")
        ax.tick_params(axis="both", which="major", labelsize=7.5)
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)
        ax.spines["left"].set_color("#CBD5E1")
        ax.spines["bottom"].set_color("#CBD5E1")
        ax.xaxis.set_major_locator(ticker.MaxNLocator(integer=True))

        buf = io.BytesIO()
        plt.savefig(buf, format="png", bbox_inches="tight", dpi=300, transparent=False, facecolor="white")
        plt.close(fig)
        buf.seek(0)
        return buf
    except Exception as e:
        logger.error(f"Error rendering horizontal bar chart: {e}")
        plt.close("all")
        return None


def render_trend_line_chart(
    title: str,
    dates: List[str],
    values: List[Union[int, float]],
    y_label: str = "Leads",
    width_in: float = 6.0,
    height_in: float = 2.8,
) -> Optional[io.BytesIO]:
    """Render a clean time-series trend line chart."""
    if not dates or not values:
        return None

    try:
        fig, ax = plt.subplots(figsize=(width_in, height_in), dpi=300)
        x_indices = list(range(len(dates)))

        ax.plot(x_indices, values, marker="o", markersize=4, color="#5B8DEF", linewidth=2, label="Leads")
        ax.fill_between(x_indices, values, color="#5B8DEF", alpha=0.15)

        # Set x tick labels nicely
        ax.set_xticks(x_indices)
        ax.set_xticklabels(dates, rotation=35, ha="right", fontsize=7)
        ax.set_title(title, fontsize=10, fontweight="bold", pad=8, color="#0F172A")
        ax.set_ylabel(y_label, fontsize=8, color="#475569")
        ax.tick_params(axis="y", labelsize=7.5)
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)
        ax.spines["left"].set_color("#CBD5E1")
        ax.spines["bottom"].set_color("#CBD5E1")
        ax.yaxis.set_major_locator(ticker.MaxNLocator(integer=True))
        ax.grid(axis="y", linestyle="--", alpha=0.4, color="#E2E8F0")

        buf = io.BytesIO()
        plt.savefig(buf, format="png", bbox_inches="tight", dpi=300, transparent=False, facecolor="white")
        plt.close(fig)
        buf.seek(0)
        return buf
    except Exception as e:
        logger.error(f"Error rendering trend line chart: {e}")
        plt.close("all")
        return None
