import os

INPUT_TOPIC = os.getenv("KAFKA_INPUT_TOPIC") or os.getenv("KAFKA_RAW_TOPIC") or "driftguard_telemetry"
PROCESSED_TOPIC = os.getenv("KAFKA_PROCESSED_TOPIC", "driftguard_processed_telemetry")
HEALTH_TOPIC = os.getenv("KAFKA_HEALTH_TOPIC", "driftguard_vehicle_health")
ALERTS_TOPIC = os.getenv("KAFKA_ALERTS_TOPIC", "driftguard_maintenance_alerts")


def connection_settings():
    protocol = os.getenv("KAFKA_SECURITY_PROTOCOL", "").upper()
    fields = {
        "bootstrap.servers": "KAFKA_BOOTSTRAP_SERVERS",
        "security.protocol": "KAFKA_SECURITY_PROTOCOL",
    }
    if protocol.startswith("SASL_"):
        fields.update({
            "sasl.mechanism": "KAFKA_SASL_MECHANISM",
            "sasl.username": "KAFKA_USERNAME",
            "sasl.password": "KAFKA_PASSWORD",
        })
    missing = [name for name in fields.values() if not os.getenv(name)]
    if missing:
        raise RuntimeError("Missing Kafka environment variables: " + ", ".join(missing))
    return {key: os.environ[name] for key, name in fields.items()}
