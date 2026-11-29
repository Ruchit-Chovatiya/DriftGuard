"""Run the scored fleet demo locally or export the public browser replay."""

import argparse
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import time
from uuid import uuid4

from backend.database import get_connection, init_db, save_alert_event, save_health_event
from ml.anomaly_detector import VehicleAnomalyDetector
from config import STALE_AFTER_SECONDS
from ml.health_score import rule_thresholds
from ml.trend_analysis import PredictiveTrendEngine
from simulation.evaluate import measure_dropout
from simulation.telemetry import FAULT_EPISODES, SCENARIO_VERSION, telemetry_frames
from streaming.telemetry import analyse_telemetry

ROOT = Path(__file__).resolve().parents[1]
BROWSER_FIXTURE = ROOT / "frontend" / "public" / "fleet-replay.json"
COOLANT_FIELD = "engine_coolant_temp_c"


def replay_frames(start, run_id, *, extended=False):
    detector = VehicleAnomalyDetector()
    trends = PredictiveTrendEngine()
    for second, timestamp, readings in telemetry_frames(start, extended=extended):
        health = []
        alerts = []
        for data in readings:
            event_id = f"{run_id}:{second}:{data['asset_id']}"
            result, alert = analyse_telemetry(data, event_id, detector, trends)
            health.append(result)
            if alert is not None:
                alerts.append(alert)
        yield {"second": second, "timestamp": timestamp.isoformat(), "health": health, "alerts": alerts}


def synthetic_frames(*, extended=False):
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    return list(replay_frames(start, "replay", extended=extended))


def export():
    frames = synthetic_frames(extended=True)
    thresholds = rule_thresholds()
    threshold = thresholds[COOLANT_FIELD]["warning"]
    forecast_second = None
    crossing_second = None
    for frame in frames:
        truck = next(event for event in frame["health"] if event["asset_id"] == "TRUCK_001")
        if forecast_second is None and any(w["sensor_field"] == COOLANT_FIELD for w in truck["early_warnings"]):
            forecast_second = frame["second"]
        if crossing_second is None and truck["telemetry"][COOLANT_FIELD] >= threshold:
            crossing_second = frame["second"]

    if (forecast_second, crossing_second) != (11, 23):
        raise RuntimeError("TRUCK_001 must forecast at 11s and cross the threshold at 23s.")

    comparison = {
        "assetId": "TRUCK_001",
        "threshold": threshold,
        "forecastSecond": forecast_second,
        "crossingSecond": crossing_second,
    }
    payload = {
        "source": "synthetic",
        "scenarioVersion": SCENARIO_VERSION,
        "staleAfterSeconds": STALE_AFTER_SECONDS,
        "frames": frames,
        "comparison": comparison,
        "dropout": measure_dropout(frames),
        "thresholds": thresholds,
        "focusSensors": {item["asset"]: item["sensor"] for item in FAULT_EPISODES},
    }
    BROWSER_FIXTURE.write_text(json.dumps(payload, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Exported {len(frames)} frames. Forecast at {forecast_second}s, threshold at {crossing_second}s.")


def stream_to_database():
    start = datetime.now(timezone.utc)
    started = time.monotonic()
    run_id = f"synthetic:{uuid4().hex}"
    with closing(get_connection()) as connection:
        init_db(connection)
        for frame in replay_frames(start, run_id):
            time.sleep(max(0, started + frame["second"] - time.monotonic()))
            with connection:
                for event in frame["health"]:
                    save_health_event(connection, event)
                for alert in frame["alerts"]:
                    save_alert_event(connection, alert)
            print(
                f"{frame['second']:02}s | {len(frame['health'])} readings | "
                f"{len(frame['alerts'])} alerts",
                flush=True,
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", action="store_true", help="Regenerate the public browser replay data.")
    if parser.parse_args().export:
        export()
    else:
        stream_to_database()
