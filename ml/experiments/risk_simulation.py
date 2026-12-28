"""
Study A. Can the live risk model recover a known risk function?      python ml/experiments/risk_simulation.py

The labels are SIMULATED: each one is a coin flip whose odds come from a hand-set formula. The study therefore says
nothing about real crashes. What it can do, because the true probability of every row is known, is measure exactly how
far each model is from the truth (RMSE, MAE), how close it gets to the best AUC anyone could reach, and whether SHAP
gives a feature with no effect (engine_temp) no credit.
"""
import numpy as np
from common import at_threshold, calibration, ci, r, ranking, reliability, roc_points, save, single_row_latency
from fleetguard_ml.paths import ARTIFACTS, SEED
from fleetguard_ml.risk_features import FEATURES, MONOTONE, formula
import lightgbm as lgb
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss, roc_auc_score
from sklearn.model_selection import ParameterSampler, StratifiedKFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

N = 20000


def simulate(n=N, seed=SEED):
    g = np.random.default_rng(seed)
    x = np.column_stack([
        g.uniform(0, 120, n), g.uniform(0.05, 0.40, n), g.uniform(0.10, 0.80, n), g.uniform(0, 50, n), g.uniform(0, 0.6, n),
        g.uniform(0.1, 12, n), g.normal(90, 5, n), g.integers(0, 24, n), g.poisson(2, n)])
    c = {f: i for i, f in enumerate(FEATURES)}
    args = ("speed", "ear", "mar", "steer_rate", "lat_accel", "session_hours", "hour_of_day", "cumulative_strain")
    p = np.clip([formula(*(row[c[a]] for a in args)) for row in x], 0.01, 0.99)
    return x, g.binomial(1, p), np.asarray(p)


def lgbm(monotone=False, **kw):
    mono = {"monotone_constraints": [MONOTONE[f] for f in FEATURES], "monotone_constraints_method": "intermediate"} if monotone else {}
    return lgb.LGBMClassifier(random_state=SEED, deterministic=True, force_row_wise=True, n_jobs=4, verbose=-1, **mono, **kw)


def tune(x, y, monotone, n_iter=16):
    """Random search, five stratified folds of the training data, lowest log loss wins."""
    grid = {"num_leaves": [4, 7, 15, 31], "learning_rate": [0.03, 0.05, 0.08], "n_estimators": [150, 300, 500], "min_child_samples": [20, 60, 150], "reg_lambda": [0, 1, 10], "subsample": [0.8, 1.0], "subsample_freq": [1]}
    folds = list(StratifiedKFold(5, shuffle=True, random_state=SEED).split(x, y))
    best = (np.inf, None, None)
    for params in ParameterSampler(grid, n_iter, random_state=SEED):
        losses = [log_loss(y[b], lgbm(monotone, **params).fit(x[a], y[a]).predict_proba(x[b])[:, 1]) for a, b in folds]
        if np.mean(losses) < best[0]:
            best = (np.mean(losses), params, np.std(losses))
    return best[1], {"cv_log_loss": r(best[0]), "cv_std": r(best[2]), "configs_tried": n_iter}


