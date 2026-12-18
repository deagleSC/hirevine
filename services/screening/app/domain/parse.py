"""Resume files: the reader moved to hirevine_ai.documents in Phase 5 (take-home documents use it too)."""

from hirevine_ai.documents import MAX_BYTES, MIN_CHARS, ParsedResume, UnsupportedFile, clean_lines, parse, sniff

__all__ = ["MAX_BYTES", "MIN_CHARS", "ParsedResume", "UnsupportedFile", "clean_lines", "parse", "sniff"]
