"""Synthetic sensor readings shared by browser replay and Kafka ingestion."""

from datetime import timedelta


DURATION_SECONDS = 34


def synthetic_telemetry(second, timestamp, *, extended=False):
    scenarios = (
        ("TRUCK_001", "Rising coolant temperature", round(82 + 0.8 * second, 1)),
        ("TRUCK_002", "Steady reference", 88 + (second % 3) / 10),
        ("TRUCK_003", "Interrupted sensor feed", 85),
    )
    if extended:
        scenarios += (
            ("TRUCK_004", "Cool-running reference", 80 + (second % 4) / 10),
            ("TRUCK_005", "Gradual coolant warmup", round(79 + 0.3 * second, 1)),
            ("TRUCK_006", "Coolant temperature recovers", round(95 - 0.3 * second, 1)),
            ("TRUCK_007", "Repeated coolant fluctuations", 87 + second % 6),
            ("TRUCK_008", "Warm and steady", 93 + (second % 5) / 10),
            ("TRUCK_009", "Late coolant rise", round(85 + 0.65 * max(0, second - 12), 1)),
            ("TRUCK_010", "Warmup then stabilization", round(81 + 0.55 * min(second, 16), 1)),
        )

    for asset_id, scenario, coolant_temp in scenarios:
        if asset_id == "TRUCK_003" and second > 8:
            continue
        yield {
            "asset_id": asset_id,
            "timestamp": timestamp.isoformat(),
            "make_model": scenario,
            "diagnostic_trouble_codes": [],
            "engine": {
                "engine_rpm": 1400 + 15 * (second % 4),
                "engine_load_pct": 48,
                "engine_temp_c": 94,
                "coolant_temp_c": coolant_temp,
                "oil_pressure_psi": 43,
                "oil_temp_c": 90,
                "oil_level_pct": 92,
            },
            "cooling": {"coolant_level_pct": 82},
            "intake": {
                "intake_air_temp_c": 46,
                "intake_manifold_pressure_kpa": 140,
            },
            "electrical": {"battery_voltage": 13.7, "alternator_voltage": 14.2},
            "transmission": {"transmission_temp_c": 75},
            "brakes": {
                "brake_temp_front_c": 130,
                "brake_temp_rear_c": 75,
                "brake_pad_wear_front_pct": 24,
                "brake_pad_wear_rear_pct": 20,
            },
            "tyres": {
                "front_left_psi": 98,
                "front_right_psi": 98,
                "rear_left_psi": 97,
                "rear_right_psi": 97,
            },
            "vibration": {"x": 8, "y": 7, "z": 14},
        }


def telemetry_frames(start, *, extended=False):
    for second in range(DURATION_SECONDS + 1):
        timestamp = start + timedelta(seconds=second)
        yield second, timestamp, synthetic_telemetry(second, timestamp, extended=extended)
