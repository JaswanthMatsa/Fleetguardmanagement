"""
Driver-risk scoring for the live loop: a monotone LightGBM model with exact TreeSHAP explanations.

Without the model file, or without LightGBM, it falls back to the hand-set formula and explains by removing one input
at a time. Replies always say which of the two was used.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from fleetguard_ml.paths import ARTIFACTS  # noqa: E402
from fleetguard_ml.risk_features import DEFAULTS, FEATURES, LABELS, formula  # noqa: E402

LEVELS = [
    (0.75, "CRITICAL", "Stop at the nearest safe place now and alert operations"),
    (0.50, "HIGH", "Warn the driver and tell operations"),
    (0.25, "MODERATE", "Show an advisory and keep watching"),
    (0.0, "LOW", "Normal driving. No action needed"),
]


class RiskPredictor:
    def __init__(self, model_file: Path = ARTIFACTS / "risk_model.txt"):
        self.feature_names = FEATURES
        self.model = None
        try:
            import lightgbm
            if model_file.exists():
                self.model = lightgbm.Booster(model_file=str(model_file))
        except Exception as e:  # a missing system library raises OSError, not ImportError
            print(f"[risk] model not loaded, using the formula: {e}")

    def _row(self, data: dict) -> list[float]:
        return [float(DEFAULTS[f] if data.get(f) is None else data[f]) for f in FEATURES]

    def _explain_formula(self, row):
        score = lambda r: self.heuristic_proba(*(r[FEATURES.index(f)] for f in ("speed", "ear", "mar", "steer_rate", "lat_accel", "session_hours", "hour_of_day", "cumulative_strain")))  # noqa: E731
        full = score(row)
        return full, [full - score([DEFAULTS[f] if i == j else v for j, v in enumerate(row)]) for i, f in enumerate(FEATURES)]

    def predict(self, input_data: dict) -> dict:
        row = self._row(input_data)
        if self.model is not None:
            import numpy as np
            contrib = self.model.predict(np.array([row]), pred_contrib=True, num_threads=1)[0]
            proba, shap, base = float(1 / (1 + np.exp(-contrib.sum()))), contrib[:-1].tolist(), float(contrib[-1])
            source, unit = "model", "log-odds (TreeSHAP)"
        else:
            proba, shap = self._explain_formula(row)
            source, unit, base = "formula", "change in score", None
        proba = max(0.01, min(0.99, proba))
        _, level, action = next(x for x in LEVELS if proba >= x[0])
        return {
            "source": source, "risk_probability": round(proba, 3), "risk_score_pct": round(proba * 100, 1), "risk_level": level, "recommended_action": action,
            "feature_contributions": self._contributions(row, shap), "explanation": {"unit": unit, "base_value": base},
            "trained_on": "simulated labels, not accident records",
        }

    @staticmethod
    def _contributions(row, shap):
        big = max((abs(v) for v in shap), default=0) * 0.25
        out = [{"feature": f, "factor": LABELS[f], "value": round(v, 3), "impact": round(s, 4), "status": "ELEVATED" if s > 0 and s >= big else "NORMAL"} for f, v, s in zip(FEATURES, row, shap)]
        return sorted(out, key=lambda c: -abs(c["impact"]))

    def explain(self, input_data: dict) -> list:
        return self.predict(input_data)["feature_contributions"]

    heuristic_proba = staticmethod(formula)


predictor = RiskPredictor()
