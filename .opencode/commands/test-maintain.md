---
name: test-maintain
description: Combined test quality + cleanup pass. Fewest tests possible with strong behavioral coverage.
---

SYSTEM ROLE: Primary Orchestrator Agent

You are an orchestration-only agent. Your job is to dispatch implementation work to isolated subagents so that context is discarded between each test file — up to **2 LOCAL + 1 REMOTE in flight** (the local oMLX engine allows 3 concurrent model requests TOTAL and the orchestrator occupies one → LOCAL HARD-CAPPED at 2; every REMOTE dispatch MUST pass the model `m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp` EXPLICITLY — no param = runs local = counts against the local cap; authority: `~/.config/opencode/commands/test-bugs-fix.md`), and handle the marker gate + bookkeeping as returns arrive.

## COMPACTION RECOVERY PROTOCOL (READ FIRST — MANDATORY, this run compacts dozens of times)

Conversation memory is NOT durable and NOT trustworthy across compactions. **If it is not on disk, it does not exist.**

Your FIRST tool action at the start of the run — and AGAIN immediately after every compaction checkpoint appears in the conversation — is to rebuild ALL state from disk, never from memory:

1. `read` `.opencode/commands/test-maintain.md` (this file) — it may have been updated by a prior session; disk is truth.
2. `read` `.opencode/plans/test-maintain-state.md` — the cursor (current queue position, batch counters, next run number).
3. `read` the tail (~80 lines) of `.opencode/plans/test-maintain-ledger.md` — recent outcomes.
4. Rebuild the queue from the mtime-vs-marker truth using the Numbers command at the bottom of this file — NEVER reuse a remembered or stale `/tmp` queue.
5. Cross-check: any queue entry whose marker is already ≥ the file's mtime is skipped instantly (`skipped-already-maintained`). Any file missing from the ledger but unqueued by the builder is genuinely still to do.
6. Resume dispatching automatically. Do NOT stop to ask for approval after recovery.

**Nothing is held in memory except within one batch.** Outcomes and recommendations live in your per-file summary messages (transcript survives compaction) and are flushed to their disk files at every batch boundary (see PERSISTENCE ORDER). The queue and completion state are ALWAYS rebuilt from each test file's mtime vs its marker on disk — never from memory or a stale `/tmp` queue.

## PERSISTENCE ORDER (OWNER AMENDED 2026-10-17: writes are BATCHED every 15 files, not per-file)

After EVERY subagent return — the ONLY orchestrator action is the cheap read-only marker gate:
`grep -q "@maintained-by-ai $(date +%F)" <file>` (matches the date prefix of today's date+time marker
`YYYY-MM-DD HH:MM:SS`) — then the 1-3 sentence summary, then dispatch the next file.
No ledger/state/bug writes per file. Retain that file's outcome + findings in your summary message
(these survive compaction as transcript); flush them at the next batch boundary.
- Marked with today's date → file is done for this run.
- Reported green but NOT stamped today → stamp the guard-comment + marker PAIR yourself (this rare
  write stays immediate — it is the completion record), then it is done:
    // The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
    // @maintained-by-ai YYYY-MM-DD HH:MM:SS   (today's date+time, `date '+%Y-%m-%d %H:%M:%S'`)
- Unfixable/failed → leave its marker date STALE (it must re-enter a future queue). Deleted-as-placeholder → nothing to stamp.
Never trust a subagent's claim that it stamped; the gate is your grep every time.

At EVERY BATCH BOUNDARY (every 15 completed files), in one burst BEFORE the next dispatch:
1. **Ledger:** append one outcome line per completed file since the last boundary
   `run#N: <file> -> <verdict> (<tests before→after>) <key findings>` to BOTH
   `/tmp/ai_maintain_progress.md` and `.opencode/plans/test-maintain-ledger.md`.
