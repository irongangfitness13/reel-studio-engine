# tests/body/test_reads.py
import math
import types
import unittest
from reel_engine import reps
from reel_engine.body import fit
from reel_engine.body.cards import get_card
from tests.body import synth

SIZE = (1080, 1920)
card = get_card("goblet-squat")

def front(**kw):
    d = synth.squat("front", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_front(d, f, r, SIZE), r

def side(**kw):
    d = synth.squat("side", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_side(d, f, r, SIZE), r

class ReadTests(unittest.TestCase):
    def test_front_ideal_reads_near_zero(self):
        per_rep, r = front()
        self.assertEqual(len(per_rep), len(r))
        k = per_rep[0]["knee_vs_toe_line"]
        self.assertAlmostEqual(k["left"]["value"], 0, delta=1.0); self.assertEqual(k["left"]["unit"], "cm")
        self.assertEqual(k["left"]["tag"], "measured")
        self.assertAlmostEqual(per_rep[0]["pelvis_drop"]["value"], 0, delta=1.0)
        self.assertAlmostEqual(per_rep[0]["lateral_shift"]["value"], 0, delta=1.0)

    def test_knee_cave_is_negative_and_sized(self):
        per_rep, _ = front(knee_cm=-3)
        for side_ in ("left", "right"):
            self.assertAlmostEqual(per_rep[1]["knee_vs_toe_line"][side_]["value"], -3, delta=0.8)
        per_rep, _ = front(knee_cm=+4)
        self.assertAlmostEqual(per_rep[1]["knee_vs_toe_line"]["left"]["value"], 4, delta=0.8)

    def test_side_reads(self):
        per_rep, _ = side(trunk_deg=40, heel_cm=2.5)
        b = per_rep[0]
        self.assertAlmostEqual(b["trunk_angle"]["value"], 40, delta=4)
        self.assertAlmostEqual(b["heel_lift"]["left"]["value"], 2.5, delta=0.8)
        self.assertGreater(b["hip_drop"]["value"], 0.3)
        self.assertEqual(b["hip_drop"]["unit"], "m")
        self.assertEqual(b["knee_travel"]["tag"], "inferred"); self.assertEqual(b["bottom_tuck"]["tag"], "inferred")
        self.assertIsNone(per_rep[0].get("knee_vs_toe_line"))

    def test_reads_carry_the_worst_sample_and_its_time(self):
        per_rep, r = front(knee_cm=-3)
        k = per_rep[1]["knee_vs_toe_line"]["left"]
        self.assertIn("worst_t", k); self.assertLessEqual(r[1]["start"], k["worst_t"]); self.assertLessEqual(k["worst_t"], r[1]["end"])
        self.assertLessEqual(abs(k["value"]), abs(k["worst"]) + 1e-9)
        self.assertIsNone(per_rep[1]["stance_half"]["worst_t"])
        s = card.summarise(per_rep)
        self.assertEqual(s["knee_vs_toe_line"]["left"]["worst_rep"], per_rep.index(max(per_rep, key=lambda row: abs(row["knee_vs_toe_line"]["left"]["worst"]))) + 1)
        self.assertIsNotNone(s["knee_vs_toe_line"]["left"]["worst_t"])

    def test_depth_reads_are_judged_in_the_hold_only(self):
        per_rep, r = side()
        for row, rep in zip(per_rep, r):
            for rid in ("hip_below_knee", "hip_drop"):
                t = row[rid]["worst_t"]
                self.assertLessEqual(rep["hold"][0], t, rid); self.assertLessEqual(t, rep["hold"][1], rid)
            t = row["knee_travel"]["worst_t"]       # a whole-rep read: anywhere in the rep
            self.assertLessEqual(rep["start"], t); self.assertLessEqual(t, rep["end"])

    def test_unsigned_and_rep_level_worst(self):
        per_rep, r = side()
        tuck = per_rep[0]["bottom_tuck"]
        if tuck["value"] is not None:
            self.assertEqual(tuck["worst"], tuck["value"]); self.assertEqual(tuck["worst_t"], r[0]["hold"][0])
        per_rep, _ = front()
        p = per_rep[0]["pronation"]["left"]
        if p["value"] is not None:
            self.assertGreaterEqual(p["worst"], p["value"] - 1e-9)

    def test_summary(self):
        per_rep, _ = front(knee_cm=-3)
        s = card.summarise(per_rep)
        self.assertAlmostEqual(s["knee_vs_toe_line"]["left"]["mean"], -3, delta=0.8)
        self.assertLessEqual(s["knee_vs_toe_line"]["left"]["worst"], s["knee_vs_toe_line"]["left"]["mean"] + 1e-9)
        self.assertEqual(s["pelvis_drop"]["tag"], "measured")
        self.assertIn("trend", s["pelvis_drop"])


def _mutated(view, change, **kw):
    """Reads for rep 0 after `change(frame)` is applied to every frame of rep 0 (standing untouched)."""
    d = synth.squat(view, **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    for i, fr in enumerate(d["frames"]):
        if r[0]["start"] - 1e-9 <= i / d["fps"] <= r[0]["end"] + 1e-9:
            change(fr)
    fn = card.reads_front if view == "front" else card.reads_side
    return fn(d, f, r, SIZE)[0]


def _shift(names, dx=0.0, dy=0.0, vis=None):
    def change(fr):
        for n in names:
            x, y, v, *z = fr[n]
            fr[n] = (x + dx, y + dy, v if vis is None else vis, *z)
    return change


class SignTests(unittest.TestCase):
    def test_side_signs_and_mirror(self):
        L, _ = side(side="left"); R_, _ = side(side="right")
        b = L[0]
        self.assertGreater(b["shin_angle"]["value"], 5)
        self.assertAlmostEqual(b["trunk_minus_shin"]["value"], b["trunk_angle"]["value"] - b["shin_angle"]["value"], delta=0.1)
        self.assertGreater(b["hip_below_knee"]["value"], 0)
        self.assertGreater(b["knee_travel"]["value"], 0)
        self.assertLess(abs(b["load_over_midfoot"]["value"]), 25)
        self.assertTrue(0 <= b["bottom_tuck"]["value"] <= 1)
        for k in ("trunk_angle", "shin_angle", "trunk_minus_shin", "hip_below_knee", "knee_travel",
                  "load_over_midfoot", "hip_drop", "bottom_tuck"):
            self.assertAlmostEqual(L[0][k]["value"], R_[0][k]["value"], delta=0.5, msg=k)

    def test_side_reads_survive_a_hidden_far_leg(self):
        # From the side the far knee, ankle and foot sit behind the near leg (visibility under 0.5 in real footage);
        # the pair lines up, so the near side alone gives the read. Per-side reads of the hidden side stay None.
        d = synth.squat("side", side="left")
        for i, fr in enumerate(d["frames"]):
            if d["start"] + i / d["fps"] < 1.5:        # the standing window keeps its feet (the fit needs them)
                continue
            for k in ("rKnee", "rAnkle", "rHeel", "rFoot"):
                x, y, _, *z = fr[k]; fr[k] = (x, y, 0.3, *z)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        hidden = card.reads_side(d, f, r, SIZE); full, _ = side(side="left")
        for k in ("shin_angle", "hip_below_knee", "knee_travel", "load_over_midfoot", "trunk_minus_shin"):
            self.assertIsNotNone(hidden[0][k]["value"], k)
            self.assertAlmostEqual(hidden[0][k]["value"], full[0][k]["value"], delta=1.0, msg=k)
        self.assertIsNone(hidden[0]["heel_lift"]["right"]["value"])
        self.assertIsNotNone(hidden[0]["heel_lift"]["left"]["value"])

    def test_side_driver_reads(self):
        base, _ = side()
        shifted, _ = side(com_cm=8)
        self.assertAlmostEqual(shifted[1]["com_over_midfoot"]["value"] - base[1]["com_over_midfoot"]["value"], 8, delta=1.5)
        self.assertAlmostEqual(base[1]["rib_tilt"]["value"], 0, delta=3)
        tipped, _ = side(rib_deg=15)
        self.assertAlmostEqual(tipped[1]["rib_tilt"]["value"], 15, delta=3)
        self.assertLess(base[1]["pelvis_tilt"]["value"], 8)
        tucked, _ = side(tuck_cm=3)
        self.assertAlmostEqual(tucked[1]["pelvis_tilt"]["value"], math.degrees(math.acos(1 - 0.03 / (0.30 * 1.78))), delta=4)
        self.assertEqual(tucked[1]["pelvis_tilt"]["tag"], "inferred")
        self.assertEqual(tucked[1]["rib_tilt"]["tag"], "measured")
        self.assertEqual(tucked[1]["com_over_midfoot"]["tag"], "measured")
        for rid in ("com_over_midfoot", "rib_tilt", "pelvis_tilt"):
            self.assertIsNotNone(tucked[1][rid]["worst_t"])

    def test_front_set_reads_and_pronation(self):
        per_rep, _ = front()
        b = per_rep[0]
        self.assertEqual(b["stance_half"]["at"], "set"); self.assertEqual(b["toe_out"]["at"], "set")
        self.assertAlmostEqual(b["stance_half"]["value"], 0.085 * 1.78, delta=0.02)
        self.assertAlmostEqual(b["toe_out"]["value"], 0, delta=3)
        for s in ("left", "right"):
            v = b["pronation"][s]["value"]
            self.assertIsNotNone(v); self.assertTrue(0 <= v <= 1); self.assertAlmostEqual(v, 0, delta=0.1)

    def test_front_sign_pins(self):
        b = _mutated("front", _shift(["lHip", "rHip"], dx=0.03))
        self.assertGreater(b["lateral_shift"]["value"], 3)     # toward image +x = subject's left
        b = _mutated("front", _shift(["lWrist", "rWrist"], dx=0.03))
        self.assertGreater(b["load_drift"]["value"], 3)
        b = _mutated("front", _shift(["lHip"], dy=0.02))
        self.assertGreater(b["pelvis_drop"]["value"], 0)       # left hip lower

    def test_only_missing_landmarks_become_none(self):
        spec = {"id": "x", "unit": "cm", "tag": "measured"}
        ctx = types.SimpleNamespace(b={}, rep={"hold": (1.0, 1.0)}, samples=lambda: [(0.5, {}), (1.0, {})])
        def bad(c, lm): raise KeyError("typo")
        with self.assertRaises(KeyError):
            card._one(spec, bad, ctx)
        def missing(c, lm): raise card.R.Missing("lWrist")
        r = card._one(spec, missing, ctx)
        self.assertEqual((r["value"], r["worst"], r["worst_t"], r["unit"], r["tag"]), (None, None, None, "cm", "measured"))
        b = _mutated("front", _shift(["lWrist"], vis=0.1))
        self.assertIsNone(b["load_drift"]["value"]); self.assertEqual(b["load_drift"]["unit"], "cm")

    def test_read_ids_match_specs(self):
        ids = lambda v: {r["id"] for r in card.VIEWS[v]["reads"]}
        self.assertEqual(set(card.FRONT_READS), ids("front"))
        self.assertEqual(set(card.SIDE_READS), ids("side"))
        self.assertLessEqual(card.SET_READS, ids("front"))
