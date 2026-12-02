"""Run feature CSVs through the actual FleetGuard TypeScript safety pipeline.

No scoring logic is implemented here: ``backend/src/test/pass4-real-replay.ts``
calls the production MacroFatigueService, ForecastEngine and InterventionEngine.
The isolated SQLite database is created only under the selected output folder.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
TS_RUNNER = BACKEND / "src" / "test" / "pass4-real-replay.ts"


class ReplaySource:
    def __init__(self, csv_dir: str | Path, out_dir: str | Path, db_path: str | Path | None = None):
        self.csv_dir = Path(csv_dir).resolve()
        self.out_dir = Path(out_dir).resolve()
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = Path(db_path).resolve() if db_path else self.out_dir / "pass4_replay.db"
        if not self.csv_dir.is_dir():
            raise FileNotFoundError(f"Feature CSV folder not found: {self.csv_dir}")
        if self.db_path.suffix.lower() != ".db" or "replay" not in self.db_path.stem.lower():
            raise ValueError("Replay DB must be an isolated .db file with 'replay' in its filename")
        if not TS_RUNNER.is_file():
            raise FileNotFoundError(f"Backend replay runner missing: {TS_RUNNER}")

    def run(self) -> list[dict[str, Any]]:
        db_url = "file:" + self.db_path.as_posix()
        env = os.environ.copy()
        env["DATABASE_URL"] = db_url
        # Avoid spending the HTTP fallback timeout on every offline replay row.
        env["ML_SERVICE_URL"] = "http://127.0.0.1:1"
        schema = BACKEND / "prisma" / "schema.prisma"
        subprocess.run(
            ["npx", "prisma", "db", "push", "--schema", str(schema), "--skip-generate"],
            cwd=BACKEND, env=env, check=True,
        )
        subprocess.run(
            ["npx", "ts-node", str(TS_RUNNER), "--csv_dir", str(self.csv_dir), "--out_dir", str(self.out_dir)],
            cwd=BACKEND, env=env, check=True,
        )
        return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.out_dir.glob("*_timeline.json"))]


def main() -> None:
    parser = argparse.ArgumentParser(description="Replay real feature CSVs through FleetGuard's TypeScript engines")
    parser.add_argument("--csv_dir", required=True)
    parser.add_argument("--out_dir", required=True)
    parser.add_argument("--db_path", help="Optional isolated SQLite path; defaults to <out_dir>/pass4_replay.db")
    args = parser.parse_args()
    timelines = ReplaySource(args.csv_dir, args.out_dir, args.db_path).run()
    print(f"Replayed {len(timelines)} videos through production TypeScript engines; source=REAL_REPLAY")


if __name__ == "__main__":
    main()
