# FleetGuard AI — Project Gap Analysis & Engineering Roadmap

This document outlines the current implementation status, architectural gaps, and remaining work items required to bring **FleetGuard AI** from its current prototype/simulation stage to a complete, production-grade commercial fleet safety platform.

> **Update 2026-12-24.** Done: camera worker, ML link, PostgreSQL + Docker packaging, HTTP/MQTT telemetry ingestion, alert dispatch (webhook, SMS, email), incident workflow, CSV export, driver cab screen, role-based access, geofencing and off-route alerts, PDF reports, self-hosted OSRM option, real-data trainer.
> Also done, 2026-12-25: assigning and archiving incidents, staff accounts, session renewal, PostgreSQL migrations, installable driver app with rest stops, eye model and blink rule tested on real people, wrist band (simulated), fit check, co-driver.
> Not needed: Redis. One server holds the live state in memory; it matters only when running several.
> Open: YawDD and DMD (licence needed), real accident outcomes for the risk score, and tests with real drivers. The sections below are the original analysis.

---

## 1. Executive Summary & Architecture Gap

FleetGuard AI combines telematic simulation, cognitive fatigue modeling, and an enterprise fleet dashboard. While the core Express backend, React UI, SQLite persistence, and simulation engine are operational, several critical peripheral systems (e.g., live physical camera vision, real benchmark dataset validation, production database clustering, and hardware IoT ingestion) are stubbed, simulated, or pending implementation.

```mermaid
flowchart TD
    subgraph Operational["Implemented & Operational"]
        UI["React 19 + Vite Dashboard (Port 5173)"]
        API["Express + TypeScript Backend (Port 5000)"]
        SIM["Kinematic Telematics Simulator (10Hz)"]
        DB_L["Prisma ORM + SQLite (dev.db)"]
        PAT["Patent Logic: Workload Gate & Cognitive Headroom"]
    end

    subgraph Missing["Gaps & Remaining Work Items"]
        EDGE["Edge ADAS Vision Worker (Port 5050 - Missing)"]
        FAST_ML["FastAPI ML Service Link (Port 5001 - Disconnected)"]
        REAL_DATA["Real Benchmark Training (YawDD, UTA-RLDD, DMD)"]
        PG["PostgreSQL Migration & Redis Caching"]
        IOT["Real Telematics Ingestion (MQTT / OBD-II)"]
        DISP["Automated Alert Dispatch (SMS / Email / Push)"]
        CAB["In-Cab Driver Display / Tablet PWA"]
    end

    UI <--> API
    API <--> SIM
    API <--> DB_L

    EDGE -.->|"Missing Stream / Video Feed"| API
    FAST_ML -.->|"Disconnected Predict API"| API
    IOT -.->|"Needs Ingestion Endpoint"| API
    API -.->|"Needs Migration"| PG
    API -.->|"Needs Escalation Hooks"| DISP
```

---

## 2. Priority & Complexity Matrix

The table below summarizes all incomplete work streams categorized by impact and engineering complexity:

| Domain | Task Description | Priority | Complexity | Current State | Target Deliverable |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Vision & Edge** | Physical Camera ADAS Worker | **P0 (Critical)** | Medium | Offline / Simulated fallback | Python MediaPipe edge worker on port `5050` with live MJPEG feed |
| **ML & AI** | Wire Backend to FastAPI Microservice | **P0 (Critical)** | Low | Disconnected (port `5001` unused) | Express `/api/risk` queries FastAPI `/predict` and `/explain` |
| **ML & AI** | Train Models on Real Benchmark Data | **P1 (High)** | High | Trained on synthetic vectors | Models trained on labeled YawDD / UTA-RLDD / DMD video data |
| **Database** | Migrate from SQLite to PostgreSQL | **P1 (High)** | Low | SQLite file (`dev.db`) | PostgreSQL container in `docker-compose.yml` with Prisma migrations |
| **Infrastructure** | Full Docker Containerization | **P1 (High)** | Medium | Only DB containerized | Dockerfiles for frontend, backend, ML, and multi-service compose |
| **Telematics** | Real Hardware / IoT Ingestion | **P2 (Medium)** | High | 100% simulated loop | MQTT / Webhook ingestion endpoint for GPS, OBD-II, and CAN-bus |
| **Operations** | Automated Alert Dispatch (SMS/Email) | **P2 (Medium)** | Low | Displayed in UI only | Twilio SMS, SendGrid email, or Webhook notifications for Tier 3 events |
| **Operations** | Incident Audit & Resolution Workflow | **P2 (Medium)** | Low | View-only audit table | Status lifecycle: Acknowledge $\rightarrow$ Assign $\rightarrow$ Resolve $\rightarrow$ Archive |
| **Operations** | Compliance & Safety Report Export | **P2 (Medium)** | Low | None | Downloadable PDF / CSV incident and shift audit reports |
| **Mobile / HMI** | In-Cab Driver Tablet Companion (PWA) | **P3 (Future)** | Medium | Web manager dashboard only | Driver-facing mobile UI with audio pacing alerts & rest recommendations |
| **Security** | Role-Based Access Control (RBAC) | **P3 (Future)** | Medium | Roles defined in schema only | Route-level guards enforcing Admin vs. Manager vs. Driver privileges |

