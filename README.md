# FleetGuard AI

FleetGuard AI is an end-to-end fleet operations and proactive driver-safety platform combining a React dashboard, a Node.js/Express API, real-time 10 Hz vehicle telemetry, a MediaPipe 478-point Edge ADAS webcam worker, and a FastAPI ML predictive risk microservice. The repository also includes an ML evaluation/calibration workspace (`ml/`) for real-world dataset benchmarking.

> **Project status:** The complete 4-service stack runs locally out of the box: Express API (`5000`), React dashboard (`5173`), live webcam MediaPipe ADAS worker (`5050`), and FastAPI ML risk service (`5001`). Real-world benchmark calibration (`YawDD`, `UTA-RLDD`, `DMD`) and PostgreSQL/Docker production packaging remain part of the next milestone (see [FLEETGUARD_ROADMAP_AND_GAP_ANALYSIS.md](FLEETGUARD_ROADMAP_AND_GAP_ANALYSIS.md)).

## What it includes

- **Fleet command center:** Operations KPIs, Live GIS Cockpit, Risk Intelligence, Scenario Simulator, Vehicles, Drivers, Trip History, Incidents, and Settings views.
- **Live road tracking & playback:** Real OpenStreetMap turn-by-turn road geometry via OSRM, Socket.IO 10 Hz updates, **`1× / 10× / 50×` Demo Playback Speed**, and **`Use Device GPS`** external coordinate ingestion.
- **Live Edge ADAS vision (`5050`):** Built-in Python worker ([run_edge_worker.py](run_edge_worker.py) / [ml/src/edge_worker.py](ml/src/edge_worker.py)) using OpenCV + Google's **MediaPipe 478-point `FaceLandmarker`** for real-time `EAR`, `MAR`, head pose (`pitch`, `yaw`, `roll`), eyelid closure timing, Stage 0–3 warnings, MJPEG `/video_feed`, and live threshold calibration (`/config`).
- **Closed-loop safety & patent engines:** Two-timescale Stage 1 Macro Fatigue (`MFI`), Stage 2 Time-to-Critical (`TTC`) regression forecasting, Kinematic Workload Gate (startle suppression during sharp steering), and dynamic circadian recovery windows (`T_rec`).
- **ML predictive risk (`5001`):** FastAPI service ([ml/src/app.py](ml/src/app.py)) wired to both the 10 Hz loop and the Scenario Simulator, returning risk probability, severity tier, recommended actions, and SHAP-style feature attributions.
- **Incident audit workflow:** Filterable incident log with **Acknowledge / Resolve**, driver debrief notes (`PATCH /api/safety/events/:id`), and **Export Audit CSV** (`GET /api/safety/export`).
- **Verification & research artifacts:** Automated 8-suite backend verification (`test:all` with zero DB leakage), [FleetGuard_AI_Implementation_and_Results_Report.pdf](FleetGuard_AI_Implementation_and_Results_Report.pdf), and [FleetGuard_AI_Research_Specification.pdf](FleetGuard_AI_Research_Specification.pdf).

## Architecture

```text
React + TypeScript + Vite (Port 5173)
        │ REST + Socket.IO              │ MJPEG /status (Port 5050)
        ▼                               ▼
Express + TypeScript API (Port 5000) ◄──► Edge ADAS Worker (OpenCV + MediaPipe 478)
        │
        ├── Prisma ─── SQLite (dev.db default)
        ├── 10Hz Telemetry Simulator (OSRM routing + 1x/10x/50x + Live GPS)
        ├── Closed-Loop Safety Engines (MFI, CH_I, TTC Forecast, Workload Gate, T_rec)
        └── FastAPI ML Risk Microservice (Port 5001: /predict, /explain)

Python ML Research Workspace (ml/): feature extraction, replay, calibration, metrics
```

The Prisma schema and `.env.example` use **SQLite** for local development. Docker Compose can start PostgreSQL, but the app is not configured to use it by default.

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm (required by the locked Vite 8 toolchain)
- Python 3.10–3.14 for the Edge ADAS camera worker, FastAPI ML service, and optional ML research scripts (`opencv-python`, `mediapipe`, `fastapi`, `uvicorn`, `scikit-learn`, `pandas`, `numpy`, `joblib`, `pydantic`)
- A webcam (optional; the Edge ADAS worker falls back to a simulated driver stream if no physical camera is free)
- Docker Desktop only if you specifically want the PostgreSQL service in `docker-compose.yml`
- A MapTiler API key is optional; OpenStreetMap tiles work out of the box

## Quick start

Run each service in its own terminal from the repository root.

### 1. Configure the backend

```bash
cp .env.example .env
```

PowerShell equivalent:

```powershell
Copy-Item .env.example .env
Copy-Item .env.example backend\.env
```

The checked-in example is configured for a fresh local SQLite database. Review `.env` before sharing or deploying, and replace the development JWT secret for any non-local use. The Prisma SQLite file is created under `backend/prisma/`:

```dotenv
DATABASE_URL="file:./dev.db"
JWT_SECRET="replace-with-a-long-random-secret"
PORT=5000
FRONTEND_URL="http://localhost:5173"
ADAS_SERVICE_URL="http://localhost:5050"
```

### 2. Install backend dependencies, initialize Prisma, and start the API

```bash
cd backend
npm ci
npx prisma generate
npx prisma db push
npm run seed
npm run dev
```

