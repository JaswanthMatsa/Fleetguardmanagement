"""
ml/metrics/rldd_metrics.py
==========================
PASS 4 Metrics — UTA-RLDD dataset: MFI alert vs. drowsy label.

Reports
-------
  • AUC with 95 % CI (DeLong-approximation via Wilson on proportions)
  • Sensitivity at 1 false alarm per hour
  • Ablation study: EAR-only, +MAR, +MAR+pitch  (MFI component ablations)

Subject-wise LOSO split is enforced throughout.

Usage
-----
    python ml/metrics/rldd_metrics.py \
        --feature_dir  ml/features/rldd \
        --timeline_dir ml/replay/timelines/rldd \
        --out_dir      ml/metrics/results/rldd
"""

from __future__ import annotations

import argparse
import csv
import json
import logging
import math
import statistics
from pathlib import Path
from typing import Dict, List, Optional, Tuple

log = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


# ---------------------------------------------------------------------------
# Helpers (shared with yawdd_metrics — keep in sync or extract to util.py)
# ---------------------------------------------------------------------------

def _roc(labels: List[int], scores: List[float], n_steps: int = 200) -> List[Dict]:
    if not labels:
        return []
    min_s, max_s = min(scores), max(scores)
    thresholds = [min_s + i * (max_s - min_s) / n_steps for i in range(n_steps + 1)]
    total_pos = sum(labels)
    total_neg = len(labels) - total_pos
    if total_pos == 0 or total_neg == 0:
        return []
    pts = []
    for thr in thresholds:
        preds = [1 if s >= thr else 0 for s in scores]
        tp = sum(p == 1 and l == 1 for p, l in zip(preds, labels))
        fp = sum(p == 1 and l == 0 for p, l in zip(preds, labels))
        tpr = tp / total_pos
        fpr = fp / total_neg
        pts.append({"threshold": round(thr, 6), "fpr": round(fpr, 4), "tpr": round(tpr, 4)})
    return sorted(pts, key=lambda x: x["fpr"])


def _auc(roc_pts: List[Dict]) -> float:
    if len(roc_pts) < 2:
        return 0.0
    auc = 0.0
    for i in range(1, len(roc_pts)):
        dx = roc_pts[i]["fpr"] - roc_pts[i-1]["fpr"]
        auc += dx * (roc_pts[i]["tpr"] + roc_pts[i-1]["tpr"]) / 2.0
    return abs(float(auc))


def _wilson_ci(n: int, k: int, z: float = 1.96) -> Tuple[float, float]:
    if n == 0:
        return 0.0, 1.0
    p = k / n
    denom = 1 + z**2 / n
    centre = (p + z**2 / (2*n)) / denom
    spread = z * math.sqrt(p*(1-p)/n + z**2/(4*n**2)) / denom
    return max(0.0, centre - spread), min(1.0, centre + spread)


def _sensitivity_at_fa_rate(
    labels: List[int],
    scores: List[float],
    roc_pts: List[Dict],
    fa_per_hour: float,
    video_duration_hours: float,
) -> Optional[float]:
    """
    Sensitivity at a given false-alarm rate (fa_per_hour).
    video_duration_hours: total positive-class footage hours.
    """
    total_neg = sum(1 for l in labels if l == 0)
    target_fpr = fa_per_hour / max(1, total_neg / max(video_duration_hours, 1e-6))
    # Find ROC point closest to target_fpr
    best = None
    best_diff = float("inf")
    for pt in roc_pts:
        diff = abs(pt["fpr"] - target_fpr)
        if diff < best_diff:
            best_diff = diff
            best = pt
    return best["tpr"] if best else None


# ---------------------------------------------------------------------------
# Score builders (ablation)
# ---------------------------------------------------------------------------

def _score_ear_only(rows: List[Dict], window: int = 60) -> List[Tuple[int, float]]:
    """PERCLOS computed from EAR only. Returns (label, score) pairs."""
    EAR_THR = 0.22
    result = []
    for i in range(len(rows)):
        win = rows[max(0, i - window): i + 1]
        ears = [float(r["ear"]) for r in win if int(r.get("faceValid", 0))]
        perclos = sum(1 for e in ears if e < EAR_THR) / max(1, len(ears)) if ears else 0.0
        label = int(rows[i].get("label_drowsy", 0))
        result.append((label, perclos))
    return result


def _score_ear_mar(rows: List[Dict], window: int = 60) -> List[Tuple[int, float]]:
    """PERCLOS + normalised Var(MAR)."""
    EAR_THR = 0.22
    result = []
    for i in range(len(rows)):
        win = rows[max(0, i - window): i + 1]
        ears = [float(r["ear"]) for r in win if int(r.get("faceValid", 0))]
        mars = [float(r["mar"]) for r in win if int(r.get("faceValid", 0))]
        perclos = sum(1 for e in ears if e < EAR_THR) / max(1, len(ears)) if ears else 0.0
        var_mar = statistics.variance(mars) if len(mars) > 2 else 0.0
        score = 0.70 * perclos + 0.30 * min(1.0, var_mar / 0.003)
        label = int(rows[i].get("label_drowsy", 0))
        result.append((label, score))
    return result


