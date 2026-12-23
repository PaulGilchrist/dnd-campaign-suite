# fixpass#1245 — S219 badge-lane consumer-side tail census (F1/F2) + damage_bonus fold-leg Class E deletion (F3)

**Queue line:** S219 (.opencode/plans/test-maintain-bugs.md) — #1241's follow-ons F1/F2/F3: the badge lane's own consumer-side `te.value || N` tails + the fold residual.
**Fixpass:** #1245 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1241-tail-census-comments.md` (the per-face verdict table + the ac_penalty fold guard's landed shape + the producers analysis).

---

## (F1/F2) PER-TAIL CENSUS — the badge lane's consumer-side `te.value || N` tails

Method (per the dispatch): locate each tail at current bytes → CENSUS the post-fold-guard reachability (can the badge-side tail STILL see a valueless/corrupt value — a direct te-row read bypassing the fold? a GM-add row? a shape the fold guard lets through?) → the game-value reach (the badge renders −N AC / −10 ft Speed to the player) → verdict (LIVE fabricator → guard per B5-13; NO-OP/CONSISTENT → keep-with-evidence).

**The mechanism fact both faces turn on:** the badge lane reads the RAW te bucket — `findDirect(ctx, effect)` (ConditionEffectBadges.jsx:66) scans `ctx.targetEffects` (the component prop, the campaign bucket). #1241's fold guard writes NOTHING for a refused row, but the raw row STAYS in the bucket and the badge spec still finds it. The dispatch's parenthetical "[zero writes — they never reach the badge]" is wrong about the mechanism: the fold guard's zero writes only suppress `effects.acPenalty`; the badge lane is fold-INDEPENDENT. (This is exactly #1241 F1's own wording: "It reads the te ROW's `value` directly — independent of the fold.")

