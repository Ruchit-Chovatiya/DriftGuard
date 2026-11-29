"""Measure deterministic synthetic cases against labels defined in the simulator."""

import argparse
import json
import sys
from contextlib import redirect_stdout

from config import STALE_AFTER_SECONDS
from simulation.telemetry import CLEAN_BASELINES, DROPOUT, FAULT_EPISODES, NEAR_THRESHOLD_CASES, SCENARIO_VERSION


def measure_dropout(frames):
    last_seen = max(frame["second"] for frame in frames
                    if any(event["asset_id"] == DROPOUT["asset"] for event in frame["health"]))
    stale_at = next(frame["second"] for frame in frames
                    if frame["second"] - last_seen > STALE_AFTER_SECONDS)
    return {
        "asset": DROPOUT["asset"],
        "lastReading": last_seen,
        "staleSecond": stale_at,
        "delaySeconds": stale_at - last_seen,
    }

def measure(frames):
    health = {(event["asset_id"], f["second"]): event for f in frames for event in f["health"]}
    alert_events = [(f["second"], event) for f in frames for event in f["alerts"]]
    events = {(event["asset_id"], second): event for second, event in alert_events}
    episodes = []
    for label in FAULT_EPISODES:
        asset, sensor = label["asset"], label["sensor"]
        detected = next(
            (second for second in range(label["start"], label["end"] + 1)
             if any(issue["sensor_field"] == sensor
                    for issue in events.get((asset, second), {}).get("detected_issues", []))),
            None,
        )
        forecast = next(
            (second for second in range(label["start"])
             if any(w["sensor_field"] == sensor
                    for w in events.get((asset, second), {}).get("early_warnings", []))),
            None,
        )
        episodes.append({
            **label,
            "detectedSecond": detected,
            "forecastSecond": forecast,
            "leadSeconds": label["start"] - forecast if forecast is not None else None,
        })

    baseline_events = [event for _, event in alert_events if event["asset_id"] in CLEAN_BASELINES]
    return {
        "scenarioVersion": SCENARIO_VERSION,
        "source": "synthetic",
        "frames": len(frames),
        "vehicles": len({asset for asset, _ in health}),
        "healthReadings": len(health),
        "alertEvents": len(alert_events),
        "episodes": episodes,
        "detected": sum(e["detectedSecond"] is not None for e in episodes),
        "missed": sum(e["detectedSecond"] is None for e in episodes),
        "forecasted": sum(e["forecastSecond"] is not None for e in episodes),
        "baseline": {
            "assets": list(CLEAN_BASELINES),
            "readings": sum(asset in CLEAN_BASELINES for asset, _ in health),
            "falseAlerts": len(baseline_events),
        },
        "unconfirmedForecastAlertEvents": {
            asset: sum(event["asset_id"] == asset and bool(event.get("early_warnings"))
                       for _, event in alert_events)
            for asset in NEAR_THRESHOLD_CASES
        },
        "recovery": {
            "asset": "TRUCK_005",
            "second": 25,
            "risk": health[("TRUCK_005", 25)]["risk_level"],
        },
        "dropout": measure_dropout(frames),
    }


if __name__ == "__main__":
    from simulation.replay import synthetic_frames

    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    with redirect_stdout(sys.stderr):
        results = measure(synthetic_frames(extended=True))
    print(json.dumps(results, indent=2))
