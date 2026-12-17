"""The screening eval harness in offline mode: no model, but the parts that are code (redaction keeps every
name out of the model input, the scanner flags every planted instruction, verification drops stuffed
quotes) must hold on the whole dataset. The model's own numbers come from `pnpm eval:screening`."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def test_offline_eval_passes() -> None:
    out = subprocess.run([sys.executable, str(ROOT / "evals" / "screening" / "run.py"), "--offline"],
                         capture_output=True, text=True, timeout=120, check=False)
    assert out.returncode == 0, out.stdout[-2000:] + out.stderr[-2000:]
    assert '"names_reaching_model": 0' in out.stdout
    assert '"share_flagged": 1.0' in out.stdout
    for f in (ROOT / "evals" / "screening" / "reports").glob("screening_offline_*.json"):
        f.unlink()
