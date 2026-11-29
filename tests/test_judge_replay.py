import json
import unittest

from simulation.evaluate import measure, measure_dropout
from simulation.replay import BROWSER_FIXTURE, synthetic_frames
from simulation.telemetry import SCENARIO_VERSION


class JudgeReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(BROWSER_FIXTURE.read_text(encoding="utf-8"))
        cls.frames = synthetic_frames(extended=True)
        cls.result = measure(cls.frames)

    def test_checked_in_replay_matches_deterministic_scorer(self):
        self.assertEqual(self.fixture["source"], "synthetic")
        self.assertEqual(self.fixture["scenarioVersion"], SCENARIO_VERSION)
        self.assertEqual(self.fixture["frames"], self.frames)
        readings = [event for frame in self.frames for event in frame["health"]]
        self.assertEqual({event["asset_id"] for event in readings}, {f"TRUCK_{i:03d}" for i in range(1, 11)})
        self.assertEqual(len(readings), 324)
        self.assertEqual(sum(len(frame["alerts"]) for frame in self.frames), 94)
        self.assertEqual(self.fixture["comparison"]["forecastSecond"], 11)
        self.assertEqual(self.fixture["comparison"]["crossingSecond"], 23)
        self.assertEqual(self.fixture["dropout"], measure_dropout(self.frames))
        self.assertEqual(self.fixture["dropout"]["staleSecond"], 24)

    def test_expected_synthetic_episodes_and_dropout(self):
        self.assertEqual((self.result["vehicles"], self.result["healthReadings"]), (10, 324))
        self.assertEqual(self.result["alertEvents"], 94)
        cases = [(case["detectedSecond"], case["forecastSecond"], case["leadSeconds"])
                 for case in self.result["episodes"]]
        self.assertEqual(cases, [(23, 11, 12), (19, 11, 8), (20, None, None)])
        self.assertEqual(self.result["detected"], 3)
        self.assertEqual(self.result["missed"], 0)
        self.assertEqual(self.result["baseline"]["readings"], 140)
        self.assertEqual(self.result["baseline"]["falseAlerts"], 0)
        self.assertEqual(self.result["recovery"]["risk"], "NORMAL")
        self.assertEqual(self.fixture["dropout"], self.result["dropout"])
        self.assertEqual(self.result["dropout"]["delaySeconds"], 16)

    def test_model_scope_remains_reference_only(self):
        experimental = [
            reading for frame in self.frames for reading in frame["health"]
            if reading["ml_status"] != "NOT_AVAILABLE"
        ]
        self.assertEqual(len(experimental), 35)
        self.assertEqual({reading["asset_id"] for reading in experimental}, {"TRUCK_001"})


if __name__ == "__main__":
    unittest.main()
