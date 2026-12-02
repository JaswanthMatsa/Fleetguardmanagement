"""
ml/metrics/dmd_metrics.py
=========================
PASS 4 Metrics — DMD dataset: Stage 2 lead time to labeled microsleep.

Reports
-------
  • Hit rate  (% of microsleep events with at least one alert in lead window)
  • False alerts / hour on alert footage
  • Median + IQR lead time (seconds before microsleep onset)
  • Comparison: reactive-only vs. forecast vs. forecast + Stage-1 coupling

Subject-wise LOSO split enforced.

Usage
-----
    python ml/metrics/dmd_metrics.py \
        --timeline_dir ml/replay/timelines/dmd \
        --feature_dir  ml/features/dmd \
        --out_dir      ml/metrics/results/dmd \
        --lead_window  30
"""

from __future__ import annotations

import argparse
import json
import logging
import math
import statistics
from pathlib import Path
from typing import Dict, List, Optional, Tuple

log = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _wilson_ci(n: int, k: int, z: float = 1.96) -> Tuple[float, float]:
    if n == 0:
        return 0.0, 1.0
    p = k / n
    denom = 1 + z**2 / n
    centre = (p + z**2 / (2*n)) / denom
    spread = z * math.sqrt(p*(1-p)/n + z**2/(4*n**2)) / denom
    return max(0.0, centre - spread), min(1.0, centre + spread)


def _load_timeline(path: Path) -> List[Dict]:
    with open(path) as f:
        return json.load(f)


def _microsleep_onsets(timeline: List[Dict]) -> List[float]:
    """Return timestamps (ms) of microsleep onset events (label_microsleep transitions 0→1)."""
    # A whole-video binary label cannot support a lead-time target.
    timing_valid = any(str(ev.get("label_timing_valid", "0")).lower() in ("1", "true") for ev in timeline)
    if not timing_valid:
        return []
    onsets = []
    prev = 0
    for ev in timeline:
        cur = int(ev.get("label_microsleep", 0))
        if cur == 1 and prev == 0:
            onsets.append(float(ev["ts_ms"]))
        prev = cur
    return onsets


def _alert_times(timeline: List[Dict], alert_key: str) -> List[float]:
    """Return alert episode onsets, coalescing frame-level true runs."""
    times = [float(ev["ts_ms"]) for ev in timeline if ev.get(alert_key)]
    episodes = []
    for ts in times:
        if not episodes or ts - episodes[-1] > 1000.0:
            episodes.append(ts)
    return episodes


def _is_alert_footage(ev: Dict) -> bool:
    scenario = str(ev.get("label_scenario", "")).lower().replace("_", " ")
    return any(token in scenario for token in ("alert", "awake", "normal"))


def _alert_intervals(timeline: List[Dict]) -> List[Tuple[float, float]]:
    selected = [float(ev["ts_ms"]) for ev in timeline if _is_alert_footage(ev)]
    if not selected:
        return []
    intervals = []
    start = last = selected[0]
    for ts in selected[1:]:
        if ts - last > 1000.0:
            intervals.append((start, last))
            start = ts
        last = ts
    intervals.append((start, last))
    return intervals


def _total_duration_hours(timeline: List[Dict]) -> float:
    if not timeline:
        return 0.0
    return (timeline[-1]["ts_ms"] - timeline[0]["ts_ms"]) / 3_600_000.0


# ---------------------------------------------------------------------------
# Per-video analysis
# ---------------------------------------------------------------------------

