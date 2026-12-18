# Source Bugs & Deferred Fixes (from test-maintain pass)

Companion to `test-maintain-ledger.md` (full per-file log). The test-maintain
orchestrator may not edit source, so every real defect found while maintaining
tests is recorded here. This file is the work queue for a dedicated
`/bugs-fix`-style pass: one fresh subagent per bug, minimal fix, scoped tests.

Triage key: 🔴 = confirmed live production defect · ⚠ = suspected/needs a
repro decision · 🗑 = dead code / dead export cleanup · 📌 = deferred tidy-up
(cite ledger for exact evidence; tests currently PIN the broken behavior
honestly — after a fix, the pinning test must be updated in the same commit).

> **PRUNED (2026-12-13 SPLIT · 2026-12-15 SESSION 11 RETROACTIVE · 2026-12-16 SESSION 14 close-out):** all settled item filings, the completed 2026-11-29/30 duration-law program record, the ⚠/🗑/📌 tiers (moved to test-maintain-backlog.md on 2026-12-13), and the per-session banner narratives are removed — recoverable via git history (the owner commits between sessions) + the surviving records: the backlog's ⚠ PHASE stamps (PP1–PP124) + sweep records (#1–#74) and bug-fix-handoff-notes.md SESSION 1–13 HANDOFFs. What remains here: the live PROGRAM STATE, the RESUME ROUTING + pending owner-adjudication list, the five kept cross-ref anchor re-cites, the owner decisions, the fix-pass protocol, and the carried-forward residuals.

## 🔴 Confirmed production defects (fix + update the pinning test)

