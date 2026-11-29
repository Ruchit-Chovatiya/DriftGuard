# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 19: SQLite Database
# FILE: backend/database.py
# =====================================================

import sqlite3
import json
import os

from pathlib import Path
from datetime import datetime, timezone


# Database location

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_FILE = Path(os.getenv("DRIFTGUARD_DATABASE") or BASE_DIR / "data" / "driftguard.db")


# =====================================================
# DATABASE CONNECTION
# =====================================================

def get_connection():

    DATABASE_FILE.parent.mkdir(
        exist_ok=True,
        parents=True
    )

    connection = sqlite3.connect(
        DATABASE_FILE,
        timeout=10
    )

    connection.row_factory = sqlite3.Row

    connection.execute("PRAGMA journal_mode=WAL")

    connection.execute("PRAGMA busy_timeout=10000")

    return connection


# =====================================================
# CREATE DATABASE TABLES
# =====================================================

def init_db(connection):

    connection.executescript("""

        CREATE TABLE IF NOT EXISTS health_events (

            event_id TEXT PRIMARY KEY,

            asset_id TEXT NOT NULL,

            timestamp TEXT NOT NULL,

            health_score REAL,

            risk_level TEXT,

            ml_status TEXT,

            anomaly_score REAL,

            maintenance_priority TEXT,

            early_warning_count INTEGER DEFAULT 0,

            payload TEXT NOT NULL

        );

        CREATE TABLE IF NOT EXISTS maintenance_alerts (

            event_id TEXT PRIMARY KEY,

            asset_id TEXT NOT NULL,

            timestamp TEXT NOT NULL,

            health_score REAL,

            risk_level TEXT,

            priority TEXT,

            payload TEXT NOT NULL

        );

        CREATE INDEX IF NOT EXISTS idx_health_vehicle_time
        ON health_events(asset_id, timestamp);

        CREATE INDEX IF NOT EXISTS idx_alert_vehicle_time
        ON maintenance_alerts(asset_id, timestamp);

        CREATE INDEX IF NOT EXISTS idx_alert_time
        ON maintenance_alerts(timestamp, event_id);

        CREATE INDEX IF NOT EXISTS idx_alert_priority_time
        ON maintenance_alerts(priority, timestamp, event_id);

    """)

    connection.commit()


# =====================================================
# STANDARDIZE TIMESTAMPS
# =====================================================

def normalize_timestamp(value):

    timestamp = datetime.fromisoformat(
        value.replace("Z", "+00:00")
    )

    if timestamp.tzinfo is None:

        raise ValueError("Timestamp must include timezone.")

    return timestamp.astimezone(
        timezone.utc
    ).isoformat(timespec="microseconds")


# =====================================================
# STORE VEHICLE HEALTH EVENT
# =====================================================

def save_health_event(connection, event):

    cursor = connection.execute("""

        INSERT INTO health_events (

            event_id,
            asset_id,
            timestamp,
            health_score,
            risk_level,
            ml_status,
            anomaly_score,
            maintenance_priority,
            early_warning_count,
            payload

        )

        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

        ON CONFLICT(event_id) DO NOTHING

    """, (

        event["event_id"],

        event["asset_id"],

        normalize_timestamp(event["timestamp"]),

        event.get("health_score"),

        event.get("risk_level"),

        event.get("ml_status"),

        event.get("anomaly_score"),

        event.get(
            "recommendation_priority",
            event.get("maintenance_priority")
        ),

        event.get("early_warning_count", 0),

        json.dumps(event, allow_nan=False)

    ))

    return cursor.rowcount == 1


# =====================================================
# STORE MAINTENANCE ALERT
# =====================================================

def save_alert_event(connection, event):

    cursor = connection.execute("""

        INSERT INTO maintenance_alerts (

            event_id,
            asset_id,
            timestamp,
            health_score,
            risk_level,
            priority,
            payload

        )

        VALUES (?, ?, ?, ?, ?, ?, ?)

        ON CONFLICT(event_id) DO NOTHING

    """, (

        event["event_id"],

        event["asset_id"],

        normalize_timestamp(event["timestamp"]),

        event.get("health_score"),

        event.get("risk_level"),

        event.get("priority"),

        json.dumps(event, allow_nan=False)

    ))

    return cursor.rowcount == 1


# =====================================================
# DATABASE SUMMARY
# =====================================================

def database_summary(connection):

    health_count = connection.execute(
        "SELECT COUNT(*) FROM health_events"
    ).fetchone()[0]

    alert_count = connection.execute(
        "SELECT COUNT(*) FROM maintenance_alerts"
    ).fetchone()[0]

    vehicle_count = connection.execute(
        "SELECT COUNT(DISTINCT asset_id) FROM health_events"
    ).fetchone()[0]

    return {

        "health_records": health_count,

        "alert_records": alert_count,

        "vehicles": vehicle_count

    }


# =====================================================
# DATABASE INITIALIZATION TEST
# =====================================================

if __name__ == "__main__":

    connection = get_connection()

    try:

        init_db(connection)

        print("=" * 60)

        print("DRIFTGUARD AI - DATABASE INITIALIZATION")

        print("=" * 60)

        print("Database Location:", DATABASE_FILE)

        print("Table: health_events - READY")

        print("Table: maintenance_alerts - READY")

        print("Current Records:", database_summary(connection))

        print("\nDATABASE INITIALIZATION SUCCESSFUL")

        print("=" * 60)

    finally:

        connection.close()