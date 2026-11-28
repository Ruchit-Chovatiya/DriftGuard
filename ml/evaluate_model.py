# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 13.4: Model Evaluation and Anomaly Detection
# =====================================================

import pandas as pd
import numpy as np
import joblib

from pathlib import Path

# Project paths

BASE_DIR = Path(__file__).resolve().parent.parent

DATA_FILE = BASE_DIR / "data" / "ml_training_data.csv"

MODEL_FILE = BASE_DIR / "models" / "isolation_forest.joblib"

OUTPUT_FILE = BASE_DIR / "data" / "anomaly_results.csv"

print("=" * 65)
print("DRIFTGUARD AI - MODEL EVALUATION")
print("=" * 65)

# 1. Load dataset

df = pd.read_csv(DATA_FILE)

df["timestamp"] = pd.to_datetime(
    df["timestamp"],
    utc=True
)

# 2. Load trained ML model

bundle = joblib.load(MODEL_FILE)

model = bundle["model"]

FEATURES = bundle["features"]

reference_vehicle = bundle["reference_vehicle"]

training_end = pd.to_datetime(
    bundle["training_end"],
    utc=True
)

print("\nModel Loaded Successfully!")

print("Reference Vehicle:", reference_vehicle)

print("Model Features:", len(FEATURES))

# 3. Select unseen records
# Only records after the training period are evaluated.

test_df = df[
    df["timestamp"] > training_end
].copy()

print("\nUnseen Evaluation Records:", len(test_df))

if test_df.empty:
    raise ValueError("No unseen evaluation records found.")

# 4. Validate sensor values

test_df[FEATURES] = test_df[FEATURES].apply(
    pd.to_numeric,
    errors="coerce"
)

valid_mask = np.isfinite(
    test_df[FEATURES].to_numpy(dtype=float)
).all(axis=1)

print("Invalid Records Excluded:", (~valid_mask).sum())

test_df = test_df.loc[valid_mask].copy()

if test_df.empty:
    raise ValueError("No valid evaluation records found.")

X_test = test_df[FEATURES]

# 5. Generate anomaly predictions

test_df["ml_prediction"] = model.predict(X_test)

test_df["anomaly_score"] = -model.decision_function(
    X_test
)

test_df["is_anomaly"] = (
    test_df["ml_prediction"] == -1
).astype(int)

test_df["ml_status"] = np.where(
    test_df["is_anomaly"] == 1,
    "ANOMALY",
    "NORMAL"
)

# 6. Overall anomaly analysis

total_records = len(test_df)

anomaly_count = test_df["is_anomaly"].sum()

normal_count = total_records - anomaly_count

anomaly_rate = (
    anomaly_count / total_records
) * 100

print("\n" + "=" * 65)
print("OVERALL ANOMALY DETECTION RESULTS")
print("=" * 65)

print("Total Evaluated Records:", total_records)

print("Normal Predictions:", normal_count)

print("Anomaly Predictions:", anomaly_count)

print("Anomaly Rate:", round(anomaly_rate, 2), "%")

# 7. Vehicle-wise anomaly analysis

summary = test_df.groupby("asset_id").agg(
    total_records=("asset_id", "size"),
    anomalies=("is_anomaly", "sum"),
    avg_anomaly_score=("anomaly_score", "mean"),
    dtc_records=("has_dtc", "sum")
)

summary["normal_records"] = (
    summary["total_records"] -
    summary["anomalies"]
)

summary["anomaly_rate_pct"] = (
    summary["anomalies"] /
    summary["total_records"]
) * 100

print("\n" + "=" * 65)
print("VEHICLE-WISE ANOMALY ANALYSIS")
print("=" * 65)

print(summary.round(3).to_string())

# 8. Evaluate held-out reference records

reference_test = test_df[
    (test_df["asset_id"] == reference_vehicle) &
    (test_df["reference_candidate"] == 1)
]

print("\n" + "=" * 65)
print("HELD-OUT REFERENCE EVALUATION")
print("=" * 65)

print("Reference Records:", len(reference_test))

if not reference_test.empty:

    reference_anomalies = reference_test[
        "is_anomaly"
    ].sum()

    reference_flag_rate = (
        reference_anomalies / len(reference_test)
    ) * 100

    print("Reference Anomalies:", reference_anomalies)

    print(
        "Reference Anomaly Rate:",
        round(reference_flag_rate, 2),
        "%"
    )

# 9. Compare ML predictions against DTC presence
# DTC presence is not confirmed failure ground truth.

print("\n" + "=" * 65)
print("ML PREDICTIONS VS DIAGNOSTIC CODES")
print("=" * 65)

comparison = pd.crosstab(
    test_df["has_dtc"],
    test_df["ml_status"]
)

print(comparison.to_string())

print("\nDTC 0 = No diagnostic code reported")
print("DTC 1 = Diagnostic code reported")

# 10. Show highest anomaly scores

print("\n" + "=" * 65)
print("TOP 10 ANOMALOUS SENSOR RECORDS")
print("=" * 65)

columns = [
    "asset_id",
    "engine_engine_temp_c",
    "engine_oil_pressure_psi",
    "cooling_coolant_level_pct",
    "electrical_battery_voltage",
    "anomaly_score",
    "ml_status"
]

top_anomalies = test_df[
    test_df["is_anomaly"] == 1
].sort_values(
    "anomaly_score",
    ascending=False
).head(10)

print(
    top_anomalies[columns]
    .round(3)
    .to_string(index=False)
)

# 11. Save anomaly detection results

test_df.to_csv(
    OUTPUT_FILE,
    index=False
)

print("\n" + "=" * 65)
print("EVALUATION SUMMARY")
print("=" * 65)

print("Algorithm: Isolation Forest")

print("Evaluated Records:", total_records)

print("Vehicles:", test_df["asset_id"].nunique())

print("Normal Predictions:", normal_count)

print("Anomaly Predictions:", anomaly_count)

print("\nResults Saved At:")

print(OUTPUT_FILE)

print("\nMODEL EVALUATION SUCCESSFUL")
print("=" * 65)