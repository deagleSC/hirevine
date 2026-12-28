"""One `code`, one status, across every service: apps branch on the code, so it has to mean one thing. The rule and its
two exceptions are in docs/product/api-pagination-and-responses.md."""

import ast
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# Signing in, and an admin's action on the same account or invite, are different situations.
ALLOWED = {"account_disabled", "invite_cancelled"}


def raised():
    """(code, status, place) for each `Problem(...)` whose status and code are written out."""
    for path in [*ROOT.glob("libs/*/src/**/*.py"), *ROOT.glob("services/*/app/**/*.py")]:
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "Problem":
                match node.args:
                    case [ast.Constant(value=int(status)), ast.Constant(value=str(code)), *_]:
                        yield code, status, f"{path.relative_to(ROOT)}:{node.lineno}"


def test_each_code_has_one_status() -> None:
    seen = defaultdict(lambda: defaultdict(list))
    for code, status, place in raised():
        seen[code][status].append(place)
    assert len(seen) > 50  # it is finding them
    assert {c: dict(s) for c, s in seen.items() if len(s) > 1 and c not in ALLOWED} == {}
