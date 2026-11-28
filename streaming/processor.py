# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 18: Real-Time Kafka Processing Pipeline
# =====================================================

import json
import time
import argparse
import os

from config.kafka_config import ALERTS_TOPIC, HEALTH_TOPIC, INPUT_TOPIC, PROCESSED_TOPIC, connection_settings

from confluent_kafka import Consumer, KafkaException, Producer

from ml.anomaly_detector import VehicleAnomalyDetector
from streaming.telemetry import analyse_telemetry
from ml.trend_analysis import PredictiveTrendEngine


# =====================================================
# PUBLISH MESSAGES TO KAFKA
# =====================================================

def publish_results(producer, messages, vehicle_id):

    delivery_errors = []

    def delivery_report(error, message):

        if error is not None:

            delivery_errors.append(str(error))

    for topic, payload in messages:

        producer.produce(

            topic=topic,

            key=vehicle_id.encode("utf-8"),

            value=json.dumps(
                payload,
                allow_nan=False
            ).encode("utf-8"),

            callback=delivery_report

        )

    remaining = producer.flush(15)

    if remaining or delivery_errors:

        raise RuntimeError(

            f"Kafka delivery failed. "
            f"Pending: {remaining}, "
            f"Errors: {delivery_errors}"

        )


# =====================================================
# REAL-TIME PROCESSING
# =====================================================

def main():

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--limit",
        type=int,
        default=0
    )

    parser.add_argument(
        "--group-id",
        default=os.getenv("KAFKA_CONSUMER_GROUP") or "driftguard_cloud_health_v1",
        help="Kafka consumer group. A new group starts at the latest input offset.",
    )
    args = parser.parse_args()

    print("=" * 65)
    print("DRIFTGUARD AI - REAL-TIME PROCESSING PIPELINE")
    print("=" * 65)

    kafka_config = connection_settings()

    consumer_config = {

        **kafka_config,

        "group.id": args.group_id,

        "auto.offset.reset": "latest",

        "enable.auto.commit": False

    }

    consumer = Consumer(consumer_config)

    producer = Producer({

        **kafka_config,

        "enable.idempotence": True,

        "acks": "all"

    })

    anomaly_detector = VehicleAnomalyDetector()

    trend_engine = PredictiveTrendEngine()

    consumer.subscribe([INPUT_TOPIC])

    processed_count = 0
    alert_count = 0

    last_received = time.monotonic()

    print("\nSubscribed to:", INPUT_TOPIC)

    print("Waiting for live vehicle telemetry...\n")

    try:

        while True:

            message = consumer.poll(1.0)

            if message is None:

                if (
                    args.limit > 0
                    and time.monotonic() - last_received > 60
                ):

                    print("No new messages for 60 seconds.")
                    break

                continue

            if message.error():
                if message.error().fatal():
                    raise KafkaException(message.error())
                print(f"Kafka poll: {message.error()}", flush=True)
                continue

            last_received = time.monotonic()

            # Decode incoming telemetry

            try:

                data = json.loads(
                    message.value().decode("utf-8")
                )

                if not isinstance(data, dict):
                    raise ValueError("Invalid record")

                if not data.get("asset_id"):
                    raise ValueError("Missing asset ID")

                if not data.get("timestamp"):
                    raise ValueError("Missing timestamp")

            except (ValueError, TypeError,
                    UnicodeError, AttributeError) as error:

                print("Skipped invalid telemetry:", error)

                consumer.commit(
                    message=message,
                    asynchronous=False
                )

                continue

            vehicle_id = str(data["asset_id"])

            # Unique ID for the source Kafka record

            event_id = (
                f"{message.topic()}:"
                f"{message.partition()}:"
                f"{message.offset()}"
            )

            health_event, alert_event = analyse_telemetry(
                data, event_id, anomaly_detector, trend_engine
            )
            output_messages = [
                (PROCESSED_TOPIC, {"event_id": event_id, **health_event["telemetry"]}),
                (HEALTH_TOPIC, health_event),
            ]
            if alert_event is not None:
                output_messages.append((ALERTS_TOPIC, alert_event))

            # 10. Confirm output delivery

            publish_results(

                producer,

                output_messages,

                vehicle_id

            )

            # 11. Commit input offset after output delivery

            for offset in consumer.commit(message=message, asynchronous=False) or ():
                if offset.error:
                    raise KafkaException(offset.error)

            processed_count += 1

            if alert_event is not None:

                alert_count += 1

            # Display real-time results

            print(

                f"[{processed_count}] "

                f"{vehicle_id} | "

                f"Health: {health_event['health_score']} | "

                f"Risk: {health_event['risk_level']} | "

                f"ML: {health_event['ml_status']} | "

                f"Early Warnings: "
                f"{health_event['early_warning_count']}"

            )

            # Stop after the test record limit

            if (
                args.limit > 0
                and processed_count >= args.limit
            ):

                break

    except KeyboardInterrupt:

        print("\nProcessor stopped manually.")

    finally:

        consumer.close()

        producer.flush(10)

        print("\n" + "=" * 65)

        print("REAL-TIME PROCESSING SUMMARY")

        print("=" * 65)

        print("Processed Records:", processed_count)

        print("Alert Events Published:", alert_count)

        if args.limit > 0:

            if processed_count >= args.limit:

                print("REAL-TIME PROCESSING TEST SUCCESSFUL")

            else:

                print("REAL-TIME PROCESSING TEST INCOMPLETE")

        print("=" * 65)


if __name__ == "__main__":

    main()
