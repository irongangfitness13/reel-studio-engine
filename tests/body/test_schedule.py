import unittest
from reel_engine.body import schedule

def reps(n, start=2.0, each=3.0):
    return [{"index": i + 1, "start": start + i * each, "hold": [start + i * each + 1.4, start + i * each + 1.6],
             "end": start + (i + 1) * each} for i in range(n)]

class ScheduleTests(unittest.TestCase):
    def test_schedule_short_set_replays(self):
        s = schedule.overlay_schedule(reps(3), 3, duration=12.0)
        self.assertEqual(s["mode"], "replay"); self.assertIsNone(s["skeleton_in"])
        self.assertEqual(s["replay"], {"from": 1.5, "to": 11.5})

    def test_five_reps_still_replays(self):
        self.assertEqual(schedule.overlay_schedule(reps(5), 3, 20.0)["mode"], "replay")

    def test_six_reps_goes_live_from_rep_four(self):
        s = schedule.overlay_schedule(reps(6), 3, 20.0)
        self.assertEqual(s["mode"], "live"); self.assertEqual(s["skeleton_in"], 11.0); self.assertEqual(s["ideal_in"], 12.0)
        self.assertIsNone(s["replay"])

    def test_forced_modes_and_empty(self):
        self.assertEqual(schedule.overlay_schedule(reps(4), 3, 20.0, mode="live")["skeleton_in"], 11.0)
        self.assertEqual(schedule.overlay_schedule(reps(8), 3, 30.0, mode="replay")["mode"], "replay")
        self.assertEqual(schedule.overlay_schedule(reps(3), 3, 12.0, mode="live")["mode"], "replay")
        self.assertEqual(schedule.overlay_schedule([], 3, 5.0), {"skeleton_in": None, "ideal_in": None, "replay": None, "mode": "live"})