| # | Badge tail (current bytes) | Post-fold-guard reachability | Game-value reach | Verdict |
|---|---|---|---|---|
| F1 | `ac_penalty` `ctx.te.value \|\| 2` — ConditionEffectBadges.jsx:347 (label `AC −${...}` + tooltip `AC reduced by ${...}`) → **GUARDED** | **YES — corrupt rows reach the badge.** The badge's `findDirect(ctx, 'ac_penalty')` reads the raw row, bypassing the fold's refusal. Producer census (re-verified at current bytes): every live producer AUTHORS the value — `grantAcPenaltyClause` ×2 (saveProcessing.js:1273 + SaveAttackAoeModal.jsx:1355) write `Number(clause?.value) \|\| 2` (the clause parsed from the save_effect book text by `parseAcPenaltyClause`, MonsterCardHelpers.js:242 — always a positive finite number); the GM-add lane ALWAYS writes a numeric value (EffectAdder.jsx:176 `value: hasField('value') ? effectValue : undefined` + :118 prefill from the registry default 2 — and a CLEARED input lands `parseInt('') \|\| 0` → **0**, which the fold guard ALSO refuses (`<= 0`) while the badge tail launders `0 \|\| 2` → −2). No monster `hit_target_effect: 'ac_penalty'` row exists (monsters.json grep: of the three keys, only frozen_grip :38410). `slowHandler` writes NO ac_penalty te (SP-109 — slowHandler.test.js:333-336 confirms the strip-only behavior; slowEffects.js `SLOW_TE_EFFECTS` is the CLEANUP list, not a producer). → a valueless ac_penalty row is CORRUPT-ONLY (the #1241 fold-side verdict, verbatim). | Renders "AC −2" / "AC reduced by 2" to the player — a FABRICATED game-value claim for a row the fold REFUSES to enforce (display/enforcement inconsistency — the exact point #1241 F1 flagged: "an inconsistency the fold guard now highlights"). | **GUARD — LIVE FABRICATOR (corrupt-only, consumer-side sibling of the #1241 fold guard; charter Class A).** Find-side validate-first with the SAME predicate as the fold guard (`!Number.isFinite(te.value) \|\| te.value <= 0` — no coercion divergence: string values refuse on BOTH sides) + loud `console.error` + honest absence: the refused row falls through to the GENERIC registry badge lane (`buildGenericBadges`, ConditionEffectBadges.jsx:752 — the 4.7(a) mover-side shape): honest registry copy ('AC Penalty' / "The creature's Armor Class is reduced by N.") + the × removal affordance stays live. `build` then reads `te.value` VERBATIM (the `|| 2` tail retired from label + tooltip; find guarantees a valid authored positive number — the fold's post-guard `effects.acPenalty += te.value` shape). |
| F2 | `frozen_grip` `ctx.te.value \|\| 10` — ConditionEffectBadges.jsx:333 (label `Speed -${...}` + tooltip `Speed reduced by ${...} ft`) → **KEPT** | The sole valueless-row producer is the hit_target_effect PASSTHROUGH — valueless BY DESIGN (`applyHitClauseTargetEffect`, handlePlainDamage.js:1403-1409, writes `{duration, ability?}` — NO value; monsters.json:38410 Ice Devil Ice Spear carries the book prose, not a structured value). The book FIXES 10 ft for the one live row ("its Speed decreases by 10 feet" — monsters.json:38406 description, verified at current bytes). The GM-add lane always authors a numeric value (registry prefill 10, targetEffectDefinitions.js:1652; ma1012 test T2 pins the value: 15 GM face → 'Speed -15'). | "Speed -10" / "Speed reduced by 10 ft" — the BOOK-CORRECT value for the valueless-by-design lane. The badge tail is the DISPLAY-SIDE TWIN of the fold tail #1241 ruled RULES-DEFINED (conditionEffects.js:455-457, kept): same predicate, same launder, same lane. | **KEEP — CONSISTENT (evidence comment added, comment-only).** The tail can only fire on book-correct rows (the passthrough lane's 10 ft; a GM-authored 0 folds to the same 10 as every other falsy shape — consistent with the kept fold tail). Its output is never a fabricated game value. Guarding would refuse the book-correct −10 ft — the fold-side keep's reasoning, verbatim. |

**Net:** 1 GUARD (ac_penalty — the consumer-side sibling of the #1241 fold guard) · 1 KEEP-with-evidence (frozen_grip — consistent with the fold-side keep).

### The ac_penalty badge guard (the one behavioral change)

`ConditionEffectBadges.jsx` ac_penalty spec (:353-380 after the edit) — the find-side validate-first guard:

```js
find: ctx => {
    const te = findDirect(ctx, 'ac_penalty')
    if (te && (!Number.isFinite(te.value) || te.value <= 0)) {
        console.error(`[ConditionEffectBadges] ac_penalty te row authors no valid AC-penalty value — refusing to fabricate one (B5-13, consumer-side sibling of the fold guard):`, te.value)
        return undefined
    }
    return te
},
build: ctx => ({ label: `AC \u2212${ctx.te.value}`, ... tooltip: `AC reduced by ${ctx.te.value} by ...` }),
```

- **Predicate:** IDENTICAL to the #1241 fold guard (conditionEffects.js:743) — the consistency criterion of the census is fold/badge agreement; no coercion divergence (a string value refuses on both sides).
- **Honest absence:** find returns undefined → the spec is skipped (`buildSpecBadges` :786) → `represented` never gains 'ac_penalty' → `buildGenericBadges` renders the registry badge (label 'AC Penalty', description copy + source, × removal evicts the row via `removeTargetEffect`). No fabricated number anywhere; the row stays visible and GM-removable.
- **Zero writes:** the badge renders nothing for the refused face; the te row itself is untouched.
- **Valid-row bytes:** unchanged — for any authored positive number the tail never fired, so label/tooltip are byte-identical to before (`AC −3` renders `AC −3`).
- **Cadence:** the loud error fires per card render for a corrupt row — the same cadence as the fold guard (computeConditionEffects runs per card render, :951). Corruption is unreachable from live producers; the error only fires if a corrupt row exists — the loud-disclosure intent.

---

## (F3) CLASS E TRACE — the damage_bonus fold's `riderAttackBonus` leg

**The leg (current bytes pre-edit):** conditionEffects.js:497-499 — `damage_bonus: (effects, te) => { effects.riderAttackBonus = (effects.riderAttackBonus || 0) + (te.value || 0); }`.

**Producer census (the 100%-sure bar — does any live damage_bonus te row carry a numeric value?):**

| Producer | Authors a value? | Evidence (current bytes) |
|---|---|---|
| `buildRiderEffect` (attackRiderHandler.js:679-703) — the SOLE generic te-row producer for rider options | NO — copies `value: pickOrNull(option.value)` (:685), and `pickOrNull = value \|\| null` (:675-677). Every live damage_bonus OPTION authors `damageExpression`/`damageType`, never `value`: 2024/feats.json:3259/3265 (Enhanced Unarmed Strike — verified verbatim: damageExpression/damageType only); the `option: 'damage_bonus'` data rows (feats.json:91/256/656, 2024/feats.json:787) map via `mapAutomationEffectOption` (automationInfoBuilder/attack.js:98-104) which returns `{ name, effect, damageExpression, damageType }` — NO value field | NO |
| GM-add lane (EffectAdder) | CANNOT — `damage_bonus` is UNREGISTERED (targetEffectDefinitions.js has ac_penalty :1589 + frozen_grip :1645, NO damage_bonus entry; the GM tool offers the registry, createEffectAdderHandlers.js) | NO |
| hit_target_effect passthrough | NO row exists (monsters.json grep — of ac_penalty/frozen_grip/damage_bonus, only frozen_grip :38410) | NO |
| Direct handler te-writes | NONE (grep `'damage_bonus'` across src: the only te-row writes are buildRiderEffect's generic copy + mapAutomationEffectOption + test fixtures) | NO |
| `damageHandlers.damage_bonus` (automationInfoBuilder/damage.js:61-72) | N/A — builds AUTOMATION info (`type: 'damage_bonus'` feature info for the action lane), never a te row | N/A |
| `applyEnvenomWeapons` (attackRiderHandler.js:756+) | N/A — reads passives (automation rows), applies damage directly, writes NO te row | N/A |

→ **Every live damage_bonus te row has `value: null` → the leg always adds `null || 0` = 0.**

**Reader classification (EVERY reader of the folded `riderAttackBonus` — does any read expect the damage_bonus write?):**

| Reader | Behavior with a +0 write | Expects the damage_bonus write? |
|---|---|---|
| ConditionEffectBadges.jsx:448-449 | `guard: ctx => ctx.effects.riderAttackBonus > 0` — +0 never renders the '+N to hit' badge | NO |
| MonsterCardBody.jsx:159 | `if (condEffects.riderAttackBonus > 0)` — +0 never renders | NO |
| MonsterCardModal.jsx:2934 | `const effectiveBonus = bonus + (targetEffectData.riderAttackBonus \|\| 0)` — +0 changes nothing | NO |
| conditionEffects.js:88 (initializer) / :317 (`next_attack_bonus` fold, `parseInt(te.value, 10) \|\| 5`) | NOT readers — the field's initializer and its LIVE writer via a DIFFERENT te key (untouched; the badge's removeAction is 'next_attack_bonus') | N/A |
| Test files | Mock/injection of the field (consumer-lane tests — `'+5 to hit'` badge, rollAttack bonus fold); none route through the damage_bonus fold except the compute census row (flipped below) | NO |

**Verdict: CLEANLY DEAD → DELETE the leg** (the handler's only line — the handler goes; the key becomes UNREGISTERED → inert by contract via the `EARLY_TARGET_EFFECT_HANDLERS[te.effect]` lookup, conditionEffects.js:823 — the push/prone_and_push/topple/mass_fear precedent). The te ROWS' fate is independent of the fold: `attackRollDamageCalc.js:231` reads them directly on the option lane (`te.effect === 'damage_bonus' && te.damageExpression`), and the grant-log descriptor (attackRiderHandler.js:909) reads `damageExpression`. The field stays LIVE via `next_attack_bonus` (:317).

**Compatibility with #1241's verdict:** #1241 kept the `|| 0` TAIL (a no-op launder, NOT a fabricator — guarding would spam legitimate valueless rows). #1245 deletes the LEG itself (dead weight — its write is observationally IDENTICAL to no write for every live row). Both verdicts stand: the tail census asked "is the launder a fabricator?" (no), the Class E trace asked "is the leg dead?" (yes — the dispatch's explicit framing: "dead weight … Class E trace → delete if cleanly dead"). The tombstone in conditionEffects.js records both.

---

## Fixes (4 files — the fence)

1. **`ConditionEffectBadges.jsx`** — ac_penalty spec (:353-380 post-edit): find-side validate-first guard (the #1241 fold-guard predicate) + loud `console.error` + fall-through to the generic registry badge; `build` reads `te.value` verbatim (the `|| 2` tail RETIRED from label + tooltip). frozen_grip spec (:327-343 post-edit): census evidence comment (KEEP — comment-only, tail untouched).
2. **`conditionEffects.js`** — the `damage_bonus` handler DELETED (the leg was its only line) + the Class E tombstone (producer census + reader classification + the #1241-compatibility note).
3. **`conditionEffectsCompute.test.js`** — the :293 census pin flipped to the inert contract (below).
4. **`ConditionEffectBadges.test.jsx`** — 2 new pins (below).

In-flight lanes untouched: CharBonusActions.jsx (#1243), savePrompt.js + savePrompt.test.js + radianceOfDawnHandler.test.js (#1244). `public/data/**` read-only census. Git strictly read-only. Campaign data: none (code-only lane).

---

## Pins flipped / added (strongest form — no deletions-to-pass)

**conditionEffectsCompute.test.js:**
1. **FLIPPED :293** — `'damage_bonus stamps bonus only — expression/type legs deleted (fixpass#1236)'` expected `{ riderAttackBonus: 5 }` for the `{ effect: 'damage_bonus', value: 5, damageExpression: '2d6', damageType: 'fire' }` fixture → NOW `'damage_bonus te row is inert — riderAttackBonus leg deleted (dead weight, fixpass#1245)'` expects `{}`. **The fixture KEEPS the `value: 5` shape — the strongest falsifier:** even a value-bearing row now folds NOTHING (reverting the deletion re-adds `riderAttackBonus: 5` → the pin fails). **Why the flip is honest:** the `value: 5` fixture shape is NOT a live producer shape (no producer authors a value on a damage_bonus row — the F3 trace above); the pin now records the fixed behavior (the leg is gone, not gated).

**ConditionEffectBadges.test.jsx (2 NEW pins — the 4.7(a) shape, the base lane's own precedent for "row must not render the dedicated badge → registry copy renders instead"):**
2. **NEW refusal pin** — `'a corrupt valueless ac_penalty row never renders a fabricated AC penalty number — the registry copy renders instead (B5-13, fixpass#1245)'`: the valueless row renders NO 'AC −2' text; the generic 'AC Penalty' registry badge renders (exactly 1 badge); the exact loud message asserted via `vi.spyOn(console, 'error')` (the #1241 refusal-pin idiom, second arg `undefined`). Falsifier: reverting the guard re-adds 'AC −2' + silences the error → fails.
3. **NEW accept-face pin** — `'an authored ac_penalty value renders verbatim — the guard accepts the producer-authored number (fixpass#1245)'`: `value: 3` → 'AC −3' renders verbatim (exactly 1 badge). Guards the accept path — a future over-broad guard that over-rejects valid rows fails here (the fold-side "ac_penalty honors explicit value" twin, conditionEffectsCompute.test.js:343).

**KEPT (green, unedited):** #1241's landed pins — the ac_penalty fold refusal pin (:263-271) + COVERED_ELSEWHERE (:249) + the valid-value face (:343); the speed_reduction/frozen_grip fold census pins (:219/:223) + the frozen_grip explicit-value face (:341); the ma1012 frozen_grip badge pins (my frozen_grip change is comment-only — both T1/T2 green); the base-lane '+5 to hit' rider row (ConditionEffectBadges.test.jsx:94 — the `riderAttackBonus` CONSUMER lane; the field stays live via next_attack_bonus); MonsterCardModal.logic/helpers riderAttackBonus→rollAttack pins; the registry golden (targetEffectDefinitions.test.js:177/:180). **No test deleted.** Net census-test count +2 (the two new badge pins).

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state).

**Affected (the pin flip + the new pins):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/components/initiative/ConditionEffectBadges.test.jsx

 Test Files  2 passed (2)
      Tests  231 passed (231)
   Start at  04:55:10
   Duration  783ms (environment 33%, tests 26%, transform 22%, import 11%, setup 6%)
```

**Control batch 1 — the badge lane family (21 files — every ConditionEffectBadges.* test file):**
```
npx vitest run ConditionEffectBadges

 Test Files  21 passed (21)
      Tests  139 passed (139)
   Start at  04:55:25
   Duration  2.20s (transform 39%, environment 29%, tests 11%, setup 4%, import 23%)
```

**Control batch 2 — the fold family + the ac_penalty producer/consumer lanes + the riderAttackBonus consumer lanes (10 files):**
```
npx vitest run conditionEffects.test.js conditionEffectsCombine.test.js \
               targetEffectDefinitions.test.js saveProcessing.ac-penalty.test.js \
               SaveAttackAoeModal.ac-penalty.test.jsx MonsterCardHelpers.ac-penalty.test.js \
               MonsterCardModal.ac-penalty.test.jsx MonsterCardModal.logic.test.jsx \
               MonsterCardModal.helpers.test.jsx CharSummary-BadgesAndAC.test.jsx

 Test Files  10 passed (10)
      Tests  289 passed (289)
   Start at  04:55:31
   Duration  1.19s (environment 37%, tests 25%, transform 21%, import 12%, setup 7%)
```

**Control batch 3 — the #1234/#1236/#1239 family pins + the census-cited lanes (8 files — the SP-109 slow lane + the hitClause frozen_grip landing):**
```
npx vitest run conditionEffects.clairvoyant.test.js conditionEffects.symbol-discord.test.js \
               conditionEffects.animal-spirit.test.js conditionEffects.bolster.test.js \
               conditionEffectsInternal.test.js restoreBalance.test.js \
               handlePlainDamage.hitClause.test.js slowHandler.test.js

 Test Files  8 passed (8)
      Tests  151 passed (151)
   Start at  04:55:41
   Duration  858ms (environment 53%, tests 31%, transform 18%, import 13%, setup 11%)
```

**Control batch 4 — the speed-fold consumers (3 files):**
```
npx vitest run charSummaryCalc.cla118-lineage-speed.test.js \
               charSummaryCalc.ft105-dash-speed.test.js charSummaryCalc.wind-walk.test.js

 Test Files  3 passed (3)
      Tests  12 passed (12)
   Start at  04:55:48
   Duration  392ms (environment 73%, setup 13%, tests 11%, transform 14%)
```

**ESLint (all 4 edited files, `--max-warnings 0`):**
```
npx eslint ConditionEffectBadges.jsx conditionEffects.js conditionEffectsCompute.test.js \
           ConditionEffectBadges.test.jsx --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check conditionEffects.js` OK.

**Totals:** 44 files / 822 tests passed across the affected + control runs; 0 failures.

---

## Follow-ons (report, don't touch)

- **(G1) The ac_penalty PRODUCER-side `|| 2` tails are now the last `|| 2` launders in the ac_penalty family** (saveProcessing.js:1273 + SaveAttackAoeModal.jsx:1355 — `Number(clause?.value) || 2`): a corrupt/absent clause launders to a fabricated −2 at the WRITE side, so the bucket never sees a valueless row from these producers (the fold + badge guards above only catch hand-seeded/cleared-input corruption). #1241 F5 already listed these for their own producer-census turn; they remain OUT of this fence. Now the most actionable sibling — the display/enforcement sides are both guarded; only the write side still launders.
- **(G2) The GM-add cleared-input shape** (`parseInt('') || 0` → `value: 0`, EffectAdder.jsx:372): now consistently refused by BOTH guards (the fold's `<= 0` + the badge's identical predicate) — the row renders the generic registry badge + a loud disclosure on both lanes. No action needed; recorded as a reachable corrupt shape the guards now handle honestly. (A future pass could make the GM-add input refuse-empty instead of laundering to 0 — a UI-lane decision, out of this fence.)
- **(G3) The #1241 F5 producer/log-side list stands** (brutalStrikeGrants.js:9-15, giantAncestryTraits.js:113, attackRiderHandler.js:731/:905, saveAttackHandler.js:46) — OUT of this fence, their own turns. **New sighting during the F3 trace:** attackRiderHandler.js:765-766 + :773 (`applyEnvenomWeapons` — `rollExpression(envenomPassive.automation?.damageExpression || '2d6')`, `rollResult?.total || 7`, `damageType || 'Poison'`): the `|| 7` is a B5-13-class damage fabricator candidate (a failed roll would launder to 7 damage); the `|| '2d6'`/`|| 'Poison'` are log/copy fallbacks. Producer-census turn.
- **(G4) The `next_attack_bonus` fold's `parseInt(te.value, 10) || 5` tail** (conditionEffects.js:317): the field's LIVE writer, same `|| N` family as the guarded legs — NOT in this dispatch's scope (F3 was the damage_bonus leg only); the `next_attack_bonus` census (does its producer author the value?) is a future tail-census item.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read-verified this pass — the two badge tails located at current bytes (:333/:347 pre-edit); the fold-side guard + kept tails + the damage_bonus leg read at current bytes; the producer censuses (grantAcPenaltyClause ×2 + parseAcPenaltyClause; the EffectAdder value lane :176/:118/:372; the registry entries ac_penalty :1589 / frozen_grip :1645 / damage_bonus ABSENT; buildRiderEffect + pickOrNull; mapAutomationEffectOption attack.js:98-104; 2024/feats.json:3259/3265 verbatim; the monsters.json hit_target_effect census — only frozen_grip :38410 of the three keys; applyHitClauseTargetEffect's valueless write; the SP-109 slow strip-only lane); the reader classification (all three riderAttackBonus readers + the initializer/next_attack_bonus writer); the dispatch mechanism (`EARLY_TARGET_EFFECT_HANDLERS[te.effect]` :823); the badge-lane machinery (buildSpecBadges find→guard→build + buildGenericBadges fallback + dedupeByLabel).
- Fence honored: edited ONLY `ConditionEffectBadges.jsx` + `ConditionEffectBadges.test.jsx` + `conditionEffects.js` + `conditionEffectsCompute.test.js` (+ this record). `git diff` confirms ConditionEffectBadges.test.jsx is EXACTLY my hunk; the `conditionEffects.js` / `conditionEffectsCompute.test.js` / `ConditionEffectBadges.jsx` diffs include PRE-EXISTING uncommitted landed work (#1234/#1236/#1239 in the conditions files; parallel in-flight fixpasses across the tree — e.g. CharBonusActions.jsx #1243, savePrompt #1244) — NOT this pass. In-flight lanes untouched. `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): F1 resolved as Class A (no-fallback law — a proven live consumer-side fabricator, auto-dispatch per the charter); F2 as keep-with-evidence (rule-defined, consistent with the #1241 fold-side keep); F3 as Class E (dead code — cleanly dead at the 100% bar, auto-dispatch). No owner short-list item arose; the follow-ons (G1-G4) are reported debts for their own turns.