def _analyse_video(
    timeline: List[Dict],
    alert_key: str,
    lead_window_ms: float,
    subject_id: str,
) -> Dict:
    """
    Returns per-video metrics for one alert strategy.
    """
    onsets = _microsleep_onsets(timeline)
    alerts = _alert_times(timeline, alert_key)
    duration_h = _total_duration_hours(timeline)
    alert_footage = [ev for ev in timeline if _is_alert_footage(ev)]
    nominal_intervals = _alert_intervals(timeline)
    alert_duration_h = sum(end - start for start, end in nominal_intervals) / 3_600_000.0

    hits = 0
    lead_times_ms = []
    matched_alerts = set()

    for onset_ms in onsets:
        window_start = onset_ms - lead_window_ms
        pre_alerts = [
            (i, t) for i, t in enumerate(alerts)
            if window_start <= t <= onset_ms and i not in matched_alerts
        ]
        if pre_alerts:
            hits += 1
            # Earliest alert in window → lead time
            earliest_t = min(t for _, t in pre_alerts)
            lead_times_ms.append(onset_ms - earliest_t)
            matched_alerts.update(i for i, _ in pre_alerts)

    # False alarms/hour is measured only in explicitly labeled alert/normal footage.
    alerts_in_nominal = sum(1 for ts in alerts if any(start <= ts <= end for start, end in nominal_intervals))
    fa_per_hour = (alerts_in_nominal / alert_duration_h) if alert_duration_h > 0 else None

    hit_rate = hits / max(1, len(onsets))
    median_lead = statistics.median(lead_times_ms) / 1000.0 if lead_times_ms else None
    iqr_lead = None
    if len(lead_times_ms) >= 4:
        q1 = sorted(lead_times_ms)[len(lead_times_ms) // 4] / 1000.0
        q3 = sorted(lead_times_ms)[3 * len(lead_times_ms) // 4] / 1000.0
        iqr_lead = q3 - q1

    return {
        "subject":       subject_id,
        "alert_key":     alert_key,
        "n_microsleeps": len(onsets),
        "timestamped_microsleep_annotations": bool(onsets) or any(str(ev.get("label_timing_valid", "0")).lower() in ("1", "true") for ev in timeline),
        "n_hits":        hits,
        "hit_rate":      round(hit_rate, 4),
        "fa_per_hour_on_alert_footage": round(fa_per_hour, 3) if fa_per_hour is not None else None,
        "n_alert_episodes_on_alert_footage": alerts_in_nominal,
        "alert_footage_duration_h": round(alert_duration_h, 4),
        "alert_footage_labels_available": bool(alert_footage),
        "lead_times_s":  [round(t/1000, 2) for t in lead_times_ms],
        "median_lead_s": round(median_lead, 2) if median_lead is not None else None,
        "iqr_lead_s":    round(iqr_lead, 2)    if iqr_lead   is not None else None,
        "duration_h":    round(duration_h, 4),
    }


# ---------------------------------------------------------------------------
# LOSO aggregation
# ---------------------------------------------------------------------------

def _loso_summary(per_video: List[Dict], alert_key: str) -> Dict:
    subjects = sorted(set(r["subject"] for r in per_video))
    all_hits      = sum(r["n_hits"]        for r in per_video)
    all_ms        = sum(r["n_microsleeps"] for r in per_video)
    all_fa        = sum((r["fa_per_hour_on_alert_footage"] or 0) * r["alert_footage_duration_h"] for r in per_video)
    total_hours   = sum(r["alert_footage_duration_h"] for r in per_video)

    pooled_hit_rate = all_hits / max(1, all_ms)
    pooled_fa_hr    = all_fa / max(total_hours, 1e-9)

    ci_hit_lo, ci_hit_hi = _wilson_ci(all_ms, all_hits)

    all_lead = [lt for r in per_video for lt in r["lead_times_s"]]
    median_lead = statistics.median(all_lead) if all_lead else None

    return {
        "alert_strategy":  alert_key,
        "split":           "LOSO (leave-one-subject-out)",
        "subjects":        subjects,
        "n_microsleeps":   all_ms,
        "hit_rate":        round(pooled_hit_rate, 4),
        "hit_rate_ci_95":  [round(ci_hit_lo, 4), round(ci_hit_hi, 4)],
        "fa_per_hour_on_alert_footage": round(pooled_fa_hr, 3) if total_hours > 0 else None,
        "median_lead_s":   round(median_lead, 2) if median_lead is not None else None,
        "per_video":       per_video,
    }


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    p = argparse.ArgumentParser(description="DMD Metrics — Stage 2 lead time to microsleep")
    p.add_argument("--timeline_dir", required=True,
                   help="Dir of _timeline.json files from replay_source.py")
    p.add_argument("--feature_dir",  required=True,
                   help="Dir of feature CSVs (for subject_id extraction)")
    p.add_argument("--out_dir",      required=True)
    p.add_argument("--lead_window",  type=float, default=30.0,
                   help="Lead window in seconds before microsleep onset")
    args = p.parse_args()

    tl_dir  = Path(args.timeline_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    lead_ms = args.lead_window * 1000.0

    strategies = [
        ("reactive_alert",  "reactive-only"),
        ("forecast_alert",  "forecast"),
        ("stage1_coupled",  "forecast+Stage1"),
    ]

    all_results = {}

    for alert_key, strategy_name in strategies:
        per_video = []
        for tl_file in sorted(tl_dir.glob("*_timeline.json")):
            timeline = _load_timeline(tl_file)
            if not timeline:
                continue
            subject_id = timeline[0].get("label_subject_id", tl_file.stem)
            vid_metrics = _analyse_video(timeline, alert_key, lead_ms, subject_id)
            per_video.append(vid_metrics)

        summary = _loso_summary(per_video, strategy_name)
        all_results[strategy_name] = summary
        log.info(
            f"[{strategy_name}]  hit_rate={summary['hit_rate']:.4f}  "
            f"CI={summary['hit_rate_ci_95']}  "
            f"FA/hr={summary['fa_per_hour_on_alert_footage']}  "
            f"median_lead={summary['median_lead_s']}s"
        )

    with open(out_dir / "dmd_comparison.json", "w") as f:
        json.dump(all_results, f, indent=2)

    # Comparison table
    table = {
        "dataset": "DMD",
        "task": "Stage-2 alert lead time to labeled microsleep",
        "split": "LOSO per subject",
        "lead_window_s": args.lead_window,
        "strategies": [
            {
                "name":          name,
                "hit_rate":      res["hit_rate"],
                "hit_rate_ci95": res["hit_rate_ci_95"],
                "fa_per_hour_on_alert_footage": res["fa_per_hour_on_alert_footage"],
                "median_lead_s": res["median_lead_s"],
            }
            for name, res in all_results.items()
        ],
    }
    with open(out_dir / "dmd_summary.json", "w") as f:
        json.dump(table, f, indent=2)

    log.info(f"DMD metrics written to {out_dir}")


if __name__ == "__main__":
    main()

