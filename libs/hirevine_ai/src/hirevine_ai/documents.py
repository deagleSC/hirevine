"""PDF, DOCX or Markdown → lines of text (ported from v1; moved here from the screening service in Phase 5,
when take-home documents needed the same reader).

The file type is sniffed from its bytes, never trusted from the upload's name or content type. Hidden text
(white or tiny) is returned separately so the injection scan can flag it. Scanned, image-only and
password-protected files are refused with the reason: text is not read from images at MVP. Markdown (and
plain text) is read only when the caller allows it (`allow_text`): resumes stay PDF or Word.

pymupdf and python-docx are imported lazily, so only the services that read documents install them.
"""

from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field
from typing import Literal

MAX_BYTES = 10 * 1024 * 1024
MIN_CHARS = 200  # below this the file is treated as scanned or image-only (no OCR)
MAX_LINES = 2000

Kind = Literal["pdf", "docx", "markdown"]


class UnsupportedFile(ValueError):
    """Not a PDF or DOCX, too large, or could not be opened."""


@dataclass
class ParsedResume:
    lines: list[str]
    parser: str
    hidden_text: list[str] = field(default_factory=list)

    @property
    def char_count(self) -> int:
        return sum(len(line) for line in self.lines)

    @property
    def readable(self) -> bool:
        return self.char_count >= MIN_CHARS


_WS = re.compile(r"\s+")


def clean_lines(raw: str) -> list[str]:
    out = [_WS.sub(" ", line).strip() for line in raw.splitlines()]
    return [line for line in out if line][:MAX_LINES]


def _text(data: bytes) -> str | None:
    """UTF-8 text with no NUL bytes and few control characters, or None for a binary file."""
    if b"\x00" in data[:8192]:
        return None
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None
    sample = text[:8192]
    controls = sum(1 for ch in sample if ord(ch) < 32 and ch not in "\n\r\t\f")
    return text if not sample or controls / len(sample) < 0.01 else None


def sniff(data: bytes, allow_text: bool = False) -> Kind:
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if "word/document.xml" in z.namelist():
                    return "docx"
        except zipfile.BadZipFile:
            pass
    if allow_text and _text(data) is not None:
        return "markdown"
    if allow_text:
        raise UnsupportedFile("The file is not a PDF, Word (.docx) or Markdown document.")
    raise UnsupportedFile("The file is not a PDF or Word (.docx) document.")


def parse(data: bytes, max_bytes: int = MAX_BYTES, allow_text: bool = False) -> ParsedResume:
    if len(data) > max_bytes:
        raise UnsupportedFile(f"The file is larger than {max_bytes // (1024 * 1024)} MB.")
    kind = sniff(data, allow_text)
    if kind == "markdown":
        return _parse_text(data)
    try:
        return _parse_pdf(data) if kind == "pdf" else _parse_docx(data)
    except UnsupportedFile:
        raise
    except Exception as exc:  # corrupt files raise library-specific errors
        raise UnsupportedFile(f"The {kind.upper()} could not be read.") from exc


_HTML_COMMENT = re.compile(r"<!--(.*?)-->", re.S)


def _parse_text(data: bytes) -> ParsedResume:
    """Markdown keeps its line structure (headings, lists, code); only trailing spaces go. HTML comments are
    invisible when rendered, so their text is hidden text the injection scan flags."""
    text = _text(data) or ""
    hidden = [c.strip() for c in _HTML_COMMENT.findall(text) if c.strip()]
    lines = [line.rstrip() for line in text.splitlines()]
    return ParsedResume([line for line in lines if line.strip()][:MAX_LINES], "text", hidden)


def _is_hidden_colour(rgb: int) -> bool:
    r, g, b = (rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF
    return min(r, g, b) >= 0xF0  # white or near-white on a (presumed) white page


def _parse_pdf(data: bytes) -> ParsedResume:
    import pymupdf  # heavy; imported lazily

    lines: list[str] = []
    hidden: list[str] = []
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass:
            raise UnsupportedFile("The PDF is password-protected.")
        for page in doc:
            lines.extend(clean_lines(page.get_text("text")))
            for block in page.get_text("dict").get("blocks", []):
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        text = span.get("text", "").strip()
                        if text and (_is_hidden_colour(int(span.get("color", 0))) or span.get("size", 12) < 3):
                            hidden.append(text)
    return ParsedResume(lines[:MAX_LINES], "pymupdf", hidden)


def _parse_docx(data: bytes) -> ParsedResume:
    import docx  # python-docx
    from docx.shared import RGBColor

    document = docx.Document(io.BytesIO(data))
    raw: list[str] = []
    hidden: list[str] = []

    def visit(paragraph: object) -> None:
        raw.append(paragraph.text)  # type: ignore[attr-defined]
        for run in paragraph.runs:  # type: ignore[attr-defined]
            colour = run.font.color.rgb if run.font.color is not None and run.font.color.type else None
            white = isinstance(colour, RGBColor) and min(colour) >= 0xF0
            tiny = run.font.size is not None and run.font.size.pt < 3
            if run.text.strip() and (run.font.hidden or white or tiny):
                hidden.append(run.text.strip())

    for p in document.paragraphs:
        visit(p)
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    visit(p)
    return ParsedResume(clean_lines("\n".join(raw)), "python-docx", hidden)