The API listens on `http://localhost:5000`. Its health endpoint is `http://localhost:5000/api/health`.

### 3. Configure and run the frontend

In another terminal, from the repository root:

```powershell
cd frontend
Copy-Item .env.example .env
npm ci
npm run dev
```

In `frontend/.env`, set `VITE_ADAS_URL=http://localhost:5050` so the dashboard connects directly to the live Edge ADAS stream (`VITE_BACKEND_URL=http://localhost:5000` is preconfigured). Vite listens on `http://localhost:5173`.

### 4. Run the Edge ADAS Camera Worker (Port `5050`)

From the repository root (PowerShell on Windows):

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" run_edge_worker.py
```

*(If `python` works directly in your `PATH`, you can run `python run_edge_worker.py`.)*  
Streams live annotated video at `http://localhost:5050/video_feed` and biometric metrics at `http://localhost:5050/status`.

### 5. Run the ML Predictive Risk Microservice (Port `5001` — Optional)

From the repository root:

```powershell
& "$env:LOCALAPPDATA\Python\bin\python.exe" ml\src\app.py
```

Serves `/predict`, `/explain`, and `/health` on `http://localhost:5001`. If not running, the backend automatically uses its calibrated built-in heuristic fallback.

## Common commands

### Backend (`backend/`)

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API in development mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run seed` | Seed initial demo data |
| `npm run test:all` | Run the ordered backend scenario suite |
| `npm run benchmark:latency` | Run the safety-cycle latency benchmark |

Additional scenario commands are listed in `backend/package.json`.

### Frontend (`frontend/`)

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and build the production frontend |
| `npm run lint` | Run Oxlint |
| `npm run preview` | Preview a production build locally |

### Optional ML workspace (`ml/`)

Python dependencies are listed in `ml/requirements.txt`:

```bash
python -m venv .venv
# Activate the virtual environment, then:
python -m pip install -r ml/requirements.txt
```

Real-data extraction and evaluation also require separately obtained datasets and their labels. See [ml/PASS4_REPORT.md](ml/PASS4_REPORT.md) for the current data status, supported commands, limitations, and license/consent checklist. The DMD replay additionally requires backend dependencies and creates an isolated `pass4_replay.db` under the requested output directory.

## API overview

The Express server mounts these route groups:

| Prefix | Area |
| --- | --- |
| `/api/health` | Service health |
| `/api/auth` | Login, registration, and current-user endpoints |
| `/api/vehicles` | Fleet vehicle records |
| `/api/drivers` | Driver records |
| `/api/trips` | Trip records and status |
| `/api/safety` and `/api/events` | Safety events, incident status updates (`PATCH /:id`), and CSV export (`GET /export`) |
| `/api/adas` | ADAS status, camera controls, stream, and simulation hooks |
| `/api/risk` | Risk evaluation and latest predictions |
| `/api/analytics` | Fleet KPI and trend summaries |
| `/api/simulation` | Scenario runner, route calc, `time-scale`, and `ingest-gps` |

**Edge ADAS Worker (`localhost:5050`):** `/status`, `/video_feed`, `/toggle_camera`, `/inject_drowsiness`, `/reset_drowsiness`, `/config`.  
**ML Risk Service (`localhost:5001`):** `/health`, `/predict`, `/explain`, `/simulate`.

Real-time telemetry is served over Socket.IO from the backend server. See `backend/src/routes/` and `backend/src/socket/` for endpoint and event details.

## Database notes

- The Prisma schema is at `backend/prisma/schema.prisma` and currently uses SQLite.
- `npx prisma db push` creates or updates the local schema; `npm run seed` loads demo records.
- `npm run seed` refuses to overwrite an already populated database unless `ALLOW_DEMO_RESET=true` is explicitly set. Use that override only for a disposable local database.
- `docker compose up -d db` starts a PostgreSQL 15 container, but switching the app to PostgreSQL also requires changing the Prisma datasource and the database URL. Starting the container alone does not switch the application database.
- Local database files are intended for development; back them up before deleting or resetting them.

## Repository layout

```text
backend/               Express API, Prisma schema, safety engines, and scenario tests
frontend/              React dashboard, live map cockpit, simulator, and incident audit UI
ml/                    FastAPI ML service (app.py), MediaPipe Edge ADAS worker (edge_worker.py), models/, and research scripts
e2e-tests/             End-to-end test tooling
run_edge_worker.py     Launcher for the Port 5050 Edge ADAS webcam worker
*.md / *.pdf           Project documentation, roadmap, implementation report, and research specs
```

## Demo login

After running the seed command, use one of these local demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@fleetguard.ai` | `admin123` |
| Fleet manager | `manager@fleetguard.ai` | `manager123` |

These are development-only credentials; change or remove them before any shared deployment.

## Safety and deployment

This project includes simulated telemetry and safety scenarios. Treat demo outputs as development or research data, not as validated operational advice. Before deployment, configure strong secrets, restrict CORS to trusted origins, secure authentication and credentials, configure persistence and backups, and review the simulation and safety logic for the intended environment.

## Contributing

1. Create a focused branch for your change.
2. Keep `.env`, credentials, private datasets, and generated artifacts out of commits unless intentionally approved for publication.
3. Run the relevant backend or frontend checks for the code you changed.
4. Include a clear summary and note any setup or schema changes.
