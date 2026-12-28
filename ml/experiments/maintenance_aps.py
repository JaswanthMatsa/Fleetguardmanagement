"""
Study C. Predicting air pressure system (APS) failure on real Scania trucks.      python ml/experiments/maintenance_aps.py

Data: "APS Failure at Scania Trucks", UCI repository, id 421. 60,000 training and 16,000 test trucks, 170 anonymised
sensor values. Cost set by Scania: 10 for a needless workshop check, 500 for a missed failure.

The official test set is used once, at the end. Everything else (tuning, choice of features, the alarm threshold)
uses five stratified folds of the training set.
"""
import io
import json
import os
import urllib.request
import zipfile

import lightgbm as lgb
import numpy as np
import pandas as pd
from common import at_threshold, calibration, ci, r, ranking, roc_points, save, single_row_latency
from fleetguard_ml.aps_features import add_features, engineered_names, label
from fleetguard_ml.paths import ARTIFACTS, DATA, SEED
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import ParameterSampler, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import QuantileTransformer

URL = "https://archive.ics.uci.edu/static/public/421/aps+failure+at+scania+trucks.zip"
FP, FN = 10, 500
EXPECTED = {"training": (60000, 1000), "test": (16000, 375)}  # rows, failures, as published
THREADS = int(os.getenv("THREADS", "4"))


def load():
    folder = DATA / "aps"
    folder.mkdir(parents=True, exist_ok=True)
    files = {k: folder / f"aps_failure_{k}_set.csv" for k in EXPECTED}
    if not all(f.exists() for f in files.values()):
        print("downloading", URL)
        with zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(URL, timeout=120).read())) as z:
            for k, path in files.items():
                name = next(n for n in z.namelist() if n.endswith(path.name))
                path.write_bytes(z.read(name))
    out = {}
    for k, path in files.items():
        skip = next(i for i, line in enumerate(open(path)) if line.startswith("class,"))
        df = pd.read_csv(path, skiprows=skip, na_values="na")
        y = (df.pop("class") == "pos").astype(int).to_numpy()
        assert (len(y), int(y.sum())) == EXPECTED[k] or os.getenv("APS_FIXTURE"), f"{k}: {len(y)} rows, {y.sum()} failures; expected {EXPECTED[k]}"
        assert df.shape[1] == 170 and df.columns[0] == "aa_000", "sensor columns are not lined up with their names"
        out[k] = (df.to_numpy(np.float64), y)
    return list(df.columns), *out["training"], *out["test"]


def cost(y, p, t):
    return FP * int(((p >= t) & (y == 0)).sum()) + FN * int(((p < t) & (y == 1)).sum())


def cheapest(y, p):
    """The threshold with the lowest total cost on out-of-fold predictions."""
    o = np.argsort(-p)
    ys, ps = y[o], p[o]
    c = FP * np.cumsum(ys == 0) + FN * (y.sum() - np.cumsum(ys == 1))
    c[:-1][ps[:-1] == ps[1:]] = np.iinfo(np.int64).max  # cannot cut between equal scores
    return float(ps[np.argmin(c)])


def gbm(**kw):
    base = dict(n_estimators=300, learning_rate=0.05, num_leaves=31, random_state=SEED, deterministic=True, force_row_wise=True, n_jobs=THREADS, verbose=-1)
    return lgb.LGBMClassifier(**{**base, **kw})


