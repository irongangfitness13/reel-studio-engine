# Anatomy weekly task

You are a fresh Claude Code session on the coach's Mac, started by a schedule (Monday 06:00). You have no other
context, so this page is everything. Each run builds the Anatomy Studio shot for the next due week of the Iron Gang
Publishing Calendar and opens a pull request for the coach to review. Work alone, do not ask questions, and finish
with a macOS notification (step 5).

The repo is `~/Documents/reel-studio-engine` (GitHub `irongangfitness13/reel-studio-engine`). The studio lives in
`tools/anatomy-studio` (static ES modules; its README explains the regions). The picker and ledger are in
`tools/anatomy-studio/weekly/ledger.mjs` (Node only).

## Global constraints (always)

- No Anthropic API and no API keys. Never set, print or store secrets.
- Never touch `~/Documents/reel-studio`. Never write to the Google Sheet (read only).
- Never merge, never push to `main`, never switch or dirty the coach's own checkout (use a separate git worktree).
- The studio is a teaching model, not a measurement or a diagnosis. Keep that wording where it already exists; rows
  framed "coaching model, not a diagnosis" stay framed that way. Say "big-toe ball and inside heel", never "tripod".
- The Lower, Upper and Full earlier results must not change silently: any earlier reading that moves is listed in
  the CHANGELOG and the PR with the reason.
- Clips are not made by this task. It builds the shot in the studio only.
- On any failure: send the error notification (step 5) and record nothing in the ledger, so next week retries.

## 1. Pick the week

Read the Publishing Calendar with the Google Sheets connector (read only): spreadsheet
`16zj2vmBzO0BVDvtid2Plc2kg1D1zgDTTFeoxS8Cii1g`, tab "Publishing Calendar", all rows, header row first. Write the
values as JSON (an array of rows) to `/tmp/anatomy-calendar.json`, then run:

```bash
cd ~/Documents/reel-studio-engine && node -e '
import("./tools/anatomy-studio/weekly/ledger.mjs").then(async m => {
  const fs = await import("node:fs");
  const rows = JSON.parse(fs.readFileSync("/tmp/anatomy-calendar.json", "utf8"));
  const today = new Date().toLocaleDateString("en-CA");   // YYYY-MM-DD, local time
  console.log(JSON.stringify(m.pickWeek(rows, today, m.readLedger(m.LEDGER_PATH)), null, 2));
});'
```

It prints `{ week, row }` or `null`. The rule: the lowest week not already in the ledger
(`~/.local/share/reel-engine/anatomy-weekly.json`; any entry counts as handled, even a PR the coach closed) whose
Film By date is at most 24 days away, past dates included; Posted rows and rows without a usable Film By are skipped.

If it prints `null`: record nothing, notify "nothing due" and stop.

## 2. Read the idea

Read the "Video Ideas" tab of the same spreadsheet and find the row matching the picked row's Idea (match on the
Topic/Idea or Title column). From it work out the shot: the movement, the Ideal pattern and the fault patterns, the
camera, what glows, and which muscles change. **The row wins**: where the row (cues, foot pressure, what counts as
the fault) disagrees with the studio or with your own expectation, follow the row and say so in the PR. If the row is
thin or contains "JOSH:" prompts, build what is clear and list the open questions in the PR. If no row matches, treat
it as thin: build only what the calendar idea makes clear, or if nothing is clear, stop with the "what went wrong"
notification and record nothing. Never write to the sheet.

## 3. Rows that need no anatomy

If the row needs no anatomy (for example a nutrition or breathing-only topic), write the ledger entry
`{ status: "no-anatomy", date, note }` (note: why) with `writeLedger` (step 5), send the notification "no anatomy
needed", and stop. No branch, no PR.

## 4. Build it and open the PR

1. Find the base branch: the newest studio branch that is open or merged:
   `gh pr list --repo irongangfitness13/reel-studio-engine --state all --json number,headRefName,state,createdAt,url`
   and keep the open or merged PRs whose head branch starts with `feature/anatomy`; the newest wins. Once the coach
   has merged the whole stack, the base is `main`. Run `git fetch origin` first.
2. If `tools/anatomy-studio/full/` is not on that branch (check with `git ls-tree origin/<base> tools/anatomy-studio/full/`),
   stop: say "waiting for the foundation" as the run's result and in the notification. Do not write a ledger entry
   (a ledger entry would mark the week handled, and next week must retry it).
3. Work in a separate worktree so the coach's checkout is never touched, for example
   `git worktree add -b feature/anatomy-week-<N>-<slug> ~/.cache/reel-engine-dev/weekly/week-<N> origin/<base>`
   (`<slug>` is a short kebab-case name of the idea). Do all the work inside it.
4. Build the movement and the patterns in the studio, following the existing region contract (comments at the top
   of `tools/anatomy-studio/core/state.js`; `lower/region.js`, `upper/region.js` and `full/region.js` are the
   references). Reuse existing modules; do not change the engine's rendering. Keep old links opening.
5. Add tests that each pattern moves its readings the right way (Ideal vs each fault). Run both suites from the repo
   root; both must pass:
   `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` and
   `~/.cache/reel-engine-dev/venv/bin/python -m unittest discover tests`.
6. If a browser preview tool is available, serve `tools/anatomy-studio`
   (`python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio`), open the shot and check each
   pattern looks anatomically right at a glance. If no browser tool is available, say in the PR that the shot was
   not checked visually.
7. Bump the minor version, update the studio README and the CHANGELOG (list every earlier reading that moved, and why).
8. Commit as `irongangfitness13 <350854632+irongangfitness13@users.noreply.github.com>` (set author and committer),
   with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Push the branch, and open a PR
   targeting the base branch (`gh pr create --base <base>`). Never merge, never push to `main`. The PR body says:
   which Calendar week and Video Ideas row it read; what the clip will show; the open questions (JOSH: items, anything
   the row did not say, any place the row overrode the studio); any readings that moved; whether it was checked in
   the browser. End the body with: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
9. Remove the worktree when done (`git worktree remove`), leaving the branch.

## 5. Record and notify

Record the week with `writeLedger` (read the ledger, add the entry, write it back):

```bash
cd ~/Documents/reel-studio-engine && node -e '
import("./tools/anatomy-studio/weekly/ledger.mjs").then(m => {
  const led = m.readLedger(m.LEDGER_PATH);
  led[WEEK] = { status: "pr", branch: "BRANCH", pr: "PR_URL", date: new Date().toLocaleDateString("en-CA"), note: "NOTE" };
  m.writeLedger(m.LEDGER_PATH, led);
});'
```

(replace WEEK, BRANCH, PR_URL, NOTE; status is `pr` for a PR, `no-anatomy` for step 3). Then, always as the last
action, notify the outcome:

```bash
osascript -e 'display notification "OUTCOME" with title "Anatomy weekly"'
```

OUTCOME is one of: the PR link (with the week number); "no anatomy needed" (week and reason); "waiting for the
foundation"; "nothing due"; or what went wrong (the error, in one line). Write no ledger entry for "nothing due",
"waiting for the foundation" and errors.
