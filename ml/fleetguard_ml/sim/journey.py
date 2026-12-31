"""
Where to rest on a journey of several hours, from the same alertness model that drives the virtual fleet.

This is a plan made before departure. It knows only what the traveller typed in, steps through the trip five minutes at
a time and costs well under a millisecond per hour of road. It is not the minute-ahead forecast in forecaster.py: that
one needs live readings and says nothing about the hours to come, so neither is ever used in place of the other.
"""
from __future__ import annotations

from .alertness import Alertness, SleepHistory

STEP = 5                 # minutes
STRETCH = 120            # a break at least every two hours, the usual advice to drivers
SLEEPY = 7.0             # KSS "sleepy, but no effort to stay awake": time to stop
VERY_SLEEPY = 7.8
GAP = 75                 # sleepiness alone does not ask for another stop sooner than this
LAST = 30                # no stop this close to the destination
WAKING = 10              # of a nap stop, spent awake again before driving
INSTANT = 1e-6           # hours; the model counts time awake modulo a day, so never ask it about the very moment of waking
NEAR = 30                # a stop the traveller chose stands in for a suggested one this close
DAY = 8 * 60             # a day's driving, after which the plan is to sleep
NIGHT = 8 * 60           # the least that takes
MORNING = 6.0            # nobody is sent back onto the road in the middle of the night
SHORT_SLEEP, LITTLE_SLEEP = 6.0, 4.0


def _woke_at(depart_hour: float) -> float:
    """People are asked how long they slept, not when they got up. Early starts follow the alarm; anyone leaving in the
    small hours is taken to have been up since the morning before, which is the cautious reading."""
    return (depart_hour - 1) % 24 if 4 <= depart_hour < 8 else 7.0


def plan(depart_hour: float, slept: float, driven: float, drive_min: float, stops: list[dict] | None = None) -> dict:
    """`at` counts minutes of driving from the start; `rest` is minutes parked. `stops` are ones already chosen."""
    chosen = sorted(({"at": s["at"], "rest": s["rest"], "stop": i} for i, s in enumerate(stops or []) if 0 < s["at"] < drive_min), key=lambda s: s["at"])
    body = Alertness(SleepHistory(woke_at_hour=_woke_at(depart_hour), slept_hours=max(0.5, slept)))
    clock, minute = depart_hour, 0.0
    today = driven * 60                                    # driving since the last night's sleep
    since = min(STRETCH / 2, driven * 15)                  # earlier driving shortens the first stretch
    start = peak = body.kss(clock % 24)
    breaks: list[dict] = []

    def rest(minutes: float, kind: str, **more) -> None:
        nonlocal body, clock, since, today
        breaks.append({"at": round(minute), "rest": round(minutes), "kind": kind, **more})
        if kind == "overnight":                            # a real night: bed soon after stopping, up an hour before leaving
            body = Alertness(SleepHistory(woke_at_hour=(clock + minutes / 60 - 1) % 24, slept_hours=min(8.0, minutes / 60 - 1)))
            today = 0.0
        else:
            # A nap leaves its last ten minutes to wake up properly.
            asleep = max(0.0, minutes - WAKING) if kind == "nap" else minutes
            body = body.rest(asleep / 60, clock % 24, nap=kind == "nap", caffeine=False)
        clock += minutes / 60 + INSTANT
        since = 0.0

    while minute < drive_min:
        if chosen and minute >= chosen[0]["at"] - 1e-9:
            s = chosen.pop(0)
            rest(s["rest"], "overnight" if s["rest"] >= 300 else "break", stop=s["stop"])
            continue
        kss, left = body.kss(clock % 24), drive_min - minute
        peak = max(peak, kss)
        soon = chosen and chosen[0]["at"] - minute <= NEAR
        if minute > 0 and left > LAST and not soon:
            if today >= DAY and left > 90:
                until = (MORNING - clock) % 24             # hours to the next morning
                rest(max(NIGHT, until * 60) if until * 60 >= NIGHT or 0 <= clock % 24 < MORNING else NIGHT, "overnight")
                continue
            if since >= STRETCH or (kss >= SLEEPY and since >= GAP):
                rest(30 if kss >= SLEEPY else 20, "nap" if kss >= SLEEPY else "break")
                continue
        step = min(STEP, left, *([chosen[0]["at"] - minute] if chosen else []))
        minute, clock, since, today = minute + step, clock + step / 60, since + step, today + step

    reasons = []
    if slept < SHORT_SLEEP:
        reasons.append("sleep")
    if driven * 60 + drive_min > DAY and not any(b["kind"] == "overnight" for b in breaks):
        reasons.append("hours")
    if peak >= SLEEPY:
        reasons.append("night")
    advice = "rest" if slept < LITTLE_SLEEP or start >= SLEEPY or peak >= VERY_SLEEPY else "care" if reasons else "ready"
    return {"advice": advice, "reasons": reasons, "breaks": breaks, "peak": round(peak, 2)}
