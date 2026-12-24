"""
Train and evaluate a drowsiness model on real, labelled footage.

Input is the per-video CSVs written by ml/extract_features.py. Each video is cut into
fixed windows; whole subjects are held out in every fold, so nobody is in both train and test.

    python ml/src/train_real.py --feature_dir ml/features/rldd --label label_drowsy

Writes models/drowsiness_model.pkl and models/drowsiness_report.json. The live risk service does
not load this model by itself: review the report first.
"""
import argparse
import glob
import json
import os

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold

MODEL_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")
CLOSED_EAR = 0.22
MIN_VALID = 0.5  # skip windows where the face is missing for more than half the frames


def window_features(w: pd.DataFrame) -> dict:
    return {
        "ear_mean": w.ear.mean(), "ear_std": w.ear.std(ddof=0), "ear_p10": w.ear.quantile(0.1),
        "perclos": (w.ear < CLOSED_EAR).mean(),
        "mar_mean": w.mar.mean(), "mar_std": w.mar.std(ddof=0), "mar_p90": w.mar.quantile(0.9),
        "pitch_mean": w.pitch.mean(), "pitch_std": w.pitch.std(ddof=0), "yaw_std": w.yaw.std(ddof=0),
        "blink_max_ms": w.blinkDurationMs.max(),
    }


def load_windows(feature_dir: str, label: str, seconds: float) -> pd.DataFrame:
    rows = []
    paths = sorted(glob.glob(os.path.join(feature_dir, "**", "*.csv"), recursive=True))
    for path in paths:
        df = pd.read_csv(path)
        missing = {label, "label_subject_id"} - set(df.columns)
        if missing:
            raise SystemExit(f"{path} has no column {', '.join(sorted(missing))}")
        if len(df) == 0:
            continue
        valid = df.faceValid.astype(str).str.lower().isin(["1", "1.0", "true"])
        bucket = ((df.timestampMs - df.timestampMs.iloc[0]) // (seconds * 1000)).astype(int)
        for _, idx in df.groupby(bucket).groups.items():
            ok = df.loc[idx][valid.loc[idx]].dropna(subset=["ear", "mar", "pitch", "yaw"])
            if len(ok) < 10 or len(ok) / len(idx) < MIN_VALID:
                continue
            rows.append({**window_features(ok), "y": int(df.loc[idx, label].max()), "subject": str(df.label_subject_id.iloc[0]), "video": path})
    if not rows:
        raise SystemExit(f"No usable windows in {len(paths)} CSV files under {feature_dir}")
    return pd.DataFrame(rows).fillna(0.0)


def make_model():
    return GradientBoostingClassifier(n_estimators=120, learning_rate=0.06, max_depth=3, subsample=0.8, random_state=42)


def subject_bootstrap_ci(d: pd.DataFrame, n: int = 1000):
    """Resample people, not windows: windows from one person are not independent."""
    rng = np.random.default_rng(42)
    groups = [g for _, g in d.groupby("subject")]
    aucs = []
    for _ in range(n):
        s = pd.concat([groups[i] for i in rng.integers(0, len(groups), len(groups))])
        if s.y.nunique() == 2:
            aucs.append(roc_auc_score(s.y, s.p))
    return [round(float(v), 3) for v in np.percentile(aucs, [2.5, 97.5])]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--feature_dir", required=True)
    ap.add_argument("--label", default="label_drowsy", help="label_drowsy (RLDD), label_yawn (YawDD), label_microsleep (DMD)")
    ap.add_argument("--window", type=float, default=10.0, help="seconds")
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--out_dir", default=MODEL_DIR)
    args = ap.parse_args()

    d = load_windows(args.feature_dir, args.label, args.window)
    features = [c for c in d.columns if c not in ("y", "subject", "video")]
    subjects = d.subject.nunique()
    if subjects < 3 or d.y.nunique() < 2:
        raise SystemExit(f"Need at least 3 subjects and both classes; found {subjects} subjects, labels {sorted(d.y.unique())}")

    d["p"] = np.nan
    folds = []
    for train, test in GroupKFold(min(args.folds, subjects)).split(d, d.y, d.subject):
        tr, te = d.iloc[train], d.iloc[test]
        if tr.y.nunique() < 2:
            raise SystemExit("A fold has only one class to train on; add subjects or use fewer folds")
        p = make_model().fit(tr[features], tr.y).predict_proba(te[features])[:, 1]
        d.loc[d.index[test], "p"] = p
        folds.append(round(float(roc_auc_score(te.y, p)), 3) if te.y.nunique() == 2 else None)

    pred = d.p >= 0.5
    report = {
        "label": args.label, "window_seconds": args.window, "subjects": subjects, "videos": int(d.video.nunique()), "windows": len(d),
        "positive_rate": round(float(d.y.mean()), 3),
        "split": "subject held out",
        "auc": round(float(roc_auc_score(d.y, d.p)), 3), "auc_95ci": subject_bootstrap_ci(d), "auc_per_fold": folds,
        "sensitivity": round(float(pred[d.y == 1].mean()), 3), "specificity": round(float((~pred)[d.y == 0].mean()), 3),
    }
    final = make_model().fit(d[features], d.y)
    report["importance"] = dict(sorted(((f, round(float(v), 3)) for f, v in zip(features, final.feature_importances_)), key=lambda x: -x[1]))

    os.makedirs(args.out_dir, exist_ok=True)
    joblib.dump({"model": final, "feature_names": features, "window_seconds": args.window, "report": report}, os.path.join(args.out_dir, "drowsiness_model.pkl"))
    with open(os.path.join(args.out_dir, "drowsiness_report.json"), "w") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
