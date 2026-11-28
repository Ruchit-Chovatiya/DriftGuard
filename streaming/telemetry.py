"""Vehicle health analysis shared by the Kafka worker and synthetic replay."""

import math

from ml.explainability import explain_vehicle
from ml.health_score import calculate_vehicle_health
from ml.recommendations import generate_recommendations


def flatten_json(data, parent_key=""):
    result = {}
    for key, value in data.items():
        field = f"{parent_key}_{key}" if parent_key else key
        if isinstance(value, dict):
            result.update(flatten_json(value, field))
        else:
            result[field] = value
    return result


def prepare_record(data):
    record = flatten_json(data)
    try:
        magnitude = math.hypot(*(float(record[f"vibration_{axis}"]) for axis in "xyz"))
        record["vibration_magnitude"] = magnitude if math.isfinite(magnitude) else None
    except (KeyError, TypeError, ValueError, OverflowError):
        record["vibration_magnitude"] = None
    return record


def analyse_telemetry(data, event_id, anomaly_detector, trend_engine):
    record = prepare_record(data)
    ml_result = anomaly_detector.predict(record)
    record.update(ml_result)
    health = calculate_vehicle_health(record)
    explanations = explain_vehicle(record, health)
    recommendations = generate_recommendations(record, health, explanations)
    trend = trend_engine.analyse(record)

    identity = {
        "event_id": event_id,
        "asset_id": str(data["asset_id"]),
        "timestamp": data["timestamp"],
    }
    health_event = {
        **identity,
        "make_model": data.get("make_model"),
        "telemetry": record,
        **ml_result,
        **health,
        **explanations,
        **recommendations,
        **trend,
    }

    priority = recommendations["recommendation_priority"]
    if priority == "ROUTINE" and not trend["early_warning_count"]:
        return health_event, None

    if trend["early_warning_count"] and priority in {"ROUTINE", "CHECK DATA"}:
        priority = "HIGH"

    alert_event = {
        **identity,
        "risk_level": health["risk_level"],
        "health_score": health["health_score"],
        "priority": priority,
        "detected_issues": health["detected_issues"],
        "recommendations": recommendations["maintenance_recommendations"],
        "early_warnings": trend["early_warnings"],
    }
    return health_event, alert_event
