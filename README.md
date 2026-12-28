# FleetGuard AI

[![CI and deploy](https://github.com/JaswanthMatsa/Fleetguardmanagement/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/JaswanthMatsa/Fleetguardmanagement/actions/workflows/ci.yml)

FleetGuard watches over truck drivers. A rule-based safety engine warns a driver before they fall asleep. Small, explainable models score risk, and a copilot answers questions with sources. It runs for free on Cloudflare and Render.

**Try it: [fleetguard.nancy727.workers.dev](https://fleetguard.nancy727.workers.dev)** — press **Explore the app**; no account needed. The server sleeps when nobody visits, so the first page can take about a minute. The fleet is made up.

> **What is real and what is not.** Alerts come from rules, never from a language model. The fatigue watch was tested on **58 real people** at home, not on drivers. The live risk score learned from **simulated** labels. The brake model learned from **60,000 real Scania truck records**, but FleetGuard's own trucks only replay that data as an example. [docs/EXPERIMENTAL_RESULTS.md](docs/EXPERIMENTAL_RESULTS.md) has every number, including the ones that are not flattering.

## What it includes

- **Fatigue watch (the research core, "Alarm Budget"):** learns how each driver usually blinks and warns when blinks slow down. The manager chooses how often an alert driver may be disturbed, and the threshold follows from a proof, not from guesswork. Under **Settings, Fatigue warnings**.
- **Home, Live, Vehicle check, Incidents, Trips, Drivers:** plain words first, details behind "What lowers it" and "Why this score".
- **Guard Buddy:** a 3D helper that understands and speaks **Hindi, English and Hinglish**. Fleet questions are answered from live data; other questions from the guides, with sources.
- **Seven languages:** English, हिन्दी, ਪੰਜਾਬੀ, বাংলা, मराठी, தமிழ், తెలుగు. The driver's screen adds ಕನ್ನಡ.
- **Research page** (flask icon): the studies, baselines, ablations, limits and the simulator. In English only.
- **Safety engine, camera worker, trips, zones, roles, fit check, co-driver, wrist band and a driver's phone app.**

### Visitors, accounts and the camera

| Who | How | What they may do |
| --- | --- | --- |
| Guest | **Explore the app** | See every page except Settings, ask Buddy, try a what-if, use the camera. Nothing is changed or saved |
| Member | **Create account** | Also start and end trips, run demos, and connect their camera to a truck |
| Driver, maintenance, manager, admin | The admin adds them, or raises a member's role under **Settings, Team** | As before |

Guests and members never see email addresses, licence numbers, eye measurements or the list of accounts. Email addresses are not verified, and a forgotten password is reset by the admin. `OPEN_SIGNUP=false` on the backend closes both doors for a private fleet.

**The camera on the Live page runs in the browser**, with the same face tracker and eye model as the in-cab worker (`frontend/src/vision`; `ml/tests/test_web_eyes.py` checks that both give the same answer). The video never leaves the device. A guest sends nothing. A member sends a few numbers twice a second (how open the eyes and mouth are, how long the eyes have been shut, blink lengths); they stay in memory, other visitors do not see that truck's safety check meanwhile, and nothing is recorded, texted or emailed. A manager's camera counts as the truck's real one. After retraining the eyes, run `python ml/src/export_eyes_web.py`.

### Languages

Every phrase is one line in `frontend/src/i18n/phrases.txt`, so a translator needs no code. The translations have **not been checked by native speakers**; please have them reviewed before real use. Names, places, guides and PDF reports stay in English or as they were typed.

### Buddy's voice

Speaking and listening use the browser, so they are free. Buddy answers in the language of the question, or in the one you pick. The speaker button mutes it, and the choice is remembered.

- Hindi speech needs a Hindi voice on the device. Android and Chrome usually have one; on Windows add it under Settings, Time and language, Speech.
- The microphone works in Chrome, Edge and Safari, and only over HTTPS or on localhost. **Chrome sends the recording to Google** to turn it into text. It listens only after you press the button.
- Without an LLM key, Hindi answers come from a prepared Hindi digest of the guides (`ml/knowledge/hindi.txt`).

## Architecture

```text
Cloudflare (static)                       Render free service, one container
React, Three.js, GSAP   ── HTTPS, wss ──► Express API, safety engine, simulator ──► SQLite (rebuilt on start)
                                              │                                       or Neon via DATABASE_URL
                                              ▼ localhost only
                                          Python service: LightGBM + TreeSHAP, BM25 + FAISS, copilot
                                              │
                                              ▼ optional
                                          Groq, Gemini or OpenRouter (else: quotes the sources)

On a vehicle or laptop: camera worker (port 5050), GPS and OBD devices over HTTP or MQTT
```

| Folder | What is in it |
|---|---|
| `backend/` | Express API, Prisma schema, safety engine, tests |
| `frontend/` | React app. `src/three/` holds the 3D scenes, built in code with no model files |
| `ml/fleetguard_ml/` | Models, retrieval, copilot and LLM client used by the live service |
| `ml/experiments/` | The studies, their questions and their results |
| `ml/knowledge/` | The documents the copilot may cite. Add a Markdown file to teach it more |
| `ml/src/` | The service (`app.py`), the camera worker and earlier training scripts |
| `deploy/`, `Dockerfile`, `render.yaml` | Free hosting |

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

## Deploy for free

Cloudflare, Render and Neon, at ₹0 a month. Follow [DEPLOYMENT.md](DEPLOYMENT.md). See also [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md) and [ROLLBACK.md](ROLLBACK.md).

Try the production image yourself: `docker build -t fleetguard . && docker run -p 5000:5000 -e JWT_SECRET=$(openssl rand -hex 32) fleetguard`

## Repeat the experiments

```bash
pip install -r ml/requirements-train.txt
python ml/experiments/run_all.py                    # all studies, then the report
python ml/experiments/run_all.py risk_simulation    # or just one
```

| Study | Script | Data |
|---|---|---|
| **E, Alarm Budget (main)** | `alarm_budget.py` | UTA-RLDD, 58 people |
| A, live risk score | `risk_simulation.py` | Simulated |
| B, drowsiness | `drowsiness.py` | UTA-RLDD blink features, downloaded from the authors' repository |
| C, brake failure | `maintenance_aps.py` | Scania APS, downloaded from UCI |
| D, retrieval | `rag_eval.py` | Questions in `rag_questions.json` |

Seeds and library versions are fixed. Study A also writes the live model to `ml/artifacts/`, and study C, which takes about 25 minutes, writes the brake failure model. Restart the ML service afterwards.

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

The camera times every blink. After 60 blinks FleetGuard knows how long this driver's usually last. Every two blinks it compares the last 30 with that. When they are clearly longer, a gentle warning starts and the co-driver asks. It never sounds the alarm by itself, and never learns from a driver whose fit check said "Tired". The arrow beside the camera starts learning again.

| Setting | False alerts an hour in an alert driver, at most, on average |
|---|---|
| Quiet | 1.3 |
| Balanced | 2.2 |
| Early | 4.5 |

These limits hold for new people like the 58 in the study, who sat at home. **Recalibrate with your own alert drivers before relying on them.** Demo trucks have no camera, so their blinks are simulated and say so. Databases created before this feature need one `npx prisma db push` in `backend/`; hosted ones update themselves.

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
