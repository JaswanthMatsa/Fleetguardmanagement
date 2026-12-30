"""
Study G. Which alarm policy is worth having?      python ml/experiments/alarm_policy.py

The forecast of study F gives a number every five seconds. A policy turns that stream into the few alarms a driver
will actually hear. Five are compared on the same scores, the same drivers and the same budget of two false alarms
an hour, so the only difference is the rule:

  fixed        alarm whenever the score passes a threshold
  cooldown     the same, but silent for a while after each alarm
  adaptive     the threshold follows this driver's own recent scores
  persistence  alarm only when the score stays high, so one noisy reading cannot fire it
  proposed     persistence, plus: hold back while the score is uncertain, and alarm sooner when risk is climbing fast

Every policy must let a critical event through. A driver whose eyes are already shut is warned at once, whatever the
policy says, and that override is tested rather than assumed.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import ci, r, save  # noqa: E402
from fleetguard_ml.alarm_policy import POLICIES, Signals, run_policy  # noqa: E402
from fleetguard_ml.evaluation import events  # noqa: E402
from fleetguard_ml.paths import DATA, SEED  # noqa: E402
from fleetguard_ml.sim.dataset import Fleet  # noqa: E402

HORIZON = 60
BUDGET = 2.0  # false alarms an hour


def trips_of(fleet, scores, drivers):
    """One entry per trip: the scores, the seconds, the microsleeps and whether the eyes were shut."""
    out = []
    for d in drivers:
        for t in np.unique(fleet.trip[fleet.driver == d]):
            rows = (fleet.driver == d) & (fleet.trip == t)
            y, sec = fleet.y[HORIZON][rows], fleet.second[rows]
            ends = sec[np.flatnonzero(np.diff(np.r_[y, 0]) == -1)] + 2
            out.append(Signals(score=scores[rows], second=sec, events=ends, driver=int(d), trip=int(t)))
    return out


def measure(trips, policy, setting) -> dict:
    total = {"alarms": 0, "false_alarms": 0, "events": 0, "caught": 0, "hours": 0.0}
    leads, late = [], []
    for s in trips:
        fired = run_policy(policy, s, setting)
        e = events(s.events, s.second, 5, HORIZON, fired.astype(float), 0.5, hold_s=0)
        for k in total:
            total[k] += e[k]
        if e["median_lead_s"] is not None:
            leads.append(e["median_lead_s"])
        late.append(e["redundant_per_event"])
    hours = max(total["hours"], 1e-9)
    return {"alarms": total["alarms"], "false_alarms_per_hour": r(total["false_alarms"] / hours, 3),
            "caught_share": r(total["caught"] / max(total["events"], 1)), "missed_rate": r(1 - total["caught"] / max(total["events"], 1)),
            "median_lead_s": r(float(np.median(leads)), 1) if leads else None, "redundant_per_event": r(float(np.mean(late)), 3),
            "events": total["events"], "hours": r(hours, 1)}


def tune(trips, policy) -> float:
    """The most sensitive setting whose false alarms stay inside the budget, measured on tuning drivers only."""
    best = None
    for setting in POLICIES[policy].settings:
        got = measure(trips, policy, setting)
        if got["false_alarms_per_hour"] <= BUDGET:
            best = setting if best is None else best
    return best if best is not None else POLICIES[policy].settings[-1]


def main():
    fleet = Fleet.load(DATA / "fleet.npz")
    scores = np.load(DATA / "forecast_scores.npz")[f"LightGBM|{HORIZON}"][:, 1]
    ids = np.random.default_rng(SEED).permutation(np.unique(fleet.driver))
    tune_ids, test_ids = ids[: len(ids) // 2], ids[len(ids) // 2:]
    tuning, testing = trips_of(fleet, scores, tune_ids), trips_of(fleet, scores, test_ids)

    rows, settings = [], {}
    for name in POLICIES:
        settings[name] = tune(tuning, name)
        got = measure(testing, name, settings[name])
        rows.append({"policy": name, "setting": r(settings[name], 5), **got})
        print(name, got, flush=True)

    # The critical override: eyes already shut must always ring, even while a policy is holding back.
    override = []
    for name in POLICIES:
        forced = 0
        for s in testing:
            shut = np.zeros(len(s.score), bool)
            shut[:: max(1, len(s.score) // 5)] = True  # pretend the camera reported closed eyes at these moments
            fired = run_policy(name, s, settings[name], critical=shut)
            forced += int(np.all(fired[shut]))
        override.append({"policy": name, "trips_where_critical_always_rang": forced, "trips": len(testing)})

    rng = np.random.default_rng(SEED)
    boot = {}
    for name in POLICIES:
        got = [measure([testing[i] for i in rng.integers(0, len(testing), len(testing))], name, settings[name]) for _ in range(40)]
        boot[name] = {"false_alarms_per_hour_95ci": ci([g["false_alarms_per_hour"] for g in got]), "caught_share_95ci": ci([g["caught_share"] for g in got])}

    save("alarm_policy", {
        "data": {"name": "Simulated fleet, forecast scores from study F", "real": False, "horizon_s": HORIZON,
                 "budget_false_alarms_per_hour": BUDGET, "tuning_drivers": len(tune_ids), "test_drivers": len(test_ids)},
        "policies": rows, "uncertainty": boot, "critical_override": override,
        "limits": ["Scores come from the simulated fleet, so the ordering of policies may differ on real drivers.",
                   "The budget is met on tuning drivers; the test column shows what that buys on unseen ones."],
    })


if __name__ == "__main__":
    main()