---

## 3. Detailed Work Breakdown

### Work Item 1: Physical Camera Edge ADAS Worker (Port 5050)

> [!IMPORTANT]
> The UI currently shows the driver monitoring camera as "offline" because the separate edge worker process is not present in the repository.

#### Remaining Tasks:
1. **Edge Service Creation (`edge_worker/app.py`):**
   - Create a standalone Python service using `FastAPI` or `Flask` running on `http://localhost:5050`.
   - Integrate **OpenCV** (`cv2.VideoCapture`) to bind to the local laptop webcam (device `0`) or an external USB/IP camera.
2. **MediaPipe Face Mesh Processing:**
   - Ingest video frames at 30 FPS.
   - Detect 468 facial landmarks to compute real-time ocular and oral metrics:
     - **Eye Aspect Ratio (EAR):** $\text{EAR} = \frac{\|p_2 - p_6\| + \|p_3 - p_5\|}{2 \|p_1 - p_4\|}$
     - **Mouth Aspect Ratio (MAR):** $\text{MAR} = \frac{\|m_2 - m_8\| + \|m_3 - m_7\| + \|m_4 - m_6\|}{3 \|m_1 - m_5\|}$
     - **Head Pose Estimation:** SolvePnP using nose, chin, and eye corners for Pitch (nodding/drowsiness) and Yaw (distraction/looking away).
3. **API & Streaming Endpoints:**
   - `GET /status`: Returns JSON containing `{ camera_active, ear, mar, fps, current_stage, face_detected }`.
   - `GET /video_feed`: Streams a multipart MJPEG stream (`multipart/x-mixed-replace; boundary=frame`) with facial landmark bounding boxes overlaid.
   - `POST /toggle_camera`: Enables/disables the camera hardware.
   - `POST /inject_drowsiness`: Software simulation hook for testing alarms.

---

### Work Item 2: Real-World Dataset Training & ML Service Integration

#### Remaining Tasks:
1. **Acquire Labeled Datasets:**
   - Obtain research licenses and download benchmark video datasets:
     - **YawDD:** For yawn vs. speech discrimination under varying lighting.
     - **UTA-RLDD:** For continuous drowsiness detection across multi-stage fatigue.
     - **DMD (Driver Monitoring Dataset):** For microsleep lead-time verification.
