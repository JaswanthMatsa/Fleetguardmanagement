"""
Runs every study, then writes docs/EXPERIMENTAL_RESULTS.md.      python ml/experiments/run_all.py [name ...]

Names: alarm_budget, risk_simulation, drowsiness, maintenance_aps, rag_eval, fatigue_forecast, forecast_robustness,
train_served_forecast, alarm_policy, driving_behaviour. With no names, all of them run in order.

The last five need the simulated fleet. It is rebuilt from seeds if `ml/data` is empty, which takes about ten
minutes and roughly 3 GB; the files are never committed because the seeds reproduce them exactly.
"""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
REAL = ["alarm_budget", "risk_simulation", "drowsiness", "maintenance_aps", "rag_eval"]
SIMULATED = ["fatigue_forecast", "forecast_robustness", "train_served_forecast", "alarm_policy", "driving_behaviour"]
ALL = REAL + SIMULATED

DATASETS = {
    "fleet": "--drivers 60 --trips 4 --hours 5 --seed 42",
    "fleet_nopersonal": "--drivers 60 --trips 4 --hours 5 --seed 42 --no-personal",
    "fleet_seed7": "--drivers 60 --trips 4 --hours 5 --seed 7",
    "fleet_seed13": "--drivers 60 --trips 4 --hours 5 --seed 13",
    "fleet_clean_ref": "--drivers 30 --trips 2 --hours 5 --seed 202",
    "fleet_noisy": "--drivers 30 --trips 2 --hours 5 --seed 202 --noise 2.5",
    "fleet_dropout": "--drivers 30 --trips 2 --hours 5 --seed 202 --dropout 0.3",
    "fleet_drift": "--drivers 30 --trips 2 --hours 5 --seed 202 --drift 0.35",
    "fleet_frozen": "--drivers 30 --trips 2 --hours 5 --seed 202 --freeze 0.25",
    "fleet_delayed": "--drivers 30 --trips 2 --hours 5 --seed 202 --delay 20",
    "fleet_blind": "--drivers 30 --trips 2 --hours 5 --seed 202 --dropout 0.85",
}


def ensure_data():
    data = HERE.parent / "data"
    data.mkdir(exist_ok=True)
    for name, args in DATASETS.items():
        if (data / f"{name}.npz").exists():
            continue
        print(f"building {name}", flush=True)
        subprocess.run([sys.executable, "-m", "fleetguard_ml.sim.dataset", str(data / f"{name}.npz"), *args.split()], cwd=HERE.parent, check=True)


if __name__ == "__main__":
    names = sys.argv[1:] or ALL
    if unknown := set(names) - set(ALL):
        raise SystemExit(f"Unknown study: {', '.join(unknown)}. Choose from {', '.join(ALL)}")
    if set(names) & set(SIMULATED):
        ensure_data()
    failed = [n for n in names if subprocess.run([sys.executable, str(HERE / f"{n}.py")]).returncode]
    subprocess.run([sys.executable, str(HERE / "report.py")], check=True)
    if failed:
        raise SystemExit(f"These studies failed: {', '.join(failed)}")
