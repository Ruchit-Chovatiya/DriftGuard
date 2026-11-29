# Judge guide

**Project** · DriftGuard AI, a fleet maintenance assistant for delivery dispatchers.

**Team** · DriftGuard · CFG-MKP8. Pratixa Jayani (leader), Kuldip Gohel, and Ruchit Chovatiya. The team leader's contact belongs in the organizer's submission form.

**Public application** · [Open the Vercel dashboard](https://driftguard-replay.vercel.app/). It automatically replays 34 seconds of synthetic readings for ten trucks. Refresh to start a new run.

**Demo video** · [Download the narrated judge walkthrough](https://github.com/Ruchit-Chovatiya/DriftGuard/releases/download/judge-demo/DriftGuard-Judge-Demo.mp4). It shows the fleet workflow, simulated sensor readings, and maintenance output in Vercel, followed by the running three-truck Condense deployment. The two recordings show separate synthetic runs.

**Condense pipeline** · Open [Condense Pipelines](https://app.condense.io/pipelines), select workspace **DriftGuard**, and open **DriftGuard Live**. Version **1.0.0** was observed running in the workspace. Sign in with the account assigned to the workspace as a Viewer. [Exact navigation, access requirements, and evidence](CONDENSE.md)

## What to check

1. Open [TRUCK_001](https://driftguard-replay.vercel.app/vehicles/TRUCK_001?system=cooling&sensor=engine_coolant_temp_c). The coolant trend produces a forecast at T+11 s, then crosses the 100 °C threshold at T+23 s with a reading of 100.4 °C. The cooling system highlight links to the evidence and recommended inspection.
2. Open [TRUCK_003](https://driftguard-replay.vercel.app/vehicles/TRUCK_003?system=cooling&sensor=engine_coolant_temp_c). The last reading arrives at T+8 s and the feed is marked stale at T+24 s. TRUCK_002 is a steady comparison.
3. Review the [coolant incident](https://driftguard-replay.vercel.app/alerts?truck=TRUCK_001), then use [Service Finder](https://driftguard-replay.vercel.app/service?truck=TRUCK_001&system=cooling). The depot is simulated. Sample garage markers are labeled.

## Evidence

- [Condense log evidence](CONDENSE-LOG-EVIDENCE.md) covers five complete three-truck cycles. It shows 395 published readings, 395 stored health records, and 120 stored alerts with matching health IDs.
- The [local Kafka trace](local-kafka-trace.json) follows input IDs into processed, health, and alert messages for the separate ten-truck run.
- The [synthetic evaluation](EVALUATION.md) documents the detected episodes, warning lead time, clean controls, and stale feed. [Architecture](../README.md#architecture) · [Setup and reproduction](REPRODUCIBILITY.md) · [Attribution and disclosures](CREDITS.md)

The public app is a synthetic replay generated with the same scoring code. The Condense log excerpt and local Kafka trace describe separate runs.