2. **Execute Feature Extraction Pipeline:**
   - Run [ml/extract_features.py](file:///c:/Users/jaswa_2jfsdlh/OneDrive/Desktop/Capstone%20project/ml/extract_features.py) to generate feature CSVs containing timestamps, EAR, MAR, pitch, yaw, and blink dynamics.
   - Run dataset metric scripts in `ml/metrics/` to establish baseline AUC, ROC, and sensitivity numbers.
3. **Re-train Predictive Model:**
   - Replace synthetic training in [ml/src/train.py](file:///c:/Users/jaswa_2jfsdlh/OneDrive/Desktop/Capstone%20project/ml/src/train.py) with cross-subject k-fold cross-validation on real data.
   - Export optimized `risk_model.pkl` to `ml/models/`.
4. **Connect Express Backend to FastAPI (Port 5001):**
   - Currently, [backend/src/routes/risk.routes.ts](file:///c:/Users/jaswa_2jfsdlh/OneDrive/Desktop/Capstone%20project/backend/src/routes/risk.routes.ts) calculates risk locally using heuristics.
   - Update `risk.routes.ts` to make an asynchronous HTTP POST call to `http://localhost:5001/predict` and `http://localhost:5001/explain`.
   - Pass real SHAP feature contributions back to the frontend to power the radar and bar charts on the **Risk Intelligence** page.

---

### Work Item 3: Database & Production Infrastructure

#### Remaining Tasks:
1. **PostgreSQL Migration:**
   - Change Prisma datasource in [backend/prisma/schema.prisma](file:///c:/Users/jaswa_2jfsdlh/OneDrive/Desktop/Capstone%20project/backend/prisma/schema.prisma):
     ```prisma
     datasource db {
       provider = "postgresql"
       url      = env("DATABASE_URL")
     }
     ```
   - Generate initial migration: `npx prisma migrate dev --name init_postgres`.
   - Update `.env` to point `DATABASE_URL` to `postgresql://postgres:password@localhost:5432/fleetguard?schema=public`.
2. **Complete Dockerization:**
   - Create `backend/Dockerfile` using multi-stage Node.js 22 alpine.
   - Create `frontend/Dockerfile` building Vite static assets and serving via Nginx.
   - Create `ml/Dockerfile` containing Python 3.11 with FastAPI and uvicorn.
   - Update [docker-compose.yml](file:///c:/Users/jaswa_2jfsdlh/OneDrive/Desktop/Capstone%20project/docker-compose.yml) to spin up all services together (`db`, `backend`, `frontend`, `ml-service`, and optional `edge-camera`).

---

### Work Item 4: Real Telematics & Hardware Networking

#### Remaining Tasks:
1. **MQTT Telematics Broker / Ingestion Route:**
   - Add an ingestion controller: `POST /api/telemetry/ingest` or an MQTT listener subscribing to `fleet/+/telemetry`.
   - Accept real payloads: `{ vehicleId, lat, lng, speed, rpm, steerRate, latAccel, fuel, batteryVoltage, timestamp }`.
   - Ingest data into the active trip timeline and stream updates over Socket.IO to connected clients.
2. **Geofencing Engine:**
   - Allow fleet managers to draw polygon geofences or corridor buffers on the map.
   - Detect corridor deviations or entries into restricted/hazardous zones.
   - Fire automated events into the `DriverSafetyEvent` table.
3. **Self-Hosted Routing:**
   - Replace dependencies on the public OSRM demo server (`router.project-osrm.org`) with a self-hosted OSRM backend container or integrate MapTiler Cloud with an active API key.

---

### Work Item 5: Security, RBAC & Operations Features

#### Remaining Tasks:
1. **Role-Based Access Control (RBAC):**
   - Enforce authorization middleware on endpoints:
     - `ADMIN`: User management, system calibration, fleet deletions.
     - `FLEET_MANAGER`: Vehicle dispatch, incident management, simulation controls.
     - `DRIVER`: View own trips, view personal safety rating, receive in-cab alerts.
2. **Emergency Alert Escalation:**
   - Integrate an SMS notification provider (e.g. Twilio) or webhook dispatcher (Slack / PagerDuty / Web Push).
   - Automatically trigger emergency dispatches when a driver experiences a Tier 3 (Severe) micro-sleep or cognitive collapse ($CH\_I \le 0.30$).
3. **Incident Lifecycle Management:**
   - Enhance [frontend/src/pages/Incidents.tsx](file:///c:/Users/jaswa_2jfsdlh/OneDrive/Desktop/Capstone%20project/frontend/src/pages/Incidents.tsx) with actionable controls:
     - Status badges: `PENDING_REVIEW` $\rightarrow$ `INVESTIGATING` $\rightarrow$ `RESOLVED`.
     - Assign responsible safety officer.
     - Form to append driver debrief notes.
4. **PDF / CSV Report Generator:**
   - Add export buttons to generate compliant shift audit reports for logistics regulators and insurance underwriters.

---

## 4. Suggested Implementation Phases

```mermaid
flowchart LR
    subgraph Phase1["Phase 1: Working Demo"]
        direction TB
        P1A["Webcam ADAS Worker (OpenCV + MediaPipe)"]
        P1B["Connect Backend to FastAPI ML (Port 5001)"]
    end

    subgraph Phase2["Phase 2: Production Hardening"]
        direction TB
        P2A["PostgreSQL Migration (Prisma)"]
        P2B["Full Docker Compose Orchestration"]
        P2C["RBAC Route Guards & Auth Refresh"]
    end

    subgraph Phase3["Phase 3: Hardware & Operations"]
        direction TB
        P3A["MQTT / Real Telematics Ingestion"]
        P3B["Emergency SMS / Webhook Dispatch"]
        P3C["Incident Lifecycle & PDF Export"]
    end

    Phase1 --> Phase2 --> Phase3
```
