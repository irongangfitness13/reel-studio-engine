# Anatomy weekly task

You are a fresh Claude Code session on the coach's Mac, started by a schedule (Monday 06:00). You have no other
context, so this page is everything. Each run builds the Anatomy Studio shot for the next due week of the Iron Gang
Publishing Calendar and opens a pull request for the coach to review. Work alone, do not ask questions, and finish
with a macOS notification (step 5).

The repo is `~/Documents/reel-studio-engine` (GitHub `irongangfitness13/reel-studio-engine`). The studio lives in
`tools/anatomy-studio` (static ES modules; its README explains the regions). The picker and ledger are in
`tools/anatomy-studio/weekly/ledger.mjs` (Node only). The coach's checkout is only the git repo you fetch into;
never switch it, dirty it or run code from its working tree (he may be on any branch).

## Global constraints (always)

- No Anthropic API and no API keys. Never set, print or store secrets.
- Never touch `~/Documents/reel-studio`. Never write to the Google Sheet (read only).
- Never merge, never push to `main`, never switch or dirty the coach's own checkout (use a separate git worktree).
- The studio is a teaching model, not a measurement or a diagnosis. Keep that wording where it already exists; rows
  framed "coaching model, not a diagnosis" stay framed that way. Say "big-toe ball and inside heel", never "tripod".
- The Lower, Upper and Full earlier results must not change silently: any earlier reading that moves is listed in
  the CHANGELOG and the PR with the reason.
- Clips are not made by this task. It builds the shot in the studio only.
- On any failure (including an unreadable or corrupt ledger file, which is never overwritten): send the error
  notification (step 5) and record nothing in the ledger, so next week retries.

## 1. Find the base branch, then pick the week

Fetch and find the base branch: the newest studio branch that is open or merged.

```bash
cd ~/Documents/reel-studio-engine && git fetch origin --prune
gh pr list --repo irongangfitness13/reel-studio-engine --state all --limit 100 --json number,headRefName,state,createdAt,url
```

Keep the PRs that are open or merged whose head branch starts with `feature/anatomy` **and whose `origin/<head>`
still exists** (`git rev-parse --verify origin/<head>`); the newest by createdAt wins. A merged PR's branch may have
been deleted: skip those. If none qualifies (the stack is merged and its branches deleted), the base is `main`.
Call it `<base>`.

Run the picker from the base branch, not from the coach's checkout: copy the file out of git (it has no imports
besides node built-ins):

Shell variables do not persist between Bash tool calls, so every command here uses the fixed run directory
`~/.cache/reel-engine-dev/weekly/run` (written out in full each time). Wipe and recreate it now, then copy the file:

```bash
rm -rf ~/.cache/reel-engine-dev/weekly/run && mkdir -p ~/.cache/reel-engine-dev/weekly/run
cd ~/Documents/reel-studio-engine && git show origin/<base>:tools/anatomy-studio/weekly/ledger.mjs > ~/.cache/reel-engine-dev/weekly/run/ledger.mjs
```

If that fails because `tools/anatomy-studio/weekly/ledger.mjs` is not on the base (check with
`git ls-tree origin/<base> tools/anatomy-studio/weekly/ledger.mjs`), the foundation has not landed: say "waiting for
the foundation" as the run's result and in the notification, write no ledger entry, and stop. Any other failure is an
error: send the error notification and stop.

Read the Publishing Calendar with the Google Sheets connector (read only): spreadsheet
`16zj2vmBzO0BVDvtid2Plc2kg1D1zgDTTFeoxS8Cii1g`, tab "Publishing Calendar", all rows, header row first. Write the
values as JSON (an array of rows) to `~/.cache/reel-engine-dev/weekly/run/calendar.json`, then run:

```bash
node -e '
const fs = require("node:fs"), W = require("node:os").homedir() + "/.cache/reel-engine-dev/weekly/run";
import(W + "/ledger.mjs").then(m => {
  const rows = JSON.parse(fs.readFileSync(W + "/calendar.json", "utf8"));
  const today = new Date().toLocaleDateString("en-CA");   // YYYY-MM-DD, local time
  console.log(JSON.stringify(m.pickWeek(rows, today, m.readLedger(m.LEDGER_PATH)), null, 2));
});'
```

It prints `{ week, row }` or `null`. If `readLedger` throws (the ledger file is corrupt or unreadable), send the
error notification and stop: never repair or overwrite it. The rule: the lowest week not already in the ledger
(`~/.local/share/reel-engine/anatomy-weekly.json`; any entry counts as handled, even a PR the coach closed) whose
Film By date is at most 24 days away, past dates included; rows whose status starts Posted, Skipped or Cancelled and
rows without a usable Film By are skipped.

