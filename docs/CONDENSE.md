# Pipeline access and evidence

## Implemented message path

| Stage | Default topic or service | Evidence |
| --- | --- | --- |
| Input | `driftguard_telemetry` | Raw simulator messages keyed by `asset_id` |
| Score | `python -m streaming.processor` | Flattened telemetry, rule-based health, trend analysis, explanations, recommendations and reference-only experimental ML |
| Processed | `driftguard_processed_telemetry` | One flattened record per accepted input |
| Health | `driftguard_vehicle_health` | One health snapshot per accepted input |
| Alerts | `driftguard_maintenance_alerts` | Matching input ID when a maintenance or forecast event is emitted |
| Read path | SQLite → FastAPI → dashboard | Writer consumes health and alert topics. Freshness is derived from the timestamp of the latest reading. |

The processor derives an ID from `input-topic:partition:offset` and carries it unchanged to the outputs. The raw event’s broker position supplies that input ID. A baseline shows matching processed and health outputs with no alert. An interrupted feed shows the last matched event and continued traffic from other trucks. Missing readings have no input event to correlate. The dashboard derives stale status from elapsed time.

**Verified locally.** [Sanitized local Kafka trace](local-kafka-trace.json) for the extended ten-truck evaluation records collection time in UTC, scenario version and 324 input/processed/health records plus 94 alert events. It includes matched baseline, crossing and interrupted-feed cases. The SQLite/FastAPI path returned the same health and alert totals and marked TRUCK_003 stale.

## Authorized Condense run

**Partial evidence.** An operator-provided [three-truck Condense log excerpt](CONDENSE-LOG-EVIDENCE.md) shows publish, scoring, health storage, and matching alert IDs. Direct topic verification, a timestamped capture of the three-truck run, a pipeline-specific URL, and judge viewer access remain pending. The browser fixture is labeled synthetic.

1. The workspace owner grants run access to an operator and read-only pipeline/topic access to judges. Record the exact pipeline URL, workspace/project name, and access path. Verify access in a judge or second viewer session. If direct access is unavailable, prepare a judge-approved recording and the sanitized trace.
2. Provision separate input, processed, health and alert topics for **one run**. The sample tools are for isolated topics. The local sender can create topics in a local sandbox. Use the Condense workspace’s provisioning process for its topics.
3. Inject broker settings through the authorized runtime. Set `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_SECURITY_PROTOCOL` and, for SASL, set `KAFKA_SASL_MECHANISM`, `KAFKA_USERNAME`, and `KAFKA_PASSWORD`. Set `KAFKA_INPUT_TOPIC`, `KAFKA_PROCESSED_TOPIC`, `KAFKA_HEALTH_TOPIC`, `KAFKA_ALERTS_TOPIC`, `KAFKA_CONSUMER_GROUP`, and `KAFKA_STORAGE_GROUP` to the run-specific values. Keep secrets in the workspace secret store.
4. Deploy or start the DriftGuard processor in the authorized environment. Run the following against the isolated topics after confirming the startup offsets and access.

   ```sh
   python -m streaming.processor --offset-reset earliest --limit 79
   # In a second authorized session
   python -m simulation.publish_kafka
   # After outputs finish
   python -m simulation.capture_trace --source authorized-condense --output condense-trace.json
   ```

5. Verify the trace against the actual Condense pipeline and topic viewer, including the matching IDs, counts, and dropout observation. The exporter aliases topic names and emits only sample IDs, risk, priority, elapsed time, and counts. It omits payloads, credentials, broker addresses, and workspace URLs. The source flag records an operator-supplied label. Attach independent provenance from the approved workspace and record run time, source and scenario version before using the words **Recorded from Condense**. Verify any replay fixture against the captured run separately.

**Submission handoff fields** · Condense pipeline URL · Verified viewer instructions · Run date UTC · Scenario version · Sanitized evidence file · Reviewer.

For the separate ten-truck evaluation, use a processor limit of 324 and pass `--extended` to both the publisher and the trace exporter.
