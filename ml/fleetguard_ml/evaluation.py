"""
Scoring a warning that must be early, rare and trusted.

Two kinds of number are reported. Row-by-row scores (AUROC, AUPRC, Brier, calibration error) say how well the model
ranks and how honest its probabilities are. Event scores say what a driver would actually live with: how often the
cab beeps for nothing, how many microsleeps were missed, and how much warning the driver got. Event scores follow the
practice of early-warning work in intensive care (Hyland et al., Nature Medicine 2020): an event counts as caught if
any alarm fell in the window before it, and alarms are grouped so that one long stretch of warning counts once.
"""
from __future__ import annotations

import numpy as np

SECONDS_PER_HOUR = 3600


def ece(y, p, bins=10):
    """Expected calibration error: how far the stated probabilities are from what happened."""
    y, p = np.asarray(y, float), np.asarray(p, float)
    idx = np.minimum((p * bins).astype(int), bins - 1)
    return float(sum(abs(y[idx == b].mean() - p[idx == b].mean()) * np.mean(idx == b) for b in range(bins) if (idx == b).any()))


def ranking(y, p) -> dict:
    from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
    y = np.asarray(y)
    if len(set(y)) < 2:
        return {"roc_auc": None, "pr_auc": None, "brier": round(float(brier_score_loss(y, p)), 4), "ece": round(ece(y, p), 4)}
    return {"roc_auc": round(float(roc_auc_score(y, p)), 4), "pr_auc": round(float(average_precision_score(y, p)), 4),
            "brier": round(float(brier_score_loss(y, p)), 4), "ece": round(ece(y, p), 4)}


def alarms(score, threshold, hold_s, second, stride_s) -> np.ndarray:
    """Which decisions raise a new alarm. While one is still ringing, the next does not count again."""
    out = np.zeros(len(score), bool)
    quiet_until = -np.inf
    for i in np.flatnonzero(score >= threshold):
        if second[i] >= quiet_until:
            out[i] = True
            quiet_until = second[i] + hold_s
    return out


def events(y_seconds, second, stride_s, horizon_s, score, threshold, hold_s=60) -> dict:
    """
    How the warning behaves over one trip.

    y_seconds: the seconds a microsleep began. second: the second of each decision. An event is caught when an alarm
    was raised in the `horizon_s` before it; the lead time is measured from the earliest such alarm.
    """
    raised = alarms(score, threshold, hold_s, second, stride_s)
    at = second[raised]
    caught, leads = 0, []
    for e in y_seconds:
        before = at[(at <= e) & (at > e - horizon_s)]
        if len(before):
            caught += 1
            leads.append(e - before.min())
    # An alarm is false when no event follows it within the horizon.
    false = len(at) - sum(1 for a in at if any(a < e <= a + horizon_s for e in y_seconds))
    hours = len(second) * stride_s / SECONDS_PER_HOUR   # decisions are evenly spaced, so this is the driving time watched
    return {
        "alarms": int(len(at)), "false_alarms": int(false), "false_alarms_per_hour": round(false / hours, 3),
        "events": int(len(y_seconds)), "caught": int(caught), "missed_rate": round(1 - caught / len(y_seconds), 4) if len(y_seconds) else None,
        "median_lead_s": round(float(np.median(leads)), 1) if leads else None,
        "redundant_per_event": round((len(at) - caught) / max(caught, 1), 3), "hours": round(hours, 2),
    }


def by_trip(fleet, keep, score, threshold, horizon_s, event_seconds, hold_s=60) -> dict:
    """Event scores added up over every trip in the test set."""
    total = {"alarms": 0, "false_alarms": 0, "events": 0, "caught": 0, "hours": 0.0}
    leads, redundant = [], []
    for d in np.unique(fleet.driver[keep]):
        for t in np.unique(fleet.trip[keep & (fleet.driver == d)]):
            rows = keep & (fleet.driver == d) & (fleet.trip == t)
            if rows.sum() < 2:
                continue
            e = events(event_seconds.get((int(d), int(t)), np.array([])), fleet.second[rows], 5, horizon_s, score[rows[keep]], threshold, hold_s)
            for k in total:
                total[k] += e[k]
            if e["median_lead_s"] is not None:
                leads.append(e["median_lead_s"])
            redundant.append(e["redundant_per_event"])
    return {
        **total,
        "false_alarms_per_hour": round(total["false_alarms"] / max(total["hours"], 1e-6), 3),
        "missed_rate": round(1 - total["caught"] / total["events"], 4) if total["events"] else None,
        "median_lead_s": round(float(np.median(leads)), 1) if leads else None,
        "redundant_per_event": round(float(np.mean(redundant)), 3) if redundant else None,
    }


def threshold_for_rate(score, second, target_per_hour, hold_s=60, stride_s=5, trip=None) -> float:
    """
    The lowest threshold whose alarms stay under `target_per_hour`, chosen on validation data only.

    `trip` marks where one trip ends and the next begins, so that the quiet time after an alarm never carries across.
    """
    hours = len(second) * stride_s / SECONDS_PER_HOUR
    order = np.lexsort((second, trip)) if trip is not None else np.arange(len(second))
    s, sec = score[order], second[order]
    breaks = np.r_[0, np.flatnonzero(np.diff(sec) < 0) + 1, len(sec)] if trip is None else np.r_[0, np.flatnonzero(np.diff(trip[order]) != 0) + 1, len(sec)]
    for t in np.unique(np.round(np.quantile(score, np.linspace(0.5, 0.99999, 300)), 5)):
        fired = sum(alarms(s[a:b], t, hold_s, sec[a:b], stride_s).sum() for a, b in zip(breaks, breaks[1:]))
        if fired / hours <= target_per_hour:
            return float(t)
    return float(score.max() + 1e-6)
