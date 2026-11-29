# DriftGuard AI

DriftGuard helps a fleet operator triage abnormal vehicle telemetry. It shows the latest vehicle state, time-series traces, sensor evidence, maintenance alerts and forecasts of configured warning thresholds.

## Judge demo

[Open the judge guide](docs/JUDGE-GUIDE.md) for local setup, evaluation, and pipeline access. The public demo automatically plays a ten-truck, 34-second synthetic replay with Fleet Overview, Vehicle Detail, Alerts, and Service Finder.

The Condense test logs cover a separate three-truck run. Reloading the public demo starts the synthetic replay at 0 seconds. Navigating within the demo keeps the shared clock running.

TRUCK_001’s Sensor History marks the **11s** forecast and **23s** threshold crossing. TRUCK_002 is the steady reference. TRUCK_003’s interrupted feed goes stale at **24s**, with its last reading marked at **8s**. [Evaluation and reproduction](docs/EVALUATION.md) · [Condense verification status](docs/CONDENSE.md) · [Demo script](docs/DEMO-SCRIPT.md).

[Open the current public Vercel release](https://driftguard-replay.vercel.app/).

The operator can open a shareable vehicle URL, inspect annotated systems on the original generated truck image, and find service options on an interactive OpenStreetMap street map. Sample garages are fictional and are labeled around a simulated Ahmedabad depot. The Vercel build supports an optional nearby Overpass lookup via `/api/garages`. Distances are straight-line estimates and real commercial-truck capability is shown when mapped. The sample list works when lookup or map tiles are unavailable. Both providers are best-effort and require no key. [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) · [Overpass provider terms](https://overpass.private.coffee/#terms-of-use).

## Run the local Kafka pipeline

Start Docker Desktop or another Docker Engine with Compose. From the repository root:

```powershell
docker compose up -d --build --wait
docker compose run --rm simulator
```

The second command sends one three-truck, 34-second run of synthetic telemetry. To run the separate ten-truck evaluation scenario, run `docker compose run --rm simulator python -m simulation.publish_kafka --extended` instead. Start it alongside the React development dashboard to watch readings and alerts arrive. The API is available at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

```powershell
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. Select **TRUCK_001** and watch the coolant temperature forecast, then the threshold alert. **TRUCK_002** remains steady and **TRUCK_003** stops reporting. Each run publishes 79 telemetry readings across the three trucks. The writer and API share a SQLite database. Kafka and SQLite data persist across `docker compose down` in the project's named volumes.

| Topic | Contents |
| --- | --- |
| `driftguard_telemetry` | Raw synthetic readings, keyed by truck |
| `driftguard_processed_telemetry` | Flattened readings and anomaly scores |
| `driftguard_vehicle_health` | Per-reading component scores, evidence and warnings |
| `driftguard_maintenance_alerts` | Threshold and predictive alerts |

Use `docker compose logs -f processor writer` to inspect the stream and `docker compose down` to stop it. The API is bound to loopback. The single-node Kafka broker stays inside the Compose network. The processor commits input offsets after Kafka confirms output delivery, and the writer deduplicates retries in SQLite by source event ID.

## Run the replay without Kafka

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

Generate the checked-in ten-truck browser fixture with the same scoring code:

```powershell
.\.venv\Scripts\python -m simulation.replay --export
```

The public replay build is produced by `npm run build` from `frontend`. Use `npm run preview` to serve it locally. The GitHub Pages workflow can publish this build once the repository has Pages configured with GitHub Actions as its source.

## Architecture

```mermaid
flowchart LR
  A["Synthetic vehicle feed"] --> K["Kafka raw topic"] --> C["DriftGuard processor"]
  C --> P["Processed telemetry topic"]
  C --> Q["Health and alert topics"]
  Q --> R["SQLite writer"] --> D["SQLite"] --> F["FastAPI"] --> U["React dashboard"]
  A --> J["Scored replay export"] --> U
```

For a Kafka sandbox you already control, run `python -m streaming.processor` and `python -m streaming.store_results` with its connection settings. Run `python -m simulation.publish_kafka` to send synthetic readings to its configured raw topic. The Compose setup creates the four demo topics automatically.

## Configuration

- `DRIFTGUARD_DATABASE` sets the database path for the API and SQLite writers. The default is `data/driftguard.db`.
- `DRIFTGUARD_CORS_ORIGINS` adds comma-separated allowed frontend origins.
- `VITE_API_URL` sets the dashboard's API URL at build time. The development default is `http://127.0.0.1:8000`. Empty or unset in production selects replay mode.
- Kafka clients read `KAFKA_BOOTSTRAP_SERVERS` and `KAFKA_SECURITY_PROTOCOL`. SASL brokers also require `KAFKA_SASL_MECHANISM`, `KAFKA_USERNAME` and `KAFKA_PASSWORD`. Inject credentials through the runtime.
- Supply `KAFKA_INPUT_TOPIC`, `KAFKA_PROCESSED_TOPIC`, `KAFKA_HEALTH_TOPIC`, `KAFKA_ALERTS_TOPIC`, `KAFKA_CONSUMER_GROUP` and `KAFKA_STORAGE_GROUP` for your own broker and topic naming.

## Interpretation

Health scores use demonstration rules. The Isolation Forest model supplied with the original project applies to its reference asset only. Threshold forecasts extrapolate a recent sensor trend and depend on sufficient, regularly sampled data. The app cannot establish whether a mechanical failure will occur. The included replay is wholly synthetic.

The original DriftGuard repository supplies the Kafka processor and anomaly model. The project archive supplies the React and FastAPI application layers and model preparation scripts. The portfolio integration and synthetic replay were developed with Codex and checked against the generated event stream.
