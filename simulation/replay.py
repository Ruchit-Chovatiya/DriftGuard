"""Run the scored fleet demo locally or export the public browser replay."""

import argparse
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import time
from uuid import uuid4

from backend.database import get_connection, init_db, save_alert_event, save_health_event
from ml.anomaly_detector import VehicleAnomalyDetector
from ml.health_score import RULES
from ml.trend_analysis import PredictiveTrendEngine
from streaming.telemetry import analyse_telemetry

ROOT = Path(__file__).resolve().parents[1]
BROWSER_FIXTURE = ROOT / "frontend" / "public" / "fleet-replay.json"
DURATION_SECONDS = 34
COOLANT_FIELD = "engine_coolant_temp_c"


def synthetic_telemetry(second, timestamp):
    scenarios = (
        ("TRUCK_001", "Rising coolant temperature", round(82 + 0.8 * second, 1)),
        ("TRUCK_002", "Steady reference", 88 + (second % 3) / 10),
        ("TRUCK_003", "Interrupted sensor feed", 85),
    )
    for asset_id, scenario, coolant_temp in scenarios:
        if asset_id == "TRUCK_003" and second > 8:
            continue
        yield {
            "asset_id": asset_id,
            "timestamp": timestamp.isoformat(),
            "make_model": scenario,
            "diagnostic_trouble_codes": [],
            "engine": {
                "engine_rpm": 1400 + 15 * (second % 4),
                "engine_load_pct": 48,
                "engine_temp_c": 94,
                "coolant_temp_c": coolant_temp,
                "oil_pressure_psi": 43,
                "oil_temp_c": 90,
                "oil_level_pct": 92,
            },
            "cooling": {"coolant_level_pct": 82},
            "intake": {
                "intake_air_temp_c": 46,
                "intake_manifold_pressure_kpa": 140,
            },
            "electrical": {"battery_voltage": 13.7, "alternator_voltage": 14.2},
            "transmission": {"transmission_temp_c": 75},
            "brakes": {
                "brake_temp_front_c": 130,
                "brake_temp_rear_c": 75,
                "brake_pad_wear_front_pct": 24,
                "brake_pad_wear_rear_pct": 20,
            },
            "tyres": {
                "front_left_psi": 98,
                "front_right_psi": 98,
                "rear_left_psi": 97,
                "rear_right_psi": 97,
            },
            "vibration": {"x": 8, "y": 7, "z": 14},
        }


def replay_frames(start, run_id):
    detector = VehicleAnomalyDetector()
    trends = PredictiveTrendEngine()
    for second in range(DURATION_SECONDS + 1):
        timestamp = start + timedelta(seconds=second)
        health = []
        alerts = []
        for data in synthetic_telemetry(second, timestamp):
            event_id = f"{run_id}:{second}:{data['asset_id']}"
            result, alert = analyse_telemetry(data, event_id, detector, trends)
            health.append(result)
            if alert is not None:
                alerts.append(alert)
        yield {"second": second, "timestamp": timestamp.isoformat(), "health": health, "alerts": alerts}


def export():
    frames = list(replay_frames(datetime(2026, 1, 1, tzinfo=timezone.utc), "replay"))
    threshold = next(rule[3] for rule in RULES["cooling"] if rule[0] == COOLANT_FIELD)
    forecast_second = None
    crossing_second = None
    for frame in frames:
        truck = next(event for event in frame["health"] if event["asset_id"] == "TRUCK_001")
        if forecast_second is None and any(w["sensor_field"] == COOLANT_FIELD for w in truck["early_warnings"]):
            forecast_second = frame["second"]
        if crossing_second is None and truck["telemetry"][COOLANT_FIELD] >= threshold:
            crossing_second = frame["second"]

    if forecast_second is None or crossing_second is None or forecast_second >= crossing_second:
        raise RuntimeError("Replay must show a coolant forecast before the threshold crossing")

    comparison = {
        "assetId": "TRUCK_001",
        "threshold": threshold,
        "forecastSecond": forecast_second,
        "crossingSecond": crossing_second,
    }
    payload = {"frames": frames, "comparison": comparison}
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
    parser.add_argument("--export", action="store_true", help="Regenerate the GitHub Pages replay data.")
    if parser.parse_args().export:
        export()
    else:
        stream_to_database()
