# Synthetic evaluation

The public replay shows three trucks. This separate evaluation uses all ten trucks, including voltage sag, recovery, and sudden transmission overheating.

**Scenario** `fleet-maintenance-v2` · 35 one-second frames from T+0 through T+34 · 10 trucks · 324 scored readings · 94 alert events.

| Labeled episode | Window, inclusive | Observed threshold alert | First forecast | Observed lead |
| --- | ---: | ---: | ---: | ---: |
| TRUCK_001 coolant overheating | T+23–34 s | 23 s | 11 s | 12 s |
| TRUCK_005 battery voltage sag | T+19–24 s | 19 s | 11 s | 8 s |
| TRUCK_006 abrupt transmission overheating | T+20–34 s | 20 s | None | No lead observed |

**Calculation rules**

- The scenario author specifies the vehicle, sensor and fault interval in `simulation/telemetry.py` before scoring. These labels stay separate from the alert engine.
- An episode is detected when an alert for the same vehicle and sensor has a threshold issue within its labeled interval. The run detected 3 of 3 episodes and missed 0. Forecast coverage is separate. The same vehicle and sensor must produce a forecast before the labeled onset. Two of three episodes had a forecast. Lead is labeled onset minus the first forecast second.
- The false-alert count includes any emitted maintenance alert event for the four designated clean controls, TRUCK_002, TRUCK_004, TRUCK_007 and TRUCK_008. Together they supplied 140 readings and received 0 alert events. Alerts are counted per scored event, including repeated alerts.
- Two near-threshold challenges yielded forecasts without an observed crossing by T+34. TRUCK_009 was still warming and TRUCK_010 had plateaued. The JSON report counts 16 forecast alert events for TRUCK_009 and 24 for TRUCK_010 as unconfirmed within the observation window. The 34-second replay can end before a forecast’s 60-second horizon.
- TRUCK_005 recovered to rule-based NORMAL at T+25. TRUCK_003 supplied nine readings, last seen at T+8, with zero subsequent readings through T+34. A reading becomes stale when its age exceeds 15 seconds. The first stale frame is T+24, 16 seconds after the last reading.

Reproduce the JSON report with `python -m simulation.evaluate` and regenerate the app fixture with `python -m simulation.replay --export`. Run `python -m unittest discover -s tests -v` for replay regressions and `node --test frontend/tests/incidents.test.js` for incident grouping.

One deterministic run can illustrate specific behavior. It does not establish fleet-level accuracy, real-world failure rates or manufacturer-safe operating thresholds. The ML result is experimental and available only on TRUCK_001. The local Kafka trace verifies event delivery and matching, independently of these synthetic evaluation metrics.
