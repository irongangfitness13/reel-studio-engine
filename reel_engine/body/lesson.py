"""The lesson: a 45 to 60 s client video built from one review.

Every lesson plays 6 to 8 reps: the clean reps at full speed with no overlay, a speed block of 3 reps with the
overlay, then the worst rep (and, with 6 or more reps, a second one) at half speed with freezes. Each freeze holds
3 s under one coach line in US units; the video opens on a 2 s title freeze and ends on an 8 s verdict freeze
(headline, cost, two cues), 11 s when the review names a near-tie second pattern (suggestion["also"]) and the
verdict adds its `also` line. build and the helpers above it are pure: a review, a fit and options in, a plan and
its reel spec out. The two stages of `reel-engine lesson` read and write the session folder at their edges:

  plan_stage     <stem>.review.json + .pose.json + fit.json -> <stem>.lesson.json (and the person masks for the dim)
  compose_stage  the plan + the page's <stem>_lesson_overlay.zip -> <stem>.lesson.mp4, <stem>.lesson.spec.json and
                 <stem>_lesson_skeleton.zip
"""
import copy
import hashlib
import json
import math
import shutil
import zipfile
from pathlib import Path

from .. import pose as pose_mod
from . import masks, units
from .cards import get_card

TITLE_S, FREEZE_S, VERDICT_S = 2, 3, 8
ALSO_S = 3                  # the verdict holds this much longer when it names a second pattern
PAD_S = 0.4                 # each stretch starts this long before its rep and ends this long after
MIN_GAP_S = 0.5             # two freezes keep at least this far apart in source time
SLOW_SPEED = 0.5
LINE_Y, LINE_Y_ABOVE, HEAD_LEAD_S = 0.12, 0.30, 0.10
HEAD = ("lEar", "rEar", "lShoulder", "rShoulder")
FREEZE_MAX_H = 0.20     # a freeze box shrinks to fit this share of the frame
TUCK_THRESHOLD = 0.5        # bottom_tuck (0..1) when the card has no threshold for it
MIN_TOTAL_S = 43.5          # 45 s with the 1.5 s end card: a shorter one-slow-rep lesson gets a second slow rep
MAX_S = 60                  # a lesson longer than this with the end card is planned with a warning (ENDCARD_S)
ENDCARD_S = 1.5


def verdict_s(plan_or_verdict):
    """The verdict freeze's length: VERDICT_S, plus ALSO_S when the verdict names a second pattern. Takes a plan
    (or any dict with a "verdict") or the verdict itself; no verdict counts as none."""
    v = plan_or_verdict.get("verdict", plan_or_verdict) if plan_or_verdict else None
    return VERDICT_S + (ALSO_S if v and v.get("also") else 0)


def rep_plan(n, slow=None):
    """Which 0-based reps play where. "worst" in `slow` is resolved by the caller (see _slow_reps)."""
    if n < 2:
        raise ValueError(f"a lesson needs at least 2 reps, found {n}")
    clean = [0, 1] if n <= 5 else [0, 1, 2]
    speed = [(len(clean) + k) % n for k in range(3)]
    count = slow if slow in (1, 2) else (2 if n >= 6 else 1)
    return {"clean": clean, "speed": speed, "slow": ["worst"] + ([n - 1] if count == 2 else [])}


def _slow_reps(plan, worst, n):
    """The slow reps as 0-based indices: "worst" is the worst rep; the second is n - 1, or n - 2 when the worst
    is the last rep."""
    out = [worst]
    if len(plan["slow"]) > 1:
        out.append(n - 2 if worst == n - 1 else n - 1)
    return out


def _rows(r):
    """(side, read) pairs: one per side for a per-side read, else one with side None."""
    return [("left", r["left"]), ("right", r["right"])] if "left" in r else [(None, r)]


def _size(card, rid, worst, pattern=None):
    """How far a worst is from fine: the signed value for directional and 0..1 reads, else |worst|; |worst| for a
    read the pattern judges in its own direction (PATTERN_SIGN), whose fault way _fault_way has already checked."""
    if (pattern, rid) in card.PATTERN_SIGN:
        return abs(worst)
    return worst if rid in card.FORWARD_WORST | card.UNSIGNED else abs(worst)


