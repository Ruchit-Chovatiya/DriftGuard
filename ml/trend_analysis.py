# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 17: Predictive Trend Analysis and Early Warning
# =====================================================

import json
import math
import numpy as np
import pandas as pd

from pathlib import Path
from collections import defaultdict, deque

from ml.health_score import RULES
from ml.recommendations import MAINTENANCE_ACTIONS


# =====================================================
# PROJECT CONFIGURATION
# =====================================================

BASE_DIR = Path(__file__).resolve().parent.parent

INPUT_FILE = BASE_DIR / "data" / "maintenance_results.csv"

OUTPUT_FILE = BASE_DIR / "data" / "predictive_results.csv"

# Prototype forecasting settings

WINDOW_SECONDS = 30
MIN_READINGS = 12
MIN_DURATION = 10
MAX_GAP_SECONDS = 5
FORECAST_HORIZON = 60
MIN_R2 = 0.65


# =====================================================
# PREDICTIVE TREND ENGINE
# =====================================================

class PredictiveTrendEngine:

    def __init__(self):

        # Separate sensor history for every vehicle

        self.history = defaultdict(deque)

    def analyse(self, record):

        vehicle_id = str(record["asset_id"])

        timestamp = pd.to_datetime(
            record["timestamp"],
            utc=True
        ).timestamp()

        warnings = []

        # Analyse every configured sensor

        for component, rules in RULES.items():

            for rule in rules:

                field, label, direction, warning, critical, unit = rule

                history_key = (vehicle_id, field)

                history = self.history[history_key]

                # Validate incoming sensor reading

                try:

                    value = float(record.get(field))

                    if not math.isfinite(value):
                        raise ValueError

                except (TypeError, ValueError):

                    history.clear()
                    continue

                # Ignore duplicate or out-of-order readings

                if history and timestamp <= history[-1][0]:
                    continue

                # Reset history when the stream has a large gap

                if history:

                    gap = timestamp - history[-1][0]

                    if gap > MAX_GAP_SECONDS:
                        history.clear()

                history.append((timestamp, value))

                # Keep only recent readings

                while (
                    history and
                    timestamp - history[0][0] > WINDOW_SECONDS
                ):

                    history.popleft()

                # Require enough historical readings

                if len(history) < MIN_READINGS:
                    continue

                # Extract timestamps and sensor values

                timestamps = np.array(
                    [item[0] for item in history],
                    dtype=float
                )

                values = np.array(
                    [item[1] for item in history],
                    dtype=float
                )

                # Convert timestamps into elapsed seconds

                elapsed = timestamps - timestamps[0]

                if elapsed[-1] < MIN_DURATION:
                    continue

                # Ignore constant sensor readings

                if np.ptp(values) == 0:
                    continue

                # Linear regression

                slope, intercept = np.polyfit(
                    elapsed,
                    values,
                    1
                )

                fitted_values = (
                    slope * elapsed + intercept
                )

                # Calculate R-squared

                ss_res = np.sum(
                    (values - fitted_values) ** 2
                )

                ss_tot = np.sum(
                    (values - values.mean()) ** 2
                )

                if ss_tot <= 0:
                    continue

                r2 = 1 - (ss_res / ss_tot)

                # Reject inconsistent trends

                if r2 < MIN_R2:
                    continue

                # Detect direction of developing problems

                if direction == "high":

                    # Already abnormal or not increasing

                    if value >= warning or slope <= 0:
                        continue

                    trend = "INCREASING"

                elif direction == "low":

                    # Already abnormal or not decreasing

                    if value <= warning or slope >= 0:
                        continue

                    trend = "DECREASING"

                else:

                    continue

                # Estimate time to warning threshold

                seconds_to_warning = (
                    warning - value
                ) / slope

                if not (
                    0 < seconds_to_warning <= FORECAST_HORIZON
                ):

                    continue

                # Create early warning

                warnings.append({

                    "asset_id": vehicle_id,

                    "component": component,

                    "parameter": label,

                    "sensor_field": field,

                    "current_value": round(value, 2),

                    "warning_threshold": warning,

                    "unit": unit,

                    "trend": trend,

                    "slope_per_second": round(
                        float(slope), 4
                    ),

                    "estimated_seconds_to_warning": round(
                        float(seconds_to_warning), 2
                    ),

                    "trend_r2": round(float(r2), 3),

                    "status": "EARLY_WARNING",

                    "recommendation": MAINTENANCE_ACTIONS.get(
                        label,
                        "Request professional inspection."
                    ),

                    "explanation": (
                        f"{label} is {trend.lower()} and "
                        f"may reach the configured warning "
                        f"threshold in approximately "
                        f"{seconds_to_warning:.1f} seconds "
                        f"if the current trend continues."
                    )

                })

        # Prioritize the nearest estimated threshold crossing

        warnings.sort(

            key=lambda item:
                item["estimated_seconds_to_warning"]

        )

        return {

            "early_warning_count": len(warnings),

            "early_warnings": warnings,

            "predictive_status": (
                "EARLY_WARNING"
                if warnings
                else "NO_EARLY_WARNING"
            )

        }


