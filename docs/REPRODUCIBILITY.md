# Reproduce DriftGuard

## Public replay build

Use Node.js 24 and npm. From the repository root:

```sh
npm --prefix frontend ci
npm --prefix frontend run lint
node --test "frontend/tests/*.test.js"
npm --prefix frontend run build
npm --prefix frontend run preview
```

Leave `VITE_API_URL` unset or empty for the production replay build. Open the address printed by Vite. The build reads the checked-in [synthetic fixture](../frontend/public/fleet-replay.json).

## Docker and Kafka

Use Docker Engine with Docker Compose and Node.js 24. From the repository root, start the broker, processor, SQLite writer, and FastAPI. Use the Vite development command in a second terminal and open its printed address.

```sh
docker compose up -d --build --wait
npm --prefix frontend run dev
```

From a separate terminal at the repository root:

```sh
docker compose run --rm simulator
```

The default simulator publishes 79 readings for three synthetic trucks. Use `docker compose run --rm simulator python -m simulation.publish_kafka --extended` for the ten-truck scenario. Inspect the stream with `docker compose logs -f processor writer`. Stop the services with `docker compose down`. The named volumes preserve Kafka and SQLite data.

## Evaluation and fixture generation

Use Python 3.14. Create an environment with `python -m venv .venv`. Activate it with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` in Windows PowerShell. Run the following from the repository root:

```sh
python -m pip install -r requirements.txt
python -m simulation.evaluate
python -m simulation.replay --export
python -m unittest discover -s tests -v
```

The [scenario generator](../simulation/telemetry.py) defines the readings and fault windows. The [Kafka publisher](../simulation/publish_kafka.py) sends raw readings. The [replay exporter](../simulation/replay.py) uses the shared scorer to regenerate the checked-in browser fixture. To use the API without Kafka, run `python -m uvicorn backend.main:app --port 8000` and run `python -m simulation.replay` in a separate terminal with the same environment and database settings.

## Configuration

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | API base for the React frontend. Vite development targets the local API on port 8000 by default. Production uses replay mode when the setting is empty. |
| `VITE_BASE_PATH` | Optional hosting subpath for the frontend. Leave unset for the default Vercel deployment. |
| `DRIFTGUARD_DATABASE` | Shared SQLite file. Defaults to `data/driftguard.db`. |
| `DRIFTGUARD_CORS_ORIGINS` | Additional permitted frontend origins, separated by commas. |
| `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_SECURITY_PROTOCOL` | External Kafka connection settings. Docker Compose configures its own broker. |
| `KAFKA_SASL_MECHANISM`, `KAFKA_USERNAME`, `KAFKA_PASSWORD` | SASL settings supplied through the runtime secret store when required. |
| `KAFKA_INPUT_TOPIC`, `KAFKA_PROCESSED_TOPIC`, `KAFKA_HEALTH_TOPIC`, `KAFKA_ALERTS_TOPIC` | Topic overrides for a separate Kafka environment. |
| `KAFKA_CONSUMER_GROUP`, `KAFKA_STORAGE_GROUP` | Consumer groups for scoring and storage. Use separate groups for isolated runs. |

[Environment variable reference](../.env.example) · [Condense setup](CONDENSE.md)
