"""
Turning a stream of risk scores into the few alarms a driver should hear.

Each policy reads the same score and decides, every five seconds, whether to speak. They are compared in
ml/experiments/alarm_policy.py. The one the app uses is `proposed`, which waits for the risk to persist, stays quiet
while the evidence is weak, and speaks early when risk is climbing quickly.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

STRIDE_S = 5


@dataclass
class Signals:
    """One trip's worth of scores, and the events that really happened."""
    score: np.ndarray
    second: np.ndarray
    events: np.ndarray
    driver: int = 0
    trip: int = 0


@dataclass(frozen=True)
class Policy:
    """`settings` runs from the most sensitive to the least, so tuning can walk it until the budget is met."""
    describe: str
    settings: tuple


POLICIES = {
    "Fixed threshold": Policy("Alarm whenever the score passes a fixed level.", tuple(np.round(np.linspace(0.05, 0.95, 37), 3))),
    "Threshold with cooldown": Policy("The same, then silent for five minutes.", tuple(np.round(np.linspace(0.05, 0.95, 37), 3))),
    "Adaptive threshold": Policy("The level follows this driver's own recent scores.", tuple(np.round(np.linspace(0.5, 4.0, 29), 3))),
    "Persistence": Policy("The score must stay high for a while.", tuple(np.round(np.linspace(0.05, 0.95, 37), 3))),
    "Proposed, uncertainty aware": Policy("Persistence, held back while the evidence is weak and brought forward when risk climbs fast.", tuple(np.round(np.linspace(0.05, 0.95, 37), 3))),
}

COOLDOWN_S = 300
PERSIST_S = 30          # the score must hold above the line this long
UNSURE_WIDTH = 0.08     # scores within this of the line are treated as undecided
CLIMB = 0.004           # score rise per second that counts as climbing fast


def run_policy(name: str, s: Signals, setting: float, critical: np.ndarray | None = None) -> np.ndarray:
    """
    Which decisions raise an alarm. `critical` marks moments the system already knows are dangerous, such as eyes
    measured shut; those always ring, whatever the policy would have done.
    """
    score, n = np.asarray(s.score, float), len(s.score)
    fired = np.zeros(n, bool)
    hold = max(1, PERSIST_S // STRIDE_S)
    quiet_until = -np.inf
    window: list[float] = []
    for i in range(n):
        value = score[i]
        window.append(value)
        if len(window) > 240:  # twenty minutes of history for the adaptive line
            window.pop(0)
        if critical is not None and critical[i]:
            fired[i] = True
            quiet_until = s.second[i] + COOLDOWN_S
            continue
        if name == "Fixed threshold":
            ring = value >= setting
        elif name == "Threshold with cooldown":
            ring = value >= setting and s.second[i] >= quiet_until
        elif name == "Adaptive threshold":
            seen = np.array(window[:-1])
            line = (seen.mean() + setting * seen.std()) if len(seen) > 30 else np.inf
            ring = value >= line and s.second[i] >= quiet_until
        elif name == "Persistence":
            ring = i + 1 >= hold and np.all(score[i - hold + 1:i + 1] >= setting) and s.second[i] >= quiet_until
        else:
            if s.second[i] < quiet_until:
                ring = False
            else:
                recent = score[max(0, i - hold + 1):i + 1]
                climbing = len(recent) > 1 and (recent[-1] - recent[0]) / (len(recent) * STRIDE_S) >= CLIMB
                held = len(recent) == hold and np.all(recent >= setting)
                unsure = abs(value - setting) < UNSURE_WIDTH and not climbing
                ring = (held or (climbing and value >= setting)) and not unsure
        if ring:
            fired[i] = True
            quiet_until = s.second[i] + COOLDOWN_S
    return fired
