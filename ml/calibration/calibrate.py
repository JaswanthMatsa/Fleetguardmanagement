"""Subject-wise, training-fold-only calibration; never touches the risk service.

Input is feature CSVs (per video) with label_subject_id and the labels emitted by
the dataset adapters. Results are estimates for research review, not runtime policy
changes. Use --write-policy to save fold provenance and the median training-fold
parameters into policy_config.json.
"""
from __future__ import annotations

import argparse
import csv
import json
import statistics
from collections import deque
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def read_rows(folder: Path) -> list[dict[str, Any]]:
    rows = []
    for file in sorted(folder.glob("*.csv")):
        with file.open(newline="", encoding="utf-8-sig") as stream:
            for row in csv.DictReader(stream):
                row["_video"] = file.stem
                rows.append(row)
    return rows


def num(row: dict, key: str, fallback: float = 0.0) -> float:
    try:
        value = float(row.get(key, fallback))
        return value if np.isfinite(value) else fallback
    except (TypeError, ValueError):
        return fallback


def auc_or_none(y: list[int], score: np.ndarray) -> float | None:
    return float(roc_auc_score(y, score)) if len(set(y)) == 2 else None


def youden_threshold(y: np.ndarray, x: np.ndarray) -> float | None:
    if len(set(y.tolist())) < 2 or not len(x) or float(np.ptp(x)) < 1e-12:
        return None
    candidates = np.unique(np.quantile(x, np.linspace(0, 1, min(101, max(3, len(x))))))
    best = (float("-inf"), None)
    for threshold in candidates:
        pred = x >= threshold
        tpr = float(np.mean(pred[y == 1]))
        fpr = float(np.mean(pred[y == 0]))
        if tpr - fpr > best[0]:
            best = (tpr - fpr, float(threshold))
    return best[1]


