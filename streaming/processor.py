# =====================================================
# PROJECT: DRIFTGUARD AI
# STEP 18: Real-Time Kafka Processing Pipeline
# =====================================================

import json
import math
import time
import argparse
import os

from config.kafka_config import ALERTS_TOPIC, HEALTH_TOPIC, INPUT_TOPIC, PROCESSED_TOPIC, connection_settings

from confluent_kafka import Consumer, Producer

from ml.anomaly_detector import VehicleAnomalyDetector
from ml.health_score import calculate_vehicle_health
from ml.explainability import explain_vehicle
from ml.recommendations import generate_recommendations
from ml.trend_analysis import PredictiveTrendEngine


# =====================================================
# FLATTEN NESTED TELEMETRY
# =====================================================

def flatten_json(data, parent_key=""):

    result = {}

    for key, value in data.items():

        new_key = (
            f"{parent_key}_{key}"
            if parent_key
            else key
        )

        if isinstance(value, dict):

            result.update(
                flatten_json(value, new_key)
            )

        else:

            result[new_key] = value

    return result


# =====================================================
# FEATURE ENGINEERING
# =====================================================

def prepare_record(data):

    record = flatten_json(data)

    try:

        x = float(record["vibration_x"])
        y = float(record["vibration_y"])
        z = float(record["vibration_z"])

        magnitude = math.sqrt(
            x ** 2 + y ** 2 + z ** 2
        )

        record["vibration_magnitude"] = (
            magnitude if math.isfinite(magnitude)
            else None
        )

    except (KeyError, TypeError, ValueError, OverflowError):

        record["vibration_magnitude"] = None

    return record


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

                raise RuntimeError(
                    str(message.error())
                )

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

            # 1. Data preprocessing

            record = prepare_record(data)

            # 2. Machine learning anomaly detection

            ml_result = anomaly_detector.predict(record)

            record.update(ml_result)

            # 3. Component-wise health analysis

            health_result = calculate_vehicle_health(
                record
            )

            # 4. Explainable health analysis

            explanation_result = explain_vehicle(
                record,
                health_result
            )

            # 5. Maintenance recommendations

            recommendation_result = generate_recommendations(

                record,

                health_result,

                explanation_result

            )

            # 6. Predictive trend analysis

            trend_result = trend_engine.analyse(record)

            # 7. Prepare final health event

            health_event = {

                "event_id": event_id,

                "asset_id": vehicle_id,

                "timestamp": data["timestamp"],

                "make_model": data.get("make_model"),

                "telemetry": record,

                **ml_result,

                **health_result,

                **explanation_result,

                **recommendation_result,

                **trend_result

            }

            # 8. Prepare Kafka output messages

            output_messages = [

                (

                    PROCESSED_TOPIC,

                    {
                        "event_id": event_id,
                        **record
                    }

                ),

                (

                    HEALTH_TOPIC,

                    health_event

                )

            ]

            priority = recommendation_result[
                "recommendation_priority"
            ]

            has_alert = (

                priority != "ROUTINE"

                or trend_result["early_warning_count"] > 0

            )

            # 9. Publish maintenance alerts

            if has_alert:

                alert_priority = priority

                if (
                    trend_result["early_warning_count"] > 0
                    and priority in ["ROUTINE", "CHECK DATA"]
                ):

                    alert_priority = "HIGH"

                alert_event = {

                    "event_id": event_id,

                    "asset_id": vehicle_id,

                    "timestamp": data["timestamp"],

                    "risk_level":
                        health_result["risk_level"],

                    "health_score":
                        health_result["health_score"],

                    "priority": alert_priority,

                    "detected_issues":
                        health_result["detected_issues"],

                    "recommendations":
                        recommendation_result[
                            "maintenance_recommendations"
                        ],

                    "early_warnings":
                        trend_result["early_warnings"]

                }

                output_messages.append(

                    (ALERTS_TOPIC, alert_event)

                )

            # 10. Confirm output delivery

            publish_results(

                producer,

                output_messages,

                vehicle_id

            )

            # 11. Commit input offset after output delivery

            consumer.commit(

                message=message,

                asynchronous=False

            )

            processed_count += 1

            if has_alert:

                alert_count += 1

            # Display real-time results

            print(

                f"[{processed_count}] "

                f"{vehicle_id} | "

                f"Health: {health_result['health_score']} | "

                f"Risk: {health_result['risk_level']} | "

                f"ML: {ml_result['ml_status']} | "

                f"Early Warnings: "
                f"{trend_result['early_warning_count']}"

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