def _worst_key(card, rid, pattern):
    """The per-rep key holding the extreme the pattern judges read `rid` by: "worst", or the pattern's own
    (WORST_KEY_OF, e.g. "worst_back" for "Rib cage flares back"); its time is the key + "_t"."""
    return card.WORST_KEY_OF.get((pattern, rid), "worst")


def worst_rep(review):
    """The 0-based rep with the largest worst of the headline pattern's primary read (the pattern's own extreme,
    _worst_key), among the worsts that point its fault way (_fault_way, as pick_freezes judges them); the last rep
    when the pattern is Ideal or no worst qualifies."""
    card = get_card(review["exercise"])
    per_rep = review["reads"]["per_rep"]
    pattern = review["suggestion"]["pattern"]
    evidence = card.EVIDENCE.get(pattern) or []
    best, best_i = None, len(per_rep) - 1
    key = _worst_key(card, evidence[0], pattern) if evidence else "worst"
    for i, row in enumerate(per_rep):
        r = row.get(evidence[0]) if evidence else None
        for _, x in _rows(r) if r else []:
            if x.get(key) is None or not _fault_way(card, evidence[0], pattern, x[key]):
                continue
            v = _size(card, evidence[0], x[key], pattern)
            if best is None or v > best:
                best, best_i = v, i
    return best_i


def _thresholds(card, review):
    th = {**card.THRESHOLDS, **review.get("thresholds", {})}
    th.setdefault("bottom_tuck", TUCK_THRESHOLD)
    return th


def _greedy(ranked, n):
    n = max(0, n)
    chosen = []
    for c in ranked:
        if len(chosen) == n:
            break
        if all(abs(c["t"] - k["t"]) >= MIN_GAP_S for k in chosen):
            chosen.append(c)
    return chosen


def _fault_way(card, rid, pattern, w):
    """True when worst `w` points the way read `rid` faults: the headline pattern's own direction for the read
    first (PATTERN_SIGN: the knee line under a knee headline, rib_tilt backward under "Rib cage flares back"),
    else one-way reads (FAULT_SIGN) in their sign only, any other read either way."""
    sign = card.PATTERN_SIGN.get((pattern, rid), card.FAULT_SIGN.get(rid))
    return sign is None or w * sign > 0


def pick_freezes(review, slow_reps, n=2):
    """Up to n freezes in the slow reps (0-based `slow_reps`), freeze 1 first. A candidate is a read with a freeze
    line and a threshold whose worst in a slow rep points its fault way and passes the threshold (per side for
    per-side reads). A read the headline pattern judges by its own extreme and band reads that extreme
    (_worst_key) against that band (PATTERN_THRESHOLDS). The headline's primary read, when it qualifies, is
    freeze 1; the rest rank by |worst| / threshold, two freezes at least 0.5 s apart. A read not in FREEZE_ALONE,
    other than the primary read, never freezes alone. "value" is the magnitude: the line carries the direction.
    "rep" is 1-based, as in stretches."""
    card = get_card(review["exercise"])
    pattern = review["suggestion"]["pattern"]
    evidence = card.EVIDENCE.get(pattern) or []
    primary = evidence[0] if evidence else None
    th = _thresholds(card, review)
    n = max(0, n)
    cands = []
    for i in slow_reps:
        for rid, r in review["reads"]["per_rep"][i].items():
            line = card.freeze_line(rid, pattern)
            if line is None or rid not in th:
                continue
            key = _worst_key(card, rid, pattern)
            band = card.PATTERN_THRESHOLDS.get((pattern, rid), th[rid])
            for side, x in _rows(r):
                w = x.get(key)
                if w is None or x.get(key + "_t") is None or abs(w) <= band or not _fault_way(card, rid, pattern, w):
                    continue
                seg = card.SEGMENT_OF[rid]
                cands.append({"rep": i + 1, "t": x[key + "_t"], "read": rid, "side": side, "value": abs(w),
                              "unit": x["unit"], "text": units.fill(line, abs(w), x["unit"]),
                              "segments": [seg.format(side=side) if side else seg], "_rank": abs(w) / band})
    ranked = sorted(cands, key=lambda c: -c["_rank"])
    first = [c for c in ranked if c["read"] == primary][:1]
    ranked = first + [c for c in ranked if c not in first]
    chosen = _greedy(ranked, n)
    if len(chosen) == 1 and chosen[0]["read"] not in card.FREEZE_ALONE | {primary}:
        chosen = _greedy([c for c in ranked if c["read"] in card.FREEZE_ALONE], n)
    for c in chosen:
        del c["_rank"]
    return chosen


