# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 12: Data Preprocessing and Feature Engineering
# =====================================================

import json
import numpy as np
import pandas as pd
from pathlib import Path
from collections import Counter

# Project paths
BASE_DIR = Path(__file__).resolve().parent.parent

INPUT_FILE = BASE_DIR / "data" / "vehicle_telemetry.jsonl"
OUTPUT_FILE = BASE_DIR / "data" / "processed_telemetry.csv"

print("=" * 65)
print("DRIFTGUARD AI - DATA PREPROCESSING")
print("=" * 65)

# STEP 1: Load JSONL dataset

records = []

with INPUT_FILE.open("r", encoding="utf-8") as file:
    for line in file:
        if line.strip():
            records.append(json.loads(line))

print("\nOriginal Records:", len(records))

# STEP 2: Flatten nested JSON data

df = pd.json_normalize(records, sep="_")

print("Original Dataset Shape:", df.shape)

# STEP 3: Convert timestamp

df["timestamp"] = pd.to_datetime(
    df["timestamp"],
    errors="raise",
    utc=True
)

# STEP 4: Remove duplicate records

duplicates = df.duplicated(
    subset=["asset_id", "timestamp"]
).sum()

df = df.drop_duplicates(
    subset=["asset_id", "timestamp"]
).copy()

print("Duplicate Records:", duplicates)

# STEP 5: Check missing values

print("Missing Values:", df.isnull().sum().sum())

# Preserve zero sensor readings.
# Zero coolant level may represent a fault.
# Missing values will be handled during model training.

# STEP 6: Sort data by vehicle and time

df = df.sort_values(
    ["asset_id", "timestamp"]
).reset_index(drop=True)

# STEP 7: Feature Engineering

# Calculate total vibration magnitude

df["vibration_magnitude"] = np.sqrt(
    df["vibration_x"] ** 2 +
    df["vibration_y"] ** 2 +
    df["vibration_z"] ** 2
)

# Calculate average tyre pressure

df["average_tyre_pressure"] = df[
    [
        "tyres_front_left_psi",
        "tyres_front_right_psi",
        "tyres_rear_left_psi",
        "tyres_rear_right_psi"
    ]
].mean(axis=1)

# Calculate front and rear brake temperature difference

df["brake_temperature_difference"] = (
    df["brakes_brake_temp_front_c"] -
    df["brakes_brake_temp_rear_c"]
).abs()

# Calculate voltage difference

df["voltage_difference"] = (
    df["electrical_alternator_voltage"] -
    df["electrical_battery_voltage"]
)

# Count diagnostic trouble codes

df["dtc_count"] = df[
    "diagnostic_trouble_codes"
].apply(len)

# Identify whether a diagnostic code is present
# This is NOT a confirmed failure label.

df["has_dtc"] = (
    df["dtc_count"] > 0
).astype(int)

# STEP 8: Diagnostic Code Analysis

dtc_counts = Counter(
    code
    for codes in df["diagnostic_trouble_codes"]
    for code in codes
)

print("\nDIAGNOSTIC CODE ANALYSIS")

for code, count in dtc_counts.items():
    print(f"{code}: {count} records")

# STEP 9: Vehicle-wise Summary

print("\nVEHICLE-WISE SUMMARY")
print("-" * 65)

summary = df.groupby("asset_id").agg(
    records=("asset_id", "size"),
    avg_engine_temp=("engine_engine_temp_c", "mean"),
    avg_coolant_level=("cooling_coolant_level_pct", "mean"),
    avg_oil_pressure=("engine_oil_pressure_psi", "mean"),
    avg_battery_voltage=("electrical_battery_voltage", "mean"),
    dtc_records=("has_dtc", "sum")
)

print(summary.round(2).to_string())

# STEP 10: Convert diagnostic lists to JSON strings

df["diagnostic_trouble_codes"] = df[
    "diagnostic_trouble_codes"
].apply(json.dumps)

# STEP 11: Save processed dataset

df.to_csv(OUTPUT_FILE, index=False)

print("\n" + "=" * 65)
print("PREPROCESSING SUMMARY")
print("=" * 65)

print("Total Records:", len(df))
print("Total Vehicles:", df["asset_id"].nunique())
print("Total Columns:", len(df.columns))
print("Missing Values:", df.isnull().sum().sum())

print("\nDataset Saved At:")
print(OUTPUT_FILE)

print("\nDATA PREPROCESSING SUCCESSFUL")
print("=" * 65)