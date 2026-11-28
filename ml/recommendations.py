# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 16: Intelligent Maintenance Recommendation Engine
# =====================================================

import json
import pandas as pd

from pathlib import Path

from ml.health_score import calculate_vehicle_health
from ml.explainability import explain_vehicle

# Project paths

BASE_DIR = Path(__file__).resolve().parent.parent

INPUT_FILE = (
    BASE_DIR / "data" / "explainable_health_results.csv"
)

OUTPUT_FILE = (
    BASE_DIR / "data" / "maintenance_results.csv"
)


# =====================================================
# COMPONENT-SPECIFIC MAINTENANCE RECOMMENDATIONS
# =====================================================

MAINTENANCE_ACTIONS = {

    "Engine temperature": (
        "Request professional inspection of the engine "
        "and cooling system."
    ),

    "Oil pressure": (
        "Request inspection of the engine lubrication "
        "system and oil pressure sensor."
    ),

    "Oil level": (
        "Request inspection of engine oil level "
        "and possible leakage."
    ),

    "Coolant temperature": (
        "Request inspection of the radiator, cooling fan "
        "and coolant circulation system."
    ),

    "Coolant level": (
        "Request inspection of coolant level, possible "
        "leakage and coolant level sensor."
    ),

    "Battery voltage": (
        "Request a battery health and electrical "
        "connection inspection."
    ),

    "Alternator voltage": (
        "Request inspection of the alternator "
        "and charging system."
    ),

    "Transmission temperature": (
        "Request inspection of the transmission "
        "and its cooling system."
    )

}


# =====================================================
# DIAGNOSTIC CODE RECOMMENDATIONS
# =====================================================

DTC_ACTIONS = {

    "P0217": (
        "engine",
        "Investigate the reported engine overheating indication."
    ),

    "P0524": (
        "engine",
        "Investigate the reported low oil pressure indication."
    ),

    "P0562": (
        "electrical",
        "Investigate the reported low system voltage indication."
    )

}


# =====================================================
# GENERATE MAINTENANCE RECOMMENDATIONS
# =====================================================

def generate_recommendations(
    record,
    health_result=None,
    explanation_result=None
):

    if health_result is None:

        health_result = calculate_vehicle_health(record)

    if explanation_result is None:

        explanation_result = explain_vehicle(
            record,
            health_result
        )

    recommendations = []

    # 1. Generate recommendations from sensor issues

    for issue in explanation_result["fault_explanations"]:

        parameter = issue["parameter"]

        severity = issue["severity"]

        priority = (
            "URGENT"
            if severity == "CRITICAL"
            else "HIGH"
        )

        action = MAINTENANCE_ACTIONS.get(

            parameter,

            "Request professional component inspection."

        )

        recommendations.append({

            "component": issue["component"],

            "problem": parameter,

            "severity": severity,

            "priority": priority,

            "recommendation": action,

            "reason": issue["explanation"],

            "evidence_type": "SENSOR_RULE"

        })

    # 2. Generate recommendations from diagnostic codes

    for diagnostic in explanation_result[
        "diagnostic_explanations"
    ]:

        code = diagnostic["code"]

        component, action = DTC_ACTIONS.get(

            code,

            (
                "diagnostics",
                "Request professional diagnostic code review."
            )

        )

        recommendations.append({

            "component": component,

            "problem": code,

            "severity": "REPORTED_DTC",

            "priority": "HIGH",

            "recommendation": action,

            "reason": diagnostic["description"],

            "evidence_type": "REPORTED_DTC"

        })

    # 3. Handle missing sensor information

    missing_fields = explanation_result["missing_fields"]

    if missing_fields:

        recommendations.append({

            "component": "telemetry",

            "problem": "Missing sensor readings",

            "severity": "UNKNOWN",

            "priority": "CHECK DATA",

            "recommendation": (
                "Inspect sensor availability and "
                "telemetry connection."
            ),

            "reason": ", ".join(missing_fields),

            "evidence_type": "DATA_QUALITY"

        })

    # 4. Routine monitoring when no issue is detected

    if not recommendations:

        recommendations.append({

            "component": "general",

            "problem": "No configured issue detected",

            "severity": "NORMAL",

            "priority": "ROUTINE",

            "recommendation": (
                "Continue monitoring and follow the "
                "manufacturer's maintenance schedule."
            ),

            "reason": (
                "No configured sensor rule or diagnostic "
                "code triggered a recommendation."
            ),

            "evidence_type": "ROUTINE_MONITORING"

        })

    # 5. Sort recommendations by priority

    priority_order = {

        "URGENT": 0,

        "HIGH": 1,

        "CHECK DATA": 2,

        "ROUTINE": 3

    }

    recommendations.sort(

        key=lambda item: priority_order[item["priority"]]

    )

    # 6. Generate final maintenance result

    return {

        "asset_id": str(record.get("asset_id", "UNKNOWN")),

        "health_score": health_result["health_score"],

        "risk_level": health_result["risk_level"],

        "recommendation_priority":
            recommendations[0]["priority"],

        "recommendation_count": len(recommendations),

        "maintenance_recommendations": recommendations,

        "primary_recommendation":
            recommendations[0]["recommendation"]

    }