def main():
    names, xr, y, xtr, yt = load()
    all_names = names + engineered_names()
    x, xt = add_features(xr, names), add_features(xtr, names)
    raw = list(range(len(names)))
    folds = list(StratifiedKFold(5, shuffle=True, random_state=SEED).split(x, y))

    def oof(make, cols):
        p = np.zeros(len(y))
        for a, b in folds:
            p[b] = make().fit(x[np.ix_(a, cols)], y[a]).predict_proba(x[np.ix_(b, cols)])[:, 1]
        return p

    everything = list(range(x.shape[1]))
    grid = {"num_leaves": [7, 15, 31, 63], "learning_rate": [0.03, 0.05, 0.1], "n_estimators": [200, 400], "min_child_samples": [20, 50, 100], "reg_lambda": [0, 1, 10], "colsample_bytree": [0.3, 0.6, 1.0], "subsample": [0.8], "subsample_freq": [1], "scale_pos_weight": [1, 5, 20]}
    trials = []
    for params in ParameterSampler(grid, int(os.getenv("TRIALS", "12")), random_state=SEED):
        p = oof(lambda: gbm(**params), everything)
        trials.append((cost(y, p, cheapest(y, p)), params, p))
        print("trial", trials[-1][0], params, flush=True)
    best_cost, params, best_oof = min(trials, key=lambda t: t[0])

    prep = lambda m: make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), QuantileTransformer(output_distribution="normal", random_state=SEED), m)  # noqa: E731
    candidates = {
        "No model, inspect all": (lambda: DummyClassifier(strategy="prior"), raw),
        "Logistic regression": (lambda: prep(LogisticRegression(class_weight="balanced", max_iter=1000)), raw),
        "Random forest": (lambda: make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), RandomForestClassifier(300, class_weight="balanced_subsample", min_samples_leaf=2, random_state=SEED, n_jobs=THREADS)), raw),
        "LightGBM, default": (lambda: gbm(), raw),
        "LightGBM, tuned (served)": (lambda: gbm(**params), everything),
    }
    rng = np.random.default_rng(SEED)
    boots = [rng.integers(0, len(yt), len(yt)) for _ in range(1000)]
    rows, test_p, cut, fitted = [], {}, {}, {}
    for name, (make, cols) in candidates.items():
        po = best_oof if name.endswith("(served)") else oof(make, cols)
        t = cheapest(y, po)
        m = make().fit(x[:, cols], y)
        p = m.predict_proba(xt[:, cols])[:, 1]
        test_p[name], cut[name], fitted[name] = p, t, m
        rows.append({"model": name, "features": len(cols), "cv_cost": cost(y, po, t), "test_cost": cost(yt, p, t), "test_cost_95ci": ci([cost(yt[b], p[b], t) for b in boots]),
                     **ranking(yt, p), "roc_auc_95ci": ci([roc_auc_score(yt[b], p[b]) for b in boots]) if name != "No model, inspect all" else None, **at_threshold(yt, p, t), **calibration(yt, p),
                     "latency": single_row_latency(lambda v, m=m: m.predict_proba(v[None]), xt[:200][:, cols])})
        print(name, rows[-1]["cv_cost"], rows[-1]["test_cost"], rows[-1]["roc_auc"], flush=True)
    served = "LightGBM, tuned (served)"
    for row in rows:
        n = row["model"]
        if n != served:
            d = [cost(yt[b], test_p[n][b], cut[n]) - cost(yt[b], test_p[served][b], cut[served]) for b in boots]
            row["extra_cost_vs_served_95ci"] = ci(d)

    booster = fitted[served].booster_
    shap = booster.predict(x[rng.choice(len(x), min(4000, len(x)), replace=False)], pred_contrib=True)[:, :-1]
    order = np.argsort(-np.abs(shap).mean(0))
    variants = {
        "Tuned, raw sensors only": (params, raw),
        "Tuned, no cost weighting": ({**params, "scale_pos_weight": 1}, everything),
        "Tuned, 20 strongest features": (params, sorted(order[:20].tolist())),
        "Tuned, 0.5 threshold instead of cost threshold": None,
        "Tuned, missing values filled with the median": "impute",
    }
    ablation = [{"variant": "Full model (served)", "cv_cost": best_cost, "test_cost": rows[-1]["test_cost"], "roc_auc": rows[-1]["roc_auc"]}]
    if params.get("scale_pos_weight") == 1:  # tuning already chose no weighting, so that row would repeat the first
        del variants["Tuned, no cost weighting"]
    for name, spec in variants.items():
        if spec is None:
            ablation.append({"variant": name, "cv_cost": cost(y, best_oof, 0.5), "test_cost": cost(yt, test_p[served], 0.5), "roc_auc": rows[-1]["roc_auc"]})
            continue
        if spec == "impute":
            make, cols = (lambda: make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), gbm(**params))), everything
        else:
            make, cols = (lambda s=spec: gbm(**s[0])), spec[1]
        po = oof(make, cols)
        p = make().fit(x[:, cols], y).predict_proba(xt[:, cols])[:, 1]
        t = cheapest(y, po)
        ablation.append({"variant": name, "cv_cost": cost(y, po, t), "test_cost": cost(yt, p, t), "roc_auc": r(roc_auc_score(yt, p))})
        print(ablation[-1], flush=True)

    # A small random draw of test trucks for the app to show. Drawn by seed, never hand-picked.
    pick = np.concatenate([rng.choice(np.flatnonzero(yt == 0), 18, replace=False), rng.choice(np.flatnonzero(yt == 1), 6, replace=False)])
    rng.shuffle(pick)
    ARTIFACTS.mkdir(exist_ok=True)
    booster.save_model(ARTIFACTS / "aps_model.txt")
    p = test_p[served]
    (ARTIFACTS / "aps_meta.json").write_text(json.dumps({
        "features": all_names, "threshold": cut[served], "base_rate": r(y.mean()),
        "score_quantiles": [float(v) for v in np.quantile(best_oof, np.linspace(0, 1, 101))],
        "records": [{"test_row": int(i), "failed": bool(yt[i]), "values": [None if np.isnan(v) else float(v) for v in xt[i]]} for i in pick]}))
    save("maintenance_aps", {
        "data": {"name": "APS Failure at Scania Trucks", "real": True, "source": URL, "train_rows": len(y), "train_failures": int(y.sum()), "test_rows": len(yt), "test_failures": int(yt.sum()), "sensors": len(names), "missing_share": r(np.isnan(xr).mean())},
        "protocol": "tuning, features and threshold on 5-fold CV of the official training set; official test set scored once",
        "cost_rule": {"needless_check": FP, "missed_failure": FN}, "tuning": {"configs_tried": len(trials), "params": params, "cv_cost_range": [min(t[0] for t in trials), max(t[0] for t in trials)]},
        "models": rows, "ablation": ablation, "roc": {k: roc_points(yt, v) for k, v in test_p.items() if k != "No model, inspect all"},
        "global_shap": [{"feature": all_names[i], "label": label(all_names[i]), "mean_abs_shap": r(np.abs(shap[:, i]).mean())} for i in order[:15]],
        "limits": ["Sensor names are anonymised, so an explanation can name a histogram but not a part.", "One maker, one system, heavy use; other fleets need their own check.", "The app replays test records from this dataset; FleetGuard's own vehicles do not send these sensors."],
    })


if __name__ == "__main__":
    main()
