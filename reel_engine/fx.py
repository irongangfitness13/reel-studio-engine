"""Parody-commercial effects: voice effects (audio_fx), speed, word-range gating, synthesized sound
effects and the "hype" look. Everything here builds ffmpeg filter strings or plain numbers; render.py
decides where they go.

Times: `ranges` and `fx_words` are found in SOURCE seconds; gates and visual cues are expressed in the
output seconds of one timeline segment (after speed), which is what ffmpeg's `t` is inside that segment.
"""
import math
import re

SR = 48000

# ---- voice effects -----------------------------------------------------------------------------------
PRESETS = {
    # Stadium PA announcer: the chain that worked by hand (asetrate 0.78 = -4.3 semitones, band, squash, slap echo).
    "loudspeaker": {"pitch": 12 * math.log2(0.78), "band": {"low_hz": 180, "high_hz": 3800}, "compress": True,
                    "gain_db": 20 * math.log10(2.2),
                    "echo": {"delays_ms": [140, 290, 450], "decays": [0.5, 0.32, 0.18]}},
    "trailer": {"pitch": -5, "band": {"low_hz": 50, "high_hz": 9000}, "compress": True, "reverb": 0.35,
                "gain_db": 3},
    "radio": {"band": {"low_hz": 400, "high_hz": 3000}, "drive": 0.3, "compress": True, "gain_db": 2},
    "megaphone": {"band": {"low_hz": 600, "high_hz": 3200}, "drive": 0.6, "compress": True, "gain_db": 4},
    "robot": {"robot": True, "pitch": -2, "compress": True, "gain_db": 12},
}
FX_KEYS = {"preset", "pitch", "echo", "reverb", "band", "drive", "compress", "gain_db", "robot", "ranges"}


class FxError(ValueError):
    pass


def resolve(value, where):
    """audio_fx as given in a spec (preset name or object) -> (params, ranges or None)."""
    if value in (None, False):
        return None, None
    if isinstance(value, str):
        value = {"preset": value}
    if not isinstance(value, dict):
        raise FxError(f"{where}: audio_fx must be a preset name ({', '.join(PRESETS)}) or an object")
    bad = set(value) - FX_KEYS
    if bad:
        raise FxError(f"{where}: audio_fx doesn't know {', '.join(sorted(bad))}")
    params = {}
    if value.get("preset") is not None:
        if value["preset"] not in PRESETS:
            raise FxError(f"{where}: audio_fx preset {value['preset']!r}: use one of {', '.join(PRESETS)}")
        params.update(PRESETS[value["preset"]])
    params.update({k: v for k, v in value.items() if k not in ("preset", "ranges")})
    num = lambda k, lo, hi: params.get(k) is None or (isinstance(params[k], (int, float))
                                                      and not isinstance(params[k], bool) and lo <= params[k] <= hi)
    if not num("pitch", -24, 24):
        raise FxError(f"{where}: audio_fx pitch is semitones between -24 and 24")
    if not num("reverb", 0, 1) or not num("drive", 0, 1):
        raise FxError(f"{where}: audio_fx reverb and drive are 0..1")
    if not num("gain_db", -40, 30):
        raise FxError(f"{where}: audio_fx gain_db must be between -40 and 30")
    e = params.get("echo")
    if e is not None and (not isinstance(e, dict) or len(e.get("delays_ms", [])) != len(e.get("decays", []))
                          or not e.get("delays_ms")):
        raise FxError(f'{where}: audio_fx echo is {{"delays_ms": [...], "decays": [...]}} with equal lengths')
    bd = params.get("band")
    if bd is not None and (not isinstance(bd, dict) or not set(bd) <= {"low_hz", "high_hz"}):
        raise FxError(f'{where}: audio_fx band is {{"low_hz": 180, "high_hz": 3800}}')
    ranges = value.get("ranges")
    if ranges is not None:
        if not isinstance(ranges, list) or not all(isinstance(r, list) and len(r) == 2 and r[1] > r[0]
                                                   for r in ranges):
            raise FxError(f"{where}: audio_fx ranges is a list of [start, end] source seconds")
        ranges = [(float(a), float(b)) for a, b in ranges]
    return params, ranges


