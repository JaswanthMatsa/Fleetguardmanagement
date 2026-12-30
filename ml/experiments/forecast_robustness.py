"""
Study F2. What the forecast is worth when things are not ideal.      python ml/experiments/forecast_robustness.py

Three questions, all on drivers the model has never seen:
  ablation    which parts of the method are carrying it: personal baselines, trend features, window length
  robustness  what a broken or noisy sensor costs
  served      how well the smaller model inside the app does, which may use only what the app can really measure
Every row is one model trained from scratch and scored by grouped cross-validation, exactly as in study F.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import r, save  # noqa: E402
from fleetguard_ml.evaluation import by_trip, ranking, threshold_for_rate  # noqa: E402
from fleetguard_ml.models import Gbm  # noqa: E402
from fleetguard_ml.paths import ARTIFACTS, DATA, SEED  # noqa: E402
from fleetguard_ml.serving import CAMERA_CHANNELS, SERVED_CHANNELS, served_columns  # noqa: E402
from fleetguard_ml.sim.dataset import Fleet  # noqa: E402
from fleetguard_ml.sim.features import NAMES  # noqa: E402

HORIZON = 60
FOLDS = 5
TRAIN_STRIDE = 12
ALARMS_PER_HOUR = 2.0
PARAMS = {"num_leaves": 31, "learning_rate": 0.03, "n_estimators": 400}


def column_sets():
    everything = np.arange(len(NAMES))
    trend = np.array([i for i, n in enumerate(NAMES) if not n.endswith(("_slope", "_change"))])
    personal = np.array([i for i, n in enumerate(NAMES) if not n.endswith("_z")])
    only_now = np.array([i for i, n in enumerate(NAMES) if n.endswith(("_mean", "_z")) or "_" not in n])
    return {"Everything": everything, "Without the trend features": trend, "Without the personal baseline": personal,
            "Averages and personal baseline only": only_now, "Only what the app can measure": served_columns()}


def grouped_scores(fleet, columns, params=PARAMS, horizon=HORIZON):
    """Five folds split by driver. Returns the score of every row, each from the fold where it was unseen."""
    ids = np.random.default_rng(SEED).permutation(np.unique(fleet.driver))
    out = np.zeros(len(fleet.x))
    fit_rows = np.zeros(len(fleet.x), bool)
    fit_rows[::TRAIN_STRIDE] = True
    for test_ids in np.array_split(ids, FOLDS):
        test = np.isin(fleet.driver, test_ids)
        m = Gbm(**params).fit(fleet.x[~test & fit_rows][:, columns], fleet.y[horizon][~test & fit_rows])
        out[test] = m.predict(fleet.x[test][:, columns])
    return out


def events_of(fleet, horizon=HORIZON):
    out = {}
    for d in np.unique(fleet.driver):
        for t in np.unique(fleet.trip[fleet.driver == d]):
            rows = (fleet.driver == d) & (fleet.trip == t)
            y, sec = fleet.y[horizon][rows], fleet.second[rows]
            out[(int(d), int(t))] = sec[np.flatnonzero(np.diff(np.r_[y, 0]) == -1)] + 2
    return out


def alarm_row(fleet, score, events, horizon=HORIZON):
    ids = np.random.default_rng(SEED).permutation(np.unique(fleet.driver))
    tune, test = np.isin(fleet.driver, ids[: len(ids) // 2]), np.isin(fleet.driver, ids[len(ids) // 2:])
    t = threshold_for_rate(score[tune], fleet.second[tune], ALARMS_PER_HOUR, trip=fleet.driver[tune] * 100 + fleet.trip[tune])
    got = by_trip(fleet, test, score[test], t, horizon, events)
    return {"false_alarms_per_hour": got["false_alarms_per_hour"], "missed_rate": got["missed_rate"], "median_lead_s": got["median_lead_s"], "redundant_per_event": got["redundant_per_event"]}


def main():
    fleet = Fleet.load(DATA / "fleet.npz")
    events = events_of(fleet)

    ablation = []
    for name, cols in column_sets().items():
        score = grouped_scores(fleet, cols)
        ablation.append({"features": name, "count": len(cols), **ranking(fleet.y[HORIZON], score), **alarm_row(fleet, score, events)})
        print("ablation", ablation[-1], flush=True)

    # A fleet built without personal enrolment at all: the baseline column is not merely dropped, it never existed.
    blind = Fleet.load(DATA / "fleet_nopersonal.npz")
    score = grouped_scores(blind, column_sets()["Everything"])
    ablation.append({"features": "No enrolment trip at all", "count": len(NAMES), **ranking(blind.y[HORIZON], score), **alarm_row(blind, score, events_of(blind))})
    print("ablation", ablation[-1], flush=True)

    # Robustness: one model trained on clean readings, then shown broken ones from drivers it has never seen.
    clean = Fleet.load(DATA / "fleet_clean_ref.npz")
    cols = column_sets()["Everything"]
    fit = np.zeros(len(fleet.x), bool)
    fit[::TRAIN_STRIDE] = True
    model = Gbm(**PARAMS).fit(fleet.x[fit][:, cols], fleet.y[HORIZON][fit])
    rows = []
    for name, path in [("Clean readings", "fleet_clean_ref"), ("Noise, two and a half times", "fleet_noisy"), ("Camera blind 30% of the time", "fleet_dropout"),
                       ("Camera drifting", "fleet_drift"), ("Camera freezing", "fleet_frozen"), ("Camera 20 s late", "fleet_delayed")]:
        f = Fleet.load(DATA / f"{path}.npz")
        s = model.predict(f.x[:, cols])
        seen = f.x[:, list(NAMES).index("seen")]
        rows.append({"condition": name, **ranking(f.y[HORIZON], s), **alarm_row(f, s, events_of(f)),
                     "window_seen": r(float(np.nanmean(seen))), "features_missing": r(float(np.isnan(f.x).mean()))})
        print("robustness", rows[-1], flush=True)

    # When is the forecast worth listening to at all? The camera is the only thing carrying fatigue here, so a
    # window the camera barely saw leaves the model with nothing. This is what the live "not sure" rule rests on.
    served = column_sets()["Only what the app can measure"]
    served_model = Gbm(**PARAMS).fit(fleet.x[fit][:, served], fleet.y[HORIZON][fit])
    sufficiency = []
    for name, path in [("Camera working", "fleet_clean_ref"), ("Camera blind 30% of the time", "fleet_dropout"), ("Camera blind 85% of the time", "fleet_blind")]:
        f = Fleet.load(DATA / f"{path}.npz")
        unusable = float(np.isnan(f.x[:, [list(NAMES).index(f"{c}_mean") for c in CAMERA_CHANNELS]]).mean())
        full = ranking(f.y[HORIZON], model.predict(f.x[:, cols]))
        app = ranking(f.y[HORIZON], served_model.predict(f.x[:, served]))
        sufficiency.append({"condition": name, "camera_features_unusable": r(unusable), "window_seen": r(float(np.nanmean(f.x[:, list(NAMES).index("seen")]))),
                            "roc_auc_every_sensor": full["roc_auc"], "pr_auc_every_sensor": full["pr_auc"],
                            "roc_auc_app_sensors": app["roc_auc"], "pr_auc_app_sensors": app["pr_auc"], "event_rate": r(float(f.y[HORIZON].mean()))})
        print("sufficiency", sufficiency[-1], flush=True)

    # The same model, judged on other simulation seeds: a different fleet of drivers and roads.
    seeds = []
    for seed, path in [(7, "fleet_seed7"), (13, "fleet_seed13")]:
        f = Fleet.load(DATA / f"{path}.npz")
        s = grouped_scores(f, cols)
        seeds.append({"seed": seed, **ranking(f.y[HORIZON], s), **alarm_row(f, s, events_of(f))})
        print("seed", seeds[-1], flush=True)

    save("forecast_robustness", {
        "data": {"name": "Simulated fleet", "real": False, "horizon_s": HORIZON, "model": "LightGBM", "params": PARAMS},
        "ablation": ablation, "robustness": rows, "sufficiency": sufficiency, "other_seeds": seeds,
        "served_channels": list(SERVED_CHANNELS),
        "limits": ["All of this is simulated. A sensor fault on a real truck may look nothing like these.",
                   "Differences of a few hundredths of ROC AUC between these conditions sit inside the fold-to-fold spread of study F, so only the large moves are worth reading.",
                   "The robustness rows reuse one model trained on clean readings, which is what a deployed system faces.",
                   "A two-sided conformal band on the score itself was tried and abandoned: at any sensible error target it still decided more than 99% of the time, so it abstained from nothing. What the sufficiency table measures is the signal that does matter."],
    })


if __name__ == "__main__":
    main()
