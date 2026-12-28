"""
Air pressure system failure risk, learned from real Scania trucks.

FleetGuard's own vehicles do not send the 170 Scania sensors, so the app replays records from the dataset's test set.
Every reply says so. The outcome of each replayed truck is known, which lets the reader check the model's answer.
"""
import json
import zlib

from .aps_features import label
from .paths import ARTIFACTS


class MaintenanceModel:
    def __init__(self, folder=ARTIFACTS):
        self.booster = self.meta = None
        try:
            import lightgbm
            if (folder / "aps_model.txt").exists():
                self.booster = lightgbm.Booster(model_file=str(folder / "aps_model.txt"))
                self.meta = json.loads((folder / "aps_meta.json").read_text())
        except Exception as e:
            print(f"[maintenance] model not loaded: {e}")

    @property
    def available(self):
        return self.booster is not None

    def assess(self, vehicle: str) -> dict:
        if not self.available:
            return {"available": False, "reason": "The Scania model has not been trained yet. Run ml/experiments/maintenance_aps.py."}
        import numpy as np
        records, names = self.meta["records"], self.meta["features"]
        rec = records[zlib.crc32(vehicle.encode()) % len(records)]  # the same vehicle always replays the same record
        x = np.array([[np.nan if v is None else v for v in rec["values"]]])
        c = self.booster.predict(x, pred_contrib=True, num_threads=1)[0]
        p, t = float(1 / (1 + np.exp(-c.sum()))), self.meta["threshold"]
        order = np.argsort(-np.abs(c[:-1]))[:8]
        return {
            "available": True, "component": "Air pressure system", "failure_score": p, "alarm_threshold": t, "alarm": p >= t,
            "percentile": int(np.searchsorted(self.meta["score_quantiles"], p)), "base_rate": self.meta["base_rate"], "base_value": round(float(c[-1]), 3),
            "contributions": [{"feature": names[i], "label": label(names[i]), "value": rec["values"][i], "impact": round(float(c[i]), 3)} for i in order],
            "other_features": round(float(c[:-1].sum() - c[order].sum()), 3),
            "replay": {"test_row": rec["test_row"], "actually_failed": rec["failed"], "note": "Sensor record replayed from the Scania test set. It is not data from this vehicle."},
        }