def stretches(review, plan_ids, worst, freezes=()):
    """The stretches in play order. `plan_ids` is rep_plan's output, `worst` the 0-based worst rep; a slow
    stretch glows the segments of the freezes in its rep."""
    reps, dur = review["reps"], review["duration"]
    out = []
    for kind, ids in (("clean", plan_ids["clean"]), ("speed", plan_ids["speed"]),
                      ("slow", _slow_reps(plan_ids, worst, len(reps)))):
        for i in ids:
            slow = kind == "slow"
            glow = sorted({g for f in freezes if f["rep"] == i + 1 for g in f["segments"]}) if slow else []
            out.append({"kind": kind, "rep": i + 1, "in": round(max(0.0, reps[i]["start"] - PAD_S), 3),
                        "out": round(min(dur, reps[i]["end"] + PAD_S), 3), "speed": SLOW_SPEED if slow else 1.0,
                        "fps": 60 if slow else 30, "overlay": kind != "clean", "glow": glow})
    return out


def _length(stretches, freezes, j, vs=VERDICT_S):
    s = stretches[j]
    extra = FREEZE_S * sum(1 for f in freezes if f["stretch"] == j)
    extra += (TITLE_S if j == 0 else 0) + (vs if j == len(stretches) - 1 else 0)
    return (s["out"] - s["in"]) / s["speed"] + extra


def out_time(stretches, freezes, i, t, vs=VERDICT_S):
    """Output seconds of source time t in stretch i: the earlier stretches' output lengths (freezes, the title
    and the verdict included; `vs` is verdict_s of the plan), then t's place in stretch i, plus the freezes in
    stretch i before t."""
    s = stretches[i]
    base = sum(_length(stretches, freezes, j, vs) for j in range(i))
    base += (t - s["in"]) / s["speed"] + (TITLE_S if i == 0 else 0)
    return base + FREEZE_S * sum(1 for f in freezes if f["stretch"] == i and f["t"] < t)


def total(plan):
    """The output length in seconds before the end card."""
    st, vs = plan["stretches"], verdict_s(plan)
    return sum(_length(st, plan["freezes"], j, vs) for j in range(len(st)))


def _line_y(pose, t, above=False):
    """Normalised y (the block's centre) of a freeze line: on the head and shoulders at t - 0.10 (clamped to
    0.06..0.45; 0.12 with no pose), or with `above` clear of them, 0.11 higher (clamped to 0.20..0.60, under the logo;
    0.30 with no pose). A trunk read goes above, so its box does not cover the fault it names; the bottom fifth of the
    frame is left alone, as a reels app's caption covers it."""
    lm = pose_mod.at(pose, t - HEAD_LEAD_S) if pose else None
    ys = [lm[k][1] for k in HEAD if lm and k in lm]
    if above:
        return round(min(0.60, max(0.20, min(ys) - 0.11)), 4) if ys else LINE_Y_ABOVE
    return round(min(0.45, max(0.06, min(ys))), 4) if ys else LINE_Y


def _assemble(review, n, worst, slow, count):
    """(stretches, freezes) for `slow` slow reps (None, 1 or 2); each freeze gets its slow stretch's index."""
    plan_ids = rep_plan(n, slow)
    freezes = pick_freezes(review, _slow_reps(plan_ids, worst, n), count)
    st = stretches(review, plan_ids, worst, freezes)
    for f in freezes:
        f["stretch"] = next(j for j, s in enumerate(st) if s["kind"] == "slow" and s["rep"] == f["rep"])
    return st, freezes


