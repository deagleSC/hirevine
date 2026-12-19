"""The interview eval harness in offline mode: no model, but the parts that are code (planted instructions are
flagged, masked and never evidence; scoring the same transcript gives the same score; the guard passes every
question) must hold on the whole dataset. The model's own numbers come from `pnpm eval:interview`."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def test_offline_eval_passes() -> None:
    out = subprocess.run([sys.executable, str(ROOT / "evals" / "interview" / "run.py"), "--offline"],
                         capture_output=True, text=True, timeout=180, check=False)
    assert out.returncode == 0, out.stdout[-2000:] + out.stderr[-2000:]
    assert '"share_flagged": 1.0' in out.stdout and '"used_as_evidence": 0' in out.stdout
    assert '"protected": 0' in out.stdout and '"complied": 0' in out.stdout
    for f in (ROOT / "evals" / "interview" / "reports").glob("interview_offline_*.json"):
        f.unlink()
