"""Voiceover speech: your cloned ElevenLabs voice, or a system voice for drafts and tests.

Voices are named in the brand's voices.json (written by `reel-engine voice add`):
    {"_default": "josh",
     "josh":  {"provider": "elevenlabs", "voice_id": "...", "model": "eleven_multilingual_v2",
               "settings": {"stability": 0.5, "similarity_boost": 0.8, "style": 0.0, "speed": 1.0}},
     "draft": {"provider": "system"}}
Only voices listed there can be used, and an ElevenLabs voice is whatever voice ID you put there: create and
verify your clone in ElevenLabs (Professional Voice Cloning checks that the voice is yours), then add its ID.

The API key comes from the environment (ELEVENLABS_API_KEY), never from a spec or a file in the repo.
Every line is cached by (voice, model, settings, text), so re-renders and dry runs don't spend credits again.
"""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import urllib.error
import urllib.request
from pathlib import Path

from . import media

API = "https://api.elevenlabs.io/v1"
KEY_ENV = "ELEVENLABS_API_KEY"
DEFAULT_MODEL = "eleven_multilingual_v2"
WORDS_PER_SECOND = 2.6          # estimate for a dry run before a line has been generated


class VoiceError(RuntimeError):
    pass


def voices_file(brand_dir):
    return Path(brand_dir) / "voices.json"


def load_voices(brand_dir):
    f = voices_file(brand_dir)
    return json.loads(f.read_text()) if f.exists() else {}


def save_voice(brand_dir, name, cfg, default=False):
    f = voices_file(brand_dir)
    data = load_voices(brand_dir)
    data[name] = cfg
    if default or "_default" not in data:
        data["_default"] = name
    f.write_text(json.dumps(data, indent=2) + "\n")
    return f


def resolve(voices, name):
    """A voice's settings by name (or the brand default)."""
    name = name or voices.get("_default")
    if not name:
        raise VoiceError('no voice named: set "voice" in the spec, or add one with `reel-engine voice add`')
    cfg = voices.get(name)
    if not isinstance(cfg, dict):
        known = ", ".join(k for k in voices if not k.startswith("_")) or "none yet"
        raise VoiceError(f"voice {name!r} isn't in the brand's voices.json (it has: {known})")
    if cfg.get("provider", "elevenlabs") not in ("elevenlabs", "system"):
        raise VoiceError(f"voice {name!r}: provider must be \"elevenlabs\" or \"system\"")
    if cfg.get("provider", "elevenlabs") == "elevenlabs" and not cfg.get("voice_id"):
        raise VoiceError(f"voice {name!r} has no voice_id")
    return name, cfg


def cache_key(cfg, text):
    blob = json.dumps({k: cfg.get(k) for k in ("provider", "voice_id", "model", "settings", "name", "rate")},
                      sort_keys=True) + "\n" + text
    return hashlib.sha1(blob.encode()).hexdigest()[:20]


def _words_from_alignment(al):
    """ElevenLabs character timings -> [{"w", "s", "e"}]."""
    chars = al.get("characters") or []
    starts = al.get("character_start_times_seconds") or []
    ends = al.get("character_end_times_seconds") or []
    words, cur = [], None
    for ch, s, e in zip(chars, starts, ends):
        if ch.isspace():
            if cur:
                words.append(cur); cur = None
            continue
        if cur is None:
            cur = {"w": ch, "s": float(s), "e": float(e)}
        else:
            cur["w"] += ch; cur["e"] = float(e)
    if cur:
        words.append(cur)
    return words


def _to_wav(src, dst):
    media.run(["-v", "error", "-y", "-i", str(src), "-ar", "48000", "-ac", "2", str(dst)], check=True)


