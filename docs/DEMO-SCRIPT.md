# Demo script

**Target length** 4 minutes 30 seconds. Start from the approved build with the replay paused.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:35 | Opening screen and fleet triage | “DriftGuard helps fleet operators answer which truck needs attention and what to inspect. This view is a deterministic 10-truck synthetic replay.” |
| 0:35–1:30 | Use the 11s and 23s markers. Inspect the chart and expand the coolant incident. | “The recent trend predicts the 100 °C warning before the reading crosses it. In this run the observed lead is 12 seconds. After crossing, the rule changes the health state and suggests a cooling-system inspection. The incident links to each contributing alert reading.” |
| 1:30–2:15 | Jump to the 24s stale marker. Compare TRUCK_003’s last-seen time with TRUCK_002. Rewind one frame with the left arrow. | “Health reflects the last scored reading. Freshness is separate. The feed becomes stale 16 seconds after the last reading on this replay clock, and rewinding also rewinds the evidence.” |
| 2:15–3:05 | Select TRUCK_005 and TRUCK_006. Show voltage recovery and transmission threshold evidence. | “Voltage sag was forecast 8 seconds before the threshold. The sudden transmission step triggered a threshold alert without a forecast. Across the three labeled episodes, all three were detected and two had advance warnings.” |
| 3:05–3:55 | Show the pipeline diagram and matched trace. | “Input Kafka positions become output event IDs. This trace comes from a local Kafka run.” Use the words “Recorded from Condense” only if the approved Condense capture and viewer evidence have been verified. |
| 3:55–4:30 | Close on the guide, app and access links. | “These are results on synthetic telemetry. The rules are demonstration settings, and the experimental Isolation Forest applies only to its reference truck.” |

## Submission details pending

- Final team name, member names, roles and required submission contact.
- Final demo video URL, captions and any competition-specific format or disclosure requirements.
- Approved public URL for this candidate, Condense pipeline URL, verified judge access and authorized capture.
- Written authorization naming the holders for inherited processing and application source, the model at `models/isolation_forest.joblib`, and any training assets proposed for distribution. Confirm modification, public demonstration, source redistribution and model redistribution rights separately. Repository ownership and commit authorship are available as provenance. Copyright ownership remains unverified, and there is no permissive LICENSE.
- Submitted revision. After approval and deployment, record the full 40-character SHA of the commit actually deployed and submitted, the deployment URL, and submission time. Verify the SHA against the deployment record. No judge submission has been made.
