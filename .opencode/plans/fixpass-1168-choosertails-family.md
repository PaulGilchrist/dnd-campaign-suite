# fixpass #1168 — S68: the remaining damageTypes chooser-tail family

**Date:** 2026-12-22 · **Dispatch:** queue item S68 (surfaced by #1131 §5.10 census byproduct) · **Class:** A family (chooser-menu fabrications) + C (family extension within faces) + E-adjacent (dead constants retire with their tails)
**Fence:** six face files (NOT stoneSkinHandler.js) + co-located tests + this plan. #1166/#1167 in-flight lanes untouched.

## Pre-work verify (the dispatch's READ-FIRST list, at CURRENT bytes)

- **S68 queue line** (test-maintain-bugs.md:82) — faces: stoneSkinHandler.js:59 [SKIP], fiendishResilienceHandler.js:58/71/79, elementalAffinityHandler.js:9/60, useCharActionsAutomation.js:416/421, SingleResistanceSelectionModal.jsx:88, ElementalAffinityModal.jsx:42, MonsterCardHelpers.js:2052/2161.
- **stoneSkin skip VERIFIED (no edit):** `resolveStoneSkinDamageTypes` landed at buffs/stoneSkinHandler.js:37-41 (#1153), validate-first guard at :116-117 (`if (!damageTypes) return refuseMissingStoneSkinDamageTypes(action)`), post-spend refusal shape :74-84. The face is GUARDED — skipped, as the queue directs.
- **Landed precedents re-read at current bytes:**
  - #1125[d] `resolveProtectionFromEnergyDamageTypes` (buffs/protectionFromEnergyHandler.js:38-42) — validator VERBATIM shape: `!Array.isArray || length === 0 → null; every(t => typeof t === 'string' && t.trim() !== '') ? list : null`. PRE-SPEND picker-lane refusal :49-65 (console.error + logFeatureRefusal + "Nothing spent." popup).
  - #1131-face-1 `resolveGateProtectionFromEnergyDamageTypes` (hooks/combat/spellGates.js:759-763) — gate-lane twin, same validator + :772-789 refusal.
  - #1153 `resolveStoneSkinDamageTypes` (buffs/stoneSkinHandler.js:37-41) — apply-lane twin; POST-SPEND refusal shape :74-84 (console.error + honest popup, NO spend claim, NO logFeatureRefusal — the #1119/S66 doctrine).
- **Cite re-derivation (all #1131-era cites drifted; faces re-located at current bytes):**
  - fiendishResilienceHandler.js :58/:71/:79 — cites STILL EXACT (handle modal branches + applyTypeChoice validTypes).
  - elementalAffinityHandler.js :9/:60 — cites STILL EXACT.
  - useCharActionsAutomation.js :416/421 → NOW :418-422 (elementalAffinity entry, tail at :420) + :423-427 (fiendishResilience entry, tail at :425) — B2/#1133 removed the 'elementalAttunement' entry above, shifting lines. Same two faces + the identical-shape FR sibling.
  - SingleResistanceSelectionModal.jsx :88 — cite STILL EXACT.
  - ElementalAffinityModal.jsx :42 — cite STILL EXACT.
  - MonsterCardHelpers.js :2052/:2161 → git-audited: HEAD bytes at :2052 = splitTriggerEvidence tail, :2160-2164 = elementalAbsorptionTypes tail (the #1138/#1142/#1160 uncommitted landings shifted them to :2114 / :2222-2227). SAME two faces, verified identical code at HEAD vs tree.

## Per-face census [disk authorship → verdict]

### Face 1 — fiendishResilienceHandler.js (:58/:71/:79) — CORRUPT-ONLY → GUARDED
- Tails: `auto.damageTypes || DAMAGE_TYPES` (12-type constant) ×3.
- Disk authorship: **5e classes.json:12464** (Fiendish Resilience, lv10 Fiend patron) authors `automation.damageTypes` = the full 12-type list; **2024 classes.json:12377** authors the IDENTICAL list. Both editions author → the constant is a byte-identical echo of the disk → corrupt-only.
- Refusal shape: handle() = PRE-SPEND picker lane (no slot/dust; the rest-latch `_fiendishResilienceUsed` is written by applyTypeChoice only after a valid choice) → #1125 W13=A shape (console.error + logFeatureRefusal + "Nothing spent." popup). applyTypeChoice = apply lane → #1153 shape (console.error + honest popup, NO spend claim, no logFeatureRefusal — W13=A header: developer-only data-hole guards stay console-loud).
- Guard placement: validate-first at the TOP of handle() — before the rest-latch check and the chosenType branch (a row that cannot offer a chooser must not report a stored choice/rest state for it; the chosenType ability_use log at :41 is a write the refusal must precede).

### Face 2 — elementalAffinityHandler.js (:9/:60) — CORRUPT-ONLY → GUARDED
- Tail: `action.damageTypes || action.automation?.damageTypes || DAMAGE_TYPES` (5-type constant) ×2.
- Disk authorship: **5e classes.json:11290** (Elemental Affinity, lv6 Draconic Sorcery) authors `['Acid','Cold','Fire','Lightning','Poison']`; **2024 classes.json:11239** authors the same; **2024/feats.json:1228** (Elemental Adept 'Energy Mastery' — the `elemental_adept` effect branch's feeding row) authors `['Acid','Cold','Fire','Lightning','Thunder']`. All three author → corrupt-only.
- The `action.damageTypes` FIRST leg is KEPT — it is an authored READ source (not a fabrication); census found NO production site constructing top-level damageTypes for this lane (executeHandler passes the raw feature row; only the handler test fixture sets it). Only the fabricated `|| DAMAGE_TYPES` tail dies. (Observation O-1 below: the leg is fixture-only today — Class-E candidate for a future census, NOT this face's cited shape.)
- Refusal shapes: same split as face 1 (handle pre-spend W13=A; applyTypeChoice #1153 shape). Guard placement: AFTER the Fiendish Resilience name-delegation (the delegate validates its own row), before the chosenType read/log.

### Face 3 — useCharActionsAutomation.js (:420 EA tail + :425 FR tail) — CORRUPT-ONLY → GUARDED
- Tails: `payload?.damageTypes || [5-type menu]` (EA) + `|| [12-type menu]` (FR) in the CharActions-tree modalMap dispatch.
- Producer: the handler handle() returns the payload — after faces 1/2 guard, payload.damageTypes is ALWAYS the validated disk list (corrupt → handler refuses → no modal result → dispatch never runs). The tails fire only on a malformed dispatch → corrupt-only.
- Census note: the modal-state `damageTypes` key is WRITE-ONLY today — neither modal component destructures a `damageTypes` prop (both re-derive the menu from `action.automation.damageTypes` at their own faces 4/5). The guard threads the validated list (or honest null + loud console.error) preserving the payload→state contract without fabrication; retiring the key entirely is a bigger Class-E claim than the cited face (Observation O-2).
- Healthy control: useCharActionsAutomation.test.js had ZERO pins on these entries (grep-verified) → new pins added (corrupt → null + loud; healthy → byte-identical thread).

### Face 4 — SingleResistanceSelectionModal.jsx (:88) — CORRUPT-ONLY → GUARDED
- Tail: `action?.automation?.damageTypes || [12-type menu]`.
- Feeding lanes (all healthy): (a) PfE type stage — TargetSpellPopups:493 synthesizes `action={{ automation: { damageTypes: pending.damageTypes } }}` from the #1131-GATE-VALIDATED pending; (b) 2024 Resistance type stage — TargetSpellPopups:517, gate-stamped list (gateResistance:832 stamps its own 11-type lane constant for 2024; 5e save_bonus COMPLETES at target-select per useTwoStageHandlers:104-124 — the type stage never arms for 5e); (c) fiendishResilience hosts (CharActionModals.SecondaryModals:438 + CharSpecialActionsModals:368) — action = the warlock feature row (12 types, both editions). → corrupt-only.
- Fabrication-blessing pins FLIPPED: test :106-120 second arm (`action: null` → full 12-type default menu) + :122-126 (`damageTypes: []` → silent empty menu with inert apply — the retired `||` never caught [] [truthy], #1153's bonus-defect note). Byte-identity control ADDED (disk-verbatim 12-type row renders the identical 12 radios).
- Refusal view: honest absence — no radios, no apply/choose button, explicit refusal copy, Close-only footer; console.error once per corrupt mount via useEffect [damageTypes, action] (exhaustive-deps-legal — the project lints zero warnings).

### Face 5 — ElementalAffinityModal.jsx (:42) — CORRUPT-ONLY → GUARDED
- Tail: `action?.automation?.damageTypes || [5-type menu]`.
- Feeding lanes: EA host (StealthDragonModals spread + CharSpecialActionsModals:285 explicit props) — action = the sorcerer row (5 types, both editions) or the Adept feat row (5 types A/C/F/L/T). Healthy → corrupt-only.
- Fabrication-blessing pins FLIPPED: test :196-207 it.each cases 1 (no automation → DEFAULT 5-type menu) + 4 (`[]` → silent empty). Healthy cases (custom subset, adept list) KEPT as byte-identity controls; :158-171 disk-verbatim 5-radio control KEPT.
- Intro-copy note (Observation O-3): affinityIntroText hardcodes the book menu lists — for every healthy disk row the intro is BYTE-IDENTICAL to the row's authored list (EA: A/C/F/L/P; Adept: A/C/F/L/T) and the refusal view renders no intro claim. Left as-is (book-sourced copy; not the cited tail face).
- Refusal view + console.error: same shape as face 4.

### Face 6 — MonsterCardHelpers.js (:2114 Split + :2222-2227 Elemental Absorption) — CORRUPT-ONLY → GUARDED
- Tails: Split `: ['Lightning', 'Slashing']` (splitTriggerEvidence:2114); EA `: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']` (elementalAbsorptionTypes:2222-2227). These are TRIGGER-PREDICATE fabrications (same class: a type set the row must author), not player choosers — the honest absence is an empty trigger set → the EXISTING refusal reasons fire ('trigger' for Split, 'type' for absorption).
- Disk authorship: Black Pudding (monsters.json:10505) + Ochre Jelly (:48514) author `['Lightning','Slashing']`; Elemental Cultist (:21894) authors the 5 elemental types. All author → corrupt-only.
- Split: the bloodied leg is independently row-authored (minHp) and UNAFFECTED — only the elemental leg refuses on a corrupt row. The 'trigger' refusal prose hardcodes "Lightning/Slashing" — byte-consistent with BOTH disk rows' own book-sourced trigger descriptions; a corrupt row is a data hole the console.error names (no new reason token — bigger shape change than the cited face; Observation O-4).
- Absorption: empty set → identity refusal 'type' → gate refuses, spends nothing. console.error at resolution.
- Existing tests use disk-verbatim fixtures (split.test.js PUDDING + gated-reaction.test.js ABSORPTION_ACTION from monsters.json) — NO fallback-blessing pins; new corrupt-row pins ADDED.

### SKIP — stoneSkinHandler.js:59
Verified guarded by #1153 (resolveStoneSkinDamageTypes :37-41 + guard :116-117). NOT touched, per the queue's embedded skip.

## Guards applied (the landed shape, reused — no parallel systems)

Every face: the #1125/#1131/#1153 VERBATIM validator (`!Array.isArray || length === 0 → null; every non-empty string → list, else null`), validate-first, loud console.error naming the lane + the defect + zero-writes, honest refusal/absence, zero fabricated writes. Per-lane refusal shapes:
- handle() picker lanes (faces 1/2): #1125 W13=A — console.error + logFeatureRefusal(reason 'damage_types_missing') + popup "…Nothing spent." (pre-spend true).
- applyTypeChoice lanes (faces 1/2): #1153 — console.error + popup "…— zero writes." (NO spend claim, no logFeatureRefusal).
- dispatch lane (face 3): threads validated list or null + console.error (honest absence in state).
- modal lanes (faces 4/5): refusal view (no menu, Close-only) + mount-effect console.error.
- trigger predicates (face 6): empty set → existing refusal reason + console.error.
Dead constants retired WITH their tails (Class E): fiendishResilienceHandler DAMAGE_TYPES (12-type), elementalAffinityHandler DAMAGE_TYPES (5-type).

## Pins (flip, never delete-to-pass)

- fiendishResilienceHandler.test.js: :131-141 handle-fallback blessing → corrupt-row W13=A refusal (both it.each arms); :233-245 applyTypeChoice-fallback blessing → corrupt-row zero-writes popup refusal. Header comment updated.
- elementalAffinityHandler.test.js: makeAction fixture MIGRATED to disk authorship (automation.damageTypes = the 5-type list — the healthy lanes now test a healthy row; :61 assertion byte-identical = control); NEW corrupt-row handle + applyTypeChoice refusal pins incl. the `[]` falsifier (the retired `||` never caught []).
- SingleResistanceSelectionModal.test.jsx: :106-120 second arm (action null → 12-type menu) → refusal-view pin; :122-126 ([] → silent empty) → refusal-view pin; NEW disk-verbatim 12-radio byte-identity control.
- ElementalAffinityModal.test.jsx: :196-207 corrupt cases (no automation; []) → refusal-view pins (3 falsifier arms incl. non-string entry); healthy cases kept as controls.
- MonsterCardHelpers.split.test.js: NEW corrupt-row pins (elemental leg refuses 'trigger', bloodied leg unaffected, gate refuses, console.error).
- MonsterCardHelpers.gated-reaction.test.js: NEW corrupt-row absorption pin (identity 'type', matchedType null, gate refuses, console.error).
- useCharActionsAutomation.test.js: NEW dispatch-lane pins (corrupt payload → damageTypes null + loud; healthy payload → byte-identical thread) for BOTH entries.

## Controls (#1125/#1131/#1153 landed pins + adjacent lanes)

- protectionFromEnergyHandler.test.js (#1125), useSpellMetamagicFlow.gate.test.js:391 (#1131), stoneSkinHandler.test.js + spellGates.stoneskin-routing.test.js (#1153/#1143)
- earlyReturns-generic.test.js (canary)
- Adjacent: restRules-constants.cla140-fiendish-resilience.test.js · automationPassives.elementalAdept.test.js · applyDamage.elemental-affinity.test.js · applyDamage.elemental-absorption.test.js · useTwoStageHandlers.resistance.test.js · CharSpells.Popups.targetSelection.test.jsx · CharSpecialActions modal-lane files (mocked components — unaffected, run as controls)

## RAW verification numbers

**Run 1** (face families 1-5: fiendishResilienceHandler.test.js + elementalAffinityHandler.test.js + SingleResistanceSelectionModal.test.jsx + ElementalAffinityModal.test.jsx):
- initial: Test Files 1 failed | 3 passed (4) · Tests 2 failed | 70 passed (72) — MY test bug: `getAllByRole('radio')` throws on zero matches in the refusal pins → fixed to `queryAllByRole` (the original pin's own shape).
- re-run: **Test Files 4 passed (4) · Tests 72 passed (72)** · 717ms.

**Run 2** (face 6 + dispatch lane: MonsterCardHelpers.split.test.js + MonsterCardHelpers.gated-reaction.test.js + useCharActionsAutomation.test.js): **Test Files 3 passed (3) · Tests 81 passed (81)** · 884ms.

**Run 3** (CONTROLS — #1125/#1131/#1153 landed pins + canary: protectionFromEnergyHandler.test.js + useSpellMetamagicFlow.gate.test.js + stoneSkinHandler.test.js + spellGates.stoneskin-routing.test.js + earlyReturns-generic.test.js): **Test Files 5 passed (5) · Tests 56 passed (56)** · 793ms.

**Run 4** (adjacent lanes: restRules-constants.cla140-fiendish-resilience + automationPassives.elementalAdept + automationPassives + applyDamage.elemental-affinity + applyDamage.elemental-absorption + useTwoStageHandlers.resistance + CharSpells.Popups.targetSelection): **Test Files 7 passed (7) · Tests 181 passed (181)** · 1.54s.

**Run 5** (host lanes: CharActionModals.async-confirm-handlers + CharActionModals.modal-closes-3 + CharSpecialActions.modalOnClose.elemental + CharSpecialActions.modals + CharSpecialActions.modalsInline): **Test Files 5 passed (5) · Tests 60 passed (60)** · 1.13s.

**Run 6** (broad in-fence surface: modals/ + class-warlock/ + class-sorcerer/ + encounter/ dirs): **Test Files 776 passed (776) · Tests 5120 passed (5120)** · 57.54s.

**Lint pass 1**: 2 problems — (a) MY: MonsterCardHelpers.js:2111 splitTriggerEvidence complexity 18>15 (the inline validator's branch chain) → FIXED by extracting `resolveSplitTriggerTypes` to a module function (family shape; net complexity unchanged vs the original); (b) MY: fiendishResilienceHandler.test.js:142 unused `label` destructure in the flipped it.each → FIXED (destructure `{ chosenType }` only, the original's shape). Post-fix: all 13 touched files lint CLEAN in isolation (`npx eslint <13 files> --max-warnings 0` → exit 0).

**Full `npm run lint` post-fix**: 2 errors REMAIN — both FOREIGN transients from #1167's in-flight attack-lane: `src/services/combat/steps/attackRollDamageSteps-featureDamage.test.js:183` ('rollExpressionDoubled' unused) + `:241` ('UNARMED_FIGHTING_RIDER' unused). Git-verified: the file is modified in the working tree by the in-flight lane (its fence lists attackRollDamageCalc.js/attackRollPostDamage.js; the test file is co-located in that lane). NOT my file, NOT fixed (per dispatch: report as foreign). Zero warnings repo-wide beyond those 2 foreign errors.

**Run 7** (post-lint-fix re-run: MonsterCardHelpers.split + gated-reaction + fiendishResilienceHandler.test): **Test Files 3 passed (3) · Tests 60 passed (60)**.

**Run 8** (encounter/ dir post-refactor): **Test Files 416 passed (416) · Tests 1787 passed (1787)**.

**Run 9** (FINAL consolidated in-fence surface: modals/ + class-warlock/ + class-sorcerer/ + encounter/ + useCharActionsAutomation.test.js): **Test Files 777 passed (777) · Tests 5156 passed (5156)**.

Full suite NOT run (orchestrator owns the checkpoint sweep; baseline sweep #154 GREEN 4083/40,518/0).

## Working-tree attribution note

`git status` shows 4 further MonsterCardHelpers*.test.js files modified (grapple-ongoing-damage / hellish-rebuke / ma1354-mind-corrosion / ma1407-reflexive-antennae) — PRE-EXISTING uncommitted changes from the #1138/#1142/#1160 landed-uncommitted lanes (the dispatch's own "landed-uncommitted; read current bytes" note). NOT touched by this fixpass; all 416 encounter files (including them) ran green in runs 6/8/9. My MonsterCardHelpers.js edit anchored on current bytes (anchors matched exactly — no overlap with the uncommitted changes).

##stoneSkin skip verification (final)

buffs/stoneSkinHandler.js at current bytes: `resolveStoneSkinDamageTypes` :37-41 + validate-first guard :116-117 + post-spend refusal :74-84 — #1153 LANDED and INTACT. NOT edited. Its pins ran green as a control (run 3).

## Observations / follow-ons (triaged at filing)

- O-1 [Class-E candidate, NOT auto]: elementalAffinityHandler's `action.damageTypes` first read leg has NO production author (executeHandler passes raw feature rows; only the handler test fixture sets it). Fixture-pinned today → not provably dead at the 100% bar; a future census may retire it. REPORT-only here (semantics-adjacent: which source is canonical).
- O-2 [Class-E candidate, NOT auto]: useCharActionsAutomation modal-state `damageTypes`/`existingType` keys are write-only (no component destructures them; both modals re-derive from action). The guard keeps the contract honest; retiring the keys is a bigger claim than the cited tail face.
- O-3 [Class D, observation]: ElementalAffinityModal affinityIntroText hardcodes the book menu lists — byte-identical to every healthy disk row's authored list; refusal view claims nothing. Left as-is.
- O-4 [observation]: Split 'trigger' refusal prose hardcodes "Lightning/Slashing" — byte-consistent with both disk rows' book text; corrupt-row console.error names the data hole. No new reason token (shape-bigger than the cited face).
- O-5 [out-of-fence, S59 territory]: gateResistance:832 stamps a hardcoded 11-type lane constant (excludes Psychic/Force) for the 2024 Resistance chooser; the 2024 Resistance disk row's `damageTypes: []` gap is S59's data-side investigate. spellGates.js is NOT in this fixpass's fence.
- O-6 [out-of-fence, observation]: the EA handler's `action.effect === 'elemental_adept'` popup branch reads TOP-LEVEL effect, but the Adept disk row authors effect INSIDE automation — a lane-flattening question for the adept popup copy (not the cited damageTypes face; the adept row is type 'passive' — dispatch reachability unverified here).
