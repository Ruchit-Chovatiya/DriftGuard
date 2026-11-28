import argparse
from contextlib import closing
import json
import os
import time

from confluent_kafka import Consumer, KafkaException

from backend.database import (
    get_connection,
    init_db,
    normalize_timestamp,
    save_alert_event,
    save_health_event,
)
from config.kafka_config import ALERTS_TOPIC, HEALTH_TOPIC, connection_settings


def main():
    parser = argparse.ArgumentParser(description="Store scored Kafka events in SQLite.")
    parser.add_argument("--seconds", type=int, default=0, help="Stop after this many seconds.")
    args = parser.parse_args()

    stores = {HEALTH_TOPIC: save_health_event, ALERTS_TOPIC: save_alert_event}
    consumer = Consumer({
        **connection_settings(),
        "group.id": os.getenv("KAFKA_STORAGE_GROUP", "driftguard_database_consumer"),
        "auto.offset.reset": "earliest",
        "enable.auto.commit": False,
    })
    deadline = time.monotonic() + args.seconds if args.seconds > 0 else float("inf")
    try:
        with closing(get_connection()) as connection:
            init_db(connection)
            consumer.subscribe(list(stores))
            while time.monotonic() < deadline:
                message = consumer.poll(1)
                if message is None:
                    continue
                if message.error():
                    if message.error().fatal():
                        raise KafkaException(message.error())
                    print(f"Kafka poll: {message.error()}", flush=True)
                    continue

                try:
                    event = json.loads(message.value())
                    if not isinstance(event, dict) or not all(
                        isinstance(event.get(key), str) and event[key].strip()
                        for key in ("event_id", "asset_id", "timestamp")
                    ):
                        raise ValueError("Event identity fields are missing")
                    normalize_timestamp(event["timestamp"])
                    json.dumps(event, allow_nan=False)
                except (TypeError, ValueError) as error:
                    print(f"Skipping invalid result at offset {message.offset()}: {type(error).__name__}", flush=True)
                else:
                    with connection:
                        if stores[message.topic()](connection, event):
                            print(f"Stored {message.topic()} event {event['event_id']}", flush=True)

                for offset in consumer.commit(message=message, asynchronous=False) or ():
                    if offset.error:
                        raise KafkaException(offset.error)
    except KeyboardInterrupt:
        pass
    finally:
        consumer.close()


if __name__ == "__main__":
    main()