def tempo_chain(factor):
    """atempo filters (pitch kept) for any factor: each stage within 0.5..2."""
    out, f = [], float(factor)
    while f > 2.0:
        out.append(2.0); f /= 2.0
    while f < 0.5:
        out.append(0.5); f /= 0.5
    out.append(f)
    return ",".join(f"atempo={x:.6f}" for x in out if abs(x - 1.0) > 1e-9) or "anull"


def pitch_chain(semitones, rubberband=False):
    """Shift pitch, keep duration."""
    r = 2 ** (semitones / 12)
    if rubberband:
        return f"rubberband=pitch={r:.6f}"
    return f"asetrate={SR}*{r:.6f},aresample={SR}," + tempo_chain(1 / r)


def chain(p, rubberband=False):
    """The effect itself, as one filter chain (always ends in a limiter so it never clips)."""
    f = []
    if p.get("robot"):
        f.append("afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75")
    if p.get("pitch"):
        f.append(pitch_chain(float(p["pitch"]), rubberband))
    band = p.get("band") or {}
    if band.get("low_hz"):
        f.append(f"highpass=f={float(band['low_hz']):g}")
    if band.get("high_hz"):
        f.append(f"lowpass=f={float(band['high_hz']):g}")
    if p.get("drive"):
        d = float(p["drive"])
        f.append(f"volume={1 + 6 * d:.3f},asoftclip=type=atan,volume={1 / (1 + 3 * d):.3f}")
    if p.get("compress"):
        f.append("acompressor=threshold=-20dB:ratio=6:attack=5:release=80")
    if p.get("gain_db"):
        f.append(f"volume={float(p['gain_db']):.2f}dB")
    e = p.get("echo")
    if e:
        f.append("aecho=0.8:0.75:" + "|".join(f"{float(x):g}" for x in e["delays_ms"]) + ":"
                 + "|".join(f"{float(x):g}" for x in e["decays"]))
    if p.get("reverb"):
        a = float(p["reverb"])
        taps = [(43, .42), (71, .36), (107, .30), (151, .25), (199, .20), (263, .15), (337, .11)]
        f.append("aecho=0.85:0.9:" + "|".join(str(d) for d, _ in taps) + ":"
                 + "|".join(f"{g * a * 1.6:.3f}" for _, g in taps))
    f.append("alimiter=limit=0.9")
    return ",".join(f)


def gate(ranges, xfade=0.03):
    """volume expression: 1 inside the ranges (output seconds of the segment), 0 outside, short ramps."""
    terms = [f"clip(min((t-{s - xfade:.4f})/{xfade},({e + xfade:.4f}-t)/{xfade}),0,1)" for s, e in ranges]
    g = terms[0]
    for t in terms[1:]:
        g = f"max({g},{t})"
    return g


def speed_audio(factor, keep_pitch=True):
    """Constant speed for audio: atempo (pitch kept) or resample (chipmunk / slow-mo voice)."""
    if keep_pitch:
        return tempo_chain(factor)
    return f"asetrate={SR}*{factor:.6f},aresample={SR}"


# ---- speed maths: v(x) = v0 + k*x over source seconds x from the segment start ---------------------
def out_time(x, v0, k):
    """Output seconds for x source seconds."""
    return x / v0 if abs(k) < 1e-12 else math.log((v0 + k * x) / v0) / k


def src_time(u, v0, k):
    """Source seconds for u output seconds."""
    return u * v0 if abs(k) < 1e-12 else v0 * (math.exp(k * u) - 1) / k


def setpts(v0, k):
    if abs(k) < 1e-12:
        return f"setpts=(PTS-STARTPTS)/{v0:.6f}"
    return f"setpts='log(({v0:.6f}+{k:.6f}*(PTS-STARTPTS)*TB)/{v0:.6f})/{k:.6f}/TB'"