def build(review, fit, video_path, opts, pose=None):
    """The lesson plan and its reel spec. `fit` is accepted for the renderer's sake and not read here; `pose`
    (the review's pose data) places each freeze line on the head, or above it for a trunk read, else at y 0.12
    (0.30). A lesson shorter than MIN_TOTAL_S with one slow rep gets a second one, unless opts["slow"] is 1. The
    review's suggestion["also"] (a
    near-tie second pattern; a review without the key has none) adds its `also` line to the verdict, which then
    holds verdict_s = 11 s."""
    card = get_card(review["exercise"])
    pattern = review["suggestion"]["pattern"]
    cues = card.CUES[pattern]
    second = review["suggestion"].get("also")
    verdict = {"headline": cues["headline"], "cost": cues["cost"], "fix": list(cues["fix"]),
               "also": {"pattern": second, "text": card.CUES[second]["also"]} if second else None}
    vs = verdict_s(verdict)
    n = len(review["reps"])
    worst = worst_rep(review)
    count = opts.get("freezes", 2)
    st, freezes = _assemble(review, n, worst, opts.get("slow"), count)
    slow_n = sum(1 for s in st if s["kind"] == "slow")
    if opts.get("slow") != 1 and slow_n == 1 and total({"stretches": st, "freezes": freezes, "verdict": verdict}) < MIN_TOTAL_S:
        st, freezes = _assemble(review, n, worst, 2, count)
    view = review["view"]
    title = f"{card.NAME} · {view.capitalize()} view"
    if opts.get("name"):
        title = f"{opts['name']} · {title}"

    w, h = review["size"]
    last = len(st) - 1
    clips = []
    for j, s in enumerate(st):
        fr = [{"at": s["in"], "duration": TITLE_S}] if j == 0 else []
        fr += sorted(({"at": f["t"], "duration": FREEZE_S} for f in freezes if f["stretch"] == j), key=lambda f: f["at"])
        if j == last:
            fr.append({"at": round(s["out"] - 1 / 30, 3), "duration": vs})
        clip = {"source": video_path, "in": s["in"], "out": s["out"], "muted": True}
        if s["speed"] != 1.0:
            clip["speed"] = s["speed"]
        if w > h:
            clip["fit"] = "blur"
        clip["freeze"] = fr
        clips.append(clip)

    r3 = lambda x: round(x, 3)
    overlays = [{"type": "title", "text": title, "start": 0, "end": TITLE_S, "anim": "cut"}]
    for f in freezes:
        a = out_time(st, freezes, f["stretch"], f["t"], vs)
        overlays.append({"type": "headline", "text": f["text"], "start": r3(a), "end": r3(a + FREEZE_S),
                         "anim": "fade", "y": _line_y(pose, f["t"], above="trunk" in f["segments"]),
                         "max_h": FREEZE_MAX_H})
    v = out_time(st, freezes, last, clips[-1]["freeze"][-1]["at"], vs)
    span = {"start": r3(v), "end": r3(v + vs)}
    overlays.append({"type": "title", "text": verdict["headline"], "y": 0.19, "max_h": 0.20, **span})   # 0.09-0.29: below the logo, above the cost box
    if verdict["cost"]:
        overlays.append({"type": "headline", "text": verdict["cost"], "y": 0.40, **span})
    overlays += [{"type": "explanation", "text": verdict["fix"][0], "y": 0.56, **span},
                 {"type": "explanation", "text": verdict["fix"][1], "y": 0.66, **span}]
    if verdict["also"]:
        overlays.append({"type": "explanation", "text": verdict["also"]["text"], "y": 0.80, "max_h": 0.10, **span})

    spec = {"size": opts.get("size", "1080x1920"), "brand": "brand/iron-gang", "captions": False, "endcard": True,
            "clips": clips, "overlays": overlays, "sequences": [], "dim": None}
    return {"schema": 1, "id": hashlib.sha1(json.dumps(st, sort_keys=True).encode()).hexdigest()[:12],
            "video": video_path, "view": view, "pattern": pattern, "show": opts.get("show", "ideal"),
            "stretches": st, "freezes": freezes, "title": title, "verdict": verdict, "spec": spec}


