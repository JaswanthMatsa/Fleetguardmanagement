"""Metrics, intervals and output shared by every experiment. One seed, no hidden state."""
import json
import platform
import sys
import time
from pathlib import Path

import numpy as np
from sklearn.metrics import average_precision_score, brier_score_loss, confusion_matrix, matthews_corrcoef, roc_auc_score

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from fleetguard_ml.paths import RESULTS, SEED  # noqa: E402

r = lambda v, n=4: round(float(v), n)  # noqa: E731


def at_threshold(y, p, t):
    tn, fp, fn, tp = confusion_matrix(y, p >= t, labels=[0, 1]).ravel()
    precision, recall = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    return {
        "threshold": r(t, 5), "precision": r(precision), "recall": r(recall), "specificity": r(tn / max(tn + fp, 1)),
        "f1": r(2 * precision * recall / max(precision + recall, 1e-12)), "mcc": r(matthews_corrcoef(y, p >= t)) if len(set(p >= t)) > 1 else 0.0,
        "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def ranking(y, p):
    return {"roc_auc": r(roc_auc_score(y, p)), "pr_auc": r(average_precision_score(y, p))}


def ece(y, p, bins=10):
    """Expected calibration error over equal-width bins."""
    idx = np.minimum((np.asarray(p) * bins).astype(int), bins - 1)
    return sum(abs(np.mean(y[idx == b]) - np.mean(p[idx == b])) * np.mean(idx == b) for b in range(bins) if (idx == b).any())


def calibration(y, p):
    return {"brier": r(brier_score_loss(y, p)), "ece": r(ece(np.asarray(y), np.asarray(p)))}


def reliability(y, p, bins=10):
    y, p = np.asarray(y), np.asarray(p)
    idx = np.minimum((p * bins).astype(int), bins - 1)
    return [{"predicted": r(p[idx == b].mean()), "observed": r(y[idx == b].mean()), "n": int((idx == b).sum())} for b in range(bins) if (idx == b).any()]


def roc_points(y, p, n=60):
    from sklearn.metrics import roc_curve
    fpr, tpr, _ = roc_curve(y, p)
    grid = np.linspace(0, 1, n)
    return [[r(a, 3), r(b, 3)] for a, b in zip(grid, np.interp(grid, fpr, tpr))]


def ci(values):
    return [r(v) for v in np.percentile(values, [2.5, 97.5])]


def single_row_latency(fn, rows, warmup=50):
    """Milliseconds for one prediction at a time, which is how the live service is used."""
    for x in rows[:warmup]:
        fn(x)
    times = []
    for x in rows:
        t = time.perf_counter()
        fn(x)
        times.append((time.perf_counter() - t) * 1000)
    return {"p50_ms": r(np.percentile(times, 50), 3), "p95_ms": r(np.percentile(times, 95), 3), "n": len(times)}


def save(name, report):
    RESULTS.mkdir(parents=True, exist_ok=True)
    import lightgbm
    import sklearn
    report = {"experiment": name, "seed": SEED, "versions": {"python": platform.python_version(), "numpy": np.__version__, "scikit-learn": sklearn.__version__, "lightgbm": lightgbm.__version__}, **report}
    path = RESULTS / f"{name}.json"
    path.write_text(json.dumps(report, indent=1) + "\n")
    print(f"wrote {path}")
    return report
