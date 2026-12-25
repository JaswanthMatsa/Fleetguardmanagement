# FleetGuard AI

FleetGuard AI is an end-to-end fleet operations and proactive driver-safety platform combining a React dashboard, a Node.js/Express API, real-time 10 Hz vehicle telemetry, a MediaPipe 478-point Edge ADAS webcam worker, and a FastAPI ML predictive risk microservice. The repository also includes an ML evaluation/calibration workspace (`ml/`) for real-world dataset benchmarking.

> **Project status:** The full stack runs locally or with Docker Compose + PostgreSQL. Eye closure is detected by a [model tested on real people](#eye-model). The accident-risk score is still trained on **synthetic** data only. A separate blink model was tested on real people ([results](#results-on-real-people)) and is not used for alerts. The video training code (`YawDD`, `UTA-RLDD`, `DMD`) is ready, but the data has to be requested from its owners (see [FLEETGUARD_ROADMAP_AND_GAP_ANALYSIS.md](FLEETGUARD_ROADMAP_AND_GAP_ANALYSIS.md)).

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

Local development uses **SQLite**; the Docker image builds against **PostgreSQL**.

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm (required by the locked Vite 8 toolchain)
- Python 3.10–3.14 for the Edge ADAS camera worker, FastAPI ML service, and optional ML research scripts (`opencv-python`, `mediapipe`, `fastapi`, `uvicorn`, `scikit-learn`, `pandas`, `numpy`, `joblib`, `pydantic`)
- A webcam (optional; the Edge ADAS worker falls back to a simulated driver stream if no physical camera is free)
- Docker, only for the Compose deployment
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

The camera stream is reached through the backend, so no camera URL is needed here. Vite listens on `http://localhost:5173`.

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

Run `python ml/src/train.py` once first to create `ml/models/risk_model.pkl`; until then the service scores with a formula.

Serves `/predict`, `/explain`, and `/health` on `http://localhost:5001`. If not running, the backend automatically uses its calibrated built-in heuristic fallback.

## Common commands

### Backend (`backend/`)

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API in development mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run seed` | Seed initial demo data |
| `npm run test:all` | Run the ordered backend scenario suite (clears forecast logs of the test vehicles; use a disposable `DATABASE_URL`) |
| `npm run test:geofence` | Check zone and off-route rules |
| `npm run test:access` | Check roles, ingest validation, and alert dispatch |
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
| `/api/telemetry/ingest` | Real GPS / OBD-II / CAN readings (device token or staff) |
| `/api/notifications` | Alert channel status and test send |
| `/api/simulation` | Scenario runner, route calc, `time-scale`, and `ingest-gps` |

**Edge ADAS Worker (`localhost:5050`):** `/status`, `/video_feed`, `/toggle_camera`, `/inject_drowsiness`, `/reset_drowsiness`, `/config`.  
**ML Risk Service (`localhost:5001`):** `/health`, `/predict`, `/explain`, `/simulate`.

Real-time telemetry is served over Socket.IO from the backend server. See `backend/src/routes/` and `backend/src/socket/` for endpoint and event details.

## Docker

```bash
JWT_SECRET=<long random value> docker compose up --build
```

Open `http://localhost:8080`. To load demo data into the empty database:

```bash
docker compose exec -e ALLOW_DEMO_RESET=true backend node dist/prisma/seed.js
```

The database is PostgreSQL, set up by `backend/prisma/migrations`. After changing `schema.prisma`, add a migration there as well. The camera worker needs the webcam, so run it on the host (`python run_edge_worker.py`).

## Roles

| Role | Access |
| --- | --- |
| Admin | Everything, including deletes, accounts and calibration |
| Fleet manager | Operations, without deletes, accounts or calibration |
| Maintenance manager | Vehicles and drivers |
| Driver | Cab screen and own trips |

## Devices and alerts

Set `ADAS_EDGE_TOKEN`, then send readings over HTTP:

```bash
curl -X POST http://localhost:5000/api/telemetry/ingest -H "Authorization: Bearer $ADAS_EDGE_TOKEN" -H "Content-Type: application/json" -d '{"vehicleId":"KA-01-EQ-9821","lat":12.97,"lng":77.59,"speed":62,"rpm":1700,"fuel":71}'
```

Or set `MQTT_URL` and publish the same JSON to `fleet/<plate>/telemetry`. A vehicle with live readings pauses its simulation for 15 seconds after each one.

Stage 3 events, or headroom at or below 0.30, go to a webhook, Twilio SMS or SendGrid email, at most once per vehicle every 5 minutes. See `.env.example`.

## One-minute demo

On **Live**, pick a driving vehicle and click **Demo**. Only the driver's face is scripted: the forecast, warning, alarm and recovery come from the real safety engine, and no SMS or email is sent. Open the driver's screen on a phone to show both sides.

Alerts are spoken in English, Hindi, Marathi, Punjabi, Telugu, Tamil or Kannada, using the device's own voices. Without a voice for a language, the words still show and the alert beeps.

`npm run demo:fleet` in `backend/` gives every vehicle a driver and a trip. `npm run test:demo` in `e2e-tests/` checks the demo.

## Zones and reports

On the Live page, the hexagon button lists zones and lets staff draw one on the map. A vehicle entering a zone raises an incident. A vehicle sending real GPS also raises one when it is more than 1 km off its trip's route.

PDF reports: **Incidents → PDF** (last 30 days) and the document button on each trip.

Databases created before this feature need one `npx prisma db push` in `backend/`.

## Own routing server (optional)

Routes come from the public OSRM demo server by default. To host your own, download a map extract (for example from Geofabrik) to `osrm/map.osm.pbf`. All of India needs a lot of memory to prepare; a single zone is much lighter.

```bash
docker compose --profile routing-setup run --rm osrm-prepare
```

```bash
OSRM_BASE_URL=http://osrm:5000 docker compose --profile routing up -d
```

## Training on real footage

The datasets must be requested from their owners. After running `ml/extract_features.py` on each fold (see [ml/PASS4_REPORT.md](ml/PASS4_REPORT.md)):

```bash
python ml/src/train_real.py --feature_dir ml/features --label label_drowsy
```

Whole subjects are held out, and the report gives AUC with a 95% interval. The live service does not use this model until you review it and choose to.

## Fit check and co-driver

**Fit check, before a trip.** On the driver's screen, while stopped, tap **Fit check**. For one minute, tap each time the screen turns yellow. The manager sees the result on **Drivers** and when starting a trip; it advises and never blocks. It is modelled on the vigilance test used in sleep research, but it is a screening aid, **not a medical test**. A driver is marked tired if reactions are typically 500 ms or slower, if a fifth of them are, or if they are 20% slower than that driver's own usual (known after three good checks).

**Co-driver, during a trip.** When a warning starts, the driver's screen asks "Are you awake?" aloud. The driver taps anywhere, or presses any key, such as a Bluetooth button. With no answer in 7 seconds, the alarm sounds and the manager is told.

- It asks only while the driver's screen is open with sound on, and waits during hard steering.
- A tap does not count while the eyes are closed, and never stops an alarm that has another cause.
- An answer quiets the warning for a minute. The third answer in ten minutes no longer does.

These limits are starting points and **have not been tested on drivers**.

To show it: sign in as a manager in one window and as `rajesh.kumar@fleetguard.ai` in a **private** window. Turn on the speaker in the driver's window, then play **Demo** for KA-01-EQ-9821 on **Live**. Tests: `npm run test:codriver` in `backend/` and in `e2e-tests/`.

Databases created before this feature need one `npx prisma db push` in `backend/`.

## Learning each driver

The camera times every blink. After 60 blinks FleetGuard knows how long this driver's usually last. When the last 30 are clearly longer, a gentle warning starts and the co-driver asks. It never sounds the alarm by itself, and never learns from a driver whose fit check said "Tired". **Live** shows the state; the arrow beside it starts learning again, for example when someone else sits in for the demo.

Tested on the blinks of 58 people (UTA-RLDD), over the same viewing time per person:

| State | People warned |
|---|---|
| Drowsy | 49% |
| Low vigilance | 37% |
| Alert (false warning) | 9% |

So it catches about half, which is why it asks a question and does no more. People sat at home, and part of the gap may come from comparing different recordings. Reproduce with `python ml/src/test_usual.py`; full numbers: [ml/USUAL_BLINK_RESULTS.json](ml/USUAL_BLINK_RESULTS.json). It has not been tested on drivers.

## Safe stop

When a warning starts, the driver and manager see the next rest area or fuel station on the route, from OpenStreetMap, or the next town if the map service cannot be reached. It sends points along the route to `overpass-api.de`, never the vehicle or driver. Point `OVERPASS_URL` at another server, or leave it empty to use towns only. It cannot tell which side of a divided road a place is on, or whether it is open.

## Driver's phone app

Open the site on the phone, sign in as the driver, and choose **Install app** or **Add to Home screen**. Phones allow this, and keeping the screen on, only over HTTPS; `localhost` works for testing. It needs a production build (`npm run build`).

## Team and incidents

Admins add, delete and reset office accounts under **Settings, Team**. Deleting or resetting signs that person out. Incidents can be assigned to a manager and archived once resolved.

## Wrist band

On **Live**, click **Simulate band**, wait about 20 seconds for it to learn the usual heart rate, then play **Demo**. A real band replaces the simulated one by sending this about once a second, with `ADAS_EDGE_TOKEN`:

```bash
curl -X POST http://localhost:5000/api/band/ingest -H "Authorization: Bearer $ADAS_EDGE_TOKEN" -H "Content-Type: application/json" -d '{"vehicleId":"KA-01-EQ-9821","heartRate":72,"motion":0.12,"worn":true,"battery":90}'
```

The reply is `{"buzz": null}`, `"short"` or `"long"`, which tells the band when to vibrate. `motion` is wrist movement in g.

The band never raises an alert alone. If heart rate is at least 8% under usual and the wrist has been still for 10 seconds, it turns an on-screen warning into a vibrating one. These limits are starting points and **have not been tested on drivers**; the simulated heart rate also falls much faster than a real one. Heart rate is health data: it is shown only to managers and that vehicle's driver, is never saved, and needs the driver's consent.

## Eye model

The camera decides whether the eyes are closed with a trained model (`ml/models/eye_state.onnx`, included). It combines the eye aspect ratio, the face tracker's blink score and a small network that looks at the eye. Alerts depend on this decision.

| Test on people the network never saw | Fixed threshold (before) | Eye model |
|---|---|---|
| CEW, 2,401 faces: accuracy | 91.2% | **97.0%** (96.3 to 97.6) |
| CEW: open eyes wrongly called closed | 17.2% | **2.7%** |
| CEW: closed eyes missed | 0.4% | 3.3% |
| MRL infrared, 7 people, 14,455 photos: accuracy | not measured | 96.4% (network alone) |

Accuracy is the average of the two classes. A better-tuned fixed threshold alone reaches 95.4%, so the model removes about a third of the errors that remain. These are still photos, and the test is "eyes open or closed", **not** "drowsy or not". Full numbers: [ml/EYE_MODEL_RESULTS.json](ml/EYE_MODEL_RESULTS.json).

In video, a closure survives up to 0.2 s of misread frames instead of restarting. Without the model file the worker falls back to the threshold.

To retrain (downloads about 800 MB): `pip install torch onnx onnxscript`, then `python ml/src/train_eyes.py`. Quick check: `python ml/test_eye_state.py`. The MRL and CEW datasets are for research use, so check their terms before any commercial use.

## Results on real people

`python ml/src/train_blinks.py` trains and tests on blink measurements from 58 people in UTA-RLDD, published by the dataset's authors (Ghoddoosian et al., CVPR Workshops 2019, MIT licence). Nobody is in both training and test data. Full numbers: [ml/REAL_DATA_RESULTS.json](ml/REAL_DATA_RESULTS.json).

| Comparison | AUC per video | 95% interval |
|---|---|---|
| Drowsy vs alert | 0.93 | 0.89 to 0.97 |
| Low vigilance vs alert | 0.89 | 0.84 to 0.94 |
| Drowsy vs low vigilance | 0.56 | 0.49 to 0.65 |

**Do not quote 0.93 as drowsiness accuracy.** Each person's baseline comes from their alert video, so a model can score well just by noticing a different recording. Where that cannot help (the last row) it is close to chance. The people were also sitting at home, not driving. For these reasons the model does not drive any alert.

## Measuring how early it warns

1. Turn the camera on, start a trip and keep **Demo** off. Test only while sitting still, never while driving.
2. Ask volunteers to act drowsy and close their eyes for about two seconds, at least 20 times in all.
3. In `backend/`, give the vehicle and the start and end times:

```bash
npm run report:warning -- KA-01-EQ-9821 "2026-12-26 10:00" "2026-12-26 10:20"
```

It prints how many closures were warned about beforehand, the typical lead time and the false alarms. Acted drowsiness shows that the system reacts; it does not prove accuracy on truly tired drivers.

## Before going live

Production builds hide the demo sign-in buttons (build with `VITE_DEMO=true` to keep them). The demo accounts still exist, so give each a new password in `backend/`:

```bash
npm run set-password -- admin@fleetguard.ai
```

## Database notes

- The Prisma schema is at `backend/prisma/schema.prisma` and currently uses SQLite.
- `npx prisma db push` creates or updates the local schema; `npm run seed` loads demo records.
- `npm run seed` refuses to overwrite an already populated database unless `ALLOW_DEMO_RESET=true` is explicitly set. Use that override only for a disposable local database.
- Local database files are intended for development; back them up before deleting or resetting them.

## Repository layout

```text
backend/               Express API, Prisma schema, safety engines, and scenario tests
frontend/              React dashboard, live map cockpit, simulator, and incident audit UI
ml/                    FastAPI ML service (app.py), MediaPipe Edge ADAS worker (edge_worker.py), models/, and research scripts
e2e-tests/             Browser smoke test (`npm test`); the other scripts there target older UIs
run_edge_worker.py     Launcher for the Port 5050 Edge ADAS webcam worker
*.md / *.pdf           Project documentation, roadmap, implementation report, and research specs
```

## Demo login

After running the seed command, use one of these local demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@fleetguard.ai` | `admin123` |
| Fleet manager | `manager@fleetguard.ai` | `manager123` |
| Driver | `rajesh.kumar@fleetguard.ai` | `driver123` |

These are development-only credentials; change or remove them before any shared deployment.

## Safety and deployment

This project includes simulated telemetry and safety scenarios. Treat demo outputs as development or research data, not as validated operational advice. Before deployment, configure strong secrets, restrict CORS to trusted origins, secure authentication and credentials, configure persistence and backups, and review the simulation and safety logic for the intended environment.

## Contributing

1. Create a focused branch for your change.
2. Keep `.env`, credentials, private datasets, and generated artifacts out of commits unless intentionally approved for publication.
3. Run the relevant backend or frontend checks for the code you changed.
4. Include a clear summary and note any setup or schema changes.
