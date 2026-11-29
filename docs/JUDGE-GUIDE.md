# DriftGuard AI judge guide

**What to try.** Open the replay, select **Play** or use the timeline. At **11s**, TRUCK_001 forecasts a coolant warning. At **23s**, the reading crosses 100 °C, and the evidence panel recommends inspecting the coolant system. At **24s**, TRUCK_003’s feed becomes stale. Select TRUCK_005 for voltage recovery or TRUCK_006 for an abrupt transmission fault. Open a maintenance incident to see its individual alert readings.

**App and pipeline access.** The local judge candidate is available at `http://127.0.0.1:4173/` after the commands below. The [public Vercel app](https://driftguard-replay.vercel.app/) serves the existing release pending approval of this candidate. Condense judge access requires a verified pipeline URL and viewer invitation from the workspace owner. [Pipeline setup and evidence](CONDENSE.md).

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

**Measured on synthetic telemetry.** Ten trucks produced 324 health readings and 94 alert events. Threshold rules detected **3/3** labeled episodes with **0 missed**. Forecasts preceded **2/3** episodes by **12 s** and **8 s**. The abrupt transmission event had no forecast. Four designated clean baselines produced **0 false alerts in 140 readings**. The interrupted feed became stale **16 s** after its last reading on the one-second replay clock. [Methods and limitations](EVALUATION.md).

**Limitations and declarations.** Thresholds are demonstration settings. The forecasts estimate sensor crossings. The inherited Isolation Forest is experimental and limited to its reference vehicle, TRUCK_001. The browser replay was generated from synthetic data. The repository and archive supplied inherited processing, model and application assets. The UI uses React, Recharts and Lucide. Codex assisted with integration, implementation, testing and documentation. Copyright ownership and redistribution permission for the inherited assets are pending confirmation. [Submission and demo details](DEMO-SCRIPT.md).
