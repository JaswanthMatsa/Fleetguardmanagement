"""
Study E, the main one. Can an alarm keep a false-alarm budget for drivers it has never seen?   python ml/experiments/alarm_budget.py

58 real people (UTA-RLDD blink streams). 400 times: 26 people train the evidence model, 20 set the threshold, 12 test.
Every method uses the same evidence, so only the way the threshold is chosen differs.
"""
import json
import os
import time

import numpy as np
from common import r, save
from drowsiness import BASE, COLS, load, logistic, lgbm
from fleetguard_ml import alarm_budget as ab
from fleetguard_ml.paths import ARTIFACTS, ML, SEED
from joblib import Parallel, delayed
from sklearn.metrics import roc_auc_score
from train_blinks import balance

REPEATS = int(os.getenv("REPEATS", "400"))
BUDGETS = [0.05, 0.1, 0.2, 0.3]  # share of alert blocks that may alarm
MAIN = 0.1
GRID = np.concatenate([[1e-9], np.geomspace(0.02, 200, 400)])
GAMMAS, KAPPAS = (0.0, 0.8, 0.95), (0.0, 0.5, 1.0, 2.0)
DURATION = [c for c in BASE if c.startswith("duration")]
OURS, PEAK = "Alarm Budget (ours)", "Conformal, one score per recording"
LENGTHS = (1, 2, 4, 8, 12)


def streams(d):
    x, y, person, _ = d
    return {int(p): {int(c): x[(person == p) & (y == c)] for c in (0, 5, 10)} for p in np.unique(person)}


def fit(people, s, idx, kind):
    x = np.concatenate([s[p][c][:, idx] for p in people for c in (0, 10)])
    y = np.concatenate([np.full(len(s[p][c]), c) for p in people for c in (0, 10)])
    g = np.concatenate([np.full(len(s[p][c]), p) for p in people for c in (0, 10)])
    m = logistic(C=0.03) if kind == "logistic" else lgbm(n_estimators=80, learning_rate=0.05, num_leaves=5, min_child_samples=100, reg_lambda=10)
    w = balance(y, g)
    m.fit(x, y == 10, **({"logisticregression__sample_weight": w} if kind == "logistic" else {"sample_weight": w}))

    def evidence(v):
        p = np.clip(m.predict_proba(v[:, idx])[:, 1], 1e-3, 1 - 1e-3)
        return np.log(p / (1 - p))
    return m, evidence


def out_of_fold(people, s, idx, kind, rng):
    out = {}
    for part in np.array_split(rng.permutation(people), 3):
        _, ev = fit([p for p in people if p not in part], s, idx, kind)
        for p in part:
            out[p] = {c: ev(s[p][c]) for c in (0, 10)}
    return out


def tune(ev, people, accumulate, block):
    """Leak and drift that best tell drowsy blocks from alert ones, on training people only. Every person weighs the same."""
    best = None
    for g in GAMMAS if accumulate else (0.0,):
        for k in KAPPAS if accumulate else (0.0,):
            v, y, w = [], [], []
            for p in people:
                for c in (0, 10):
                    b = ab.block_peaks(ev[p][c], g, k, block)
                    v.append(b); y.append(np.full(len(b), c == 10)); w.append(np.full(len(b), 1 / len(b)))
            a = roc_auc_score(np.concatenate(y), np.concatenate(v), sample_weight=np.concatenate(w))
            if best is None or a > best[0]:
                best = (a, g, k)
    return best[1:]


def score(pk, people, lam, block=ab.BLOCK):
    """pk[person][state] = block peaks."""
    out = {"false_alarms": float(np.mean([(pk[p][0] >= lam).mean() for p in people])), "drivers_disturbed": float(np.mean([(pk[p][0] >= lam).any() for p in people]))}
    for c, name in ((10, "drowsy"), (5, "low_vigilance")):
        out[f"{name}_blocks"] = float(np.mean([(pk[p][c] >= lam).mean() for p in people]))
        out[f"{name}_people"] = float(np.mean([(pk[p][c] >= lam).any() for p in people]))
    out["same_time"] = float(np.mean([(pk[p][10][: len(pk[p][0])] >= lam).any() for p in people]))
    first = [int(np.argmax(pk[p][10] >= lam)) for p in people if (pk[p][10] >= lam).any()]
    out["delay"] = [(f + 1) * block * ab.STEP for f in first]
    return out


