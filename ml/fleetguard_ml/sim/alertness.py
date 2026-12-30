"""
How sleepy a driver is, hour by hour: the Three Process Model of alertness (Åkerstedt and Folkard).

Alertness is the sum of a homeostatic part S, which falls while awake and recovers during sleep, a 24-hour rhythm C
and a 12-hour rhythm U. The published parameters below come from Ingre et al. (2014), PLoS ONE 9(10): e108679, Table
"full model", which validated the model on 136 aircrew. Alertness is reported as KSS, the Karolinska Sleepiness Scale:
1 is wide awake, 9 is fighting sleep.

This is the hidden state of the simulation. Nothing in the app and no model ever reads it; sensors.py turns it into
noisy readings, and trip.py turns it into events. Keeping them apart is what stops a model from simply re-deriving the
equation that made its own labels.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

# Ingre et al. (2014), the full Three Process Model.
HIGH, LOW = 14.3, 2.4       # asymptotes of S, in alertness units
DECAY = -0.0353             # S falls this fast per hour awake
BRAKE = 12.2                # above this, sleep recovers more slowly
RECOVER = math.log((HIGH - 14.0) / (HIGH - 7.96)) / 8  # per hour asleep
C_AMPLITUDE, C_PHASE = 2.5, 16.8   # 24-hour rhythm: size and the hour of its peak
U_AMPLITUDE, U_MEAN = 0.5, -0.5    # 12-hour rhythm
INERTIA_SIZE, INERTIA_DECAY = -5.72, -1.51  # grogginess just after waking
KSS_A, KSS_B = 10.6, -0.6   # alertness -> KSS
BETWEEN_PEOPLE_SD = 0.84    # how much people differ, in KSS units (random intercept)


@dataclass(frozen=True)
class SleepHistory:
    """When the driver last slept, and how well they have slept lately."""
    woke_at_hour: float       # hour of the day they got up, 0 to 24
    slept_hours: float        # length of that sleep
    debt_hours: float = 0.0   # sleep missed over the past few days

    def alertness_at_waking(self) -> float:
        """S right after a sleep of this length, starting from a low S. Sleep debt holds the recovery back."""
        start = max(LOW, 5.0 - self.debt_hours)
        s = HIGH - (HIGH - start) * math.exp(RECOVER * self.slept_hours)
        return min(s, BRAKE + 2.0)


@dataclass
class Alertness:
    """One driver's sleepiness over a day. `kss(t)` is the only thing a caller needs."""
    history: SleepHistory
    own_level: float = 0.0        # this person's own offset in KSS units
    own_sensitivity: float = 1.0  # how steeply sleepiness rises for them
    last_sleep_hours: float | None = None   # the nap just taken, if any; grogginess follows only real sleep
    _s0: float = field(init=False)

    def __post_init__(self):
        self._s0 = self.history.alertness_at_waking()

    def hours_awake(self, clock_hour: float) -> float:
        return (clock_hour - self.history.woke_at_hour) % 24

    def components(self, clock_hour: float) -> tuple[float, float, float, float]:
        awake = self.hours_awake(clock_hour)
        s = LOW + (self._s0 - LOW) * math.exp(DECAY * awake * self.own_sensitivity)
        c = C_AMPLITUDE * math.cos(2 * math.pi * (clock_hour - C_PHASE) / 24)
        u = U_MEAN + U_AMPLITUDE * math.cos(2 * math.pi * (clock_hour - C_PHASE) / 12)
        # Grogginess on waking. It follows sleep, so a break without a nap has none. A short nap reaches only light
        # sleep, so its grogginess is both smaller and gone within about twenty minutes, which is why naps under a
        # quarter of an hour are the ones recommended to drivers (Horne and Reyner, Psychophysiology 1996).
        slept = self.history.slept_hours if self.last_sleep_hours is None else self.last_sleep_hours
        depth = min(1.0, slept / 2.0)
        clearance = INERTIA_DECAY * max(1.0, 2.0 / max(slept, 0.25))   # the published rate after a full night, faster after a nap
        inertia = INERTIA_SIZE * depth * math.exp(clearance * awake)
        return s, c, u, inertia

    def kss(self, clock_hour: float) -> float:
        """1 wide awake to 9 fighting sleep. Outside that range it is clipped, as the scale has no more room."""
        s, c, u, inertia = self.components(clock_hour)
        return float(np.clip(KSS_A + KSS_B * (s + c + u + inertia) + self.own_level, 1.0, 9.0))

    def rest(self, hours: float, clock_hour: float, nap: bool, caffeine: bool) -> Alertness:
        """
        A break: the driver stops, and may nap or take coffee. A nap recovers S for the time asleep, and leaves the
        grogginess that follows any sleep, which is why a nap is worth little for the first few minutes. Caffeine lifts
        alertness for about an hour (Horne and Reyner, Psychophysiology 1996; 1997), which is a shift of the KSS offset
        rather than true recovery, so it is modelled as a temporary offset by the caller.
        """
        slept = max(0.0, hours - 0.05) if nap else 0.0
        s_now = LOW + (self._s0 - LOW) * math.exp(DECAY * self.hours_awake(clock_hour) * self.own_sensitivity)
        s_after = HIGH - (HIGH - s_now) * math.exp(RECOVER * slept) if slept else s_now
        rested = Alertness(SleepHistory(woke_at_hour=(clock_hour + hours) % 24, slept_hours=self.history.slept_hours, debt_hours=self.history.debt_hours),
                           self.own_level, self.own_sensitivity, last_sleep_hours=slept)
        rested._s0 = s_after if slept else s_now
        return rested
