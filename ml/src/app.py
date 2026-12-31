"""
FleetGuard ML service: driver risk, maintenance risk, retrieval and the copilot, in one small process (port 5001).
The browser never talks to it. The backend does, after checking who is asking.
"""
import json
import os
import time
from functools import lru_cache

import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from predict import predictor  # also puts ml/ on the import path
from fleetguard_ml.env import load_env
from fleetguard_ml.copilot import Copilot
from fleetguard_ml.forecaster import Forecaster
from fleetguard_ml.maintenance import MaintenanceModel
from fleetguard_ml.paths import RESULTS
from fleetguard_ml.sim.journey import plan

load_env()  # before the copilot looks for keys
app = FastAPI(title="FleetGuard ML service", version="2.0.0")
copilot, maintenance, forecaster, started = Copilot(), MaintenanceModel(), Forecaster(), time.time()


class TelemetryFeatures(BaseModel):
    speed: float = Field(75.0, ge=0, le=250, description="km/h")
    ear: float = Field(0.30, ge=0, le=1, description="Eye aspect ratio")
    mar: float = Field(0.15, ge=0, le=1.5, description="Mouth aspect ratio")
    steer_rate: float = Field(2.5, ge=0, le=720, description="Steering speed, degrees per second")
    lat_accel: float = Field(0.04, ge=0, le=3, description="Sideways acceleration, g")
    session_hours: float = Field(2.5, ge=0, description="Hours driven in this session")
    engine_temp: float = Field(90.0, description="Celsius")
    hour_of_day: int = Field(14, ge=0, le=23, description="Local hour")
    cumulative_strain: int = Field(0, ge=0, description="Fatigue events in the last 24 hours")


class Window(BaseModel):
    """The last two minutes of readings, one value a second, oldest first. None where a sensor saw nothing."""
    channels: dict[str, list[float | None]] = Field(description="channel name -> values", max_length=24)
    start_hour: float = Field(14.0, ge=0, le=24, description="Local hour at the end of the window")
    hours_driven: float = Field(0.0, ge=0, le=24)
    baseline: dict | None = Field(None, description="This driver's own usual: {'middle': {...}, 'spread': {...}}")


class JourneyStop(BaseModel):
    at: float = Field(ge=0, description="Minutes of driving from the start")
    rest: float = Field(ge=5, le=1440, description="Minutes parked")


class Journey(BaseModel):
    depart_hour: float = Field(ge=0, le=24, description="Local hour")
    slept: float = Field(ge=0, le=14, description="Hours slept last night")
    driven: float = Field(0, ge=0, le=16, description="Hours already driven today")
    drive_min: float = Field(gt=0, le=6000)
    stops: list[JourneyStop] = Field(default_factory=list, max_length=20)


class ContextDoc(BaseModel):
    title: str = Field(max_length=200)
    section: str = Field("", max_length=200)
    type: str = Field("telemetry", pattern="^(telemetry|incident|prediction)$")
    provenance: str = Field("Live fleet data.", max_length=200)
    text: str = Field(max_length=4000)


class Ask(BaseModel):
    question: str = Field(min_length=3, max_length=600)
    top_k: int = Field(5, ge=1, le=10)
    context: list[ContextDoc] = Field(default_factory=list, max_length=60)
    lang: str | None = Field(None, pattern="^(en|hi)$", description="Reply language. Without it, the language of the question")
    focus: str | None = Field(None, max_length=60, description="Plate whose live records must be among the sources")


@app.get("/health")
def health():
    return {"status": "online", "service": "FleetGuard ML", "uptime_s": round(time.time() - started), "model_loaded": predictor.model is not None, "maintenance_model_loaded": maintenance.available, "forecast_model_loaded": forecaster.available,
            "rag": {"chunks": len(copilot.index.chunks), "backend": copilot.index.backend, "dimensions": copilot.index.embedder.dim}, "llm": copilot.llm.status() or "none, answers use the template"}


@app.post("/predict")
def predict_risk(features: TelemetryFeatures):
    data = features.model_dump()
    return {"success": True, **predictor.predict(data), "input_features": data}


@app.post("/explain")
def explain_features(features: TelemetryFeatures):
    out = predictor.predict(features.model_dump())
    return {"success": True, "feature_contributions": out["feature_contributions"], "explanation": out["explanation"], "source": out["source"]}


@app.post("/simulate")
def simulate_scenario(features: TelemetryFeatures):
    return {"simulation_id": f"SIM-{int(os.urandom(3).hex(), 16)}", **predictor.predict(features.model_dump())}


@app.post("/forecast")
def forecast(w: Window):
    """How likely this driver is to close their eyes within the next minute."""
    if not forecaster.available:
        raise HTTPException(503, "Forecast model not loaded. Run ml/experiments/train_served_forecast.py.")
    if any(len(v) > 600 for v in w.channels.values()):
        raise HTTPException(400, "A window may hold at most 600 values per channel")
    return forecaster.predict(w.channels, w.start_hour, w.hours_driven, w.baseline)


@app.get("/forecast/drift")
def forecast_drift():
    """Whether live readings still look like the ones the forecast model was trained on."""
    if not forecaster.available or forecaster.drift is None:
        raise HTTPException(503, "Forecast model not loaded")
    return forecaster.drift.report()


@app.post("/journey")
def journey(j: Journey):
    """Rest breaks for a journey of hours. A simulation made before leaving, not a forecast from live readings."""
    return plan(j.depart_hour, j.slept, j.driven, j.drive_min, [s.model_dump() for s in j.stops])


@app.get("/maintenance/{vehicle}")
def maintenance_risk(vehicle: str):
    return maintenance.assess(vehicle)


@app.post("/copilot")
def ask(q: Ask):
    return copilot.ask(q.question, [c.model_dump() for c in q.context], q.top_k, q.focus, q.lang)


@app.post("/retrieve")
def retrieve(q: Ask):
    hits, best, ms = copilot.retrieve(q.question, q.top_k, [])
    return {"coverage": round(best, 3), "latency_ms": round(ms, 2), "hits": [{"chunk_id": h.chunk.id, "title": h.chunk.title, "section": h.chunk.section, "similarity": round(h.similarity, 3), "bm25": round(h.bm25, 2), "snippet": h.chunk.text} for h in hits]}


@lru_cache
def results() -> dict:
    return {p.stem: json.loads(p.read_text()) for p in sorted(RESULTS.glob("*.json"))}


@app.get("/research")
def research():
    """The committed experiment results, exactly as the scripts wrote them."""
    if not results():
        raise HTTPException(404, "No experiment results yet. Run ml/experiments/run_all.py.")
    return results()


if __name__ == "__main__":
    # Inside one container only the backend needs to reach this, so it listens on localhost unless told otherwise.
    uvicorn.run(app, host=os.getenv("ML_HOST", "127.0.0.1"), port=int(os.getenv("ML_PORT", "5001")), log_level="warning")
