"""Virtual drivers. Each one keeps the same habits and the same body across every trip, so a model can learn a person."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .alertness import BETWEEN_PEOPLE_SD, SleepHistory


@dataclass(frozen=True)
class Driver:
    """
    One person. The numbers are their own and never change: two drivers at the same sleepiness still blink, steer and
    hold a lane differently, which is what personal baselines in the models have to cope with.

    Blink lengths and their spread follow the resting values measured on 58 people in UTA-RLDD; how strongly each
    signal answers to sleepiness differs widely between people (Ingre et al. 2006; Åkerstedt et al. 2010), so each
    driver's response is drawn separately.
    """
    id: str
    own_level: float            # KSS offset: some people simply rate themselves sleepier
    own_sensitivity: float      # how fast sleepiness builds up for them
    rest_blink_ms: float        # usual blink length when wide awake
    blink_spread_ms: float
    rest_blink_rate: float      # blinks a minute when wide awake
    eye_response: float         # how much their eyes show sleepiness
    mouth_response: float       # how much they yawn
    steer_response: float       # how much their steering wanders
    lane_response: float
    steadiness: float           # steering corrections a second when alert
    aggression: float           # habitual braking and acceleration
    speed_bias: float           # km/h above or below the limit they tend to drive
    sleep_need: float           # hours they need to feel rested

    def night(self, rng: np.random.Generator) -> SleepHistory:
        """A night's sleep before a trip: usually enough, sometimes short."""
        short = rng.random() < 0.3
        slept = float(np.clip(rng.normal(self.sleep_need - (2.5 if short else 0), 0.8), 2.5, 10))
        return SleepHistory(woke_at_hour=float(rng.uniform(4.5, 8.5)), slept_hours=slept, debt_hours=float(max(0, self.sleep_need - slept) * rng.uniform(0.5, 2.0)))


def draw_drivers(n: int, rng: np.random.Generator) -> list[Driver]:
    """n drivers from the same population. Drawn only from `rng`, so a seed fixes the whole fleet."""
    return [
        Driver(
            id=f"D{i:03d}",
            own_level=float(rng.normal(0, BETWEEN_PEOPLE_SD)),
            own_sensitivity=float(np.clip(rng.normal(1.0, 0.25), 0.5, 1.8)),
            rest_blink_ms=float(np.clip(rng.normal(180, 35), 110, 300)),
            blink_spread_ms=float(np.clip(rng.normal(40, 10), 18, 75)),
            rest_blink_rate=float(np.clip(rng.normal(15, 4), 6, 28)),
            eye_response=float(np.clip(rng.lognormal(0, 0.45), 0.25, 3.0)),
            mouth_response=float(np.clip(rng.lognormal(0, 0.5), 0.2, 3.5)),
            steer_response=float(np.clip(rng.lognormal(0, 0.4), 0.3, 3.0)),
            lane_response=float(np.clip(rng.lognormal(0, 0.4), 0.3, 3.0)),
            steadiness=float(np.clip(rng.normal(1.0, 0.2), 0.5, 1.8)),
            aggression=float(np.clip(rng.lognormal(0, 0.4), 0.3, 3.0)),
            speed_bias=float(rng.normal(0, 6)),
            sleep_need=float(np.clip(rng.normal(7.5, 0.7), 6.0, 9.5)),
        )
        for i in range(n)
    ]