def one(seed, s):
    order = np.random.default_rng([SEED, seed]).permutation(list(s))
    tr, ca, te = order[:26], order[26:46], order[46:]
    res = {}

    def variant(cols, kind="logistic", accumulate=True, block=ab.BLOCK):
        idx = [COLS.index(c) for c in cols]
        g, k = tune(out_of_fold(tr, s, idx, kind, np.random.default_rng([SEED, seed, 1])), tr, accumulate, block)
        _, f = fit(tr, s, idx, kind)
        ev = {p: {c: f(s[p][c]) for c in (0, 5, 10)} for p in s}
        return ev, g, k, {p: {c: ab.block_peaks(ev[p][c], g, k, block) for c in (0, 5, 10)} for p in s}

    curves = lambda pk, who: np.array([ab.loss_curve(pk[p][0], GRID) for p in who])  # noqa: E731

    def quantile(v, a):
        v, i = np.sort(v), int(np.ceil((len(v) + 1) * (1 - a)))
        return v[i - 1] + 1e-9 if i <= len(v) else np.inf

    ev, g, k, pk = variant(COLS)
    cal, trn = curves(pk, ca), curves(pk, tr)
    for b in BUDGETS:
        lam = {
            "Tuned on the training drivers": ab.threshold(trn, GRID, b, correction=False),
            "Tuned on held-out drivers": ab.threshold(cal, GRID, b, correction=False),
            "Conformal, blocks as the unit": quantile(np.concatenate([pk[p][0] for p in ca]), b),
            PEAK: quantile([pk[p][0].max() for p in ca], b),
            OURS: ab.threshold(cal, GRID, b),
        }
        for name, t in lam.items():
            res[name, b] = score(pk, te, t)
            if name in (PEAK, OURS):  # what each of the two promises, as trips get longer
                res["length", name, b] = [[(float((pk[p][0][:n] >= t).any()), float((pk[p][0][:n] >= t).mean())) for p in te if len(pk[p][0]) >= n] for n in LENGTHS]
    # Without the restart: one running total for the whole recording, a reset after each alarm, alarms counted per block of time.
    def running(e, lam):
        t, n = 0.0, 0
        for v in e:
            t = max(0.0, g * t + v - k)
            if t >= lam:
                t, n = 0.0, n + 1
        return n / max(1, len(e) // ab.BLOCK)
    coarse = GRID[::8]
    raw = np.array([[running(ev[p][0], t) for t in coarse] for p in ca])
    res["not monotone"] = float(np.mean((np.diff(raw, axis=1) > 1e-9).any(1)))
    res["Fixed 0.5 probability"] = score({p: {c: ab.block_peaks(ev[p][c], 0, 0) for c in (0, 5, 10)} for p in te}, te, 1e-9)
    j = COLS.index("duration_mean")
    res["Blink-length rule used before"] = score({p: {c: ab.block_peaks(s[p][c][:, j], 0, 0) for c in (0, 5, 10)} for p in te}, te, 0.8)
    plain = {p: {c: ab.block_peaks(s[p][c][:, j], 0, 0) for c in (0, 5, 10)} for p in s}  # no learned model at all
    for b in BUDGETS:
        res["Average blink length, no model", b] = score(plain, te, ab.threshold(curves(plain, np.concatenate([tr, ca])), GRID, b))  # nothing to train, so all 46 people calibrate
    for name, kw in {"No accumulation": dict(cols=COLS, accumulate=False), "Blocks half as long": dict(cols=COLS, block=5), "Blocks twice as long": dict(cols=COLS, block=20), "LightGBM evidence": dict(cols=COLS, kind="lightgbm"),
                     "Without trend features": dict(cols=BASE), "Blink length only (camera version)": dict(cols=DURATION)}.items():
        *_, p2 = variant(**kw)
        c2, size = curves(p2, ca), kw.get("block", ab.BLOCK)
        for b in BUDGETS:
            res[name, b] = score(p2, te, ab.threshold(c2, GRID, b * size / ab.BLOCK), size)  # same alarms per blink
    return res


def rows(res, keys, b, scale=None):
    out = []
    for key in keys:
        got = [x[key] if b is None else x[key, b] for x in res]
        col = lambda n: np.array([g[n] for g in got])  # noqa: E731
        k = (scale or {}).get(key, 1.0)
        fa = col("false_alarms") * k
        se = fa.std(ddof=1) / np.sqrt(len(fa))  # Monte Carlo error over the random splits
        delays = np.concatenate([g["delay"] for g in got])
        out.append({"method": key, "false_alarms": r(fa.mean()), "monte_carlo_se": r(se), "over_budget": bool(b is not None and fa.mean() - 2 * se > b), "drivers_disturbed": r(col("drivers_disturbed").mean(), 3),
                    "drowsy_blocks_caught": r(col("drowsy_blocks").mean(), 3), "drowsy_people_caught": r(col("drowsy_people").mean(), 3), "drowsy_people_same_time": r(col("same_time").mean(), 3),
                    "low_vigilance_people": r(col("low_vigilance_people").mean(), 3), "median_blinks_to_alarm": float(np.median(delays)) if len(delays) else None})
    return out


def deploy(s):
    """
    What the live camera uses: average blink length against the driver's own usual, in blocks. The ablation shows that it
    matches the learned model when only blink length is available, and with nothing to train all 58 people can certify it.
    """
    j = COLS.index("duration_mean")
    peaks = {p: ab.block_peaks(s[p][0][:, j], 0, 0) for p in s}
    cal = np.array([ab.loss_curve(v, GRID) for v in peaks.values()])
    levels = {name: {"budget": b, "alerts_per_hour_at_most": r(ab.per_hour(b), 1), "threshold": r(ab.threshold(cal, GRID, b))} for name, b in (("quiet", 0.03), ("balanced", 0.05), ("early", 0.1))}
    out = {"signal": "mean of the last 30 blink lengths, in standard deviations above the driver's own usual", "window": ab.WINDOW, "step": ab.STEP, "block": ab.BLOCK, "calibration_drivers": len(s), "levels": levels}
    ARTIFACTS.mkdir(exist_ok=True)
    text = json.dumps(out, indent=1) + "\n"
    (ARTIFACTS / "alarm_budget.json").write_text(text)
    (ML.parent / "backend" / "src" / "config" / "alarm-budget.json").write_text(text)  # the backend decides alerts by itself
    return out


def main():
    s = streams(load())
    res = Parallel(4)(delayed(one)(i, s) for i in range(REPEATS))
    methods = ["Tuned on the training drivers", "Tuned on held-out drivers", "Conformal, blocks as the unit", PEAK, OURS]
    parts = [OURS, "No accumulation", "Blocks half as long", "Blocks twice as long", "LightGBM evidence", "Without trend features", "Blink length only (camera version)", "Average blink length, no model"]
    size = {"Blocks half as long": 2.0, "Blocks twice as long": 0.5}
    n_blocks = [max(1, len(v[0]) // ab.BLOCK) for v in s.values()]
    longer = {}
    for b in (0.1, 0.2):
        longer[str(b)] = {}
        for name in (PEAK, OURS):
            longer[str(b)][name] = []
            for i, n in enumerate(LENGTHS):
                v = np.array([t for x in res for t in x["length", name, b][i]], float).reshape(-1, 2)
                longer[str(b)][name].append({"blocks": n, "any_false_alarm": r(v[:, 0].mean(), 3), "blocks_with_false_alarm": r(v[:, 1].mean(), 3)})
    e = np.random.default_rng(0).normal(size=20000)
    t = time.perf_counter(); ab.block_peaks(e, 0.9, 0.5); us = (time.perf_counter() - t) / len(e) * 1e6
    dep = deploy(s)
    out = {
        "data": {"name": "UTA-RLDD blink streams", "real": True, "people": len(s), "alert_blocks_median": float(np.median(n_blocks)), "alert_blocks_range": [min(n_blocks), max(n_blocks)], "people_with_at_least": {str(n): int(sum(b >= n for b in n_blocks)) for n in LENGTHS}},
        "protocol": f"{REPEATS} random splits of people: 26 train, 20 calibrate, 12 test", "unit": "one block = 20 blinks, about 80 seconds at 15 blinks a minute", "budgets": BUDGETS, "main_budget": MAIN,
        "by_budget": {str(b): rows(res, methods, b) for b in BUDGETS}, "fixed_rules": rows(res, ["Fixed 0.5 probability", "Blink-length rule used before"], None),
        "ablation": {str(b): rows(res, parts, b, size) for b in BUDGETS}, "without_restart_not_monotone": r(np.mean([x["not monotone"] for x in res]), 3),
        "longer_trips": longer, "drivers_needed": [{"budget": b, "per_hour": r(ab.per_hour(b), 2), "drivers": ab.drivers_needed(b)} for b in (0.2, 0.1, 0.05, 0.02, 0.01)],
        "microseconds_per_look": r(us, 2), "deployed": dep,
        "limits": ["People sat at home; nobody was driving.", "Each person's usual comes from the alert recording, so catching drowsy recordings is optimistic. The false-alarm results do not use the drowsy recordings.",
                   "The promise is an average over new drivers who resemble the calibration group. It is not a promise for each single driver.", "Most alert recordings are short, so trips of hours have not been observed.",
                   "The version in the app was chosen after seeing the ablation, and it was calibrated on published blink measurements, not on FleetGuard's own camera. It must be recalibrated on real drivers before anyone relies on the promise."],
    }
    save("alarm_budget", out)
    print(out["data"], out["without_restart_not_monotone"], out["microseconds_per_look"], dep["levels"])
    show = lambda m: print("  %-38s fa %.3f ±%.3f %s disturbed %.2f blocks %.2f people %.2f same %.2f low %.2f delay %s" % (m["method"], m["false_alarms"], m["monte_carlo_se"], "OVER" if m["over_budget"] else "    ", m["drivers_disturbed"], m["drowsy_blocks_caught"], m["drowsy_people_caught"], m["drowsy_people_same_time"], m["low_vigilance_people"], m["median_blinks_to_alarm"]))  # noqa: E731
    for m in out["fixed_rules"]:
        show(m)
    for b in BUDGETS:
        print("budget", b)
        for m in out["by_budget"][str(b)] + out["ablation"][str(b)][1:]:
            show(m)
    print(json.dumps(longer))


if __name__ == "__main__":
    main()
