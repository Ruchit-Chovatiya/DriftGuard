# Demo script

**Target length** 4 minutes 30 seconds. Start the recording before opening the approved build in a fresh browser tab. The replay starts automatically and holds its final readings.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:35 | Opening screen and fleet triage | “DriftGuard helps fleet operators answer which truck needs attention and what to inspect. This view is a deterministic ten-truck synthetic replay.” |
| 0:35–1:30 | Open TRUCK_001, select the cooling hotspot and point to the 11s forecast and 23s crossing in Sensor History. Open Find a garage. | “The recent trend predicts the 100 °C warning before the reading crosses it. In this run the observed lead is 12 seconds. After crossing, the rule changes the health state and suggests a cooling-system inspection. Service Finder shows fictional sample garages matched to cooling work on an OpenStreetMap street map.” |
| 1:30–2:15 | Open TRUCK_003 in the truck selector. Point to the gap after the last received reading and compare freshness with TRUCK_002. | “Health reflects the last scored reading. Freshness is separate. The feed becomes stale 16 seconds after the last reading on this replay clock. The line stops at the last recorded sample.” |
| 2:15–3:05 | Select the steady TRUCK_002. Compare its chart and evidence to TRUCK_001. | “The baseline stayed normal with no observed alerts. The replay also covers voltage sag and sudden transmission overheating.” |
| 3:05–3:55 | Show the pipeline diagram and matched trace. | “Input Kafka positions become output event IDs. The three-truck Condense logs show matching health and alert IDs. The extended evaluation ran on local Kafka.” Use the words “Recorded from Condense” only if the approved Condense capture and viewer evidence have been verified. |
| 3:55–4:30 | Close on the guide, app and access links. | “These are results on synthetic telemetry. The rules are demonstration settings, and the experimental Isolation Forest applies only to its reference truck.” |

## Submission details pending

- Final team name, member names, roles and required submission contact.
- Final demo video URL, captions and any competition-specific format or disclosure requirements.
- Condense pipeline URL, verified judge access and timestamped topic evidence.
- Written authorization naming the holders for inherited processing and application source, the model at `models/isolation_forest.joblib`, and any training assets proposed for distribution. Confirm modification, public demonstration, source redistribution and model redistribution rights separately. Repository ownership and commit authorship are available as provenance. Copyright ownership remains unverified, and there is no permissive LICENSE.
- Submitted revision. After approval and deployment, record the full 40-character SHA of the commit actually deployed and submitted, the deployment URL, and submission time. Verify the SHA against the deployment record. No judge submission has been made.
