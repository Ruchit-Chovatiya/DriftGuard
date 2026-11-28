"""Shared Kafka delivery and offset handling."""

import json

from confluent_kafka import KafkaException


def publish_events(producer, events):
    delivery_errors = []

    def report(error, _message):
        if error is not None:
            delivery_errors.append(str(error))

    for topic, key, event in events:
        producer.produce(
            topic=topic,
            key=key.encode("utf-8"),
            value=json.dumps(event, allow_nan=False).encode("utf-8"),
            on_delivery=report,
        )

    pending = producer.flush(15)
    if pending or delivery_errors:
        raise RuntimeError(f"Kafka delivery failed. Pending: {pending}. Errors: {delivery_errors}")


def commit_message(consumer, message):
    for offset in consumer.commit(message=message, asynchronous=False) or ():
        if offset.error:
            raise KafkaException(offset.error)