def features(rows: list[dict], target_key: str) -> tuple[np.ndarray, list[int], list[str], list[int]]:
    # Compute real 60-second rolling features per video, keeping original row ids
    # aligned for fitting thresholds on training subjects only.
    grouped: dict[str, list[tuple[int, dict]]] = {}
    for i, row in enumerate(rows):
        grouped.setdefault(str(row.get("_video", i)), []).append((i, row))
    X, y, subjects, row_ids = [], [], [], []
    for video_rows in grouped.values():
        window: deque[tuple[float, float, float, float]] = deque()
        for row_id, row in sorted(video_rows, key=lambda item: num(item[1], "timestampMs")):
            ts = num(row, "timestampMs")
            valid = str(row.get("faceValid", "0")) in ("1", "true", "True")
            ear, mar, pitch = num(row, "ear"), num(row, "mar"), num(row, "pitch")
            if valid:
                window.append((ts, float(ear < 0.22), mar, pitch))
            while window and ts - window[0][0] > 60_000:
                window.popleft()
            if not valid or not window:
                continue
            perclos = float(np.mean([v[1] for v in window]))
            mar_values = [v[2] for v in window]
            var_mar = float(np.var(mar_values)) if len(mar_values) > 1 else 0.0
            avg_abs_pitch = float(np.mean([abs(v[3]) for v in window]))
            X.append([perclos, float(mar >= 0.60), mar, var_mar,
                      min(1.0, avg_abs_pitch / 30.0), max(0.0, 1.0 - ear)])
            y.append(int(num(row, target_key)))
            subjects.append(str(row.get("label_subject_id", row.get("_video", "unknown"))))
            row_ids.append(row_id)
    return np.asarray(X, dtype=float), y, subjects, row_ids


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--feature_dir", required=True, type=Path)
    parser.add_argument("--dataset", choices=("YawDD", "UTA-RLDD", "DMD", "user-fixture"), required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--timeline_dir", type=Path, help="REAL_REPLAY timelines for fitting forecast confidence gate")
    parser.add_argument("--write-policy", action="store_true")
    args = parser.parse_args()
    rows = read_rows(args.feature_dir)
    if args.timeline_dir:
        confidence = {}
        for file in args.timeline_dir.glob("*_timeline.json"):
            for record in json.loads(file.read_text(encoding="utf-8")):
                confidence[(str(record.get("videoId", file.stem.removesuffix("_timeline"))), round(float(record.get("ts_ms", 0)), 1))] = float(record.get("forecast_confidence", 0))
        for row in rows:
            row["_forecast_confidence"] = confidence.get((row["_video"], round(num(row, "timestampMs"), 1)), 0.0)
    target_key = {"YawDD": "label_yawn", "UTA-RLDD": "label_drowsy", "DMD": "label_microsleep", "user-fixture": "label_custom"}[args.dataset]
    X, y, subjects, row_ids = features(rows, target_key)
    unique = sorted(set(subjects))
    if len(unique) < 3:
        raise SystemExit("Need at least 3 distinct subjects for held-out subject evaluation; no calibration was written.")
    yv = np.asarray(y, dtype=int)
    sv = np.asarray(subjects)
    folds, train_values = [], {"perclos_cutoff": [], "mar_threshold": [], "var_mar_threshold": [], "forecast_confidence_gate": []}
    for heldout in unique:
        train, test = sv != heldout, sv == heldout
        if len(set(yv[train].tolist())) < 2 or len(set(yv[test].tolist())) < 2:
            folds.append({"heldout_subject": heldout, "status": "skipped_single_class"})
            continue
        def fit_elastic(indices: list[int]):
            estimator = make_pipeline(StandardScaler(), LogisticRegression(
                solver="saga", penalty="elasticnet", l1_ratio=0.25, C=0.5,
                class_weight="balanced", max_iter=3000, random_state=17,
            ))
            estimator.fit(X[train][:, indices], yv[train])
            return estimator, estimator.predict_proba(X[test][:, indices])[:, 1]
        mfi_model, mfi_pred = fit_elastic([0, 1, 4])  # PERCLOS, yawn-event fraction, pitch
        chi_model, chi_pred = fit_elastic([5, 2, 4])  # eye strain, MAR, pitch proxy
        # Fit operating thresholds only on training subjects.
        train_ix = np.where(train)[0]
        perclos = X[train_ix, 0]
        mar_values = X[train_ix, 2]
        var_values = X[train_ix, 3]
        forecast_conf = np.asarray([num(rows[row_ids[i]], "_forecast_confidence", num(rows[row_ids[i]], "forecastConfidence", num(rows[row_ids[i]], "forecast_confidence"))) for i in train_ix])
        train_y = yv[train]
        t = {
            "perclos_cutoff": youden_threshold(train_y, perclos),
            "mar_threshold": youden_threshold(train_y, mar_values),
            "var_mar_threshold": youden_threshold(train_y, var_values),
            "forecast_confidence_gate": youden_threshold(train_y, forecast_conf),
        }
        for key, value in t.items():
            if value is not None:
                train_values[key].append(value)
        folds.append({
            "heldout_subject": heldout,
            "n_train": int(train.sum()), "n_test": int(test.sum()),
            "heldout_mfi_auc": auc_or_none(yv[test].tolist(), mfi_pred),
            "heldout_chi_auc": auc_or_none(yv[test].tolist(), chi_pred),
            "train_fitted_thresholds": t,
            "mfi_elastic_net_coefficients_standardized": mfi_model[-1].coef_[0].tolist(),
            "mfi_intercept": float(mfi_model[-1].intercept_[0]),
            "chi_elastic_net_coefficients_standardized": chi_model[-1].coef_[0].tolist(),
            "chi_intercept": float(chi_model[-1].intercept_[0]),
            "hand_set_mfi_auc": auc_or_none(yv[test].tolist(),
                0.4 * np.minimum(1.0, X[test, 0] / 0.15) + 0.4 * X[test, 1] + 0.2 * X[test, 4]),
            "hand_set_chi_strain_auc": auc_or_none(yv[test].tolist(), 0.4 * X[test, 5] + 0.2 * X[test, 2]),
        })
    valid = [f for f in folds if f.get("status") != "skipped_single_class"]
    fold_aucs = [f["heldout_mfi_auc"] for f in valid if f.get("heldout_mfi_auc") is not None]
    chi_fold_aucs = [f["heldout_chi_auc"] for f in valid if f.get("heldout_chi_auc") is not None]
    rng = np.random.default_rng(17)
    bootstrap = [float(np.mean(rng.choice(fold_aucs, size=len(fold_aucs), replace=True))) for _ in range(2000)] if fold_aucs else []
    learned_weights = {
        "mfi_elastic_net_standardized": np.median([f["mfi_elastic_net_coefficients_standardized"] for f in valid], axis=0).tolist() if valid else [],
        "chi_elastic_net_standardized": np.median([f["chi_elastic_net_coefficients_standardized"] for f in valid], axis=0).tolist() if valid else [],
        "feature_order_mfi": ["perclos_60s", "mar_open_fraction_60s", "pitch_abs_norm_60s"],
        "feature_order_chi_proxy": ["eye_strain_60s", "mar", "pitch_abs_norm_60s"],
        "note": "Standardized research coefficients; kinematic inputs are absent, so CH_I is a face-only proxy and not the production CH_I equation.",
    }
    summary = {
        "dataset": args.dataset, "target_label": target_key, "split": "leave-one-subject-out; all rows from held-out subject excluded from fitting",
        "subjects": unique, "folds": folds,
        "mean_heldout_auc": statistics.mean(fold_aucs) if fold_aucs else None,
        "mean_heldout_chi_auc": statistics.mean(chi_fold_aucs) if chi_fold_aucs else None,
        "mean_heldout_auc_ci_95_subject_bootstrap": [float(np.quantile(bootstrap, .025)), float(np.quantile(bootstrap, .975))] if bootstrap else None,
        "confidence_intervals": "Percentile bootstrap over held-out subject folds; interpret cautiously for small subject counts.",
        "policy_values_median_training_folds": {k: statistics.median(v) for k, v in train_values.items() if v},
        "learned_weights": learned_weights,
        "hand_set_comparison": {
            "mfi_mean_auc": statistics.mean([f["hand_set_mfi_auc"] for f in valid if f.get("hand_set_mfi_auc") is not None]) if any(f.get("hand_set_mfi_auc") is not None for f in valid) else None,
            "chi_strain_mean_auc": statistics.mean([f["hand_set_chi_strain_auc"] for f in valid if f.get("hand_set_chi_strain_auc") is not None]) if any(f.get("hand_set_chi_strain_auc") is not None for f in valid) else None,
        },
        "risk_microservice": "unchanged; no synthetic risk labels used",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    if args.write_policy:
        policy_path = Path(__file__).with_name("policy_config.json")
        config = json.loads(policy_path.read_text(encoding="utf-8"))
        config["research_calibration"] = {
            "provenance": {"dataset": args.dataset, "folds": "LOSO", "date": date.today().isoformat(), "metrics_file": str(args.out)},
            "training_fold_median_values": summary["policy_values_median_training_folds"],
            "learned_weights": learned_weights,
            "heldout_mean_auc": summary["mean_heldout_auc"],
            "heldout_mean_chi_auc": summary["mean_heldout_chi_auc"],
            "runtime_applied": False,
        }
        # Preserve the safety invariant even when fitting succeeds.
        config.setdefault("engine_invariants", {})["ch_i_reactive_threshold"] = 0.30
        policy_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
