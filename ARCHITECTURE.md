# Architecture

```mermaid
flowchart LR
  B[Browser<br/>React, Three.js, speech] -- static files, HTTPS --> P[Cloudflare Workers<br/>static assets]
  B -- "REST and WebSocket, HTTPS" --> N
  subgraph R[Render free web service, one container, 512 MB]
    N[Node: API, sockets,<br/>safety engine, simulator] -- localhost only --> M[Python: LightGBM + TreeSHAP,<br/>BM25 + FAISS, copilot]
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

**One container for Node and Python** works because the retrieval index is fitted with NumPy, not a neural network, and the models are 1.5 MB in total. CI runs the image inside 512 MB and 0.1 CPU on every push and prints what it measured.

**Safety does not depend on the cloud.** Fatigue rules run in the engine without the ML service or any language model. The camera worker warns inside the cab on its own. A sleeping server only stops the office from seeing it.

**Real or simulated.** Vehicle movement, driver faces and the driver-risk labels are simulated. The brake model learned from real Scania records and replays them. The app labels each of these.
