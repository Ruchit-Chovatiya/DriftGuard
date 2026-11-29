"""Export a sanitized event trace from dedicated, authorized Kafka topics."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import time
from uuid import uuid4

from confluent_kafka import Consumer, KafkaError, KafkaException, TopicPartition

from config.kafka_config import ALERTS_TOPIC, HEALTH_TOPIC, INPUT_TOPIC, PROCESSED_TOPIC, connection_settings
from simulation.telemetry import (
    DROPOUT, DURATION_SECONDS, FAULT_EPISODES, PUBLIC_SCENARIO_VERSION,
    SCENARIO_VERSION, telemetry_frames,
)

TOPICS = {"input": INPUT_TOPIC, "processed": PROCESSED_TOPIC, "health": HEALTH_TOPIC, "alerts": ALERTS_TOPIC}


def read_sample(consumer):
    ranges = {}
    for alias, topic in TOPICS.items():
        metadata = consumer.list_topics(topic, timeout=10).topics[topic]
        if metadata.error:
            raise KafkaException(metadata.error)
        ranges[alias] = []
        for partition in sorted(metadata.partitions):
            low, high = consumer.get_watermark_offsets(TopicPartition(topic, partition), timeout=10)
            ranges[alias].append((partition, low, high))
    if sum(high - low for parts in ranges.values() for _, low, high in parts) > 2000:
        raise ValueError("Use fresh, isolated topics for one demo run.")

    sample = {alias: [] for alias in TOPICS}
    for alias, ranges_for_topic in ranges.items():
        topic = TOPICS[alias]
        for partition, low, high in ranges_for_topic:
            if low == high:
                continue
            consumer.assign([TopicPartition(topic, partition, low)])
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                message = consumer.poll(1)
                if message is None:
                    continue
                if message.error():
                    if message.error().code() == KafkaError._PARTITION_EOF:
                        break
                    raise KafkaException(message.error())
                if message.offset() >= high:
                    break
                event = json.loads(message.value())
                event_id = (f"{topic}:{partition}:{message.offset()}" if alias == "input"
                            else event["event_id"])
                sample[alias].append((event_id, event))
                if message.offset() + 1 == high:
                    break
            else:
                raise TimeoutError(f"Timed out collecting {alias} partition {partition}.")
    return sample


def summarize(sample, source, *, extended=False):
    def timestamp(event):
        return datetime.fromisoformat(event["timestamp"])

    if not sample["input"]:
        raise ValueError("The input topic contains no readings.")
    start = min(timestamp(event) for _, event in sample["input"])

    def second(event):
        return int((timestamp(event) - start).total_seconds())

    by_position = {(event["asset_id"], second(event)): (event_id, event)
                   for event_id, event in sample["input"]}
    indexes = {alias: dict(rows) for alias, rows in sample.items()}
    expected_positions = {
        (event["asset_id"], tick)
        for tick, _, readings in telemetry_frames(start, extended=extended)
        for event in readings
    }
    if len(sample["input"]) != len(expected_positions) or by_position.keys() != expected_positions:
        raise ValueError(f"Expected one complete {len(expected_positions)}-reading scenario.")
    for alias in ("health", "processed"):
        if indexes[alias].keys() != indexes["input"].keys():
            raise ValueError(f"Input and {alias} event IDs do not match.")
    if indexes["alerts"].keys() - indexes["input"].keys():
        raise ValueError("Some alert event IDs have no matching input.")
    if any(
        (event["asset_id"], event["timestamp"]) != (
            indexes["input"][event_id]["asset_id"], indexes["input"][event_id]["timestamp"]
        )
        for alias in ("health", "processed", "alerts")
        for event_id, event in sample[alias]
    ):
        raise ValueError("Some output event identities differ from the matched input.")

    cases = []
    for label, asset, tick in (
        ("clean baseline", "TRUCK_002", 0),
        ("coolant threshold crossing", "TRUCK_001", FAULT_EPISODES[0]["start"]),
        ("last reading before interruption", DROPOUT["asset"], DROPOUT["lastReading"]),
    ):
        event_id, _ = by_position[(asset, tick)]
        _, partition, offset = event_id.rsplit(":", 2)
        health = indexes["health"][event_id]
        alert = indexes["alerts"].get(event_id)
        if label == "coolant threshold crossing":
            if not alert or not any(
                issue.get("sensor_field") == FAULT_EPISODES[0]["sensor"]
                or ("sensor_field" not in issue and issue.get("parameter") == "Coolant temperature")
                for issue in alert["detected_issues"]
            ):
                raise ValueError("Expected matching coolant threshold alert.")
        elif alert is not None or health["risk_level"] != "NORMAL":
            raise ValueError(f"Expected normal health and no alert for {label}.")
        cases.append({
            "case": label, "asset": asset, "second": tick,
            "eventId": f"input:{partition}:{offset}",
            "processedMatched": True, "healthRisk": health["risk_level"],
            "alertPriority": alert["priority"] if alert else None,
        })

    dropout = DROPOUT["asset"]
    if max(tick for asset, tick in by_position if asset == dropout) != DROPOUT["lastReading"]:
        raise ValueError("The expected interruption was not observed.")
    through = max(tick for _, tick in by_position)
    if through != DURATION_SECONDS:
        raise ValueError("The observation did not cover the full scenario.")
    return {
        "source": source,
        "captureUtc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "runStartedUtc": start.isoformat(timespec="seconds"),
        "scenarioVersion": SCENARIO_VERSION if extended else PUBLIC_SCENARIO_VERSION,
        "counts": {
            alias: {"events": len(sample[alias]), "uniqueEventIds": len(indexes[alias])}
            for alias in TOPICS
        },
        "cases": cases,
        "inputContinuity": {
            "interruptedAsset": dropout, "lastReadingSecond": DROPOUT["lastReading"],
            "subsequentReadings": 0, "fleetObservedThroughSecond": through,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, choices=("local-kafka", "authorized-condense"))
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--extended", action="store_true", help="Validate the ten-truck test scenario.")
    args = parser.parse_args()
    if len(set(TOPICS.values())) != len(TOPICS):
        parser.error("Each stream must have its own topic.")

    consumer = Consumer({
        **connection_settings(),
        "group.id": f"driftguard-capture-{uuid4().hex}",
        "enable.auto.commit": False,
        "enable.partition.eof": True,
    })
    try:
        capture = summarize(read_sample(consumer), args.source, extended=args.extended)
    finally:
        consumer.close()
    args.output.write_text(json.dumps(capture, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
