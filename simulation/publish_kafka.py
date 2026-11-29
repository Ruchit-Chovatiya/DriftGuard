"""Publish one 34-second synthetic fleet scenario to a Kafka sandbox."""

import argparse
from datetime import datetime, timezone
import time

from confluent_kafka import KafkaError, KafkaException, Producer
from confluent_kafka.admin import AdminClient, NewTopic

from config.kafka_config import ALERTS_TOPIC, HEALTH_TOPIC, INPUT_TOPIC, PROCESSED_TOPIC, connection_settings
from simulation.telemetry import telemetry_frames
from streaming.kafka_io import publish_events


def create_topics(settings):
    admin = AdminClient(settings)
    names = (INPUT_TOPIC, PROCESSED_TOPIC, HEALTH_TOPIC, ALERTS_TOPIC)
    if len(set(names)) != len(names):
        raise ValueError("Input, processed, health and alert topics must have distinct names")
    topics = [NewTopic(name, num_partitions=1, replication_factor=1) for name in names]
    for name, result in admin.create_topics(topics, operation_timeout=15, request_timeout=20).items():
        try:
            result.result()
        except KafkaException as error:
            if error.args[0].code() != KafkaError.TOPIC_ALREADY_EXISTS:
                raise
        print(f"Kafka topic ready: {name}", flush=True)


def publish_scenario(settings, *, extended=False):
    producer = Producer({**settings, "enable.idempotence": True, "message.timeout.ms": 10000})
    producer.list_topics(timeout=10)
    start = datetime.now(timezone.utc)
    started = time.monotonic()
    count = 0
    for second, _, readings in telemetry_frames(start, extended=extended):
        time.sleep(max(0, started + second - time.monotonic()))
        entries = [(INPUT_TOPIC, data["asset_id"], data) for data in readings]
        publish_events(producer, entries)
        count += len(entries)
        print(f"{second:02}s | {len(entries)} raw readings published", flush=True)
    print(f"Published {count} readings to {INPUT_TOPIC}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--create-topics", action="store_true", help="Create the four demo topics and exit.")
    parser.add_argument("--extended", action="store_true", help="Publish the 10-truck judge scenario.")
    args = parser.parse_args()
    settings = connection_settings()
    if args.create_topics:
        create_topics(settings)
    else:
        publish_scenario(settings, extended=args.extended)


if __name__ == "__main__":
    main()
