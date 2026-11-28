# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 13.3: Isolation Forest Model Training
# =====================================================

import pandas as pd
import numpy as np
import joblib

from pathlib import Path
from sklearn.ensemble import IsolationForest

# Project paths

BASE_DIR = Path(__file__).resolve().parent.parent

DATA_FILE = BASE_DIR / "data" / "ml_training_data.csv"

MODEL_DIR = BASE_DIR / "models"
MODEL_DIR.mkdir(exist_ok=True)

MODEL_FILE = MODEL_DIR / "isolation_forest.joblib"

print("=" * 65)
print("DRIFTGUARD AI - MACHINE LEARNING MODEL TRAINING")
print("=" * 65)

# 1. Load prepared dataset

df = pd.read_csv(DATA_FILE)

df["timestamp"] = pd.to_datetime(
    df["timestamp"],
    utc=True
)

print("\nTotal Dataset Records:", len(df))

# 2. Define ML features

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

# 3. Select provisional healthy reference records

reference_df = df[
    df["reference_candidate"] == 1
].copy()

reference_df = reference_df.sort_values(
    "timestamp"
).reset_index(drop=True)

print("Reference Records:", len(reference_df))

print(
    "Reference Vehicles:",
    reference_df["asset_id"].nunique()
)

# Validate reference data

if len(reference_df) < 30:
    raise ValueError(
        "Insufficient reference data for prototype training."
    )

if reference_df["asset_id"].nunique() != 1:
    raise ValueError(
        "This prototype expects one reference vehicle."
    )

reference_vehicle = reference_df["asset_id"].iloc[0]

# 4. Chronological training and holdout split
# First two-thirds for training
# Remaining reference records for later evaluation

split_index = int(len(reference_df) * 2 / 3)

train_df = reference_df.iloc[:split_index].copy()

holdout_df = reference_df.iloc[split_index:].copy()

training_end = train_df["timestamp"].max()

print("\nReference Vehicle:", reference_vehicle)

print("Training Records:", len(train_df))

print("Held-out Reference Records:", len(holdout_df))

# 5. Remove constant features from training

active_features = [
    feature
    for feature in FEATURES
    if train_df[feature].nunique() > 1
]

constant_features = [
    feature
    for feature in FEATURES
    if feature not in active_features
]

print("\nOriginal Features:", len(FEATURES))

print("Active Training Features:", len(active_features))

print("Constant Features Excluded:", len(constant_features))

if constant_features:
    print("\nExcluded Features:")

    for feature in constant_features:
        print("-", feature)

if not active_features:
    raise ValueError("No variable training features found.")

# 6. Prepare model input

X_train = train_df[active_features]

if not np.isfinite(X_train.to_numpy(dtype=float)).all():
    raise ValueError("Invalid training sensor values.")

# 7. Create Isolation Forest model

model = IsolationForest(
    n_estimators=150,
    contamination=0.10,
    random_state=42,
    n_jobs=-1
)

# 8. Train model

print("\nTraining Isolation Forest Model...")

model.fit(X_train)

print("Model Training Completed!")

# 9. Prepare model information

model_bundle = {
    "model": model,
    "features": active_features,
    "excluded_features": constant_features,
    "reference_vehicle": reference_vehicle,
    "reference_medians": X_train.median().to_dict(),
    "training_records": len(train_df),
    "training_end": training_end.isoformat(),
    "model_scope": "single_vehicle_prototype"
}

# 10. Save trained model

joblib.dump(model_bundle, MODEL_FILE)

# 11. Display training summary

print("\n" + "=" * 65)
print("MODEL TRAINING SUMMARY")
print("=" * 65)

print("Algorithm: Isolation Forest")

print("Number of Trees: 150")

print("Reference Vehicle:", reference_vehicle)

print("Training Records:", len(train_df))

print("Held-out Reference Records:", len(holdout_df))

print("Features Used:", len(active_features))

print("\nModel Saved At:")

print(MODEL_FILE)

print("\nMODEL TRAINING SUCCESSFUL")

print("=" * 65)