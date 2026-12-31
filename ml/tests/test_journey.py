"""Journey planning: breaks spread over hours, from the published alertness model. Never the minute-ahead forecast."""
import pytest

from fleetguard_ml.sim.journey import plan


def test_short_rested_daytime_trip_needs_no_break():
    p = plan(depart_hour=10, slept=8, driven=0, drive_min=80)
    assert p["breaks"] == [] and p["advice"] == "ready"


def test_breaks_come_at_least_every_two_hours():
    p = plan(depart_hour=8, slept=8, driven=0, drive_min=420)
    at = [0, *[b["at"] for b in p["breaks"]], 420]
    assert all(b - a <= 125 for a, b in zip(at, at[1:]))


def test_late_departure_after_short_sleep_is_flagged():
    p = plan(depart_hour=22, slept=5, driven=2, drive_min=290)
    assert p["advice"] in ("care", "rest") and "sleep" in p["reasons"] and len(p["breaks"]) >= 2


def test_hardly_any_sleep_means_rest_first():
    assert plan(depart_hour=23, slept=2, driven=6, drive_min=300)["advice"] == "rest"


def test_less_sleep_never_leaves_the_driver_more_alert():
    peaks = [plan(depart_hour=20, slept=s, driven=0, drive_min=360)["peak"] for s in (4, 6, 8)]
    assert peaks == sorted(peaks, reverse=True)


def test_earlier_driving_brings_the_first_break_forward():
    first = lambda d: plan(depart_hour=9, slept=8, driven=d, drive_min=400)["breaks"][0]["at"]
    assert first(3) < first(0)


def test_very_long_trips_include_a_night_off():
    p = plan(depart_hour=7, slept=8, driven=0, drive_min=1300)
    assert any(b["kind"] == "overnight" and b["rest"] >= 420 for b in p["breaks"])


@pytest.mark.parametrize("hour", range(24))
def test_nobody_leaves_an_overnight_stop_before_six(hour):
    clock, last = float(hour), 0
    for b in plan(depart_hour=hour, slept=8, driven=0, drive_min=1300)["breaks"]:
        clock += (b["at"] - last) / 60 + b["rest"] / 60
        last = b["at"]
        if b["kind"] == "overnight":
            assert 5.9 <= clock % 24


def test_a_chosen_stop_replaces_the_break_next_to_it():
    free = plan(depart_hour=8, slept=8, driven=0, drive_min=300)["breaks"]
    p = plan(depart_hour=8, slept=8, driven=0, drive_min=300, stops=[{"at": free[0]["at"] + 9, "rest": 40}])
    assert p["breaks"][0] == {"at": free[0]["at"] + 9, "rest": 40, "kind": "break", "stop": 0}
    assert len(p["breaks"]) == len(free)


@pytest.mark.parametrize("hour", range(24))
def test_any_hour_gives_a_plan_that_moves_forward(hour):
    p = plan(depart_hour=hour + 0.5, slept=6, driven=1, drive_min=900)
    at = [b["at"] for b in p["breaks"]]
    assert at == sorted(set(at)) and all(0 < a < 900 for a in at) and len(at) < 16
