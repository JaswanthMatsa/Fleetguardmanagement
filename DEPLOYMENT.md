# Running and deploying FleetGuard

Everything here is free. Running it on your own machine comes first; putting it online follows.

# Running it locally

## Prerequisites

- Node.js 20.19+ or 22.12+
- Python 3.12 or newer for the ML service
- Optional: a webcam, Docker, and one free LLM key


## Quick start

Run each service in its own terminal from the repository root.

### 1. Configure the backend

```bash
cp .env.example .env
cp .env.example backend/.env   # the Prisma commands read this one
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

```bash
cd frontend
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
npm ci
npm run dev
```

The camera stream is reached through the backend, so no camera URL is needed here. Vite listens on `http://localhost:5173`.

### 4. Run the ML service (port `5001`)

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS and Linux: source .venv/bin/activate
pip install -r ml/requirements.txt
python ml/src/app.py
```

Without it, alerts still work, the risk score uses a built-in formula, and the copilot says that it is offline. Linux needs the `libgomp1` package; macOS needs `brew install libomp`.

### 5. Optional: let a language model write the answers

Put **one** free key in the root `.env` and restart the ML service:

| Provider | Variable | Get a key |
|---|---|---|
| Groq | `GROQ_API_KEY` | console.groq.com |
| Google AI Studio | `GEMINI_API_KEY` | aistudio.google.com |
| OpenRouter | `OPENROUTER_API_KEY` | openrouter.ai |

If a provider fails or reaches its limit, the next one is tried, then the built-in template. Free models are renamed often: if answers say "no LLM" with an HTTP 404, set `GROQ_MODEL`, `GEMINI_MODEL` or `OPENROUTER_MODEL` to a current name. Questions and the fleet records needed to answer them are sent to that provider. Driver names, e-mail addresses, positions and heart rate are left out, but whatever you type yourself is sent as it is.

### 6. Optional: run the camera worker (port `5050`)

```bash
pip install -r ml/requirements-edge.txt
python run_edge_worker.py
```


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
| `npm run test:ai` | Check the AI routes, privacy, outages, rate limits and CORS (needs a seeded, disposable `DATABASE_URL`) |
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

### ML (`ml/`)

`python -m pytest ml/tests` checks the models, SHAP sums, retrieval, refusals and the LLM fallback.

Real-data extraction and evaluation also require separately obtained datasets and their labels. See [ml/PASS4_REPORT.md](ml/PASS4_REPORT.md) for the current data status, supported commands, limitations, and license/consent checklist. The DMD replay additionally requires backend dependencies and creates an isolated `pass4_replay.db` under the requested output directory.


## API overview

The Express server mounts these route groups:

| Prefix | Area |
| --- | --- |
| `/health`, `/api/health` | Service health |
| `/api/auth` | Login, registration, and current-user endpoints |
| `/api/vehicles` | Fleet vehicle records |
| `/api/drivers` | Driver records |
| `/api/trips` | Trip records and status |
| `/api/safety` and `/api/events` | Safety events, incident status updates (`PATCH /:id`), and CSV export (`GET /export`) |
| `/api/adas` | ADAS status, camera controls, stream, and simulation hooks |
| `/api/risk` | Risk evaluation and latest predictions |
| `/api/settings/alarm` | How often the fatigue watch may disturb an alert driver |
| `/api/ai` | `POST /copilot`, `GET /vehicles/:id/diagnostics`, `GET /vehicles/:id/report` (PDF), `GET /research`, `GET /status` |
| `/api/analytics` | Fleet KPI and trend summaries |
| `/api/telemetry/ingest` | Real GPS / OBD-II / CAN readings (device token or staff) |
| `/api/notifications` | Alert channel status and test send |
| `/api/simulation` | Scenario runner, route calc, `time-scale`, and `ingest-gps` |

**Edge ADAS Worker (`localhost:5050`):** `/status`, `/video_feed`, `/toggle_camera`, `/inject_drowsiness`, `/reset_drowsiness`, `/config`.  
**ML service (`localhost:5001`, never public):** `/health`, `/predict`, `/explain`, `/simulate`, `/maintenance/{vehicle}`, `/copilot`, `/retrieve`, `/research`.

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


## Database notes

- The Prisma schema is at `backend/prisma/schema.prisma` and currently uses SQLite.
- `npx prisma db push` creates or updates the local schema; `npm run seed` loads demo records.
- `npm run seed` refuses to overwrite an already populated database unless `ALLOW_DEMO_RESET=true` is explicitly set. Use that override only for a disposable local database.
- Local database files are intended for development; back them up before deleting or resetting them.


## Own routing server (optional)

Routes come from the public OSRM demo server by default. To host your own, download a map extract (for example from Geofabrik) to `osrm/map.osm.pbf`. All of India needs a lot of memory to prepare; a single zone is much lighter.

```bash
docker compose --profile routing-setup run --rm osrm-prepare
```

```bash
OSRM_BASE_URL=http://osrm:5000 docker compose --profile routing up -d
```

# Deploying for ₹0

Cloudflare Workers static assets (website) + Render (API and ML) + Neon (database). None of them needs a card for the free plan. If one asks for a card, stop: without a card there can be no charge.

## First time

**1. Neon.** Create a project in the Singapore region and copy its connection string.

**2. Render.** Open `https://render.com/deploy?repo=https://github.com/JaswanthMatsa/Fleetguardmanagement`. Check that the plan says **Free**, then fill in:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The Neon connection string |
| `FRONTEND_URL` | `https://fleetguard.YOUR-SUBDOMAIN.workers.dev` |
| `GROQ_API_KEY` and the other keys | Leave empty, or one free key |

