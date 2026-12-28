"""Every operation's successful answer, in the API document the apps are typed from, follows the one list format:
docs/product/api-pagination-and-responses.md."""

import json
from pathlib import Path

DOC = json.loads((Path(__file__).resolve().parents[2] / "packages/api-client/openapi.json").read_text())

# One report, whose quoted parts happen to be called `items`.
NOT_LISTS = {"TakeHomeReport"}


def answers():
    for path, methods in DOC["paths"].items():
        for method, operation in methods.items():
            for status, response in operation.get("responses", {}).items():
                schema = response.get("content", {}).get("application/json", {}).get("schema")
                if schema and status.startswith("2"):
                    name = schema.get("$ref", "").rsplit("/", 1)[-1]
                    if name not in NOT_LISTS:
                        yield f"{method.upper()} {path}", DOC["components"]["schemas"].get(name, schema)


def test_every_operation_describes_its_errors() -> None:
    problem = {"application/problem+json": {"schema": {"$ref": "#/components/schemas/Problem"}}}
    undescribed = [f"{method.upper()} {path}" for path, methods in DOC["paths"].items()
                   for method, operation in methods.items()
                   if operation["responses"].get("default", {}).get("content") != problem]
    assert undescribed == []


def test_no_answer_is_a_bare_array() -> None:
    assert [name for name, schema in answers() if schema.get("type") == "array"] == []


def test_every_list_says_whether_there_is_more() -> None:
    lists = {name: set(schema.get("required", [])) for name, schema in answers()
             if "items" in schema.get("properties", {})}
    assert lists
    paged = ({"items", "next_cursor"}, {"items", "page", "page_size", "total"})
    assert [name for name, fields in lists.items() if not any(p <= fields for p in paged)] == []
