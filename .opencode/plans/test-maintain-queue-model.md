# test-maintain queue model — RESOLVED (2026-12-26): pure mtime rule + Option B migration DONE

> PURPOSE: durable record of the queue-rule redesign so a post-compaction session can resume the
> decision without re-deriving it. READ THIS FIRST on resume of the queue-model thread.

## STATUS: RESOLVED + EXECUTED (2026-12-26). Owner chose **Option B**; the migration ran clean.
## RESULT — queue 1,112 → 3:
- Builder `.opencode/plans/test-maintain-delta-queue.mjs` aligned to the PURE rule: date+time marker →
  stale iff `mtime > marker-ts + 60s`; date-only marker → stale iff `mtime-date > marker-date` (the
  interim dirty-working-tree hybrid + its git/dirtySet code were REMOVED — git-free now).
- `test-maintain-backfill-migration.mjs` (one-time, RETIRE after use) re-stamped **1,109/1,109**
  backfill artifacts (mtime==2026-11-26 AND stale) to a `2026-12-26 HH:MM:SS` date+time baseline.
- The **3 genuine** post-backfill changes were LEFT ALONE and are the entire remaining queue:
  `src/components/hex-map/HexGridLayer.test.jsx`, `.../MarchingOrderPanel.cosmetics.test.jsx`,
  `.../POIPanel.test.jsx` (all mtime 2026-12-08). These need real re-maintenance.
- Command file `.opencode/commands/test-maintain.md` persisted: final model text, subagent step (e)
  now stamps `// @maintained-by-ai YYYY-MM-DD HH:MM:SS` via `date '+%Y-%m-%d %H:%M:%S'` as the LAST
  write; marker gate `grep "@maintained-by-ai $(date +%F)"` still substring-matches date+time markers.
- Post-migration builder: `total 3879 | dated-marker 3879 (timed 1109) | dateless 0 | unmarked 0 | QUEUE 3`.

## The owner's FINAL queue model (2026-12-26)
A test file is queued for re-optimization IFF: **its mtime (last-modified) is later than its
`@maintained-by-ai` marker timestamp** — i.e. the TEST FILE ITSELF was touched after test-maintain
last optimized it. Owner: "we should only care when the test file itself was last changed (through any
method other than test-maintain) compared to when it was last optimized through test-maintain."

- **SOURCE-file changes are IRRELEVANT.** "None of the 1325 source files modified matter." A source
  edit that does not touch its test changes nothing. ("Who cares if I modify a source file if I make
  no changes to its test file.")
- **Only TEST-file edits matter** — "only when someone changes that test file could they have added an
  ineffective, unneeded, or otherwise non-optimal test."
- **test-maintain's own edits never re-queue** (the lane stamps the marker as its LAST write → mtime ==
  marker → not stale).
- Owner's worked example: Jan 1 optimize (marker Jan 1) → Jan 2 source change (irrelevant) → Jan 3 test
  file edited (mtime Jan 3) → Jan 4 run: mtime Jan 3 > marker Jan 1 → QUEUE.
- **OPTION B (source→test coverage mapping) is REJECTED** — "overly complex. We do not care to link what
  source is covered by a test file." Do NOT build any source-coverage mapping. (The earlier "source-
  driven recheck" forks are DEAD.)

## The git-commit ruling (earlier; still stands)
"git commit should NEVER count as a change." The owner commits constantly as bookkeeping (content-
preserving). Verified empirically in a scratch repo: a commit leaves mtime UNTOUCHED; a real edit
advances it. So mtime is a safe change signal — commits never re-queue. The old commit-date sweep +
STAMP_COMMIT_SUBJECTS subject-exclusion patch were REMOVED from the builder.