Render makes `JWT_SECRET`, `SEED_ADMIN_PASSWORD` and `SEED_PASSWORD` itself. Read the last two under **Environment**. Share only `SEED_PASSWORD` (manager and driver) with reviewers.

**3. Cloudflare.** Create an API token from the template **Edit Cloudflare Workers**, for your account only. The first deployment creates the site from `frontend/wrangler.jsonc`.

**4. GitHub.** Under **Settings, Secrets and variables, Actions** add:

| Secret | Value |
|---|---|
| `RENDER_DEPLOY_HOOK` | Render service, Settings, Deploy Hook |
| `CLOUDFLARE_API_TOKEN` | From step 3 |
| `SMOKE_PASSWORD` | The value of `SEED_PASSWORD` |

| Variable | Value |
|---|---|
| `RENDER_URL` | `https://YOUR-SERVICE.onrender.com` |
| `CLOUDFLARE_ACCOUNT_ID` | In the address of the Cloudflare dashboard |
| `SITE_URL` | `https://fleetguard.YOUR-SUBDOMAIN.workers.dev` |

## Every time after that

Push or merge to `master`. GitHub Actions runs all checks, deploys the backend, waits until that exact commit answers, and only then replaces the website. A failed check stops everything, so the working version stays online.

Check a deployment by hand:

```bash
API=https://YOUR-SERVICE.onrender.com WEB=https://fleetguard.YOUR-SUBDOMAIN.workers.dev EMAIL=manager@fleetguard.ai PASSWORD=... node deploy/smoke.mjs
```

## Limits of the free plans

Read from the providers' pages on 28 December 2026. They change.

| Host | Limit | What happens |
|---|---|---|
| Render | 512 MB memory, temporary disk | Data must live in Neon |
| | Sleeps after 15 quiet minutes | The next visitor waits about a minute; the site says so |
| | 750 hours a month | Enough for one service all month |
| | 5 GB outgoing traffic a month | Services stop until next month if no card is on file |
| | 500 build minutes a month | No new builds until next month |
| Neon | 1 GB, 100 compute hours, 5 GB traffic | Suspended until next month; data is kept |
| Cloudflare | Requests for static files are free and unlimited | Builds run in GitHub Actions |

An open Live page uses about 17 KB/s, or 60 MB an hour, so 5 GB is roughly 80 hours of watching. Do not add a service that pings the server to keep it awake.

Do not add a payment card to Render: with one, extra traffic is billed.

## Problems

| Sign | Cause |
|---|---|
| `JWT_SECRET must be...` in the log | It is missing or shorter than 32 characters |
| `database not reachable` | Wrong `DATABASE_URL`, or Neon's monthly hours are used up |
| The site says the server does not answer | Open `/health` on Render. If that works, `FRONTEND_URL` does not match the site's address exactly |
| "Reconnecting" stays | Same cause: sockets check `FRONTEND_URL` too |
| `ml: offline` in `/health` | The Python part starts later than Node. Wait a minute, then read the log |
| `daily limit reached` under an answer | `LLM_DAILY_LIMIT` is used up; answers quote the sources until the next day |

## If it outgrows free

In this order: a paid Render instance (no sleeping), then a separate ML service (`ML_SERVICE_URL` already allows it), then Redis for rate limits and sockets if there is more than one server.
