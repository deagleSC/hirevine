"""A candidate's report as a PDF: A4, one column, in the brand's type. Drawn in Python, so there's no browser to run."""

from __future__ import annotations

import logging
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo

from fpdf import FPDF

if TYPE_CHECKING:
    from app.domain.exports import Report

IST = ZoneInfo("Asia/Kolkata")
ASSETS = Path(__file__).parent.parent / "assets"
INK, MUTED, LINE = (26, 26, 26), (95, 100, 112), (218, 220, 226)
MARGIN = 16
LEAD = 5.2  # line height of body text, in mm

# A name in a script we carry no letters for prints as boxes; that isn't worth a warning for every letter.
logging.getLogger("fpdf").setLevel(logging.ERROR)
logging.getLogger("fontTools").setLevel(logging.ERROR)


@lru_cache(maxsize=32)
def _font(name: str) -> str:
    return str(ASSETS / "fonts" / f"{name}.ttf")


def day(value: Any) -> str:
    at = datetime.fromisoformat(value) if isinstance(value, str) else value
    return f"{at.astimezone(IST):%-d %b %Y}"


class Page(FPDF):
    def __init__(self, printed: str) -> None:
        super().__init__(format="A4")
        self.printed = printed
        self.add_font("outfit", "", _font("outfit-400"))
        self.add_font("outfit", "B", _font("outfit-600"))
        for name in ("noto-latin", "noto-latin-ext", "noto-devanagari"):
            self.add_font(name, "", _font(name))
        self.set_fallback_fonts(["noto-latin", "noto-latin-ext", "noto-devanagari"], exact_match=False)
        self.set_margins(MARGIN, MARGIN)
        self.c_margin = 0
        self.set_auto_page_break(True, margin=24)
        self.alias_nb_pages()
        self.add_page()

    @property
    def width(self) -> float:
        return self.w - 2 * MARGIN

    def header(self) -> None:
        self.image(ASSETS / "mark.svg", x=MARGIN, y=12, w=8)
        self.type(12, bold=True)
        self.set_xy(MARGIN + 10.5, 12)
        self.cell(60, 8, "Hirevine")
        self.type(9, MUTED)
        self.set_xy(MARGIN, 12)
        self.cell(self.width, 8, self.printed, align="R")
        self.rule(24)
        self.set_y(31)

    def footer(self) -> None:
        self.rule(self.h - 18)
        self.set_y(-15)
        self.type(8.5, MUTED)
        self.cell(self.width, 5, "Scores are AI suggestions. A person makes every decision. Confidential.")
        self.set_x(MARGIN)
        self.cell(self.width, 5, f"Page {self.page_no()} of {{nb}}", align="R")

    def type(self, size: float, colour: tuple[int, int, int] = INK, *, bold: bool = False) -> None:
        self.set_font("outfit", "B" if bold else "", size)
        self.set_text_color(*colour)

    def rule(self, y: float, x: float = MARGIN, w: float | None = None) -> None:
        self.set_draw_color(*LINE)
        self.set_line_width(0.2)
        self.line(x, y, x + (w or self.width), y)

    def text_at(self, x: float, w: float, text: str, *, lead: float = LEAD, align: str = "L") -> None:
        self.set_x(x)
        self.multi_cell(w, lead, text, align=align, new_x="LMARGIN", new_y="NEXT")

    def height(self, w: float, text: str, lead: float = LEAD) -> float:
        return float(self.multi_cell(w, lead, text, dry_run=True, output="HEIGHT")) if text else 0.0

    def heading(self, text: str, *, room: float = 24) -> None:
        """A section's title, never left alone at the foot of a page."""
        if self.will_page_break(room):
            self.add_page()
        self.ln(6)
        self.type(12, bold=True)
        self.text_at(MARGIN, self.width, text, lead=7)
        self.ln(1)