def main():
    x, y, truth = simulate()
    a, test = train_test_split(np.arange(N), test_size=0.2, stratify=y, random_state=SEED)
    train, val = train_test_split(a, test_size=0.25, stratify=y[a], random_state=SEED)  # 60 / 20 / 20
    free, free_cv = tune(x[train], y[train], False)
    mono, mono_cv = tune(x[train], y[train], True)
    models = {
        "Base rate": DummyClassifier(strategy="prior"),
        "Logistic regression": make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)),
        "Random forest": RandomForestClassifier(300, min_samples_leaf=20, random_state=SEED, n_jobs=4),
        "LightGBM": lgbm(**free),
        "LightGBM, monotone (served)": lgbm(True, **mono),
    }
    rng = np.random.default_rng(SEED)
    boots = [rng.integers(0, len(test), len(test)) for _ in range(1000)]
    rows, probs = [], {}
    for name, m in models.items():
        m.fit(x[train], y[train])
        pv, p = m.predict_proba(x[val])[:, 1], m.predict_proba(x[test])[:, 1]
        probs[name] = p
        ts = np.linspace(0.05, 0.95, 91)
        t = ts[np.argmax([at_threshold(y[val], pv, t)["f1"] for t in ts])]  # threshold chosen on validation, never on test
        rows.append({"model": name, **ranking(y[test], p), "roc_auc_95ci": ci([roc_auc_score(y[test][b], p[b]) for b in boots]) if name != "Base rate" else None,
                     **at_threshold(y[test], p, t), **calibration(y[test], p),
                     "rmse_to_truth": r(np.sqrt(np.mean((p - truth[test]) ** 2))), "mae_to_truth": r(np.mean(np.abs(p - truth[test]))),
                     "latency": single_row_latency(lambda v, m=m: m.predict_proba(v[None]), x[test][:300])})
        print(name, rows[-1]["roc_auc"], rows[-1]["rmse_to_truth"])

    served = models["LightGBM, monotone (served)"]
    ARTIFACTS.mkdir(exist_ok=True)
    served.booster_.save_model(ARTIFACTS / "risk_model.txt")
    booster = served.booster_
    shap = booster.predict(x[test], pred_contrib=True)

    # Checks a safety reviewer would ask for: does closing the eyes ever lower the score?
    base = x[test][:500]
    def violations(m):
        grid = np.linspace(0.05, 0.40, 36)
        curves = np.array([m.predict_proba(np.column_stack([base[:, :1], np.full(len(base), g), base[:, 2:]]))[:, 1] for g in grid])
        return r((np.diff(curves, axis=0) > 1e-6).any(axis=0).mean())

    drop = []
    for i, f in enumerate(FEATURES):
        keep = [j for j in range(len(FEATURES)) if j != i]
        m = lgb.LGBMClassifier(random_state=SEED, deterministic=True, force_row_wise=True, n_jobs=4, verbose=-1, monotone_constraints=[MONOTONE[FEATURES[j]] for j in keep], monotone_constraints_method="intermediate", **mono)
        auc = roc_auc_score(y[test], m.fit(x[train][:, keep], y[train]).predict_proba(x[test][:, keep])[:, 1])
        drop.append({"removed": f, "roc_auc": r(auc), "change": r(auc - rows[-1]["roc_auc"])})
    save("risk_simulation", {
        "data": {"name": "Simulated driver-risk vectors", "real": False, "rows": N, "split": {"train": len(train), "validation": len(val), "test": len(test)}, "positive_rate": r(y.mean())},
        "tuning": {"unconstrained": {**free_cv, "params": free}, "monotone": {**mono_cv, "params": mono}},
        "oracle": {"note": "scores of the true probabilities: the ceiling for any model", **ranking(y[test], truth[test]), **calibration(y[test], truth[test])},
        "models": rows,
        "ablation_drop_one": sorted(drop, key=lambda d: d["change"]),
        "monotonicity": {"note": "share of 500 drivers for whom closing the eyes lowers the score somewhere", "unconstrained": violations(models["LightGBM"]), "monotone": violations(served)},
        "global_shap": sorted([{"feature": f, "mean_abs_shap": r(np.abs(shap[:, i]).mean())} for i, f in enumerate(FEATURES)], key=lambda d: -d["mean_abs_shap"]),
        "roc": {k: roc_points(y[test], v) for k, v in probs.items() if k != "Base rate"},
        "reliability": reliability(y[test], probs["LightGBM, monotone (served)"]),
        "limits": ["Labels come from a formula, not from accidents. Scores describe how well a model recovers that formula.", "Inputs are drawn uniformly and independently, unlike real driving."],
    })


if __name__ == "__main__":
    main()
