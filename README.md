# FleetGuard AI

Fleet safety for Indian trucking: it watches for a driver falling asleep and for a part about to fail, and says so before either becomes a crash. The whole fleet is simulated, so the app runs end to end in a browser with no hardware at all.

[![CI](https://github.com/JaswanthMatsa/Fleetguardmanagement/actions/workflows/ci.yml/badge.svg)](https://github.com/JaswanthMatsa/Fleetguardmanagement/actions/workflows/ci.yml)
&nbsp;**[Try it](https://fleetguard.nancy727.workers.dev)** — press *Explore the app*; no account needed. The free server sleeps when nobody visits, so the first page can take about a minute.

![The fleet dashboard](docs/images/dashboard.png)

## What it does

- **Watches the driver.** The camera runs inside the browser; the video never leaves the device. Only a few eye measurements are sent, and only for a signed-in driver.
- **Warns a minute early.** A model trained on a simulated fleet estimates the chance the driver's eyes are about to close, and an alarm policy decides whether that is worth saying out loud.
- **Keeps quiet when it should.** Warnings are budgeted, held back while evidence is weak, and always overridden by a real emergency.
- **Checks the trucks.** Brake-failure risk learned from real Scania maintenance records, with the reasons shown.
- **Answers questions.** An assistant that retrieves from the fleet's own documents and refuses when it has no source.
- **Speaks six languages**, with voice, and works on a phone.

## What the models do

| | Measured on | Result |
|---|---|---|
| Minute-ahead fatigue forecast | 60 simulated drivers, 1,200 driving hours, no test driver ever trained on | ROC AUC 0.86, calibration error 0.008, about 2 false alarms an hour |
| Alarm policy | the same forecast scores, unseen drivers | catches nearly as many events as a fixed threshold, at under a quarter of the false alarms |
| Brake failure | real Scania APS records, official test set scored once | ROC AUC 0.996, catches 97.6% of failures |
| Unusual driving | simulated, one habit changed at a time | detectors compared, including where each is blind |

Five model families are compared — logistic regression, random forest, LightGBM, a GRU and a temporal convolutional network — with grouped cross-validation, probability calibration, ablations, sensor faults and repeated simulation seeds. Every number, and every limit, is in **[docs/EXPERIMENTAL_RESULTS.md](docs/EXPERIMENTAL_RESULTS.md)**.

These are simulated drivers. The numbers describe a method, not road safety, and nothing here is fit to rely on in a real cab until it has been retrained and tested on real driving.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React · Three.js · in-browser camera] --> P[Cloudflare<br/>static site]
  B -- REST and WebSocket --> N
  subgraph R[Render free tier · one container · 512 MB]
    N[Node: API, sockets,<br/>safety engine, simulator] -- localhost --> M[Python: LightGBM,<br/>forecast, retrieval]
  end
  N --> D[(Neon PostgreSQL)]
```

More in [ARCHITECTURE.md](ARCHITECTURE.md).

## Screens

| | |
|---|---|
| ![Live tracking](docs/images/live.png) **Live tracking** | ![Vehicle check](docs/images/vehicle-check.png) **Vehicle check** |
| ![Simulator](docs/images/simulator.png) **What-if simulator** | ![Assistant](docs/images/copilot.png) **Assistant** |

## Built with

| Layer | Stack |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind, Three.js, MediaPipe |
| Backend | Node, Express, Prisma, Socket.IO, PostgreSQL or SQLite |
| ML | Python, LightGBM, scikit-learn, JAX, FAISS, TreeSHAP |
| Hosting | Cloudflare, Render, Neon — all free tiers |

## Run it

```bash
cp .env.example .env && cp .env.example backend/.env
cd backend && npm ci && npx prisma db push && npm run seed && npm run dev   # API on :5000
cd ../frontend && cp .env.example .env && npm ci && npm run dev             # site on :5173
pip install -r ml/requirements.txt && python ml/src/app.py                  # models on :5001
```

Full setup, commands, API and deployment: **[DEPLOYMENT.md](DEPLOYMENT.md)**. To repeat the experiments: `python ml/experiments/run_all.py`.

## Licence

No licence has been chosen yet, so default copyright applies: the code may be read here but not reused. Open an issue if you need one.
