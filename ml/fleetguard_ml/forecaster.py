"""
The fatigue forecast the app runs: how likely this driver is to close their eyes within the next minute.

The caller sends the last two minutes of readings, one value a second, exactly as the sensors gave them, gaps and
all. The features are then built by the same code that trained the model (sim/features.py), so the live path and the
training path can never drift apart.

Three things come back: a calibrated probability, whether the model is sure enough to be acted on, and the few
readings that moved this particular decision, from exact TreeSHAP.
"""
from __future__ import annotations

import json

import numpy as np

from .paths import ARTIFACTS
from .serving import CAMERA_CHANNELS, SERVED_CHANNELS
from .sim.features import Baseline, STATS, WINDOW_S
from .sim.sensors import CHANNELS

PLAIN = {
    "blink_ms": "Blinks getting longer", "blink_rate": "Blink rate", "perclos": "Eyes closed longer", "ear": "Eyes less open",
    "mar": "Mouth open, yawning", "yawn_rate": "Yawning more often", "steer_reversals": "More steering corrections",
    "steer_sd": "Steering less steady", "speed": "Speed", "accel": "Acceleration", "rpm": "Engine revs", "engine_temp": "Engine temperature",
    "seen": "How much the camera saw", "hours_driven": "Hours at the wheel", "hour_sin": "Time of day", "hour_cos": "Time of day",
}


class Drift:
    """
    Has the world stopped looking like the training data?

    Every live row is counted into the bins the training rows defined, and the population stability index compares
    the two shapes. The usual reading of it is that under 0.1 is the same population, 0.1 to 0.25 is worth watching,
    and above 0.25 has moved. Counters only, so it costs a few hundred numbers and no stored driving.
    """
    WATCH, MOVED = 0.1, 0.25

    def __init__(self, edges: list[list[float]], names: list[str]):
        self.edges = [np.array(e, float) for e in edges]
        self.names = names
        self.counts = np.zeros((len(edges), 10))
        self.seen = 0

    def add(self, row: np.ndarray):
        self.seen += 1
        for i, value in enumerate(row):
            if np.isfinite(value):
                self.counts[i, int(np.searchsorted(self.edges[i], value))] += 1

    def report(self, least=400) -> dict:
        """Null until enough live rows have been seen for the comparison to mean anything."""
        if self.seen < least:
            return {"ready": False, "rows_seen": self.seen, "rows_needed": least}
        expected = np.full(10, 0.1)                     # the training deciles, by construction
        share = self.counts / np.maximum(self.counts.sum(1, keepdims=True), 1)
        psi = ((share - expected) * np.log(np.maximum(share, 1e-6) / expected)).sum(1)
        worst = np.argsort(-psi)[:5]
        return {
            "ready": True, "rows_seen": self.seen, "worst": round(float(psi[worst[0]]), 3),
            "moved": bool(psi[worst[0]] >= self.MOVED), "watch": bool(self.WATCH <= psi[worst[0]] < self.MOVED),
            "features": [{"feature": self.names[i], "psi": round(float(psi[i]), 3)} for i in worst],
        }


class Forecaster:
    """Loads once at start-up. `available` is false when the files are missing, and the service says so."""

    def __init__(self, folder=ARTIFACTS):
        self.available = False
        try:
            import lightgbm
            self.meta = json.loads((folder / "forecast_meta.json").read_text())
            self.model = lightgbm.Booster(model_file=str(folder / "forecast_model.txt"))
            self.steps = np.array(self.meta["calibration"], float)
            names = self._all_names()
            self.keep = [i for i, n in enumerate(names) if n in set(self.meta["features"])]
            self._camera = [names.index(f"{c}_mean") for c in self.meta.get("camera_channels", CAMERA_CHANNELS)]
            bins = self.meta.get("reference_bins")
            self.drift = Drift(bins, self.meta["features"]) if bins else None
            self.available = True
        except Exception as e:
            print(f"[forecast] not loaded: {e}")

    @staticmethod
    def _all_names():
        from .sim.features import NAMES
        return list(NAMES)

    def calibrate(self, p: float) -> float:
        """The isotonic steps the calibration drivers produced, as a lookup."""
        x, y = self.steps[:, 0], self.steps[:, 1]
        return float(np.interp(p, x, y, left=y[0], right=y[-1]))

    def predict(self, window: dict[str, list], start_hour: float, hours_driven: float, baseline: dict | None = None) -> dict:
        """
        window: channel name -> the last `window_s` values, oldest first. None where the sensor saw nothing.
        baseline: this driver's own usual, as {"middle": [...], "spread": [...]} over the served channels.
        """
        m = np.full((WINDOW_S, len(CHANNELS)), np.nan)
        for i, name in enumerate(CHANNELS):
            values = window.get(name)
            if values:
                v = np.array([np.nan if x is None else float(x) for x in values], float)[-WINDOW_S:]
                m[WINDOW_S - len(v):, i] = v
        base = Baseline.unknown()
        if baseline:
            for i, name in enumerate(CHANNELS):
                if name in SERVED_CHANNELS and name in baseline.get("middle", {}):
                    base.middle[i], base.spread[i] = baseline["middle"][name], max(baseline["spread"].get(name, 1.0), 1e-6)

        from .sim.features import rows

        class _Readings:  # rows() wants something with .matrix()
            matrix = staticmethod(lambda channels=None: m)

        full = rows(_Readings(), start_hour - hours_driven, base, np.array([WINDOW_S - 1]))
        row = full[:, self.keep]
        # Without the camera this model is worth nothing: measured at chance when its readings go (study F2).
        # So when they are unusable it says so, rather than dressing up the engine readings as a fatigue score.
        unsure = bool(np.isnan(full[0, self._camera]).all())
        if self.drift is not None:
            self.drift.add(row[0])
        contrib = self.model.predict(row, pred_contrib=True, num_threads=1)[0]
        raw = float(1 / (1 + np.exp(-contrib.sum())))
        probability = self.calibrate(raw)
        return {
            "probability": None if unsure else round(probability, 4), "raw": round(raw, 4), "horizon_s": self.meta["horizon_s"],
            "alarm": bool(raw >= self.meta["alarm_threshold"]) and not unsure, "unsure": unsure,
            "seen": round(float(np.isfinite(m[:, [CHANNELS.index(c) for c in SERVED_CHANNELS]]).mean()), 3),
            "reasons": self._reasons(contrib[:-1]), "trained_on": self.meta["trained_on"],
        }

    def _reasons(self, shap) -> list[dict]:
        """The channels that moved this decision, in plain words. One line per channel, strongest first."""
        names = self.meta["features"]
        by_channel: dict[str, float] = {}
        for value, name in zip(shap, names):
            channel = name.rsplit("_", 1)[0] if name.rsplit("_", 1)[-1] in STATS else name
            by_channel[channel] = by_channel.get(channel, 0.0) + float(value)
        best = sorted(by_channel.items(), key=lambda kv: -abs(kv[1]))[:5]
        return [{"factor": PLAIN.get(k, k), "feature": k, "impact": round(v, 4), "status": "ELEVATED" if v > 0.05 else "NORMAL"} for k, v in best]
