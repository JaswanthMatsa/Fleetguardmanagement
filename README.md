# FleetGuard AI

FleetGuard AI is a fleet operations and driver-safety platform combining a React dashboard, a Node.js/Express API, real-time vehicle telemetry, and scenario-driven safety analytics. The repository also contains an experimental Python ML workspace for feature extraction, replay, calibration, and dataset metrics.

> **Project status:** The frontend and backend run locally with simulated fleet data. The Python research workflow is optional and requires separate datasets. A physical camera feed requires the optional edge ADAS worker; the main repository does not contain a cloneable source for that worker, so the UI reports it as offline and uses the backend's demo controls.

## What it includes

- **Fleet command center:** fleet, trip, driver, safety, risk, and analytics views.
- **Live tracking:** map-based vehicle visualization and Socket.IO telemetry updates.
- **Simulation controls:** route calculation, presets, corridors, and scenario controls for demos and evaluation.
- **Driver safety / ADAS:** camera-feed UI, safety state and event endpoints, and drowsiness injection controls for simulation.
- **Backend API:** authentication, vehicles, drivers, trips, safety events, risk, analytics, and simulation routes.
- **Research artifacts:** AI research specification PDF and related disclosure/report material.
- **ML workspace:** Python feature extraction, replay sources, calibration configuration, and dataset metrics.

## Architecture

```text
React + TypeScript + Vite
        │ REST + Socket.IO
        ▼
Express + TypeScript API ─── Prisma ─── SQLite (default schema)
        │
        ├── Telemetry simulator
        ├── Safety / risk / analytics services
        └── Optional map routing and map tiles

Python ML workspace (ml/): feature extraction, replay, calibration, metrics
```

The Prisma schema and `.env.example` use **SQLite** for local development. Docker Compose can start PostgreSQL, but the app is not configured to use it by default.

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm (required by the locked Vite 8 toolchain)
- Python 3.10–3.12 for the optional video/ML workflow; use a MediaPipe-supported Python version
- Docker Desktop only if you specifically want the PostgreSQL service in `docker-compose.yml`
- A MapTiler API key is optional; maps may have limited tiles without it

## Quick start

Run each service in its own terminal from the repository root.

### 1. Configure the backend

```bash
cp .env.example .env
```

PowerShell equivalent:

```powershell
Copy-Item .env.example .env
```

The checked-in example is configured for a fresh local SQLite database. Review `.env` before sharing or deploying, and replace the development JWT secret for any non-local use. The Prisma SQLite file is created under `backend/prisma/`:

```dotenv
DATABASE_URL="file:./dev.db"
JWT_SECRET="replace-with-a-long-random-secret"
PORT=5000
FRONTEND_URL="http://localhost:5173"
```

The backend loads the root `.env`. Keep `DATABASE_URL` as `file:./dev.db` for the default setup. Do not point the demo seed command at a shared or production database.

### 2. Install backend dependencies and initialize Prisma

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

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

PowerShell copy command: `Copy-Item .env.example .env`.

Vite prints the local URL, normally `http://localhost:5173`. Set `VITE_BACKEND_URL` in `frontend/.env` if the API is hosted elsewhere. `VITE_MAPTILER_API_KEY` is optional and used for map tiles.

The Python camera worker is optional. Leave `VITE_ADAS_URL` empty to use the backend's simulated status and control endpoints. To show a live camera stream, run a compatible edge worker separately and set `VITE_ADAS_URL` to its base URL, for example `http://localhost:5050`.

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
| `/api/safety` and `/api/events` | Driver safety events |
| `/api/adas` | ADAS status, camera controls, stream, and simulation hooks |
| `/api/risk` | Risk evaluation and latest predictions |
| `/api/analytics` | Fleet KPI and trend summaries |
| `/api/simulation` | Scenario, route, and simulator controls |

Real-time telemetry is served over Socket.IO from the backend server. See `backend/src/routes/` and `backend/src/socket/` for endpoint and event details.

## Database notes

- The Prisma schema is at `backend/prisma/schema.prisma` and currently uses SQLite.
- `npx prisma db push` creates or updates the local schema; `npm run seed` loads demo records.
- `npm run seed` refuses to overwrite an already populated database unless `ALLOW_DEMO_RESET=true` is explicitly set. Use that override only for a disposable local database.
- `docker compose up -d db` starts a PostgreSQL 15 container, but switching the app to PostgreSQL also requires changing the Prisma datasource and the database URL. Starting the container alone does not switch the application database.
- Local database files are intended for development; back them up before deleting or resetting them.

## Repository layout

```text
backend/       Express API, Prisma schema, services, and scenario tests
frontend/      React dashboard and map-based UI
e2e-tests/     End-to-end test tooling
ml/            Python ML scripts and research modules
*.md           Project documentation and research reports
*.pdf          AI research specification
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
