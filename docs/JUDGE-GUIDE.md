# DriftGuard AI judge guide

**What to try.** Open the replay and select **TRUCK_001**. The shared clock starts automatically and stops at **34s**, leaving final data available. At **11s**, TRUCK_001 forecasts a coolant warning. At **23s**, the reading crosses 100 °C, and the evidence panel recommends inspecting the coolant system. At **24s**, TRUCK_003’s feed becomes stale. Compare with TRUCK_002, then open **Vehicle incidents** or use **Find a garage** for sample cooling-service options.

**App and pipeline access.** Open the [public Vercel app](https://driftguard-replay.vercel.app/) or follow the commands below for a local copy at `http://127.0.0.1:4173/`. Condense judge access requires a verified pipeline URL and viewer invitation from the workspace owner. [Pipeline setup and evidence](CONDENSE.md).

```mermaid
flowchart LR
  S[Simulator] --> I[Kafka input]
  I --> P[Kafka processor]
  P --> H[Processed, health and alert topics]
  H --> D[SQLite writer and FastAPI]
  D --> U[React dashboard]
  S --> J[Offline replay export]
  P -. uses .-> C[Shared scoring logic]
  J -. uses .-> C
  J --> U
```

**Reproduce locally.** Use Python 3.14 and Node.js 24 from the repository root. No broker connection or secrets are required for replay mode.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m simulation.replay --export
python -m simulation.evaluate
cd frontend
npm ci
VITE_API_URL='' npm run build
npm run preview -- --port 4173
```

**Measured on synthetic telemetry.** The public ten-truck synthetic replay contains 324 scored readings and 94 alert events. The first coolant forecast gives 12 s of observed lead, and the feed becomes stale 16 s after the last reading. The corresponding synthetic evaluation detected 3/3 labeled faults, forecast 2/3, and emitted zero alerts in 140 clean baseline readings. [Methods and limitations](EVALUATION.md).

**Limitations and declarations.** Thresholds are demonstration settings. The forecasts estimate sensor crossings. The inherited Isolation Forest is experimental and limited to its reference vehicle, TRUCK_001. The browser replay was generated from synthetic data. The repository and archive supplied inherited processing, model and application assets. The UI uses React, Recharts, Lucide and Leaflet. The truck image was generated for DriftGuard. Optional real garage lookup uses OpenStreetMap. Codex assisted with integration, implementation, testing and documentation. Copyright ownership and redistribution permission for the inherited assets are pending confirmation. [Submission and demo details](DEMO-SCRIPT.md).