If it prints `null`: record nothing, notify "nothing due" and stop.

## 2. Read the idea

Read the "Video Ideas" tab of the same spreadsheet and find the row matching the picked row's Idea (match on the
Topic/Idea or Title column). From it work out the shot: the movement, the Ideal pattern and the fault patterns, the
camera, what glows, and which muscles change. **The row wins**: where the row (cues, foot pressure, what counts as
the fault) disagrees with the studio or with your own expectation, follow the row and say so in the PR. If the row is
thin or contains "JOSH:" prompts, build what is clear and list the open questions in the PR. If no row matches, treat
it as thin: build only what the calendar idea makes clear, or if nothing is clear, send the "what went wrong"
notification and record nothing. Never write to the sheet.

### Faults the content runs asked for

The cloud content runs write a note when a video names a fault the studio has no pattern for. Read the "Production
Queue" tab of the same spreadsheet (read only, header row first) and collect every `ANATOMY NEAR MISS: <movement> /
<fault>` in the Notes column (S). If the tab can't be read, say so in the PR and carry on.

- A near miss in the **same movement** as this week's shot: build it as one more fault pattern, only when the Video
  Ideas row or the note makes clear what goes wrong. The Video Ideas row still wins.
- Any other near miss: do not build it. List it in the PR under "Faults the content runs asked for", with its count,
  so the coach can choose.
- Skip any a pattern on the base already covers. Never put a client's name in the PR, a commit or a file: this repo is
  public.

## 3. Rows that need no anatomy

If the row needs no anatomy (for example a nutrition or breathing-only topic), record the ledger entry
`{ status: "no-anatomy", date, note }` (note: why) as in step 5, notify "no anatomy needed", and continue with the next due week as step 5 says. No branch,
no PR.

## 4. Build it and open the PR

1. **Already done?** Before building anything, look for a PR for this week left by an earlier run whose recording
   failed: `gh pr list --repo irongangfitness13/reel-studio-engine --state all --limit 100 --json headRefName,url,state` and any
   head starting `feature/anatomy-week-<N>-`. If one exists, do not build: adopt it, record it in the ledger
   (`status: "pr"`, its branch and url, note "adopted from an earlier run") as in step 5, notify its link, and continue with the next due week as step 5 says.
   If instead a remote branch `feature/anatomy-week-<N>-*` exists (`git ls-remote --heads origin 'feature/anatomy-week-<N>-*'`)
   with no PR (a crash between push and `gh pr create`), delete it with `git push origin --delete <branch>` so the
   retry's push is not rejected; it is only ever our own never-reviewed branch.
2. If `tools/anatomy-studio/full/` is not on the base (check with
   `git ls-tree origin/<base> tools/anatomy-studio/full/`), stop: say "waiting for the foundation" as the run's
   result and in the notification. Write no ledger entry (an entry would mark the week handled; next week must retry).
3. **Clear leftovers from a failed earlier run** for this week, so the retry works: in the repo run
   `git worktree prune`; if `~/.cache/reel-engine-dev/weekly/week-<N>` exists, `git worktree remove --force` it
   (and `rm -rf` it if git no longer knows it); for any local branch `feature/anatomy-week-<N>-*` (step 1 showed
   there is no PR for it), `git branch -D` it. Do not touch remote branches.
4. Work in a separate worktree so the coach's checkout is never touched:
   `git worktree add -b feature/anatomy-week-<N>-<slug> ~/.cache/reel-engine-dev/weekly/week-<N> origin/<base>`
   (`<slug>` is a short kebab-case name of the idea). Do all the work inside it.
5. Build the movement and the patterns in the studio, following the existing region contract (comments at the top
   of `tools/anatomy-studio/core/state.js`; `lower/region.js`, `upper/region.js` and `full/region.js` are the
   references). Reuse existing modules; do not change the engine's rendering. Keep old links opening.
6. Add tests that each pattern moves its readings the right way (Ideal vs each fault). Run both suites from the
   worktree root; both must pass:
   `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` and
   `~/.cache/reel-engine-dev/venv/bin/python -m unittest discover tests`.
7. If a browser preview tool is available, serve `tools/anatomy-studio`
   (`python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio`), open the shot and check each
   pattern looks anatomically right at a glance. If no browser tool is available, say in the PR that the shot was
   not checked visually.
8. Bump the version in both `pyproject.toml` and `reel_engine/__init__.py` (they must match) to the **next minor
   above the highest version anywhere**: the base and every open pull request's head, so two open PRs never share a
   number. Find the highest with:

   ```bash
   cd ~/Documents/reel-studio-engine && for r in <base> $(gh pr list --repo irongangfitness13/reel-studio-engine --state open --json headRefName -q '.[].headRefName'); do git show "origin/$r:pyproject.toml" 2>/dev/null | sed -n 's/^version = "\(.*\)"/\1/p'; done | sort -t. -k1,1n -k2,2n -k3,3n | tail -1
   ```

   (for example 1.13.0 → 1.14.0). Update the studio README and the CHANGELOG (list every earlier reading that moved,
   and why).
9. Commit as `irongangfitness13 <350854632+irongangfitness13@users.noreply.github.com>` (set author and committer),
   with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Push with
   `git push -u origin HEAD:refs/heads/<branch>` and open a PR targeting the base branch
   (`gh pr create --base <base> --head <branch>`). Never merge, never push to `main`. The PR body says: which
   Calendar week and Video Ideas row it read; what the clip will show; the open questions (JOSH: items, anything the
   row did not say, any place the row overrode the studio); the faults the content runs asked for (step 2); any readings that moved; whether it was checked in the
   browser. End the body with: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
10. Remove the worktree when done (`git worktree remove`), leaving the branch.

## 5. Record, then notify

Record first, notify second. Pass free text through environment variables (never paste it into the shell or
AppleScript source) and drop quotes, apostrophes, backslashes and backticks from it first. Read the ledger, add the
entry, write it back. `STATUS` is `pr` (a PR you opened, or an adopted one) or `no-anatomy` (step 3); set `BRANCH`
and `PR` only for `pr`, and leave them out for `no-anatomy`:

```bash
STATUS=pr WEEK=6 BRANCH='feature/anatomy-week-6-x' PR='https://github.com/...' NOTE='short note' node -e '
const e = process.env, W = require("node:os").homedir() + "/.cache/reel-engine-dev/weekly/run";
import(W + "/ledger.mjs").then(m => {
  if (!["pr", "no-anatomy"].includes(e.STATUS)) throw new Error("bad STATUS");
  const led = m.readLedger(m.LEDGER_PATH);   // throws on a corrupt file: then notify the error and stop
  const entry = { status: e.STATUS, date: new Date().toLocaleDateString("en-CA"), note: e.NOTE };
  if (e.BRANCH) entry.branch = e.BRANCH;
  if (e.PR) entry.pr = e.PR;
  led[e.WEEK] = entry;
  m.writeLedger(m.LEDGER_PATH, led);         // atomic
});'
```

(for `no-anatomy`: `STATUS=no-anatomy WEEK=6 NOTE='why' node -e ...`, no BRANCH or PR).

**One week per run, at most two.** A new PR (step 4) ends the run's work. After a `no-anatomy` outcome or an adopted
existing PR, do not stop: run the picker again (step 1's `pickWeek` command, which re-reads the updated ledger) and
handle the next due week from step 2. Handle at most 2 weeks in one run, whatever their outcomes; if the picker
prints `null` the run is finished. On any failure, notify and record nothing for that week (weeks already recorded
stay). Last, list the weeks still due after the run (the picker's next picks, treating this run's picks as handled):

```bash
node -e '
const fs = require("node:fs"), W = require("node:os").homedir() + "/.cache/reel-engine-dev/weekly/run";
import(W + "/ledger.mjs").then(m => {
  const rows = JSON.parse(fs.readFileSync(W + "/calendar.json", "utf8"));
  const today = new Date().toLocaleDateString("en-CA"), led = { ...m.readLedger(m.LEDGER_PATH) }, due = [];
  for (let p; (p = m.pickWeek(rows, today, led)); ) { due.push(p.week); led[p.week] = { status: "pr" }; }
  console.log(JSON.stringify(due));
});'
```

Then notify once, as the last action: the outcome for each week handled this run, and the weeks still due (the list
above) so the coach knows what is waiting. If the notification itself
fails, ignore it: the ledger entry stays.

```bash
OUTCOME='PR link and week, or the outcome' osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "Anatomy weekly"' -e 'end run' -- "$OUTCOME" || true
```

OUTCOME is one of: the PR link (with the week number); "no anatomy needed" (week and reason); "waiting for the
foundation"; "nothing due"; or what went wrong (the error, in one line). Write no ledger entry for "nothing due",
"waiting for the foundation" and errors.
