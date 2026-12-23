# fixpass#1247 — S207 BATCH 1 producer/log-side tail census (G1/G3/G4) — per-face verdicts + corrupt-only guards

**Queue line:** S207 BATCH 1 (.opencode/plans/test-maintain-bugs.md) — the identified faces from #1245's G1/G3/G4 follow-ons: the producer-side `|| N` launders (ac_penalty `|| 2` pair, brutalStrikeGrants fallback, Frost's Chill `|| 10`, the envenom roll legs, the log/copy faces) + the `next_attack_bonus` fold tail (G4).
**Fixpass:** #1247 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1245-badge-tail-census.md` (the verdict table + census method + G1/G3/G4 verbatim) + `.opencode/plans/fixpass-1241-tail-census-comments.md` (the fold-side precedents — the ac_penalty guard idiom + the rules-defined keeps + the decisive census question).
**The decisive question (both passes):** "does the producer author the value?" — YES → a valueless row is corrupt → guard; NO → keep when the book fixes the value or the tail is a no-op.

---

## PER-FACE VERDICT TABLE

Method (per the dispatch): locate each tail at current bytes (the #1245 cites had drifted — re-located) → CENSUS the PRODUCERS (does every live producer author the value?) → the GAME-VALUE reach (write-side laundering into the bucket? a rolled damage total? a log/copy face?) → verdict (CORRUPT-ONLY → guard per B5-13; RULES-DEFINED → keep-with-evidence; NO-OP/LOG-COPY → keep).

| # | Face (pre-edit cite) | Tail | Producers (do they author the value?) | Game-value reach | Verdict |
|---|---|---|---|---|---|
| 1 | `saveProcessing.js` grantAcPenaltyClause :1273 (G1) | `Number(clause?.value) \|\| 2` | **parseAcPenaltyClause (MonsterCardHelpers.js:239) ALWAYS authors the parsed −N** — the regex `[\u2212-]\s*(\d+)\s*penalt(?:y\|ies) to AC` yields `Number(m[1])` (a non-negative finite number) or null; the call site (:722) gates on the clause's truthiness | **WRITE side** — the laundered `2` is written by `registerTargetEffect` as a VALID-looking te value: the #1241 fold guard + #1245 badge guard (both refuse valueless/invalid rows) can NEVER catch it (G1 verbatim: "the bucket never sees a valueless row from these producers") | **GUARD — CORRUPT-ONLY (Class A).** Producer authors → a valueless clause value is corrupt-only. Landed: validate-first with the family predicate (`!Number.isFinite(value) \|\| value <= 0`) + loud console.error + zero writes (no te, no clock, no grant log). Post-edit :1284-1287. |
| 2 | `SaveAttackAoeModal.jsx` grantAcPenaltyClause :1355 (G1) | `Number(acPenaltyClause?.value) \|\| 2` | Same producer (parseAcPenaltyClause via MonsterCardModal.jsx:384/:2357); the picker gate (:1197 `if (!success && acPenaltyClause)`) admits only a truthy clause | Same WRITE side (the modal's te grant lane) | **GUARD — CORRUPT-ONLY (Class A).** Twin guard, identical predicate + message shape. Post-edit :1365-1368. |
| 3 | `brutalStrikeGrants.js` brutalStrikeFeet :9-15 (G3) | `return fallback` (callers passed 15) | **Every live option embeds the feet in a token**: Forceful Blow `effect: "push_15ft"` (2024/classes.json:409), Hamstring Blow `value: "15_ft_until_start_of_next_turn"` (:414, :571, :735) — the value OR effect leg parses | **WRITE side** — the fabricated feet become `te.value` on the speed_reduction/push grant rows (ft of Speed reduction / push distance). Both callers (contextBuilder-sync.js:296, attackRollBonuses.js:379) already skip a null grant (`if (!grant) continue`) | **GUARD — CORRUPT-ONLY (Class A).** `return fallback` retired (param dropped); unparsable option → loud console.error + null grant (the file's own :66 unregistered-effect idiom). Post-edit :9-22 + call-site null checks :59-60/:78-79. |
| 4 | `brutalStrikeGrants.js:28` next_attack_bonus producer leg (G4 producer census — class-C sibling of #5) | `option.value \|\| 5` | **Both live Sundering Blow rows author `value: 5`** (2024/classes.json:581 lv13, :745 lv17); the GM-add lane prefills the registry default 5 (targetEffectDefinitions.js:70) | **WRITE side** — the laundered `5` becomes `te.value` → the fold (+5 to hit) AND d20RollComputation.js:123 (the attack-roll lane) both read it; a fabricated +5 attack bonus | **GUARD — CORRUPT-ONLY (Class C — family extension of the #5 adjudicated fix: identical instance, same te key, same launder-to-5, same fenced file).** Validate `Number(option.value)` (finite + > 0) → loud error + null grant. The `disadvantage_on_next_save` leg KEEPS `|| null` — valueless BY DESIGN for that effect (its fold ignores the value). Post-edit :30-44. |
| 5 | `giantAncestryTraits.js:113` Frost's Chill (G3) | `parseInt((... \|\| '').replace('_ft',''), 10) \|\| 10` | **The one live frosts_chill row authors `"10_ft"`** (2024/races.json:574 — the book's "reduce its Speed by 10 feet", :560/:568) | **WRITE side** — `speedReduction` → `applySpeedReductionEffect` te.value (ft of Speed reduction) + `logSpeedReductionCondition` copy. The guard sits BEFORE the uses spend (:115) → zero writes on refusal | **GUARD — CORRUPT-ONLY (Class A).** Validate-first (finite + > 0) + loud console.error + the file's defect-popup idiom (`ancestryInfoPopup`, defect-naming copy — ancestryCorruptUsesPopup's shape: ZERO writes, ZERO log rows). Post-edit :113-127. NOT edited: the adjacent `damage \|\| '1d6'` (:110) / `damageType \|\| 'Cold'` (:112) twins — not named in the dispatch (follow-on). |
| 6 | `attackRiderHandler.js` applyEnvenomWeapons :765-766 + :773 (G3 — the PRIORITY face) | `\|\| '2d6'` (roll input) · `rollResult?.total \|\| 7` (damage) · `\|\| 'Poison'` (type) | **The one live passive authors `damageExpression: "2d6"` + `damageType: "Poison"`** (2024/classes.json:10017-10018 — the book's "2d6 Poison damage"). **Roll failure modes censused first (per the dispatch):** `rollExpression` returns null ONLY on empty/junk formula (#945 honest-null contract, diceRoller.js:122-171); every non-null result carries a numeric `total` (2d6 → 2-12, never 0/null) | **GAME VALUE — the worst reach in the family:** a null roll (junk expression = corrupt row) laundried to **7 DAMAGE** via `applyDamageToTarget(..., ignoreResistance: true)`; the type feeds applyDamage's resistance/immunity/absorption/ward lanes (ignoreResistance nullifies resistance only); the expression IS the rolled input. **Dispatch correction:** #1245's trace called `\|\| '2d6'`/`\|\| 'Poison'` "log/copy fallbacks" — WRONG at current bytes: both are game-value inputs, not copy | **GUARD — CORRUPT-ONLY (Class A).** Two validate-first gates: (a) passive automation fields — `damageExpression`/`damageType` must be non-empty strings; (b) roll result — non-null + finite + > 0 total. Loud console.error + return (zero damage writes, zero envenom log row; the poisoned condition + save-outcome row are handleRiderSave's own lane, untouched). The old SILENT `if (poisonDamage <= 0) return;` is subsumed — a non-positive total now refuses LOUDLY instead of laundering to 7 or returning silently. Post-edit :771-790. |
| 7 | `conditionEffects.js:317` next_attack_bonus fold (G4) | `parseInt(te.value, 10) \|\| 5` | **Every live producer authors the value:** both Sundering Blow rows author 5 (#4) → brutalStrikeGrants copies it (its own `\|\| 5` retired in the same pass, class-C); the GM-add lane prefills 5 (registry fields `['source','value']`, defaults `{ value: 5 }`); a GM-cleared input lands 0 (EffectAdder `parseInt('') \|\| 0` — #1245 G2's reachable corrupt shape, now refused here too) | `riderAttackBonus` → the '+N to hit' badge (ConditionEffectBadges.jsx:479) + MonsterCardModal effectiveBonus — a fabricated +5 attack bonus for a valueless row | **GUARD — CORRUPT-ONLY (Class A).** parseInt parse + family predicate (finite + > 0 — the parse keeps this leg's own parseInt contract, so a numeric string parses exactly as before; 5 is not a universal book default, so a valueless row is corrupt-only) + loud console.error + zero writes. Post-edit :316-333. The d20RollComputation.js:123 twin is OUT of fence (follow-on). |
| 8 | `attackRiderHandler.js:731` logSpeedReduction (G3) | `option.value \|\| 10` | **The only option that reaches here:** the Slasher feat Hamstring (2024/feats.json:2867-2871 — `value: 10`, the book's "reduce the Speed of that creature by 10 feet"). Brutal Strike rows ride their OWN selection lane (brutalStrikeSelection.js trigger + the _brutalStrikeEffects stash → contextBuilder-sync/attackRollBonuses), NOT applyRiderOption | **LOG/COPY ONLY** — the description text ("used Hamstring on X: target's Speed reduced by N ft"). The te row is written separately by buildRiderEffect (:1054, `value: pickOrNull(option.value)`); the fold-side `te.value \|\| 10` tail is KEPT (#1241 — rule-defined for the valueless-by-design passthrough lane), so this log launder is CONSISTENT with the kept fold tail + the book's 10 | **KEEP — LOG/COPY face, zero game-value reach (evidence comment-worthy; no edit).** |
| 9 | `attackRiderHandler.js:905`→**:929** NO_SAVE_DESCRIPTION_RULES speed_reduction (G3; cite drifted +24 — my envenom guard shifted it) | `o.value \|\| 10` | Same producer (#8 — the Slasher Hamstring no-save description lane) | **LOG/COPY ONLY** — the option description text | **KEEP — LOG/COPY face, zero game-value reach (no edit).** |
| 10 | `saveAttackHandler.js:46` getRiderDescription speed_reduction case (G3) | `effectValue?... \|\| '15'` | **NO live producer in this lane** — all three `effectValue` rows in public/data are `push` "15_ft" (2024/classes.json:4262 Wrath of the Sea, :4316/:4332 Oceanic Gift); the speed_reduction case is producerless from live data | **LOG/COPY ONLY** — the popup description (:575) + the roll `notes` (:603). The enforcement value rides other lanes' own te writes | **KEEP — COPY face, zero game-value reach, case producerless (no edit).** |
| 11 | `saveAttackHandler.js:50` getRiderDescription push case (sibling of #10 — same function, censused with it) | `effectValue?... \|\| '10'` | Producers author `"15_ft"` (#10) — the tail NEVER fires on live rows | **LOG/COPY ONLY** (same faces as #10). Note: the laundered '10' CONTRADICTS the book's 15 ft (Wrath of the Sea "pushed up to 15 feet", classes.json:4249) if it ever fired on corrupt data — a copy-honesty note, zero game-value reach | **KEEP — COPY face, zero game-value reach (no edit); copy-honesty follow-on noted.** |

**Net:** 7 GUARDS (faces 1-7 — all proven corrupt-only fabricators, Class A ×6 + Class C ×1) · 4 KEEP-with-evidence (faces 8-11 — log/copy faces, zero game-value reach). No RULES-DEFINED keep arose: every guarded face's producer AUTHORS the value (the valueless-by-design lanes — the speed_reduction/frozen_grip passthrough, the damage_bonus option copy — were already adjudicated KEEP by #1241/#1245 and are not in this batch).

---

## Fixes (6 source files + 6 test files — the fence)

1. **`src/hooks/combat/saveProcessing.js`** — grantAcPenaltyClause (:1284-1287 post-edit): `Number(clause?.value) || 2` → validate-first (`!Number.isFinite(value) || value <= 0`) + loud `[saveProcessing]` console.error + return (zero writes: no te, no clock, no grant log). The call-site truthy gate (:722) admits a corrupt truthy clause; the function refuses it.
2. **`src/components/char-sheet/modals/shared/SaveAttackAoeModal.jsx`** — the twin guard (:1365-1368), identical predicate + `[SaveAttackAoeModal]` message.
3. **`src/services/combat/brutalStrikeGrants.js`** — three legs: (a) brutalStrikeFeet (:9-22) — `fallback` param DROPPED, `return fallback` → loud console.error + `return null`; (b) both call sites (:59-60 speed_reduction, :78-79 push) — `if (feet == null) return null;` (both callers already skip a null grant — zero writes); (c) the next_attack_bonus producer leg (:30-44) — `Number(option.value)` validate (finite + > 0) → loud error + null grant; the authored value now rides VERBATIM (`option.value`, post-validation — byte-identical for the live `value: 5` rows); the `disadvantage_on_next_save` leg keeps `|| null` (valueless by design).
4. **`src/services/automation/handlers/class-other/giantAncestryTraits.js`** — handleFrostsChillDirect (:113-127): parse kept, `|| 10` retired → validate-first + loud `[giantAncestry]` console.error + `ancestryInfoPopup` defect copy ("...authors no valid speed-reduction value. Nothing was spent.") + return — BEFORE the uses spend (zero writes: no spend, no te, no clock, no log, no damage; the roll at :111 writes nothing).
5. **`src/services/automation/handlers/combat/attackRiderHandler.js`** — applyEnvenomWeapons (:771-790): validate-first gate (a) — `damageExpression`/`damageType` non-empty strings (loud + return); gate (b) — roll result non-null + finite + > 0 (loud + return). `poisonDamage = rollResult.total`; `[damageType]` rides the validated field. The silent `if (poisonDamage <= 0) return;` DELETED (subsumed by gate (b) — which refuses LOUDLY instead). The log copy's hardcoded "2d6 Poison" is pre-existing (exact for the live producer; follow-on noted).
6. **`src/services/combat/conditions/conditionEffects.js`** — the next_attack_bonus fold (:316-333): `parseInt(te.value, 10) || 5` → parseInt + validate-first (finite + > 0) + loud `[conditionEffects]` console.error + return (no riderAttackBonus write). The ac_penalty guard (#1241, now :767) is untouched.

**Test files (6):** conditionEffectsCompute.test.js (census flip + 2 pins) · saveProcessing.ac-penalty.test.js (1 pin) · SaveAttackAoeModal.ac-penalty.test.jsx (1 pin) · attackRiderHandler.test.js (2 pins) · attackRollDamageSteps-automationBonuses.test.js (fixture migration + 1 pin + the `deleteRuntimeKey` mock completion) · giantAncestry-frostsChill.test.js (1 pin + the applyDamageToTarget import).

In-flight lanes untouched: savePrompt.js + savePrompt.test.js + radianceOfDawnHandler.test.js (#1244 — their `git status` modified state is PRE-EXISTING, not this pass) and featureCategories.js + the Aasimar race-lane files (#1246). `public/data/**` read-only census. Git strictly read-only. Campaign data: none (code-only lane).

---

## Pins flipped / added (strongest form — no deletions-to-pass)

**FLIPPED/MIGRATED (2):**
1. **conditionEffectsCompute.test.js census — `next_attack_bonus: { riderAttackBonus: 5 }` OVERRIDE REMOVED + `'next_attack_bonus'` ADDED to COVERED_ELSEWHERE** — the bare (valueless) census row would now trip the guard's console.error (no spy in the it.each lane), so it skips — the #1241 ac_penalty precedent verbatim ("skipped, not weakened"). NOT a weakening: the refusal is pinned STRONGER below (the loud message the old bare row never asserted).
2. **attackRollDamageSteps-automationBonuses.test.js:524 fixture MIGRATED** — `{ name: 'Hamstring Blow', effect: 'speed_reduction' }` (valueless — a regression-protector of the RETIRED `return fallback` branch) → the LIVE data shape `{ ..., value: '15_ft_until_start_of_next_turn' }` (2024/classes.json:413-414). The no-legacy policy migrates the fixture with the removal; every assertion is byte-identical (value 15 parsed from the token, "15 ft" log) — the #1023 clock-branch falsifier role is preserved. **Mock completion:** the file's useRuntimeState mock lacked `deleteRuntimeKey` — exposed by the new refusal pin (the lane's `writeTargetEffectsBucket([])` empty-bucket leg calls it); added `deleteRuntimeKey: vi.fn()` (honest completion, zero behavior change for the non-empty lanes). The first run's 1 failure was exactly this gap (fixed, re-run green — recorded in the RAW numbers below).

**ADDED (8 new pins):**
3. **conditionEffectsCompute.test.js** — `'next_attack_bonus valueless row is refused loudly — no fabricated +5 attack bonus (B5-13, fixpass#1247)'`: the exact loud message (second arg `undefined`) + the honest `{}` refusal. Falsifier: reverting the guard re-adds `riderAttackBonus: 5` + silences the error → fails.
4. **conditionEffectsCompute.test.js** — `'next_attack_bonus honors explicit value'` accept-face row (`value: 3` → `{ riderAttackBonus: 3 }`): guards the accept path — an over-broad guard that over-rejects valid rows fails here (the ac_penalty twin, :349).
5. **saveProcessing.ac-penalty.test.js** — `'a corrupt valueless clause is refused loudly — no fabricated −2 AC penalty te (B5-13, fixpass#1247)'`: failed save + `{ effect: 'ac_penalty' }` clause → no te, no expiry, no grant log + the exact loud message. Falsifier: reverting the guard re-adds the te (value 2) + silences the error → fails.
6. **SaveAttackAoeModal.ac-penalty.test.jsx** — the modal-lane twin of #5 (real picker render + confirm; no te, no expiry, no AC Penalty log + the exact loud message).
7. **attackRiderHandler.test.js** — `'Envenom Weapons corrupt passive (no damageExpression/damageType) refuses loudly...'`: `automation: {}` passive → rollExpression NOT called, applyDamageToTarget NOT called, no 'Envenom Weapons' log row + the exact loud message (second arg `{}`).
8. **attackRiderHandler.test.js** — `'Envenom Weapons failed roll (honest null) refuses loudly — no laundered 7 damage...'`: rollExpression → null → applyDamageToTarget NOT called, no envenom log row + the exact loud message (second arg `null`). **The `|| 7` falsifier:** reverting the guard laundries 7 damage → the not-called assertion fails.
9. **attackRollDamageSteps-automationBonuses.test.js** — `'a valueless Hamstring Blow option refuses loudly — no fabricated 15-ft grant...'`: the rider dice leg still applies (the refusal is grant-only) + no Hamstring te grant, no clock, no grant log + the exact loud message (args `undefined, 'speed_reduction'`).
10. **giantAncestry-frostsChill.test.js** — `'a corrupt speed-reduction value refuses loudly — zero spend/te/clock/log/damage...'`: `value: undefined` → the defect popup (exact copy asserted) + setRuntimeValue/addExpiration/addEntry/applyDamageToTarget all NOT called + the exact loud message.

**KEPT (green, unedited):** the #1241 landed pins (the ac_penalty fold refusal + COVERED_ELSEWHERE + the "ac_penalty honors explicit value" face); the #1245 pins (the badge-lane ac_penalty guard refusal/accept + the frozen_grip keep + the damage_bonus inertness census row); the envenom HAPPY path (rollExpression('2d6') → 8 damage + the exact log row — byte-identical under the guard); the ac-penalty happy paths (value 2/3 clauses ride to te + log; the null-clause byte-inertness; the successful-save inertness); the Hamstring Blow clock falsifier (migrated fixture, identical assertions); the brutal-strike lane pins (contextBuilder-sync.brutal-strike / attackRollBonuses-brutalStrike / brutalStrikeSelection / the useCharActionsAttackHandlers brutal gates — all live-shape fixtures); the registry golden (targetEffectDefinitions.test.js:44). **No test deleted.** Net census-test count +8.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state).

**Affected (the 6 edited test files):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/hooks/combat/saveProcessing.ac-penalty.test.js \
               src/components/char-sheet/modals/shared/SaveAttackAoeModal.ac-penalty.test.jsx \
               src/services/automation/handlers/combat/attackRiderHandler.test.js \
               src/services/combat/steps/attackRollDamageSteps-automationBonuses.test.js \
               src/services/automation/handlers/class-other/giantAncestry-frostsChill.test.js

 Test Files  6 passed (6)
      Tests  321 passed (321)
   Start at  05:13:32
   Duration  955ms (environment 45%, transform 18%, tests 16%, import 12%, setup 8%)
```
(Honest note: the FIRST run was `1 failed | 320 passed` — the new refusal pin exposed the `deleteRuntimeKey` mock gap in attackRollDamageSteps-automationBonuses.test.js (the lane's empty-bucket `writeTargetEffectsBucket([])` leg); the mock was completed and the re-run above is all green.)

**Control batch 1 — the conditionEffects family + the ac_penalty owner lanes + the registry (9 files):**
```
npx vitest run conditionEffects.test.js conditionEffectsCombine.test.js conditionEffectsInternal.test.js \
               targetEffectDefinitions.test.js restoreBalance.test.js \
               MonsterCardHelpers.ac-penalty.test.js MonsterCardModal.ac-penalty.test.jsx

 Test Files  9 passed (9)
      Tests  384 passed (384)
   Start at  05:13:41
   Duration  993ms (environment 52%, tests 15%, transform 13%, import 11%, setup 9%, worker 1%)
```

**Control batch 2 — the badge lane family (#1245's landed pins, 21 files):**
```
npx vitest run ConditionEffectBadges

 Test Files  21 passed (21)
      Tests  139 passed (139)
   Start at  05:13:45
   Duration  2.15s (transform 39%, environment 29%, tests 4%, setup 5%, import 24%)
```

**Control batch 3 — the rider/envenom lanes (all attackRiderHandler siblings, 10 files):**
```
npx vitest run attackRiderHandler

 Test Files  10 passed (10)
      Tests  77 passed (77)
   Start at  05:13:49
   Duration  898ms (environment 10%, tests 16%, transform 21%, import 16%, setup 9%, worker 1%)
```

**Control batch 4 — the brutal-strike lanes (7 files):**
```
npx vitest run brutalStrike contextBuilder-sync.brutal-strike useCharActionsAttackHandlers.improvedBrutalStrike \
               useCharActionsAttackHandlers.brutalGate useCharActionsAttackHandlers.test useCharActionsAttackHandlers-2

 Test Files  7 passed (7)
      Tests  61 passed (61)
   Start at  05:13:53
   Duration  1.41s (environment 19%, tests 21%, transform 11%, import 10%, setup 8%, worker 1%)
```

**Control batch 5 — the giant-ancestry lanes + the next_attack_bonus consumer lanes (12 files):**
```
npx vitest run giantAncestry useLoggedDiceRollAttack.misc-effects contextBuilder-sync.target-effects

 Test Files  12 passed (12)
      Tests  67 passed (67)
   Start at  05:13:58
   Duration  946ms (environment 11%, tests 15%, transform 15%, import 11%, setup 5%)
```

**Control batch 6 — the saveProcessing + SaveAttackAoeModal families (102 files):**
```
npx vitest run saveProcessing SaveAttackAoeModal

 Test Files  102 passed (102)
      Tests  368 passed (368)
   Start at  05:14:07
   Duration  6.35s (environment 42%, import 24%, transform 18%, tests 8%, setup 8%)
```

**ESLint (all 12 edited files, `--max-warnings 0`):**
```
npx eslint src/hooks/combat/saveProcessing.js src/components/char-sheet/modals/shared/SaveAttackAoeModal.jsx \
           src/services/combat/brutalStrikeGrants.js src/services/automation/handlers/class-other/giantAncestryTraits.js \
           src/services/automation/handlers/combat/attackRiderHandler.js src/services/combat/conditions/conditionEffects.js \
           src/services/combat/conditions/conditionEffectsCompute.test.js src/hooks/combat/saveProcessing.ac-penalty.test.js \
           src/components/char-sheet/modals/shared/SaveAttackAoeModal.ac-penalty.test.jsx \
           src/services/automation/handlers/combat/attackRiderHandler.test.js \
           src/services/combat/steps/attackRollDamageSteps-automationBonuses.test.js \
           src/services/automation/handlers/class-other/giantAncestry-frostsChill.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check` on the five .js sources OK (SaveAttackAoeModal.jsx is JSX — covered by ESLint + the vitest render lane).

**Totals:** 167 file-runs / 1417 test-runs passed across the affected + control batches; 0 failures (some control batches re-ran affected files — the overlaps are counted per-run, as in the #1241/#1245 records).

---

## Follow-ons (report, don't touch)

- **(H1) `d20RollComputation.js:123` — the next_attack_bonus ATTACK-ROLL twin is OUT of fence.** `computeSunderingBlowBonus`'s `parseInt(te.value, 10) || 5` launders the same corrupt valueless te row to +5 on the attack-roll lane — while the fold guard (#7) now refuses it. A class-C sibling of the #5/#7 adjudicated fix in an UNFENCED file → report for its own turn. Its test lane (useLoggedDiceRollAttack.misc-effects.test.js:274 — the `value: 'invalid'` fixture) pins the d20 lane's OWN launder — untouched by this pass.
- **(H2) The Frost's Chill / Fire's Burn damage-field twins** — `giantAncestryTraits.js:110` (`damage || '1d6'`) + `:112` (`damageType || 'Cold'`) and the Fire's Burn twins (`:67`/`:69`) — same function/family as the guarded :113, NOT named in the dispatch. Producers author both fields (2024/races.json:571-572) → the same corrupt-only census applies. Report for a producer-census turn.
- **(H3) The envenom log copy hardcodes "2d6 Poison"** — `attackRiderHandler.js:802` (post-edit) writes `2d6 Poison damage (${poisonDamage}) applied...` regardless of the authored expression/type. Exact for the live producer; a future data change (e.g. 1d8) would make the copy lie. Pre-existing hardcoded-copy honesty issue, not a `|| N` tail — report.
- **(H4) `saveAttackHandler.js:50` push-case `|| '10'` copy-honesty note** — the laundered '10' CONTRADICTS the book's 15 ft (Wrath of the Sea / Oceanic Gift) if it ever fired on corrupt data; copy-only reach, producers author "15_ft" (KEEP verdict #11). A future copy-honesty pass could align the tail to the book value or refuse — UI-lane decision, out of this fence.
- **(H5) `InlineChoiceModals.jsx:139`** — the chooser label hardcodes "— Next attack against target gains +5 bonus" for ANY next_attack_bonus option regardless of the authored value (display copy; not a `|| N` tail). Report.
- **(H6) The G2 GM-add cleared-input lane** (EffectAdder `parseInt('') || 0` → `value: 0`) — unchanged; now consistently refused by the fold guards (ac_penalty #1241 + next_attack_bonus #1247) + the badge guard (#1245). No action needed (recorded in #1245 G2).

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read-verified this pass — the seven guarded tails located at current bytes (the #1245 cites had drifted: NO_SAVE_DESCRIPTION_RULES :905 → :929; the ac_penalty fold guard :750 → :767); the producer censuses (parseAcPenaltyClause MonsterCardHelpers.js:239-243 + both call-site gates saveProcessing.js:722 / SaveAttackAoeModal.jsx:1197; the Brutal Strike option tokens classes.json:409/414/566/571/730/735 + both Sundering Blow rows :579-582/:743-746; the Frost's Chill row races.json:567-579; the Envenom Weapons passive classes.json:10011-10023 + the rollExpression failure modes diceRoller.js:122-171 (#945 honest-null) + the applyDamageToTarget damageTypes consumption applyDamage.js:1554-1599; the Slasher feat Hamstring option feats.json:2865-2872 + the Brutal Strike separate-selection-lane proof brutalStrikeSelection.js:1; the saveAttackHandler effectValue producers classes.json:4262/4316/4332 — all push "15_ft", no speed_reduction row; the getRiderDescription call sites :569/:603 — popup + roll-note copy only); the reader/keeper classifications (logSpeedReduction's sole reachable producer; the kept speed_reduction fold tail #1241); the brutalStrikeTeForOption null-grant handling at both callers (contextBuilder-sync.js:296 / attackRollBonuses.js:379).
- Fence honored: edited ONLY the 6 fenced source files + their 6 test files (+ this record). The `conditionEffects.js` / `conditionEffectsCompute.test.js` / `saveProcessing.js` / `attackRiderHandler.js` diffs include PRE-EXISTING uncommitted landed work (#1197 animal-spirit `|| 20` retirement in saveProcessing.js; #1234/#1236/#1239/#1241/#1245 in the conditions files) — NOT this pass; the brutalStrikeGrants.js / giantAncestryTraits.js / SaveAttackAoeModal.jsx / test-file diffs are exactly this pass's hunks. In-flight lanes untouched (#1244 savePrompt files show pre-existing modified state — not mine; #1246 files untouched). `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): all 7 guards resolved as CLASS A (no-fallback law — proven corrupt-only fabricators, auto-dispatch per the charter); the brutalStrikeGrants:28 producer leg as CLASS C (family extension of the #5/#7 adjudicated fix — identical instance, same fenced file); the 4 keeps as rule-defined/log-family (no owner question). No owner short-list item arose; the follow-ons (H1-H6) are reported debts for their own turns.