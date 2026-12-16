# Source Bugs & Deferred Fixes (from test-maintain pass)

Companion to `test-maintain-ledger.md` (full per-file log). The test-maintain
orchestrator may not edit source, so every real defect found while maintaining
tests is recorded here. This file is the work queue for a dedicated
`/bugs-fix`-style pass: one fresh subagent per bug, minimal fix, scoped tests.

Triage key: 🔴 = confirmed live production defect · ⚠ = suspected/needs a
repro decision · 🗑 = dead code / dead export cleanup · 📌 = deferred tidy-up
(cite ledger for exact evidence; tests currently PIN the broken behavior
honestly — after a fix, the pinning test must be updated in the same commit).

> **PRUNED + SPLIT 2026-12-13 (fix-pass orchestrator).** Every item bearing a terminal settlement stamp
> (FIXED / REMOVED / DISCHARGED / CLOSED / SUPERSEDED / RESOLVED / ALREADY-FIXED / APPLIED / LANDED /
> fulfilled family-notes), the entire completed 2026-11-29/30 duration-law program record (fixes #15–#77,
> owner rulings Q/W/D, lanes G1–G12d, WW1–WW2), and 19 fully-settled batch sections were removed —
> recoverable via git history (the commit before this edit). The ⚠/🗑/📌 tiers moved to
> .opencode/plans/test-maintain-backlog.md. What remains here: the OPEN 🔴 fix queue, the fix-pass
> protocol, carried-forward residual tickets, and the owner-gated callout.
> **RETROACTIVE PRUNE 2026-12-15 (SESSION 11 close):** the second prune — all remaining settled 🔴/⚠ filings (127 blocks) and the SESSION 2–10 banner narrative removed per the standing cleanup practice (owner directive). What remains below: the single OPEN entry (item-7 — ruled (a), awaiting the #299 surface dispatch; CLOSED SESSION 12 at 🔴 PP68 — the settled record line survives below), the five kept cross-ref anchor re-cites, the owner decisions, the fix-pass protocol, and the carried-forward residuals. See PROGRAM STATE.

## 🔴 Confirmed production defects (fix + update the pinning test)

> **PROGRAM STATE — RETROACTIVE PRUNE APPLIED (2026-12-15, SESSION 11 close; standing cleanup practice, owner directive 2026-12-15).** All settled 🔴 item filings and the SESSION 2–10 banner narratives are PRUNED — recoverable via git history (the owner commits between sessions) — and via the surviving phase record: `.opencode/plans/test-maintain-backlog.md` (PP1–PP67 stamps, sweep records #1–#64, the open ⚠/📌 tiers) and `.opencode/plans/bug-fix-handoff-notes.md` (SESSION 1–11 handoffs; SESSION 11 HANDOFF = the resume point).
> **STATE:** the 🔴 confirmed queue is FULLY EMPTY — item-7 CLOSED at SESSION 12: fixpass#299 landed the ruling-PP67 option (a) surface wiring (ONE additive automationInfoBuilder entry in healing.js + its test + the end-to-end collector pin; +3 tests, zero flips, all insurance green, fences held — 🔴 PP68). Two downstream facets of the item-7 surface are FILED as ⚠ owner-ruling candidates (PP68 F1 display-name collision in CharSpecialActions buildUniqueSpecialActions · F2 kit_stabilize ∉ INTERACTIVE_HANDLER_TYPES) — the ruled data lane carries the row but it is not yet player-pressable; nothing else is blocked on them. The five bare re-cite lines among the filings are KEPT CROSS-REF ANCHORS (consumed by ledger/backlog citations — NOT open work). Latest sweep: SWEEP #68 GREEN — BASELINE: 3926 files / 36,564 tests / 0 failures; lint 0 warnings (sweep chronicle: #65 RED-FLAKE → #66 GREEN → #67 RED-FLAKE → identification re-run GREEN → #68 GREEN; every delta reconciled EXACT in the backlog sweep records). SESSION 12 landings (17 dispatches — fixpass#299–#314 + #300P): 13 fix/disposition landings + 1 pin-completion + 3 zero-edit adjudications. item-7 CLOSED (#299, 🔴 PP68) · HELD ×4 COMPLETE (#300+#300P PP69 · #301 PP70 · #302 PP71 · #303 PP72) · ⚠ sweep: #304–#306 FIXED (PP74–PP76) · #307 all-DESIGN (PP77) · #308 FIXED (PP78) · #309 both-DESIGN (PP79) · #310 falsy-AC family 5/5 FIXED (PP80) · #311 7/7 DESIGN (PP81 — the falsy-trap inventory FULLY ADJUDICATED: 18 sites, 5 fixed, 13 DESIGN-with-evidence) · #312 sixth sibling FIXED (PP82 — family complete 6/6) · #313 FIXED (PP83 zoneDurationClock NB-1 — "theoretical" REFUTED: a deterministic nested-write loss) · #314 MIGRATED (PP84 travel-hook fixtures — SESSION CLOSE). ⚠ SWEEP IN PROGRESS: 232 open lines (12 item lines consumed since the sweep opened — the PP73 queue-head adjudication + 11 dispatch consumptions; 4 filings added mid-sweep: PP74 ×2 · PP80 · PP84). Sweep #69 due after ~3 more landings (#315–#317). Backlog open tiers: 232 ⚠ + 791 📌 (🗑 tier CLOSED — 3 QUEUED-OWNER lines retained, see the backlog stub). SESSION 12 CLOSE — the resume point is the SESSION 12 HANDOFF in bug-fix-handoff-notes.md.
> **RESUME ROUTING:** /test-bug-fix reads THIS file as SOURCE OF TRUTH → the SESSION 12 HANDOFF in bug-fix-handoff-notes.md (THE RESUME POINT — read it after this block) → the systematic ⚠ sweep continues from the queue head (re-grep `^- ⚠` in the backlog is AUTHORITATIVE — 232 open lines; category rulings: Cat1 FIX ALL · Cat2 no-fallback · Cat3 SKIP+COLLECT · Cat4 DEFER · Cat5 FIX ALL minus coverage-gaps; unadjudicated = skip+collect; dedup-check every line before dispatching) → Cat-2 → Cat-5 → 📌 (791 lines, fix-all ruling; QUEUED-OWNER continuations owner-gated → skip+collect) → residuals → FINAL TALLY. Pending owner adjudications (collected — do NOT dispatch): the SESSION 11 HANDOFF collected observations + the 3 retained QUEUED-OWNER 🗑 classes (ratify-delete or route — nothing blocked) + the PP68 item-7 pressability facets F1/F2 (the ruled surface is data-complete but NOT player-pressable until the owner rules — the most actionable pending items) + the session-12 collected observations (PP77's undoHitDamage pre-vs-post-resistance amount question · PP77's GM-authored `auto.saveDc: 0` passthrough hole · #300's follow-on set: save-path damage+heal rows / twin-multi-target heal semantics · the #302 spell-fields extension · the #65 timestamp census · #58 Earth Genasi DATA-AUTHORITY · #57 resistance-tokenizer · #47 save-disadvantage census).
>
> **OWNER DECISIONS (2026-12-13, live):** gated 🔴 items are SKIPPED in the loop and collected as
> a consolidated evidence list for the final tally (never stop for them); the 🗑 tier is
> BLANKET-APPROVED (proceed after the 🔴 queue, zero-consumer re-verification per deletion);
> ⚠/📌 still require owner questions. Full decisions + dispatch-grouping rules:
> .opencode/plans/bug-fix-handoff-notes.md — READ IT FIRST.
- 🔴 handlePlainDamage.js:269 — failure delta-log row reads dsSaveResult.bonus but live save-result dispatch (SavePromptModal.jsx:372 buildResultDispatchDetail) only sends saveBonus => real traffic logs saveBonus: undefined (run2#1655; old tests masked it by dispatching bare bonus).
- 🔴 handlePlainDamage.js:285 — same .bonus misread in popup field deathStrikeSaveBonus (undefined under live dispatch shape) (run2#1655).
- 🔴 (confirmed-still-live re-cites) CharSummary.jsx:305-306 stray ')' when subclass null — re-confirmed by run2#1690/1691/1692/1693/1694 lanes.
- 🔴 (re-cited with new evidence) handlePlainDamage.js:269/:285 dsSaveResult.bonus undefined under live dispatch — :303's saveBonus??bonus proves correct field; deathStrike lane should pin saveBonus??bonus shape at :303 while :269/:285 stay broken so the fix is loud (run2#1726).
- 🔴 radianceOfDawnHandler.js:253 vs :58 — `handle()` coerces `auto.saveDc || 'ability'` but `confirmRadianceOfDawn` passes `auto` RAW to buildSaveDc; the real 5e row (public/data/classes.json:2780) has NO saveDc/saveAbility, so with 5e data the modal ANNOUNCES an ability DC while saves RESOLVE vs the error-path DC 10 (pinned by the divergence test; a fix must update that pin). Report-only. (run2#3402)
- 🔴 item-7 (Healer feat healer_kit, run2#3417) — CLOSED (fixpass#108 benefit-2 tend heal · fixpass#298 benefit-1 kit-stabilize lane BUILT · fixpass#299 surface wiring per ruling PP67 option (a) — stamps 🔴 PP66/PP67/PP68; the full multi-session record is git-recoverable). Two downstream render/interactivity facets FILED as new ⚠ entries (PP68 F1/F2 — owner-ruling candidates). The 🔴 queue is now FULLY EMPTY.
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
