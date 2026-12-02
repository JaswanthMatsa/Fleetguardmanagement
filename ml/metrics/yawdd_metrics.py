"""
ml/metrics/yawdd_metrics.py
============================
PASS 4 Metrics — YawDD dataset:  Yawn vs. Speech filter.

Computes ROC over Var(MAR) threshold range [0.0005, 0.01] plus a second
discriminating feature (eye-aperture decrease during the event OR pitch change).

Subject-wise split is enforced: all metrics are per-subject-held-out.

Usage
-----
    python ml/metrics/yawdd_metrics.py \
        --feature_dir  ml/features/yawdd \
        --out_dir      ml/metrics/results/yawdd

Output
------
    yawdd_roc_var_mar.json        — ROC table over Var(MAR) thresholds
    yawdd_roc_ear_delta.json      — ROC over eye-aperture-decrease feature
    yawdd_roc_pitch_delta.json    — ROC over pitch-change feature
    yawdd_summary.json            — per-subject AUC + confidence intervals
    yawdd_roc_<feat>.png          — ROC curve plots (if matplotlib available)
"""

from __future__ import annotations

import csv
import json
import logging
import math
import statistics
from pathlib import Path
from typing import Dict, List, Optional, Tuple
import argparse
import numpy as np

log = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def _load_csv(path: Path) -> List[Dict]:
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def _window_features(rows: List[Dict], window: int = 30) -> List[Dict]:
    """
    Compute rolling Var(MAR), ear_delta, pitch_delta over a sliding window.
    Returns list of event-level feature dicts (one per window step).
    """
    events = []
    for i in range(len(rows)):
        win = rows[max(0, i - window): i + 1]
        mars  = [float(r["mar"])   for r in win if int(r.get("faceValid", 0))]
        ears  = [float(r["ear"])   for r in win if int(r.get("faceValid", 0))]
        pitch = [float(r["pitch"]) for r in win if int(r.get("faceValid", 0))]

        var_mar    = statistics.variance(mars)   if len(mars) > 2 else 0.0
        ear_delta  = (max(ears) - min(ears))     if len(ears) > 2 else 0.0
        pitch_delta = abs(max(pitch) - min(pitch)) if len(pitch) > 2 else 0.0

        label_yawn    = int(rows[i].get("label_yawn", 0))
        label_talking = int(rows[i].get("label_talking", 0))
        # Binary: yawn=1, talking=0 (ignore normal rows for this ROC)
        if label_yawn == 0 and label_talking == 0:
            continue   # normal frame — skip for yawn-vs-speech ROC

        events.append({
            "label":       label_yawn,     # 1=yawn, 0=talking
            "var_mar":     var_mar,
            "ear_delta":   ear_delta,
            "pitch_delta": pitch_delta,
            "subject":     rows[i].get("label_subject_id", "?"),
        })
    return events


# ---------------------------------------------------------------------------
# ROC computation (no sklearn dependency)
# ---------------------------------------------------------------------------

def _roc(labels: List[int], scores: List[float], thresholds: List[float], positive_when_low: bool = False) -> List[Dict]:
    """Returns list of {threshold, fpr, tpr, ppv} at each threshold."""
    pts = []
    total_pos = sum(labels)
    total_neg = len(labels) - total_pos
    if total_pos == 0 or total_neg == 0:
        return pts
    for thr in thresholds:
        preds = [1 if (s <= thr if positive_when_low else s >= thr) else 0 for s in scores]
        tp = sum(p == 1 and l == 1 for p, l in zip(preds, labels))
        fp = sum(p == 1 and l == 0 for p, l in zip(preds, labels))
        fn = sum(p == 0 and l == 1 for p, l in zip(preds, labels))
        tn = sum(p == 0 and l == 0 for p, l in zip(preds, labels))
        tpr = tp / total_pos if total_pos else 0.0
        fpr = fp / total_neg if total_neg else 0.0
        ppv = tp / (tp + fp) if (tp + fp) else 0.0
        pts.append({"threshold": thr, "fpr": round(fpr, 4), "tpr": round(tpr, 4), "ppv": round(ppv, 4)})
    return sorted(pts, key=lambda x: x["fpr"])


