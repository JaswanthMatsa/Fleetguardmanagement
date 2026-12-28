"""Scania APS sensor features. Names are anonymised by Scania; seven families are ten-bin histograms."""
import re

import numpy as np

HISTOGRAMS = ("ag", "ay", "az", "ba", "cn", "cs", "ee")


def engineered_names():
    return ["missing_count"] + [f"{h}_{k}" for h in HISTOGRAMS for k in ("total", "centre", "spread", "top_share")]


def add_features(x, names):
    """Row-only features, so nothing can leak from one truck to another: how many sensors are silent, and the shape of each histogram."""
    x = np.asarray(x, dtype=np.float64)
    pos = {n: i for i, n in enumerate(names)}
    cols = [np.isnan(x).sum(1)]
    for h in HISTOGRAMS:
        b = x[:, [pos[f"{h}_{i:03d}"] for i in range(10)]]
        total = np.where(np.isnan(b).all(1), np.nan, np.nansum(b, 1))
        with np.errstate(all="ignore"):
            share = np.nan_to_num(b) / total[:, None]
            share[~np.isfinite(share)] = np.nan
            centre = (share * np.arange(10)).sum(1)
            spread = np.sqrt((share * (np.arange(10) - centre[:, None]) ** 2).sum(1))
        cols += [total, centre, spread, share.max(1)]
    return np.column_stack([x, *cols])


def label(name: str) -> str:
    if name == "missing_count":
        return "Sensors not reporting"
    if m := re.fullmatch(r"([a-z]{2})_(total|centre|spread|top_share)", name):
        return f"Histogram {m[1].upper()}: " + {"total": "total", "centre": "average position", "spread": "spread", "top_share": "share in fullest bin"}[m[2]]
    m = re.fullmatch(r"([a-z]{2})_(\d{3})", name)
    return f"Histogram {m[1].upper()}, bin {int(m[2]) + 1}" if m and m[1] in HISTOGRAMS else f"Counter {name[:2].upper()}"
