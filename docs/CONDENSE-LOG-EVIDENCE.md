# DriftGuard Live log evidence

| Field | Evidence |
| --- | --- |
| Source | Operator-provided **DriftGuard Live → Logs** excerpt from the Condense console |
| Reviewed | 2026-11-29 |
| Run date and time | Unavailable in the excerpt. The publisher logs elapsed seconds. |
| Deployment context | Earlier Condense screenshot showed DriftGuard Live v1.0.0. The excerpt has no deployment ID or commit SHA. |
| Scenario | Three-truck, 34-second synthetic run. Exact source revision and scenario tag are unverified. |
| Console access | Operator opened the running connector from [Pipelines](https://app.condense.io/pipelines). A direct judge link and viewer permissions are unverified. |

## Topics and counts

Topic names below use aliases. The operator evidence keeps the original names.

| Evidence | Topic | Count |
| --- | --- | ---: |
| Publisher summary | `input` | 79 readings |
| Processor log | Scoring lines covering TRUCK_001, TRUCK_002, and TRUCK_003 | 79 readings |
| Writer log | `health` | 79 distinct input-derived event IDs |
| Writer log | `alerts` | 24 distinct input-derived event IDs |

All 24 alert IDs are also present in the health log. The health IDs point to a contiguous range, offsets 24411–24489 on raw partition 0. The excerpt does not show the separate processed-telemetry output topic.

## Sample cases

The health and alert ID matches are explicit in the writer logs. Truck and elapsed second are associated by aligning the publisher's per-second counts, the sequential processor log, and the contiguous raw offsets. The excerpt has no raw Kafka payloads to verify those associations directly.

| Case | Elapsed | Input-derived ID | Health | Stored alert |
| --- | ---: | --- | --- | --- |
| TRUCK_002 steady baseline | 0 s | `input:0:24412` | Normal, 100 | None observed |
| TRUCK_001 first forecast | 11 s | `input:0:24442` | Normal, one early warning | Same ID |
| TRUCK_001 first rule warning | 23 s | `input:0:24466` | Warning, 70 | Same ID |
| TRUCK_003 last scored reading | 8 s | `input:0:24437` | Normal, 100 | None observed |

The excerpt has nine consecutive TRUCK_003 readings through 8 s. Other trucks continued through 34 s. A Condense-side freshness transition is not captured in this log.

## Remaining evidence

Capture the run date and connector identity from a timestamped view, and confirm sample IDs directly in the raw, health, and alert topics. The public ten-truck replay includes these three scenario roles and remains labeled synthetic. The separate ten-truck trace remains labeled local Kafka. Direct topic verification and judge viewer access remain pending.
