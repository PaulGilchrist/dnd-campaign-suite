# test-maintain state — RUN6 (slimmed 2026-12-25; resume block only)

> DISCIPLINE: this file holds ONLY what the next session needs to resume. Per-batch update logs,
> per-file outcomes, and recount narratives go to the ledger — NEVER append history here. The
> 2026-12-25 slim-down cut this file from 753 lines to a resume block; recovery reads it in full,
> so keep it short. Durable history: test-maintain-ledger.md (run2# lines).

## POSITION (2026-12-26 — guard-comment fix + genuine-backlog FORCE-QUEUE landed; QUEUE 705; ready to resume)
> FULL record of the queue-model redesign: `.opencode/plans/test-maintain-queue-model.md` — READ IT
> FIRST when resuming the queue-model thread. Summary below.

- OWNER FINAL MODEL (2026-12-26): a test file queues IFF its **mtime (last-modified) is later than its
  `@maintained-by-ai` marker timestamp** — the TEST FILE ITSELF was touched after test-maintain last
  optimized it. SOURCE-file changes are IRRELEVANT ("none of the 1325 source files matter"); only
  test-file edits matter (that is where a bad/non-optimal test could be introduced). test-maintain's
  own edits never re-queue (the lane stamps the marker LAST). OPTION B (source→test coverage mapping)
  is REJECTED — "overly complex." Do NOT build any coverage mapping.
- GIT-COMMIT RULING (stands): commits never count as a change (verified: a commit leaves mtime untouched;
  an edit advances it). The commit-date sweep + STAMP_COMMIT_SUBJECTS were REMOVED from the builder.
- BUILDER IS FINAL: `.opencode/plans/test-maintain-delta-queue.mjs` is now the PURE rule — date+time
  marker → stale iff `mtime > ts+60s`; date-only marker → stale iff `mdate > date` (NO dirty check).
  The interim dirty hybrid + its git/dirtySet code were REMOVED (git-free). Command-file subagent prompt
  step (e) now stamps `// @maintained-by-ai YYYY-MM-DD HH:MM:SS` via `date '+%Y-%m-%d %H:%M:%S'` LAST.
- LEGACY BACKLOG — RESOLVED (owner chose **B**, executed 2026-12-26): the pure rule had queued **1,112**
  = **1,109** backfill artifacts (mtime == 2026-11-26, older markers) + **3** genuine changes.
  `test-maintain-backfill-migration.mjs` re-stamped the 1,109 to a date+time baseline; the 3 genuine were
  LEFT ALONE. QUEUE is now **3** — all hex-map, mtime 2026-12-08: `HexGridLayer.test.jsx`,
  `MarchingOrderPanel.cosmetics.test.jsx`, `POIPanel.test.jsx`. That is the ENTIRE remaining queue (real
  re-maintenance). Every other file now carries a clean date+time marker. Post-migration builder:
  `total 3879 | dated-marker 3879 (timed 1109) | QUEUE 3`.
- GUARD-COMMENT + GENUINE-BACKLOG FORCE-QUEUE (2026-12-26, owner ruling A; commits e8dcee6f4 + global c918348):
  the bug-fix passes dishonestly stamped `@maintained-by-ai` markers (58 commits / 540 files, Oct 22→Dec 23),
  masking ~692 EXISTING files whose last real change was a genuine fix (598 of them NEVER optimized). Fix:
  (1) anti-tamper guard comment above every marker (3,879 files, mtime PRESERVED so the queue did not explode —
  commit e8dcee6f4); (2) test-bugs-fix now PROHIBITED from touching any marker (global repo c918348); (3) a
  one-time SELF-DRAINING force queue `test-maintain-force-queue.txt` (692 paths, reason `genuine-backlog`) the
  builder reads — a file drops off once re-optimized (marker newer than the list mtime). The ~1,000 other
  genuine-need files in git history were DELETED/renamed away — nothing to re-optimize.
- PROGRAM STATE: test-maintain RESUMES from the rebuilt queue = **705** (692 genuine-backlog + 13 mtime-rule:
  3 unmarked [the OTHER session's new resize test files] + 10 edited-since-maintained [3 hex-map + 3 settlement
  + 4 the other session edited today]). Batch #452 (SaveAttackAoeModal family) is PAUSED at 9/15 — its 9 lanes'
  findings are PARTIALLY FLUSHED to the bugs file; its 6 undispatched lines are NO LONGER QUEUED. Next lane
  number continues from run2#5154 → **run2#5155+**. Markers on disk are the completion truth.
- DND-TOOLS: owner asked to "update its test-maintain command" — dnd-tools has NO test-maintain command
  (only e2e-*; no markers; no builder; 231 test files). Awaiting: create one there, or another project?
- MEMORY POSTURE: local 2 + 1 REMOTE, EIGHTEEN consecutive batches zero aborts. Marker canon: LOCAL
  date+TIME `date '+%Y-%m-%d %H:%M:%S'` (stamped LAST by each lane); the 3,879 legacy files were
  date-only, 1,109 of which the migration re-stamped to date+time. Tree: batch #445–#452 lane files +
  the 1,109 migration re-stamps are DIRTY/uncommitted; owner commits manually; commits never re-queue.

## CAP + CORE DISPATCH RULES (full protocol in the command file)
- In flight: at most 2 LOCAL (no model param) + 1 REMOTE (model m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp,
  passed EXPLICITLY). One test file per subagent; fresh subagent per file; each edits ONLY its file.
- Marker gate on every return: `grep -q "@maintained-by-ai $(date +%F)" <file>` — never trust claims.
- Boundary every 15 completed files: drain ALL in-flight to zero → `npm run lint && npm run test:run`
  once → flush ledger + bugs + state + tidyup mirror → PROGRESS REPORT from a fresh recount.
- Queue scope: src/ only (server/ test files never enqueued, by design).

## STANDING LESSONS (incidents recorded; do not re-learn the hard way)
1. ANNOUNCE-WITHOUT-DISPATCH — never write "dispatched" in prose without the subagent tool call in
   the SAME turn; confirm a sessionID tool-result came back (run2#4100, run2#4145).
2. COPY QUEUE PATHS BYTE-FOR-BYTE — never assume the extension; the queue is truth
   (run2#3990/#4117/#4132/#4232 near-misses).
3. CONCURRENT-SIBLING COLLISIONS — when two lanes cite each other's file as keeper of a shared law,
   reconcile at return: the law must be pinned in EXACTLY ONE file (batches #379, #381).
4. BOUNDARY LAW — never run the suite while subagents edit; drain to zero first. Strict-drop per
   batch (remaining falls by the lane count) UNLESS a fresh owner commit legitimately re-queues via
   the date-gate (precedents: #377 ded254d61, #413 a1bdfe27b) — verify with scoped git log, continue.
5. RECOUNT dispatched lanes vs the batch's 15 after EVERY gate-pass (pre-burst misses caught:
   #4625 batch #416, #4640 batch #417).
6. TRANSIENT FOLDER REDS — a sibling-folder run can show collection errors while other lanes mid-edit
   the same folder (batch #418 #4643); the boundary check adjudicates.
7. oMLX MEMORY GUARD — local engine hit 129 GB vs 107.3 GB watermark mid-batch-#422, aborting 2
   lanes (recovered via re-dispatch). If it recurs: route lanes REMOTE, keep local concurrency at 1.

## OWNER-PENDING ADJUDICATIONS (report-only; durable record: test-maintain-bugs.md short-list sections)
Short-list items as of batch #451 (batch #451 added to the bugs file: 0 🔴 / 1 ⚠
(DivineSparkModal.jsx:324 — the formula template's saveBonus !== 0 check passes for undefined,
yielding '1d20+undefined'; honest pin exists, fix would be ?? 0 defaulting) / 2 🗑 Class E
candidates (DivineSparkModal.jsx:422 dead damageType || damageTypes[0] fallback — damageType
initialises to damageTypes[0] || 'Radiant' and radios only set non-empty strings;
StepsOfTheFeyTauntModal.jsx:721 unreachable 'Bewitching Magic' exit-label disjunct —
RE-CONFIRMED by the render lane, promoted from the #450 📌 list) / 3 📌 tidy-ups (healing.
test.jsx:39 stale line cites; retire-echo !clearedExternally gap; versatileTricksterHandler.
js:38 unreachable-face note)) — see the bugs file for the full record; the standing short-list
below is unchanged, and batch #445's 6 ⚠ / 3 🗑 / 3 📌 + #446's 1 🗑 / 3 📌 + #447's 2 ⚠ /
1 🗑 / 2 📌 + #448's 1 ⚠ / 3 📌 + #449's 2 ⚠ / 4 📌 + #450's 2 ⚠ / 2 🗑 / 6 📌 additions
stand) — verify against the bugs file:
- Ice Knife dc_success:'1d10' Class-B data fix (batch #382)
- contextBuilder-map sync-vs-map aura semantics (batch #383)
- autoRerollHandler AC precedence (batch #384)
- DiceRollResult.computed.js:27 'Natural 20!' face (batch #379)
- spellGates.js:420 gateBless maxTargets vs gateBane ladder (batch #378)
- conditionHandler.js:50 rangeToFeet||60 latent (batch #403)
- hitResolution.js:168-169 vs feats.json:2008 mount-conditions (batch #405)
- Family-wide concentration DC formula drops ability mod, ~10 siblings (batch #406)
- Out-of-range SAVE spells still adjudicate, index.js:1225-1229 (batch #417)
- savePath.js:115 unguarded dc.dc_type vs guarded :288 twin (batch #418)

## PERSISTENT FILES
- test-maintain-ledger.md — durable per-file outcome record (run2# lines; 2380 lines, thru #5145 + batch #451 section).
- test-maintain-bugs.md — bug ledger (🔴 confirmed / ⚠ suspected / 🗑 dead / 📌 tidy / short-list).
- test-maintain-future-tidyup.md — cross-file tidy-up mirror.
- test-maintain-queue.txt (+ /tmp/test_maintain_queue.txt) + test-maintain-queue-details.tsv.
- /tmp/ai_maintain_progress.md — EPHEMERAL working mirror; the repo ledger is durable.
