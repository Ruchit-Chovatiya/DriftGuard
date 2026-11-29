# Condense pipeline

## Open the deployment

1. Sign in at [Condense Pipelines](https://app.condense.io/pipelines) using the account assigned to the **DriftGuard** workspace.
2. Select **DriftGuard** from the workspace menu. In **Pipelines**, open the **DriftGuard Live** transform.
3. Check **Observability** for runtime status and open **Logs** to follow the deployment's output. The connector panel uses the same Pipelines URL.

DriftGuard Live **v1.0.0** showed **Running** in the workspace on 29 November 2026. The deployment panel identifies the transform's source branch as `codex/condense-runtime`. The public repository documents the underlying streaming components and their replay equivalent.

The [narrated Condense recording](https://github.com/Ruchit-Chovatiya/DriftGuard/releases/download/judge-demo/DriftGuard-Condense-Pipeline.mp4) shows the running replica and its network activity. The [log evidence](CONDENSE-LOG-EVIDENCE.md) documents the observed event counts and matching IDs.

A judge needs the **Viewer** role in the DriftGuard workspace. The workspace operator can open the deployment. Access from a separate judge account has yet to be verified. [Condense pipeline permissions](https://docs.zeliot.in/condense/condense-app-getting-started/pipelines)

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

## Repeat the Condense verification

The [Condense runtime log capture](CONDENSE-LOG-EVIDENCE.md) shows five complete three-truck cycles, including publishing, scoring, health storage, and matching alert IDs. The capture records the download time. Direct raw and transformed topic verification and per-event wall-clock times remain unverified. The browser fixture is a separate synthetic replay.

1. Confirm an operator can run the deployment and inspect Kafka topics in an isolated workspace. Use the viewer path above for read-only inspection of the deployment and logs.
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

For the separate ten-truck evaluation, use a processor limit of 324 and pass `--extended` to both the publisher and the trace exporter.
