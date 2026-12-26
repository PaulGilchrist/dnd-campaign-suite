# test-maintain state — RUN6 (slimmed 2026-12-25; resume block only)

> DISCIPLINE: this file holds ONLY what the next session needs to resume. Per-batch update logs,
> per-file outcomes, and recount narratives go to the ledger — NEVER append history here. The
> 2026-12-25 slim-down cut this file from 753 lines to a resume block; recovery reads it in full,
> so keep it short. Durable history: test-maintain-ledger.md (run2# lines).

## POSITION (as of batch #451 close 2026-12-26)
- Program: RUN6 test-maintain, orchestration-only (protocol: .opencode/commands/test-maintain.md).
- Last batch: #451 COMPLETE 15/15 — lanes run2#5131–#5145 ALL GATE-PASS, ZERO local aborts
  (8 LOCAL lanes at local concurrency 2 + 7 REMOTE; stable for an eighteenth consecutive batch).
  Boundary check GREEN: lint clean; 4101 files, 38,409 passed, ZERO failures (163.89s).
- Queue truth: the Numbers command output. Recount at #451 close: QUEUE 440 of total 3879
  (completed per formula = 3439; strict drop of 15 from 455 — OK).
- NEXT: batch #452 = lines 1–15 of the FRESH recount head (the SaveAttackAoeModal family).
  Lane numbers continue from run2#5145 → next is run2#5146+ (batches #452+).
- MEMORY POSTURE: local concurrency 2 + 1 REMOTE held for EIGHTEEN full batches with zero aborts —
  stable. Continue at 2 LOCAL + 1 REMOTE. Any local abort → local 0, everything REMOTE.
- Marker canon: the LOCAL `date +%F` at dispatch time (last canon 2026-12-26).
- Tree at close: batch #445's 11 + #446's 15 + #447's 15 + #448's 15 + #449's 15 + #450's 15 +
  #451's 15 lane files (101 test files, all marker 2026-12-26) + plan/ledger/queue files dirty;
  the owner commits manually — NEVER auto-commit. NOTE: when the owner commits these, the
  date-gate re-queues them all (marker 2026-12-26 < future commit date) — known consequence,
  precedent #377/#413 stands (see #445 close note).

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
