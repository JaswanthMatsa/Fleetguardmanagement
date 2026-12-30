"""
Study F. How early can a microsleep be seen coming?      python ml/experiments/fatigue_forecast.py

Simulated drivers (ml/fleetguard_ml/sim), so this measures method, not road safety. The question is narrow: given two
minutes of camera and vehicle readings, will this driver's eyes close for a second or more within the next 30, 60 or
120 seconds?

What keeps the result honest:
  * No driver is ever in both the training and the test set, so every test driver is one the model has never seen.
  * The personal baseline of a test driver comes from their own separate enrolment trip, never from the trip scored.
  * Labels are drawn at random from hidden sleepiness, so a model cannot recover them by inverting its own inputs.
  * Probabilities are calibrated on held-out drivers, so a stated 10% means ten in a hundred.
  * Thresholds are chosen on validation drivers for a fixed alarm rate, never on the test set.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import ci, r, save  # noqa: E402
from fleetguard_ml.evaluation import by_trip, ranking, threshold_for_rate  # noqa: E402
from fleetguard_ml.models import ALL  # noqa: E402
from fleetguard_ml.paths import DATA, SEED  # noqa: E402
from fleetguard_ml.sim.dataset import Fleet, HORIZONS  # noqa: E402

FOLDS = 5
TRAIN_STRIDE = 12         # fit on every twelfth decision, a minute apart: enough data, and a budget two cores can meet
ALARMS_PER_HOUR = 2.0     # the alarm rate every policy is held to, chosen on validation drivers
SEQUENCE = ("GRU", "Temporal convolution")


def folds_of(drivers: np.ndarray, n: int = FOLDS) -> list[np.ndarray]:
    ids = np.unique(drivers)
    rng = np.random.default_rng(SEED)
    return np.array_split(rng.permutation(ids), n)


def event_seconds(fleet: Fleet, horizon: int) -> dict:
    """The seconds each trip's microsleeps began, rebuilt from the labels: a 1 means one starts within the horizon."""
    out = {}
    for d in np.unique(fleet.driver):
        for t in np.unique(fleet.trip[fleet.driver == d]):
            rows = (fleet.driver == d) & (fleet.trip == t)
            y, sec = fleet.y[horizon][rows], fleet.second[rows]
            starts = sec[np.flatnonzero(np.diff(np.r_[0, y]) == 1)]
            out[(int(d), int(t))] = starts + horizon // 2  # the event lies inside the window; its middle is the estimate
    return out


def true_events(fleet: Fleet) -> dict:
    """Exact event seconds, taken from the shortest horizon's label edges for the finest resolution."""
    out = {}
    short = min(HORIZONS)
    for d in np.unique(fleet.driver):
        for t in np.unique(fleet.trip[fleet.driver == d]):
            rows = (fleet.driver == d) & (fleet.trip == t)
            y, sec = fleet.y[short][rows], fleet.second[rows]
            ends = sec[np.flatnonzero(np.diff(np.r_[y, 0]) == -1)]
            out[(int(d), int(t))] = ends + 2  # the label falls away once the event has passed
    return out


def fit_predict(name, params, fleet, fit_rows, score_rows, horizon):
    model = ALL[name](**params)
    extra = {"driver": fleet.driver[fit_rows], "trip": fleet.trip[fit_rows]} if name in SEQUENCE else {}
    model.fit(fleet.x[fit_rows], fleet.y[horizon][fit_rows], **extra)
    out = {}
    for key, rows in score_rows.items():
        kw = {"driver": fleet.driver[rows], "trip": fleet.trip[rows]} if name in SEQUENCE else {}
        out[key] = model.predict(fleet.x[rows], **kw)
    return model, out


def isotonic(p_cal, y_cal):
    from sklearn.isotonic import IsotonicRegression
    return IsotonicRegression(out_of_bounds="clip").fit(p_cal, y_cal)


