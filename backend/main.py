# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 20: FastAPI Backend
# FILE: backend/main.py
# =====================================================

import json
import os

from datetime import datetime, timezone
from contextlib import closing, asynccontextmanager

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from backend.database import (
    get_connection,
    init_db,
    database_summary
)


# =====================================================
# APPLICATION STARTUP
# =====================================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    with closing(get_connection()) as connection:

        init_db(connection)

    print("DriftGuard AI Backend Started Successfully!")

    yield


# =====================================================
# FASTAPI APPLICATION
# =====================================================

app = FastAPI(

    title="DriftGuard AI",

    description=(
        "Intelligent Vehicle Health Monitoring "
        "and Predictive Maintenance System"
    ),

    version="1.0.0",

    lifespan=lifespan

)


# =====================================================
# CORS CONFIGURATION
# Allow our future React frontend to access the backend
# =====================================================

app.add_middleware(

    CORSMiddleware,

    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        *(origin.strip() for origin in os.getenv("DRIFTGUARD_CORS_ORIGINS", "").split(",") if origin.strip()),
    ],

    allow_credentials=False,

    allow_methods=["GET"],

    allow_headers=["*"]

)


# =====================================================
# DATA FRESHNESS CHECK
# =====================================================

def add_freshness(event):

    event = dict(event)

    try:

        timestamp = datetime.fromisoformat(
            event["timestamp"].replace("Z", "+00:00")
        )

        age = (
            datetime.now(timezone.utc) - timestamp
        ).total_seconds()

        event["data_age_seconds"] = round(age, 2)

        if age < -5:

            event["data_status"] = "CLOCK_MISMATCH"

        elif age <= 15:

            event["data_status"] = "RECENT"

        else:

            event["data_status"] = "STALE"

    except (ValueError, TypeError, KeyError):

        event["data_age_seconds"] = None

        event["data_status"] = "UNKNOWN"

    return event


# =====================================================
# GET LATEST RECORD OF EVERY VEHICLE
# =====================================================

def get_latest_vehicles(connection):

    rows = connection.execute("""

        WITH ranked_events AS (

            SELECT
                payload,
                asset_id,

                ROW_NUMBER() OVER (

                    PARTITION BY asset_id

                    ORDER BY timestamp DESC, event_id DESC

                ) AS row_number

            FROM health_events

        )

        SELECT payload

        FROM ranked_events

        WHERE row_number = 1

        ORDER BY asset_id

    """).fetchall()

    return [

        add_freshness(
            json.loads(row["payload"])
        )

        for row in rows

    ]


# =====================================================
# API 1: BACKEND STATUS
# =====================================================

@app.get("/")
def home():

    return {

        "project": "DriftGuard AI",

        "description": (
            "Intelligent Vehicle Health and "
            "Predictive Maintenance System"
        ),

        "status": "ONLINE",

        "version": "1.0.0",

        "documentation": "/docs"

    }


# =====================================================
# API 2: FLEET OVERVIEW
# =====================================================

@app.get("/api/overview")
def fleet_overview():

    with closing(get_connection()) as connection:

        vehicles = get_latest_vehicles(connection)

        summary = database_summary(connection)

    scores = [

        vehicle["health_score"]

        for vehicle in vehicles

        if vehicle.get("health_score") is not None

    ]

    average_health = (

        round(sum(scores) / len(scores), 2)

        if scores else None

    )

    return {

        "total_vehicles": len(vehicles),

        "healthy_vehicles": sum(

            v.get("risk_level") == "NORMAL"

            for v in vehicles

        ),

        "warning_vehicles": sum(

            v.get("risk_level") == "WARNING"

            for v in vehicles

        ),

        "critical_vehicles": sum(

            v.get("risk_level") == "CRITICAL"

            for v in vehicles

        ),

        "unknown_vehicles": sum(

            v.get("risk_level") not in [
                "NORMAL", "WARNING", "CRITICAL"
            ]

            for v in vehicles

        ),

        "average_health_score": average_health,

        "recent_vehicles": sum(

            v.get("data_status") == "RECENT"

            for v in vehicles

        ),

        "stale_vehicles": sum(

            v.get("data_status") == "STALE"

            for v in vehicles

        ),

        "total_health_records":
            summary["health_records"],

        "total_alert_events":
            summary["alert_records"],

        "current_early_warnings": sum(

            v.get("early_warning_count", 0)

            for v in vehicles

            if v.get("data_status") == "RECENT"

        )

    }


