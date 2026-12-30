"""
Turn sensor readings into the row a model sees at one moment.

A decision is made every few seconds. It may use only what has already happened: the last window of readings, how
they compare with this driver's own usual, and where they are heading. Nothing from the future, and nothing hidden.

Personal baselines come from the driver's own earlier driving, which a fitted system also has. They are kept in
`Baseline`, so the same numbers are used in training, in testing and in the running app.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .sensors import CHANNELS

WINDOW_S = 120          # how far back one decision may look
STRIDE_S = 5            # a decision this often
FAST_S = 30             # the recent part of the window, for the trend
MIN_SEEN = 0.5          # at least this share of the window must have a reading

STATS = ("mean", "sd", "p90", "slope", "change", "z")
NAMES = tuple(f"{c}_{s}" for c in CHANNELS for s in STATS) + ("seen", "hours_driven", "hour_sin", "hour_cos")


@dataclass
class Baseline:
    """This driver's own usual, from their earlier alert driving. median and spread per channel."""
    middle: np.ndarray
    spread: np.ndarray

    @staticmethod
    def of(readings, seconds: int = 1800) -> "Baseline":
        m = readings.matrix()[:seconds]
        middle = np.nanmedian(m, axis=0)
        spread = np.nanpercentile(m, 75, axis=0) - np.nanpercentile(m, 25, axis=0)
        return Baseline(np.nan_to_num(middle), np.where(np.isfinite(spread) & (spread > 1e-6), spread, 1.0))

    @staticmethod
    def unknown() -> "Baseline":
        """For a driver nobody has seen before: no personal correction at all."""
        return Baseline(np.zeros(len(CHANNELS)), np.ones(len(CHANNELS)))


def _nan_p90(w: np.ndarray) -> np.ndarray:
    """The 90th percentile along the last axis, ignoring gaps. numpy's own falls back to a row-by-row loop here."""
    order = np.sort(w, axis=2)                       # gaps sort to the end
    n = np.isfinite(w).sum(2)
    place = np.clip((n - 1) * 0.9, 0, None)
    lo = np.floor(place).astype(int)
    hi = np.minimum(lo + 1, np.maximum(n - 1, 0))
    take = lambda idx: np.take_along_axis(order, idx[:, :, None], axis=2)[:, :, 0]  # noqa: E731
    out = take(lo) + (place - lo) * (take(hi) - take(lo))
    return np.where(n > 0, out, np.nan)


def rows(readings, start_hour: float, baseline: Baseline, at: np.ndarray) -> np.ndarray:
    """One row per decision second in `at`. NaN where too little was seen, which the models are told to expect."""
    m = readings.matrix()
    pad = np.vstack([np.full((WINDOW_S - 1, m.shape[1]), np.nan), m])
    w = np.lib.stride_tricks.sliding_window_view(pad, WINDOW_S, axis=0)[at]   # decisions x channels x window
    t = np.arange(WINDOW_S) - (WINDOW_S - 1) / 2
    with np.errstate(invalid="ignore"):
        seen = np.mean(np.isfinite(w), axis=2)
        mean, sd = np.nanmean(w, axis=2), np.nanstd(w, axis=2)
        p90 = _nan_p90(w)
        slope = (np.where(np.isfinite(w), w, mean[:, :, None]) * t).sum(2) / (t ** 2).sum()
        change = np.nanmean(w[:, :, -FAST_S:], axis=2) - np.nanmean(w[:, :, :FAST_S], axis=2)
    z = (mean - baseline.middle) / baseline.spread          # how unusual this is for this driver
    block = np.stack([mean, sd, p90, slope, change, z], axis=2).reshape(len(at), -1)
    block[np.repeat(seen, len(STATS), axis=1) < MIN_SEEN] = np.nan   # too little seen: say so rather than guess
    hour = (start_hour + at / 3600) % 24
    return np.column_stack([block, seen.mean(1), at / 3600, np.sin(2 * np.pi * hour / 24), np.cos(2 * np.pi * hour / 24)])


def horizon_labels(events: np.ndarray, at: np.ndarray, horizon_s: int, blank_s: int = 2) -> np.ndarray:
    """1 when a microsleep begins in the next `horizon_s` seconds. The first `blank_s` are left out: nothing can be
    done about an event that is already starting, and including them would reward a detector rather than a forecast."""
    begins = np.flatnonzero(events)
    return np.array([int(np.any((begins > now + blank_s) & (begins <= now + horizon_s))) for now in at], np.int8)


def decision_seconds(trip, stride: int = STRIDE_S) -> np.ndarray:
    """When to decide: once every `stride` seconds, after a full window, never while stopped or mid-microsleep."""
    at = np.arange(WINDOW_S, trip.seconds, stride)
    return at[(trip.resting[at] == 0) & (trip.hidden["asleep"][at] == 0)]
