# DriftGuard AI

DriftGuard helps delivery fleet dispatchers prioritize maintenance while trucks are on the road. It turns sensor readings into explainable health assessments, early threshold forecasts, and maintenance incidents. Dispatchers can inspect the affected system on a truck diagram and look up nearby service options.

**[Download the judge demo video](https://github.com/Ruchit-Chovatiya/DriftGuard/releases/download/judge-demo/DriftGuard-Judge-Demo.mp4)** · **[Open the public dashboard](https://driftguard-replay.vercel.app/)** · **[Judge guide](docs/JUDGE-GUIDE.md)** · **[Condense access](docs/CONDENSE.md)**

## Explore the dashboard

The 34-second replay starts automatically, uses ten simulated trucks, and holds the final readings for inspection.

- [TRUCK_001 · Cooling system](https://driftguard-replay.vercel.app/vehicles/TRUCK_001?system=cooling&sensor=engine_coolant_temp_c). Follow the forecast at T+11 s and the 100 °C warning threshold at T+23 s. Select the cooling hotspot for the temperature, evidence, and suggested inspection.
- [TRUCK_003 · Interrupted feed](https://driftguard-replay.vercel.app/vehicles/TRUCK_003?system=cooling&sensor=engine_coolant_temp_c). Its last reading arrives at T+8 s. At T+24 s the feed becomes stale and the last assessed health remains visible.
- [Maintenance incidents](https://driftguard-replay.vercel.app/alerts?truck=TRUCK_001) and [Service Finder](https://driftguard-replay.vercel.app/service?truck=TRUCK_001&system=cooling). Open the coolant incident, review the evidence, then find cooling-service options around the simulated Ahmedabad depot.

## Architecture

```mermaid
flowchart LR
  subgraph Cloud["Condense · DriftGuard Live v1.0.0"]
    G["Synthetic truck simulator"] --> K["Kafka · raw topic"]
    K --> P["DriftGuard scoring transform"]
    P --> O["Kafka · processed telemetry"]
    P --> H["Kafka · health and alert topics"]
    H --> W["SQLite writer"] --> D["FastAPI"]
  end
  D --> L["API-backed React dashboard"]
  F["Synthetic scenario generator"] --> R["Offline scorer and replay exporter"]
  R --> J["JSON fixture"] --> V["Vercel · public React replay"]
  V -. optional service lookup .-> M["OpenStreetMap and Overpass"]
  P -. shared scoring rules .- R
```

The scorer flattens telemetry, applies component rules, estimates threshold crossings from recent readings, and attaches evidence and inspection suggestions. Kafka output IDs refer to the raw topic, partition, and offset. The writer deduplicates retries by event ID. Condense deploys the synthetic publisher, scoring, and storage in one transform. The public dashboard uses a separately generated synthetic fixture.

## Results on synthetic telemetry

The public replay contains **324 scored readings** and **94 alert events**. The evaluation detected **3 of 3** labeled fault episodes and forecast **2 of 3** before onset. The coolant case had **12 seconds** of observed lead and the battery case had **8 seconds**. Four clean controls generated **0 alerts across 140 readings**. These are results from one deterministic scenario. [Evaluation method and limitations](docs/EVALUATION.md)

## Reproduce the project

Install Node.js 24 and npm, then run these commands from the repository root with `VITE_API_URL` unset:

```sh
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend run preview
```

The preview command prints the address to open. For Docker/Kafka, Python evaluation, the scenario generator, and configuration variables, see the [reproduction guide](docs/REPRODUCIBILITY.md).

## Limitations and next steps

Health scores use demonstration thresholds. Forecasts estimate sensor crossings and can be unconfirmed when the replay ends. The inherited Isolation Forest applies only to its reference vehicle, TRUCK_001. Sample garages are fictional and mapped businesses may have unverified commercial-vehicle capability. The next steps are calibrating rules with representative fleet data, validating forecasts across multiple runs, and verifying garage capabilities against provider records.

[Attribution and disclosures](docs/CREDITS.md)
