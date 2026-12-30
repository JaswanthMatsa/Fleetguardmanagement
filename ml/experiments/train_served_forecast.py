"""
Train the forecaster the app actually runs, and measure it honestly.   python ml/experiments/train_served_forecast.py

Two things are produced. A score for the model, from cross-validation where no test driver was ever trained on. And
the files the live service loads: the model, the calibration that turns its score into a probability, the alarm
threshold, and the band inside which it should say nothing.

The served model may use only the channels a fitted truck has (fleetguard_ml/serving.py), so what is measured here is
what the app can do, not what a fully instrumented laboratory truck could.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import r, save  # noqa: E402
from fatigue_forecast import isotonic  # noqa: E402
from forecast_robustness import alarm_row, events_of, grouped_scores  # noqa: E402
from fleetguard_ml.evaluation import ranking  # noqa: E402
from fleetguard_ml.models import Gbm  # noqa: E402
from fleetguard_ml.paths import ARTIFACTS, DATA, SEED  # noqa: E402
from fleetguard_ml.serving import CAMERA_CHANNELS, SERVED_CHANNELS, served_columns, served_names  # noqa: E402
from fleetguard_ml.sim.dataset import Fleet  # noqa: E402
from fleetguard_ml.sim.features import MIN_SEEN, NAMES, STATS, WINDOW_S  # noqa: E402

HORIZON = 60
PARAMS = {"num_leaves": 31, "learning_rate": 0.03, "n_estimators": 400, "min_child_samples": 60, "reg_lambda": 5.0}
TRAIN_STRIDE = 12


def main():
    fleet = Fleet.load(DATA / "fleet.npz")
    cols = served_columns()
    score = grouped_scores(fleet, cols, PARAMS, HORIZON)      # unseen-driver estimate of what the app will do
    honest = {**ranking(fleet.y[HORIZON], score), **alarm_row(fleet, score, events_of(fleet, HORIZON), HORIZON)}
    print("cross-validated:", honest, flush=True)

    ids = np.random.default_rng(SEED).permutation(np.unique(fleet.driver))
    cal_ids = ids[: len(ids) // 5]
    cal = np.isin(fleet.driver, cal_ids)
    fit = np.zeros(len(fleet.x), bool)
    fit[::TRAIN_STRIDE] = True

    model = Gbm(**PARAMS).fit(fleet.x[fit & ~cal][:, cols], fleet.y[HORIZON][fit & ~cal])
    p_cal = model.predict(fleet.x[cal][:, cols])
    shift = isotonic(p_cal, fleet.y[HORIZON][cal])
    from fleetguard_ml.evaluation import threshold_for_rate
    threshold = threshold_for_rate(p_cal, fleet.second[cal], 2.0, trip=fleet.driver[cal] * 100 + fleet.trip[cal])

    # Bin edges from the training rows, so the live service can notice when the world stops looking like them.
    train_rows = fleet.x[fit & ~cal][:, cols]
    edges = [[r(float(v), 5) for v in np.nanquantile(train_rows[:, i], np.linspace(0.1, 0.9, 9))] for i in range(train_rows.shape[1])]

    ARTIFACTS.mkdir(exist_ok=True)
    model.m.booster_.save_model(str(ARTIFACTS / "forecast_model.txt"))
    steps = sorted({(r(float(x), 5), r(float(y), 5)) for x, y in zip(shift.X_thresholds_, shift.y_thresholds_)})
    (ARTIFACTS / "forecast_meta.json").write_text(json.dumps({
        "horizon_s": HORIZON, "window_s": WINDOW_S, "stride_s": 5, "channels": list(SERVED_CHANNELS), "stats": list(STATS),
        "features": served_names(), "min_seen": MIN_SEEN, "calibration": steps, "alarm_threshold": r(threshold, 5),
        "camera_channels": list(CAMERA_CHANNELS), "trained_on": "simulated drivers, not real driving", "reference_bins": edges,
        "cross_validated": honest, "params": PARAMS,
    }, indent=1) + "\n")
    print("wrote artifacts", flush=True)

    save("served_forecast", {
        "data": {"name": "Simulated fleet, channels the app can measure", "real": False, "horizon_s": HORIZON,
                 "channels": list(SERVED_CHANNELS), "features": len(cols), "drivers": int(len(np.unique(fleet.driver)))},
        "cross_validated": honest, "calibration_steps": len(steps), "alarm_threshold": r(threshold, 5),
        "says_nothing_when": "the camera saw too little of the window for its own readings to be usable",
        "limits": ["Trained and measured on simulated drivers. It must be retrained on real driving before anyone relies on it.",
                   "Without the camera the vehicle sensors alone carry no fatigue signal here, so the model says nothing rather than guess."],
    })


if __name__ == "__main__":
    main()
