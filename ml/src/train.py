"""
FleetGuard AI - ML Predictive Risk Model Training Pipeline
Trains an ensemble Gradient Boosting / Random Forest classifier on synthetic telematic & biometric vectors.
Output: models/risk_model.pkl
"""

import os
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import roc_auc_score, accuracy_score
import joblib

from predict import RiskPredictor

MODEL_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")
MODEL_FILE = os.path.join(MODEL_DIR, "risk_model.pkl")

def generate_synthetic_telematics_data(n_samples=20000, random_state=42):
    np.random.seed(random_state)
    
    speed = np.random.uniform(0, 120, n_samples)
    ear = np.random.uniform(0.05, 0.40, n_samples)  # closed to wide open, evenly covered
    mar = np.random.uniform(0.10, 0.80, n_samples)
    steer_rate = np.random.uniform(0, 50, n_samples)
    lat_accel = np.random.uniform(0, 0.6, n_samples)
    session_hours = np.random.uniform(0.1, 12.0, n_samples)
    engine_temp = np.random.normal(90, 5, n_samples)
    hour_of_day = np.random.randint(0, 24, n_samples)
    cumulative_strain = np.random.poisson(2, n_samples)

    # Synthetic ground truth: draw each label from the calibrated risk formula, so the model learns
    # a probability. This is NOT real driving data; replace it once YawDD / UTA-RLDD / DMD are available.
    risk = np.array([
        RiskPredictor.heuristic_proba(*row)
        for row in zip(speed, ear, mar, steer_rate, lat_accel, session_hours, hour_of_day, cumulative_strain)
    ])
    risk_label = np.random.binomial(1, np.clip(risk, 0.01, 0.99))

    df = pd.DataFrame({
        "speed": speed,
        "ear": ear,
        "mar": mar,
        "steer_rate": steer_rate,
        "lat_accel": lat_accel,
        "session_hours": session_hours,
        "engine_temp": engine_temp,
        "hour_of_day": hour_of_day,
        "cumulative_strain": cumulative_strain,
        "risk_label": risk_label
    })

    return df

def train_and_save():
    os.makedirs(MODEL_DIR, exist_ok=True)
    print("Generating synthetic telematics datasets...")
    df = generate_synthetic_telematics_data()

    feature_cols = [
        "speed", "ear", "mar", "steer_rate", "lat_accel",
        "session_hours", "engine_temp", "hour_of_day", "cumulative_strain"
    ]

    X = df[feature_cols]
    y = df["risk_label"]

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    print("Training GradientBoosting...")
    model = GradientBoostingClassifier(
        n_estimators=120,
        learning_rate=0.08,
        max_depth=3,
        random_state=42
    )
    model.fit(X_train, y_train)

    y_pred_proba = model.predict_proba(X_test)[:, 1]
    auc = roc_auc_score(y_test, y_pred_proba)
    acc = accuracy_score(y_test, (y_pred_proba >= 0.5).astype(int))

    print(f"Model AUC-ROC: {auc:.4f} | Accuracy: {acc * 100:.2f}%")

    # Save model and metadata
    package = {
        "model": model,
        "feature_names": feature_cols,
        "auc": float(auc),
        "version": "1.0.0-cognitive-load-aware"
    }

    joblib.dump(package, MODEL_FILE)
    print(f"Serialized model package to {MODEL_FILE}")

if __name__ == "__main__":
    train_and_save()
