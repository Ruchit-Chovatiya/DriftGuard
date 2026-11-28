# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 15: Explainability and Fault Identification
# =====================================================

import json
import pandas as pd

from pathlib import Path

from ml.health_score import RULES, calculate_vehicle_health

# Project paths

BASE_DIR = Path(__file__).resolve().parent.parent

INPUT_FILE = BASE_DIR / "data" / "vehicle_health_results.csv"

OUTPUT_FILE = BASE_DIR / "data" / "explainable_health_results.csv"


# =====================================================
# DIAGNOSTIC CODE ASSOCIATIONS
# Observed associations in our simulated dataset
# =====================================================

DTC_DESCRIPTIONS = {
    "P0217": "Engine overheating indication",
    "P0524": "Low engine oil pressure indication",
    "P0562": "Low system voltage indication"
}


# =====================================================
# EXTRACT DIAGNOSTIC CODES
# =====================================================

def get_diagnostic_codes(record):

    codes = record.get("diagnostic_trouble_codes", [])

    if isinstance(codes, str):

        try:
            codes = json.loads(codes)

        except (ValueError, TypeError):
            codes = []

    if not isinstance(codes, list):
        return []

    return [str(code) for code in codes]


# =====================================================
# GENERATE EXPLAINABLE HEALTH ANALYSIS
# =====================================================

def explain_vehicle(record, health_result=None):

    if health_result is None:
        health_result = calculate_vehicle_health(record)

    explanations = []

    # Explain each detected sensor issue

    for issue in health_result["detected_issues"]:

        component = issue["component"]
        parameter = issue["parameter"]
        value = issue["value"]
        unit = issue["unit"]
        severity = issue["severity"]

        for rule in RULES.get(component, []):

            field, label, direction, warning, critical, _ = rule

            if label != parameter:
                continue

            threshold = (
                critical if severity == "CRITICAL" else warning
            )

            comparison = (
                "at or above"
                if direction == "high"
                else "at or below"
            )

            explanation = (
                f"{parameter} is {value} {unit}, "
                f"which is {comparison} the configured "
                f"{severity.lower()} threshold "
                f"of {threshold} {unit}."
            )

            explanations.append({

                "component": component,

                "parameter": parameter,

                "sensor_field": field,

                "actual_value": value,

                "threshold": threshold,

                "unit": unit,

                "severity": severity,

                "explanation": explanation,

                "evidence_type": "SENSOR_RULE"

            })

            break

    # Explain diagnostic trouble codes separately

    codes = get_diagnostic_codes(record)

    diagnostic_explanations = []

    for code in codes:

        diagnostic_explanations.append({

            "code": code,

            "description": DTC_DESCRIPTIONS.get(
                code,
                "Unmapped diagnostic trouble code"
            ),

            "evidence_type": "REPORTED_DTC"

        })

    # Explain the ML result separately
    # ML does not determine maintenance severity.

    ml_status = str(
        record.get("ml_status", "NOT_AVAILABLE")
    )

    if ml_status == "ANOMALY":

        ml_explanation = (
            "Isolation Forest detected a deviation "
            "from the learned single-vehicle reference. "
            "This does not confirm a mechanical fault."
        )

    elif ml_status == "NORMAL":

        ml_explanation = (
            "Sensor readings resemble the learned "
            "reference behaviour."
        )

    else:

        ml_explanation = "ML result is unavailable."

    # Identify unassessed components

    unassessed_components = [

        name

        for name, result
        in health_result["component_health"].items()

        if result["status"] == "NOT_ASSESSED"

    ]

    # Identify missing sensor fields

    missing_fields = [

        field

        for result
        in health_result["component_health"].values()

        for field in result["missing_fields"]

    ]

    # Generate understandable summary

    if explanations:

        summary = " | ".join(

            item["explanation"]

            for item in explanations

        )

    elif missing_fields:

        summary = (
            "Insufficient sensor data for complete "
            "health assessment."
        )

    else:

        summary = (
            "No configured sensor rules were triggered. "
            "This does not guarantee vehicle safety."
        )

    if codes:

        summary += (
            " Reported diagnostic codes: "
            + ", ".join(codes)
            + "."
        )

    return {

        "asset_id": str(record.get("asset_id", "UNKNOWN")),

        "health_score": health_result["health_score"],

        "risk_level": health_result["risk_level"],

        "maintenance_priority":
            health_result["maintenance_priority"],

        "fault_explanations": explanations,

        "diagnostic_explanations": diagnostic_explanations,

        "ml_explanation": ml_explanation,

        "explanation_summary": summary,

        "unassessed_components": unassessed_components,

        "missing_fields": missing_fields

    }


# =====================================================
# TEST EXPLANATION ENGINE
# =====================================================

def main():

    print("=" * 65)
    print("DRIFTGUARD AI - EXPLAINABLE HEALTH ANALYSIS")
    print("=" * 65)

    df = pd.read_csv(INPUT_FILE)

    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        utc=True
    )

    print("\nInput Records:", len(df))

    results = []

    for _, row in df.iterrows():

        result = explain_vehicle(row)

        results.append(result)

    # Store generated explanations

    df["fault_explanations"] = [

        json.dumps(result["fault_explanations"])

        for result in results

    ]

    df["diagnostic_explanations"] = [

        json.dumps(result["diagnostic_explanations"])

        for result in results

    ]

    df["ml_explanation"] = [

        result["ml_explanation"]

        for result in results

    ]

    df["explanation_summary"] = [

        result["explanation_summary"]

        for result in results

    ]

    df["unassessed_components"] = [

        json.dumps(result["unassessed_components"])

        for result in results

    ]

    # Save complete results

    df.to_csv(OUTPUT_FILE, index=False)

    # Display latest record of each vehicle

    latest = df.sort_values(
        "timestamp"
    ).groupby("asset_id").tail(1)

    print("\nLATEST VEHICLE FAULT EXPLANATIONS")

    print("=" * 65)

    for _, row in latest.sort_values("asset_id").iterrows():

        print("\nVehicle:", row["asset_id"])

        print("Health Score:", row["health_score"])

        print("Risk Level:", row["risk_level"])

        print("Priority:", row["maintenance_priority"])

        explanations = json.loads(
            row["fault_explanations"]
        )

        print("\nDetected Problems:")

        if explanations:

            for index, issue in enumerate(explanations, 1):

                print(
                    f"{index}. "
                    f"{issue['component'].upper()} "
                    f"- {issue['severity']}"
                )

                print("   ", issue["explanation"])

        else:

            print("No configured sensor rules triggered.")

        print("\nDiagnostic Codes:")

        diagnostic_codes = json.loads(
            row["diagnostic_explanations"]
        )

        if diagnostic_codes:

            for code in diagnostic_codes:

                print(
                    f"  {code['code']}: "
                    f"{code['description']}"
                )

        else:

            print("No DTC reported.")

        print("\nML Explanation:")

        print(row["ml_explanation"])

        print("-" * 65)

    # Final summary

    print("\n" + "=" * 65)

    print("EXPLAINABILITY SUMMARY")

    print("=" * 65)

    print("Analysed Records:", len(df))

    print("Total Vehicles:", df["asset_id"].nunique())

    print("Explanation Generation: Completed")

    print("\nResults Saved At:")

    print(OUTPUT_FILE)

    print("\nEXPLAINABLE HEALTH ANALYSIS SUCCESSFUL")

    print("=" * 65)


if __name__ == "__main__":

    main()