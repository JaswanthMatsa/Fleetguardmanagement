"""Trains the live driver-risk model. Same as running experiments/risk_simulation.py; kept for the documented command."""
import runpy
import sys
from pathlib import Path

if __name__ == "__main__":
    folder = Path(__file__).resolve().parent.parent / "experiments"
    sys.path.insert(0, str(folder))
    runpy.run_path(str(folder / "risk_simulation.py"), run_name="__main__")