## Builder state — `.opencode/plans/test-maintain-delta-queue.mjs`
- date+TIME markers: `mtime > marker_timestamp + 60s` → queue. (Matches the owner's model. ✓)
- date-only markers (the 3,879 legacy files): CURRENTLY an interim `DIRTY && mtime-date > marker-date`
  hybrid. **MUST be aligned to the owner's PURE rule: `mtime-date > marker-date` (NO dirty check).**
  The dirty hybrid is WRONG — it would MISS a legacy test file genuinely changed-and-committed (clean →
  skipped). The pure rule catches it. (This alignment is NOT yet done.)
- Buffer 60s (owner: "small buffer is fine"; a 1-hour buffer was REJECTED — it creates a blind spot).
- Marker format going forward: `// @maintained-by-ai YYYY-MM-DD HH:MM:SS` (date+TIME), stamped as the
  lane's LAST write. (Command-file subagent prompt step (e) must be updated to date+time — NOT yet done.)

## The legacy-backfill problem — the open decision
The owner's PURE rule run across all 3,879 files queues **1,112**. Breakdown:
- **1,109** have mtime == **2026-11-26** — the date-stamp backfill WROTE them (mtime → Nov 26) but
  stamped their OLDER real maintenance dates (markers Oct/Nov). The only "change" since the marker is
  test-maintain's OWN backfill write, not a genuine edit → FALSE POSITIVES.
- **3** have mtime after Nov 26 → GENUINE changes since the backfill. Real.

**Owner's cross-reference test (ran 2026-12-26):** of the 1,112, how many were touched by a commit in
the last 3 days (since Dec 24)? **Result: ZERO overlap.** 1,470 test files were committed in the last
3 days — those are the already-optimized ones (Dec markers, not stale); NONE of the 1,112 are among
them. (Computed against ALL commits since Dec 24, a superset of "test quality" commits, so zero against
the superset ⇒ zero against test-quality specifically.) The cross-reference does NOT shrink the backlog.

### Option A — catch-up (no migration)
Adopt the pure rule as-is. All 1,112 queue once; test-maintain re-maintains them: the 1,109 backfill
artifacts get quick "already lean" confirmations (they never genuinely changed); the 3 genuine get real
work. They gain date+time markers; the backlog drains to 0. Honest, no script, but ~1,112 lane
dispatches (one-time).

### Option B — targeted migration (RECOMMENDED to the owner; not yet accepted)
A one-time mechanical script re-stamps ONLY the 1,109 backfill artifacts (mtime date == 2026-11-26) to
a date+time baseline so they stop false-queuing. The 3 genuine changes are left alone and queue
naturally for real work. Result: queue 1,112 → 3 → 0 with ~1 script + 3 lanes instead of 1,112. The
re-stamped marker honestly means "test-maintain baselined this file as of [date]; only later changes
re-queue it" — NOT a claim of a fresh quality check; those files genuinely have not changed since the
backfill. Risk to avoid: a BLINDET re-stamp of ALL legacy files would hide the 3 genuine changes — the
migration must target only mtime==Nov-26 artifacts.

**The owner has NOT yet chosen A vs B.** (The owner's cross-reference question was probing whether the
1,112 are genuinely stale; answer: 1,109 are backfill artifacts, only 3 are genuine changes.)

## Program state (for resume)
- test-maintain PAUSED mid-batch #452. Last state-file note: 9/15 lanes complete (run2#5146–#5154,
  markers 2026-12-26 on disk), ZERO in flight, results NOT yet flushed to the ledger. **VERIFY the exact
  completed-lane set against disk markers on resume** — the recovery protocol rebuilds the queue from
  markers anyway, so the marker state on disk is the completion truth; the "9/15" was a mid-discussion
  snapshot and may be imprecise.
- Lane numbering continues from the last completed run2# on resume.
- Memory posture: local 2 + 1 REMOTE, 18 consecutive batches zero aborts.
- Tree: batch #445–#452 lane files dirty; owner commits manually; commits no longer re-queue.

## Other pending owner question
- **dnd-tools:** owner asked to "update its test-maintain command to match" — but dnd-tools has NO
  test-maintain command (only e2e-*; no @maintained-by-ai markers; no delta-queue builder; 231 test
  files). Awaiting: create one there (port command + builder), or did they mean another project/file?

## Ephemeral analysis scripts (in /tmp, re-creatable)
- /tmp/legacy-analysis.mjs — pure-mtime queue size + backfill-vs-genuine breakdown.
- /tmp/crossref.mjs — cross-reference of the pure queue vs last-3-days commits.