> **PROGRAM STATE — SESSION 25 CLOSE STATE (2026-12-18; the SESSION 21–25 chronicles live as the sequential stamps in bug-fix-handoff-notes.md — READ THE TAIL: the SESSION 25 ADJUDICATION SESSION record + CLOSE stamp + FINAL TALLY live there. The operating model lives in the COMMAND FILE (authoritative) — subagent-count changes are POINT-IN-TIME ONLY and are NEVER persisted to the plan files (owner directive 2026-12-18 SESSION 24); the chronicle records point-in-time slot state only.**
> **STATE:** THE ADJUDICATION SESSION IS COMPLETE (SESSION 25, 2026-12-18 — 91 gated/pending items ruled across 19 waves, ALL persisted to `.opencode/plans/test-maintain-gated.md` SESSION 25 as the canonical ruling record; the FIX PHASE has NOT started — owner directive 2026-12-18: prepare for a new session, do NOT implement in SESSION 25; SESSION 25 made ZERO source edits — the two dispatched traces (#677 kit-stabilize + the initiative-tracker retry-save) were both read-only). The systematic ⚠ sweep is COMPLETE — the DISPATCHABLE QUEUE IS EXHAUSTED (artifact-673's last two heads landed as #674/#675; the LIVE/HARD tiers empty since #635–#671 consumed artifact-632; NO dispatchable ⚠ head remains). Counts (re-grep verified 2026-12-18, SESSION 24 close): **⚠ 117 open — ALL owner-gated/tiered / 📌 547 open / 🗑 0 (tier CLOSED — the 3 QUEUED-OWNER lines remain retained in the backlog Batch #220 section) / 🔴 0 open (TIER CLOSED at #388; the five retained bare re-cite anchors are NOT open work — retained as history).** Latest sweep: **SWEEP #124 GREEN — SESSION-CLOSE BASELINE: 3976 files / 38,008 tests / 0 failures; lint 0 warnings; 179.54s** (chain #98→#124; #121 was the one red — fully attributed (a mid-edit capture + one scoped-verification blind-spot pin) and resolved before close; #124 = the SESSION 24 close-out verification on the stable tree). SESSION 24 totals: 31 fixpass dispatches (#646–#676) — 25 code landings + 1 zero-edit adjudication (#650) + 1 collision-STOP (#664, successor #666 landed) + 2 📌 batches (#672 batch-5 32 dispositions · #676 batch-6 40 dispositions; 📌 594→547) + 1 triage (#673 → artifact-673, both heads landed) + 1 infra incident (#665 Metal OOM — the first REMOTE-dispatch death; the footprint-verified successor recovery) · 6 sweeps (#119–#124, close-green) · gated addendum 19 filed · the owner's MEMORY-REDUCTION RESET rule codified (command file + routing). THE ⚠ FIX-LANDING ARC OF SESSION 21–24 IS CLOSED. Standing process laws: the independent prune-claim re-grep · the dispatch-stamp-residue check · the count-guarded anchors · the stamp-edits consume the line's TRUE tail (the #673 stale-tail incident) · chronicle oldStrings carry full-line context. Surviving routing law: the :2464 severity-correction record line is NOT DISPATCHABLE (a record line — Cat-4 campaign-scoped-reads refactor).
> **RESUME ROUTING — THE NEW SESSION OPENS WITH THE FIX PHASE (the ADJUDICATION SESSION is COMPLETE — do NOT re-adjudicate; the 91 rulings in `.opencode/plans/test-maintain-gated.md` SESSION 25 are LAW and the fix directives). STEP 1 — READ THE RULINGS: the gated file's SESSION 25 section holds all 91 rulings (each = defect + owner ruling + file cites + the data-authority sanction where granted). STEP 2 — BUILD THE DISPATCH QUEUE (a READ-ONLY triage/sequencing pass, the #578/#618/#632/#673 shape — persist a fresh artifact e.g. test-maintain-triage-artifact-678.md; it edits NOTHING): rank EASY-FIXES-FIRST → LIVE-first → HARD-last · group by FENCE (items sharing a source file are NEVER co-dispatched) · flag the TRACE-FIRST items (read-only trace THEN fix): the automationRouter 5 unrouted types · the regenerate skeleton-bake ordering · the bastionOfLaw `||0` derived-max edge · the Warping Implosion provenance · the resolvePlayerSaveDisadvantage restoreBalance semantics · group the families that share one trace/dispatch (e.g. the data-authority edits, the pin-flip family). STEP 3 — DISPATCH on the COMMAND FILE model (2 LOCAL + 1 REMOTE, disjoint fences; EVERY REMOTE dispatch passes the EXPLICIT model param m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp; the leaf-executor clause on every dispatch), each carrying its ruling as evidence/directive in the IMPLEMENTATION PROMPT. OWNER STANDING POLICY (governs every fix): TRUE FIX, NO SHORTCUTS (data wrong → fix the data; code fails to apply correct data → fix the code; no interim where the true fix is known). The ~82 GATED backlog lines stay OPEN until their fixes land (the fix dispatch prunes them count-guarded — content-locate, NEVER trust line keys). NON-ADJUDICATED residuals stay as-is: Cat4/FENCED (~5, DEFER) · REPORT-LEVEL/LATENT (~29, notes not rulings) · the :553 sibling-baseline-collision line HELD (browser prerequisite run2#3236). 📌 tier = batch 7+ (547 open; #676's follow-on material rides: the :517 re-cite · the :499 docs fix · the :966 marker · the :502 carry-in facet retirement · the :1157 fleet-marker class). Sweeps every ~5 fix-landings (zero-edit adjudications + batch completions DON'T count). Any NEW dispatchable ⚠ head found mid-session gets a fresh triage pass. Baseline #124 GREEN (3976/38,008/0) is CURRENT — SESSION 25 made ZERO source edits, so the tree carries only the plan-file quilt (the 91 rulings + the chronicle + this routing).**
>
> **OWNER DECISIONS (2026-12-13, live):** gated 🔴 items are SKIPPED in the loop and collected as
> a consolidated evidence list for the final tally (never stop for them); the 🗑 tier is
> BLANKET-APPROVED (proceed after the 🔴 queue, zero-consumer re-verification per deletion);
> ⚠/📌 still require owner questions. Full decisions + dispatch-grouping rules:
> .opencode/plans/bug-fix-handoff-notes.md — READ IT FIRST.
>
> **OWNER STANDING RULING (2026-12-17 SESSION 19 — SUPERSEDES the ⚠/📌 per-item question gate above):** "No need to ask me to adjudicate everything. All are always approved." + "Do not make me approve everything as this will take days and I cannot always be sitting at the computer wondering if you need me. Use your best judgement." — every triaged DISPATCHABLE/trace-first ⚠/📌 head is pre-approved; the orchestrator orders + dispatches on its own judgement (LIVE-first / EASY-first / HARD-last) with NO per-item questions. Scope reading (orchestrator judgement, owner-correctable): the explicit GATED/do-NOT-dispatch class (lines carrying their own owner-hold markers — data-authority/production issues, owner-design questions) still needs an explicit ruling; the standing approval covers the dispatchable class.
> **OWNER RULING REFINEMENT (same session, second ruling):** defer a question to the owner ONLY when the fix shape is very unclear AND the D&D rules, the data files, AND similar code elsewhere in the app have all been exhausted without usable guidance. Such items are NEVER asked mid-session: batch them into `.opencode/plans/test-maintain-gated.md` (pending-adjudication) and the owner adjudicates them all at once at the very start of the next session. Everything else: trace (rules → data → similar code) → decide → dispatch without asking.
- 🔴 handlePlainDamage.js:269 — failure delta-log row reads dsSaveResult.bonus but live save-result dispatch (SavePromptModal.jsx:372 buildResultDispatchDetail) only sends saveBonus => real traffic logs saveBonus: undefined (run2#1655; old tests masked it by dispatching bare bonus).
- 🔴 handlePlainDamage.js:285 — same .bonus misread in popup field deathStrikeSaveBonus (undefined under live dispatch shape) (run2#1655).
- 🔴 (confirmed-still-live re-cites) CharSummary.jsx:305-306 stray ')' when subclass null — re-confirmed by run2#1690/1691/1692/1693/1694 lanes.
- 🔴 (re-cited with new evidence) handlePlainDamage.js:269/:285 dsSaveResult.bonus undefined under live dispatch — :303's saveBonus??bonus proves correct field; deathStrike lane should pin saveBonus??bonus shape at :303 while :269/:285 stay broken so the fix is loud (run2#1726).
- 🔴 radianceOfDawnHandler.js:253 vs :58 — `handle()` coerces `auto.saveDc || 'ability'` but `confirmRadianceOfDawn` passes `auto` RAW to buildSaveDc; the real 5e row (public/data/classes.json:2780) has NO saveDc/saveAbility, so with 5e data the modal ANNOUNCES an ability DC while saves RESOLVE vs the error-path DC 10 (pinned by the divergence test; a fix must update that pin). Report-only. (run2#3402) [STALE-NOTE 2026-12-17 (#405's trace): the divergence NO LONGER EXISTS at current bytes — both seams feed the shared resolveRadianceSaveDc (:15-22, used at :89/:284) and the seam-parity test (:486-514) pins the UNIFIED behavior (its comment documents the old divergence in past tense); 'a fix must update that pin' describes a pre-fix state. Retained as history — NOT open work.]
> 🔴 TIER CLOSED (SESSION 17): both filings FIXED and consumed — divineSparkHandler.js:126-127 (#386 ⚠ PP157) + the massCureWounds→massHealSpellFactory family (#388 ⚠ PP159, after the #387 STOP rewrote the line in place). 🔴 0 open; the five bare re-cite anchors above are retained cross-references, NOT open work.
## Protocol for the fix pass

- One fresh subagent per bug (never batched), quoting this file's item +
  ledger section as evidence.
- Subagent scope: the named source file(s) + any test file whose honest pin
  must flip with the fix. Nothing else.
- Verify: scoped `npx vitest run --bail=1 <affected>` + `npx eslint`.
  Orchestrator runs `npm run lint && npm run test:run` once per ~5 fixes.
- Respect: no game timers, server-first state, registry-first effect keys,
  target-campaign lockdown, git read-only unless user grants commit rights.
- Campaign lockdown still applies; production campaigns untouched.

## Carried-forward open residuals from the completed 2026-11 program (fixes #15–#77)

> Tickets that existed only inside settled lane stamps and were never re-filed in a batch section.
> Verify liveness at dispatch; several may already be consumed by later work (noted per entry).

- G6c — dormant stonecunningUses values on campaign data files incl. PRODUCTION campaigns (harmless today: all gates require trait.automation; sweeps need owner exception). [fix#61]
- GW-a — Protection-from-Poison / Regenerate lack {600,rest} backstop clocks at cast (handler-lane ruling). NOTE: possibly superseded by fix#52 LANE D (PFE + Regenerate direct-emitter flips) — verify before dispatch. [fix#66]
- Q7-SANCTION space-format automation.duration rows (display/prose bytes; per-row owner ruling needed, verify each site parser strictness first): 5e spells.json — Grease save_attack "1 minute", Death Ward "8 hours", Forcecage "1 hour", Foresight "8 hours", Mass Suggestion "24 hours", Protection from Poison "1 hour", Warding Bond "1 hour"; 2024 — Charm Person "1 hour", Foresight "8 hours", Mass Suggestion "24 hours", Protection from Poison "1 hour", Sanctuary "1 minute", Warding Bond "1 hour". [fix#43]
- greaseAreaSaveHandler.js:117/:128 — duration || "1 minute" display-fallback literals; snake-caser or clause-parser route at a no-fallbacks pass. [fix#43]
- parse-skills.js:58 — same "Choose any N" regex defect as fixed fix#12 (proficiencyUtils2024.js), actively under-reports wizard skill-pool counts (Barbarian "any 2" / Bard "any 3"); same fix shape. [fix#12 NEW QUEUE]
- nameUtils stripNumericSuffix — inline-regex twins at 9 sites (MonsterCardHelpers:2012, Map:186/199, AreaEffectTargetModalBase:14, monsterUtils:7, npcStatBlockUtils:3, damageRoll:135, contextBuilder-map:286, server ai/monsterActions:37) — shared-kit owner sweep; the dead export itself already removed (fix#364). [fix#364 residual]
- N2c — cosmetic tooltips missing combat-scoped note (ConditionEffectBadges:369, targetEffectDefinitions weakening description). [fix#27]
- G2d — buffAllyHandler homebrew LOUD fallback revisit. [fix#56]
- G4c — SetConditionModal absent-byte immortal-hold lane audit (pre-existing contract, conservative leave). [fix#58]
- G5c — 2024 Dominate rows carry no upcast prose on disk (book-check if owner wants). [fix#60]
- G5d — selector→slotLevel end-to-end unverified (default spell.level). [fix#60]
- SF4 — corrupt-duration would surface post-Wild-Shape-spend (parser-first in handle() needs popup-flow restructure). [fix#48]
- Q5i — Eyebite/rider-granted sleepers carry no sleep_staged te → Shake-Awake row not surfaced (Sleep-scoped ruling honored; parity question owner). [fix#50]
- G11-a — 20 uses-spent sibling arms (popup-only, press-triggered) mechanical promotion list. [fix#69]
- G11-b — 4 reaction-non-holder arms (house-row sibling mechanical). [fix#69]
- chargeSlotState fleet-wide confirm-deny retrofit — owner call if stricter UX wanted (G8a=B ruled confirm-time deny for the shake modals only). [fix#70 carried]
- GZ2 — featureTriggers.test.js superseded-pin fold (parallel-lane dirty file at the time). [fix#71]
- GZ3 — Guardian of Faith move-into-zone seam absent (Spirit-Guardians-class); multi-guardian single-record. [fix#71]
- GZ4 — Faithful Hound press-vs-RAW-auto + bark/password GM-copy. [fix#71]
- GZ5 — rider 0-damage-hit triggers (attack-roll law). [fix#71]
- GZ6 — True Seeing non-gated route popup-payload no-renderer (longstrider twin quirk parity). [fix#71]
- EAQ-3 — public/data disk-vs-HEAD staleness census (prose-vs-HEAD residue class). [fix#44]
- waitForVeerConfirm — hitResolution listens "veer-confirm" which NO production code dispatches (test-only); Veer-armed mount strands pipeline; missing-producer defect, owner UI call. [fix#13b]
- BlindnessDeafnessModal.jsx:40-62 — identical unconditional addConditionToCreature+logCondition+addExpiration trio as fixed fix#13 (SetConditionModal): an immune player logs "applied" + phantom expiration + phantom effectKey. [fix#13 stamp]
- NQ-F3 — Death Ward automation duration byte unconsumed; ward arms no clock (rest-lanes only) — gap ruling candidate. [fix#53]
- NQ-F4 — 2024 Sanctuary concentration:false — textbook check owed. [fix#53]
- G1d — legacy {type:frightened} ghost expiration rows on campaign disk stay no-op drains (no-legacy law) — cold sweep candidate, owner exception needed. [fix#55]
- GX5 — starry-form short-rest leg asymmetry (noted harmless; was in G12 scope, no landed stamp found). [fix#64/#68]
- G12c-3 — temp.js NON-duration fabrications census owed (resourceCost/flySpeed/restoreCost/auraRange/range arms). [fix#74]
- G12b-4 — HealingPool stale-claims purge (rides family backlog #1918-#1924). [fix#73]
- race-rules/2024.js getImmunities prose-tokenizer first-token capture — same category-mixup RISK class as fixed fix#5 (different lane: immunities prose). [fix#5 REPORTED] — VERIFIED NO LIVE FACE (fixpass#55 investigation): zero "immunity/immune" matches in 2024 races.json (case-insensitive; seam map 2024-immunities.test.js:24-28 confirms); the tokenizer only fires on GM/sheet-supplied synthetic text. Residual STAYS QUEUED as a risk class.
- PARKED REGISTRY (program capstone 2026-11-30): bulk inline styles ×~295 + CSS-var mandate; nonmagical-resistance grammar extension; WW2-1/-2 GM-side windwalk surfaces; WW2-3 celestialRevelation follow-on; GW-b purge seam; W11b/c badge displays; day-clause arm (no live byte); manifest full audit + Wind Walk entry; G11-c press-seam design; GT-b/c + WW witnesses; G12b-3 ShortRestModal ticket disposition; petrification cure-machinery.

## ⚠ / 🗑 / 📌 backlog

Moved to .opencode/plans/test-maintain-backlog.md on 2026-12-13 (⚠ adjudication items, 🗑 dead-code
candidates, 📌 tidy-ups, and the full batch-flush context). Those tiers require owner approval before
dispatch (batched question per tier); read the backlog file section-by-section when those gates come
up — do not load it wholesale.
