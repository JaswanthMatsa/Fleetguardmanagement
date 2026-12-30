"""
What the sensors see. Hidden sleepiness goes in, noisy readings come out, once a second.

Every signal follows the direction and rough size reported in driving studies: blinks lengthen and PERCLOS rises with
sleepiness (Åkerstedt et al., J Sleep Res 2010; Ftouni et al., J Sleep Res 2013), the lane wanders more
(standard deviation of lateral position, the most reliable driving measure in Cellini et al., IJERPH 2023), and
steering corrections grow. The numbers below are plausible rather than fitted: no public dataset carries all of these
signals for the same drivers, so the engine is a test bench, not a measurement of real drivers.

Three things keep models honest. Each signal is a slow random walk around its own level, so neighbouring seconds are
alike, as real sensor traces are. Each driver answers to sleepiness differently. And every reading carries noise, so
the hidden state can never be read back exactly.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .driver import Driver
from .road import Conditions

# Columns a model may use. The hidden state and the labels are not here on purpose.
CHANNELS = (
    "blink_ms", "blink_rate", "perclos", "ear", "mar", "yawn_rate", "head_nod",
    "steer_reversals", "steer_sd", "lane_sd", "speed", "accel", "brake", "rpm", "engine_temp", "fuel_rate",
)


def _ar1(rng: np.random.Generator, n: int, keep: float, sd: float) -> np.ndarray:
    """A slow random walk: each step keeps `keep` of the last one. Its spread settles at `sd`."""
    from scipy.signal import lfilter
    shocks = rng.normal(0, sd * np.sqrt(1 - keep ** 2), n)
    shocks[0] = rng.normal(0, sd)
    return lfilter([1.0], [1.0, -keep], shocks)


@dataclass
class SensorFaults:
    """What can go wrong with a sensor. All off by default."""
    dropout: float = 0.0        # share of seconds the camera sees nothing
    noise: float = 1.0          # multiplies the usual noise
    drift_per_hour: float = 0.0 # slow bias on the camera signals, in units of their own spread
    freeze_chance: float = 0.0  # chance per second that the camera sticks on its last reading
    delay_s: int = 0            # the camera is this many seconds behind

    @property
    def clean(self) -> bool:
        return self.dropout == 0 and self.noise == 1 and self.drift_per_hour == 0 and self.freeze_chance == 0 and self.delay_s == 0


@dataclass
class Readings:
    """One trip's sensor trace, one row a second. `camera_ok` is false while the camera sees no face."""
    seconds: np.ndarray
    values: dict[str, np.ndarray]
    camera_ok: np.ndarray
    faults: SensorFaults = field(default_factory=SensorFaults)

    def matrix(self, channels=CHANNELS) -> np.ndarray:
        return np.column_stack([self.values[c] for c in channels])


CAMERA = ("blink_ms", "blink_rate", "perclos", "ear", "mar", "yawn_rate", "head_nod")


