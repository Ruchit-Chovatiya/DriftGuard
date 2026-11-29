# Condense runtime evidence

The **DriftGuard Live v1.0.0** transform showed **Running** in the DriftGuard workspace. Its **Logs** panel exported a record of five complete cycles of the deployment's three-truck synthetic replay. The export was downloaded on **29 November 2026 at 14:21:36 UTC**. [Sanitized capture summary](condense-runtime-observations.json) · [Viewer navigation](CONDENSE.md)

## What the logs show

| Observation | Per cycle | Across 5 cycles |
| --- | ---: | ---: |
| Raw readings published | 79 | 395 |
| Scoring log entries | 79 | 395 |
| Distinct health event IDs stored | 79 | 395 |
| Alert IDs that also appear in health storage | 24 | 120 |

Each cycle contains 35 scored readings for TRUCK_001, 35 for TRUCK_002, and nine for TRUCK_003. The publisher reports three readings per second through T+8 s, then two per second through T+34 s.

## Representative cycle

| Truck and case | Replay time | Input-derived ID | Scored health | Matching alert stored |
| --- | ---: | --- | --- | --- |
| TRUCK_002 steady baseline | 0 s | `input:0:33418` | 100, normal | No |
| TRUCK_003 last reading | 8 s | `input:0:33443` | 100, normal | No |
| TRUCK_001 coolant forecast | 11 s | `input:0:33448` | 100, normal, one early warning | Yes |
| TRUCK_001 observed coolant warning | 23 s | `input:0:33472` | 70, warning | Yes |

The health and alert logs record the corresponding event IDs explicitly. Truck and elapsed-time associations come from aligning the per-second publisher counts and scoring sequence to the contiguous IDs. The raw logs give no per-event wall-clock timestamp, raw Kafka payload, or separate processed-topic record. The stale indicator is calculated by the dashboard from elapsed time after the last reading. The ten-truck public replay and [local Kafka trace](local-kafka-trace.json) are separate runs.
