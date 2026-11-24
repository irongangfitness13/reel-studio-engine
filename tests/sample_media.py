"""Sample footage for the end-to-end parody test: two short clips with speech and sync markers.

Speech comes from a text-to-speech voice (macOS `say`, or `espeak-ng` / `espeak` on Linux), laid over real
footage when REEL_ENGINE_SAMPLE_VIDEO points to a video file, otherwise over ffmpeg's test pattern.

Sync markers (used to check picture/sound alignment after speed changes and at clip boundaries):
  intro.mov  one white frame + a 40 ms 9 kHz beep at MARK_INTRO seconds (outside the effected words)
  talk.mov   the same at MARK_TALK, and a quiet 15 kHz pilot tone for the whole clip (marks where its sound starts)
"""
import os
import shutil
import subprocess
from pathlib import Path

INTRO_TEXT = "Sunday! Sunday! Sunday! This weekend only. Knees out! It is the best squat ever. Be there!"
TALK_TEXT = "Okay, real talk. Push your knees out over the big toe, and keep your whole foot on the floor. That is it."
INTRO_DUR, TALK_DUR = 7.5, 8.0
MARK_INTRO, MARK_TALK = 3.6, 3.0


def tts(text, out):
    """Speech to a WAV file, or None if no TTS voice is installed."""
    if shutil.which("say"):
        aiff = out.with_suffix(".aiff")
        subprocess.run(["say", "-v", "Fred", "-r", "170", "-o", str(aiff), text], check=True)
        return aiff
    for exe in ("espeak-ng", "espeak"):
        if shutil.which(exe):
            subprocess.run([exe, "-s", "150", "-w", str(out), text], check=True)
            return out
    return None


def make(folder, ffmpeg):
    """Write intro.mov and talk.mov into folder (reused if present). -> True, or False without a TTS voice."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    if (folder / "intro.mov").exists() and (folder / "talk.mov").exists():
        return True
    speech = {k: tts(t, folder / f"{k}.wav") for k, t in (("intro", INTRO_TEXT), ("talk", TALK_TEXT))}
    if not all(speech.values()):
        return False
    video = os.environ.get("REEL_ENGINE_SAMPLE_VIDEO")
    for name, dur, mark, start, pilot in (("intro", INTRO_DUR, MARK_INTRO, 2.0, False),
                                          ("talk", TALK_DUR, MARK_TALK, 20.0, True)):
        if video:
            vin = ["-ss", str(start), "-t", str(dur), "-i", video]
        else:
            vin = ["-f", "lavfi", "-i", f"testsrc2=s=1080x1920:r=30:d={dur}"]
        args = [ffmpeg, "-v", "error", "-y", *vin, "-i", str(speech[name]),
                "-f", "lavfi", "-i", f"sine=f=9000:r=48000:d={dur}",
                "-f", "lavfi", "-i", f"sine=f=15000:r=48000:d={dur}"]
        g = (f"[0:v]scale=1080:1920,fps=30,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:"
             f"enable='between(t,{mark},{mark + 0.03})'[v];"
             f"[1:a]aresample=48000,apad,atrim=0:{dur}[s];"
             f"[2:a]volume='between(t,{mark},{mark + 0.04})*0.3':eval=frame[b];"
             f"[3:a]volume={'0.05' if pilot else '0'}[p];"
             f"[s][b][p]amix=inputs=3:normalize=0[a]")
        subprocess.run([*args, "-filter_complex", g, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "18",
                        "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le",
                        str(folder / f"{name}.mov")], check=True)
    return True
