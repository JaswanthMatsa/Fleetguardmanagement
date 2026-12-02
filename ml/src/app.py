"""
FleetGuard AI - ML Predictive Risk Microservice
FastAPI Service running on Port 5001
"""

import os
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import uvicorn

from predict import predictor

app = FastAPI(
    title="FleetGuard AI - ML Predictive Risk Microservice",
    description="Cognitive Load & Telematic Risk Inference Engine",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

class TelemetryFeatures(BaseModel):
    speed: float = Field(75.0, description="Vehicle speed in km/h", ge=0, le=200)
    ear: float = Field(0.30, description="Eye Aspect Ratio", ge=0.0, le=1.0)
    mar: float = Field(0.15, description="Mouth Aspect Ratio", ge=0.0, le=1.0)
    steer_rate: float = Field(2.5, description="Steering rate degrees/s", ge=0.0, le=120.0)
    lat_accel: float = Field(0.04, description="Lateral acceleration in g", ge=0.0, le=2.0)
    session_hours: float = Field(2.5, description="Active driving hours in session", ge=0.0, le=24.0)
    engine_temp: float = Field(90.0, description="Engine temperature in Celsius")
    hour_of_day: int = Field(14, description="Local hour of day (0-23)", ge=0, le=23)
    cumulative_strain: int = Field(0, description="Count of past micro-fatigue occurrences", ge=0)

@app.get("/health")
def health_check():
    return {
        "status": "online",
        "service": "FleetGuard ML Risk Microservice",
        "port": 5001,
        "model_loaded": predictor.model is not None
    }

@app.post("/predict")
def predict_risk(features: TelemetryFeatures):
    try:
        data = features.model_dump()
        result = predictor.predict(data)
        return {
            "success": True,
            **result,
            "input_features": data
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction error: {str(e)}")

@app.post("/explain")
def explain_features(features: TelemetryFeatures):
    try:
        data = features.model_dump()
        contributions = predictor.explain(data)
        return {
            "success": True,
            "feature_contributions": contributions
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Explanation error: {str(e)}")

@app.post("/simulate")
def simulate_scenario(features: TelemetryFeatures):
    try:
        data = features.model_dump()
        result = predictor.predict(data)
        return {
            "simulation_id": f"SIM-{int(os.urandom(3).hex(), 16)}",
            **result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Simulation error: {str(e)}")

if __name__ == "__main__":
    port = int(os.getenv("ML_PORT", 5001))
    print(f"Starting FleetGuard ML Microservice on port {port}...")
    uvicorn.run(app, host="0.0.0.0", port=port)
