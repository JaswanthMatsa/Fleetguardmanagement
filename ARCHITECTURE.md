# Architecture

```mermaid
flowchart LR
  B[Browser<br/>React, Three.js, speech] -- static files, HTTPS --> P[Cloudflare Workers<br/>static assets]
  B -- "REST and WebSocket, HTTPS" --> N
  subgraph R[Render free web service, one container, 512 MB]
    N[Node: API, sockets, safety engine,<br/>simulator, 2-minute window] -- localhost only --> M[Python: LightGBM + TreeSHAP,<br/>minute-ahead forecast,<br/>BM25 + FAISS, copilot]
  end
  N -- TLS --> D[(Neon PostgreSQL)]
  M -. optional, capped .-> L[Groq, Gemini or OpenRouter<br/>free keys]
  E[In-cab camera worker<br/>laptop or vehicle] -. device token .-> N
```

**Why these hosts** (official documentation read on 28 December 2026):

| Option | Decision | Reason |
|---|---|---|
| Cloudflare Workers static assets | Website | Free, unlimited requests for static files, own headers, and an address known before the first deployment |
| Cloudflare Pages | Works too | Nearly the same; the address depends on which names are still free |
| Render free web service | API and ML | Runs our Docker image with WebSockets, 512 MB. Sleeps after 15 quiet minutes |
| Neon | Database | 1 GB, and it wakes by itself when queried |
| Supabase | Works too | 500 MB. Pauses after a quiet week and must be resumed by hand, which is awkward for a demo |
| Render PostgreSQL | No | A free database expires after 30 days |
| Hugging Face Spaces | No | Docker Spaces now need a paid plan |
| Vercel | No | Functions end after 300 s, but the simulator and sockets need a server that keeps running |

**The minute-ahead forecast.** The safety engine says what is happening now. A separate model answers a harder question: will this driver's eyes close within the next minute? Node keeps two minutes of once-a-second readings per vehicle and posts the raw window to Python, which builds the features with the same code that trained the model, so the live path and the training path cannot drift apart. It never blocks the safety loop, and the engine's own rules decide alerts whether or not a forecast arrives. Method, measured quality and limits: `docs/EXPERIMENTAL_RESULTS.md`, studies F and G.

**Knowing when to stop trusting it.** Two checks sit beside the forecast. If the camera has seen too little of the window, the model says "not sure" instead of a number, because without the camera it was measured at chance. Separately, every live row is counted into the bins its training data defined, and `GET /forecast/drift` reports how far the two have parted. Neither is shown to a driver; both are for whoever operates the fleet.

**One container for Node and Python** works because the retrieval index is fitted with NumPy, not a neural network, and the models are small. CI runs the image inside 512 MB and 0.1 CPU on every push and prints what it measured.

**Safety does not depend on the cloud.** Fatigue rules run in the engine without the ML service or any language model. The camera worker warns inside the cab on its own. A sleeping server only stops the office from seeing it.

**Real or simulated.** Vehicle movement, driver faces and the driver-risk labels are simulated. The minute-ahead forecast was trained and measured on a simulated fleet whose sleepiness follows a published human model, so its scores describe a method and not real driving; it must be retrained on real drivers before anyone relies on it. The brake model learned from real Scania records and replays them. The app labels each of these.