# =====================================================
# API 3: GET ALL VEHICLES
# =====================================================

@app.get("/api/vehicles")
def get_vehicles():

    with closing(get_connection()) as connection:

        vehicles = get_latest_vehicles(connection)

    return {

        "total_vehicles": len(vehicles),

        "vehicles": vehicles

    }


# =====================================================
# API 4: INDIVIDUAL VEHICLE DETAILS
# =====================================================

@app.get("/api/vehicles/{asset_id}")
def get_vehicle(asset_id: str):

    with closing(get_connection()) as connection:

        row = connection.execute("""

            SELECT payload

            FROM health_events

            WHERE asset_id = ?

            ORDER BY timestamp DESC, event_id DESC

            LIMIT 1

        """, (asset_id,)).fetchone()

    if row is None:

        raise HTTPException(

            status_code=404,

            detail=f"Vehicle {asset_id} not found."

        )

    return add_freshness(

        json.loads(row["payload"])

    )


# =====================================================
# API 5: VEHICLE SENSOR HISTORY
# =====================================================

@app.get("/api/vehicles/{asset_id}/history")
def vehicle_history(

    asset_id: str,

    limit: int = Query(default=100, ge=1, le=1000)

):

    with closing(get_connection()) as connection:

        rows = connection.execute("""

            SELECT payload

            FROM health_events

            WHERE asset_id = ?

            ORDER BY timestamp DESC, event_id DESC

            LIMIT ?

        """, (asset_id, limit)).fetchall()

    if not rows:

        raise HTTPException(

            status_code=404,

            detail=f"No history found for {asset_id}."

        )

    history = [

        json.loads(row["payload"])

        for row in reversed(rows)

    ]

    return {

        "asset_id": asset_id,

        "total_records": len(history),

        "history": history

    }


# =====================================================
# API 6: MAINTENANCE ALERTS
# =====================================================

@app.get("/api/alerts")
def get_alerts(

    limit: int = Query(default=50, ge=1, le=1000),

    asset_id: str | None = None,

    priority: str | None = None

):

    sql = """

        SELECT payload

        FROM maintenance_alerts

        WHERE 1 = 1

    """

    parameters = []

    if asset_id:

        sql += " AND asset_id = ?"

        parameters.append(asset_id)

    if priority:

        sql += " AND priority = ?"

        parameters.append(priority.upper())

    sql += " ORDER BY timestamp DESC, event_id DESC LIMIT ?"

    parameters.append(limit)

    with closing(get_connection()) as connection:

        rows = connection.execute(

            sql,

            parameters

        ).fetchall()

    alerts = [

        add_freshness(
            json.loads(row["payload"])
        )

        for row in rows

    ]

    return {

        "total_alerts_returned": len(alerts),

        "alerts": alerts

    }


# =====================================================
# API 7: PREDICTIVE MAINTENANCE EARLY WARNINGS
# =====================================================

@app.get("/api/early-warnings")
def get_early_warnings():

    with closing(get_connection()) as connection:

        vehicles = get_latest_vehicles(connection)

    warnings = []

    for vehicle in vehicles:

        # Do not present expired forecasts as live warnings

        if vehicle.get("data_status") != "RECENT":

            continue

        for warning in vehicle.get("early_warnings", []):

            warnings.append({

                **warning,

                "asset_id": vehicle["asset_id"],

                "timestamp": vehicle["timestamp"],

                "data_status": vehicle["data_status"]

            })

    warnings.sort(

        key=lambda item: item.get(
            "estimated_seconds_to_warning", float("inf")
        )

    )

    return {

        "total_early_warnings": len(warnings),

        "warnings": warnings

    }