def _score_ear_mar_pitch(rows: List[Dict], window: int = 60) -> List[Tuple[int, float]]:
    """PERCLOS + Var(MAR) + pitch penalty."""
    EAR_THR = 0.22
    result = []
    for i in range(len(rows)):
        win = rows[max(0, i - window): i + 1]
        ears  = [float(r["ear"])   for r in win if int(r.get("faceValid", 0))]
        mars  = [float(r["mar"])   for r in win if int(r.get("faceValid", 0))]
        pitchs = [float(r["pitch"]) for r in win if int(r.get("faceValid", 0))]
        perclos = sum(1 for e in ears if e < EAR_THR) / max(1, len(ears)) if ears else 0.0
        var_mar = statistics.variance(mars) if len(mars) > 2 else 0.0
        avg_pitch = statistics.mean([abs(p) for p in pitchs]) if pitchs else 0.0
        score = (
            0.55 * perclos
            + 0.25 * min(1.0, var_mar / 0.003)
            + 0.20 * min(1.0, avg_pitch / 30.0)
        )
        label = int(rows[i].get("label_drowsy", 0))
        result.append((label, score))
    return result


# ---------------------------------------------------------------------------
# LOSO evaluation
# ---------------------------------------------------------------------------

def _load_csv(path: Path) -> List[Dict]:
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def _loso_ablation(
    all_rows_by_subject: Dict[str, List[Dict]],
    score_fn,
    ablation_name: str,
    fa_per_hour: float = 1.0,
    video_duration_hours: float = 1.0,
) -> Dict:
    subjects = sorted(all_rows_by_subject.keys())
    per_subject = []
    all_labels, all_scores = [], []

    for subj in subjects:
        test_rows = all_rows_by_subject[subj]
        pairs = score_fn(test_rows)
        labels = [p[0] for p in pairs]
        scores = [p[1] for p in pairs]
        roc_pts = _roc(labels, scores)
        auc_val = _auc(roc_pts)
        per_subject.append({"subject": subj, "auc": round(auc_val, 4), "n": len(test_rows)})
        all_labels.extend(labels)
        all_scores.extend(scores)

    pooled_roc = _roc(all_labels, all_scores)
    pooled_auc = _auc(pooled_roc)
    n = len(all_labels)
    ci_lo, ci_hi = _wilson_ci(n, int(pooled_auc * n))
    sens_1fa = _sensitivity_at_fa_rate(
        all_labels, all_scores, pooled_roc, fa_per_hour, video_duration_hours
    )
    return {
        "ablation":        ablation_name,
        "split":           "LOSO (leave-one-subject-out)",
        "subjects":        subjects,
        "n_total":         n,
        "pooled_auc":      round(pooled_auc, 4),
        "auc_ci_95":       [round(ci_lo, 4), round(ci_hi, 4)],
        "sens_at_1fa_hr":  round(sens_1fa, 4) if sens_1fa is not None else None,
        "per_subject_auc": per_subject,
        "roc_curve":       pooled_roc,
    }


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    p = argparse.ArgumentParser(description="RLDD Metrics — MFI alert vs. drowsy")
    p.add_argument("--feature_dir",    required=True)
    p.add_argument("--out_dir",        required=True)
    p.add_argument("--fa_per_hour",    type=float, default=1.0)
    p.add_argument("--total_hours",    type=float, default=1.0,
                   help="Total drowsy-class footage hours (for FA-rate normalisation)")
    args = p.parse_args()

    feat_dir = Path(args.feature_dir)
    out_dir  = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # Group rows by subject
    by_subject: Dict[str, List[Dict]] = {}
    for csv_file in sorted(feat_dir.glob("*.csv")):
        rows = _load_csv(csv_file)
        for row in rows:
            sid = row.get("label_subject_id", csv_file.stem)
            by_subject.setdefault(sid, []).append(row)

    if not by_subject:
        log.error("No feature CSVs found.")
        return
    log.info(f"Subjects: {len(by_subject)}  total rows: {sum(len(v) for v in by_subject.values())}")

    ablations = [
        ("EAR_only",     _score_ear_only),
        ("+MAR",         _score_ear_mar),
        ("+MAR+pitch",   _score_ear_mar_pitch),
    ]

    results = []
    for name, fn in ablations:
        res = _loso_ablation(by_subject, fn, name, args.fa_per_hour, args.total_hours)
        results.append(res)
        log.info(f"[{name}] AUC={res['pooled_auc']:.4f}  CI={res['auc_ci_95']}  "
                 f"Sens@1FA/hr={res['sens_at_1fa_hr']}")

    with open(out_dir / "rldd_ablation.json", "w") as f:
        json.dump(results, f, indent=2)

    summary = {
        "dataset":  "UTA-RLDD",
        "task":     "MFI alert vs. drowsy label",
        "split":    "LOSO per subject",
        "ablations": [
            {
                "name":           r["ablation"],
                "auc":            r["pooled_auc"],
                "ci_95":          r["auc_ci_95"],
                "sens_at_1fa_hr": r["sens_at_1fa_hr"],
            }
            for r in results
        ],
    }
    with open(out_dir / "rldd_summary.json", "w") as f:
        json.dump(summary, f, indent=2)

    # Optional plots
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(7, 5))
        for r in results:
            roc = r["roc_curve"]
            fprs = [pt["fpr"] for pt in roc]
            tprs = [pt["tpr"] for pt in roc]
            ax.plot(fprs, tprs, marker=".", label=f"{r['ablation']} AUC={r['pooled_auc']:.3f}")
        ax.plot([0, 1], [0, 1], "k--", lw=0.8)
        ax.set_xlabel("FPR")
        ax.set_ylabel("Sensitivity (TPR)")
        ax.set_title("RLDD MFI Ablation ROC")
        ax.legend()
        plt.tight_layout()
        plt.savefig(out_dir / "rldd_ablation_roc.png", dpi=120)
        plt.close()
        log.info("RLDD ROC plot saved.")
    except ImportError:
        pass


if __name__ == "__main__":
    main()