def _auc(roc_pts: List[Dict]) -> float:
    """Trapezoidal AUC."""
    if len(roc_pts) < 2:
        return 0.0
    auc = 0.0
    for i in range(1, len(roc_pts)):
        dx = roc_pts[i]["fpr"] - roc_pts[i-1]["fpr"]
        auc += dx * (roc_pts[i]["tpr"] + roc_pts[i-1]["tpr"]) / 2.0
    return abs(float(auc))


def _wilson_ci(n: int, k: int, z: float = 1.96) -> Tuple[float, float]:
    """Wilson score 95 % CI for proportion k/n."""
    if n == 0:
        return 0.0, 1.0
    p = k / n
    denom = 1 + z**2 / n
    centre = (p + z**2 / (2*n)) / denom
    spread = z * math.sqrt(p*(1-p)/n + z**2/(4*n**2)) / denom
    return max(0.0, centre - spread), min(1.0, centre + spread)


# ---------------------------------------------------------------------------
# Subject-wise leave-one-out
# ---------------------------------------------------------------------------

def _loso(events: List[Dict], score_key: str, thresholds: List[float], positive_when_low: bool = False):
    """Leave-One-Subject-Out ROC."""
    subjects = sorted(set(e["subject"] for e in events))
    per_subject_auc = []

    all_labels, all_scores = [], []
    for subj in subjects:
        test_ev = [e for e in events if e["subject"] == subj]
        labels  = [e["label"]        for e in test_ev]
        scores  = [e[score_key]      for e in test_ev]
        roc_pts = _roc(labels, scores, thresholds, positive_when_low)
        auc_val = _auc(roc_pts) if roc_pts else None
        per_subject_auc.append({"subject": subj, "auc": round(auc_val, 4) if auc_val is not None else None, "n": len(test_ev)})
        all_labels.extend(labels)
        all_scores.extend(scores)

    pooled_roc = _roc(all_labels, all_scores, thresholds, positive_when_low)
    pooled_auc = _auc(pooled_roc)
    n_total = len(all_labels)
    n_pos = sum(all_labels)
    # Subject-level intervals avoid treating correlated frames as independent samples.
    subject_aucs = [x["auc"] for x in per_subject_auc if x["auc"] is not None]
    ci_lo, ci_hi = (float(np.quantile(subject_aucs, .025)), float(np.quantile(subject_aucs, .975))) if subject_aucs else (None, None)
    return {
        "feature":         score_key,
        "split":           "LOSO (leave-one-subject-out)",
        "subjects":        subjects,
        "n_total":         n_total,
        "n_yawn":          n_pos,
        "n_talking":       n_total - n_pos,
        "pooled_auc":      round(pooled_auc, 4),
        "auc_ci_95_subject_level": [round(ci_lo, 4), round(ci_hi, 4)] if ci_lo is not None else None,
        "per_subject_auc": per_subject_auc,
        "roc_curve":       pooled_roc,
    }


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    p = argparse.ArgumentParser(description="YawDD Metrics — Yawn vs Speech filter")
    p.add_argument("--feature_dir", required=True, help="Dir of per-video CSVs from extract_features.py")
    p.add_argument("--out_dir",     required=True)
    p.add_argument("--window",      type=int, default=30, help="Rolling window (frames) for feature aggregation")
    args = p.parse_args()

    feat_dir = Path(args.feature_dir)
    out_dir  = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # Load all events across all videos
    all_events: List[Dict] = []
    for csv_file in sorted(feat_dir.glob("*.csv")):
        rows = _load_csv(csv_file)
        events = _window_features(rows, window=args.window)
        all_events.extend(events)

    if not all_events:
        log.error("No yawn/talking events found. Check --feature_dir and label columns.")
        return

    log.info(f"Total yawn-vs-talking events: {len(all_events)}  "
             f"(yawn={sum(e['label'] for e in all_events)}, "
             f"talking={sum(1-e['label'] for e in all_events)})")

    # --- ROC over Var(MAR) range 0.0005–0.01 ---
    var_mar_thresholds = [round(0.0005 + i * 0.0001, 5) for i in range(97)]  # 0.0005..0.01
    # The filter hypothesis is sustained low mouth variance for yawns; speech has higher variance.
    result_var_mar = _loso(all_events, "var_mar", var_mar_thresholds, positive_when_low=True)
    with open(out_dir / "yawdd_roc_var_mar.json", "w") as f:
        json.dump(result_var_mar, f, indent=2)
    log.info(f"Var(MAR) ROC AUC={result_var_mar['pooled_auc']:.4f}  CI={result_var_mar['auc_ci_95']}")

    # --- ROC over eye-aperture decrease (ear_delta) ---
    ear_thresholds = [round(0.01 + i * 0.005, 3) for i in range(40)]
    result_ear = _loso(all_events, "ear_delta", ear_thresholds)
    with open(out_dir / "yawdd_roc_ear_delta.json", "w") as f:
        json.dump(result_ear, f, indent=2)
    log.info(f"EAR-delta ROC AUC={result_ear['pooled_auc']:.4f}  CI={result_ear['auc_ci_95']}")

    # --- ROC over pitch change ---
    pitch_thresholds = [round(1.0 + i * 0.5, 1) for i in range(40)]
    result_pitch = _loso(all_events, "pitch_delta", pitch_thresholds)
    with open(out_dir / "yawdd_roc_pitch_delta.json", "w") as f:
        json.dump(result_pitch, f, indent=2)
    log.info(f"Pitch-delta ROC AUC={result_pitch['pooled_auc']:.4f}  CI={result_pitch['auc_ci_95']}")

    # --- Summary ---
    summary = {
        "dataset": "YawDD",
        "task":    "yawn vs. speech discrimination",
        "split":   "LOSO per subject",
        "features": {
            "var_mar":     {"auc": result_var_mar["pooled_auc"], "ci_95": result_var_mar["auc_ci_95"]},
            "ear_delta":   {"auc": result_ear["pooled_auc"],    "ci_95": result_ear["auc_ci_95"]},
            "pitch_delta": {"auc": result_pitch["pooled_auc"],  "ci_95": result_pitch["auc_ci_95"]},
        },
        "n_yawn":    result_var_mar["n_yawn"],
        "n_talking": result_var_mar["n_talking"],
    }
    with open(out_dir / "yawdd_summary.json", "w") as f:
        json.dump(summary, f, indent=2)

    # --- Optional plots ---
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        for key, result in [("var_mar", result_var_mar), ("ear_delta", result_ear), ("pitch_delta", result_pitch)]:
            roc = result["roc_curve"]
            fprs = [r["fpr"] for r in roc]
            tprs = [r["tpr"] for r in roc]
            fig, ax = plt.subplots(figsize=(6, 5))
            ax.plot(fprs, tprs, marker=".", label=f"AUC={result['pooled_auc']:.3f}")
            ax.plot([0, 1], [0, 1], "k--", lw=0.8)
            ax.set_xlabel("FPR (False Positive Rate)")
            ax.set_ylabel("TPR (Sensitivity)")
            ax.set_title(f"YawDD Yawn-vs-Speech ROC — {key}")
            ax.legend()
            plt.tight_layout()
            plt.savefig(out_dir / f"yawdd_roc_{key}.png", dpi=120)
            plt.close()
        log.info("ROC plots saved.")
    except ImportError:
        log.info("matplotlib not installed — skipping plots.")


if __name__ == "__main__":
    main()

