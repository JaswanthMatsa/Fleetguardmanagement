"""The simulation must repeat exactly, keep hidden state out of the features, and never label the past as the future."""
import numpy as np
import pytest

from fleetguard_ml.alarm_policy import POLICIES, Signals, run_policy
from fleetguard_ml.sim import Alertness, SleepHistory, TripPlan, drive, draw_drivers, draw_road
from fleetguard_ml.sim.dataset import build
from fleetguard_ml.sim.features import WINDOW_S, decision_seconds, horizon_labels
from fleetguard_ml.sim.sensors import CAMERA, CHANNELS, SensorFaults


def trip(seed=1, hours=1.5, **kw):
    rng = np.random.default_rng(seed)
    d = draw_drivers(1, rng)[0]
    return drive(TripPlan(d, draw_road(rng), start_hour=kw.pop("start_hour", 23.0), hours=hours, **kw), rng)


def test_same_seed_same_trip():
    a, b = trip(5), trip(5)
    assert np.array_equal(a.events, b.events)
    assert np.allclose(a.hidden["kss"], b.hidden["kss"])
    for c in CHANNELS:
        assert np.allclose(a.readings.values[c], b.readings.values[c], equal_nan=True)


def test_other_seed_other_trip():
    assert not np.allclose(trip(5).hidden["kss"], trip(6).hidden["kss"])


def test_dataset_repeats():
    one, two = build(n_drivers=2, trips_each=1, hours=1.0, seed=3), build(n_drivers=2, trips_each=1, hours=1.0, seed=3)
    assert np.allclose(one.x, two.x, equal_nan=True) and np.array_equal(one.y[60], two.y[60])


def test_night_is_sleepier_than_morning():
    night, morning = trip(11, start_hour=2.0), trip(11, start_hour=9.0)
    assert night.hidden["kss"].mean() > morning.hidden["kss"].mean() + 0.5


def test_sleep_debt_and_short_sleep_cost_alertness():
    rested = Alertness(SleepHistory(woke_at_hour=6, slept_hours=8, debt_hours=0))
    tired = Alertness(SleepHistory(woke_at_hour=6, slept_hours=4.5, debt_hours=4))
    assert tired.kss(20) > rested.kss(20)
    assert rested.kss(3) > rested.kss(11)   # the body clock: the small hours are worse than late morning


def test_a_nap_helps_once_the_grogginess_passes():
    before = Alertness(SleepHistory(woke_at_hour=5, slept_hours=5))
    after = before.rest(0.5, clock_hour=20, nap=True, caffeine=False)
    assert after.kss(20.55) > after.kss(21.0)         # briefly groggy on waking, as people are
    assert after.kss(21.0) < before.kss(21.0)          # and better off within the hour than if they had driven on


def test_a_break_without_a_nap_leaves_no_grogginess():
    before = Alertness(SleepHistory(woke_at_hour=5, slept_hours=5))
    after = before.rest(0.5, clock_hour=20, nap=False, caffeine=False)
    assert after.kss(20.55) == pytest.approx(before.kss(20.5), abs=0.1)


def test_rest_breaks_reduce_microsleeps():
    straight = sum(trip(s, hours=6, start_hour=1.0).events.sum() for s in (21, 22, 23))
    breaks = sum(trip(s, hours=6, start_hour=1.0, rest_every_hours=2, nap=True, caffeine=True).events.sum() for s in (21, 22, 23))
    assert breaks < straight


def test_features_hold_no_hidden_state():
    """No feature may be the hidden sleepiness in disguise. Time of day and time at the wheel are deliberate inputs,
    and over a single short trip either can track sleepiness closely, so several trips are mixed here."""
    f = build(n_drivers=4, trips_each=2, hours=1.5, seed=4)
    for i in range(f.x.shape[1]):
        column = f.x[:, i]
        ok = np.isfinite(column) & np.isfinite(f.kss)
        if ok.sum() > 100 and np.std(column[ok]) > 0:
            assert abs(np.corrcoef(column[ok], f.kss[ok])[0, 1]) < 0.999, f"{f.names[i]} is the hidden state in disguise"
    assert not any("kss" in n or "asleep" in n for n in f.names)


def test_labels_only_look_forward():
    events = np.zeros(1000, np.int8)
    events[500] = 1
    at = np.array([300, 460, 495, 499, 500, 600])
    y = horizon_labels(events, at, horizon_s=60, blank_s=2)
    assert list(y) == [0, 1, 1, 0, 0, 0]   # 499 is inside the blank, 500 and later are in the past


