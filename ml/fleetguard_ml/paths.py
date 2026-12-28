from pathlib import Path

ML = Path(__file__).resolve().parent.parent
ARTIFACTS = ML / "artifacts"  # small, committed: everything the live service loads
KNOWLEDGE = ML / "knowledge"
RESULTS = ML / "experiments" / "results"  # one JSON per experiment, committed
DATA = ML / "data"  # downloads, never committed
SEED = 42