def _figures(pdf: Page, figures: list[tuple[str, str, str]]) -> None:
    top, w = pdf.get_y() + 4, pdf.width / len(figures)
    pdf.rule(top)
    bottom = top
    for i, (label, value, detail) in enumerate(figures):
        x = MARGIN + i * w + (4 if i else 0)
        inner = w - (6 if i else 3)
        pdf.set_y(top + 3)
        pdf.type(9, MUTED)
        pdf.text_at(x, inner, label, lead=5)
        pdf.type(14, bold=True)
        pdf.text_at(x, inner, value, lead=7.5)
        pdf.type(8.5, MUTED)
        pdf.text_at(x, inner, detail, lead=4.4)
        bottom = max(bottom, pdf.get_y() + 3)
    pdf.set_draw_color(*LINE)
    for i in range(1, len(figures)):
        pdf.line(MARGIN + i * w, top, MARGIN + i * w, bottom)
    pdf.rule(bottom)
    pdf.set_y(bottom)


def _stages(pdf: Page, stages: list[dict[str, Any]]) -> None:
    pdf.heading("Stages")
    for s in stages:
        pdf.rule(pdf.get_y())
        y = pdf.get_y() + 1.8
        pdf.set_xy(MARGIN, y)
        pdf.type(10, bold=True)
        pdf.cell(90, LEAD, s["label"])
        pdf.type(10, MUTED)
        pdf.cell(50, LEAD, day(s["at"]))
        pdf.type(10, bold=True)
        pdf.set_x(MARGIN)
        pdf.cell(pdf.width, LEAD, s["score"], align="R")
        pdf.set_y(y + LEAD + 1.8)


def _evidence(pdf: Page, group: dict[str, Any]) -> None:
    pdf.heading(group["stage"], room=34)
    left, mid = 56.0, pdf.width - 56 - 6
    for item in group["items"]:
        quotes = [f"“{q.strip()}”" for q in item["quotes"] if q.strip()]
        pdf.type(9.5, bold=True)
        tall = pdf.height(left - 4, item["name"])
        pdf.type(9.5)
        tall = max(tall + 5, pdf.height(mid, item["note"]) + sum(pdf.height(mid, q) for q in quotes)) + 5
        if pdf.will_page_break(min(tall, 120)):
            pdf.add_page()
        page, y = pdf.page_no(), pdf.get_y()
        pdf.rule(y)
        pdf.set_y(y + 2)
        pdf.type(9.5, bold=True)
        pdf.text_at(MARGIN, left - 4, item["name"])
        pdf.type(9, MUTED)
        pdf.text_at(MARGIN, left - 4, item["level"])
        under = pdf.get_y()
        pdf.set_y(y + 2)
        if item["note"]:
            pdf.type(9.5)
            pdf.text_at(MARGIN + left, mid, item["note"])
        pdf.type(9.5, MUTED)
        for q in quotes:
            pdf.text_at(MARGIN + left, mid, q)
        if pdf.page_no() == page:
            pdf.set_y(max(under, pdf.get_y()))
        pdf.ln(2.5)


def render(report: Report, now: datetime) -> bytes:
    pdf = Page(f"Candidate report, exported {now.astimezone(IST):%-d %b %Y, %-I:%M} "
               f"{now.astimezone(IST):%p} IST".replace("AM", "am").replace("PM", "pm"))
    pdf.set_title(f"{report.name}, {report.listing}")
    pdf.set_creator("Hirevine")
    pdf.set_lang("en-IN")
    pdf.type(20, bold=True)
    pdf.text_at(MARGIN, pdf.width, report.name, lead=10)
    pdf.type(10.5, MUTED)
    pdf.text_at(MARGIN, pdf.width, ", ".join(x for x in (report.listing, report.company) if x), lead=5.6)
    if report.facts:
        pdf.text_at(MARGIN, pdf.width, "  ·  ".join(report.facts), lead=5.6)
    _figures(pdf, report.figures)
    _stages(pdf, report.stages)
    if report.notes:
        pdf.heading("Team notes")
        for n in report.notes:
            pdf.type(9.5)
            pdf.text_at(MARGIN, pdf.width, n["text"])
            pdf.type(8.5, MUTED)
            pdf.text_at(MARGIN, pdf.width, day(n["at"]))
            pdf.ln(1.5)
    for group in report.evidence:
        _evidence(pdf, group)
    if report.transcript:
        pdf.heading("Interview transcript")
        for t in report.transcript:
            pdf.type(9, bold=True)
            pdf.text_at(MARGIN, pdf.width, t["speaker"])
            pdf.type(9.5)
            pdf.text_at(MARGIN, pdf.width, t["text"])
            pdf.ln(2)
    return bytes(pdf.output())
