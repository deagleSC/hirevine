"""What a take-home review reads: the text files of a pinned repository commit, or one document.

Repositories are filtered before anything reaches a model: dependency and build folders, lock files, binaries,
minified or generated files and very large files are skipped, and a budget caps how much text is read (the
README and documentation first, then source files from the top of the tree down). Skipped files are counted
by reason, and the manager sees when the review read only part of the repository. Line numbers stay as they
are in the repository, so evidence links to the right line on GitHub.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import PurePosixPath

from hirevine_ai import documents

SKIP_DIRS = {
    ".git", "node_modules", "vendor", "dist", "build", "out", "target", ".next", ".nuxt", "__pycache__", ".venv",
    "venv", "env", "coverage", ".idea", ".vscode", "bower_components", "Pods", ".gradle", ".terraform",
    ".pytest_cache", ".mypy_cache", ".ruff_cache", "site-packages", ".dart_tool", "DerivedData",
}
LOCK_FILES = {
    "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock", "uv.lock", "Cargo.lock", "Gemfile.lock",
    "composer.lock", "go.sum", "Pipfile.lock", "bun.lockb", "packages.lock.json", "mix.lock", "pubspec.lock",
}
BINARY_SUFFIXES = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff", ".psd", ".svgz", ".woff", ".woff2",
    ".ttf", ".otf", ".eot", ".zip", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar", ".jar", ".war", ".class",
    ".pdf", ".mp3", ".mp4", ".mov", ".avi", ".wav", ".webm", ".exe", ".dll", ".so", ".dylib", ".bin", ".o",
    ".a", ".pyc", ".parquet", ".pkl", ".h5", ".onnx", ".pt", ".db", ".sqlite", ".sqlite3", ".lockb", ".map",
}
CONFIG_SUFFIXES = {".json", ".yaml", ".yml", ".toml", ".cfg", ".ini", ".xml", ".lock", ".env", ".example"}
DOC_NAMES = {"readme", "design", "architecture", "notes", "approach", "decisions", "changelog"}

MAX_FILE_BYTES = 200 * 1024  # bigger files are skipped as large
MAX_FILES = 200
MAX_CHARS = 400_000  # text read for one review, about 100k tokens before retrieval narrows it


@dataclass
class Source:
    """The text a review reads, file by file, and what was left out."""

    files: list[dict[str, object]] = field(default_factory=list)  # [{path, lines}]
    skipped: dict[str, int] = field(default_factory=dict)  # reason -> files
    hidden_text: list[str] = field(default_factory=list)

    @property
    def partial(self) -> bool:
        """Files the candidate wrote were left out for the budget, not because they're generated."""
        return self.skipped.get("over_budget", 0) > 0

    @property
    def chars(self) -> int:
        return sum(len(line) for f in self.files for line in f["lines"])  # type: ignore[attr-defined]


def _skip_reason(path: str, size: int) -> str | None:
    p = PurePosixPath(path)
    if any(part in SKIP_DIRS for part in p.parts[:-1]):
        return "dependencies_or_build"
    if p.name in LOCK_FILES:
        return "lock_file"
    name = p.name.lower()
    if p.suffix.lower() in BINARY_SUFFIXES or name.endswith((".min.js", ".min.css", ".bundle.js")):
        return "binary_or_generated"
    if size > MAX_FILE_BYTES:
        return "large_file"
    return None


def _notebook_lines(text: str) -> list[str] | None:
    """A Jupyter notebook's cells as text (outputs left out), or None if it isn't one."""
    try:
        nb = json.loads(text)
        cells = nb["cells"]
    except (ValueError, KeyError, TypeError):
        return None
    out: list[str] = []
    for i, cell in enumerate(cells, start=1):
        src = cell.get("source", "")
        src = "".join(src) if isinstance(src, list) else str(src)
        out.append(f"# cell {i} ({cell.get('cell_type', 'code')})")
        out.extend(src.splitlines())
    return out


def _priority(path: str) -> tuple[int, int, str]:
    p = PurePosixPath(path)
    stem = p.stem.lower()
    if stem in DOC_NAMES and len(p.parts) == 1:
        rank = 0
    elif p.suffix.lower() in (".md", ".rst", ".txt") or stem in DOC_NAMES:
        rank = 1
    elif p.name.startswith(".") or p.suffix.lower() in CONFIG_SUFFIXES or stem in ("license", "licence"):
        rank = 3  # configuration after the code itself
    else:
        rank = 2
    return rank, len(p.parts), path.lower()


def from_repository(entries: list[tuple[str, bytes | None, int]]) -> Source:
    """Pick the files a review reads from an unpacked repository: (path, bytes or None, size) each."""
    src = Source()

    def skip(reason: str) -> None:
        src.skipped[reason] = src.skipped.get(reason, 0) + 1

    readable: list[tuple[str, list[str]]] = []
    for path, data, size in entries:
        reason = _skip_reason(path, size)
        if reason is None and data is None:
            reason = "large_file"
        if reason is not None:
            skip(reason)
            continue
        assert data is not None
        text = documents._text(data)
        if text is None:
            skip("binary_or_generated")
            continue
        lines = [line.rstrip() for line in text.splitlines()]
        if path.lower().endswith(".ipynb"):
            lines = _notebook_lines(text) or lines
        long = [line for line in lines if len(line) > 1000]
        if long and sum(len(line) for line in lines) / max(len(lines), 1) > 300:
            skip("binary_or_generated")  # minified or generated
            continue
        if not any(line.strip() for line in lines):
            skip("empty")
            continue
        readable.append((path, lines))
    total = 0
    for path, lines in sorted(readable, key=lambda f: _priority(f[0])):
        chars = sum(len(line) for line in lines)
        if len(src.files) >= MAX_FILES or total + chars > MAX_CHARS:
            skip("over_budget")
            continue
        total += chars
        src.files.append({"path": path, "lines": lines})
    return src


def from_document(filename: str, data: bytes, max_bytes: int) -> Source:
    """One PDF, Word or Markdown document. Raises documents.UnsupportedFile with the reason when it can't be
    read (wrong type, too large, password-protected, or no text: a scan)."""
    parsed = documents.parse(data, max_bytes, allow_text=True)
    if not parsed.readable:
        raise documents.UnsupportedFile(
            "We could not find enough text in this file. It may be a scan or a picture: upload a PDF, Word or "
            "Markdown file whose text you can select.")
    return Source(files=[{"path": filename, "lines": parsed.lines}], hidden_text=parsed.hidden_text)
