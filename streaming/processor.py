"""Score raw Kafka events and route health records and maintenance alerts."""

import argparse
import json
import os
import time

from confluent_kafka import Consumer, KafkaException, Producer

from backend.database import normalize_timestamp
from config.kafka_config import ALERTS_TOPIC, HEALTH_TOPIC, INPUT_TOPIC, PROCESSED_TOPIC, connection_settings
from ml.anomaly_detector import VehicleAnomalyDetector
from ml.trend_analysis import PredictiveTrendEngine
from streaming.kafka_io import commit_message, publish_events
from streaming.telemetry import analyse_telemetry


def parse_telemetry(value):
    data = json.loads(value)
    if not isinstance(data, dict) or not all(
        isinstance(data.get(key), str) and data[key].strip()
        for key in ("asset_id", "timestamp")
    ):
        raise ValueError("Telemetry requires an asset ID and a timezone-aware ISO timestamp")
    normalize_timestamp(data["timestamp"])
    json.dumps(data, allow_nan=False)
    return data


def run(args):
    settings = connection_settings()
    detector = VehicleAnomalyDetector()
    trends = PredictiveTrendEngine()
    producer = Producer({**settings, "enable.idempotence": True, "message.timeout.ms": 10000})
    consumer = Consumer({
        **settings,
        "group.id": args.group_id,
        "auto.offset.reset": args.offset_reset,
        "enable.auto.commit": False,
    })
    processed_count = 0
    alert_count = 0
    last_received = time.monotonic()

    try:
        consumer.subscribe([INPUT_TOPIC])
        print(f"Waiting for raw telemetry on {INPUT_TOPIC}", flush=True)
        while args.limit <= 0 or processed_count < args.limit:
            message = consumer.poll(1)
            if message is None:
                if args.limit > 0 and time.monotonic() - last_received > 60:
                    raise TimeoutError("No telemetry received for 60 seconds")
                continue
            if message.error():
                if message.error().fatal():
                    raise KafkaException(message.error())
                print(f"Kafka poll: {message.error()}", flush=True)
                continue

            last_received = time.monotonic()
            try:
                data = parse_telemetry(message.value())
            except (TypeError, ValueError, OverflowError) as error:
                print(
                    f"Skipped invalid telemetry at partition {message.partition()} "
                    f"offset {message.offset()}: {type(error).__name__}",
                    flush=True,
                )
                commit_message(consumer, message)
                continue

            vehicle_id = data["asset_id"]
            event_id = f"{message.topic()}:{message.partition()}:{message.offset()}"
            health, alert = analyse_telemetry(data, event_id, detector, trends)
            events = [
                (PROCESSED_TOPIC, vehicle_id, {**health["telemetry"], "event_id": event_id}),
                (HEALTH_TOPIC, vehicle_id, health),
            ]
            if alert is not None:
                events.append((ALERTS_TOPIC, vehicle_id, alert))

            publish_events(producer, events)
            commit_message(consumer, message)
            processed_count += 1
            alert_count += alert is not None
            print(
                f"[{processed_count}] {vehicle_id} | health: {health['health_score']} | "
                f"risk: {health['risk_level']} | early warnings: {health['early_warning_count']}",
                flush=True,
            )
    except KeyboardInterrupt:
        pass
    finally:
        consumer.close()
        producer.flush(10)
        print(f"Processed: {processed_count}. Alerts published: {alert_count}.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=0, help="Stop after this many valid readings.")
    parser.add_argument(
        "--group-id",
        default=os.getenv("KAFKA_CONSUMER_GROUP") or "driftguard_cloud_health_v1",
        help="Kafka consumer group used to resume from committed offsets.",
    )
    parser.add_argument(
        "--offset-reset",
        choices=("earliest", "latest"),
        default="latest",
        help="Starting offset when the consumer group has no committed offset.",
    )
    run(parser.parse_args())


if __name__ == "__main__":
    main()
