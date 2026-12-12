# Reel Studio Engine

Iron Gang Fitness's video engine (`reel-engine`, Python) and the Anatomy Studio (`tools/anatomy-studio`, a static
Three.js page). The README covers the engine; `tools/anatomy-studio/README.md` covers the studio.

## Rules for every session (the coach's standing instructions)

- **Branches and pull requests only.** Work on a branch, open a PR, and **never merge**. Never push to `main`
  without asking first.
- **Commits** are authored and committed by
  `irongangfitness13 <350854632+irongangfitness13@users.noreply.github.com>`, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. PR descriptions end with
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- **Every change bumps the version** in both `pyproject.toml` and `reel_engine/__init__.py` (they must match), with a
  CHANGELOG entry and a README update. Pick a number no open PR already uses.
- **Stay backward compatible:** old specs, CLI flags and Anatomy Studio links keep working.
- **No Anthropic API** and no API keys in code or config. The coach types secrets and keys himself; never set, print
  or store them.
- **Never touch `~/Documents/reel-studio`** (the separate web app).
- **The Iron Gang Video Idea Tracker** (Google Sheet `16zj2vmBzO0BVDvtid2Plc2kg1D1zgDTTFeoxS8Cii1g`) is **read only**.
  Where a Video Ideas row disagrees with the studio (cues, foot pressure, what counts as the fault), the row wins.
- **ElevenLabs voice clone:** never set the cost or consent flags without the coach's explicit yes.
- Large media stays out of git (see `.gitignore`); it lives in Dropbox "Iron Gang Content Engine/Engine Assets".

## Anatomy Studio wording

It is a teaching model, not a measurement or a diagnosis; keep that wording. Say "big-toe ball and inside heel",
never "tripod". Any earlier reading that moves is listed in the CHANGELOG and the PR, with the reason.

## Tests

```bash
node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs
~/.cache/reel-engine-dev/venv/bin/python -m unittest discover tests
```

Both must pass before a PR. Three.js for the Node tests:
`npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0`.

## Weekly anatomy builds

A scheduled task on the coach's Mac (Mondays 06:00) reads `tools/anatomy-studio/weekly/TASK.md` **from `origin/main`**
and follows it, so a change to TASK.md takes effect once it is merged to main. Its ledger is
`~/.local/share/reel-engine/anatomy-weekly.json` (outside the repo; never overwrite a corrupt one).
