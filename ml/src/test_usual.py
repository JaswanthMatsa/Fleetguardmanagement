"""
Does "blinks longer than your own usual" tell a drowsy person from an alert one?  python ml/src/test_usual.py

This is the rule in backend/src/services/blink.service.ts. Data: UTA-RLDD blink measurements (see train_blinks.py),
already expressed against each person's own usual, which its authors took from separate footage of the same alert video.
The limit is chosen on four folds and tested on the fifth. Longer videos get more chances to warn, so every
person's drowsy video is also cut to the length of their alert one.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from train_blinks import COMMIT, ML, fetch  # noqa: E402

STATES = {"alert": 0, "low_vigilance": 5, "drowsy": 10}


def load():
    """{person: {state: mean blink length over each run of 30 blinks, in standard deviations}}, and folds."""
    people, folds = {}, {}
    for fold in range(1, 6):
        x, y = fetch(f"BlinksTest_30_Fold{fold}.npy"), fetch(f"LabelsTest_30_Fold{fold}.npy").ravel()
        person = np.concatenate([[0], np.cumsum(np.diff(y) < 0)])
        z = np.clip(x[:, :, 2], -50, 50).mean(1)
        for p in np.unique(person):
            people[fold, p] = {s: z[(person == p) & (y == c)] for s, c in STATES.items()}
            folds[fold, p] = fold
    return people, folds


def warned(people, ids, state, limit):
    return np.mean([(people[i][state] >= limit).any() for i in ids if len(people[i][state])])


def main():
    people, folds = load()
    rng = np.random.default_rng(0)
    limits, full, matched = {}, {s: [] for s in STATES}, {s: [] for s in STATES}
    for f in range(1, 6):
        train = [i for i in people if folds[i] != f]
        k = limits[f] = float(next(k for k in np.arange(0, 20, 0.05) if warned(people, train, "alert", k) <= 0.1))
        for i in (i for i in people if folds[i] == f):
            n = len(people[i]["alert"])
            for s in STATES:
                z = people[i][s]
                full[s].append((z >= k).any())
                starts = rng.integers(0, max(1, len(z) - n + 1), 200)
                matched[s].append(np.mean([(z[a:a + n] >= k).any() for a in starts]))
    report = {
        "rule": "mean length of the last 30 blinks, in standard deviations above the person's own usual",
        "source_commit": COMMIT, "people": len(people), "limit_per_fold": {k: round(v, 2) for k, v in limits.items()},
        "people_warned_same_viewing_time": {s: round(float(np.mean(v)), 2) for s, v in matched.items()},
        "people_warned_whole_video": {s: round(float(np.mean(v)), 2) for s, v in full.items()},
        "limits": [
            "People sat at home, not driving.",
            "Usual and alert come from one recording, drowsy from another, so part of the gap may be the recording.",
            "Our camera times blinks its own way; only the comparison with usual carries over, and it has not been tested on drivers.",
        ],
    }
    with open(os.path.join(ML, "USUAL_BLINK_RESULTS.json"), "w") as out:
        json.dump(report, out, indent=2)
        out.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