def test_no_decision_while_resting_or_mid_microsleep():
    t = trip(9, hours=4, start_hour=1.0, rest_every_hours=1.5)
    at = decision_seconds(t)
    assert at.min() >= WINDOW_S
    assert not t.resting[at].any() and not t.hidden["asleep"][at].any()


def test_readings_are_smooth_not_white_noise():
    """Neighbouring seconds must look alike, as a real sensor trace does."""
    v = trip(12, hours=2).readings.values["ear"]
    assert np.corrcoef(v[:-1], v[1:])[0, 1] > 0.5


@pytest.mark.parametrize("fault,check", [
    (SensorFaults(dropout=0.4), lambda a, b: np.isnan(b.readings.values["ear"]).mean() > 0.3),
    (SensorFaults(delay_s=30), lambda a, b: np.allclose(b.readings.values["ear"][30:100], a.readings.values["ear"][:70], equal_nan=True)),
    (SensorFaults(freeze_chance=0.5), lambda a, b: np.mean(np.diff(b.readings.values["ear"]) == 0) > 0.2),
    (SensorFaults(drift_per_hour=2.0), lambda a, b: b.readings.values["ear"][-200:].mean() - a.readings.values["ear"][-200:].mean() > 0),
    (SensorFaults(noise=4.0), lambda a, b: np.nanstd(np.diff(b.readings.values["ear"])) > np.nanstd(np.diff(a.readings.values["ear"]))),
])
def test_each_fault_does_what_it_says(fault, check):
    assert check(trip(31, hours=1.0), trip(31, hours=1.0, faults=fault))


def test_faults_leave_the_vehicle_sensors_alone():
    """A broken camera must not change the engine readings; only the camera channels move."""
    a, b = trip(33, hours=1.0), trip(33, hours=1.0, faults=SensorFaults(dropout=0.5, delay_s=10))
    assert np.allclose(a.readings.values["rpm"], b.readings.values["rpm"], equal_nan=True)
    assert set(CAMERA) == {c for c in CHANNELS if not np.allclose(a.readings.values[c], b.readings.values[c], equal_nan=True)}


def test_critical_events_always_ring():
    s = Signals(score=np.zeros(200), second=np.arange(200) * 5, events=np.array([100]))
    shut = np.zeros(200, bool)
    shut[[7, 50, 120]] = True
    for name in POLICIES:
        fired = run_policy(name, s, POLICIES[name].settings[-1], critical=shut)
        assert np.all(fired[shut]), f"{name} swallowed a critical event"


def test_quiet_policies_are_quieter_than_the_fixed_one():
    rng = np.random.default_rng(0)
    score = np.clip(rng.normal(0.3, 0.25, 2000), 0, 1)
    s = Signals(score=score, second=np.arange(2000) * 5, events=np.array([]))
    fixed = run_policy("Fixed threshold", s, 0.5).sum()
    for name in ("Threshold with cooldown", "Persistence", "Proposed, uncertainty aware"):
        assert run_policy(name, s, 0.5).sum() < fixed


def test_drift_notices_a_changed_world():
    """The drift check must stay quiet on the data it was built from, and speak when that data moves."""
    from fleetguard_ml.forecaster import Drift
    rng = np.random.default_rng(0)
    base = rng.normal(0, 1, (4000, 3))
    edges = [list(np.quantile(base[:, i], np.linspace(0.1, 0.9, 9))) for i in range(3)]

    same = Drift(edges, ["a", "b", "c"])
    for row in rng.normal(0, 1, (1000, 3)):
        same.add(row)
    assert same.report()["worst"] < Drift.WATCH

    moved = Drift(edges, ["a", "b", "c"])
    for row in np.column_stack([rng.normal(0, 1, 1000), rng.normal(0, 1, 1000), rng.normal(2.5, 1, 1000)]):
        moved.add(row)
    report = moved.report()
    assert report["moved"] and report["features"][0]["feature"] == "c"

    assert Drift(edges, ["a", "b", "c"]).report() == {"ready": False, "rows_seen": 0, "rows_needed": 400}


def test_drift_ignores_missing_readings():
    from fleetguard_ml.forecaster import Drift
    d = Drift([[0.0, 1.0]], ["a"])
    d.add(np.array([np.nan]))
    assert d.counts.sum() == 0 and d.seen == 1
