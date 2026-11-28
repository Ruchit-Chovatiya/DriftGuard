# =====================================================
# PROJECT: DRIFTGUARD AI
# FILE: ml/anomaly_detector.py
# =====================================================

import math
import joblib
import pandas as pd

from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent

MODEL_FILE = (
    BASE_DIR / "models" / "isolation_forest.joblib"
)


class VehicleAnomalyDetector:

    def __init__(self):

        bundle = joblib.load(MODEL_FILE)

        self.model = bundle["model"]

        self.features = bundle["features"]

        self.reference_vehicle = bundle["reference_vehicle"]

        print("Isolation Forest model loaded successfully.")

    def predict(self, record):

        # Current model is trained on one reference vehicle.

        if record.get("asset_id") != self.reference_vehicle:

            return {
                "ml_status": "NOT_AVAILABLE",
                "anomaly_score": None,
                "ml_reliability": "OUT_OF_REFERENCE_SCOPE"
            }

        values = {}

        # Validate required sensor readings

        for feature in self.features:

            try:

                value = float(record.get(feature))

                if not math.isfinite(value):
                    raise ValueError

                values[feature] = value

            except (TypeError, ValueError):

                return {
                    "ml_status": "NOT_AVAILABLE",
                    "anomaly_score": None,
                    "ml_reliability": "MISSING_SENSOR_DATA"
                }

        # Prepare input in the original feature order

        X = pd.DataFrame(
            [values],
            columns=self.features
        )

        prediction = self.model.predict(X)[0]

        anomaly_score = -float(
            self.model.decision_function(X)[0]
        )

        return {

            "ml_status": (
                "ANOMALY"
                if prediction == -1
                else "NORMAL"
            ),

            "anomaly_score": round(
                anomaly_score, 6
            ),

            "ml_reliability": (
                "EXPERIMENTAL_SINGLE_VEHICLE_BASELINE"
            )

        }