def observe(driver: Driver, kss: np.ndarray, asleep: np.ndarray, conditions: Conditions, bend: np.ndarray, traffic: np.ndarray,
            rng: np.random.Generator, faults: SensorFaults | None = None) -> Readings:
    """
    Turn a second-by-second hidden state into sensor readings.

    kss: hidden sleepiness, 1 to 9. asleep: 1 while the eyes are shut in a microsleep. Both come from trip.py.
    """
    faults = faults or SensorFaults()
    n = len(kss)
    t = np.arange(n, dtype=float)
    sleepy = np.clip((kss - 4.0) / 5.0, 0, 1)      # 0 up to KSS 4, 1 at KSS 9
    very = np.clip((kss - 6.5) / 2.5, 0, 1)        # only the sleepiest stretch
    demand, k = conditions.demand, faults.noise
    v = {}

    # --- eyes and face -------------------------------------------------------
    long_blinks = driver.rest_blink_ms * (1 + 1.4 * driver.eye_response * sleepy ** 1.5)
    v["blink_ms"] = long_blinks + _ar1(rng, n, 0.97, driver.blink_spread_ms * 0.5 * k) + 900 * asleep
    v["blink_rate"] = np.clip(driver.rest_blink_rate * (1 + 0.5 * sleepy - 0.9 * very) + _ar1(rng, n, 0.96, 2.2 * k), 1, 45)
    closed = np.clip(v["blink_ms"] * v["blink_rate"] / 60000, 0, 1)   # share of the second with the eyes shut
    v["perclos"] = np.clip(closed + 0.14 * driver.eye_response * very + asleep + _ar1(rng, n, 0.95, 0.012 * k), 0, 1)
    v["ear"] = np.clip(0.31 - 0.055 * driver.eye_response * sleepy - 0.22 * asleep + _ar1(rng, n, 0.93, 0.012 * k), 0.05, 0.42)
    yawns = np.clip(0.4 * driver.mouth_response * sleepy ** 2, 0, 3)  # yawns a minute
    v["yawn_rate"] = np.clip(yawns + _ar1(rng, n, 0.98, 0.12 * k), 0, 6)
    v["mar"] = np.clip(0.13 + 0.45 * np.clip(v["yawn_rate"] / 2.5, 0, 1) + _ar1(rng, n, 0.9, 0.02 * k), 0.05, 0.95)
    v["head_nod"] = np.clip(1.2 * driver.eye_response * very + 6 * asleep + _ar1(rng, n, 0.96, 0.35 * k), 0, 25)  # degrees below level

    # --- driving -------------------------------------------------------------
    # Corrections rise with sleepiness and with the road; on a bend the wheel moves anyway.
    v["steer_reversals"] = np.clip(driver.steadiness * (2.4 + 3.2 * bend + 1.1 * conditions.wind) * (1 + 0.8 * driver.steer_response * sleepy) + _ar1(rng, n, 0.9, 0.5 * k), 0, 30)
    v["steer_sd"] = np.clip(1.1 + 2.6 * bend + 1.6 * driver.steer_response * sleepy + 3.5 * asleep + _ar1(rng, n, 0.93, 0.25 * k), 0, 25)
    v["lane_sd"] = np.clip(0.13 + 0.05 * conditions.wind + 0.16 * driver.lane_response * sleepy ** 1.3 + 0.55 * asleep + _ar1(rng, n, 0.95, 0.018 * k), 0.02, 1.6)

    want = conditions.speed_limit + driver.speed_bias - 18 * traffic - 10 * demand * bend
    speed = np.clip(want + _ar1(rng, n, 0.99, 3.0 * k) - 6 * sleepy, 0, 110)
    v["speed"] = speed
    accel = np.gradient(speed) / 3.6
    v["accel"] = accel * driver.aggression + rng.normal(0, 0.05 * k, n)
    v["brake"] = np.clip(-v["accel"], 0, None) * (1 + driver.aggression)

    # --- engine --------------------------------------------------------------
    v["rpm"] = np.clip(700 + 14 * speed + 300 * np.clip(accel, 0, None) + _ar1(rng, n, 0.95, 25 * k), 600, 2600)
    load = np.clip(speed / 90 + 0.5 * np.clip(accel, 0, None), 0, 2)
    v["engine_temp"] = 82 + 6 * load + np.cumsum(np.full(n, 1e-4)) % 3 + _ar1(rng, n, 0.99, 0.4 * k)
    v["fuel_rate"] = np.clip(6 + 22 * load + 8 * np.clip(accel, 0, None) + _ar1(rng, n, 0.96, 0.8 * k), 2, 70)

    # --- what goes wrong with the camera ------------------------------------
    ok = np.ones(n, bool)
    if faults.dropout:
        ok &= rng.random(n) > faults.dropout
    if faults.drift_per_hour:
        for c in CAMERA:
            v[c] = v[c] + faults.drift_per_hour * np.std(v[c]) * t / 3600
    if faults.freeze_chance:
        frozen = rng.random(n) < faults.freeze_chance
        hold = np.maximum.accumulate(np.where(frozen, 0, t)).astype(int)  # last second that was not frozen
        for c in CAMERA:
            v[c] = v[c][hold]
    if faults.delay_s:
        late = np.clip(np.arange(n) - faults.delay_s, 0, None)
        for c in CAMERA:
            v[c] = v[c][late]
    for c in CAMERA:  # a camera that sees no face reports nothing, not a zero
        v[c] = np.where(ok, v[c], np.nan)
    return Readings(seconds=t, values=v, camera_ok=ok, faults=faults)
