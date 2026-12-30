"""
Study H. Spotting unusual driving without being told what to look for.      python ml/experiments/driving_behaviour.py

Harsh braking, sharp acceleration and swerving are easy to catch with a rule once someone has set the limits. The
question here is whether a model that has only ever seen ordinary driving can flag the unusual by itself, which is
what a fleet needs when it does not know in advance what will go wrong.

Isolation Forest is compared with two simpler detectors on the same windows. Ordinary driving comes from the
simulated fleet; the unusual minutes are made by changing one thing at a time, so what each detector misses is
visible rather than averaged away.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import ci, r, save  # noqa: E402
from fleetguard_ml.evaluation import ranking  # noqa: E402
from fleetguard_ml.paths import SEED  # noqa: E402
from fleetguard_ml.sim.driver import draw_drivers  # noqa: E402
from fleetguard_ml.sim.road import draw_road  # noqa: E402
from fleetguard_ml.sim.trip import TripPlan, drive  # noqa: E402

WINDOW_S = 60
CHANNELS = ("speed", "accel", "brake", "steer_sd", "steer_reversals", "lane_sd", "rpm")
KINDS = ("harsh braking", "hard acceleration", "swerving", "speeding", "coasting in neutral")


def windows(values: dict, n: int) -> np.ndarray:
    """Each minute of driving as a few numbers: the average, the spread and the worst moment of each channel."""
    m = np.column_stack([values[c] for c in CHANNELS])
    usable = (len(m) // WINDOW_S) * WINDOW_S
    blocks = m[:usable].reshape(-1, WINDOW_S, len(CHANNELS))
    with np.errstate(invalid="ignore"):
        out = np.concatenate([np.nanmean(blocks, 1), np.nanstd(blocks, 1), np.nanmax(np.abs(blocks), 1)], axis=1)
    return out[np.isfinite(out).all(1)][:n]


def spoil(values: dict, kind: str, rng) -> dict:
    """One minute of unusual driving, made by changing a single habit."""
    v = {k: x.copy() for k, x in values.items()}
    at = slice(0, WINDOW_S)
    if kind == "harsh braking":
        v["brake"][at] += rng.uniform(2.5, 5.0)
        v["accel"][at] -= rng.uniform(2.5, 5.0)
    elif kind == "hard acceleration":
        v["accel"][at] += rng.uniform(2.0, 4.0)
        v["rpm"][at] += rng.uniform(400, 900)
    elif kind == "swerving":
        v["steer_sd"][at] *= rng.uniform(3, 6)
        v["steer_reversals"][at] *= rng.uniform(2, 4)
        v["lane_sd"][at] *= rng.uniform(2.5, 5)
    elif kind == "speeding":
        v["speed"][at] += rng.uniform(25, 45)
        v["rpm"][at] += rng.uniform(300, 700)
    else:  # coasting in neutral: the engine idles while the truck rolls
        v["rpm"][at] = rng.uniform(650, 800)
    return v


def detectors():
    from sklearn.covariance import EllipticEnvelope
    from sklearn.ensemble import IsolationForest
    from sklearn.neighbors import LocalOutlierFactor

    def z_rule(train, test):
        middle, spread = np.median(train, 0), np.percentile(train, 75, 0) - np.percentile(train, 25, 0) + 1e-9
        return np.max(np.abs((test - middle) / spread), axis=1)

    def forest(train, test):
        m = IsolationForest(n_estimators=300, contamination="auto", random_state=SEED, n_jobs=2).fit(train)
        return -m.score_samples(test)

    def local(train, test):
        m = LocalOutlierFactor(n_neighbors=35, novelty=True).fit(train)
        return -m.score_samples(test)

    def gaussian(train, test):
        m = EllipticEnvelope(support_fraction=0.9, contamination=0.02, random_state=SEED).fit(train)
        return -m.score_samples(test)

    return {"Worst single channel (rule)": z_rule, "Isolation Forest": forest, "Local outlier factor": local, "Gaussian envelope": gaussian}


def main():
    rng = np.random.default_rng(SEED)
    drivers = draw_drivers(24, rng)
    normal_train, normal_test, odd, odd_kind = [], [], [], []
    for i, d in enumerate(drivers):
        trip = drive(TripPlan(d, draw_road(rng), start_hour=float(rng.uniform(7, 19)), hours=1.5), rng)
        w = windows(trip.readings.values, 60)
        (normal_train if i < 16 else normal_test).append(w)
        if i >= 16:
            for kind in KINDS:
                odd.append(windows(spoil(trip.readings.values, kind, rng), 1))
                odd_kind.append(kind)
    train = np.vstack(normal_train)
    test = np.vstack([np.vstack(normal_test), np.vstack(odd)])
    y = np.r_[np.zeros(sum(len(w) for w in normal_test)), np.ones(len(odd))]
    kinds = np.array([""] * int((y == 0).sum()) + odd_kind)

    rows = []
    boots = [rng.integers(0, len(y), len(y)) for _ in range(500)]
    for name, fn in detectors().items():
        score = fn(train, test)
        from sklearn.metrics import roc_auc_score
        caught = {k: r(float(np.mean(score[kinds == k] >= np.percentile(score[y == 0], 99)))) for k in KINDS}
        rows.append({"detector": name, **ranking(y, (score - score.min()) / (np.ptp(score) + 1e-9)),
                     "roc_auc_95ci": ci([roc_auc_score(y[b], score[b]) for b in boots if len(set(y[b])) > 1]),
                     "caught_at_1pct_false_alarms": caught})
        print(name, rows[-1]["roc_auc"], caught, flush=True)

    save("driving_behaviour", {
        "data": {"name": "Simulated driving, one minute per window", "real": False, "train_windows": len(train),
                 "test_windows": int((y == 0).sum()), "unusual_windows": int((y == 1).sum()), "unusual_kinds": list(KINDS),
                 "note": "Training windows are ordinary driving only; no detector is ever shown an unusual minute."},
        "detectors": rows,
        "limits": ["Unusual minutes are made by changing one habit at a time, which is cleaner than real misbehaviour.",
                   "A detector that scores well here has not been shown to catch the unusual driving of real drivers."],
    })


if __name__ == "__main__":
    main()
