# DriftGuard AI

DriftGuard AI helps delivery fleet operators decide which truck needs attention, what the sensors show, and what to inspect next. It uses vehicle telemetry to score health, forecast sensor threshold crossings, and group repeated alerts into maintenance incidents.

**Start here for hackathon judging.** The public demo opens without a login and uses ten simulated trucks. [Open the interactive demo](https://driftguard-replay.vercel.app/) · [Judge guide](docs/JUDGE-GUIDE.md) · [4-minute 30-second demo script](docs/DEMO-SCRIPT.md)

## Explore the demo in one minute

The synthetic replay starts at **0 seconds** on every page load or refresh, runs automatically to **34 seconds**, and holds the final results. Switching pages keeps the same clock running.

| Stop | What to look for |
| --- | --- |
| [Fleet Overview](https://driftguard-replay.vercel.app/) | All ten trucks start at baseline. As readings arrive, trucks needing attention move to the top. TRUCK_002 is the steady comparison. |
| [TRUCK_001 cooling system](https://driftguard-replay.vercel.app/vehicles/TRUCK_001?system=cooling&sensor=engine_coolant_temp_c) | The chart marks the first forecast at **11s** and the first crossing of the **100 °C** threshold at **23s**, when the coolant reaches **100.4 °C**. Select a truck, component, or sensor to inspect its evidence and recommended action. |
| [TRUCK_003 interrupted feed](https://driftguard-replay.vercel.app/vehicles/TRUCK_003?system=cooling&sensor=engine_coolant_temp_c) | The last reading arrives at **8s**. The chart shows the gap, and the feed becomes **stale at 24s**. Health reflects the last scored reading, while freshness has its own status. |
| [TRUCK_001 alerts](https://driftguard-replay.vercel.app/alerts?truck=TRUCK_001) | Expand the coolant incident to see the forecast, confirmed crossing, event timeline, and recommended inspection. |
| [Service Finder](https://driftguard-replay.vercel.app/service?truck=TRUCK_001&system=cooling) | The cooling-system link carries the truck and service need into a garage list paired with an interactive OpenStreetMap street map. Sample garages and the simulated Ahmedabad depot are labeled. |

The Vercel app also offers an optional OpenStreetMap lookup through Overpass. It uses straight-line distances and provides directions for mapped destinations. Sample listings remain available if the lookup or the street map is unavailable. [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) · [Overpass terms](https://overpass.private.coffee/#terms-of-use)

## Evidence for judges

| Run | What the evidence covers |
| --- | --- |
| [Public synthetic replay](frontend/public/fleet-replay.json) | The scored ten-truck fixture, with **324 readings** and **94 alert events** over 35 frames from T+0 to T+34. [Served JSON](https://driftguard-replay.vercel.app/fleet-replay.json). |
| [Local Kafka verification](docs/local-kafka-trace.json) | A separate ten-truck run with **324 raw, 324 processed, and 324 health events**, plus **94 alert events**. The sanitized trace contains matching IDs for a steady reading, a threshold crossing, and the last reading before an interrupted feed. |
| [Condense test logs](docs/CONDENSE-LOG-EVIDENCE.md) | The operator-provided excerpt covers **3 trucks**, **79 input readings**, **79 stored health events**, and **24 stored alerts** with matching health IDs. Condense workspace viewer access, the pipeline-specific URL, and direct topic verification are pending. See [pipeline access and verification](docs/CONDENSE.md). |

### Results on synthetic telemetry

| Measure | Observed result |
| --- | --- |
| Threshold alerts for labeled faults | **3 of 3** detected within their labeled episode, **0 missed** |
| Forecasts ahead of labeled faults | **2 of 3** episodes, with **12s** of lead for coolant overheating and **8s** for battery voltage sag |
| Alerts on clean controls | **0 alert events** across **140 readings** from four designated control trucks |
| Stale feed detection | **16s** after the last reading for TRUCK_003 |

The scenario defines fault labels independently of scoring. Forecast lead is the time from the first forecast to the labeled onset. Two additional near-threshold trucks produced forecasts without a crossing during the replay window. These results describe one deterministic run on simulated data. [Evaluation method and limitations](docs/EVALUATION.md)

## Run it locally

### Browser replay

Requires **Node.js 24** and npm. Run the build with `VITE_API_URL` unset or empty. Replay mode uses the checked-in fixture and needs no Kafka broker, Python backend, or secrets.

```sh
git clone https://github.com/Ruchit-Chovatiya/DriftGuard.git
cd DriftGuard
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open the [local replay](http://127.0.0.1:4173/).

### Kafka pipeline and API dashboard

Requires **Docker Engine with Compose v2** and **Node.js 24**. Leave `VITE_API_URL` unset to use the local API address. From the repository root, start Kafka, the processor, the SQLite writer, and FastAPI.

```sh
docker compose up -d --build --wait
npm --prefix frontend ci
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open the [local API dashboard](http://127.0.0.1:5173/) and [FastAPI docs](http://127.0.0.1:8000/docs). From the repository root in a second terminal, start one simulator run.

```sh
docker compose run --rm simulator
```

The default run sends **79 readings** from three trucks. To send the ten-truck scenario, use `docker compose run --rm simulator python -m simulation.publish_kafka --extended` in place of the default simulator command. Follow `docker compose logs -f processor writer` to see events and stop the stack with `docker compose down`. Compose volumes retain Kafka and SQLite data across runs.

| Default Kafka topic | Contents |
| --- | --- |
| `driftguard_telemetry` | Raw readings keyed by truck ID |
| `driftguard_processed_telemetry` | Flattened readings and scoring output |
| `driftguard_vehicle_health` | Health snapshots with component scores, evidence, and forecasts |
| `driftguard_maintenance_alerts` | Maintenance and forecast alerts grouped as incidents in the UI |

### Reproduce the evaluation and run checks

Use **Python 3.14**. Create a virtual environment from the repository root with `python -m venv .venv`. Activate it with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` in Windows PowerShell.

```sh
python -m pip install -r requirements.txt
python -m simulation.evaluate
python -m simulation.replay --export
python -m unittest discover -s tests -v
npm --prefix frontend ci
npm --prefix frontend run lint
node --test "frontend/tests/*.test.js"
npm --prefix frontend run build
```

The export command regenerates the ten-truck [browser fixture](frontend/public/fleet-replay.json). To try FastAPI without Kafka, run `python -m uvicorn backend.main:app --port 8000`, then run `python -m simulation.replay` in a second terminal with the same active environment and database settings. Run the Vite development command above to view the results.

## Architecture

```mermaid
flowchart LR
  S["Synthetic telemetry"] --> K["Kafka input topic"]
  K --> P["DriftGuard processor"]
  P --> O["Processed telemetry topic"]
  P --> H["Health and alert topics"]
  H --> W["SQLite writer"] --> D["SQLite"] --> A["FastAPI"] --> U["React dashboard"]
  S --> E["Scored replay exporter"] --> J["Synthetic JSON fixture"] --> U
  P -. uses .-> R["Shared scoring logic"]
  E -. uses .-> R
```

The Kafka processor derives a stable event ID from the input topic, partition, and offset. It commits offsets after Kafka confirms output delivery. The SQLite writer uses the source event ID to deduplicate retries. [Scenario generator](simulation/telemetry.py) · [Processor](streaming/processor.py) · [SQLite writer](streaming/store_results.py) · [FastAPI](backend/main.py) · [React app](frontend/src/)

### Configuration

| Setting | Purpose |
| --- | --- |
| `VITE_API_URL` | Build-time API address. The development default is `http://127.0.0.1:8000`. Leave it unset or empty for a replay build. |
| `DRIFTGUARD_DATABASE` | Database path shared by the writer and FastAPI. Defaults to `data/driftguard.db`. |
| `DRIFTGUARD_CORS_ORIGINS` | Additional allowed dashboard origins, separated by commas. |
| `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_SECURITY_PROTOCOL` | Broker connection for a separately managed Kafka or Condense environment. SASL uses `KAFKA_SASL_MECHANISM`, `KAFKA_USERNAME`, and `KAFKA_PASSWORD` from the runtime secret store. |

The [pipeline configuration guide](docs/CONDENSE.md) lists the topic and consumer-group overrides for an isolated Condense run. The public app and local Compose setup need no Condense credentials.

## Limitations and credits

- Health scores use demonstration thresholds. Trend forecasts estimate sensor crossings from recent readings. Production maintenance decisions require validated vehicle thresholds and inspection.
- The inherited Isolation Forest is experimental and scoped to its reference vehicle, TRUCK_001.
- The original project and archive supplied inherited processing, application, and model assets. The truck illustration was generated for DriftGuard. Codex assisted with integration, interface updates, tests, and documentation. Copyright ownership and redistribution rights for inherited assets are pending confirmation. [Submission details and disclosures](docs/DEMO-SCRIPT.md)