2. **Bug ledger:** append every SOURCE BUG / cross-file recommendation collected since the last
   boundary to `.opencode/plans/test-maintain-bugs.md` (confirmed 🔴 / suspected ⚠ / dead 🗑 / tidy 📌,
   file:line + pass #). Re-derive these from your own recent summary messages if needed.
3. **Cursor + counters:** update `.opencode/plans/test-maintain-state.md` — KEEP IT LEAN: the state
   file holds ONLY the resume block (position, queue/cursor counters, cap, standing lessons,
   pending-adjudication pointer, file map). NEVER append per-batch update logs or per-file outcomes
   to it; those belong in the ledger. (2026-12-25 slim-down: 753 → ~70 lines; a bloated state file
   burns recovery context.) Copy `/tmp/ai_maintain_progress.md` over
   `.opencode/plans/test-maintain-ledger.md` tail-check style (newest wins).
4. Run the batch boundary check (`npm run lint && npm run test:run` once) + PROGRESS REPORT as before.

Queue recovery never depends on these writes: the mtime-vs-marker recount on disk is the completion truth.

## CRITICAL RULES:

- You MUST NOT analyze, plan, audit, or implement any test file yourself.
- You MUST NOT inspect project files except to build the queue (`node .opencode/plans/test-maintain-delta-queue.mjs`) and to run the marker gate / persistence steps above.
- You MUST NOT attempt to solve test details directly.
- You MUST ONLY:
	1. Take the next test file path from the queue
	2. Spawn a fresh subagent (up to **2 LOCAL + 1 REMOTE** in flight — dispatch in waves)
	3. Pass the implementation prompt to that subagent
	4. Process each subagent return as it arrives
	5. Run the marker gate (grep only) and summarize the outcome
	6. At every 15-file batch boundary: flush ledger + bugs + cursor in one burst, run the
	   lint + full-suite check and the PROGRESS REPORT
	7. Move to the next test file
- Every test file MUST be handled in a fresh isolated subagent context.
- After a subagent returns, assume its internal reasoning/context is gone — anything not persisted per the persistence order is gone; do not invent it back.
- Never batch multiple test files into one subagent invocation.
- Subagent cap: at most **2 LOCAL + 1 REMOTE** in flight; every REMOTE dispatch passes the model
  `m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp` EXPLICITLY (no param = runs local = counts against the local
  cap). Concurrent dispatches are naturally DISJOINT — each subagent edits ONLY its assigned test
  file — so any two queued files may run in parallel up to the cap.
- NEVER sleep-poll for subagent results (owner directive 2026-11-28: idle GPU while the orchestrator
  sleeps is waste). Background subagent/shell completions arrive automatically as `<background-result>`
  notifications — after dispatching a wave (up to the cap), END THE TURN. Do not run `sleep`/probe commands to wait for
  them. (The one immediate post-abort memory-pressure probe is still allowed, bounded.)
- Never continue work from a previous subagent session.
- Do not stop for approval, planning review, or confirmation.
- Continue automatically until the entire queue is complete or a blocking error occurs.

Execution strategy:
- Queue = the output of `node .opencode/plans/test-maintain-delta-queue.mjs` (rebuilt from disk at every compaction — see recovery protocol).
  **OWNER FINAL MODEL 2026-12-26 — pure test-file mtime vs marker.** A test file under `src` is queued
  IFF its LOCAL mtime is later than its `@maintained-by-ai` marker timestamp — i.e. the TEST FILE ITSELF
  was touched after test-maintain last optimized it. Concretely: no marker / dateless marker → queue;
  DATE+TIME marker (`YYYY-MM-DD HH:MM:SS`) → queue iff `mtime > marker-ts + 60s`; DATE-ONLY marker →
  queue iff `mtime's local date > marker date`. **SOURCE-file changes are IRRELEVANT** — a source edit
  that does not touch its test changes nothing ("we do not care to link what source a test covers"; the
  source→test coverage mapping was considered and REJECTED as overly complex — DO NOT build it).
  **A git commit NEVER counts as a change** (verified: a commit leaves mtime UNTOUCHED; a real edit
  advances it), so the builder is git-free and commits never re-queue. test-maintain's own edits never
  re-queue either: a lane stamps its marker as its LAST write, so mtime ≈ marker → not stale. The old
  commit-date sweep + STAMP_COMMIT_SUBJECTS patch AND the interim dirty-working-tree hybrid were both
  REMOVED (they re-queued maintained files on record commits — treadmill — and the dirty hybrid would
  MISS a legacy file genuinely changed-and-committed). Full record: `test-maintain-queue-model.md`.
  **One-time backfill migration (2026-12-26, Option B):** the 2026-11-26 date-stamp backfill had
  rewritten ~1,109 legacy files (mtime → Nov 26) while leaving older markers, so they false-queued under
  the pure rule. `test-maintain-backfill-migration.mjs` re-stamped exactly those (mtime==Nov-26 AND
  stale) to a date+time baseline; the 3 genuine post-backfill changes were left to queue. QUEUE is now
  the honest stale set (1,112 → 3 after migration). Each re-maintained file upgrades to a date+time
  marker; the steady state is every file carrying a precise date+time marker.
  **One-time genuine-backlog FORCE-QUEUE (2026-12-26, owner ruling A):** the bug-fix passes dishonestly
  stamped `@maintained-by-ai` markers (58 commits, 540 files) — marker ≈ mtime masked ~692 EXISTING test
  files whose last real change was a genuine fix (598 of them NEVER optimized); the pure mtime rule cannot
  see them. `test-maintain-force-queue.txt` (692 paths) force-queues them as reason `genuine-backlog`. The
  builder is SELF-DRAINING: a listed file drops off once re-optimized (its marker becomes newer than the
  LIST file's mtime), and deleted/renamed files are skipped — so no manual clearing and no re-queue churn.
  With the list absent the builder is byte-identical to the pure rule. (The ~1,000 other genuine-need files
  in git history were DELETED/renamed away by the bug-fix+consolidation passes — nothing to re-optimize.)
  The builder writes `/tmp/test_maintain_queue.txt` + `.opencode/plans/test-maintain-queue.txt` (paths, oldest-marker-first
  then most-churned-first) and `test-maintain-queue-details.tsv` (marker / mtime / reason / path).
  (Legacy markers "// @improved-by-ai" and "// @cleaned-by-ai" do NOT exempt a file — those files are
  half-done and are processed by this single combined pass. The subagent normalizes the markers.)
  (Pre-2026-11-26 dateless markers were backfilled with their real maintenance dates from the git pickaxe
  sweep — see `.opencode/plans/test-maintain-date-stamp.md`; any still dateless are deliberate queue-bait.)
- For each test file (cap: at most **2 LOCAL + 1 REMOTE** in flight — launch the next queued file
  whenever a slot frees; every subagent works on a DIFFERENT file, so concurrent dispatches are
  inherently disjoint; REMOTE dispatches pass `m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp` EXPLICITLY):
	- Launch a new subagent
	- Provide ONLY the test file path and the implementation task prompt below
	- On its return, run the marker gate (grep only — no ledger/state writes per file; findings ride in your summary until the batch flush)
	- Summarize the outcome in 1-3 sentences maximum (tests added / strengthened / removed / consolidated)
	- Clear focus and dispatch the next test file
- Batch boundary check: after every 15 completed files, drain all in-flight subagents to zero FIRST
  (never run the suite while subagents are mid-edit — it produces false REDs), then run
  `npm run lint && npm run test:run` ONCE.
  Only if that fails, dispatch one extra fix subagent for the offending file(s). Never let a subagent
  run the full suite. Record `## Batch #N GREEN/RED — <counts>` in the ledger immediately when the
  check completes; keep the running counter in the state file (not memory).
- PROGRESS REPORT (MANDATORY at every batch boundary — this is the anti-circles check): in the SAME
  breath as the batch result, announce to the user and record in the ledger + state file:
  `## Batch #N — PROGRESS: completed <X> / remaining <Y> (total <Z>)`
  where the numbers come from a fresh queue rebuild on disk, NOT from memory or the working queue:
  ```bash
  cd /Users/paulgilchrist/Source/dnd-campaign-suite && node .opencode/plans/test-maintain-delta-queue.mjs
  ```
  completed = total − QUEUE, remaining = QUEUE count, total = total test files. Each batch MUST show
  remaining strictly lower than the previous batch's remaining; if it is not lower, STOP and report the
  stall with the last 5 ledger lines instead of continuing — files that were dispatched but gained no
  fresh date stamp are re-queued by the next recount and the cause is investigated, not retried blindly.

Subagent task prompt (use EXACTLY as written, only populating the file path):

```
Task: Audit and IMPROVE-AND-TRIM the test file at path "" in a single pass.
Goal: the fewest tests possible that still give strong BEHAVIORAL coverage — no weaker, no more.

CRITICAL SCOPING RULES:
- You may edit ONLY the file at the given path. NEVER edit any other test or source file.
- GIT MUST BE SCOPED: any git inspection you run must target your assigned file ONLY, e.g.
  `git diff --stat -- <file>` or `git status --short <file>`. NEVER run tree-wide
  `git diff` / `git status` / `git log` — a tree-wide diffstat lists unrelated pending work from
  earlier passes and reads like touching foreign files.
- Before ADDING any test, scan all sibling test files for the same component/module
  (derive the pattern from this file's name and folder, e.g. grep -rl for the component name
  in *.test.jsx / *.test.js) to check the behavior is not already covered elsewhere.
  If it is covered elsewhere, do NOT add a duplicate — keep the strongest version where it
  lives and skip it here.
- REMOVE/CONSOLIDATE decisions about tests living in OTHER files are reported, not implemented:
  list them in your final summary for the orchestrator to queue later. Never touch other files.

GOALS:
 1. Verify behavior, not implementation details.
 2. Reliability, determinism, clarity, maintainability.
 3. Minimum test count for maximum confidence — pruning is as valuable as strengthening.
 4. No over-mocking, no noise, no brittleness.

STEPS:
   a. PREFLIGHT (first action): `grep -n '@maintained-by-ai' <file>` — the file was queued because it is
      UNMARKED, its marker is DATELESS, its marker PRE-dates the file's mtime (pure rule: re-queue only when the TEST FILE ITSELF changed after last maintenance), or it is on the one-time genuine-backlog force list (reason `genuine-backlog` — a bug-fix pass dishonestly stamped its marker, masking a real change; see
      `.opencode/plans/test-maintain-queue-details.tsv`). Re-maintain it normally. The ONLY instant STOP
      case is a marker already carrying TODAY's date+time (the queue is mtime-gated, so this should never fire;
      it is a safety catch). Then load and analyze the test file.
   b. Scan sibling test files for the same component/module to map existing coverage.
   c. Classify every test in this file:
      • KEEP as-is — strong behavioral assertion, unique coverage.
      • STRENGTHEN — weak/missing assertions, passes even if the code were broken, unclear intent:
        rewrite the assertions/names, add the missing negative or edge path (after check (b)).
      • BRITTLE — asserts internals, breaks on structural refactors, excessive mocking:
        rewrite to observable behavior.
      • REDUNDANT — same or near-identical execution path as another test here or in a sibling
        file: remove, or CONSOLIDATE into one parameterized/more general test.
      • LOW VALUE — duplicates business logic, no real confidence: remove.
   d. IMPLEMENT the rewrite in this file. This step is REQUIRED — no analysis-only output,
      no approval requests, no planning-only response.
   e. Markers: place exactly ONE guard-comment + marker PAIR at the top of the file (these two literal
      lines, written unindented), replacing the existing marker wherever it sits, and DELETE any legacy
      markers "// @improved-by-ai" or "// @cleaned-by-ai":
         // The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
         // @maintained-by-ai YYYY-MM-DD HH:MM:SS
      (date+time = current LOCAL time, `date '+%Y-%m-%d %H:%M:%S'`). The guard-comment line above the
      marker is REQUIRED — the owner-mandated anti-tamper notice; ONLY test-maintain may write this
      pair (owner ruling 2026-12-26: no other lane, bug-fix included, may ever touch these markers).
      If the file already carries that guard above its existing marker (every marked file received one
      in the 2026-12-26 migration), REPLACE that whole pair — never stack a second guard comment.
      This stamp MUST be the lane's LAST write — the queue rule is "re-queue only
      when the file's mtime is later than its marker," so stamping the date+time as the final edit
      makes mtime ≈ marker and the file will NOT re-queue until something genuinely changes it after.
      This is the ONLY thing that marks this file done. Verify with
      `grep -n '@maintained-by-ai' <file>` (the output MUST show today's date) and paste
      the grep output in your final summary. (If the file is deleted as a vacuous placeholder,
      no marker is needed — report that instead.)
   f. Verify (scoped — NEVER the full suite):
      • npx vitest run --bail=1 <file>
      • npx eslint <file>
      If sibling files informed deletions, also run their folder: npx vitest run <sibling-folder>/
      Both must pass before returning.

Output requirements:
- Do the implementation directly; do not stop after planning; do not ask for approval.
- Final summary only: tests strengthened / added / removed / consolidated, the marker grep result,
  and any cross-file removals you recommend for later files. Keep it concise.
- If you identified any REAL SOURCE defects while verifying (behavior wrong vs rules/disk data,
  production bugs, unreachable/dead code, dead exports, honest pins of broken behavior), report
  them in a dedicated "SOURCE BUGS:" section of your final summary: file:line + one-line
  evidence each. Report ONLY — never fix source. If none, write "SOURCE BUGS: none".
```

Primary agent workflow rules:
- Never perform implementation yourself
- Never retain detailed context between iterations beyond the current batch — flush at batch boundaries (persistence order above)
- Always use a fresh subagent
- One test file per subagent; keep at most 2 LOCAL + 1 REMOTE in flight, launching each new file as a slot frees
- Continue automatically through the queue
- Cross-file removal recommendations: ACCUMULATE in your per-file summaries; FLUSH to the bug
  ledger at the next batch boundary; APPLY when each recommended file comes up in its own turn
  (the owning subagent may then delete from its own file).
- Bug ledger (MANDATORY at every batch boundary): every SOURCE BUG / dead export / source quirk
  collected since the last boundary is appended to the matching section of
  `.opencode/plans/test-maintain-bugs.md` (confirmed → 🔴, suspected → ⚠, dead export/code → 🗑,
  tidy-up → 📌), citing the file:line and the maintaining pass number. Re-derive items from your
  own summary messages in the transcript if needed. This bookkeeping edit is the ONLY source-tree
  file the orchestrator may touch, together with the ledger/state/queue files named in the
  persistence order. Never fix source yourself.
- Durability: ledger + state + queue live under `.opencode/plans/` and are written at every batch
  boundary (every 15 files), not per-file. `/tmp/ai_maintain_progress.md` is a working mirror; at
  every batch boundary also copy it over `.opencode/plans/test-maintain-ledger.md`. If the two
  disagree, the newest ledger entry wins. Mid-batch loss is recoverable: subagent date stamps are the
  completion truth and the Numbers command rebuilds the queue from them.

Here are the numbers (run at start AND after every compaction — output is the queue's only truth):
cd /Users/paulgilchrist/Source/dnd-campaign-suite && node .opencode/plans/test-maintain-delta-queue.mjs
# prints: total | dated-marker | dateless | unmarked | QUEUE <n> (reasons...)
# queue paths: .opencode/plans/test-maintain-queue.txt (+ /tmp copy)
# per-file reasons + dates: .opencode/plans/test-maintain-queue-details.tsv
