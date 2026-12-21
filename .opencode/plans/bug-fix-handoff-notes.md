# Bug-Fix Dispatch Handoff Notes — CHRONICLE (condensed 2026-12-21, SESSION 30 CLOSE)

> **This file was condensed from a 2.1 MB SESSION 3→30 chronicle to its forward-looking content.** The full per-session record (SESSION 3→29 handoffs, the wave-1…86 implementation history, all 148 individual landing records, the sweep log) is **committed at `b2fd2e1da` and earlier — recoverable via `git log -p -- .opencode/plans/bug-fix-handoff-notes.md`**. The live entry point for a new session is `test-maintain-bugs.md` (PROGRAM STATE + RESUME ROUTING); the live implementation queue is `owner-rulings-2026-12-21.md`. Do NOT boot-read this file in full — it is history + the close stamp below.

---

## CURRENT STATE (2026-12-21, SESSION 30)

- **THE ADJUDICATED QUEUE IS COMPLETE.** 148 landings. The non-owner-gated queue is exhausted; every submitted item is dispositioned (landed / closed-as-designed / owner-gated).
- **TREE: GREEN.** SWEEP #144 = **4052 files / 39,503 tests / 0 failed / 0 errors** (184.93s) · lint clean · no-timers OK. This is the CURRENT baseline (only plan-file edits since; no source changed).
- **COMMITTED at `b2fd2e1da`** ("Test bug fix", 2026-12-21 07:48). The orchestrator NEVER commits; the owner commits between sessions.
- **Next free fixpass# = #935.** No in-flight subagents.

## SESSION 30 CLOSE (2026-12-21 — owner short-list ADJUDICATED; rulings persisted; cleanup done; NEXT SESSION IMPLEMENTS)

- **THE DEFERRED OWNER SHORT-LIST WAS PRESENTED + ADJUDICATED.** After the adjudicated queue exhausted (148 landings, SWEEP #144 GREEN), the orchestrator presented the deferred owner short-list (~35 items across 7 themes + the 📌 hygiene batch) in full plain-language detail — each item with what-happens / why-it-matters / options / a recommendation + reasoning. **The owner approved ALL recommendations across ALL themes** (verbatim: *"All your recommendations approved for all themes."*).
- **RULINGS PERSISTED** to `.opencode/plans/owner-rulings-2026-12-21.md` — the authoritative implementation queue (each item: description → RULING → implementation notes with files/shape/charter-class/verify-first flags + a dispatch-sequencing section). **The next session reads THAT file first and IMPLEMENTS — it does not adjudicate.**
- **CHECKLIST COMPLETE:** (1) owner short-list presented ✅ · (2) all rulings persisted to the new queue ✅ · (3) `test-maintain-bugs.md` RESUME ROUTING rewritten (SESSION 26 stale → SESSION 30, routes to the new queue) ✅ · (4) this chronicle condensed (2.1 MB → lean; history in git) ✅ · (5) `owner-shortlist-digest.md` + `test-maintain-adjudications.md` banner-marked SUPERSEDED/COMPLETE ✅ · (6) the uncommitted-plan-file reminder below ✅.
- **OWNER REMINDER (standing):** everything since commit `b2fd2e1da` is UNCOMMITTED — this session's plan-file edits (the new `owner-rulings-2026-12-21.md` queue · the rewritten `test-maintain-bugs.md` · this condensed chronicle · the digest/adjudications banners · the PRESENTED-marker line). The owner commits between sessions; the new session resumes from `test-maintain-bugs.md` RESUME ROUTING → `owner-rulings-2026-12-21.md`.

## STANDING PROCESS LAWS (carry forward — the durable lessons)

- **Sweep frequency:** scoped per-fixpass verification (each lane's own files) is NECESSARY but NOT SUFFICIENT for cross-lane integrity — it cannot see mock-completeness / row-type drift against adjudicated code changes in OTHER lanes. When many landings stack between sweeps, run the full suite MORE often than "at session end." (Origin: SWEEP #143 caught 10 cross-lane failures — 8 `useLoggedDiceRollAttack` mocks missing `normalizeSaveType` after the #57 Resistance fold + 2 `ShortRestModal` stale `temp_hp` pins after the #881 conversion — that ~15 accumulated landings' scoped verifies could not see. Both were STALE TESTS against CORRECT adjudicated code, ZERO regressions; fixed test-side by #933/#934.)
- **Verify-first / falsified premises:** re-verify every cited lane at CURRENT BYTES (content-grep, never filename-grep) before fixing. A falsified premise → REPORT, don't force; the orchestrator decides (land only if ruling/charter-aligned). Verify-first has repeatedly caught FALSE-POSITIVE audit filings (GAP 1 massHeal parseInt = a pinned intentional contract the audit mis-flagged; B3-4 already landed; B4-3 closed-not-reproducing) — a clean report beats a sprawling wrong fix.
- **Never resume a finished subagent;** a re-delivered completion for an already-processed item is an echo, not a new result. Fold durable notes ONLY from text locatable verbatim in a received report.
- **Pin discipline:** flip pins to the STRONGEST form that encodes the ruling's end-state; NEVER delete-to-pass. A pin that documents a defect migrates with the fix; a pin that IS the regression gets annotated.
- **Data Authority:** `public/data/**` is canonical and must match the books — when code and JSON disagree, JSON wins; when JSON and the textbook disagree, FIX THE JSON (cold migration, then code follows). Never patch code to paper over a data error; never leave a dual-reading compat branch (no-legacy law).
- **No game timers:** strictly turn-based; durations are finite round counts (1 round = 6s) matured only at initiative seams, with the universal elapsed-time ladder + `until` markers; adjudication prompts wait indefinitely. (`node .opencode/plans/no-timers-guard.mjs`.)
- **Subagent concurrency:** 2 LOCAL (no model param) + 1 REMOTE (`m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp`); a memory-error drop to 1 LOCAL is point-in-time and ANY /compact restores 2 LOCAL. The command file is the sole standing authority for the operating model.

## PRE-RESOLVED HEADS — QUEUE EXHAUSTED, TERMINAL (do NOT re-dispatch)

All former dispatch heads are CONSUMED (the wave-77 queue → W-REACTION/W-LOGFAMILY/W-MONK/W-COND-OA/data-micros/W-SAVEADV/W-RESKEY/W-MISC/W-BUILDS/W-TRACE all landed or routed to the owner short-list, now adjudicated). The completion audit (#928) found GAP 1-5 + B-1/2/3 — all dispositioned (GAP 1 closed-as-designed/pinned-contract · GAP 2 owner-data-gated → R5-GAP2 · GAP 3+4 fixed · GAP 5 owner → R5-7 · B-1/B-2 removed · B-3 owner → R6-B3). The martial_arts_die family (5 faces fixed; the rest → the Theme-1 ruling). **There is NO remaining non-owner-gated work.** The next session's entire scope is `owner-rulings-2026-12-21.md`.

---

*Archive: the SESSION 3→29 chronicle (handoffs, waves 1–86, 148 landing records, sweeps #1–#142) is in git history at commit `b2fd2e1da` and earlier. The resolved owner short-list digests are in `owner-shortlist-digest.md` (banners added) and `test-maintain-adjudications.md` (CLOSED).*