DIM = {"level": 0.45, "saturation": 0.3, "feather": 6}


def _read_session(video, session):
    """(review, pose data, fit) of `video` from the session folder."""
    stem = video.stem
    need = [session / f"{stem}.review.json", session / f"{stem}.pose.json", session / "fit.json"]
    missing = [p.name for p in need if not p.exists()]
    if missing:
        raise FileNotFoundError(f"review the video first: reel-engine review {video.name} --exercise EXERCISE "
                                f"--session {session} --height M (no {', '.join(missing)} in {session})")
    return tuple(json.loads(p.read_text()) for p in need)


def plan_stage(video, session, opts, job):
    """Stage 1: the lesson plan for `video` from its review in `session`, written as <stem>.lesson.json, with the
    person masks tracked over its stretches (cached per video) as the spec's background dim. `job` gives the
    cache and the pose model (a render.Job). Returns {"plan": Path, "masks": Path}."""
    video, session = Path(video), Path(session)
    review, data, fit = _read_session(video, session)
    if review.get("schema", 1) < 2:
        raise ValueError("this review is from an older version: run reel-engine review again")
    if fit.get("height_typed") is not True:
        raise ValueError(f"no typed height in fit.json: run reel-engine review {video.name} --exercise "
                         f"{review['exercise']} --session {session} --height M first")
    plan = build(review, fit, str(video.absolute()), opts, pose=data)
    length = total(plan) + ENDCARD_S
    if length > MAX_S:
        job.log(f"warning: this lesson runs {length:.0f} s with the end card, past the {MAX_S} s it aims for: "
                f"plan it again with --slow 1 for one slow rep")
    ranges = [[s["in"], s["out"]] for s in plan["stretches"]]
    zip_path = masks.track(video, job.pose_model(), ranges, masks.cache_path(job, video))
    plan["spec"]["dim"] = {"masks": str(zip_path), **DIM}
    out = session / f"{video.stem}.lesson.json"
    out.write_text(json.dumps(plan, indent=1))
    return {"plan": out, "masks": zip_path}


def skeleton_sequence(work, review, data, fit_info, plan):
    """A folder of skeleton PNGs (source pixel size, client labels, the stretch's glow lit) at each stretch's fps
    over every stretch of the plan, with a "skeleton" manifest (render.read_sequence's format). The frame a
    freeze holds (the one whose hold covers the freeze's t, as render picks it) labels the frozen read with the
    cue's number on the cue's side in place of that read's labels (draw's "freeze"), so the cue and the label
    agree. A frame where the body is not seen is the blank PNG. Returns the folder."""
    from PIL import Image
    from . import draw
    from .render import _rep_reads
    folder = Path(work) / "skeleton"
    folder.mkdir(parents=True, exist_ok=True)
    size = tuple(review["size"])
    Image.new("RGBA", size, (0, 0, 0, 0)).save(folder / "blank.png")
    thresholds = review.get("thresholds") or {}
    out = []
    for j, s in enumerate(plan["stretches"]):
        opts = {"plain": True, "highlight": s["glow"], "thresholds": thresholds, "height_m": fit_info["height_m"]}
        held = {math.floor((f["t"] + 1e-6 - s["in"]) * s["fps"]): f
                for f in plan.get("freezes") or () if f.get("stretch") == j}
        names = []
        for i in range(max(1, math.ceil((s["out"] - s["in"]) * s["fps"] - 1e-9))):   # as the page's stretchTimes
            t = s["in"] + i / s["fps"]
            img = Image.new("RGBA", size, (0, 0, 0, 0))
            o = opts
            if i in held:
                f = held[i]
                o = {**opts, "freeze": {k: f.get(k) for k in ("read", "side", "value", "unit")}}
            if draw.skeleton(img, pose_mod.at(data, t), fit_info["px_per_m"], _rep_reads(review, t), o):
                name = f"k{j:02d}_{i:04d}.png"
                img.save(folder / name, compress_level=1)
            else:
                name = "blank.png"
            names.append(name)
        out.append({"from": s["in"], "fps": s["fps"], "frames": names})
    (folder / "manifest.json").write_text(json.dumps({"kind": "skeleton", "stretches": out}))
    return folder