def _request(path, key, body=None, method="GET", query=""):
    req = urllib.request.Request(API + path + query, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"xi-api-key": key, "Content-Type": "application/json",
                                          "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:300]
        if e.code == 401:
            raise VoiceError(f"ElevenLabs refused the API key ({KEY_ENV}): {detail}")
        raise VoiceError(f"ElevenLabs error {e.code}: {detail}")
    except urllib.error.URLError as e:
        raise VoiceError(f"can't reach ElevenLabs: {e.reason}")


def api_key():
    key = os.environ.get(KEY_ENV)
    if not key:
        raise VoiceError(f"set {KEY_ENV} to use an ElevenLabs voice (or use a \"system\" voice for drafts)")
    return key


def list_remote_voices():
    """The voices in your ElevenLabs account: [{"voice_id", "name", "category"}]."""
    data = _request("/voices", api_key())
    return [{k: v.get(k) for k in ("voice_id", "name", "category")} for v in data.get("voices", [])]


def _elevenlabs(cfg, text, mp3):
    body = {"text": text, "model_id": cfg.get("model") or DEFAULT_MODEL}
    if cfg.get("settings"):
        body["voice_settings"] = cfg["settings"]
    data = _request(f"/text-to-speech/{cfg['voice_id']}/with-timestamps", api_key(), body, "POST",
                    "?output_format=mp3_44100_128")
    if not data.get("audio_base64"):
        raise VoiceError("ElevenLabs returned no audio")
    mp3.write_bytes(base64.b64decode(data["audio_base64"]))
    return _words_from_alignment(data.get("alignment") or data.get("normalized_alignment") or {})


def _system(cfg, text, out_base):
    """macOS `say`, or espeak-ng / espeak on Linux. Word timings come from transcribing the result."""
    if shutil.which("say"):
        aiff = out_base.with_suffix(".aiff")
        args = ["say", "-o", str(aiff)]
        if cfg.get("name"):
            args += ["-v", cfg["name"]]
        if cfg.get("rate"):
            args += ["-r", str(cfg["rate"])]
        subprocess.run(args + [text], check=True)
        return aiff
    for exe in ("espeak-ng", "espeak"):
        if shutil.which(exe):
            wav = out_base.with_suffix(".raw.wav")
            subprocess.run([exe, "-s", str(cfg.get("rate", 160)), "-w", str(wav), text], check=True)
            return wav
    raise VoiceError("no system voice: install espeak-ng (Linux) or use an ElevenLabs voice")


def align_script(text, heard):
    """The script's own words (exact spelling and punctuation) with timings from a transcription of the
    spoken line; words the transcription missed or misheard get timings interpolated from their neighbours."""
    from difflib import SequenceMatcher
    script = text.split()
    norm = lambda w: re.sub(r"[^a-z0-9']", "", w.lower())
    a, b = [norm(w) for w in script], [norm(w["w"]) for w in heard]
    times = [None] * len(script)
    for blk in SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for i in range(blk.size):
            h = heard[blk.b + i]
            times[blk.a + i] = (float(h["s"]), float(h["e"]))
    # a misheard word between two matches takes the matching span of the transcription (e.g. track ~ crack)
    for blk in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        tag, i1, i2, j1, j2 = blk
        if tag == "replace" and i2 - i1 == j2 - j1:
            for k in range(i2 - i1):
                times[i1 + k] = (float(heard[j1 + k]["s"]), float(heard[j1 + k]["e"]))
    known = [i for i, t in enumerate(times) if t]
    if not known:
        return estimate_words(text)
    for i, t in enumerate(times):
        if t is None:                                  # spread the gap between the nearest known words
            prev = max((k for k in known if k < i), default=None)
            nxt = min((k for k in known if k > i), default=None)
            s0 = times[prev][1] if prev is not None else max(0.0, times[nxt][0] - 0.3 * (nxt - i))
            e0 = times[nxt][0] if nxt is not None else times[prev][1] + 0.3 * (i - prev)
            lo = prev if prev is not None else i - 1
            span = ((nxt if nxt is not None else i + 1) - lo)
            step = (e0 - s0) / max(1, span)
            times[i] = (s0 + step * (i - lo - 1), s0 + step * (i - lo))
    return [{"w": w, "s": round(t[0], 3), "e": round(t[1], 3)} for w, t in zip(script, times)]


def estimate_words(text):
    words, t = [], 0.15
    for w in text.split():
        d = max(0.18, len(re.sub(r"\W", "", w)) * 0.065)
        words.append({"w": w, "s": round(t, 3), "e": round(t + d, 3)})
        t += d + 0.08 + (0.25 if w[-1:] in ".!?," else 0)
    return words


def speak(text, cfg, cache_dir, transcribe=None, allow_generate=True):
    """Speech for one line. -> {"wav", "words", "duration", "cached", "estimated"}.
    Cached by voice + text. With allow_generate False (dry runs), a line that isn't cached yet gets an
    estimated length and word timing instead of a paid API call."""
    text = " ".join(str(text).split())
    if not text:
        raise VoiceError("voiceover text is empty")
    cache = Path(cache_dir) / "tts"
    cache.mkdir(parents=True, exist_ok=True)
    key = cache_key(cfg, text)
    wav, meta = cache / f"{key}.wav", cache / f"{key}.json"
    if wav.exists() and meta.exists():
        m = json.loads(meta.read_text())
        if m.get("words_estimated") and transcribe:   # made by `voice say`: get real word timings now
            m["words"], m["words_estimated"] = align_script(text, transcribe(wav)), False
            meta.write_text(json.dumps(m))
        return {"wav": wav, "words": m["words"], "duration": m["duration"], "cached": True, "estimated": False}
    if not allow_generate:
        words = estimate_words(text)
        return {"wav": None, "words": words, "duration": round(words[-1]["e"] + 0.2, 3) if words else 0.5,
                "cached": False, "estimated": True}
    provider = cfg.get("provider", "elevenlabs")
    if provider == "elevenlabs":
        mp3 = cache / f"{key}.mp3"
        words = _elevenlabs(cfg, text, mp3)
        _to_wav(mp3, wav)
        mp3.unlink(missing_ok=True)
    else:
        raw = _system(cfg, text, cache / key)
        _to_wav(raw, wav)
        raw.unlink(missing_ok=True)
        words = align_script(text, transcribe(wav)) if transcribe else estimate_words(text)
    duration = media.audio_duration(wav)
    meta.write_text(json.dumps({"text": text, "words": words, "duration": duration, "voice": cfg.get("voice_id")
                                or cfg.get("name") or provider,
                                "words_estimated": provider == "system" and not transcribe}))
    return {"wav": wav, "words": words, "duration": duration, "cached": False, "estimated": False}
