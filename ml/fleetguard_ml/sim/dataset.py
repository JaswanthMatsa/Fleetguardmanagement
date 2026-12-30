"""
Build a set of trips and the table of decisions taken during them.      python -m fleetguard_ml.sim.dataset --help

Written to .npz so an experiment can repeat itself without running the simulation again.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass

import numpy as np

from .driver import draw_drivers
from .features import Baseline, NAMES, decision_seconds, horizon_labels, rows
from .road import draw_road
from .sensors import SensorFaults
from .trip import TripPlan, drive

HORIZONS = (30, 60, 120)


@dataclass
class Fleet:
    """Every decision made in a set of trips, with who made it and when."""
    x: np.ndarray                 # decisions x features
    y: dict[int, np.ndarray]      # horizon in seconds -> 1 if a microsleep follows
    driver: np.ndarray            # driver id per row
    trip: np.ndarray              # trip number per row
    second: np.ndarray            # second within the trip
    kss: np.ndarray               # hidden sleepiness, for scoring only, never a feature
    names: tuple = NAMES

    def save(self, path):
        np.savez_compressed(path, x=self.x, driver=self.driver, trip=self.trip, second=self.second, kss=self.kss, names=np.array(self.names), **{f"y{h}": v for h, v in self.y.items()})

    @staticmethod
    def load(path) -> "Fleet":
        d = np.load(path, allow_pickle=False)
        y = {int(k[1:]): d[k] for k in d.files if k.startswith("y")}
        return Fleet(d["x"], y, d["driver"], d["trip"], d["second"], d["kss"], tuple(d["names"]))

    def of(self, drivers) -> "Fleet":
        keep = np.isin(self.driver, list(drivers))
        return Fleet(self.x[keep], {h: v[keep] for h, v in self.y.items()}, self.driver[keep], self.trip[keep], self.second[keep], self.kss[keep], self.names)


def build(n_drivers=60, trips_each=4, hours=5.0, seed=42, faults: SensorFaults | None = None, personal=True, night_share=0.5) -> Fleet:
    """
    Every driver does one daytime enrolment trip, which only sets their personal baseline, and `trips_each` trips that
    are measured. Keeping enrolment apart is what lets the baseline be used without looking into a trip's own future.
    """
    rng = np.random.default_rng(seed)
    drivers = draw_drivers(n_drivers, rng)
    xs, ys, who, which, when, kss = [], {h: [] for h in HORIZONS}, [], [], [], []
    for d in drivers:
        enrol = drive(TripPlan(d, draw_road(rng), start_hour=float(rng.uniform(9, 12)), hours=0.75), rng)
        base = Baseline.of(enrol.readings) if personal else Baseline.unknown()
        for k in range(trips_each):
            night = rng.random() < night_share
            plan = TripPlan(d, draw_road(rng), start_hour=float(rng.uniform(21, 28) % 24 if night else rng.uniform(6, 16)), hours=hours, faults=faults or SensorFaults())
            trip = drive(plan, rng)
            at = decision_seconds(trip)
            if not len(at):
                continue
            xs.append(rows(trip.readings, plan.start_hour, base, at))
            for h in HORIZONS:
                ys[h].append(horizon_labels(trip.events, at, h))
            who.append(np.full(len(at), int(d.id[1:])))
            which.append(np.full(len(at), k))
            when.append(at)
            kss.append(trip.hidden["kss"][at])
    cat = np.concatenate
    return Fleet(cat(xs), {h: cat(v) for h, v in ys.items()}, cat(who), cat(which), cat(when), cat(kss))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("out")
    p.add_argument("--drivers", type=int, default=60)
    p.add_argument("--trips", type=int, default=4)
    p.add_argument("--hours", type=float, default=5.0)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--no-personal", action="store_true", help="no enrolment trip, so no personal baseline")
    p.add_argument("--noise", type=float, default=1.0)
    p.add_argument("--dropout", type=float, default=0.0)
    p.add_argument("--drift", type=float, default=0.0)
    p.add_argument("--freeze", type=float, default=0.0)
    p.add_argument("--delay", type=int, default=0)
    a = p.parse_args()
    faults = SensorFaults(dropout=a.dropout, noise=a.noise, drift_per_hour=a.drift, freeze_chance=a.freeze, delay_s=a.delay)
    f = build(a.drivers, a.trips, a.hours, a.seed, faults=faults, personal=not a.no_personal)
    f.save(a.out)
    print(f"{len(f.x)} decisions, {len(set(f.driver))} drivers, event rate " + ", ".join(f"{h}s {v.mean():.3f}" for h, v in f.y.items()))
