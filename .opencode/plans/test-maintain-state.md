# test-maintain state — RUN7 (slimmed 2026-12-25; resume block only)

> DISCIPLINE: this file holds ONLY what the next session needs to resume. Per-batch update logs,
> per-file outcomes, and recount narratives go to the ledger — NEVER append history here. The
> 2026-12-25 slim-down cut this file from 753 lines to a resume block; recovery reads it in full,
> so keep it short. Durable history: test-maintain-ledger.md (SLIMMED 2026-12-28 — holds the RUN7 session totals + history spine; the pre-slim per-file chronicle is in git).

## POSITION (2026-12-28 — RUN7 SESSION-END; resume block)
> TRANSIENT-STATE LAW (owner 2026-12-27): operational state that changes with time and circumstance — freeze/unfreeze, in-flight counts, gate skew, dirty-tree contents — is NEVER persisted here; it lives in the conversation and is rebuilt from disk truth (Numbers command + date stamps) at recovery. This block holds only durable resume facts.
> INCIDENT — RESTORE (RUN7 batch #500, 2026-12-28 22:38): lane #500-#16's final write GUTTED `MapContextSync.dedupe.test.jsx` to a 2-line marker pair (its 4/4 + folder 705/705 verifications were genuine BEFORE the write; the stamp write replaced the whole file; its final grep looked identical in both states). Orchestrator repaired: `git show HEAD:` (read-only) content restore, verified 6/6 GREEN (the HEAD state the #499 boundary suite ran GREEN over), file honestly re-queued at line 1 (edited-since-maintained: mtime 22:38:19 > marker 2026-12-26). **SESSION EDIT FENCE bars a same-session re-dispatch (a re-dispatch would REPORT, not edit — wasted); the end-of-session SWEEP MUST NOT STAMP THIS FILE — its in-window mtime is the RESTORE write, not a maintenance pass; a FUTURE session's maintenance pass clears it (and redoes the lost 6→4 trim; the null-stamp sibling's "(6 tests)" header census note rides that turn).** The MapDescriptionPanel lane's "delete or fill" recommendation (#500-#17) is MOOT — superseded by the restore. **SWEEP EXECUTED AT SESSION-END: the exception was OBSERVED — the file was NOT stamped (its in-window mtime is the restore write); the exception line above is the standing protection until a future session's real maintenance pass clears the file (at which point its stamp is genuine and the exception retires).**
> QUEUE snapshot (informational — REBUILD via the Numbers command at every resume, never from this line): 25 remaining of 3910 at the SESSION-END post-sweep recount (2026-12-28 ~22:48; 23 edited-since-maintained incl. the restored dedupe at line 1 + 2 genuine-backlog; unmarked 0; force-list self-drained 99→2). RUN7 SESSION-END totals: 118 gate-passes (#498: 27, #499: 67 — LATE-FIRED boundary, deviation recorded in the ledger, #500: 24 — session ended per owner directive at 24, the 25-boundary not reached, the session-end burst ran instead per the RUN6 #497 precedent); queue 163 → 25; boundary suites GREEN ×2 (#498: 4137/38248 192.04s; #499: 4137/38192 221.14s) + session-end suite (result recorded in the ledger on completion); ZERO worked-file re-queues across all three batches (the invariant held unconditionally — verified at every rebuild); sweep = 1 documented exception (the restored dedupe — NOT stamped) otherwise NO-OP. RUN6 history: 101 gate-passes (#492-#497), 6 boundary suites GREEN, committed by the owner (8af6a89c2).
> MARKER LAW (owner ruling 2026-12-27 — supersedes the 2026-12-26 clause at test-bugs-fix.md:40): ALL test-maintain lanes — maintenance AND fix — stamp @maintained-by-ai date+time as their LAST write; a fix lane's edit is test-maintain's OWN edit and never re-queues ("process each file once … NEVER if it is test-maintain itself that modified it"). EXCEPTION: never stamp no-marker / dateless-marker / force-list (genuine-backlog) files — only a real maintenance pass clears those. Full ruling: test-maintain-queue-model.md.
> STANDING SESSION-WINDOW SWEEP (owner ruling 2026-12-27): MANDATORY at session end — when the owner tells the command to END and prepare for a new session, the end-of-session flush removes EVERY test file the session worked on from the queue, so the next session never re-optimizes them (also run at every batch boundary for honest PROGRESS numbers). Mechanism: stamp queued `edited-since-maintained` files whose mtime is later than the session start — while the command runs, nothing else touches the code, so in-window queue entries are necessarily test-maintain's own. NEVER sweep no-marker/dateless/force-list files (never-processed — only a real maintenance pass clears them). Run BEFORE the final recount. Protocol: test-maintain.md boundary section.
> SESSION EDIT FENCE (owner ruling 2026-12-27): during a session anything with `edited-since-maintained` is never edited again that session — AT MOST ONE edit pass per test file per session, by any lane (no re-dispatch / follow-on edits to a file already worked on; mid-session stamp failures are swept, not re-edited; session-start external backlog may receive its one processing pass, then fenced). Protocol: test-maintain.md.
> NEXT SESSION FIRST ACTIONS: resume = DISPATCH from the rebuilt queue head — LINE 1 IS THE RESTORED `MapContextSync.dedupe.test.jsx` (the RUN7 fence was session-specific; a future pass clears it: re-maintain, redo the lost 6→4 trim, ride the null-stamp "(6 tests)" census note, and its genuine stamp retires the sweep exception). Then the queue's remaining 24 (22 edited-since + 2 genuine-backlog). NO deferrals remain; NO pending resume lanes. Bug-ledger follow-ons #480-#500 await the test-bugs-fix stream — report-only, dispatched at their turn: the RUN6 set (4 adjudicated FIX items [3 Class E dead exports + server/routes/npcs.js:55 bulk-lane trim] + trackedResources.js:238 Class A + conditionDisplay.js:24 Class E + DeleteConfirmModal style-bleed coverage gap + ghost-no-chips sole-home verification + stale comment refs + hpModifier dual-duty note + the stray-source-marker collective owner ruling) + the #498 additions (🔴 catalogItems.js:93 asymmetric magic-catalog guard — Class A family, reuse catalogArray(); ⚠ saveAttackHandler range-fallback STALENESS CANDIDATE — verify the 30/10 branch at intake; ⚠ warpingImplosionHandler.test.js:237 same-family; 📌 encounterDeploy pluralization; 📌 handle-2.test.js:446 mock-call-arg; stray-marker instances 7-9) + the #499 additions (🔴 PartyInventory.jsx:239 Class C family extension — the move-modal qty leg never migrated to the landed item-qty-gate ruling; 🗑 Initiative.css:1482-1486 dead rule; 🗑 itemSprites.js:21 WIDE_SPRITE_TYPES dead export; wolf-aura:12-13 stale header; retire-echo:46 stale mock; AiWorldConsole.test.jsx unmocked-seam hazard + date-only marker; stray-marker instances 10-11; useDeleteRequest.requestDelete rename candidate) + the #500 additions (🗑 monsterAbilityUses.js:18 AT_WILL_USES_SENTINEL dead export; 🗑 characterFileName.js:26 dead default export; 🔴 useCharacterManagement.js:300-306 impure updater — extract the side effect + hazard pin; 🗑 senseUtils.js:43-47 local duplicate + dead export; 📌 senseUtils.js:92 JSDoc typo; stray-marker instances 12-13; ma0853:2 malformed marker; null-stamp:16 census note; useCharacterManagement.test.js:495 Frodo echo; MA-1920 optional Godzilla description byte-lock; EffectAdder.jsx coercion CLOSED-as-by-design record; MapContextSync.jsx:36-39 documented caveat; #799 + hex-gate informational records). Fix lanes stamp per the 2026-12-27 marker law (force-QUEUE status via TSV/self-drain, NOT force-list file membership); the session-window sweep + edit fence apply (the dedupe sweep exception retires once it is genuinely maintained). Standing cap: 2 LOCAL + 1 REMOTE (MEMORY-DOWNGRADE LADDER owner 2026-12-27: abort at 2 LOCAL → 1 LOCAL; further abort → 0 LOCAL + 1 REMOTE; a NEW session/compaction is a MEMORY-RESET → 2 LOCAL restored). NEW LESSON CANDIDATES for the next session's recovery: (1) verbatim fresh-read line+path at compose time (the #499 path-derivation event); (2) a lane's final write can GUT a file — the gate's marker grep looks identical in both states, so the boundary suite (or a scoped collection check on suspicion) is the catcher (#500-#16); (3) Grep results implying line numbers beyond a file's length are phantom — re-verify via shell (#500-#14).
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
  LEFT ALONE. Post-migration builder: `total 3879 | dated-marker 3879 (timed 1109) | QUEUE 3`.
- GUARD-COMMENT + GENUINE-BACKLOG FORCE-QUEUE (2026-12-26, owner ruling A; commits e8dcee6f4 + global c918348):
  the bug-fix passes dishonestly stamped `@maintained-by-ai` markers (58 commits / 540 files, Oct 22→Dec 23),
  masking ~692 EXISTING files whose last real change was a genuine fix (598 of them NEVER optimized). Fix:
  (1) anti-tamper guard comment above every marker (3,879 files, mtime PRESERVED so the queue did not explode —
  commit e8dcee6f4); (2) test-bugs-fix now PROHIBITED from touching any marker (global repo c918348); (3) a
  one-time SELF-DRAINING force queue `test-maintain-force-queue.txt` (692 paths, reason `genuine-backlog`) the
  builder reads — a file drops off once re-optimized (marker newer than the list mtime). The ~1,000 other
  genuine-need files in git history were DELETED/renamed away — nothing to re-optimize.
- PROGRAM STATE: 2026-12-27 — ADJUDICATION BATCH EXECUTED + PERSISTED: gated.md "ADJUDICATION BATCH 2026-12-27" is the authoritative ruling record (25 FIX dispatch-lanes + 2 RECORD close-as-by-design + 2 VERIFY-FIRST + 2 OWNER true-forks; it SUPERSEDES the per-batch triage for routing). The self-adjudication guidance (BOOK > DATA > CODE + landed doctrine + never-defer + the 2026-12-23 triage-doctrine correction) is persisted in the command file (test-maintain.md SELF-ADJUDICATION GUIDANCE). PROCESS (owner ruling 2026-12-28): a 2-command QUALITY CYCLE — `test-maintain` = TEST OPTIMIZATION ONLY (optimize test files + discover/adjudicate source bugs, recording a FIX/SKIP/OWNER/CLOSED ruling per item; NEVER edits source), `test-bugs-fix` = the SOLE fix engine (executes the FIX rulings); run SEQUENTIALLY, never concurrently. Owner's standing goals: EVERY test file optimized (fewest tests, strongest coverage) + ZERO real bugs (cosmetic 📌 INCLUDED) pushed until the backlog clears. Cycle: maintain sweeps → bugs-fix fixes → owner decides feature-or-repeat; a new feature feeds the next sweep automatically (its test edits bump mtime → re-queue). The 2026-12-27 SHORT-LIST RE-ADJUDICATION is FULLY LANDED (all 18 lanes done by #481; #30 aura + #31 concentration-DC resolved) — gated.md is now lineage, not a live work queue. Markers on disk are the completion truth.
- DND-TOOLS: owner asked to "update its test-maintain command" — dnd-tools has NO test-maintain command
  (only e2e-*; no markers; no builder; 231 test files). Awaiting: create one there, or another project?
- MEMORY POSTURE: standing cap 2 LOCAL + 1 REMOTE (REMOTE model m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp passed EXPLICITLY). The oMLX memory-guard lesson (#7) is an INCIDENT-RESPONSE prescription only — after a memory-guard abort: verify-first what the dead lane left on disk, then step the MEMORY-DOWNGRADE LADDER (owner 2026-12-27): an abort at 2 LOCAL drops to 1 LOCAL + 1 REMOTE; a FURTHER abort at 1 LOCAL drops to 0 LOCAL + 1 REMOTE (REMOTE-only floor — REMOTE never steps down; the floor stops dispatch and alerts the owner). Freeze/unfreeze state is circumstance — never persisted (owner 2026-12-27: it "changes with time and circumstance").

## CAP + CORE DISPATCH RULES (full protocol in the command file)
- In flight: at most 2 LOCAL (no model param) + 1 REMOTE (model m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp,
  passed EXPLICITLY). One test file per subagent; fresh subagent per file; each edits ONLY its file.
- Marker gate on every return: `grep -q "@maintained-by-ai $(date +%F)" <file>` — never trust claims.
- Boundary every 25 completed files (owner ruling 2026-12-28: 15 → 25 — the boundary's full-suite vitest cost amortizes over more files): drain ALL in-flight to zero → `npm run lint && npm run test:run`
  once → flush ledger + bugs + state + tidyup mirror → PROGRESS REPORT from a fresh recount.
- Queue scope: src/ only (server/ test files never enqueued, by design).

## STANDING LESSONS (incidents recorded; do not re-learn the hard way)
1. ANNOUNCE-WITHOUT-DISPATCH — never write "dispatched" in prose without the subagent tool call in
   the SAME turn; confirm a sessionID tool-result came back (run2#4100, run2#4145; RECURRED run2#5181
   batch #454 — caught by the owner's in-flight check + disk marker verification, re-dispatched clean;
   when a wave is expected, verify in-flight sessions via the session-recovery skill before idling).
2. COPY QUEUE PATHS BYTE-FOR-BYTE — never assume the extension; the queue is truth
   (run2#3990/#4117/#4132/#4232 near-misses). RECURRED at the orchestrator level in batch #462
   (#5356: the queue line was .js but the dispatch prompt said .jsx — the lane SELF-CORRECTED at
   preflight via glob and reported the discrepancy; no stray artifact; disk gate clean). RECURRED
   TWICE MORE in batch #466 (#5414 mergeCtxSaveDc0 + #5415 saveDc0: the queue file, the details TSV,
   and disk ALL said .js — the dispatch prompts said .jsx; both lanes' PATH DISCIPLINE clause caught
   it with clean STOP-and-report, ZERO edits, zero stray files; the queue builder was EXONERATED by
   direct read — the error was purely orchestrator transcription). STANDING REMEDY v2: every dispatch
   prompt now names the QUEUE LINE NUMBER as the authoritative path — the lane reads that line
   directly at preflight (`sed -n 'Np' test-maintain-queue.txt`) and the QUEUE LINE WINS over the
   prompt's convenience copy; the prompt's path string is never trusted over the queue file.
   THIRD instance (batch #466, #5419 forced-success): the orchestrator wrote the convenience path
   from FAMILY MEMORY (wrong directory AND extension) — the v2 clause caught it in-prompt, but the
   "helpful" correction follow-up then SPAWNED A COMPETING SESSION: follow-ups to a LIVE lane return
   a NEW sessionID WITHOUT the original task payload (proven twice: the saveDc0 correction session
   correctly refused to guess the protocol; this one risked colliding on the same file). It was
   stopped with an explicit zero-action STOP instruction. STANDING RULE: never send a follow-up to
   a lane whose prompt already contains a self-healing clause; follow-ups are for CORRECTING STOPPED
   lanes only (and then must carry the FULL task text, per the saveDc0 precedent).
   FOURTH instance (#5426 fix lane, batch #466): a CLASS A FIX-LANE target path written from the
   reporting lane's BARE FILENAME (src/services/monsters/monsterSummon.js — the folder does not exist;
   the real file is src/services/encounters/monsterSummon.js). The lane SELF-CORRECTED (line numbers
   matched exactly) — but the dispatch was still wrong. STANDING RULE: fix-lane target paths must be
   DISK-VERIFIED (ls/find) before dispatch — never transcribed from a report's context; a report's
   bare filename is not a path.
3. CONCURRENT-SIBLING COLLISIONS — when two lanes cite each other's file as keeper of a shared law,
   reconcile at return: the law must be pinned in EXACTLY ONE file (batches #379, #381).
4. BOUNDARY LAW — never run the suite while subagents edit; drain to zero first. Strict-drop per
   batch (remaining falls by the lane count) UNLESS a fresh owner commit legitimately re-queues via
   the date-gate (precedents: #377 ded254d61, #413 a1bdfe27b) — verify with scoped git log, continue.
5. RECOUNT dispatched lanes vs the batch's 25 after EVERY gate-pass (pre-burst misses caught:
   #4625 batch #416, #4640 batch #417).
6. TRANSIENT FOLDER REDS — a sibling-folder run can show collection errors while other lanes mid-edit
   the same folder (batch #418 #4643); the boundary check adjudicates.
7. oMLX MEMORY GUARD — local engine hit 129 GB vs 107.3 GB watermark mid-batch-#422, aborting 2
   lanes (recovered via re-dispatch). RECURRED batch #459 (2026-12-26): 128.6 GB vs 109.2 GB hard
   watermark, 2 LOCAL lanes aborted (travelEventProse, abilityAdvice). Standing prescription: verify
   FIRST what the dead lane left on disk (git status scoped + vitest + marker grep — one was UNTOUCHED,
   one left a PARTIAL EDIT that passed 13/13 and was KEPT AND COMPLETED by the re-dispatch lane), then
   route the re-dispatch REMOTE and keep LOCAL concurrency at 1 for the rest of the wave — rung 1 of the MEMORY-DOWNGRADE LADDER (owner 2026-12-27): a FURTHER memory abort while at 1 LOCAL drops to 0 LOCAL + 1 REMOTE (REMOTE-only floor; the floor stops dispatch + alerts owner).
   RECURRED batch #466 (2026-12-27): 128.6 GB vs 109.2 GB hard watermark, 2 LOCAL lanes aborted
   (#5420 quiveringPalm, #5421 faerieFire); BOTH files verified UNTOUCHED (dateless markers, clean git,
   suites green) and re-dispatched (#5424/#5425) — both GREEN. The verify-first prescription held.
8. STAMP-LAST SKEW — batch #460 run2#5308 stamped its marker (00:10:38) but kept editing afterward
   (last write 00:39:03): a 28-min skew where mtime > marker+60s would have RE-QUEUED the file. The
   date-only gate check passed, so the orchestrator caught it via `stat` mtime vs marker at gate time.
   Standing rule: at every gate, compare the file's mtime against the marker timestamp — if mtime >
   marker+60s, verify-first (scoped vitest+eslint+diff) then SELF-STAMP the corrected date+time as the
   orchestrator's own last write (#5223 precedent). Lanes: the stamp truly must be the FINAL write.
9. FIX-LANE CAP COUNTING — a Class E / bug-fix dispatch counts against the 2-LOCAL + 1-REMOTE cap
   exactly like a maintenance lane. Batch #460 briefly ran 3 LOCAL (fix lane + queue lane dispatched
   while a third was in flight); self-caught, no abort resulted — but count in-flight BEFORE every
   dispatch, fix lanes included.
10. TRANSIENT STATE IS NEVER PERSISTED (owner directive 2026-12-27) — operational state that changes
   with time and circumstance (REMOTE freeze/unfreeze, in-flight counts, gate-skew stats, dirty-tree
   contents, "held at N" concurrency directives) must NOT be written to plan files: it went stale the
   moment circumstance changed and read as standing law at recovery. The state file holds ONLY durable
   resume facts (queue model, cap rule, standing lessons, adjudication pointers, file map); transient
   state lives in the conversation and is rebuilt from disk truth (queue builder + date stamps).

## OWNER-PENDING ADJUDICATIONS (report-only; durable record: test-maintain-bugs.md short-list sections)
2026-12-27 ADJUDICATION BATCH: the ENTIRE standing short-list has been SELF-ADJUDICATED — see gated.md "ADJUDICATION BATCH 2026-12-27" (authoritative). Only 2 TRUE-forks remain for the owner (#30 aura semantics, #31 concentration DC formula); the rest are ruled (25 FIX lanes queued for dispatch, 2 RECORD close-as-by-design, 2 VERIFY-FIRST for the next session). The per-batch history below is SUPERSEDED for routing (kept as evidence).
Batch #471 added 1 ⚠: ⚠ attackCalc2024.js:805-808 — the 2024 twin's F20 hole (unguarded
`str?.bonus || 0` in the fallback lane; run2#5505's report accurate about the code shape). The Class C
family-extension fix lane STOPPED with ZERO EDITS on both gates: (1) documented blessed contract —
the twin's JSDoc (:18-25) + guard-test family (attackCalc2024-abilities-guard.test.js:10-13, "the
blessed consumer contract, pinned here once per shape — fallback row on both"); (2) 4 blocking fixtures
(abilities-guard :110-127/:158-172/:174-182/:209-220 — the last pinning SILENCE, so the 5e refusal
shape fails on both row count and zero-error). The 5e census (:31-33) already fences it ("out of
fixpass#965's fence"). OWNER BINARY: (a) keep 2024 tolerant — close as by-design + amend the 5e census's
"family-extension candidate" note; or (b) rule the tolerance an oversight — authorize the test-flip +
conversion. The substance = the 5e/2024 cross-ruleset divergence at this seam.
Batch #470: ZERO new short-list additions (1 recommendation CLOSED-AS-BY-DESIGN with evidence — the
sanctuary-save module pair, orchestrator diff-investigated before filing; the hooks retire-echo family
fully resolved with verdicts in headers).
Batch #469 added 1 ⚠: ⚠ displayCreatureUtils.js:56 barkskin display-vs-enforcement AC divergence — the
barkskin branch REPLACES the entire base AC computation with the raw floor (drops armorClass +
shield/warding folds); enforcement uses floor semantics (targetAcComputation.js:86 Math.max + folds on
top); an AC-18 character DISPLAYS 16 while attacks adjudicate 18+; the spell text is a floor ("can't be
less than 16"). CharSummary.jsx:58 + its stamped test pin the SAME replace semantics -> app-wide display
policy OR app-wide divergence — semantics gate (hard gate 3), owner ruling, NOT auto-dispatched;
sharpens #466 informational (e) (same seam). The reporting lane pinned neither side.
Batch #468: ZERO new short-list additions (1 Class E closed — coverSourceLabel un-export #5457; 5
informational + 2 tidy notes recorded in the bugs file).
Batch #467 added 1 ⚠: ⚠ useSpellMetamagicGates.js:117-124 (+ the :99-107 twin before :108) —
onSkip/onTargetSelected write the type:'spell' cast-log row BEFORE the await spend; a rejected spend
leaves a PHANTOM cast-log row for a spell that never cast (no onExecute, no slot row). Pre-existing,
unchanged by the #567 latch. Commit-before-vs-after-spend ordering is a semantics call (hard gates 3/4;
the Class D log-honesty family covers stamp/type/claim corrections, not ordering changes) — owner
ruling, NOT auto-dispatched. Also: the #465 SecondaryTargetModal skip-face latch note was CONFIRMED by
run2#5444's evidence (Skip/Escape call onSkip RAW; the latch is confirm-only) — stays informational.
Batch #466 added 1 ⚠ + 1 addendum: ⚠ sanctuarySave.js:149-150/:174-175 `?? 0` folds (Class A vs Class E
shape ambiguity + the lane's own pin blocks a fix lane + unreachable in production — owner shape call).
Addendum: the run2#3984 ⚠ range_ft family was SPLIT in batch #466 — the display-seam half (MonsterAction.
jsx:297/:341) was converted under Class A by fix lane #5430 (disk-verified, family green, disclosed in
the bugs file); the resolver-seam (monsterGrantReaction.js:31) + book-silent recharge '5-6' halves remain
owner-pending UNCHANGED. Batch #463's ⚠ EncounterModal.jsx:311 role="alert" was RE-CONFIRMED on disk
(run2#5429).
Batch #464 added 1 🔴 + 2 ⚠ to the short-list: 🔴 GenerateSettlementMapModal.jsx:115 blank-seed null
passthrough (parseSeedInput('') → {seed:null} → the generator's `seed !== undefined` treats null as VALID →
mulberry32(null)→0 — EVERY unseeded settlement is the identical seed-0 town; the doc records seed:null
violating SD 2026-11-12; the terrain twin normalizes `?? undefined` (GenerateTerrainModal.jsx:67), the dungeon
twin draws its own (GenerateDungeonModal.jsx:101) — settlement is the only twin that doesn't; the test mock
masks it; NOT Class A (the refuse prescription is wrong — family-correct behavior is blank → random draw);
owner call with the terrain-twin normalization as the fix candidate; whether the generator should ALSO harden
against null is a design question). ⚠ MapsManager.jsx:1059 — onClose hides the modal but never clears
settlementGenIntent (stale pre-fill resurrects on a manual reopen; ambiguous vs the lane contract — semantics
question). ⚠ Settlements.jsx:896/:916 — the deep-link error paths call showError but the error state's only
render site is inside SettlementModal (requires modalOpen && formData); the chip is clicked from a row with
the editor CLOSED → zero user-visible feedback; the lane deliberately did not test the error legs.
Batch #463 added 1 ⚠ + 1 📌 owner-call to the short-list: ⚠ EncounterModal.jsx:311 — the `.encounter-modal-error`
leaf renders WITHOUT role="alert" while the sibling EncounterBuilder.jsx:134 includes it for the same class
(async-failure errors unannounced to screen readers; fix shape = design call; NOT auto-dispatched).
📌 OWNER CALL: rulesetSwitchPreview.js:1 carries a bare dateless `// @maintained-by-ai` marker with no guard
comment on a SOURCE FILE (grep-verified; invisible to the test-only queue builder; plausibly a dishonest-stamp
era remnant) — per the 2026-12-26 ruling no lane may touch markers; removal of the stray is an owner decision.
Batch #461 added 1 ⚠ to the short-list: MapToolbar.jsx:404-408 + Map.jsx:711-733 marker-toggle
ruler-interlock gap (Marker's onToggle lacks the rulerMode disarm Paint/Spell have; the marker branch
runs before the !rulerMode backstop whose own comment states ruler-armed canvas gestures must NEVER
mutate the map doc; ruler-armed + Marker click dual-arms both lanes — the next click mutates while
measuring. Fix shape (family interlock vs. branch reorder) is a semantics call; NOT auto-dispatched).
Batch #460 added 1 ⚠ to the short-list: TravelChallengeModal.jsx:225,229 stale pickedRoller (roster
change after a pick → roll button re-enables dispatching onRoll(index, <removed character>); low-impact
— rollChallengeApproach backstop; semantics call, NOT auto-dispatched). Batch #453 added to the bugs
file: 1 🔴 (MapsManager.jsx:636-638 same-name commit closes without
setError(null) — reachable stale-banner RS-family path) / 1 ⚠ (monsterAttackCount.js:100 latent
singular-'attack' off-by-one — no disk row hits it) / 2 🗑 Class E (monsterAttackCount.js:126 dead
MULTIATTACK_NAME exclusion; POIPanel.jsx:26-27 dead || 36 fallback) / 3 📌 (mulberry32 4-file
duplication — owner-call refactor; stale header cites in the two MapsManager rename siblings;
HexMapToolbar.test.jsx:326-329 sole-keeper PROTECTION note). Batch #451 added 0 🔴 / 1 ⚠
(DivineSparkModal.jsx:324) / 2 🗑 / 3 📌. The standing short-list below is unchanged, and batch
#445's 6 ⚠ / 3 🗑 / 3 📌 + #446's 1 🗑 / 3 📌 + #447's 2 ⚠ / 1 🗑 / 2 📌 + #448's 1 ⚠ /
3 📌 + #449's 2 ⚠ / 4 📌 + #450's 2 ⚠ / 2 🗑 / 6 📌 additions stand — verify against the bugs file:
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
- test-maintain-ledger.md — batch outcome record (SLIMMED 2026-12-28: RUN7 session totals + history spine; the pre-RUN7 per-file chronicle is in git; new batches append at the bottom).
- test-maintain-bugs.md — bug ledger (🔴 confirmed / ⚠ suspected / 🗑 dead / 📌 tidy / short-list).
- test-maintain-future-tidyup.md — cross-file tidy-up mirror.
- test-maintain-queue.txt (+ /tmp/test_maintain_queue.txt) + test-maintain-queue-details.tsv.
- /tmp/ai_maintain_progress.md — EPHEMERAL working mirror; the repo ledger is durable.