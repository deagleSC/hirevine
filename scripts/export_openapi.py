"""Write each service's OpenAPI document and the merged document the TypeScript client is generated from.

    uv run python scripts/export_openapi.py

Services are imported with throwaway settings (no database connection is made), so this runs in CI
without secrets. Output: packages/api-client/openapi/<service>.json and packages/api-client/openapi.json.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "packages" / "api-client"
ROUTES = json.loads((ROOT / "gateway" / "routes.json").read_text())["routes"]

CHILD = """
import json, sys
from app.main import app
print(json.dumps(app.openapi()))
"""


def export(service: str, prefixes: list[str]) -> dict:
    env = os.environ | {
        "APP_ENV": "test",
        "DATABASE_URL": "postgresql://openapi:openapi@127.0.0.1:1/openapi",
        "EVENT_DISPATCHER": "recording",
        "SENTRY_DSN": "",
        "OTEL_EXPORTER_OTLP_ENDPOINT": "",
    }
    if service == "identity":
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

        env["IDENTITY_JWT_PRIVATE_KEY"] = Ed25519PrivateKey.generate().private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    out = subprocess.run(  # noqa: S603 (fixed argv, no user input)
        [sys.executable, "-c", CHILD], cwd=ROOT / "services" / service, env=env,
                         capture_output=True, text=True, check=False)
    if out.returncode != 0:
        sys.exit(f"{service}: {out.stderr}")
    doc = json.loads(out.stdout.strip().splitlines()[-1])
    # Only the routes the gateway exposes (not /api/inngest, health checks or /internal).
    doc["paths"] = {p: v for p, v in doc.get("paths", {}).items()
                    if any(p == prefix or p.startswith(prefix + "/") for prefix in prefixes)}
    return doc


def merge(docs: dict[str, dict]) -> dict:
    merged: dict = {"openapi": "3.1.0", "info": {"title": "Hirevine API", "version": "1"}, "paths": {},
                    "components": {"schemas": {}}}
    for service, doc in docs.items():
        for path, item in doc.get("paths", {}).items():
            if path in merged["paths"]:
                sys.exit(f"{path} is served by two services")
            merged["paths"][path] = item
        for name, schema in doc.get("components", {}).get("schemas", {}).items():
            existing = merged["components"]["schemas"].get(name)
            if existing is not None and existing != schema:
                sys.exit(f"Schema {name!r} differs between services; rename one (seen in {service})")
            merged["components"]["schemas"][name] = schema
    return merged


def main() -> None:
    (OUT / "openapi").mkdir(parents=True, exist_ok=True)
    prefixes: dict[str, list[str]] = {}
    for r in ROUTES:
        prefixes.setdefault(r["service"], []).append(r["prefix"])
    docs = {service: export(service, owned) for service, owned in prefixes.items()}
    for service, doc in docs.items():
        (OUT / "openapi" / f"{service}.json").write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n")
    (OUT / "openapi.json").write_text(json.dumps(merge(docs), indent=2, sort_keys=True) + "\n")
    print(f"wrote OpenAPI for {', '.join(docs)}")


if __name__ == "__main__":
    main()
