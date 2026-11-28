# DriftGuard AI

DriftGuard helps a fleet operator triage abnormal vehicle telemetry. It shows the latest vehicle state, time-series traces, sensor evidence, maintenance alerts and forecasts of configured warning thresholds.

## Public replay

[Open the public fleet replay](https://ruchit-chovatiya.github.io/DriftGuard/).

The production frontend plays a 34-second synthetic scenario and works without an API. Three virtual trucks represent rising coolant temperature, a steady reference, and an interrupted feed. Pause or restart the replay, choose a truck, and inspect its sensor history, evidence and alerts.

The coolant forecast first appears at 11 seconds. The simulated truck reaches the configured 100 °C warning at 23 seconds. The 12-second lead is measured on this deterministic replay.

## Run locally

Requirements are Python 3.14 and Node.js 24. From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn backend.main:app --port 8000
```

On Linux or macOS, replace `.\.venv\Scripts\python` with `.venv/bin/python`. In another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open the address printed by Vite. From the repository root in a third terminal, stream the synthetic readings into SQLite to exercise the API and dashboard:

```powershell
.\.venv\Scripts\python -m simulation.replay
```

Python regenerates the checked-in browser fixture with the same scoring code:

```powershell
.\.venv\Scripts\python -m simulation.replay --export
```

The public replay build is produced by `npm run build` from `frontend`. Use `npm run preview` to serve it locally. The GitHub Pages workflow can publish this build once the repository has Pages configured with GitHub Actions as its source.

## Architecture

```mermaid
flowchart LR
  A["Synthetic vehicle feed"] --> C["DriftGuard analysis"]
  K["Optional Kafka input"] --> W["Kafka worker"] --> C
  C --> O["Scored events and alerts"]
  O --> Q["Kafka output topics"] --> R["SQLite writer"]
  O --> R
  R --> D["SQLite"] --> F["FastAPI"] --> U["React dashboard"]
  O --> J["Synthetic replay export"] --> U
```

The live Kafka worker uses `python -m streaming.processor`. Run `python -m streaming.store_results` to store its health and alert topics in the same database as FastAPI. Kafka workers use environment variables supplied by your own Kafka environment. The synthetic replay does not require a broker.

## Configuration

- `DRIFTGUARD_DATABASE` sets the database path for the API and SQLite writers. The default is `data/driftguard.db`.
- `DRIFTGUARD_CORS_ORIGINS` adds comma-separated allowed frontend origins.
- `VITE_API_URL` sets the dashboard's API URL at build time. The development default is `http://127.0.0.1:8000`. Empty or unset in production selects replay mode.
- Kafka connection variables are `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM`, `KAFKA_USERNAME` and `KAFKA_PASSWORD`. Inject credentials through the runtime.
- Supply `KAFKA_INPUT_TOPIC`, `KAFKA_PROCESSED_TOPIC`, `KAFKA_HEALTH_TOPIC`, `KAFKA_ALERTS_TOPIC`, `KAFKA_CONSUMER_GROUP` and `KAFKA_STORAGE_GROUP` for your own broker and topic naming.

## Interpretation

Health scores use demonstration rules. The Isolation Forest model supplied with the original project applies to its reference asset only. Threshold forecasts extrapolate a recent sensor trend and depend on sufficient, regularly sampled data. The app cannot establish whether a mechanical failure will occur. The included replay is wholly synthetic.

The original DriftGuard repository supplies the Kafka processor and anomaly model. The project archive supplies the React and FastAPI application layers and model preparation scripts. The portfolio integration and synthetic replay were developed with Codex and checked against the generated event stream.
