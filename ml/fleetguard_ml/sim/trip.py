"""
One trip, second by second: hidden sleepiness, the microsleeps it causes, and the sensors watching it.

What a trip produces is kept in four strictly separate parts:
  hidden   the driver's true sleepiness (KSS) and whether their eyes are shut
  sensors  noisy readings, the only thing models and the app may use
  events   microsleeps, the ground truth a model is asked to foresee
  actions  rest, naps and coffee, which change the hidden state from the next second on

Microsleeps are drawn at random: their chance per second rises steeply with hidden sleepiness, as in
Åkerstedt et al. (2010), where lapses appear mostly above KSS 8. Because they are drawn rather than computed from the
sensor values, no model can recover the label by inverting its own inputs.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .alertness import Alertness
from .driver import Driver
from .road import Conditions, Road
from .sensors import Readings, SensorFaults, observe

MICROSLEEP_SEC = 1.0      # a continuous eye closure of at least this long, as in the microsleep literature
CAFFEINE_LIFT = 1.2       # KSS units, for about an hour (Horne and Reyner 1996)
CAFFEINE_HOURS = 1.0


@dataclass(frozen=True)
class TripPlan:
    driver: Driver
    conditions: Conditions
    start_hour: float
    hours: float
    faults: SensorFaults = field(default_factory=SensorFaults)
    rest_every_hours: float | None = None   # a break after this long at the wheel, as driving-hours rules require
    rest_minutes: float = 30.0
    nap: bool = False
    caffeine: bool = False


@dataclass
class Trip:
    """What one trip produced. `hidden` is for scoring experiments only; never give it to a model or to the app."""
    plan: TripPlan
    readings: Readings
    hidden: dict[str, np.ndarray]
    events: np.ndarray        # 1 in each second a microsleep begins
    resting: np.ndarray       # 1 while the truck is stopped for a break
    km: np.ndarray

    @property
    def driver(self) -> Driver:
        return self.plan.driver

    @property
    def seconds(self) -> int:
        return len(self.events)

    def event_seconds(self) -> np.ndarray:
        return np.flatnonzero(self.events)


def drive(plan: TripPlan, rng: np.random.Generator) -> Trip:
    """Run one trip. Everything random comes from `rng`, so the same seed gives the same trip."""
    n = int(plan.hours * 3600)
    road = Road(plan.conditions, plan.hours * plan.conditions.speed_limit, rng)
    alert = Alertness(plan.driver.night(rng), plan.driver.own_level, plan.driver.own_sensitivity)

    kss = np.empty(n)
    asleep = np.zeros(n)
    events = np.zeros(n, np.int8)
    resting = np.zeros(n, np.int8)
    bend = np.empty(n)
    traffic = np.empty(n)
    km = np.empty(n)

    clock = plan.start_hour
    distance = 0.0
    caffeine_until = -1.0
    rest_until = -1
    since_break = 0.0
    closing = 0  # seconds left in the current microsleep
    boring = 0.0  # time on a monotonous road adds to sleepiness on top of the body clock

    for i in range(n):
        hour = (clock + i / 3600) % 24
        if i < rest_until:
            resting[i] = 1
            kss[i] = alert.kss(hour)
            bend[i], traffic[i], km[i] = 0.0, 0.0, distance
            continue

        b, tr = road.at(distance)
        bend[i], traffic[i], km[i] = b, tr, distance
        boring = min(1.0, boring + plan.conditions.monotony * 1.2e-5)  # about an hour to build up
        lift = CAFFEINE_LIFT if i < caffeine_until else 0.0
        now = float(np.clip(alert.kss(hour) + 0.9 * boring - 0.4 * plan.conditions.demand - lift, 1, 9))
        kss[i] = now

        # Eyes closing: the chance per second climbs steeply once a driver is fighting sleep.
        if closing > 0:
            closing -= 1
            asleep[i] = 1
        else:
            chance = 2.2e-4 * np.exp(1.35 * max(0.0, now - 6.0)) * plan.driver.eye_response
            if rng.random() < chance:
                closing = int(rng.gamma(2.2, 1.6)) + int(MICROSLEEP_SEC)  # one to a dozen seconds
                asleep[i] = 1
                events[i] = 1

        distance += max(0.0, plan.conditions.speed_limit + plan.driver.speed_bias - 18 * tr) / 3600
        since_break += 1 / 3600
        if plan.rest_every_hours and since_break >= plan.rest_every_hours:
            rest_until = i + int(plan.rest_minutes * 60)
            since_break = 0.0
            alert = alert.rest(plan.rest_minutes / 60, hour, plan.nap, plan.caffeine)
            if plan.caffeine:
                caffeine_until = rest_until + int(CAFFEINE_HOURS * 3600)

    readings = observe(plan.driver, kss, asleep, plan.conditions, bend, traffic, rng, plan.faults)
    for key in readings.values:  # a stopped truck tells a model nothing about driving
        readings.values[key] = np.where(resting == 1, np.nan, readings.values[key])
    return Trip(plan=plan, readings=readings, hidden={"kss": kss, "asleep": asleep, "bend": bend, "traffic": traffic}, events=events, resting=resting, km=km)
