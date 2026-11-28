# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 13.2: Machine Learning Data Preparation
# =====================================================

import json
import numpy as np
import pandas as pd
from pathlib import Path
from collections import Counter

# Project paths
BASE_DIR = Path(__file__).resolve().parent.parent

INPUT_FILE = BASE_DIR / "data" / "training_telemetry.jsonl"
OUTPUT_FILE = BASE_DIR / "data" / "ml_training_data.csv"

print("=" * 65)
print("DRIFTGUARD AI - ML DATA PREPARATION")
print("=" * 65)

# 1. Load training data

records = []

with INPUT_FILE.open("r", encoding="utf-8") as file:
    for line in file:
        if line.strip():
            records.append(json.loads(line))

df = pd.json_normalize(records, sep="_")

print("\nOriginal Records:", len(df))

# 2. Convert timestamp

df["timestamp"] = pd.to_datetime(
    df["timestamp"],
    utc=True
)

# 3. Remove duplicates

df = df.drop_duplicates(
    subset=["asset_id", "timestamp"]
).copy()

df = df.sort_values(
    ["asset_id", "timestamp"]
).reset_index(drop=True)

# 4. Feature engineering

df["vibration_magnitude"] = np.sqrt(
    df["vibration_x"] ** 2 +
    df["vibration_y"] ** 2 +
    df["vibration_z"] ** 2
)

df["average_tyre_pressure"] = df[
    [
        "tyres_front_left_psi",
        "tyres_front_right_psi",
        "tyres_rear_left_psi",
        "tyres_rear_right_psi"
    ]
].mean(axis=1)

df["brake_temperature_difference"] = (
    df["brakes_brake_temp_front_c"] -
    df["brakes_brake_temp_rear_c"]
).abs()

df["voltage_difference"] = (
    df["electrical_alternator_voltage"] -
    df["electrical_battery_voltage"]
)

# 5. Diagnostic trouble codes

df["dtc_count"] = df[
    "diagnostic_trouble_codes"
].apply(len)

df["has_dtc"] = (
    df["dtc_count"] > 0
).astype(int)

# 6. Select machine learning features

FEATURES = [
    "engine_engine_rpm",
    "engine_engine_load_pct",
    "engine_engine_temp_c",
    "engine_coolant_temp_c",
    "engine_oil_pressure_psi",
    "engine_oil_temp_c",
    "engine_oil_level_pct",
    "cooling_coolant_level_pct",
    "intake_intake_air_temp_c",
    "intake_intake_manifold_pressure_kpa",
    "electrical_battery_voltage",
    "electrical_alternator_voltage",
    "transmission_transmission_temp_c",
    "brakes_brake_temp_front_c",
    "brakes_brake_temp_rear_c",
    "brakes_brake_pad_wear_front_pct",
    "brakes_brake_pad_wear_rear_pct",
    "tyres_front_left_psi",
    "tyres_front_right_psi",
    "tyres_rear_left_psi",
    "tyres_rear_right_psi",
    "vibration_magnitude"
]

# 7. Validate numerical sensor values

df[FEATURES] = df[FEATURES].apply(
    pd.to_numeric,
    errors="coerce"
)

df[FEATURES] = df[FEATURES].replace(
    [np.inf, -np.inf],
    np.nan
)

valid_data = df[FEATURES].notna().all(axis=1)

# 8. Identify provisional reference records
# These are simulator screening conditions,
# NOT manufacturer-approved safety thresholds.

reference_mask = (
    valid_data &
    (df["has_dtc"] == 0) &
    (df["cooling_coolant_level_pct"] > 0) &
    (df["engine_engine_temp_c"] < 110) &
    (df["engine_oil_pressure_psi"] > 10) &
    (df["electrical_battery_voltage"] > 11.5)
)

df["reference_candidate"] = reference_mask.astype(int)

# 9. Display diagnostic code statistics

dtc_counts = Counter(
    code
    for codes in df["diagnostic_trouble_codes"]
    for code in codes
)

print("\nDIAGNOSTIC TROUBLE CODES")
print("-" * 65)

for code, count in dtc_counts.items():
    print(f"{code}: {count} records")

# 10. Vehicle-wise data summary

summary = df.groupby("asset_id").agg(
    total_records=("asset_id", "size"),
    dtc_records=("has_dtc", "sum"),
    reference_records=("reference_candidate", "sum"),
    avg_engine_temp=("engine_engine_temp_c", "mean"),
    avg_coolant=("cooling_coolant_level_pct", "mean"),
    avg_battery=("electrical_battery_voltage", "mean"),
    avg_oil_pressure=("engine_oil_pressure_psi", "mean")
)

print("\nVEHICLE-WISE SUMMARY")
print("-" * 65)
print(summary.round(2).to_string())

# 11. Save prepared dataset

df["diagnostic_trouble_codes"] = df[
    "diagnostic_trouble_codes"
].apply(json.dumps)

df.to_csv(OUTPUT_FILE, index=False)

# 12. Display final summary

print("\n" + "=" * 65)
print("ML DATA PREPARATION SUMMARY")
print("=" * 65)

print("Total Records:", len(df))
print("Total Vehicles:", df["asset_id"].nunique())
print("ML Features:", len(FEATURES))

print("Records With DTC:", df["has_dtc"].sum())

print("Records Without DTC:", (df["has_dtc"] == 0).sum())

print("Reference Candidates:", reference_mask.sum())

print(
    "Reference Vehicles:",
    df.loc[reference_mask, "asset_id"].nunique()
)

print("Invalid Sensor Records:", (~valid_data).sum())

duration = (
    df["timestamp"].max() -
    df["timestamp"].min()
).total_seconds()

print("Observation Duration:", round(duration, 2), "seconds")

print("\nDataset Saved At:")
print(OUTPUT_FILE)

print("\nML DATA PREPARATION SUCCESSFUL")
print("=" * 65)