# =====================================================
# TEST RECOMMENDATION ENGINE
# =====================================================

def main():

    print("=" * 65)

    print("DRIFTGUARD AI - MAINTENANCE RECOMMENDATION ENGINE")

    print("=" * 65)

    df = pd.read_csv(INPUT_FILE)

    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        utc=True
    )

    print("\nInput Records:", len(df))

    results = []

    # Generate recommendations for every record

    for _, row in df.iterrows():

        result = generate_recommendations(row)

        results.append(result)

    # Save recommendation data

    df["recommendation_priority"] = [

        result["recommendation_priority"]

        for result in results

    ]

    df["recommendation_count"] = [

        result["recommendation_count"]

        for result in results

    ]

    df["primary_recommendation"] = [

        result["primary_recommendation"]

        for result in results

    ]

    df["maintenance_recommendations"] = [

        json.dumps(result["maintenance_recommendations"])

        for result in results

    ]

    # Save complete results

    df.to_csv(OUTPUT_FILE, index=False)

    # Display maintenance priority distribution

    print("\nMAINTENANCE PRIORITY DISTRIBUTION")

    print("-" * 65)

    print(
        df["recommendation_priority"]
        .value_counts()
        .to_string()
    )

    # Latest record for each vehicle

    latest = df.sort_values(
        "timestamp"
    ).groupby("asset_id").tail(1)

    print("\nLATEST VEHICLE MAINTENANCE SUMMARY")

    print("=" * 65)

    for _, row in latest.sort_values("asset_id").iterrows():

        print("\nVehicle:", row["asset_id"])

        print("Health Score:", row["health_score"])

        print("Risk Level:", row["risk_level"])

        print("Maintenance Priority:",
              row["recommendation_priority"])

        recommendations = json.loads(

            row["maintenance_recommendations"]

        )

        print("\nRecommended Actions:")

        for index, item in enumerate(recommendations, 1):

            print(
                f"\n{index}. {item['component'].upper()}"
            )

            print("   Problem:", item["problem"])

            print("   Priority:", item["priority"])

            print("   Action:", item["recommendation"])

            print("   Reason:", item["reason"])

        print("-" * 65)

    # Final summary

    print("\n" + "=" * 65)

    print("MAINTENANCE RECOMMENDATION SUMMARY")

    print("=" * 65)

    print("Analysed Records:", len(df))

    print("Total Vehicles:", df["asset_id"].nunique())

    print(
        "Total Recommendations:",
        df["recommendation_count"].sum()
    )

    print("\nResults Saved At:")

    print(OUTPUT_FILE)

    print("\nMAINTENANCE RECOMMENDATION ENGINE SUCCESSFUL")

    print("=" * 65)


if __name__ == "__main__":

    main()