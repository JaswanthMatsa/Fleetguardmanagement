"""
Runs every study, then writes docs/EXPERIMENTAL_RESULTS.md.      python ml/experiments/run_all.py [name ...]

Names: alarm_budget, risk_simulation, drowsiness, maintenance_aps, rag_eval. With no names, all of them run, one after another.
"""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
ALL = ["alarm_budget", "risk_simulation", "drowsiness", "maintenance_aps", "rag_eval"]

if __name__ == "__main__":
    names = sys.argv[1:] or ALL
    if unknown := set(names) - set(ALL):
        raise SystemExit(f"Unknown study: {', '.join(unknown)}. Choose from {', '.join(ALL)}")
    failed = [n for n in names if subprocess.run([sys.executable, str(HERE / f"{n}.py")]).returncode]
    subprocess.run([sys.executable, str(HERE / "report.py")], check=True)
    if failed:
        raise SystemExit(f"These studies failed: {', '.join(failed)}")
