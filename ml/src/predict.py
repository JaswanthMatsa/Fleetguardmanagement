"""
FleetGuard AI - ML Predictive Risk Inference Engine
Calculates real-time risk probabilities, risk levels, and SHAP-like feature contributions.
Resilient with zero external hard-dependencies when scikit-learn / pandas are not yet installed.
"""

import os
import math

MODEL_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")
MODEL_FILE = os.path.join(MODEL_DIR, "risk_model.pkl")

class RiskPredictor:
    def __init__(self):
        self.model = None
        self.feature_names = [
            "speed", "ear", "mar", "steer_rate", "lat_accel",
            "session_hours", "engine_temp", "hour_of_day", "cumulative_strain"
        ]
        self._load_model()

    def _load_model(self):
        if os.path.exists(MODEL_FILE):
            try:
                import joblib
                package = joblib.load(MODEL_FILE)
                self.model = package.get("model")
                self.feature_names = package.get("feature_names", self.feature_names)
                print(f"[RiskPredictor] Successfully loaded serialized model from {MODEL_FILE}")
            except Exception as e:
                print(f"[RiskPredictor] Model load notice: {e}. Active heuristic ML mode.")
        else:
            print("[RiskPredictor] Standalone deterministic ML baseline active.")

    def predict(self, input_data: dict) -> dict:
        speed = float(input_data.get("speed", 70.0))
        ear = float(input_data.get("ear", 0.30))
        mar = float(input_data.get("mar", 0.15))
        steer_rate = float(input_data.get("steer_rate", 2.0))
        lat_accel = float(input_data.get("lat_accel", 0.04))
        session_hours = float(input_data.get("session_hours", 2.5))
        engine_temp = float(input_data.get("engine_temp", 90.0))
        hour_of_day = int(input_data.get("hour_of_day", 14))
        cumulative_strain = int(input_data.get("cumulative_strain", 0))

        source = "formula"
        proba = None
        if self.model is not None:
            try:
                import pandas as pd
                df = pd.DataFrame([{
                    "speed": speed,
                    "ear": ear,
                    "mar": mar,
                    "steer_rate": steer_rate,
                    "lat_accel": lat_accel,
                    "session_hours": session_hours,
                    "engine_temp": engine_temp,
                    "hour_of_day": hour_of_day,
                    "cumulative_strain": cumulative_strain
                }])
                proba = float(self.model.predict_proba(df)[0][1])
                source = "model"
            except Exception:
                proba = None

        if proba is None:
            proba = self.heuristic_proba(speed, ear, mar, steer_rate, lat_accel, session_hours, hour_of_day, cumulative_strain)

        proba = max(0.01, min(0.99, proba))

        # Classify Risk Level
        if proba >= 0.75:
            risk_level = "CRITICAL"
            recommended_action = "Immediate Level 3 Emergency Intervention & Automated Rest Stop Route Lock"
        elif proba >= 0.50:
            risk_level = "HIGH"
            recommended_action = "Level 2 Warning Alert & Dispatch Safety Notification to Operations"
        elif proba >= 0.25:
            risk_level = "MODERATE"
            recommended_action = "Level 1 Advisory HUD Visual Cue & Continuous Monitoring"
        else:
            risk_level = "LOW"
            recommended_action = "Nominal Driving Parameters • Safe Fleet Operation"

        contributions = self.explain(input_data)

        return {
            "source": source,
            "risk_probability": round(proba, 3),
            "risk_score_pct": round(proba * 100, 1),
            "risk_level": risk_level,
            "recommended_action": recommended_action,
            "feature_contributions": contributions
        }

    def explain(self, input_data: dict) -> list:
        speed = float(input_data.get("speed", 70.0))
        ear = float(input_data.get("ear", 0.30))
        mar = float(input_data.get("mar", 0.15))
        steer_rate = float(input_data.get("steer_rate", 2.0))
        lat_accel = float(input_data.get("lat_accel", 0.04))
        session_hours = float(input_data.get("session_hours", 2.5))
        hour_of_day = int(input_data.get("hour_of_day", 14))

        fatigue_weight = round(min(0.65, max(0.0, (0.26 - ear) / 0.14 * 0.55)), 3)
        speed_weight = round((speed / 120.0) * 0.22, 3)
        kinematics_weight = round(min(0.35, (steer_rate / 35.0) * 0.18 + (lat_accel / 0.45) * 0.14), 3)
        yawn_weight = round(min(0.25, max(0.0, (mar - 0.35) / 0.30 * 0.22)), 3)
        circadian_weight = 0.15 if (hour_of_day >= 23 or hour_of_day <= 5) else 0.02
        duration_weight = round(min(0.20, (session_hours / 10.0) * 0.18), 3)

        contributions = [
            {"factor": "Driver Fatigue (EAR)", "impact": fatigue_weight, "status": "ELEVATED" if fatigue_weight > 0.12 else "NORMAL"},
            {"factor": "Highway Cruising Speed", "impact": speed_weight, "status": "ELEVATED" if speed > 85 else "NORMAL"},
            {"factor": "Kinematic Maneuvering", "impact": kinematics_weight, "status": "ELEVATED" if kinematics_weight > 0.12 else "NORMAL"},
            {"factor": "Yawning / Ocular Strain", "impact": yawn_weight, "status": "ELEVATED" if yawn_weight > 0.06 else "NORMAL"},
            {"factor": "Circadian Night Factor", "impact": circadian_weight, "status": "ELEVATED" if circadian_weight > 0.1 else "NORMAL"},
            {"factor": "Cumulative Shift Duration", "impact": duration_weight, "status": "ELEVATED" if session_hours > 6.0 else "NORMAL"}
        ]
        contributions.sort(key=lambda item: item["impact"], reverse=True)
        return contributions

    @staticmethod
    def heuristic_proba(speed, ear, mar, steer_rate, lat_accel, session_hours, hour_of_day, cumulative_strain) -> float:
        fatigue = min(1.0, max(0.0, (0.26 - ear) / 0.14))
        yawn = min(1.0, max(0.0, (mar - 0.35) / 0.30))
        spd = min(1.0, max(0.0, speed / 120.0))
        maneuver = min(1.0, (abs(steer_rate) / 35.0) * 0.6 + (abs(lat_accel) / 0.45) * 0.4)
        dur = min(1.0, max(0.0, session_hours / 10.0))
        night = 1.0 if (hour_of_day >= 23 or hour_of_day <= 5) else 0.0
        hist = min(1.0, cumulative_strain * 0.15)

        # Interaction boost when closed eyes coincide with highway speed
        speed_fatigue_coupling = 0.14 * fatigue * spd

        total = (
            0.48 * fatigue +
            0.14 * yawn +
            0.10 * spd +
            0.14 * maneuver +
            0.09 * dur +
            0.04 * night +
            0.03 * hist +
            speed_fatigue_coupling
        )
        return float(total)

predictor = RiskPredictor()
