# test-maintain ledger

> **PURPOSE:** append-only record of per-batch maintenance outcomes. Protocol (`.opencode/commands/test-maintain.md`): lanes report into the `/tmp/ai_maintain_progress.md` scratch; each boundary/session-end burst appends that scratch to THIS file; recovery tail-reads the newest section (newest wins). New batches: append fresh sections at the BOTTOM of this file.
> **SLIMMED 2026-12-28 (owner directive — remove completed items; keep only what's needed going forward):** every per-file run-line through RUN6 batch #497 and the RUN7 #498–#500 per-file lines were removed as COMPLETED work. The RUN6-and-earlier chronicle is COMMITTED — recover via `git log -p -- .opencode/plans/test-maintain-ledger.md` (HEAD held 3,918 lines, ending at `SESSION TOTALS (RUN6 #492-#497)`). The RUN7 per-file lines were uncommitted at slim time; their essentials are preserved in the RUN7 SESSION TOTALS below plus `test-maintain-state.md` (resume block, standing lessons #1–#10 — the canonical register, incident records) — and in each maintained test file's own git diff.

## HISTORY SPINE (notable events only — per-batch detail: git)

- **RUN6 #353–#451 (2026-12-23→26):** 15-file batches, ~99 boundary suites, all GREEN except three closed RED arcs: #431 TeleportModal waitFor race (fix lane → re-check GREEN) · #453 App.sheet-deeplink flake (fixed at #454) · #458 AiDressButton flake (fixed at #459). #445: owner commit 4de7f774d legitimately re-queued 334 files (date-gate; strict-drop exception invoked). #452 partial (owner pause). #459: two oMLX memory-guard aborts (Lesson #7 verify-first recoveries).
- **OWNER RULING 2026-12-26:** queue-rule fix → the pure-mtime + genuine-backlog force-queue model (batches #453+; the force list self-drains on re-stamp).
- **RUN6 #453–#491 (2026-12-26→28):** the force-list waves. #491: dead-local-lane incident (model-unavailable; Lesson #7 verify-first; the `__STAMP__` keep-and-complete pattern). Lesson #3 map-gate collision → resolved at the #492 resume (contract restored into MonsterCardModal.first-press-map-gate criteria; the deleted file NOT resurrected).
- **RUN6 #492–#497 (2026-12-28):** 101 gate-passes; 6 boundary suites GREEN; the owner's batch-size ruling 15→25 landed mid-session (first applied #496); session ended on the owner's feature-development directive; tree owner-committed. Full line: `SESSION TOTALS (RUN6 #492-#497)` in git history.

## RUN7 SESSION TOTALS (2026-12-28 — the current recent-outcomes block; recovery tail-reads land here)

- **138 files maintained** (118 recorded gate-passes + 15 reconciled run-lines + ~5 fuzzy-attribution artifacts — every file individually stamp-verified + suite-covered). Queue 163 → 25 at the post-sweep recount (23 edited-since-maintained + 2 genuine-backlog; unmarked 0; force-list self-drained 99→2).
- **Suites GREEN ×3:** #498 boundary (4137 files / 38248 tests, 192.04s) · #499 boundary (4137/38192, 221.14s — LATE-FIRED at 67 gate-passes; protocol deviation recorded) · session-end (4137/38157, 256.50s, exit 0 — over the FULL final tree).
- **Invariant held:** ZERO worked-file re-queues across all three batches (verified at every rebuild).
- **Incidents:** (1) THE DEDUPE GUTTING → RESTORE — lane #500-#16's final write replaced `MapContextSync.dedupe.test.jsx` with a 2-line marker pair; orchestrator restored the HEAD content (git show, read-only), verified 6/6 GREEN; the file re-queued at line 1, was fenced for RUN7, and the session-end sweep exception was OBSERVED (not stamped — a future genuine maintenance pass clears it, redoes the lost 6→4 trim, and retires the exception). (2) Lesson #8 recurrence (#499-#15 +71s skew → verify-first GREEN → orchestrator self-stamp). (3) Path-derivation event (remedy: verbatim fresh-read line+path at compose time). (4) Harness-echo anomaly (#499-#65). (5) Grep-phantom anomaly (#500-#14 — re-verify via shell). (6) Ledger run-line gap (15 RUN7 #499 files reconstructed at the session-end reconciliation). Full incident records: the state file + git.
- **Tree for the owner commit:** 138 maintained test files (all stamped 2026-12-28) + plan/command files modified; the restored dedupe matches HEAD (clean); ZERO untracked; ZERO production source files (test-maintain never edits source — the separation-of-concerns ruling held all session).
- **Bug-ledger follow-ons #480–#500 await the test-bugs-fix stream** (`test-maintain-bugs.md` OPEN DISPATCH QUEUE).

---
*(New batch sections append below this line.)*
