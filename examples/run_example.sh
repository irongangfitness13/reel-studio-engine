#!/usr/bin/env bash
# Self-contained check: makes an 8-second test clip with ffmpeg, then renders examples/example.json.
# Run from the repo root after `pip install -r requirements.txt && pip install -e .` and with
# the assets folder in place (see README). Output: out/example.mp4
set -euo pipefail
FF="$(python -c 'from reel_engine.media import ffmpeg; print(ffmpeg())')"
mkdir -p out
"$FF" -y -v error -f lavfi -i "testsrc2=s=1920x1080:r=30:d=8" -f lavfi -i "sine=f=220:d=8" \
  -shortest -c:v libx264 -pix_fmt yuv420p -c:a aac out/sample.mp4
reel-engine doctor
reel-engine render out/sample.mp4 examples/example.json -o out/example.mp4
echo "Wrote out/example.mp4"
