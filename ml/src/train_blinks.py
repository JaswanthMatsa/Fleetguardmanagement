"""
Train and test a drowsiness model on real people (UTA-RLDD).

Uses the blink measurements the dataset's authors publish with their code (MIT licence), so the
videos are not needed:  https://github.com/rezaghoddoosian/Early-Drowsiness-Detection
Cite: Ghoddoosian, Galib, Athitsos. "A Realistic Dataset and Baseline Temporal Model for Early
Drowsiness Detection", CVPR Workshops 2019.

    python ml/src/train_blinks.py

One row = 30 consecutive blinks x (frequency, amplitude, duration, opening speed), each already
expressed relative to that person's own alert baseline. The five folds are the authors' own.
"""
import json
import os
import urllib.request

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import roc_auc_score

COMMIT = "2bafc985c46526fa0dfe3a93bb96fcee1d8d7ac4"
SOURCE = f"https://raw.githubusercontent.com/rezaghoddoosian/Early-Drowsiness-Detection/{COMMIT}"
ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, OUT = os.path.join(ML, "data", "rldd_blinks"), os.path.join(ML, "models")
SIGNALS = ["frequency", "amplitude", "duration", "speed"]
STATS = {"mean": lambda v: v.mean(1), "std": lambda v: v.std(1), "p10": lambda v: np.percentile(v, 10, axis=1), "p90": lambda v: np.percentile(v, 90, axis=1)}
FEATURES = [f"{s}_{k}" for s in SIGNALS for k in STATS]


def fetch(name):
    path = os.path.join(DATA, name)
    if not os.path.exists(path):
        os.makedirs(DATA, exist_ok=True)
        urllib.request.urlretrieve(f"{SOURCE}/{name}", path + ".part")
        os.replace(path + ".part", path)
    return np.load(path, allow_pickle=False)


def features(blinks):
    """(windows, 30, 4) -> (windows, 16). Extreme values are capped: a few baselines had almost no spread."""
    b = np.clip(blinks, -50, 50)
    return np.column_stack([f(b[:, :, i]) for i in range(4) for f in STATS.values()])


def load():
    xs, ys, people, folds = [], [], [], []
    for fold in range(1, 6):
        x, y = fetch(f"BlinksTest_30_Fold{fold}.npy"), fetch(f"LabelsTest_30_Fold{fold}.npy").ravel()
        # Each person is stored as alert (0), low vigilance (5), drowsy (10), so a drop in label starts the next person.
        person = np.concatenate([[0], np.cumsum(np.diff(y) < 0)])
        xs.append(features(x)); ys.append(y); people.append(fold * 100 + person); folds.append(np.full(len(y), fold))
    return tuple(map(np.concatenate, (xs, ys, people, folds)))


def make_model():
    return GradientBoostingClassifier(n_estimators=120, learning_rate=0.06, max_depth=3, subsample=0.8, random_state=42)


def balance(y, person):
    """Every video counts the same, however many blinks it has."""
    _, inv, n = np.unique(person * 100 + y, return_inverse=True, return_counts=True)
    w = 1.0 / n[inv]
    return w / w.mean()


def evaluate(x, y, person, fold, low, high):
    """Held-out score per window, then one score per video (its average). Intervals resample people."""
    keep = np.isin(y, (low, high))
    x, y, person, fold = x[keep], (y[keep] == high).astype(int), person[keep], fold[keep]
    p = np.zeros(len(y))
    for f in np.unique(fold):
        tr = fold != f
        assert not set(person[tr]) & set(person[~tr])
        p[~tr] = make_model().fit(x[tr], y[tr], sample_weight=balance(y[tr], person[tr])).predict_proba(x[~tr])[:, 1]
    videos = {(q, c): p[(person == q) & (y == c)].mean() for q in np.unique(person) for c in (0, 1) if ((person == q) & (y == c)).any()}
    ids = np.unique(person)

    def score(sample):
        v = [(c, videos[q, c]) for q in sample for c in (0, 1) if (q, c) in videos]
        t, s = np.array([a for a, _ in v]), np.array([b for _, b in v])
        return roc_auc_score(t, s), (s[t == 1] >= 0.5).mean(), (s[t == 0] < 0.5).mean()

    rng = np.random.default_rng(42)
    boot = np.array([score(rng.choice(ids, len(ids))) for _ in range(1000)])
    out = {"people": len(ids), "videos": len(videos), "windows": len(y), "auc_per_window": round(roc_auc_score(y, p), 3)}
    for i, name in enumerate(("auc", "drowsy_caught", "alert_correct")):
        out[name] = round(float(score(ids)[i]), 3)
        out[name + "_95ci"] = [round(float(v), 3) for v in np.percentile(boot[:, i], [2.5, 97.5])]
    return out


def main():
    x, y, person, fold = load()
    report = {
        "dataset": "UTA-RLDD blink features", "source_commit": COMMIT, "split": "authors' 5 folds, people never shared",
        "drowsy_vs_alert": evaluate(x, y, person, fold, 0, 10),
        # Control: if this matches the score above, the model mostly spots "not the baseline recording".
        "low_vigilance_vs_alert": evaluate(x, y, person, fold, 0, 5),
        # Control: neither of these videos supplied the baseline, so 'a different recording' cannot help the model here.
        "drowsy_vs_low_vigilance": evaluate(x, y, person, fold, 5, 10),
        "limits": [
            "Recorded at home by people sitting still, not while driving.",
            "The personal baseline comes from the alert video itself, which makes 'drowsy_vs_alert' optimistic.",
        ],
    }
    keep = np.isin(y, (0, 10))
    final = make_model().fit(x[keep], y[keep] == 10, sample_weight=balance(y[keep], person[keep]))
    report["people_per_fold"] = [int(len(np.unique(person[fold == f]))) for f in range(1, 6)]
    report["importance"] = dict(sorted(((s, round(float(final.feature_importances_[4 * i:4 * i + 4].sum()), 3)) for i, s in enumerate(SIGNALS)), key=lambda t: -t[1]))
    os.makedirs(OUT, exist_ok=True)
    joblib.dump({"model": final, "features": FEATURES, "report": report}, os.path.join(OUT, "blink_model.pkl"))
    with open(os.path.join(ML, "REAL_DATA_RESULTS.json"), "w") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
