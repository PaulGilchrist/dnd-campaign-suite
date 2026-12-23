# fixpass #1161 — S93: the attackRollDamageCalc.js:272 pipeline-fold 6a token face (Class C census-first; #1159's face F as the proven template)

**Date:** 2026-12-22 · **Lane:** REMOTE · **LEAF EXECUTOR:** no subagents, no re-adjudication, git read-only, scoped vitest only, campaign data untouched.

**Queue line:** `.opencode/plans/test-maintain-bugs.md:103` (S93 — Class C census-first; #1159's census input FOLDED IN: face F's riderDieFoldLabel [useAttackDamageResolution.js:990-994] is the PROVEN TEMPLATE; #1154 §3.1's token-source closure rides the dispatch). Reference packages: #1159 (`.opencode/plans/fixpass-1159-cleave-option-token-family.md` — face F template) + #1154 (`.opencode/plans/fixpass-1154-class-c-guard-completion.md` — the per-source composition + the no-legs ruling + §3.1's closure).

**Cite correction (recorded):** the dispatch cites `attackRollDamageCalc.js` — the file lives at `src/services/combat/steps/attackRollDamageCalc.js` (the steps/ segment was elided in the queue line). It is NOT one of #1149's combat/steps/ DELETIONS (those were directSpellDamageSteps/generic/stalker lanes, S72/#1149 record at steps/index.js:37-70); attackRollDamageCalc.js SURVIVED as the attack-lane survivor and is CLEAN in the working tree (no in-flight owner) — verified at `git status --porcelain`.

---

## 1. Verify-first re-derivation at CURRENT bytes

| Cite (dispatch/queue) | Current bytes (pre-edit) | Status |
|---|---|---|
| attackRollDamageCalc.js:272 | `const defaultDmg = (ctx.attack?.damageType \|\| 'same_as_weapon').toLowerCase();` inside `buildSuperiorityDieBonusesStep` (:262-314) | CONFIRMED — file CLEAN (no in-flight owner) |
| :288/:291/:292/:295 — the four consume calls | `consume('feintingAttackDieValue', defaultDmg)` · `consume('pendingRiposteDieValue', defaultDmg)` · `consume('attackRiderDieValue', defaultDmg)` · `if (isMelee) consume('lungingAttackDieValue', defaultDmg)` — the SAME four context-type stickies #1154's record lists | CONFIRMED — `defaultDmg` is consumed ONLY by these four calls (full-file read; zero other readers) |
| :274-286 — the consume closure | armed check `if (raw && Number(raw) > 0)` FIRST, then `labelLower = typeof label === 'string' ? label.toLowerCase() : label`, fold, `setRuntimeValue(key, null)` clear | CONFIRMED |
| :297-309 — the commanderStrike block | MN-003 labelKey source: `csSource = getRuntimeValue('commanderStrikeSource') \|\| "Commander's Strike"`, folds `+ N [csSource]`, clears the CS trio — NEVER consults `defaultDmg` | CONFIRMED |
| :247 — the te.label ladder | `te.label \|\| (te.damageType \|\| ctx.attack?.damageType \|\| 'same_as_weapon').toLowerCase()` — the SECOND same-token face in this file | CONFIRMED — **owner item 21 (book-silent design call), OUT OF SCOPE, NOT TOUCHED**; its blessing pin t6 (bonuses-basic :331-342) stays |
| :24-68 — the EA + Radiant Soul latches | applyElementalAffinity (:23-31) / applyRadiantSoulBonus (:35-46) / markRadiantSoulUsed (:58-68) — #1149's live-twin verification lane | CONFIRMED present — byte-identity controls throughout |
| #1159 face F template | useAttackDamageResolution.js:990-994 `riderDieFoldLabel(authored)` (non-string/empty → null; declared → null; explicit → verbatim) + :1028-1032 validate-first composition (label null → loud err + return unchanged; sticky write at :1033 happens ONLY after the label resolves) | CONFIRMED — file `M` (#1159 landed-uncommitted, READ-ONLY reference) |
| #1154 sibling resolver | handleSuperiorityBonuses.js:32-36 `superiorityDieLabel(authored)` — SAME shape + :53-58 per-source composition (labelKey sources fold their own label system; context-type sources refuse per-source: loud err naming the key + `continue`, sticky stays armed) | CONFIRMED — file `M` (#1154 landed-uncommitted, READ-ONLY reference) |
| Pins on the step | attackRollDamageSteps-bonuses-basic.test.js t7 (:371-404 typed 'Slashing' → `[slashing]` ×4 + CS source stamp) · t8 (:408-423 ranged gate + unarmed 'bludgeoning') · t9 (:425-439 zero falsifier, TYPELESS attack, nothing armed) · t10 (:443-460 CS default label under TYPELESS attack `{}`) — file CLEAN | CONFIRMED — **ZERO fabrication-blessing pins exist for :272** (t6's `[same_as_weapon]` blessing is the :247 targetEffects face — owner item 21, not this face) |
| Golden census | attackRollDamageSteps.test.js:46 `['superiorityDieBonuses', 'effects:applied', 'superiority:applied']` (structure only) | CONFIRMED — unaffected by a label-face edit |
| Production callers of the pipeline | `buildPipelineForAction` called at useAttackDamageResolution.js:544 + :1259 ONLY (the char-sheet attack hook — PLAYER lane; monster/GM attacks route through handleAttack, never this router); steps/index.js:36 `isAttackRollAction` gate | CONFIRMED |
| The pipeline attack row | useAttackDamageResolution.js:564-574 `buildNormalizedAttack(autoDamage, isUnarmed, weaponAttack)` — `damageType: autoDamage.damageType` (the equipment-derived damage expression); ctx.attack at :503 is the SAME object the rider lane (face F) reads | CONFIRMED |
| MN-017 note | attackPostProcessing.js:22-25 — "the damage pipeline (pendingRiposteDieValue consumer) only runs on hits" — the riposte die is PIPELINE-ONLY (consumer 2 never consumes it) | CONFIRMED |

## 2. THE DUAL-CONSUMER MAP (step 1 — written BEFORE any edit, per the dispatch)

The four context-type stickies (feintingAttackDieValue · pendingRiposteDieValue · attackRiderDieValue · lungingAttackDieValue) + commanderStrikeBonus are armed by the producer lane and consumed by TWO independent consumers reading the SAME runtime store:

**PRODUCERS (arm side):**
- `executeManeuver.js:291/:358/:638` + `executeActionManeuvers.js:220/:245/:757` — the Fighter/Rogue maneuver executors stamp lungingAttackDieValue / feintingAttackDieValue / pendingRiposteDieValue.
- `useAttackDamageResolution.js:1033` (face F, #1159) — stamps attackRiderDieValue, validate-first (the label resolves BEFORE the sticky write; refusal = sticky untouched).

**CONSUMER 1 — the attack-damage PIPELINE (`attackRollDamageCalc.js:262-314` `buildSuperiorityDieBonusesStep`):**
- Composed at attackRollDamageSteps.js:18 → selected by steps/index.js:36 (`isAttackRollAction`: weapon_attack/weaponType) → run at useAttackDamageResolution.js:544-548 (`housekeeping:do`) — the PLAYER attack-damage lane (both production call sites are the char-sheet hook).
- Consumes: feintingAttackDieValue · pendingRiposteDieValue (PIPELINE-ONLY — consumer 2 never consumes it; MN-017) · attackRiderDieValue · lungingAttackDieValue (melee/unarmed gate :294-295) · commanderStrikeBonus (own labelKey system :297-309).
- **Label source: `ctx.attack?.damageType` — the normalized attack ROW itself** (buildNormalizedAttack ← autoDamage ← equipment.json damage expressions).

**CONSUMER 2 — the damage-log WRAPPER (`handleSuperiorityBonuses.js:38-70` `applySuperiorityDamageBonuses`, via useLoggedDiceRollDamage.js:118 ← useLoggedDiceRoll.js:61 `rollDamage: logDamageAndShow`):**
- The LOGGED-damage lane (every logged roll: attacks, spells, monster damage, saves, AOEs).
- Consumes: feintingAttackDieValue · commanderStrikeBonus (labelKey) · lungingAttackDieValue · attackRiderDieValue — **NOT pendingRiposteDieValue** (the one set difference).
- **Label source: `context?.damageType` — the damage-roll CONTEXT** (a different field on a different object than consumer 1's attack row). Guarded by #1154 (per-source composition; §3.1's closure: zero production token producers into this context since #1159 retired the cleave tails).

**HOW THEY DIFFER / COORDINATE:**
- Lane: consumer 1 = the player attack pipeline (attack-row label); consumer 2 = the logged-damage wrapper (context label).
- Sticky sets differ by exactly one key (pendingRiposteDieValue — pipeline-only).
- Both CONSUME-AND-CLEAR the same store keys — first consumer to run folds the die and clears; the second sees an unarmed sticky (no-op). On a corrupt/typeless face the guard REFUSES WITHOUT CONSUMING — the sticky stays ARMED, so the other consumer (or the next attack) can still fold it under an honest label. That is the re-armable doctrine doing real work here: a spent superiority die is never burned on a label it cannot honestly carry.
- The #1154 §3.1 token-source closure applies to consumer 2's CONTEXT source. For consumer 1's :272 face the source is the ATTACK ROW — census below.

## 3. THE CENSUS (step 2 — shape → token → producers → verdict)

- **Shape:** `(ctx.attack?.damageType || 'same_as_weapon').toLowerCase()` — a pure 6a fabrication: the `||` tail MANUFACTURES the declaration token as the folded-die label for all four context-type stickies whenever the attack row's damageType is absent/empty/non-string. The commanderStrike face (:297-309) carries its OWN label system (MN-003 labelKey) and NEVER consults defaultDmg — the labelKey asymmetry is IDENTICAL to #1154's handleSuperiorityBonuses architecture.
- **Token:** `'same_as_weapon'` — the SAME token family as #1148/#1154/#1159.
- **Producers:**
  - **Absent face — corrupt-only.** The pipeline's ctx.attack is the normalized PLAYER attack row (buildNormalizedAttack ← autoDamage ← equipment.json damage expressions; the pipeline is player-lane only — both buildPipelineForAction call sites are the char-sheet hook). #1123's census (equipment rows → typeless-zero) + #1159's face F adjudicated the SAME attack-row family at the SAME object identity (ctx.attack at useAttackDamageResolution.js:503 is the object face F reads at :1028). No production producer emits a typeless attack row into this lane.
  - **Declared-token face — hand-built-runtime-only.** Equipment rows never carry the token (#1123); post-#1159 ZERO production producers stamp the token into any fold context (#1154 §3.1 closure — the only production token producers were the two cleave tails, retired by #1159; they stamped lastAttack.damageType/cleave contexts anyway, not this attack row). The token at this face is PURELY manufactured by the `||` tail (pure 6a — no declaration source on the lane itself).
- **Resolution legs: NONE — ruled.** #1154 ruled the four context-type stickies a CONTEXT-TYPE source with NO authored legs (the die sources carry no name stamp; the maneuver-name label system belongs to the labelKey sources — commanderStrike). Face F (#1159) applied the same no-legs ruling to attackRiderDieValue — the same sticky this step consumes at :292. The 6a ruling forbids borrow-on-absent, and there is nothing to borrow: the label source IS the absent field. (#1148's two-leg resolver is NOT composed — this lane carries neither leg; the dispatch's "where the lane carries them" is satisfied by the census finding ZERO legs.)
- **Corrupt-side bonus (recorded):** the OLD code TypeErrors on a non-string truthy damageType (`(42).toLowerCase()` crash) — the resolver shape turns that loud crash into the adjudicated loud refusal + zero writes. Same class as #1154's non-string pin.
- **VERDICT: corrupt-only → GUARD per the proven shapes.** Class C family extension (the same 6a face, the same sticky family, the same no-legs ruling as #1154 S86 + #1159 face F) — auto-dispatch. NOT load-bearing, NOT divergent, NOT pinned-intentional → no owner short-list, no STOP. The face's healthy reads stay byte-identical (t7/t8/t9/t10 + the EA/Radiant-Soul twin lanes run UNCHANGED green).

### The case-normalization question (the one divergence risk, resolved by byte-identity)

#1154/#1159 ruled explicit types ride VERBATIM ("no case normalization is added") — in THOSE lanes the old code did NOT lowercase, so verbatim preserved the byte-identical healthy face. **THIS lane's old code DOES lowercase** (`:272` tail + `:278` consume-internal; t7 pins 'Slashing' → `[slashing]`). The ruling's PRINCIPLE is byte-identity of the healthy face — here that principle REQUIRES keeping the lowercase. Composition: the resolver returns the authored type VERBATIM ('Slashing'); `consume`'s EXISTING internal lowercasing (:278) produces `[slashing]` — byte-identical to the old tail's output on every explicit face. No NEW normalization is added; the existing one is preserved where it lives.

## 4. The guard (step 3 — the proven shapes, no parallel systems)

1. **File-private resolver `superiorityDieLabel(authored)`** — #1154's shape VERBATIM (the same concept name as the sibling consumer-2 lane; file-private per the #1154/#1159 per-file precedent — handleSuperiorityBonuses.js is a READ-ONLY fence, so no shared module): non-string/empty → null (6a: a token is a DECLARATION, never a default); declared 'same_as_weapon' → null (no authored legs — #1154's ruling applies verbatim to the same sticky family); explicit → verbatim.
2. **:272 →** `const defaultDmg = superiorityDieLabel(ctx.attack?.damageType);` — the resolved label (string|null). Variable name kept (it names the ROLE — the default label source for the die fold — not a fallback value; minimal diff).
3. **Per-source refusal inside `consume`** (#1154's composition): AFTER the armed check (an unarmed sticky on a typeless attack is NOT a corrupt face — nothing to refuse), `label === null` → loud `console.error` naming the sticky key + `return false` — zero formula bytes, zero total/rolls mutation, ZERO setRuntimeValue writes (the sticky stays armed/re-armable — the die survives for consumer 2 or the next attack).
4. **Dead-ternary removal (recorded):** consume's `typeof label === 'string' ? label.toLowerCase() : label` is dead under BOTH contracts (old: defaultDmg always a string; new: string|null with null refused above) → `label.toLowerCase()`. No-dead-code law + #1154's cleanup discipline ("dmgType is gone — single source").
5. **commanderStrike block (:297-309) — UNTOUCHED** (own label system; folds honestly under a typeless attack — t10 is the byte-identity control, the consumer-1 twin of #1154's per-source granularity pin).
6. **:247 (te.label ladder) — UNTOUCHED** (owner item 21, book-silent design call; t6 stays its blessing pin).

## 5. Pin accounting — old→new evidence (playbook lens (c): committed-pin diff)

**Pin census BEFORE assuming (the #1154 §2.1 discipline):** NO fabrication-blessing pin exists for the :272 face — the ONLY `[same_as_weapon]` blessing pin in the step family is t6 (bonuses-basic :331-342), and t6 pins the **:247 targetEffects** label ladder (owner item 21), NOT the :272 superiority face. **Zero flips owed; additions only.**

**FLIPS: 0.** **DELETED-TO-PASS: 0.**

**ADDED: 3 strongest-form** (attackRollDamageSteps-bonuses-basic.test.js — the step's only behavioral test home; golden census attackRollDamageSteps.test.js:46 pins structure only, unaffected):

1. **t11 — typeless-attack per-source granularity (the #1154 pin-4 + #1159 typeless-refusal twin):** seeds feintingAttackDieValue: 2 + attackRiderDieValue: 3 + commanderStrikeBonus: 7 under `attack: { weaponType: 'melee' }` (TYPELESS). Asserts: formula/total/rolls = `"1d8+3 + 7 [Commander's Strike]"`/18/`[8,3,7]` (the labelKey source folds its OWN label honestly under the typeless attack — MN-003 untouched); the refused stickies' store values STILL 2 and 3 (armed — direct evidence, read off the strict store); setRuntimeValue calls = EXACTLY the CS trio (zero writes for the refusals); errSpy ×2, err[0] names `feintingAttackDieValue` + `same_as_weapon`, err[1] names `attackRiderDieValue` + `same_as_weapon` (per-source granularity — each armed sticky refuses with its own named err). MUTANT: restore the `|| 'same_as_weapon'` tail → formula reddens to `' + 2 [same_as_weapon] + 3 [same_as_weapon] + 7 [...]'` AND both stickies are consumed on faces that must refuse (the store reads redden too).
2. **t12 — declared `same_as_weapon` token refusal (the 6b leak retired):** seeds lungingAttackDieValue: 6 under `attack: { weaponType: 'melee', damageType: 'same_as_weapon' }` (hand-built row — equipment rows never carry the token). Asserts: byte-identical pass-through (`1d8+3`/11/`[8,3]`); setRuntimeValue NEVER called; the sticky STILL 6 (armed); err ×1 containing `same_as_weapon`. The no-legs ruling (#1154, same sticky family) applied: the declared token is unresolvable here → loud refusal, not a fold. MUTANT: restore the tail → `+ 6 [same_as_weapon]` + the die consumed.
3. **t13 — the builder `''` absence idiom + non-string corrupt faces (table, the file's t2/t4 idiom):** `attackRiderDieValue: 5` seeded; cases `''` (the old `'' || tail` fabricated `[same_as_weapon]`) and `42` (the old code TypeErrored — `(42).toLowerCase()`; the resolver turns the crash into the adjudicated loud refusal). Both: byte-identical pass-through, sticky STILL 5, zero writes, err ×2 total.

**Byte-identity controls — all green UNCHANGED:**
- **t7** (typed 'Slashing' → `[slashing]` ×4 + `[Commander's Fury]` source stamp + the exact 7 writes) — the explicit-face control: the resolver returns 'Slashing' VERBATIM, consume's existing :278-era lowering produces `[slashing]` — byte-identical to the old tail's output (the case-normalization resolution, §3).
- **t8** (ranged gate — typeless attack, nothing armed → zero writes; unarmed 'bludgeoning' → `[bludgeoning]`).
- **t9** (zero-value falsifier — TYPELESS attack, nothing armed → no err fires: the armed check is FIRST, an unarmed sticky on a typeless attack is not a corrupt face).
- **t10** (commanderStrike default label under a typeless attack `{}` — the per-source asymmetry face, unchanged).
- **The #1149 live-twin lane:** attackRollDamageCalc-radiantSoul.test.js (the Radiant Soul latch :35-68) + attackRollDamageSteps-damageRolling.test.js (the Elemental Affinity chooser-skip face :113) ran UNCHANGED green in run 2; the diff proves ZERO touched lines inside :24-68 (byte-identity by construction — additions start at :259).
- **#1159 face-F family + #1154 sibling (adjacent template controls):** useAttackDamageResolution.maneuvers.test.js (the face-F pins) + useAttackDamageResolution.refusalDieFold.test.js + handleSuperiorityBonuses.test.js (consumer-2's lane — the resolver shape's origin) — green at prior counts.
- **#1159's landed flip/migration files in the steps family** (cleaveMastery t4, featureDamage brokenRider) — green inside run 2's 17-file family.

## 6. RAW verification numbers (every run — scoped only; the full suite was NOT run per the fence; the orchestrator owns the checkpoint sweep — baseline sweep #154 GREEN 4083/40,518/0)

| # | Run | Files | Tests | Failed |
|---|-----|-------|-------|--------|
| 1 | DIRECT: attackRollDamageSteps-bonuses-basic.test.js (the step's home — 11 prior pins incl. the 4 byte-identity controls + 3 new) | 1 | 14 | 0 |
| 2 | attackRollDamageCalc family: the 3 attackRollDamageCalc-*.test.js + the 11 attackRollDamageSteps-*.test.js (golden census, damageRolling [EA twin], radiantSoul [RS twin], cleave/featureDamage/topple/tacticalMaster/natural20/weaponHit/endgame/automationBonuses) + the 3 attackRollPostDamage.* (#1159 adjacent) | 17 | 218 | 0 |
| 3 | #1159 face-F family (maneuvers + refusalDieFold) + #1154 sibling (handleSuperiorityBonuses) + earlyReturns-generic canary | 4 | 34 | 0 |
| 4 | FULL useAttackDamageResolution* hook family (lens (b) — 29 .test.js + 1 .jsx) | 30 | 202 | 0 |
| | **TOTAL** | **52** | **468** | **0** |

Exact-prior-count matches: run 3's canary = #1159's 1/5; run 4 = #1159's lens-(b) family 30/202 EXACT; run 2's postDamage/cleaveMastery/featureDamage controls = #1159's landed counts.

**Lint:** `npm run lint` (full, --max-warnings 0) — **CLEAN (zero warnings, zero errors)** on the first run. NO foreign transients from the #1157/#1160 in-flight lanes observed at run time.
**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` — OK (53 timer sites, all benign UI categories; this pass added ZERO timers).

## 7. Files changed

- `src/services/combat/steps/attackRollDamageCalc.js` — file-private `superiorityDieLabel` resolver (#1154's shape verbatim) + the :272 tail retired to the resolver + the per-source validate-first refusal gate inside `consume` (after the armed check) + the dead typeof-string ternary removed + census/doctrine comments. The EA/Radiant-Soul latches (:24-68), the :247 ladder, the commanderStrike block, and the step structure are byte-untouched (diff-verified: the source deletions are EXACTLY the old :272 tail line + the old ternary line).
- `src/services/combat/steps/attackRollDamageSteps-bonuses-basic.test.js` — test-map header (10→13) + t11/t12/t13 added.
- `.opencode/plans/fixpass-1161-attackRollDamageCalc-token-face.md` — this record.

**Zero fences crossed:** #1157's set (heroism/protection handlers) · #1160's set (beguiling/MonsterCardHelpers) · useAttackDamageResolution.js / attackRollPostDamage.js / useModalHandlers.js / useCharActionsCleave.js (#1159 landed-uncommitted — READ-ONLY references; their diffs are additive from THEIR lanes, untouched here) · attackRollBonuses.js / executeAttackRider.js / attackRiderHandler.js / reactionDamageHandler.js / handleSuperiorityBonuses.js (#1148/#1150/#1152/#1154 — read-only) · the combat/steps/ deletions (#1149 — attackRollDamageCalc.js SURVIVED those deletions and is its live-twin verification file) · the #1144/#1145/#1140/#1156 sets · public/campaigns/** — ALL UNTOUCHED. Zero data edits. Working-tree footprint verified at exactly the two MAY-TOUCH files.

## 8. Rulings NOT re-adjudicated

- #1148's 6a ruling (absent → refuse — no fabrication AND no borrow-on-absent) + the validate-first-before-the-write ordering — composed as ruled.
- #1154's no-legs ruling on the four context-type stickies (CONTEXT-TYPE sources; the maneuver-name label system belongs to the labelKey sources) — applied verbatim to :272's four consume faces; the declared-token refusal is the ruling's honest outcome, not a new ruling.
- #1154's per-source composition (labelKey sources fold their own label system under a typeless context; context-type sources refuse per-source with the sticky staying armed) — composed as ruled; t11 is its consumer-1 twin.
- #1159's face F template (riderDieFoldLabel shape = #1154's superiorityDieLabel shape; loud err naming the sticky; zero writes; sticky re-armable) — composed verbatim.
- #1148's latch/uses-untouched doctrine (a spent superiority die is never consumed on a corrupt face) — the sticky-armed evidence in t11/t12/t13.
- #1154 §3.1's token-source closure (zero production token producers post-#1159) — cited as the census basis for the declared-token face being hand-built-only.
- The explicit-VERBATIM principle — applied with THIS lane's byte-identity requirement: the resolver returns verbatim; the lane's EXISTING consume-internal lowering is preserved (t7 proves `[slashing]` unchanged). No NEW normalization was added anywhere.
- Owner item 21 (:247 te.label ladder — book-silent design call) — untouched, stays queued to the owner.

## 9. Follow-ons triaged per the Defect Class Charter (at filing time)

| Discovery | Triage |
|---|---|
| **:247 — the te.label ladder** (`te.label \|\| (te.damageType \|\| ctx.attack?.damageType \|\| 'same_as_weapon').toLowerCase()`) — the SECOND same-token face in this file, now the ONLY remaining `same_as_weapon` fabrication tail in attackRollDamageCalc.js (grep-verified post-edit). Already queued as **owner item 21** (book-silent design call — what label a typeless GM damage_bonus rider should carry is a design question the book does not answer); its blessing pin t6 stays until the owner rules. | **Owner short-list — ALREADY QUEUED (item 21). No new dispatch.** |
| **consume's boolean return is unread** — `consume(...)` is called at all four sites with the return value discarded (grep-verified: zero assignments); the `return true`/`return false` shape is pre-existing (NOT introduced by this pass — the old code had the same shape). A Class E dead-code assessment (100%-sure bar: the no-reader census is this record's evidence; the deletion decision needs the bar + the pin handling) is a SEPARATE dispatch candidate — the S93 label guard stands either way. | **Class E census-first — new dispatch candidate** |
| **The old code's non-string TypeError** (`(42).toLowerCase()`) — pre-existing crash face, now an honest loud refusal + zero writes (t13 pins it). Fixed BY this face — no residual. | **Record — closed by this pass** |
| **The dual-consumer map deliverable** — #1154 §8's "record — no dispatch" item (the superiority-sticky architecture map owed to the S87-family census) is CLOSED by §2 of this record: consumer 1 (pipeline, attack-row label, +pendingRiposteDieValue) vs consumer 2 (log wrapper, context label, #1154-guarded), the one-key set difference, the first-consumer-wins consume-and-clear coordination, and the re-armable doctrine's cross-consumer value (a refused die survives for the other consumer). | **Record — closes #1154's open map item** |
| **S93's census input to #1159's fold** — face F (:962→:1033) arms attackRiderDieValue validate-first; :272's consumer now refuses per-source on the same sticky. The arm-side (:1033) and consume-side (:301-325) gates now compose into ONE validate-first chain per sticky key: a die whose label cannot resolve is never armed AND never consumed — the token leak is retired at BOTH ends of the pipeline's attackRiderDieValue lane. | **Record — closure note (no action owed)** |

## 10. Bottom line

- **Face landed: 1/1** — the :272 `|| 'same_as_weapon'` tail RETIRED (file-private `superiorityDieLabel` = #1154's shape verbatim; per-source validate-first refusal inside `consume` after the armed check; loud err naming each sticky key; zero formula bytes, zero total/rolls mutation, ZERO setRuntimeValue writes; sticky re-armable). The dead typeof-string ternary removed in the same reshape. The :247 face stays owner item 21 (untouched).
- **Census verdict: corrupt-only** (equipment-derived player-lane attack rows — #1123 typeless-zero; declared-token face hand-built-only per #1154 §3.1's closure; ZERO resolution legs per #1154's no-legs ruling on the same sticky family) → Class C family extension, auto-dispatch — no owner short-list, no STOP.
- **Pins: 0 flipped (none existed for this face — verified before assuming) + 3 added strongest-form — zero deleted-to-pass.** Healthy lanes byte-identical: t7/t8/t9/t10 green UNCHANGED; the #1149 twin lanes (EA + Radiant Soul latches) byte-untouched by diff and green; #1159/#1154's controls at exact prior counts.
- **RAW: 4 scoped runs — 52 files / 468 tests / 0 failed** · lint clean (first run, zero foreign transients) · no-timers OK · no fences crossed · campaign data untouched · zero data edits.