# ---- words ---------------------------------------------------------------------------------------
def _norm(s):
    return re.sub(r"[^a-z0-9']+", " ", s.lower()).split()


def _same(a, b):
    """Word match that forgives a transcription slip on longer words (squad ~ squat)."""
    if a == b:
        return True
    if min(len(a), len(b)) < 4:
        return False
    from difflib import SequenceMatcher
    return SequenceMatcher(None, a, b).ratio() >= 0.75


def find_phrases(words, phrases, a, b, lead=0.04, tail=0.06):
    """Every occurrence of each phrase in a whisper word list [{"w","s","e"}] inside [a, b], in source
    seconds. -> ([(start, end, "phrase" or "phrase (heard: ...)")], [phrases not found])"""
    toks = []
    for w in words:
        for t in _norm(w["w"]):
            toks.append((t, w["s"], w["e"]))
    found, missing = [], []
    for ph in phrases:
        target = _norm(ph)
        hits = 0
        for i in range(len(toks) - len(target) + 1):
            got = [t for t, _, _ in toks[i:i + len(target)]]
            if target and all(_same(x, y) for x, y in zip(got, target)):
                s, e = toks[i][1] - lead, toks[i + len(target) - 1][2] + tail
                if s < b and e > a:
                    label = ph if got == target else f"{ph} (heard: {' '.join(got)})"
                    found.append((max(a, s), min(b, e), label)); hits += 1
        if not hits:
            missing.append(ph)
    return sorted(found), missing


# ---- sound effects (synthesized: no samples, no licences) ---------------------------------------------
SYNTH = {
    "boom": ("0.9*sin(2*PI*(42+90*exp(-9*t))*t)*exp(-2.6*t)", 1.6, "lowpass=f=160"),
    "riser": ("(0.35*sin(2*PI*(150*t+337*t*t))+0.25*(2*random(0)-1))*pow(t/2,2)", 2.0, "highpass=f=250"),
    "whoosh": ("(2*random(0)-1)*pow(sin(PI*t/0.7),2)", 0.7, "highpass=f=400,lowpass=f=3500"),
    "air_horn_synth": ("0.3*tanh(3*(sin(2*PI*466*t)+sin(2*PI*587*t)+0.6*sin(2*PI*698*t)))"
                       "*min(1,t*25)*min(1,(1.3-t)*8)", 1.3, "highpass=f=200"),
}


def synth_input(name):
    """ffmpeg input args for a built-in sound effect, and the filter to finish it."""
    expr, dur, post = SYNTH[name]
    return ["-f", "lavfi", "-i", f"aevalsrc='{expr}':s={SR}:d={dur}"], post


# ---- hype look ------------------------------------------------------------------------------------
HYPE_GRADE = ",format=gbrp,eq=contrast=1.4:saturation=1.35,colorbalance=rs=0.06:gs=0.01:bs=-0.05,vignette=angle=PI/5"
HYPE_KEYS = {"punch_in", "shake", "flash", "grade"}


def check_hype(h, where):
    if not isinstance(h, dict) or set(h) - HYPE_KEYS:
        raise FxError(f'{where}: hype is an object with {", ".join(sorted(HYPE_KEYS))}')
    p = h.get("punch_in")
    if p is not None and (not isinstance(p, dict) or not 1 <= float(p.get("zoom", 1)) <= 3
                          or not 0 <= float(p.get("step", 0)) <= 1):
        raise FxError(f'{where}: hype punch_in is {{"zoom": 1..3, "focus_y": 0..1, "step": 0..1, "on": "fx_words"}}')
    s = h.get("shake")
    if s is not None and (not isinstance(s, dict) or not 0 < float(s.get("px", 10)) <= 80):
        raise FxError(f'{where}: hype shake is {{"px": 1..80, "hz": 9, "on": "clip"|"fx_words", "ms": 350}}')
    f = h.get("flash")
    if f is not None and (not isinstance(f, dict) or not 0 < float(f.get("ms", 120)) <= 2000):
        raise FxError(f'{where}: hype flash is {{"ms": 120, "color": "white", "on": "clip"|"fx_words"}}')
    g = h.get("grade")
    if g is not None and g != "hype" and not isinstance(g, dict):
        raise FxError(f'{where}: hype grade is "hype" or a color object')