def run_family(name, fleet, horizon, events, tuned=None, log=print):
    """Grouped cross-validation over drivers. Returns the test scores and the fitted threshold behaviour."""
    groups = folds_of(fleet.driver)
    train_mask = np.zeros(len(fleet.x), bool)
    train_mask[::TRAIN_STRIDE] = True
    scores, raw, per_fold, chosen = np.zeros(len(fleet.x)), np.zeros(len(fleet.x)), [], tuned
    t0 = time.perf_counter()
    for f, test_ids in enumerate(groups):
        test = np.isin(fleet.driver, test_ids)
        rest = np.unique(fleet.driver[~test])
        cal_ids = rest[: max(4, len(rest) // 5)]          # calibration drivers, held out from fitting
        cal = np.isin(fleet.driver, cal_ids)
        fit = ~test & ~cal & train_mask

        if chosen is None:                                 # tune once, on the first fold only
            inner = rest[len(cal_ids):]
            hold = np.isin(fleet.driver, inner[: max(3, len(inner) // 4)])
            best = (-1, {})
            for params in ALL[name].grid:
                _, p = fit_predict(name, params, fleet, fit & ~hold, {"hold": hold}, horizon)
                auc = ranking(fleet.y[horizon][hold], p["hold"])["roc_auc"] or 0
                log(f"    tune {name} {params} auc {auc:.4f}")
                if auc > best[0]:
                    best = (auc, params)
            chosen = best[1]

        model, p = fit_predict(name, chosen, fleet, fit, {"cal": cal, "test": test}, horizon)
        shift = isotonic(p["cal"], fleet.y[horizon][cal])
        scores[test], raw[test] = shift.predict(p["test"]), p["test"]
        per_fold.append({"fold": f, "drivers": len(test_ids), **ranking(fleet.y[horizon][test], scores[test])})
        log(f"  {name} h={horizon} fold {f}: auc {per_fold[-1]['roc_auc']}")
    return {"model": name, "params": chosen, "fit_seconds": r(time.perf_counter() - t0, 1), "folds": per_fold}, scores, raw


def alarm_scores(fleet, scores, horizon, events):
    """
    Pick the threshold on half the drivers and measure what the other half would live with.

    The threshold is set on the model's own score rather than the calibrated probability: isotonic regression turns
    a rare-event score into a few wide steps, which leaves no room to aim at an alarm rate. Calibration is still what
    the Brier score and the calibration error above are measured on.
    """
    ids = np.unique(fleet.driver)
    rng = np.random.default_rng(SEED)
    pick = rng.permutation(ids)
    tune_ids, test_ids = pick[: len(pick) // 2], pick[len(pick) // 2:]
    tune, test = np.isin(fleet.driver, tune_ids), np.isin(fleet.driver, test_ids)
    t = threshold_for_rate(scores[tune], fleet.second[tune], ALARMS_PER_HOUR, trip=fleet.driver[tune] * 100 + fleet.trip[tune])
    return {"threshold": r(t, 5), "target_alarms_per_hour": ALARMS_PER_HOUR, **by_trip(fleet, test, scores[test], t, horizon, events)}


def already_done(quick):
    """What a previous run finished. A study this long must survive the machine going away."""
    path = Path(__file__).parent / "results" / "fatigue_forecast.json"
    if quick or not path.exists():
        return {}, {}
    old = json.loads(path.read_text())
    if old.get("data", {}).get("decisions", 0) < 500_000:   # a --quick run: start again
        return {}, {}
    tuned = {(row["model"], 60): row["params"] for row in old["horizons"].get("60s", [])}
    return old["horizons"], tuned


def main(quick=False):
    fleet = Fleet.load(DATA / "fleet.npz")
    families = ["Always the base rate", "Logistic regression", "Random forest", "LightGBM", "GRU", "Temporal convolution"]
    if quick:
        families, fleet = ["Logistic regression", "LightGBM"], fleet.of(np.unique(fleet.driver)[:12])
    horizons = [60] if quick else [60, 30, 120]   # 60 first: its tuning is reused for the others
    events = true_events(fleet)
    report, tuned = already_done(quick)
    kept = DATA / "forecast_scores.npz"
    all_scores = {}
    if report and kept.exists():
        all_scores = {(k.split("|")[0], int(k.split("|")[1])): v for k, v in np.load(kept).items()}
    for h in horizons:
        if f"{h}s" in report:
            print(f"--- horizon {h}s already done, skipping ---", flush=True)
            continue
        rows = []
        for name in families:
            summary, scores, raw = run_family(name, fleet, h, events, tuned.get((name, 60)))
            tuned[(name, h)] = summary["params"]
            aucs = [f["roc_auc"] for f in summary["folds"] if f["roc_auc"]]
            rows.append({**summary, "roc_auc": r(np.mean(aucs)), "roc_auc_across_folds": ci(aucs) if len(aucs) > 2 else None,
                         "pr_auc": r(np.mean([f["pr_auc"] for f in summary["folds"]])), "brier": r(np.mean([f["brier"] for f in summary["folds"]])),
                         "ece": r(np.mean([f["ece"] for f in summary["folds"]])), "alarms": alarm_scores(fleet, raw, h, events)})
            all_scores[(name, h)] = np.column_stack([scores, raw])
            print(f"{name} h={h}: auc {rows[-1]['roc_auc']} alarms/h {rows[-1]['alarms']['false_alarms_per_hour']} missed {rows[-1]['alarms']['missed_rate']}", flush=True)
        report[f"{h}s"] = rows
        np.savez_compressed(kept, **{f"{n}|{h}": v for (n, h), v in all_scores.items()})
        write(fleet, report, horizons)
        print(f"--- horizon {h}s done ---", flush=True)
    write(fleet, report, horizons)


def write(fleet, report, horizons):
    save("fatigue_forecast", {
        "data": {"name": "Simulated fleet", "real": False, "drivers": int(len(np.unique(fleet.driver))), "decisions": int(len(fleet.x)),
                 "hours": r(len(fleet.x) * 5 / 3600, 1), "event_rate": {f"{h}s": r(float(fleet.y[h].mean())) for h in horizons}},
        "protocol": {"outer": f"{FOLDS}-fold, split by driver", "tuning": "first fold and the 60 s horizon only, on held-out drivers; the choice is reused for 30 s and 120 s", "calibration": "isotonic on held-out drivers",
                     "train_stride_s": TRAIN_STRIDE * 5, "alarm_threshold": f"chosen on half the drivers for {ALARMS_PER_HOUR} alarms an hour"},
        "horizons": report,
        "limits": ["Drivers, roads and sensors are simulated. These numbers describe the method, not real driving.",
                   "Microsleeps are drawn from hidden sleepiness, so the best reachable score is far below perfect."],
    })


if __name__ == "__main__":
    main(quick="--quick" in sys.argv)
