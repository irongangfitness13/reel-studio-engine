# tests/body/test_reads.py
import math
import types
import unittest
from unittest import mock
from reel_engine import reps
from reel_engine.body import fit, reference
from reel_engine.body.cards import get_card
from tests.body import synth

SIZE = (1080, 1920)
card = get_card("goblet-squat")

def front(**kw):
    d = synth.squat("front", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_front(d, f, r, SIZE), r

def side(load_kg=None, **kw):
    d = synth.squat("side", **kw); f = dict(fit.estimate_fit(d, SIZE), load_kg=load_kg); r = reps.find_reps(d)
    return card.reads_side(d, f, r, SIZE), r

class ReadTests(unittest.TestCase):
    def test_load_row_only_when_there_is_a_load(self):
        d = synth.squat("side"); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        rows_bw = card.reads_side(d, dict(f, load_kg=None), r, SIZE)
        rows_ld = card.reads_side(d, dict(f, load_kg=11.3), r, SIZE)
        self.assertNotIn("load_over_midfoot", rows_bw[0])
        self.assertIn("load_over_midfoot", rows_ld[0])
        self.assertNotIn("load_over_midfoot", card.summarise(rows_bw))

    def test_front_ideal_reads_near_zero(self):
        per_rep, r = front()
        self.assertEqual(len(per_rep), len(r))
        k = per_rep[0]["knee_vs_toe_line"]
        self.assertAlmostEqual(k["left"]["value"], 0, delta=1.0); self.assertEqual(k["left"]["unit"], "cm")
        self.assertEqual(k["left"]["tag"], "measured")
        self.assertAlmostEqual(per_rep[0]["pelvis_lateral_tilt"]["value"], 0, delta=1.0)
        self.assertAlmostEqual(per_rep[0]["lateral_shift"]["value"], 0, delta=1.0)

    def test_front_driver_reads(self):
        base, _ = front()
        for rid in ("pelvis_lateral_tilt", "rib_lateral_tilt", "rib_twist", "hip_twist"):
            self.assertAlmostEqual(base[1][rid]["value"], 0, delta=2, msg=rid)
        self.assertNotIn("pelvis_drop", base[1])
        t, _ = front(twist_deg=20)
        self.assertAlmostEqual(t[1]["rib_twist"]["value"], 20, delta=3); self.assertAlmostEqual(t[1]["hip_twist"]["value"], 0, delta=3)
        h, _ = front(hip_twist_deg=20)
        self.assertAlmostEqual(h[1]["hip_twist"]["value"], 20, delta=3); self.assertAlmostEqual(h[1]["rib_twist"]["value"], -20, delta=3)
        y, _ = front(yaw_deg=18, hip_twist_deg=0)
        self.assertAlmostEqual(y[1]["hip_twist"]["value"], 0, delta=3)        # the camera's yaw cancels against standing
        self.assertEqual(t[1]["rib_twist"]["tag"], "inferred")
        self.assertEqual(t[1]["rib_lateral_tilt"]["tag"], "measured")

    def test_rib_lateral_tilt_sign_and_size(self):
        from reel_engine.body.cards import squat as gs
        c = types.SimpleNamespace(W=1000, H=1000, overlap=False)
        c.xy = lambda lm, n: (lambda q: (q[0] * c.W, q[1] * c.H))(gs.R.pt(lm, n))   # a level phone: no feet frame
        flat = {"lShoulder": (0.6, 0.30, 1.0, 0.0), "rShoulder": (0.4, 0.30, 1.0, 0.0)}
        tilt = {"lShoulder": (0.6, 0.33, 1.0, 0.0), "rShoulder": (0.4, 0.30, 1.0, 0.0)}   # left shoulder lower
        c.s = flat
        self.assertAlmostEqual(gs._rib_lateral_tilt(c, tilt), math.degrees(math.atan2(30, 200)), delta=0.01)
        self.assertAlmostEqual(gs._rib_lateral_tilt(c, flat), 0, delta=1e-9)

    def test_hip_twist_needs_both_knees_no_ankle_fallback(self):
        per_rep, _ = front(hip_twist_deg=20)
        self.assertIsNotNone(per_rep[1]["hip_twist"]["value"])
        from reel_engine.body.cards import squat as gs
        from reel_engine.body import reads as R
        c = types.SimpleNamespace(W=1000, H=1000, overlap=False)
        c.xy = lambda lm, n: (lambda q: (q[0] * c.W, q[1] * c.H))(gs.R.pt(lm, n))   # a level phone: no feet frame
        full = {"lKnee": (.6, .5, 1.0, -0.05), "rKnee": (.4, .5, 1.0, 0.05), "lAnkle": (.6, .8, 1.0, 0.0), "rAnkle": (.4, .8, 1.0, 0.0)}
        c.s = full
        self.assertAlmostEqual(gs._hip_twist(c, full), 0, delta=1e-9)
        hidden = dict(full, rKnee=(.4, .5, 0.0, 0.05))
        with self.assertRaises(R.Missing):
            gs._hip_twist(c, hidden)
        c.s = hidden
        with self.assertRaises(R.Missing):
            gs._hip_twist(c, full)

    def test_twist_reads_need_depth(self):
        from reel_engine.body.cards import squat as gs
        from reel_engine.body import reads as R
        c = types.SimpleNamespace(W=1000, H=1000, overlap=False)
        c.xy = lambda lm, n: (lambda q: (q[0] * c.W, q[1] * c.H))(gs.R.pt(lm, n))   # a level phone: no feet frame
        lm3 = {k: (x, 0.5, 1.0) for k, x in (("lShoulder", .6), ("rShoulder", .4), ("lHip", .58), ("rHip", .42),
                                             ("lKnee", .58), ("rKnee", .42), ("lAnkle", .58), ("rAnkle", .42))}
        c.s = lm3
        for fn in (gs._rib_twist, gs._hip_twist):
            with self.assertRaises(R.Missing):
                fn(c, lm3)
        for fn in (gs.FRONT_READS["rib_twist"], gs.FRONT_READS["hip_twist"]):
            self.assertIsNone(gs._number(fn, c, lm3))

    def test_hold_mean_carries_depth_only_when_every_sample_has_it(self):
        from reel_engine.body import reads as R
        rep = {"hold": (0.0, 1.0 / 15)}
        mk = lambda q: {"fps": 15, "start": 0.0, "frames": [{k: q for k in R.pose.KEEP}] * 4}
        self.assertEqual(len(R.hold_mean(mk((0.5, 0.5, 1.0, -0.2)), rep)["lHip"]), 4)
        self.assertAlmostEqual(R.hold_mean(mk((0.5, 0.5, 1.0, -0.2)), rep)["lHip"][3], -0.2)
        self.assertEqual(len(R.hold_mean(mk((0.5, 0.5, 1.0)), rep)["lHip"]), 3)
        mixed = mk((0.5, 0.5, 1.0, -0.2)); mixed["frames"][1] = {k: (0.5, 0.5, 1.0) for k in R.pose.KEEP}
        self.assertEqual(len(R.hold_mean(mixed, rep)["lHip"]), 3)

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
        self.assertEqual(s["pelvis_lateral_tilt"]["tag"], "measured")
        self.assertIn("trend", s["pelvis_lateral_tilt"])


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
    # The built-in figure's lean (8 + 38 depth): a shipped reference would change the synth's default trunk.
    @mock.patch.object(reference, "load", return_value=None)
    def test_side_signs_and_mirror(self, _load):
        L, _ = side(load_kg=11.3, side="left"); R_, _ = side(load_kg=11.3, side="right")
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
        f = dict(fit.estimate_fit(d, SIZE), load_kg=11.3); r = reps.find_reps(d)
        hidden = card.reads_side(d, f, r, SIZE); full, _ = side(load_kg=11.3, side="left")
        for k in ("shin_angle", "hip_below_knee", "knee_travel", "load_over_midfoot", "trunk_minus_shin"):
            self.assertIsNotNone(hidden[0][k]["value"], k)
            self.assertAlmostEqual(hidden[0][k]["value"], full[0][k]["value"], delta=1.0, msg=k)
        self.assertIsNone(hidden[0]["heel_lift"]["right"]["value"])
        self.assertIsNotNone(hidden[0]["heel_lift"]["left"]["value"])

    def test_side_driver_reads(self):
        base, _ = side()
        shifted, _ = side(com_cm=8)
        # whole-body centre of mass: a clean (balanced) squat reads near 0; the hips forward by 8 cm move it forward
        for k in ("value", "worst"):
            self.assertLess(abs(base[1]["com_over_midfoot"][k]), 5)
        self.assertGreater(shifted[1]["com_over_midfoot"]["value"], 4)
        self.assertGreater(shifted[1]["com_over_midfoot"]["value"], base[1]["com_over_midfoot"]["value"] + 4)
        self.assertAlmostEqual(base[1]["rib_tilt"]["value"], 0, delta=3)
        tipped, _ = side(rib_deg=15)
        self.assertAlmostEqual(tipped[1]["rib_tilt"]["value"], 15, delta=3)
        self.assertLess(base[1]["pelvis_tilt"]["value"], 8)
        tucked, _ = side(tuck_cm=3)
        # 15.6, not acos(1 - 0.03 / 0.534) = 19.3: the knob slides the hip landmark, which also shortens the thigh, so
        # the yaw correction (Ctx.yaw_cos) divides part of the tuck out
        self.assertAlmostEqual(tucked[1]["pelvis_tilt"]["value"], 15.6, delta=4)
        self.assertEqual(tucked[1]["pelvis_tilt"]["tag"], "inferred")
        self.assertEqual(tucked[1]["rib_tilt"]["tag"], "measured")
        self.assertEqual(tucked[1]["com_over_midfoot"]["tag"], "inferred")
        for rid in ("com_over_midfoot", "rib_tilt", "pelvis_tilt"):
            self.assertIsNotNone(tucked[1][rid]["worst_t"])

    def test_rib_tilt_reads_relative_to_standing(self):
        # a forward head the client stands with (the ears turned 12 deg forward about the shoulders in every frame,
        # standing included) is posture, not a squat fault: rib_tilt reads it against standing, as the front tilts do
        d = synth.squat("side"); W, H = SIZE
        a = math.radians(12)
        for fr in d["frames"]:
            sx = (fr["lShoulder"][0] + fr["rShoulder"][0]) / 2 * W; sy = (fr["lShoulder"][1] + fr["rShoulder"][1]) / 2 * H
            for k in ("lEar", "rEar"):
                x, y, *rest = fr[k]; dx, dy = x * W - sx, y * H - sy
                fr[k] = ((sx + dx * math.cos(a) - dy * math.sin(a)) / W, (sy + dx * math.sin(a) + dy * math.cos(a)) / H, *rest)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        head = card.reads_side(d, f, r, SIZE)
        base, _ = side()
        for i in range(1, len(head)):
            self.assertAlmostEqual(head[i]["rib_tilt"]["value"], base[i]["rib_tilt"]["value"], delta=0.5)
            self.assertLess(abs(head[i]["rib_tilt"]["worst"]), 3)

    def test_pelvis_tilt_corrects_for_camera_yaw(self):
        # a three-quarter camera foreshortens the bent trunk; the thigh's shrink at the bottom gives the yaw back.
        # The yaw-only contract runs with the synth's pitch at 0 (the read does not model camera pitch); with the
        # default 3 deg pitch the same squats read 7-10 deg at yaw 15-35, so that bound is the honest 12.
        from unittest import mock
        for yaw in (0, 15, 25, 35):
            with mock.patch.object(synth, "PITCH", 0.0):
                clean, _ = side(yaw_deg=yaw)
            pitched, _ = side(yaw_deg=yaw)
            for rep in clean:
                self.assertLess(rep["pelvis_tilt"]["worst"], 5, msg=f"yaw {yaw}")
            for rep in pitched:
                self.assertLess(rep["pelvis_tilt"]["worst"], 12, msg=f"yaw {yaw}, pitch on")
        straight, _ = side(tuck_cm=3)
        turned, _ = side(tuck_cm=3, yaw_deg=25)
        self.assertGreater(straight[1]["pelvis_tilt"]["value"], 10)
        self.assertAlmostEqual(turned[1]["pelvis_tilt"]["value"], straight[1]["pelvis_tilt"]["value"], delta=3)
        self.assertEqual(turned[1]["pelvis_tilt"]["unit"], "deg"); self.assertEqual(turned[1]["pelvis_tilt"]["tag"], "inferred")

    def test_heel_lift_is_judged_in_the_hold(self):
        # a heel landmark jump as the body stands up (outside the hold) does not become the rep's worst
        d = synth.squat("side"); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        h0, h1 = r[0]["hold"]
        spike_t = None
        for i, fr in enumerate(d["frames"]):
            t = i / d["fps"]
            if r[0]["start"] < t < r[0]["end"] and not h0 - 0.2 <= t <= h1 + 0.2:
                for n in ("lHeel", "rHeel"):
                    x, y, v, *z = fr[n]; fr[n] = (x, y - 0.03, v, *z)      # 0.03 x 1920 px ~ 9.7 cm up
                spike_t = t
        self.assertIsNotNone(spike_t)
        heel = card.reads_side(d, f, r, SIZE)[0]["heel_lift"]
        self.assertLess(abs(heel["left"]["worst"]), 1)                 # the near foot; the far heel is not read
        self.assertTrue(h0 <= heel["left"]["worst_t"] <= h1)

    def test_side_heel_lift_ignores_a_toe_that_sinks_at_the_bottom(self):
        # Josh's tripod side clip: the foot index sinks about 2.5 cm in the image at the bottom of every rep.
        # The side heel is read against its standing position, so that toe must not show up as heel lift.
        from tests.body import degrade
        d = synth.squat("side"); r = reps.find_reps(d)
        d = degrade.sink_toes(d, [x["hold"] for x in r], 2.5, 600, SIZE)
        f = fit.estimate_fit(d, SIZE)
        per_rep = card.reads_side(d, f, r, SIZE)
        self.assertEqual(len(per_rep), len(r))
        for i, b in enumerate(per_rep):
            for s in ("left",):
                v = b["heel_lift"][s]["value"]
                self.assertIsNotNone(v, msg=(i, s))
                self.assertLess(abs(v), 0.5, msg=(i, s))
            self.assertIsNone(b["heel_lift"]["right"]["value"], msg=i)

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
        self.assertGreater(b["pelvis_lateral_tilt"]["value"], 0)       # left hip lower

    def test_only_missing_landmarks_become_none(self):
        spec = {"id": "x", "unit": "cm", "tag": "measured"}
        ctx = types.SimpleNamespace(b={}, rep={"start": 0.5, "end": 1.0, "hold": (1.0, 1.0)}, samples=lambda: [(0.5, {}), (1.0, {})])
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


class ForwardWorstTests(unittest.TestCase):
    """com_over_midfoot's worst is its most forward sample, not the one furthest from 0."""
    def test_per_rep_worst_is_the_most_forward_sample(self):
        vals = {"hold": -1.0, "a": -6.0, "b": 3.0, "c": 0.5}
        c = types.SimpleNamespace(b="hold", rep={"start": 0.5, "end": 1.5, "hold": (1.0, 2.0)},
                                  samples=lambda: [(0.5, "a"), (1.0, "b"), (1.5, "c")])
        spec = {"id": "com_over_midfoot", "unit": "cm", "tag": "inferred"}
        out = card._one(spec, lambda c, lm: vals[lm], c)
        self.assertEqual(out["worst"], 3.0); self.assertEqual(out["worst_t"], 1.0)

    def test_per_rep_worst_is_a_running_mean_not_one_sample(self):
        # 30 fps samples over a 1.5 s rep; rib_tilt 4 deg throughout
        ts = [round(k / 30, 6) for k in range(46)]
        c = types.SimpleNamespace(b="hold", rep={"start": 0.0, "end": 1.5, "hold": (0.6, 0.9)}, samples=lambda: [(t, t) for t in ts])
        spec = {"id": "rib_tilt", "unit": "deg", "tag": "measured"}
        spike = card._one(spec, lambda c, lm: 4.0 if lm == "hold" else (15.0 if lm == 0.0 else 4.0), c)
        self.assertLess(spike["worst"], 7)            # the one-sample 15 deg spike at the first frame: (15 + 3 x 4) / 4
        self.assertGreaterEqual(spike["worst"], 4)
        held = card._one(spec, lambda c, lm: 4.0 if lm == "hold" else (12.0 if lm != "hold" and 0.5 <= lm <= 1.0 else 4.0), c)
        self.assertAlmostEqual(held["worst"], 12.0, places=3)    # a 0.5 s excursion keeps its full size
        self.assertTrue(0.5 <= held["worst_t"] <= 1.0)

    def test_worst_skips_the_rep_edges(self):
        # a client standing at the rep's start and end (the first and last 0.05 s read 20) is not the rep's worst:
        # the first and last SMOOTH_S / 2 are not searched, so the one-sided window there never wins
        ts = [round(k / 30, 6) for k in range(46)]
        c = types.SimpleNamespace(b="hold", rep={"start": 0.0, "end": 1.5, "hold": (0.6, 0.9)}, samples=lambda: [(t, t) for t in ts])
        for rid in ("rib_tilt", "pelvis_lateral_tilt", "trunk_angle"):
            out = card._one({"id": rid, "unit": "deg", "tag": "measured"},
                            lambda c, lm: 5.0 if lm == "hold" else (20.0 if lm <= 0.05 or lm >= 1.45 else 5.0), c)
            self.assertTrue(card.SMOOTH_S / 2 - 1e-6 <= out["worst_t"] <= 1.5 - card.SMOOTH_S / 2 + 1e-6, rid)
            self.assertLess(out["worst"], 12.5, rid)

    def test_forward_worst_reads_keep_the_backward_extreme_too(self):
        # 30 fps over a 1.5 s rep: the ribs tip 10 deg forward around 0.4 s and flare 14 deg back at the bottom
        ts = [round(k / 30, 6) for k in range(46)]
        rep_start, rep_end = 0.0, 1.5
        c = types.SimpleNamespace(b="hold", rep={"start": rep_start, "end": rep_end, "hold": (0.7, 1.0)},
                                  samples=lambda: [(t, t) for t in ts])
        rib = lambda c, lm: -14.0 if lm == "hold" else (10.0 if 0.25 <= lm <= 0.55 else (-14.0 if 0.65 <= lm <= 1.05 else 0.0))
        row = card._one({"id": "rib_tilt", "unit": "deg", "tag": "measured"}, rib, c)
        self.assertAlmostEqual(row["worst"], 10.0, delta=1.5)
        self.assertAlmostEqual(row["worst_back"], -14.0, delta=1.5)
        for key in ("worst_t", "worst_back_t"):
            self.assertTrue(rep_start < row[key] < rep_end, key)
        self.assertTrue(0.25 <= row["worst_t"] <= 0.55); self.assertTrue(0.65 <= row["worst_back_t"] <= 1.05)
        knee = card._one({"id": "knee_vs_toe_line", "unit": "cm", "tag": "measured"}, lambda c, lm, s: 1.0, c, "left")
        self.assertNotIn("worst_back", knee); self.assertNotIn("worst_back_t", knee)
        # the hold mean wins when it is lower than every smoothed sample
        low = card._one({"id": "rib_tilt", "unit": "deg", "tag": "measured"},
                        lambda c, lm: -20.0 if lm == "hold" else rib(c, lm), c)
        self.assertEqual((low["worst_back"], low["worst_back_t"]), (-20.0, 0.7))
        # a read that is never seen has no backward extreme either
        none = card._one({"id": "rib_tilt", "unit": "deg", "tag": "measured"}, lambda c, lm: None, c)
        self.assertEqual((none["worst_back"], none["worst_back_t"]), (None, None))

    def test_backward_extreme_on_a_synth_set(self):
        flared, r = side(rib_deg=-14)
        for i, row in enumerate(flared[1:], 1):
            self.assertAlmostEqual(row["rib_tilt"]["worst_back"], -14.0, delta=3)
            self.assertTrue(r[i]["start"] < row["rib_tilt"]["worst_back_t"] < r[i]["end"])
            self.assertIn("worst_back", row["com_over_midfoot"])
            self.assertNotIn("worst_back", row["pelvis_tilt"])
        knees, _ = front(knee_cm=-4)
        self.assertNotIn("worst_back", knees[0]["knee_vs_toe_line"]["left"])

    def test_summary_carries_the_lowest_backward_extreme(self):
        row = lambda w, b: {"rib_tilt": {"value": w, "worst": w, "worst_t": 1.0, "worst_back": b, "worst_back_t": 2.0,
                                         "unit": "deg", "tag": "measured"},
                            "pelvis_tilt": {"value": 1.0, "worst": 1.0, "worst_t": 1.0, "unit": "deg", "tag": "inferred"}}
        s = card.summarise([row(5.0, -3.0), row(8.0, -12.0), row(2.0, None)])
        self.assertEqual((s["rib_tilt"]["worst_back"], s["rib_tilt"]["worst_back_t"], s["rib_tilt"]["worst_back_rep"]),
                         (-12.0, 2.0, 2))
        self.assertEqual(s["rib_tilt"]["worst"], 8.0)
        self.assertNotIn("worst_back", s["pelvis_tilt"])
        empty = card.summarise([row(5.0, None)])["rib_tilt"]
        self.assertEqual((empty["worst_back"], empty["worst_back_t"], empty["worst_back_rep"]), (None, None, None))

    def test_summary_worst_rep_is_the_most_forward(self):
        row = lambda w: {"com_over_midfoot": {"value": w, "worst": w, "worst_t": 1.0, "unit": "cm", "tag": "inferred"}}
        s = card.summarise([row(-6.0), row(3.0)])["com_over_midfoot"]
        self.assertEqual(s["worst"], 3.0); self.assertEqual(s["worst_rep"], 2)
        self.assertIn("com_over_midfoot", card.FORWARD_WORST)


from tests.body import degrade
from reel_engine.body import footage, frame

CM_READS = {"knee_vs_toe_line", "lateral_shift", "load_drift", "com_over_midfoot", "hip_below_knee",
            "load_over_midfoot", "heel_lift", "knee_travel"}
DEG_READS = {"pelvis_lateral_tilt", "rib_lateral_tilt", "rib_twist", "hip_twist", "toe_out", "rib_tilt",
             "pelvis_tilt", "trunk_angle", "shin_angle", "trunk_minus_shin"}

def _close(tc, clean, deg, rid, key="value"):
    tol = 1.0 if rid in CM_READS | DEG_READS else (0.01 if rid in ("hip_drop", "stance_half") else 0.1)
    a, b = clean[rid], deg[rid]
    for side in (("left", "right") if "left" in a else (None,)):
        x, y = (a[side][key], b[side][key]) if side else (a[key], b[key])
        if x is None or y is None:
            tc.assertEqual(x, y, msg=f"{rid} {side} {key}")
        else:
            tc.assertAlmostEqual(x, y, delta=tol, msg=f"{rid} {side} {key}")

class FeetFrameReadTests(unittest.TestCase):
    def run_pair(self, view, transform):
        d = synth.squat(view, knee_cm=3 if view == "front" else 0, trunk_deg=40 if view == "side" else None, heel_cm=1.0)
        def reads_of(data):
            f = fit.estimate_fit(data, SIZE); r = reps.find_reps(data)
            return (card.reads_front if view == "front" else card.reads_side)(data, f, r, SIZE)
        return reads_of(d)[2], reads_of(transform(d))[2]

    def check_all(self, view, transform):
        a, b = self.run_pair(view, transform)
        for rid in a:
            _close(self, a, b, rid); _close(self, a, b, rid, "worst")

    def test_roll_8_front_within_tolerance(self):           # side view roll is not corrected (amended 2026-12-13): no side case
        self.check_all("front", lambda d: degrade.roll(d, 8.0, SIZE))

    def test_roll_corrects_in_landscape_too(self):
        size = (1920, 1080)
        d = synth.squat("front", knee_cm=3, size=size, px_per_m=400)
        f = fit.estimate_fit(d, size); r = reps.find_reps(d); a = card.reads_front(d, f, r, size)[2]
        e = degrade.roll(d, 8.0, size); g2 = fit.estimate_fit(e, size); b = card.reads_front(e, g2, reps.find_reps(e), size)[2]
        for rid in a:
            _close(self, a, b, rid)

    def test_zoom_and_drift_within_tolerance(self):     # side view is not corrected (amended 2026-12-13): no side case
        self.check_all("front", lambda d: degrade.zoom(d, 0.85, 1.2, SIZE))
        self.check_all("front", lambda d: degrade.drift(d, 0.03, -0.03))

    def test_side_drift_drops_the_standing_relative_reads_and_keeps_the_angles(self):
        d = synth.squat("side", heel_cm=2.0); s = degrade.drift(d, 0.0, 0.03)
        f = fit.estimate_fit(s, SIZE); r = reps.find_reps(s)
        per = card.reads_side(s, f, r, SIZE)
        for row in per:
            self.assertIsNone(row["hip_drop"]["value"]); self.assertIsNone(row["hip_drop"]["worst"])
            for side in ("left", "right"):
                self.assertIsNone(row["heel_lift"][side]["value"])
            self.assertIsNotNone(row["trunk_angle"]["value"]); self.assertIsNotNone(row["rib_tilt"]["value"])
        clean = card.reads_side(d, fit.estimate_fit(d, SIZE), reps.find_reps(d), SIZE)
        self.assertIsNotNone(clean[1]["hip_drop"]["value"])      # the same set with no drift keeps them

    def test_a_moved_side_set_still_suggests_and_plans_a_lesson(self):
        import json, tempfile
        from pathlib import Path
        from reel_engine.body import review, lesson
        s = degrade.drift(synth.squat("side", heel_cm=2.0), 0.0, 0.03)
        tmp = Path(tempfile.mkdtemp()); clip = tmp / "side.mov"; clip.write_bytes(b"")
        review.run_review([clip], "goblet-squat", "side", tmp / "s", pose_source=lambda p: s, log=lambda *a: None)
        rv = json.loads((tmp / "s" / "side.review.json").read_text())
        self.assertTrue(any("hip drop and heel lift reads are dropped" in w for w in rv["warnings"]), rv["warnings"])
        self.assertTrue(all(row["hip_drop"]["value"] is None for row in rv["reads"]["per_rep"]))
        self.assertIn("pattern", rv["suggestion"])
        fitd = {"height_m": 1.78, "weight_kg": None, "height_typed": False, "px_per_m": {"goblet-side": 600}}
        p = lesson.build(rv, fitd, "side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertIn("freezes", p)

    def test_side_hip_drop_and_heel_lift_read_against_standing(self):
        d = synth.squat("side", heel_cm=2.0)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        per = card.reads_side(d, f, r, SIZE)
        self.assertAlmostEqual(per[1]["heel_lift"]["left"]["value"], 2.0, delta=0.6)
        self.assertGreater(per[1]["hip_drop"]["value"], 0.3)      # metres; the synth squats well past a foot

    def test_side_heel_lift_reads_the_near_foot_only(self):
        d = synth.squat("side", heel_cm=2.0)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        per = card.reads_side(d, f, r, SIZE)
        for row in per:
            self.assertAlmostEqual(row["heel_lift"]["left"]["value"], 2.0, delta=0.6)
            self.assertIsNone(row["heel_lift"]["right"]["value"]); self.assertIsNone(row["heel_lift"]["right"]["worst"])
        d = synth.squat("side", heel_cm=2.0, side="right")
        per = card.reads_side(d, fit.estimate_fit(d, SIZE), reps.find_reps(d), SIZE)
        self.assertIsNone(per[1]["heel_lift"]["left"]["value"])
        self.assertAlmostEqual(per[1]["heel_lift"]["right"]["value"], 2.0, delta=0.6)

    def test_a_wobbling_far_heel_does_not_reach_the_read(self):
        d = synth.squat("side", heel_cm=1.0)
        w = degrade.wobble(d, ("rHeel",), 3.0, 3, 600, SIZE)          # the far heel jumps up to 3 cm per frame
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        a, b = card.reads_side(d, f, r, SIZE), card.reads_side(w, f, r, SIZE)
        for x, y in zip(a, b):
            self.assertIsNone(y["heel_lift"]["right"]["value"])
            self.assertAlmostEqual(x["heel_lift"]["left"]["value"], y["heel_lift"]["left"]["value"], delta=0.3)
        s = card.summarise(b)
        self.assertIsNone(s["heel_lift"]["right"]["mean"]); self.assertIsNone(s["heel_lift"]["right"]["worst"])

    def test_clean_synth_reads_unchanged_by_the_frame(self):
        per, _ = side(heel_cm=2.0)
        self.assertAlmostEqual(per[1]["heel_lift"]["left"]["value"], 2.0, delta=0.6)
        per, _ = front(knee_cm=4)
        self.assertAlmostEqual(per[1]["knee_vs_toe_line"]["left"]["value"], 4.0, delta=1.0)

    def test_hip_drop_falls_back_to_the_hips_when_the_feet_are_cropped(self):
        d = synth.squat("side"); e = degrade.crop_feet(d, 0.84)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        a, b = card.reads_side(d, f, r, SIZE), card.reads_side(e, f, r, SIZE)
        for x, y in zip(a, b):
            self.assertIsNotNone(y["hip_drop"]["value"])
            self.assertAlmostEqual(x["hip_drop"]["value"], y["hip_drop"]["value"], delta=0.01)

    def test_side_heel_lift_needs_a_standing_feet_reference(self):
        # the feet cropped off, but the heels still detected (the real feet-cut side clip shows a heel now and then)
        d = synth.squat("side"); e = degrade.crop_feet(d, 0.84)
        for src, out in zip(d["frames"], e["frames"]):
            if src and out:
                for name in ("lHeel", "rHeel"):
                    out[name] = src[name]
        f = fit.estimate_fit(e, SIZE); r = reps.find_reps(e)
        self.assertNotEqual(f["scale_from"], "feet")
        for row in card.reads_side(e, f, r, SIZE):
            for side in ("left", "right"):
                self.assertIsNone(row["heel_lift"][side]["value"], side)

    def test_a_read_lost_in_half_the_frames_is_dropped(self):
        d = degrade.lose(synth.squat("front", knee_cm=3), degrade.LEGS, 0.5, seed=7)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        per = card.reads_front(d, f, r, SIZE)
        self.assertTrue(all(row["knee_vs_toe_line"]["left"]["value"] is None for row in per))
        self.assertTrue(all(row["knee_vs_toe_line"]["left"]["worst"] is None for row in per))
        self.assertTrue(all(row["rib_lateral_tilt"]["value"] is not None for row in per))   # shoulders were seen

    def test_a_read_lost_in_a_tenth_of_the_frames_survives(self):
        d = degrade.lose(synth.squat("front", knee_cm=3), degrade.LEGS, 0.10, seed=7)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        per = card.reads_front(d, f, r, SIZE)
        self.assertTrue(all(row["knee_vs_toe_line"]["left"]["value"] is not None for row in per))

    def test_a_read_none_on_every_rep_scores_nothing_and_raises_nothing(self):
        from reel_engine.body import suggest
        d = degrade.lose(synth.squat("front", knee_cm=3), degrade.LEGS, 0.5, seed=7)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        summary = card.summarise(card.reads_front(d, f, r, SIZE))
        self.assertIsNone(summary["knee_vs_toe_line"]["left"]["worst"])
        ranked = dict(suggest.rank(card, summary))          # suggest.rank gives (pattern, score) pairs, highest first
        self.assertEqual(ranked["Knees caving"], 0.0); self.assertEqual(ranked["Knees shoved out"], 0.0)

    def test_hold_mean_skips_unseen_samples(self):
        from reel_engine.body import reads as R
        d = synth.squat("front"); r = reps.find_reps(d)[0]
        lost = degrade.lose(d, ("lKnee",), 0.5, seed=2)
        b = R.hold_mean(lost, r)
        self.assertNotIn("lKnee", b)
        half = degrade.lose(d, ("lKnee",), 0.2, seed=2)
        self.assertGreater(R.hold_mean(half, r)["lKnee"][2], 0.9)
