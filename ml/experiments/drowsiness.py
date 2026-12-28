"""
Study B. Drowsiness from blinks, on 58 real people (UTA-RLDD).      python ml/experiments/drowsiness.py

Nested, person-grouped cross-validation. Outer loop: the dataset authors' five folds. Inner loop: four person-grouped
folds that choose hyper-parameters and the decision threshold. No person is ever in both training and test data.
Two controls show how much of the headline score could come from recognising a different recording.
"""
import sys

import numpy as np
from common import at_threshold, calibration, ci, r, ranking, roc_points, save
from fleetguard_ml.paths import ML, SEED
import lightgbm as lgb
from joblib import Parallel, delayed
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold, ParameterSampler
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(ML / "src"))
from train_blinks import COMMIT, SIGNALS, balance, fetch  # noqa: E402

STATS = ["mean", "std", "p10", "p90"]
BASE = [f"{s}_{k}" for s in SIGNALS for k in STATS]
TREND = [f"{s}_{k}" for s in SIGNALS for k in ("slope", "late_minus_early")]
COLS = BASE + TREND


def load():
    xs, ys, people, folds = [], [], [], []
    t = np.arange(30) - 14.5
    for fold in range(1, 6):
        b, y = np.clip(fetch(f"BlinksTest_30_Fold{fold}.npy"), -50, 50), fetch(f"LabelsTest_30_Fold{fold}.npy").ravel()
        person = np.concatenate([[0], np.cumsum(np.diff(y) < 0)])
        base = [f(b[:, :, i]) for i in range(4) for f in (lambda v: v.mean(1), lambda v: v.std(1), lambda v: np.percentile(v, 10, axis=1), lambda v: np.percentile(v, 90, axis=1))]
        trend = [f(b[:, :, i]) for i in range(4) for f in (lambda v: (v * t).sum(1) / (t ** 2).sum(), lambda v: v[:, 20:].mean(1) - v[:, :10].mean(1))]
        xs.append(np.column_stack(base + trend)); ys.append(y); people.append(fold * 100 + person); folds.append(np.full(len(y), fold))
    return tuple(map(np.concatenate, (xs, ys, people, folds)))


def lgbm(**kw):
    return lgb.LGBMClassifier(random_state=SEED, deterministic=True, force_row_wise=True, n_jobs=1, verbose=-1, **kw)


class DurationRule:
    """Baseline: one number, the average blink length compared with the person's own usual."""
    def __init__(self, **_): self.i = None
    def fit(self, x, y, w): self.lo, self.hi = np.percentile(x[:, self.i], [1, 99]); return self
    def score(self, x): return np.clip((x[:, self.i] - self.lo) / (self.hi - self.lo), 0, 1)


class Wrap:
    def __init__(self, make, **kw): self.m, self.pipe = make(**kw), make is logistic
    def fit(self, x, y, w): self.m.fit(x, y, **({"logisticregression__sample_weight": w} if self.pipe else {"sample_weight": w})); return self
    def score(self, x): return self.m.predict_proba(x)[:, 1]


def logistic(C=1.0):
    return make_pipeline(StandardScaler(), LogisticRegression(alpha=1 / C, max_iter=2000))


def forest(**kw):
    return RandomForestClassifier(200, random_state=SEED, n_jobs=1, **kw)


GRIDS = {
    "Blink length rule": (None, [{}]),
    "Logistic regression": (logistic, [{"C": c} for c in (0.003, 0.01, 0.03, 0.1, 0.3, 1.0)]),
    "Random forest": (forest, [{"min_samples_leaf": l, "max_features": f} for l in (5, 20, 60) for f in ("sqrt", 0.5)]),
    "LightGBM (tuned)": (lgbm, list(ParameterSampler({"num_leaves": [3, 5, 8, 15], "learning_rate": [0.03, 0.06], "n_estimators": [80, 150, 300], "min_child_samples": [30, 100, 250], "reg_lambda": [1, 10, 50], "colsample_bytree": [0.6, 1.0], "subsample": [0.8], "subsample_freq": [1]}, 14, random_state=SEED))),
}


def videos(p, y, person):
    keys = np.unique(np.column_stack([person, y]), axis=0)
    return keys[:, 0], keys[:, 1], np.array([p[(person == a) & (y == c)].mean() for a, c in keys])


def build(name, params, cols):
    make = GRIDS[name][0]
    if make is None:
        m = DurationRule(); m.i = cols.index("duration_mean"); return m
    return Wrap(make, **params)


def outer_fold(name, x, y, person, fold, f, cols, seed_grid=True):
    tr = fold != f
    assert not set(person[tr]) & set(person[~tr])
    xt, yt, gt = x[tr], y[tr], person[tr]
    best = None
    for params in GRIDS[name][1]:
        oof = np.zeros(len(yt))
        for a, b in GroupKFold(4).split(xt, yt, gt):
            oof[b] = build(name, params, cols).fit(xt[a], yt[a], balance(yt[a], gt[a])).score(xt[b])
        _, vy, vp = videos(oof, yt, gt)
        auc = roc_auc_score(vy, vp)
        if best is None or auc > best[0]:
            cut = np.unique(vp)
            best = (auc, params, cut[np.argmax([(vp[vy == 1] >= c).mean() + (vp[vy == 0] < c).mean() for c in cut])])
    p = build(name, best[1], cols).fit(xt, yt, balance(yt, gt)).score(x[~tr])
    return f, p, best[2], best[1]