# =====================================================
# CONTROLLED FUNCTIONAL TEST
# =====================================================

def test_trend_engine():

    engine = PredictiveTrendEngine()

    start = pd.Timestamp(
        "2026-01-01T00:00:00Z"
    )

    result = {}

    # Simulate steadily increasing engine temperature

    for second in range(20):

        record = {

            "asset_id": "TEST_TRUCK",

            "timestamp": start + pd.Timedelta(
                seconds=second
            ),

            "engine_engine_temp_c": 90 + second

        }

        result = engine.analyse(record)

    assert result["early_warning_count"] > 0, (
        "Controlled early warning test failed."
    )

    print("\nCONTROLLED FUNCTIONAL TEST: PASSED")

    for warning in result["early_warnings"]:

        print(warning["explanation"])


# =====================================================
# ANALYSE COLLECTED VEHICLE DATA
# =====================================================

def main():

    print("=" * 65)
    print("DRIFTGUARD AI - PREDICTIVE TREND ANALYSIS")
    print("=" * 65)

    # Test the forecasting functionality separately

    test_trend_engine()

    # Load actual collected data

    df = pd.read_csv(INPUT_FILE)

    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        utc=True
    )

    df = df.sort_values(
        ["timestamp", "asset_id"]
    ).reset_index(drop=True)

    print("\nInput Records:", len(df))

    # Create separate engine for actual dataset

    engine = PredictiveTrendEngine()

    results = []

    all_warnings = []

    # Process records chronologically

    for _, row in df.iterrows():

        result = engine.analyse(row)

        results.append(result)

        all_warnings.extend(
            result["early_warnings"]
        )

    # Save prediction results

    df["early_warning_count"] = [

        result["early_warning_count"]

        for result in results

    ]

    df["predictive_status"] = [

        result["predictive_status"]

        for result in results

    ]

    df["early_warnings"] = [

        json.dumps(result["early_warnings"])

        for result in results

    ]

    df.to_csv(OUTPUT_FILE, index=False)

    # Display prediction statistics

    print("\nPREDICTIVE STATUS DISTRIBUTION")
    print("-" * 65)

    print(
        df["predictive_status"]
        .value_counts()
        .to_string()
    )

    # Vehicle-wise summary

    print("\nVEHICLE-WISE EARLY WARNING SUMMARY")
    print("-" * 65)

    summary = df.groupby("asset_id").agg(

        total_records=("asset_id", "size"),

        early_warnings=("early_warning_count", "sum")

    )

    print(summary.to_string())

    # Display sample warnings

    print("\nDETECTED EARLY WARNINGS")
    print("-" * 65)

    if all_warnings:

        for item in all_warnings[:10]:

            print("\nVehicle:", item["asset_id"])

            print("Component:", item["component"])

            print("Parameter:", item["parameter"])

            print(
                "Current Reading:",
                item["current_value"],
                item["unit"]
            )

            print("Trend:", item["trend"])

            print(
                "Estimated Seconds to Warning:",
                item["estimated_seconds_to_warning"]
            )

            print("Trend R2:", item["trend_r2"])

            print("Explanation:", item["explanation"])

            print(
                "Recommendation:",
                item["recommendation"]
            )

    else:

        print(
            "No qualifying developing trends "
            "were detected in this dataset."
        )

    # Final summary

    print("\n" + "=" * 65)
    print("PREDICTIVE ANALYSIS SUMMARY")
    print("=" * 65)

    print("Analysed Records:", len(df))

    print("Total Vehicles:", df["asset_id"].nunique())

    print("Rolling Window:", WINDOW_SECONDS, "seconds")

    print(
        "Forecast Horizon:",
        FORECAST_HORIZON,
        "seconds"
    )

    print("Total Early Warning Events:", len(all_warnings))

    unique_warnings = {

        (item["asset_id"], item["sensor_field"])

        for item in all_warnings

    }

    print(
        "Unique Vehicle-Sensor Warning Pairs:",
        len(unique_warnings)
    )

    print("\nResults Saved At:")
    print(OUTPUT_FILE)

    print("\nPREDICTIVE TREND ANALYSIS SUCCESSFUL")
    print("=" * 65)


if __name__ == "__main__":

    main()