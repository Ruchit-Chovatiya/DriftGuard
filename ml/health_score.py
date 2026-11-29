# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 14: Component-wise Vehicle Health Scoring
# =====================================================

import json
import math
import pandas as pd

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

INPUT_FILE = BASE_DIR / "data" / "anomaly_results.csv"
OUTPUT_FILE = BASE_DIR / "data" / "vehicle_health_results.csv"


# =====================================================
# DEMONSTRATION RULES
# These are provisional simulator thresholds,
# not manufacturer-approved vehicle safety limits.
# =====================================================

RULES = {

    "engine": [

        ("engine_engine_temp_c",
         "Engine temperature", "high", 110, 120, "C"),

        ("engine_oil_pressure_psi",
         "Oil pressure", "low", 20, 10, "PSI"),

        ("engine_oil_level_pct",
         "Oil level", "low", 30, 15, "%"),

    ],

    "cooling": [

        ("engine_coolant_temp_c",
         "Coolant temperature", "high", 100, 110, "C"),

        ("cooling_coolant_level_pct",
         "Coolant level", "low", 20, 0, "%"),

    ],

    "electrical": [

        ("electrical_battery_voltage",
         "Battery voltage", "low", 11.5, 10, "V"),

        ("electrical_alternator_voltage",
         "Alternator voltage", "low", 12.5, 11, "V"),

    ],

    "transmission": [

        ("transmission_transmission_temp_c",
         "Transmission temperature",
         "high", 110, 130, "C"),

    ]
}


def rule_thresholds():
    return {
        field: {"warning": warning, "critical": critical, "direction": direction}
        for rules in RULES.values()
        for field, _, direction, warning, critical, _ in rules
    }


# =====================================================
# SAFE SENSOR VALUE EXTRACTION
# =====================================================

def get_sensor_value(record, field):

    try:

        value = float(record.get(field))

        if math.isfinite(value):
            return value

    except (TypeError, ValueError):
        pass

    return None


# =====================================================
# COMPONENT HEALTH ANALYSIS
# =====================================================

def evaluate_component(record, rules):

    score = 100
    issues = []
    missing_fields = []

    for field, label, direction, warning, critical, unit in rules:

        value = get_sensor_value(record, field)

        if value is None:

            missing_fields.append(field)
            continue

        severity = None

        if direction == "high":

            if value >= critical:
                severity = "CRITICAL"

            elif value >= warning:
                severity = "WARNING"

        elif direction == "low":

            if value <= critical:
                severity = "CRITICAL"

            elif value <= warning:
                severity = "WARNING"

        if severity:

            penalty_score = (
                30 if severity == "CRITICAL" else 70
            )

            score = min(score, penalty_score)

            issues.append({

                "parameter": label,

                "sensor_field": field,

                "value": round(value, 2),

                "unit": unit,

                "severity": severity,

                "reason": (
                    f"{label} outside demo reference range"
                )

            })

    if score == 30:

        status = "CRITICAL"

    elif score == 70:

        status = "WARNING"

    elif missing_fields:

        score = None
        status = "UNKNOWN"

    else:

        status = "NORMAL"

    return {

        "score": score,

        "status": status,

        "issues": issues,

        "missing_fields": missing_fields

    }


# =====================================================
# OVERALL VEHICLE HEALTH ANALYSIS
# =====================================================

def calculate_vehicle_health(record):

    components = {}
    all_issues = []

    for component, rules in RULES.items():

        result = evaluate_component(record, rules)

        components[component] = result

        for issue in result["issues"]:

            all_issues.append({

                "component": component,

                **issue

            })

    # Components without validated demo rules

    for component in [
        "brakes", "tyres", "intake", "vibration"
    ]:

        components[component] = {

            "score": None,

            "status": "NOT_ASSESSED",

            "issues": [],

            "missing_fields": []

        }

    # Overall score uses the weakest assessed component

    scores = [

        result["score"]

        for result in components.values()

        if result["score"] is not None

    ]

    overall_score = min(scores) if scores else None

    incomplete = any(
        components[name]["missing_fields"]
        for name in RULES
    )

    if overall_score == 30:

        risk_level = "CRITICAL"
        priority = "URGENT"

    elif overall_score == 70:

        risk_level = "WARNING"
        priority = "HIGH"

    elif overall_score is None or incomplete:

        overall_score = None
        risk_level = "UNKNOWN"
        priority = "CHECK DATA"

    else:

        risk_level = "NORMAL"
        priority = "ROUTINE"

    return {

        "health_score": overall_score,

        "risk_level": risk_level,

        "maintenance_priority": priority,

        "component_health": components,

        "detected_issues": all_issues,

        "issue_count": len(all_issues),

        "data_complete": not incomplete

    }


# =====================================================
# TEST HEALTH SCORING ON COLLECTED DATA
# =====================================================

def main():

    print("=" * 65)
    print("DRIFTGUARD AI - VEHICLE HEALTH ANALYSIS")
    print("=" * 65)

    df = pd.read_csv(INPUT_FILE)

    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        utc=True
    )

    print("\nInput Records:", len(df))

    results = []

    for _, row in df.iterrows():

        result = calculate_vehicle_health(row)

        results.append(result)

    health_df = pd.DataFrame(results)

    df = pd.concat(

        [
            df.reset_index(drop=True),
            health_df
        ],

        axis=1

    )

    # Save structured component results as JSON

    df["component_health"] = df[
        "component_health"
    ].apply(json.dumps)

    df["detected_issues"] = df[
        "detected_issues"
    ].apply(json.dumps)

    # Save complete health analysis

    df.to_csv(OUTPUT_FILE, index=False)

    # Display health status distribution

    print("\nHEALTH STATUS DISTRIBUTION")
    print("-" * 65)

    print(df["risk_level"].value_counts().to_string())

    # Display latest record for each truck

    latest = df.sort_values(
        "timestamp"
    ).groupby("asset_id").tail(1)

    print("\nLATEST VEHICLE HEALTH SUMMARY")
    print("-" * 65)

    columns = [

        "asset_id",

        "health_score",

        "risk_level",

        "maintenance_priority",

        "issue_count"

    ]

    print(
        latest[columns]
        .sort_values("asset_id")
        .to_string(index=False)
    )

    # Display individual component analysis

    print("\nCOMPONENT-WISE HEALTH ANALYSIS")
    print("-" * 65)

    for _, row in latest.iterrows():

        print("\nVehicle:", row["asset_id"])

        components = json.loads(
            row["component_health"]
        )

        for name, info in components.items():

            print(
                f"{name.upper():15s}: "
                f"{info['score']} | {info['status']}"
            )

    print("\n" + "=" * 65)
    print("HEALTH SCORING SUMMARY")
    print("=" * 65)

    print("Analysed Records:", len(df))

    print("Total Vehicles:", df["asset_id"].nunique())

    print("Assessed Component Categories:", len(RULES))

    print("\nResults Saved At:")

    print(OUTPUT_FILE)

    print("\nVEHICLE HEALTH ANALYSIS SUCCESSFUL")

    print("=" * 65)


if __name__ == "__main__":

    main()