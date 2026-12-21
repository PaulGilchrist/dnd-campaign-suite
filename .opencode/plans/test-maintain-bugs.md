# PROGRAM STATE & RESUME ROUTING — bug-fix dispatch program

> **THIS FILE IS THE LIVE ENTRY POINT.** A new session opens HERE. The detailed chronicle + resolved adjudication history live in the archive files below (all committed; recoverable via `git log -p`). The triage key (🔴 live defect · ⚠ needs-a-ruling · 🗑 dead code · 📌 tidy-up) is historical — those tiers are fully adjudicated/consumed.

## PROGRAM STATE — SESSION 30 (2026-12-21)

- **THE ADJUDICATED QUEUE IS COMPLETE.** 148 landings. The non-owner-gated queue is exhausted; every submitted item is dispositioned (landed / closed / owner-gated).
- **TREE: GREEN.** SWEEP #144 = **4052 files / 39,503 tests / 0 failed / 0 errors** · lint clean · no-timers OK. Baseline is CURRENT (plan-file-only edits since; no source changed).
- **COMMITTED at `b2fd2e1da`** ("Test bug fix", 2026-12-21). Everything since is the owner's to commit; the orchestrator NEVER commits.
- **THE OWNER SHORT-LIST WAS PRESENTED + ADJUDICATED (2026-12-21).** The deferred owner short-list (~35 items, 7 themes + the 📌 hygiene batch) was presented in full plain-language detail with a recommendation on each. The owner approved **ALL recommendations across ALL themes** (verbatim: *"All your recommendations approved for all themes."*).
- **NEXT FREE fixpass# = #935.** No in-flight subagents.

## RESUME ROUTING — THE NEXT SESSION IMPLEMENTS (it does not adjudicate)

1. **READ `.opencode/plans/owner-rulings-2026-12-21.md` FIRST — it is the authoritative implementation queue.** Every item carries: description → RULING (owner-approved 2026-12-21) → implementation notes (files, shape, charter class, verify-first flags). Do NOT re-adjudicate; do NOT skip-past-as-open.
2. **Sequence per the queue's "Dispatch sequencing" section** + the standing operating model: 2 LOCAL (NO model param) + 1 REMOTE (EXPLICIT model `m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp`) · disjoint fences · same-file edits SERIALIZE · **LEAF EXECUTOR clause on every dispatch** · verify-first at current bytes (content-grep, never filename-grep) · minimal fix · flip pins strongest-form (never delete-to-pass) · scoped verification only (`npx vitest run --bail=1 <files>` + `npx eslint <files>`) · RAW vitest numbers in every report · ONE full-suite sweep at the end (and more often when many landings stack — scoped verify cannot see cross-lane drift).
3. **Data edits** (`public/data/**`): cold-disk law (server DOWN — re-probe `curl --max-time 2 http://localhost:80`; STOP+report if a server appears) → JSON-validity → markers-only → rules-verify against the book/SRD via web FIRST. Data Authority: the JSON is canonical and must match the books; code follows data, never the reverse; no dual-reading compat branches (no-legacy law).
4. **Verify-first items** in the queue (Scimitar #41 · War Caster · EAM row · Restore Balance · Trickster) authorize a cheap READ-ONLY rules-verify before the data/code change — apply the book-true fix or cancel; STOP+REPORT to the owner ONLY if a verify CONTRADICTS the ruling.
5. **Campaign lockdown:** `test-campaign` ONLY. NEVER touch Frostfall / production campaigns. **Git read-only** (owner commits; orchestrator NEVER commits).
6. **Charter hard gates** (book-silent design · feature-sized · semantics · behavior-change-not-derivable · shared-lane · campaign data) → owner only. **The owner has ruled every gated item in the queue, so those builds are SANCTIONED** — implement them; do not re-ask.

## OWNER STANDING RULINGS (still live — carry forward)

- **STANDING APPROVAL (2026-12-17 SESSION 19):** "No need to ask me to adjudicate everything. All are always approved." + "Do not make me approve everything as this will take days and I cannot always be sitting at the computer wondering if you need me. Use your best judgement." — every triaged DISPATCHABLE/trace-first head is pre-approved; the orchestrator orders + dispatches on its own judgement (LIVE-first / EASY-first / HARD-last) with NO per-item questions. Scope: the explicit GATED / do-NOT-dispatch class (data-authority, production, owner-design questions, charter hard gates) still needs an explicit ruling; the standing approval covers the dispatchable class.
- **QUESTION-WINDOW REFINEMENT (same session):** defer a question to the owner ONLY when the fix shape is very unclear AND the D&D rules, the data files, AND similar code elsewhere have all been exhausted without usable guidance. Such items are NEVER asked mid-session: batch them into a pending-adjudication file and the owner adjudicates them all at once at the start of the next session. Everything else: trace (rules → data → similar code) → decide → dispatch without asking.
- **MEMORY-RESET RULE:** a subagent-count drop (2→1 LOCAL) after a memory error is POINT-IN-TIME ONLY; ANY /compact event (manual OR automatic) restores 2 LOCAL + 1 REMOTE. The command file (`~/.config/opencode/commands/test-bugs-fix.md`) is the sole standing authority for the operating model + cap. Subagent-count changes are NEVER persisted to the plan files.

## ARCHIVE (historical — NOT the live queue; all committed, recoverable via git)

- `owner-rulings-2026-12-21.md` — **THE LIVE QUEUE** (this session's rulings).
- `bug-fix-handoff-notes.md` — the dispatch chronicle (condensed to current state; full SESSION 3→30 history in git @ `b2fd2e1da` + earlier).
- `owner-shortlist-digest.md` — the resolved #1–#58 short-list digest (SUPERSEDED by the new queue for any re-opened item).
- `test-maintain-adjudications.md` — the completed 101-item adjudication record (2026-12-20; CLOSED — historical).
- `test-maintain-gated.md` — the SESSION 25 91-ruling record (historical/LAW for that phase).
- `test-maintain-backlog.md` · `test-maintain-ledger.md` · `test-maintain-state.md` · `gated-ruling-package.md` · the triage artifacts — the test-maintain program's records (completed/superseded; not loaded by the next session).
- `magic-item-ability-bonus-consumer-plan.md` — the #920 magic-item build plan (REFERENCED by queue Theme 2 — keep as the detailed spec).
- Carried-forward residuals from the completed 2026-11 program (formerly listed here): pruned — recoverable via git history + `test-maintain-ledger.md`; NOT part of the current queue.
