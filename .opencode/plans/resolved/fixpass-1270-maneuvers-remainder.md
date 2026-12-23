# fixpass #1270 — S232: maneuvers-lane remainder — Parry modal-Use trigger gate + 2024 Sweeping Attack "8 ft" face

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S232 [#1261 follow-ons] · **Method:** book-verify-first, census at current bytes, leaf executor (no subagents), mutant-verified · **Read first:** `.opencode/plans/fixpass-1261-parry-ability-source.md`

## VERDICTS (valve outcomes)

- **Face (a) — BOUNDED FIX, EXECUTED (NOT stale, NOT owner material):** the modal "Use" flow's Parry path was ungated AND reachable in play; the trigger-verification machinery EXISTS (the reaction lane's landed `parryTriggerRefusal` + `findLastAttack` + `gateParryReaction` + stamps) → per the dispatch's decision rule, bounded fix. The fix REUSES the lane's own landed idiom for this exact defect shape — the **MN-003 funnel**: `executeManeuver` now funnels `damage_reduction` through the single gated reaction executor (`executeReactionManeuver` → `executeParryReaction`). Zero new machinery, zero duplication, full book reaction law (trigger + economy + one-per-hit stamp). The ungated RUNNER duplicate (`runDamageReduction` + its RUNNER step + #1261's modal-lane `gateManeuverModifierAbility` gate + the `NO_TARGET_SUFFIX_EFFECTS` entry + the dead import) deleted per the dead-code/no-legacy laws.
- **Face (b) — MARKERS-ONLY CORRECTION, LANDED (cold-disk):** the "8 ft" face is NOT a verbatim quote of anything and NOT a wrong-edition copy — it is a **value side-effect of a June-2026 format-fix commit** (`948b713b5`, 2026-06-23: "fix range from '5_ft' to '8_ft' (rangeToFeet requires space format)" — the same commit's code fallback text was fixed to say "5 feet", proving the author knew the book value; the row's OWN description still says "within 5 feet"). The book says 5 feet in BOTH editions (independently re-verified this pass). The field is INERT at current bytes. `"range": "8 ft"` → `"range": "5 ft"` — one line, nothing else touched.

## 1. Book verification [cites]

**Face (a) — Parry is a REACTION to melee damage (the dispatch's quoted book face, re-verified at current bytes):**
1. **The app's own `classes.json:6013`** (the #1258-book-verified verbatim 2014 Combat Superiority list, read this pass): *"Parry: When another creature damages you with a melee attack, you can use your reaction and expend one superiority die to reduce the damage by the number you roll on your superiority die + your Dexterity modifier."*
2. **`public/data/2024/maneuvers.json:124`** (read this pass): *"When another creature damages you with a melee attack roll, you can use your Reaction and expend one Superiority Die..."* — matches #1261's wikidot/aidedd 2024 verification.
3. #1261's three-mirror verification (archive.org 2014 PHB full text + tabletopjoab + classes.json:6013) stands — cited, not re-fetched.

**Reaction law (the economy the gate must enforce):** the app's landed adjudication — MN-013/MN-017 round latch (one reaction per round, re-armed at round wrap via `PLAYER_ROUND_LATCH_KEYS`) + MA-0341 one-parry-per-triggering-hit (`parryResolved` stamp) + #803 attack-only trigger (owner ruling 2026-12-19). The reaction lane's `executeParryReaction` enforces all of it; the funnel routes the modal Use through that enforcement.

**Face (b) — Sweeping Attack range = 5 feet in BOTH editions (independently re-verified this pass, websearch):**
1. **2014 PHB p.74** (rpg.stackexchange.com/a/189340 quoting the PHB; roll20.net compendium; dnd5ecompendium.wikidot.com): *"Choose another creature within 5 feet of the original target and within your reach."*
2. **2024 PHB** (dnd2024.wikidot.com/fighter:battle-master; dndbeyond.com Battle Master Enhanced 2024; fumble.krystianpinczak.com 2024 compendium; reddit PHB-2024 thread): same "within 5 feet of the original target and within your reach."
3. **No source says 8 feet** — the search surfaced zero 8-ft faces for this maneuver in either edition.
4. The row's OWN description (`2024/maneuvers.json:172`, authored verbatim 2024 PHB): *"Choose another creature within 5 feet of the original target and within your reach."* — the `range` field contradicted its own row.

## 2. Face (a) census [at current bytes]

**Reachability — the ungated Use IS reachable in play. The full chain, traced:**
1. `CharSpecialActions.handleAutomationClick` (:876-884) → `executeHandler(action, ...)` — the character sheet's "Combat Superiority" special action (classes.json:6017 BM feature / rules-fightingStyles.js:216 ST grant).
2. `handle()` (dispatchers.js:34) — bare `combat_superiority` (no maneuverName/actionType/trigger) → `showCombatSuperioritySelection` (:59) → modal payload carries `allManeuvers`, NO `attackContext`/`skillContext` → **non-prompt mode**.
3. `CombatSuperiorityModal.computeManeuverList` (:72-91) — non-prompt branch (:76-78) filters by known names ONLY, NO trigger predicate (the `TRIGGER_PREDICATES.melee_damage_taken` face at :54 applies in PROMPT mode only — and the prompt lanes filter by actionType `attack_rider`/`skill_check` anyway, so Parry never rides a prompt).
4. `UseView` → `shouldShowUseGroup('reaction', false, ...)` (:100-105) → **the Reactions group is offered** — Parry listed with the honest hint "when hit in melee" (`TRIGGER_HINTS.melee_damage_taken`, :30).
5. Select Parry → "Use Maneuver" → `onConfirm(null, 'Parry')` → hook Use leg (`useCombatSuperiorityModal.js:195-196`) → `executeManeuver(..., 'Parry')`.
6. `executeManeuver` (pre-fix): dice check → gate chain (size → allies → riposte-attack → modifier-ability — **NO trigger gate**) → roll → spend → RUNNER_STEPS `damage_reduction` → `runDamageReduction` — applies the HP reduction with **zero consultation of any qualifying hit**. A BM who knows Parry could parry on their own turn with no enemy attack at all. **Book violation** (Parry is a REACTION).

**Trigger-verification machinery — EXISTS (the reaction lane's, landed #1261/MN-013/MN-017):**
- `parryTriggerRefusal(lastAttack, playerName)` (executeActionManeuvers.js:818) — the adjudicated trigger predicate: `rollType === 'attack'` (#803) + `targetName === playerName` + `hit === true` + `damageApplied === true` + `parryResolved !== true` (one parry per hit, MA-0341).
- `findLastAttack(campaignName)` (common/damageRollback.js:14) — the campaign lastAttack read.
- `gateParryReaction` (:834) — round latch (`_Parry_usedRound`, NaN-fail-closed) + the trigger check.
- The stamp legs (executeParryReaction :957, :964-968) — latch + `parryResolved`/`parriedBy`.
- The modal lane's OWN `runDamageReduction` consumed NONE of it (no lastAttack read anywhere in the function).

**Why the funnel (not a gate-only patch) — the census's three constraints:**
1. *"gate the Use on the trigger"* — the funnel gates the Use (the reaction lane's gate runs first, pre-roll/pre-spend).
2. *"REUSE the idiom"* — MN-003 is the lane's landed fix for THIS EXACT defect shape: the grant_attack RUNNER duplicate "opened the same modal without any gates" → funneled through the single gated executor, "One source of truth". The damage_reduction RUNNER duplicate was the same shape (an ungated duplicate of the gated `executeParryReaction`). A gate-only patch in the modal lane would either (i) leave the same-hit double-parry leak (the gate checks `parryResolved` but the modal lane never stamps it) or (ii) duplicate the reaction lane's stamp legs + latch logic in the modal lane — violating the no-duplication/single-source-of-truth laws.
3. *"the book's reaction law governs"* — the funnel delivers the FULL law: trigger + reaction economy (round latch) + one-per-hit (`parryResolved` stamp, bidirectional across lanes) + the race-fixed server-fresh HP read (MN-013 Defect 2).

**Die-face side-effect check (the one behavioral delta the funnel could introduce):** the modal lane passed `auto.dieExpression` to `rollManeuverDie`; the reaction lane passes nothing (token path). Verified IDENTICAL for every fighter shape: BM action row authors `dieExpression: "superiority_die"` (classes.json:6017 — `Number('superiority_die')` = NaN → token path both lanes); ST-only grant authors `'6'` (rules-fightingStyles.js:222) → explicit face 6, and the token path resolves via `getSuperiorityDieSize` (automationExpressions.js:57-68: non-BM + Superior Technique → **6**) — same face. BM+ST takes the BM row (the ST grant only fires when no Combat Superiority action exists, :214-215). **Zero die-face delta.**

**Result-shape compatibility (hook Use leg):** `executeParryReaction` returns `{ type: 'popup', payload, logEntries, resolved: true }` (success) or the refusal popup shapes — the hook's Use leg flushes `logEntries` (`logResultEntries`), `dispatchChoiceModal` declines (not a modal), `handlePrecisionAttack` declines (no `effect`), `showResultPopup` renders the payload through the sanitized CharSheet popup (the SAME sink the CharReactions door uses today for this exact payload), `dispatchAttackRollResult` declines (not an attack_roll). Zero hook changes needed. The `AppliedResultView` markup invariant (CombatSuperiorityModal.jsx:136-144) is untouched in the live flow: the host resolves `undefined` on every success path (the modal's own committed-latch comment records this), so the view never receives the payload; the markup-bearing description rides the sanitized popup exactly as it does on the reaction door today.

**Other `executeManeuver` doors (censused — all benefit uniformly, none broken):** `handle()` :38 (`auto.maneuverName` rows) and `onCombatSuperioritySelected`'s unmapped-actionType fallback (dispatchers.js:187-188) — both route Parry through the now-gated lane. The reaction actionType selection leg already went to `executeReactionManeuver` (gated). Riposte's modal-lane face (`gateRiposteAttack`/`runRiposte`, fixpass#910) is a DIFFERENT adjudicated face — untouched (the funnel keys on `effect === 'damage_reduction'`, which is Parry-only in both rulesets' data).

## 3. Face (b) provenance [git-verified]

`git log -S'"8 ft"'` + `git blame` → the face was authored by **`948b713b5` (2026-06-23, "Fix Sweeping Attack second target selection and pre-load combatSummary on campaign select")**. That commit's message: *"combatSuperiorityHandler: fix range from '5_ft' to '8_ft' (rangeToFeet requires space format), fix fallback text to '5 feet'"* + *"maneuvers.json: change Sweeping Attack range from '5_ft' to '8 ft'"*. The diff: data `"5_ft"` → `"8 ft"`; code `rangeToFeet(maneuver.range || '5_ft')` → `rangeToFeet(maneuver.range || '8_ft') || 8`; the refusal fallback text → *"No valid secondary targets within 5 feet of..."*.

**Provenance verdict:** NOT a verbatim quote of any legitimate source (zero 8-ft sources exist for this maneuver — §1), NOT a wrong-edition copy (both editions say 5 ft — §1). It is a **value side-effect of a format fix**: the author diagnosed `rangeToFeet`'s space-format requirement, fixed the format — and changed the VALUE 5→8 in the same breath, while the same commit's own fallback text said "5 feet" (the author knew the book value). The `|| 8` tail was a Class-A silent fallback (B5-13 shape) — since retired with the lane rewrite.

**Inertness re-verified at current bytes:** the June lane (`executeAttackRiderManeuver`'s `rangeToFeet(maneuver.range...)`) no longer exists — the handler is a thin re-export; both current sweeping executors hardcode 5 (`runSweepingAttack` executeManeuver.js `isWithinRange(targetName, c.name, 5)`; `executeSweepingAttack` combatSuperiorityUtils.js:520 `isWithinRange(targetName, secondaryTargetName, 5)`). The only `maneuver.range` readers are the grant_attack lane (Commander's Strike "30_ft", executeActionManeuvers.js:409) and Commanding Presence (`reactionRange`, :1089/:1259) — the attack-rider option mappers carry `range` but no Sweeping consumer reads it. **The field is INERT; the correction is pure data hygiene (Class B), zero behavior delta — the executor was already book-faithful (5).**

**Format choice for the correction:** `"5 ft"` (space) — the book value in the format `rangeToFeet` parses (the June commit's own stated contract), byte-matching the 5e sibling row's `"range": "5 ft"` (maneuvers.json:133, #1258-authored book-true). The 2024 file's other range rows use underscores (`5_ft`/`30_ft`), but the DEFECT is the value, not the format — the markers-only correction changes the value and keeps the parseable space format (changing the format too would be a larger diff than the defect requires and would reintroduce the unparseable format the June commit itself flagged).

## 4. The fix [what landed]

### 4a. `executeManeuver.js` — the funnel + dead-path deletion

- **Funnel** (:119-133, after the grant_attack funnel): `if (maneuver.effect === 'damage_reduction') return executeReactionManeuver(action, playerStats, campaignName, maneuverName);` — keyed on the effect (the RUNNER-step/executeReactionManeuver dispatch idiom; damage_reduction ≡ Parry in both rulesets' data). `executeReactionManeuver` was ALREADY exported — **zero edits to executeActionManeuvers.js** (#1261's control file); the import line gained one name from the module executeManeuver.js already imports from (no new module edge, no cycle — executeActionManeuvers.js does not import executeManeuver.js).
- **Deleted (dead per the funnel — dead-code/no-legacy laws):** the RUNNER_STEPS `damage_reduction` step; `runDamageReduction` (the ungated HP applier); #1261's modal-lane `gateManeuverModifierAbility` (its only caller was the gate chain — damage_reduction rows no longer reach it; the reaction lane's own validate-first modifier guard — #1261 §5b — covers the row, pinned in mn013 it.each ×5); the `NO_TARGET_SUFFIX_EFFECTS` `'damage_reduction'` entry (unreachable post-funnel); the now-unused `resolveManeuverModifierAbility` import.
- **Comments updated:** the executeManeuver body's gate-chain enumeration (size → allies → riposte attack); `gatePreSpendRefusal`'s doc (the modifier-ability gate's departure recorded); the applyDamageBonusRider NaN-guard precedent citation (now points at the reaction lane's `applyManeuverDamageReduction` — the surviving twin).
- **NOT touched:** the reaction lane (executeActionManeuvers.js — #1261's control, read-only), combatSuperiorityUtils.js, the modal component (the offer STAYS — the owner's ruling gates the Use, it does not remove the offer; the hint copy is already honest), the hook (transport-compatible — §2), dispatchers.js, Riposte's modal-lane face (#910 — a different adjudicated face).

### 4b. `public/data/2024/maneuvers.json` — the markers-only correction

```diff
     "dieExpression": "superiority_die",
-    "range": "8 ft"
+    "range": "5 ft"
```

One line. JSON-validity: `JSON.parse` clean, 20 rows, Sweeping Attack `range: "5 ft"`, description intact (node-verified). **Cold-disk: `curl --max-time 2` :80 → `000` (server DOWN) BEFORE the write.**

## 5. Pins + mutant evidence

### 5a. `combatSuperiorityHandlerManeuver-modals.test.js` — the migration (MN-003 precedent)

The file's header already carried the precedent: *"grant_attack is NOT re-pinned here — MN-003 funnels it to the gated executor, owned by combatSuperiorityGrantAttack.mn003 via executeManeuver."* The damage_reduction pins migrated the same way:

- **RETIRED (protectors of the removed branch — no-legacy law):** `handles damage_reduction effect with Parry` (the ungated application pin); #1261's runner-lane twins — the DEX falsifier, the 2024 twin control, the corrupt-row refusal, the NaN-GATE it.each ×4 (+ the `makeStrHeavyStats`/`mockParryHp` helpers). The faces they guarded all SURVIVE on the reaction lane, owned by `executeActionManeuvers.parry.mn013` (falsifier ×1, twin ×1, corrupt ×5, NaN ×4, full economy ×20+ — all green, untouched).
- **LANDED (the funnel leg — strongest form):**
  1. **S232 falsifier:** `Parry Use with no qualifying hit refuses BEFORE the roll/spend — parry_refused row, zero writes` — popup + `No pending hit is damaging you` + `Nothing spent.` + `logEntries[0]` = `{ type: 'automation', automationType: 'parry_refused', reason: 'no_qualifying_hit' }` + `rollExpression` never called + `setRuntimeValue` never called + `resolved` undefined. **Pre-fix this call applied the reduction (die spent, HP healed, no trigger asked) — the pin fails pre-fix.**
  2. **Full-lane delivery:** `Parry Use with a qualifying hit rides the full reaction lane — spend + latch + HP + parryResolved stamp` — the #803-gated qualifying trigger fixture (mn013's hitTrigger twin) → `Damage reduced by 4 (4 + 0 from STR/DEX modifier).` (the abbreviated-names fixture quirk recorded in-comment per #1261) + `HP restored: 10 → 14.` (server-fresh stub) + `superiorityDice 4→3` + `_Parry_usedRound { round: 1, activeCreature: 'TestFighter' }` + `currentHitPoints 14` + `lastAttack objectContaining({ parryResolved: true, parriedBy: 'TestFighter' })` + the `ability_use` row + `resolved: true`. **Pre-fix the stamps never happened — the pin fails pre-fix.**
- Fixtures: `PARRY_TRIGGER` (the canonical attack record), `mockParryStore(lastAttack)` (the store read incl. the campaign lastAttack leg), `stubServerHp` (the mn013 fetch-stub idiom) + an `afterEach(() => vi.unstubAllGlobals())` (the mn013 idiom).

### 5b. Mutant verification [executed — two forms]

1. **Funnel-disabled mutant** (the `if` condition neutered): **2 failed | 7 passed** — BOTH S232 pins failed.
2. **Faithful pre-fix mutant** (funnel disabled + the RUNNER step + the ungated `runDamageReduction` character-store HP path restored — the exact pre-fix behavior): **2 failed | 7 passed** — `× S232: Parry Use with no qualifying hit refuses BEFORE the roll/spend` and `× S232: Parry Use with a qualifying hit rides the full reaction lane` — the pins fail for the right reasons (pre-fix: the trigger-less call applies the reduction; the qualified call produces no stamps). Mutant reverted; both files re-run green (39/39). **The pins are provably sensitive to the exact defect S232(a) names.**
3. **Face (b):** no test mutant applies — the field is INERT (zero consumers, §3); the correction's evidence is the diff + the book citations (§1/§3). Reverting to "8 ft" would fail nothing — that IS the Class-B data-hygiene character of the fix.

## 6. RAW vitest numbers [scoped runs at current bytes, 2026-12-23]

```
# Run 1 — the affected files (minimal set first):
npx vitest run src/services/automation/handlers/class-fighter-rogue/combatSuperiorityHandlerManeuver-modals.test.js \
               src/services/automation/handlers/class-fighter-rogue/executeActionManeuvers.parry.mn013.test.js
 Test Files  2 passed (2)
      Tests  39 passed (39)
   Duration  701ms

# Run 2 — the maneuvers-family control (#1261 Run-3 shape: the ENTIRE class-fighter-rogue
# handler dir [43 files — incl. mn003/mn013/mn014/mn015/mn018 + #1255's Precision-Attack
# pins] + the useCombatSuperiorityModal hook tests [3] + rules/core/maneuvers synthesis
# + dataLoader [the 2024/maneuvers.json data path]):
npx vitest run src/services/automation/handlers/class-fighter-rogue/ \
               src/hooks/combat/useCombatSuperiorityModal src/services/rules/core/maneuvers.test.js \
               src/services/ui/dataLoader
 Test Files  48 passed (48)
      Tests  708 passed (708)
   Duration  2.51s

# Run 3 — the modal component tests (the offer surface — unchanged by this fix;
# they mock the onConfirm transport, independent of the executor):
npx vitest run src/components/char-sheet/modals/CombatSuperiorityModal
 Test Files  5 passed (5)
      Tests  92 passed (92)
   Duration  915ms

# Mutant runs (§5b): funnel-disabled → 2 failed | 7 passed (9).
#                    faithful pre-fix → 2 failed | 7 passed (9) — both S232 pins, right reasons.
```

**Controls:** mn013 (#1261's reaction-lane pins) green UNTOUCHED in every run — the reaction lane is byte-identical. #1258's maneuvers tiers (mn014/mn015/mn018) + #1255's Precision-Attack lane pins green in Run 2. ESLint on both edited JS files: **CLEAN** (zero warnings). `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign UI categories** (this fix adds zero timers). Full suite NOT run (scoped discipline).

## 7. Follow-ons (charter-triaged at filing)

1. **2014 Evasive Footwork + Lunging Attack remain unauthored** (#1258 F1 remainder; gated.md item 7) — unchanged by this pass; the owner item stands (hard gate 4).
2. **`computeRallyExtraHp` silent-fallback (#1258 F3)** — unchanged, still stands (executeActionManeuvers.js Rally lane; Class A shape; not this dispatch's lane).
3. **The June commit's `|| 8` fallback tail** (948b713b5) — already retired with the lane rewrite (the current executors hardcode 5, no fallback); recorded here only so the provenance chain is complete. No action.
4. **The 2024 file's range-format inconsistency** (`5_ft`/`30_ft` underscores vs the 5e file's `5 ft`/`30 ft` spaces) — observed, NOT fixed (outside this dispatch's named face; the field is inert in both files; a format unification is a data-hygiene question for a future Class-B sweep with an owner ruling on the canonical format).
5. **The modal component's `AppliedResultView` markup invariant** (CombatSuperiorityModal.jsx:136-144) — the funnel's markup-bearing reaction-lane description could in principle reach that sink IF a future host resolved the Use-leg result; the live host resolves `undefined` (the modal's own committed-latch comment records the contract), so no exposure today. Recorded, not fixed (a semantics question beyond this dispatch's lane — hard gate 4).

## Fence compliance

- **Edited (all within the fence):** `executeManeuver.js` (the funnel + dead-path deletion + comment hygiene — the census-identified modal-lane executor), `combatSuperiorityHandlerManeuver-modals.test.js` (the pin migration), `public/data/2024/maneuvers.json` (the markers-only face-(b) correction — cold-disk probed).
- **NOT touched:** `executeActionManeuvers.js` + `executeActionManeuvers.parry.mn013.test.js` (#1261's control lane — read-only; the funnel needed zero edits there — `executeReactionManeuver` was already exported), `combatSuperiorityUtils.js`, `CombatSuperiorityModal.jsx` (the offer stays — the ruling gates the Use), `useCombatSuperiorityModal.js` (transport-compatible), `dispatchers.js`, `public/data/maneuvers.json` (the 5e rows — #1261's control), any other file.
- **In-flight lanes:** #1264 (spell/monster data) + #1269 (tempTeleport) — disjoint, untouched. The working tree's other uncommitted files are other sessions' work — never read-modified; the Run-2 broader control (48 files, incl. their lanes' tests in the handler dir) proves this change leaves them green.
- **Cold-disk:** :80 probed (`curl --max-time 2` → `000`) BEFORE the data write.
- **Git:** read-only inspection only (log/blame/show/diff).
- **No subagents launched** (leaf executor).
