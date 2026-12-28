"""
Alarm Budget: a fatigue alarm that keeps the false alarms of a NEW driver under a chosen rate.

    evidence   e_t = log-odds that the last 30 blinks are drowsy
    accumulate S_t = max(0, gamma * S_(t-1) + e_t - kappa), restarted from 0 at the start of every block
    alarm      a block alarms when S_t reaches lambda inside it (at most one alarm per block)
    loss       L_i(lambda) = share of driver i's alert blocks that alarm
    threshold  the smallest lambda with (L_1(lambda) + ... + L_n(lambda) + 1) / (n + 1) <= budget

Why the restart matters. (1) A block alarms exactly when its highest S reaches lambda, so the loss can only fall as
lambda rises. Conformal risk control (Angelopoulos et al., ICLR 2024) needs that. An alarm counter without restarts
does not have it. (2) A trip is a row of blocks, so by linearity of expectation the promise is a rate that does not
depend on the length of the trip. (3) Only drivers must be exchangeable. Nothing is assumed about blinks within one.
"""
import numpy as np

STEP = 2  # blinks between two looks
WINDOW = 30  # blinks in one look
BLOCK = 10  # looks in one block, so 20 new blinks


def block_peaks(evidence, gamma, kappa, block=BLOCK):
    """Highest accumulated evidence in each block. A leftover shorter than a block is dropped unless it is all there is."""
    n = max(1, len(evidence) // block)
    peaks = []
    for i in range(n):
        s, top = 0.0, 0.0
        for e in evidence[i * block:(i + 1) * block]:
            s = max(0.0, gamma * s + e - kappa)
            top = max(top, s)
        peaks.append(top)
    return np.array(peaks)


def loss_curve(peaks, grid):
    return (peaks[None, :] >= np.asarray(grid)[:, None]).mean(1)


def threshold(curves, grid, budget, correction=True):
    """curves: drivers x grid. Infinity means never alarm: the budget is too small for this many drivers."""
    n = len(curves)
    risk = (curves.sum(0) + 1) / (n + 1) if correction else curves.mean(0)
    ok = np.flatnonzero(risk <= budget)
    return float(grid[ok[0]]) if len(ok) else np.inf


def drivers_needed(budget):
    """No threshold rule of this kind can promise a budget with fewer calibration drivers."""
    return int(np.ceil(1 / budget - 1 - 1e-9))


def per_hour(budget, blinks_per_minute=15, block=BLOCK):
    return budget * blinks_per_minute * 60 / (block * STEP)