def compose_stage(video, session, overlay_zip, out, job):
    """Stage 2: render the plan in `session` to `out` (default <session>/<stem>.lesson.mp4) with the page's
    Ideal (overlay_zip, None for the skeleton only) under the skeleton, and write the spec it rendered as
    <stem>.lesson.spec.json beside the output. The skeleton frames are kept as <session>/<stem>_lesson_skeleton.zip,
    which the spec names relative to the session when it is written there, else by its absolute path. Warns when the
    overlay's "show" is not the plan's. Returns out."""
    from ..render import Job
    video, session = Path(video), Path(session)
    stem = video.stem
    plan_path = session / f"{stem}.lesson.json"
    if not plan_path.exists():
        raise FileNotFoundError(f"no {plan_path.name} in {session}: run reel-engine lesson {video.name} "
                                f"--session {session} --plan first")
    plan = json.loads(plan_path.read_text())
    spec = copy.deepcopy(plan["spec"])
    sequences = []
    if overlay_zip:
        with zipfile.ZipFile(overlay_zip) as z:
            manifest = json.loads(z.read("manifest.json"))
        if manifest.get("plan_id") != plan["id"]:
            raise ValueError(f"overlay zip is for another plan ({manifest.get('plan_id')}, this plan is "
                             f"{plan['id']}): export again from the page with this plan")
        if len(manifest["stretches"]) != len(plan["stretches"]):
            raise ValueError(f"overlay zip has {len(manifest['stretches'])} stretches, this plan has "
                             f"{len(plan['stretches'])}: export again from the page with this plan")
        if manifest.get("show") != plan.get("show"):
            job.log(f"warning: the overlay zip shows {manifest.get('show')!r} but the plan asks for "
                    f"{plan.get('show')!r}: composing it anyway (export again from the page to follow the plan)")
        sequences.append({"frames": str(Path(overlay_zip).absolute()), "z": "under"})
    else:
        job.log("no overlay zip: composing the skeleton only, the Ideal is missing "
                "(Export lesson frames on the page, then --overlay)")
    review, data, fit = _read_session(video, session)
    fit_info = {"px_per_m": (fit.get("px_per_m") or {}).get(stem), "height_m": fit.get("height_m")}
    out = Path(out) if out else session / f"{stem}.lesson.mp4"
    work = session / ".work" / f"{stem}.lesson"
    skeleton_zip = f"{stem}_lesson_skeleton.zip"          # kept in the session: the spec names it (spec_dir = session)
    shutil.rmtree(work, ignore_errors=True)
    try:
        folder = skeleton_sequence(work, review, data, fit_info, plan)
        tmp = session / f"{skeleton_zip}.part"
        with zipfile.ZipFile(tmp, "w") as z:
            for f in sorted(folder.iterdir()):
                z.write(f, f.name)
        tmp.replace(session / skeleton_zip)
    finally:
        shutil.rmtree(work, ignore_errors=True)
        try:
            work.parent.rmdir()
        except OSError:
            pass
    # the spec is written beside the output: outside the session it names the skeleton by its absolute path
    beside = out.parent.absolute().resolve() == session.absolute().resolve()
    sequences.append({"frames": skeleton_zip if beside else str((session / skeleton_zip).absolute()), "z": "under"})
    spec["sequences"] = sequences
    out.parent.mkdir(parents=True, exist_ok=True)
    (out.parent / f"{stem}.lesson.spec.json").write_text(json.dumps(spec, indent=1))
    Job(spec, None, out, job.assets, spec_dir=session, cache=job.cache, log=job.log).run()
    return out