def evaluate(name, d, low, high, cols=COLS):
    x, y, person, fold = d
    keep = np.isin(y, (low, high))
    x, y, person, fold = x[keep][:, [COLS.index(c) for c in cols]], (y[keep] == high).astype(int), person[keep], fold[keep]
    p, margin, params = np.zeros(len(y)), np.zeros(len(y)), []
    for f, q, t, best in Parallel(5)(delayed(outer_fold)(name, x, y, person, fold, f, cols) for f in range(1, 6)):
        p[fold == f], margin[fold == f] = q, t
        params.append(best)
    who, vy, vp = videos(p, y, person)
    _, _, vt = videos(margin, y, person)
    out = {"model": name, "people": len(set(person)), "videos": len(vy), "windows": len(y), **ranking(vy, vp), **calibration(vy, vp)}
    # Each fold has its own threshold, so shift scores to put every threshold at zero.
    out |= {k: v for k, v in at_threshold(vy, vp - vt, 0.0).items() if k != "threshold"}
    ids = np.unique(who)
    rng = np.random.default_rng(SEED)
    samples = [np.concatenate([np.flatnonzero(who == i) for i in rng.choice(ids, len(ids))]) for _ in range(1000)]
    boot = np.array([roc_auc_score(vy[s], vp[s]) for s in samples])
    out["roc_auc_95ci"] = ci(boot)
    return out, boot, params, (vy, vp)


def severity(d):
    """Regression: predict the state itself (0 alert, 5 low vigilance, 10 drowsy) for unseen people."""
    x, y, person, fold = d
    p, base = np.zeros(len(y)), np.zeros(len(y))
    for f in range(1, 6):
        tr = fold != f
        w = balance(y[tr], person[tr])
        p[~tr] = lgb.LGBMRegressor(n_estimators=150, learning_rate=0.03, num_leaves=5, min_child_samples=100, reg_lambda=10, random_state=SEED, deterministic=True, force_row_wise=True, verbose=-1).fit(x[tr], y[tr], sample_weight=w).predict(x[~tr])
        base[~tr] = np.average(y[tr], weights=w)
    _, vy, vp = videos(p, y, person)
    _, _, vb = videos(base, y, person)
    m = lambda q: {"rmse": r(np.sqrt(np.mean((q - vy) ** 2)), 3), "mae": r(np.mean(np.abs(q - vy)), 3)}  # noqa: E731
    return {"scale": "0 alert, 5 low vigilance, 10 drowsy", "lightgbm": m(vp), "mean_predictor": m(vb)}


def main():
    d = load()
    tasks = {"drowsy_vs_alert": (0, 10), "low_vigilance_vs_alert": (0, 5), "drowsy_vs_low_vigilance": (5, 10)}
    report, roc = {}, {}
    for task, (lo, hi) in tasks.items():
        res = {n: evaluate(n, d, lo, hi) for n in GRIDS}
        best = res["LightGBM (tuned)"][1]
        report[task] = [res[n][0] | ({} if n == "LightGBM (tuned)" else {"lightgbm_minus_this_auc_95ci": ci(best - res[n][1])}) for n in GRIDS]
        if task == "drowsy_vs_alert":
            roc = {n: roc_points(*res[n][3]) for n in GRIDS}
            chosen = res["LightGBM (tuned)"][2]
        print(task, [(m["model"], m["roc_auc"], m["roc_auc_95ci"]) for m in report[task]])
    sets = {"All features": COLS, "Without trend features": BASE, "Averages only": [c for c in BASE if c.endswith("_mean")]}
    sets |= {f"Without {s}": [c for c in COLS if not c.startswith(s)] for s in SIGNALS}
    ablation = []
    for label, cols in sets.items():
        m, _, _, _ = evaluate("LightGBM (tuned)", d, 0, 10, cols)
        ablation.append({"features": label, "count": len(cols), "roc_auc": m["roc_auc"], "roc_auc_95ci": m["roc_auc_95ci"], "f1": m["f1"]})
        print(label, m["roc_auc"])
    x, y, person, _ = d
    keep = np.isin(y, (0, 10))
    final = lgbm(**max(chosen, key=chosen.count)).fit(x[keep], (y[keep] == 10).astype(int), sample_weight=balance(y[keep], person[keep]))
    shap = np.abs(final.booster_.predict(x[keep], pred_contrib=True)[:, :-1]).mean(0)
    save("drowsiness", {
        "data": {"name": "UTA-RLDD blink features", "real": True, "people": 58, "windows": len(y), "source_commit": COMMIT, "licence": "MIT (authors' code repository)", "cite": "Ghoddoosian, Galib, Athitsos. CVPR Workshops 2019."},
        "protocol": "nested person-grouped CV: 5 outer folds (authors'), 4 inner folds for tuning and threshold",
        "tasks": report, "ablation": ablation, "severity_regression": severity(d), "roc": roc, "chosen_params_per_fold": chosen,
        "global_shap": sorted([{"feature": c, "mean_abs_shap": r(v)} for c, v in zip(COLS, shap)], key=lambda t: -t["mean_abs_shap"])[:12],
        "limits": ["People sat at home; nobody was driving.",
                   "The per-person baseline comes from the alert recording, so 'drowsy vs alert' is optimistic. 'Drowsy vs low vigilance' has no such shortcut.",
                   "Because of this, the model is reported but never raises an alert."],
    })


if __name__ == "__main__":
    main()
