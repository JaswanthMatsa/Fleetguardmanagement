"""The road, the weather and the traffic: the outside conditions of a trip."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

SURFACES = ("dry", "wet", "fog", "night rain")
ROADS = ("motorway", "trunk", "hill")


@dataclass(frozen=True)
class Conditions:
    """How hard the driving is. `demand` is 0 for an empty motorway and 1 for the worst of these roads."""
    road: str
    surface: str
    traffic: float      # 0 empty, 1 heavy
    wind: float         # 0 still, 1 strong gusts
    curvature: float    # 0 straight, 1 constant bends
    speed_limit: float  # km/h

    @property
    def demand(self) -> float:
        wet = {"dry": 0.0, "wet": 0.25, "fog": 0.45, "night rain": 0.5}[self.surface]
        return float(min(1.0, 0.35 * self.traffic + 0.3 * self.curvature + 0.5 * wet + 0.2 * self.wind))

    @property
    def monotony(self) -> float:
        """An empty straight motorway makes a driver sleepy faster than a busy winding road."""
        return float(max(0.0, 1.0 - self.traffic - self.curvature))


def draw_road(rng: np.random.Generator) -> Conditions:
    road = str(rng.choice(ROADS, p=[0.6, 0.3, 0.1]))
    surface = str(rng.choice(SURFACES, p=[0.65, 0.2, 0.08, 0.07]))
    return Conditions(
        road=road, surface=surface,
        traffic=float(np.clip(rng.beta(2, 5), 0, 1)),
        wind=float(np.clip(rng.beta(2, 6), 0, 1)),
        curvature=float(np.clip(rng.beta(2, 6) + (0.35 if road == "hill" else 0), 0, 1)),
        speed_limit={"motorway": 90.0, "trunk": 70.0, "hill": 55.0}[road],
    )


class Road:
    """Where the truck is along its route, and what the road is doing there. Distance in kilometres."""

    def __init__(self, conditions: Conditions, length_km: float, rng: np.random.Generator):
        self.conditions = conditions
        self.length_km = length_km
        # A few gentle waves make bends and traffic come and go, instead of changing from one second to the next.
        self._phase = rng.uniform(0, 2 * np.pi, 3)
        self._wave = rng.uniform(0.4, 1.6, 3) * np.array([1.0, 0.31, 0.11])

    def at(self, km: float) -> tuple[float, float]:
        """(bend, traffic) at this point: both 0 to 1."""
        waves = np.sin(2 * np.pi * self._wave * km / 10 + self._phase)
        bend = float(np.clip(self.conditions.curvature * (0.6 + 0.8 * (waves[0] * 0.6 + waves[1] * 0.4)), 0, 1))
        traffic = float(np.clip(self.conditions.traffic * (0.7 + 0.6 * waves[2]), 0, 1))
        return bend, traffic