def cue_sum(starts, body):
    """Expression summing body(s) over cue start times (body uses {s})."""
    if not starts:
        return "0"
    return "+".join(body.format(s=f"{s:.4f}") for s in starts)


def flash_filters(fl, starts, W, H):
    """Flash at the cue starts (output seconds): white fades out over ms; any other colour is a hard frame."""
    ms = float(fl.get("ms", 120)) / 1000
    color = fl.get("color", "white")
    if color in ("white", "#fff", "#ffffff", "#FFFFFF"):
        e = cue_sum(starts, "between(t,{s}," + f"{{s}}+{ms:.3f})*(1-(t-{{s}})/{ms:.3f})")
        return f",eq=brightness='min(0.9,0.9*({e}))':eval=frame"
    en = "+".join(f"between(t,{s:.4f},{s + ms:.4f})" for s in starts) or "0"
    return f",drawbox=x=0:y=0:w={W}:h={H}:color={color}@0.85:t=fill:enable='{en}'"


def shake_margin(shake, s_px, W):
    """Extra zoom a shake needs so the frame can move without showing an edge."""
    return 1 + 2.2 * float(shake.get("px", 10)) * s_px / W if shake else 1.0


def zoompan(W, H, base, steps, step, shake, shake_starts, s_px):
    """Punch-in steps and shake, applied to a frame that shows the clip's own framing (rendered larger
    when the source allows, so the zoom isn't an upscale). zoom(t) = base * (1 + step * cues passed);
    the shake offset (decaying after each cue when shake_starts is given) moves the crop window."""
    z = f"{base:.5f}"
    if steps:
        z += "*(1+" + "+".join(f"{step:.4f}*gte(it,{s:.4f})" for s in steps) + ")"
    if shake:
        A = float(shake.get("px", 10)) * s_px
        hz = float(shake.get("hz", 9))
        if shake_starts is None:
            amp = f"{A:.2f}"
        else:
            ms = float(shake.get("ms", 350)) / 1000
            amp = f"{A:.2f}*(" + cue_sum(shake_starts, "between(it,{s}," + f"{{s}}+{ms:.3f})*(1-(it-{{s}})/{ms:.3f})") + ")"
        # offsets in output px -> input px (the input is iw/W times larger)
        dx = f"({amp})*iw/{W}*sin(2*PI*{hz:g}*it)"
        dy = f"({amp})*ih/{H}*cos(2*PI*{hz * 1.3:g}*it)"
    else:
        dx = dy = "0"
    x = f"max(0,min(iw-iw/zoom,(iw-iw/zoom)/2+{dx}))"
    y = f"max(0,min(ih-ih/zoom,(ih-ih/zoom)/2+{dy}))"
    return f",zoompan=z='{z}':x='{x}':y='{y}':d=1:s={W}x{H}:fps=30"


def max_zoom(base, steps, step):
    return base * (1 + step * len(steps))


# ---- parody presets --------------------------------------------------------------------------------
def expand_parody(clip, presets, where):
    """A clip with "parody": "name" -> the preset's fields under the clip's own (the clip wins)."""
    name = clip.get("parody")
    if not name:
        return clip
    if name not in presets:
        raise FxError(f"{where}: parody {name!r}: brand parody.json has {', '.join(presets) or 'no presets'}")
    out = {k: v for k, v in presets[name].items() if not k.startswith("_")}
    for k, v in clip.items():
        if k == "hype" and isinstance(v, dict) and isinstance(out.get("hype"), dict):
            out["hype"] = {**out["hype"], **v}
        else:
            out[k] = v
    return out
