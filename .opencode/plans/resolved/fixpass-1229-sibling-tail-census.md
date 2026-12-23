# fixpass#1229 — S206 B5-13 sibling-tail census batch (per-face census)

**Queue line:** S206 — B5-13 sibling-tail census batch [#1226 follow-ons f1+f3+f4+f5] (B5-13 per-face census)
**Fixpass:** #1229 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1226-push-shove-residuals.md` — the landed shapes [full-refusal: validate-first + loud `console.error` + honest refusal popup + zero writes where the tail launders a game value; builder honest-null: validate-first + loud + honest null via the file-family idiom, helper-extract when the complexity ratchet trips] + the census method [trace the producers: does every healthy row author the field? the game-value reach of the laundered default?]. Also the #1224 face-(b2) honest-log precedent (`telekineticThrustHandler.js:287-309`) and the reaction.js `resolveSearingMaskerFaces` multi-field builder-guard idiom.

---

## PER-FACE VERDICT TABLE

| Face | Tail (current bytes) | Producers (census) | Game-value reach | Verdict |
|---|---|---|---|---|
| **f1** | `telekineticShoveHandler.js:115` `saveType \|\| 'STR'` | SOLE producer `2024/feats.json:3154` Telekinesis benefits[2].automation authors `saveType: "STR"` (book :3133/:3150 "must succeed on a **Strength** saving throw"); zero other `telekinetic_shove` rows in `public/data/**`, zero in `public/campaigns/**` | The **save prompt itself** (`createSaveListener` — the roll's ability) + `ability_use` log (:128) + `save_result` log (:47/:54) + popup (:148-149). A laundered STR fabricates WHICH ability the target saves against — a real mechanic. | **corrupt-only → GUARD** (full-refusal, zero writes) |
| **f3-a** | `class-feature-handlers.js:69` `saveType \|\| 'STR'` (telekinetic_shove builder) | Same sole disk producer authors `saveType: "STR"` | Builder envelope (display metadata — the runtime handler reads the RAW disk automation, NOT the envelope; #1226 face-(b1) trace) | **corrupt-only → GUARD** (builder honest-null) |
| **f3-b** | `class-feature-handlers.js:72` `range \|\| '30'` (telekinetic_shove builder) | Producer authors `range: "30"` (:3157) | Builder envelope (display) | **corrupt-only → GUARD** (honest-null) |
| **f3-c** | `class-feature-handlers.js:75` `casting_time \|\| '1 bonus action'` (telekinetic_shove builder) | Producer authors `casting_time: "1 bonus action"` (:3160) | Builder envelope (display) | **corrupt-only → GUARD** (honest-null) |
| **f3-d** | `class-feature-handlers.js:122` `casting_time \|\| '1 bonus action'` (arcane_ward_bonus_action builder) | SOLE producer `2024/classes.json:13293` Wizard lv3 "Arcane Ward - Bonus Action Restore" authors `casting_time: "1 bonus action"`; zero campaign rows | Builder envelope (display) | **corrupt-only → GUARD** (honest-null) |
| **f3-e** | `class-feature-handlers.js:143/144/146/147` clouds_jaunt `distance \|\| '30 ft'` / `range \|\| '30_ft'` / `recharge \|\| 'long_rest'` / `casting_time \|\| '1 bonus action'` | **NO disk producer** — races.json ships Cloud's Jaunt as type `'teleport'` (:522), NOT `'clouds_jaunt'`; only GM-created custom features reach this builder (test header :41-43 confirms; zero campaign rows) | Builder envelope (display). The defaults mirror the book Cloud's Jaunt faces (races.json:520 — 30 ft / Proficiency Bonus / Long Rest / Bonus Action) but are **load-bearing** for a custom lane where the GM may omit fields. | **rules-defined/load-bearing → KEEP-WITH-EVIDENCE** |
| **f3-f** | `class-feature-handlers.js:132/133` animal_aspect `options \|\| []` / `casting_time \|\| ''`; `:145` clouds_jaunt `uses \|\| null` | animal_aspect sole producer authors options + casting_time (classes.json:990-995) | Empty list / empty string / null **claim nothing** | **honest-absence-shape (#1208 face (c)) → KEEP-WITH-EVIDENCE** |
| **f4** | `combatSuperiorityUtils.js:201` `maneuver.value \|\| 15` (+ identical sibling `:241` in `buildManeuverSaveDescription`) | SOLE push maneuver `2024/maneuvers.json:139-151` Pushing Attack authors `value: 15` (book :141 "pushed up to **15 feet** directly away from you"); both callers (`executeManeuver` / `executeAttackRider`) source the maneuver via `loadManeuvers` name-lookup; the 5e lane ships NO maneuvers.json (`getDataPath('maneuvers','5e')` → 404 → `[]` → findManeuver null → not-found popup) so the branch is 2024-only | Post-save description ("was pushed N feet away") + `ability_use` log (narrative claim). No position write (GM-adjudicated push), no DC, no dice — the die spend + save roll already happened upstream. | **corrupt-only → GUARD** (#1224 face-(b2) honest-log; Class-C family extension to :241) |
| **f5** | `conditionEffects.js:420` push-fold `te.value \|\| 10` | ALL 8 push-te producers author `value` (shieldBash:251, tavernBrawlerPush:61, wrathOfTheSeaHandler:157, SaveAttackAoeModal:913/:1338, weaponMasteryHandler:353, brutalStrikeGrants:59, useAttackDamageResolution:1451, attackRiderHandler:244) | **ZERO production consumers** of the folded `pushEffect`/`pushDistance` — repo-wide identifier census (src `*.js` + `*.jsx` + server/ + public/) finds only the fold itself (:417-422), the initial state (:94-95), and the census test pin (`conditionEffectsCompute.test.js:196`). The laundered 10 lands in an **inert field** — no game value, no claim, no UI. | **observation → REPORT** (inert face; nothing to launder into) |

---

## (f1) telekineticShoveHandler.js:115 `saveType || 'STR'` → GUARD (full-refusal, zero writes)

**What the tail laundered:** a missing/null/empty `auto.saveType` → a fabricated `'STR'` that rode into the **save prompt itself** (`createSaveListener` — the roll's ability), the `ability_use` log ("must make STR save"), the `save_result` log, and the popup. This is the surviving saveType half of the old :171 fabrication-blessing pin (#1226 kept it with a valid distance as the sibling test at :217).

**Producer census:** the runtime lane reads the RAW disk automation; the sole producer — `2024/feats.json:3154` — authors `saveType: "STR"`, the feat's book save ("the target must succeed on a Strength saving throw"). Zero other `telekinetic_shove` rows in `public/data/**`; zero in `public/campaigns/**` (re-verified this pass). Absence is reachable only by a corrupt row → **corrupt-only**.

**Game-value reach:** the save prompt is the mechanic — a fabricated STR makes the target roll a STR save it was never authored to roll. This is a stronger reach than #1226's log-only faces.

**Verdict:** corrupt-only → **GUARD** per the #1226 face-(b1) full-refusal shape: validate-first (the string-face idiom `typeof x === 'string' && x.trim() !== ''` — reaction.js:55; declared non-empty strings ride verbatim, the producer's declaration is authoritative) + loud `console.error` + honest refusal popup ("its save type is missing or invalid. Nothing was spent.") + **ZERO writes** (no latch stamp, no save prompt, no log rows, no te mirror). The save prompt cannot honestly exist without a save type ("must make a ? save"), so refusal is the only honest face. The guard sits ABOVE the latch (corrupt data refuses unconditionally — the #1226 face-(b1) placement).

**Complexity ratchet:** the inline guard pushed `handle` to complexity 16 > 15. Resolved by behavior-preserving file-local helper extraction (`refuseInvalidShoveSaveType`) — the #1226 face-(b2) `resolveValidatedShovePushDistance` / `resolveValidatedPsionicDie` / #842 precedent; the file already hosts helpers (`isShoveLatchedThisTurn`, `refuseShoveAlreadyUsed`, `logShoveSaveOutcome`).

## (f3) class-feature-handlers.js builder sibling tails → GUARD (corrupt-only) / KEEP-WITH-EVIDENCE (load-bearing + honest-absence)

**Scope:** S206's f3 names #1226's f3 — the `class-feature-handlers.js` sibling `|| default` tails. Census method per the task: value-fabricating → guard (if proven corrupt-only); honest-absence-shape (`|| []` / `|| ''` / `|| null` — empty claims nothing, #1208 face (c)) → keep-with-evidence. The wider automationInfoBuilder family inventory (core-handlers.js ~93 string-default tails, reaction.js ~57, spell.js ~40, attack.js ~28, temp.js ~21, …) is a **follow-on program** — a per-tail producer census of hundreds of tails is beyond this pass's proven-fabrication bar (see Follow-ons).

**telekinetic_shove builder (:69/:72/:75) → GUARD.** The sole disk producer (feats.json Telekinesis benefits[2].automation) authors `saveType: "STR"` (:3154), `range: "30"` (:3157), `casting_time: "1 bonus action"` (:3160) — all three tails corrupt-only. The builder is a pure collector (no popup face): the honest shape is the null + loud `console.error` (this family's builder-guard idiom — `resolveValidatedShovePushDistance` sibling above, reaction.js `resolveSearingMaskerFaces`); the apply-side refusal is telekineticShoveHandler's guard (f1). New file-local helper `resolveValidatedShoveStringFaces(auto, featureName)` returns `{ saveType, range, casting_time }` (validate-first, declared non-empty string rides verbatim, else honest null + loud). Helper extraction is behavior-preserving — complexity ratchet (the baseline is never raised).

**arcane_ward_bonus_action builder (:122) → GUARD.** The sole disk producer (classes.json:13293) authors `casting_time: "1 bonus action"` — corrupt-only. Inline guard (the method is simple; no ratchet trip): honest null + loud `console.error`.

**clouds_jaunt builder (:143/:144/:146/:147) → KEEP-WITH-EVIDENCE.** NO disk producer carries type `'clouds_jaunt'` — races.json ships Cloud's Jaunt as type `'teleport'` (:522, which authors distance/range/uses/recharge/casting_time but routes to the teleport handler, NOT this builder). Only GM-created custom features reach this builder (test header :41-43; zero campaign rows). The defaults ('30 ft' / '30_ft' / 'long_rest' / '1 bonus action') mirror the book Cloud's Jaunt faces (races.json:520) but are **load-bearing** for a custom lane where the GM may legitimately omit fields — there is no fixed disk row to prove corrupt-only. The synthetic-fixture pins (`class-feature-handlers.test.js:205-221`) honestly pin this load-bearing defaulting.

**animal_aspect builder (:132/:133) + clouds_jaunt `uses` (:145) → KEEP-WITH-EVIDENCE.** Honest-absence-shape: `options || []` / `casting_time || ''` / `uses || null` — an empty list / empty string / null claims nothing (#1208 face (c) precedent). The animal_aspect sole producer (classes.json:990-995) authors both fields anyway; the tails only fire on absence, which renders an honest empty/null.

## (f4) combatSuperiorityUtils.js:201 `maneuver.value || 15` → GUARD (#1224 face-(b2) honest-log; + :241 sibling)

**What the tail laundered:** a missing/zero/non-numeric `maneuver.value` → a fabricated `15` that rode into the post-save description ("was pushed 15 feet away"), the `ability_use` log ("pushed X 15 feet away"), and (via the :241 sibling) the pre-save description ("or be pushed 15 feet away").

**Producer census:** the push branch is reached only by rows with `effect: 'push'`. The sole push maneuver is Pushing Attack (`2024/maneuvers.json:139-151`), which authors `value: 15` — the book distance ("pushed up to 15 feet directly away from you", :141). Both callers (`executeManeuver.js:461`, `executeAttackRider.js:533`) source the maneuver via `loadManeuvers` name-lookup (`findManeuver` / `allManeuvers.find`). The 5e lane ships NO maneuvers.json (`getDataPath('maneuvers','5e')` → `/data/maneuvers.json` → 404 → `[]` → findManeuver null → not-found popup), so the push branch is 2024-only. Absence is reachable only by a corrupt row → **corrupt-only**. (15 IS the book value — but it lives in the DATA row, never in a code fallback: #1224 face-(b2) / #1226 face-(b1) precedent. The "rules-defined → keep" branch does NOT apply: no healthy row relies on the default.)

**Game-value reach:** narrative/log claims only (popup description + `ability_use` log). No position write (the app has no grid token-move lane for push — GM-adjudicated), no DC, no dice. The die spend + the save roll already happened upstream of both read sites.

**Verdict:** corrupt-only → **GUARD** per the #1224 face-(b2) honest-log shape — NOT a full refusal, because the mechanical legs (spend + save) already happened and a throw would discard the applied damage/save outcome dishonestly. The push effect still fired (save failed → pushed — the headline effect of THIS maneuver, unlike #1224's Prone-carried rider), so the honest text keeps the push claim and drops only the fabricated distance ("was pushed away" / "pushed X away" / "or be pushed away (no lingering effect)"), with a loud `console.error` naming the maneuver + echoing the corrupt value. Validate-first predicate `Number.isFinite(value) && value > 0` (#1226 face-(b1) predicate). Applied to BOTH read sites — :201 (`processManeuverSaveResult`) and :241 (`buildManeuverSaveDescription`) — the identical tail in the same file (charter Class-C family extension).

## (f5) conditionEffects.js:420 push-fold `te.value || 10` → REPORT (inert face)

**What it is:** the `|| 10` tail on the SURVIVING `push` fold (:417-422) — #1224 deleted the `prone_and_push` fold at :430 (the diff in the working tree is #1224's landed Class-E deletion, not this pass) and explicitly scoped the push fold out ("producer-present, out of this pass's scope"). This pass ran the queued fold-consumer census.

**Census:**
1. **Producers** — all 8 push-te-row producers author `value` (shieldBash.js:251 `value: 5`, tavernBrawlerPush.js:61 `value: 5`, wrathOfTheSeaHandler.js:157 `value: pushDistanceFt`, SaveAttackAoeModal.jsx:913/:1338 `value: pushFeet/feet`, weaponMasteryHandler.js:353 `value: mastery.value`, brutalStrikeGrants.js:59 `value: brutalStrikeFeet(...)`, useAttackDamageResolution.js:1451 `value: pushFeet`, attackRiderHandler.js:244 `value: 5`). So as a fabricator the tail is corrupt-only.
2. **Consumers** — ZERO production readers of the folded `effects.pushEffect` / `effects.pushDistance`. Repo-wide identifier census (src `*.js` + `*.jsx`, server/, public/) finds only: the fold itself (:417-422), the initial state (:94-95 `pushEffect: false, pushDistance: null`), and the census test pin (`conditionEffectsCompute.test.js:196` `push: { pushEffect: true, pushDistance: 10 }` — which folds a BARE valueless te row through the real `computeConditionEffects`). No UI badge, no charSummaryCalc, no save-damage hook reads either field.

**Verdict:** **observation → REPORT (inert face).** The tail is a corrupt-only fabricator, but it launders into an INERT field — zero consumers means zero game value, zero claim, zero UI surface. B5-13's harm (a fabrication reaching game state or a claim) is absent; guarding would add a `console.error` + honest-null path with zero observable behavior change, and the census pin (:196) honestly pins the current inert behavior. conditionEffects.js NOT edited. The deeper question — the push fold is producer-present but consumer-absent (a Class-E dead-code-deletion candidate at the 100%-sure bar) — is a separate ruling; #1224 scoped the push fold out and this pass's discipline is "guard ONLY proven corrupt-only fabrications."

---

## Fixes (landed)

1. **`src/services/automation/handlers/feats/telekineticShoveHandler.js` (f1).** New file-local helper `refuseInvalidShoveSaveType(action, auto)` (validate-first string-face idiom + loud `console.error` + honest refusal popup; census + rationale at the helper). `handle` calls it above the latch (`const saveTypeRefusal = …; if (saveTypeRefusal) return saveTypeRefusal;`); the :115 read site is now `const saveType = auto.saveType;` (the guarded authored value verbatim — no `|| 'STR'`). Complexity ratchet resolved by the extraction (handle back to ≤15; baseline never raised).
2. **`src/services/combat/automation/automationInfoBuilder/class-feature-handlers.js` (f3).** New file-local helper `resolveValidatedShoveStringFaces(auto, featureName)` → `{ saveType, range, casting_time }` (validate-first, declared non-empty string rides verbatim, else honest null + loud `console.error`; census + family-idiom rationale at the helper). The `telekinetic_shove` envelope now reads `faces.saveType` / `faces.range` / `faces.casting_time`. The `arcane_ward_bonus_action` `casting_time` is guarded inline (honest null + loud). clouds_jaunt + animal_aspect tails UNTOUCHED (keep-with-evidence — load-bearing / honest-absence).
3. **`src/services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js` (f4).** Both `maneuver.value || 15` sites (:201 `processManeuverSaveResult` push branch, :241 `buildManeuverSaveDescription` push branch) replaced with the #1224 face-(b2) honest-log shape: validate-first (`Number.isFinite(value) && value > 0`) + loud `console.error` + honest text that keeps the push claim and drops the fabricated distance. Census + rationale at each site.
4. **`src/services/combat/conditions/conditionEffects.js` (f5).** NOT edited (observation → report; inert face).

**Fence honored:** edited ONLY `telekineticShoveHandler.js` + `class-feature-handlers.js` + `combatSuperiorityUtils.js` + their three test files (6 files, `git diff --stat` verified: +466/−26, all attributable to this pass). In-flight lanes untouched (#1227 buildResultMessage.js + spellSectionUtils.spellBreaker.test.js; #1228 regenerateHandler.js + helpers.js + execution/index.js; #1223 massHeal/prayerOfHealing; #1225 automationCollector). `public/data/**` read-only census. `conditionEffects.js` NOT edited (its working-tree diff is #1224's landed prone_and_push deletion — pre-existing, not this pass). Git strictly read-only. Campaign data: none (code-only lane).

---

## Pins handled (strongest form — flips/additions, no deletions)

1. **`telekineticShoveHandler.test.js:217` — FLIPPED (f1, fabrication-blessing).** The #1226 sibling pin "defaults saveType to STR when the row authors none (valid distance)" (pinned `saveType: undefined` → a fabricated STR save prompt) → replaced by an ADDED-flip: "refuses a row authoring %s save type — loud, honest popup, zero writes (B5-13 / fixpass#1229 face (f1))" — `it.each` over the THREE corrupt faces the old tail laundered (`undefined` / `null` / `''`), pinning the exact `console.error` message + echoed corrupt value, the full refusal popup envelope, and ALL FOUR zero-write assertions (`createSaveListener` / `setRuntimeValue` / `addEntry` / `registerTargetEffect` not called). `pushDistance: 5` keeps the #1226 distance guard untouched. *Falsifier:* restoring `|| 'STR'` (or any fabrication) fails every row.
2. **`class-feature-handlers.test.js` — ADDED (f3).** "corrupt row — %s → honest null + loud console.error, never fabricated (B5-13 / fixpass#1229 face (f3))" — `it.each` over saveType-missing / saveType-empty-string (proves the trim() leg — a bare `typeof` check would pass '') / range-missing / casting_time-missing, each declaring the OTHER faces valid so exactly one guard fires; pins `result[field] === null` + the exact `console.error` message + echoed value. Plus the arcane_ward_bonus_action corrupt-casting_time pin (honest null + loud).
3. **`class-feature-handlers.test.js` — fixture honesty (4 machinery probes).** The saveDc-ternary, ASI-override, action-derivation, and corrupt-pushDistance probes authored rows WITHOUT saveType/range/casting_time — under the new guards they would console.error on every run (noise misattributed as a defect). Each base now mirrors the disk row (`saveType: 'STR'`, `range: '30'`, `casting_time: '1 bonus action'`) with a one-line comment (the file's verbatim-disk discipline; these are saveDc/ASI/action/pushDistance probes, not face probes). The verbatim-envelope test (:51-78 — authors every field, the healthy case) stays byte-exact.
4. **`combatSuperiorityUtils.test.js` — ADDED (f4).** Two new describe blocks pinning both guarded sites: `buildManeuverSaveDescription` (healthy value: 15 rides verbatim; corrupt missing/zero/non-numeric → "or be pushed away (no lingering effect)" + loud `console.error`, never "15 feet") and `processManeuverSaveResult` (healthy → "was pushed 15 feet away" + the exact log row; corrupt → "was pushed away" + the honest log "pushed X away" + loud `console.error`, never "15 feet"). Added a `logService.addEntry` mock (the push branch's only dependency) + the two function imports. *Falsifier:* restoring `|| 15` fails every corrupt row.
5. **Controls (unchanged, all green):** #1226's landed pins (the telekineticShoveHandler pushDistance refusal `it.each`, the class-feature-handlers `resolveValidatedShovePushDistance` corrupt-row pins) + #1224's landed pins (`conditionEffectsCompute.test.js:229` inert prone_and_push key, `telekineticThrustHandler.test.js` honest-log) + the shove/thrust/telekineticMovement/psionicStrike lanes + the builder family + the collector routing + the combatSuperiority push-branch healthy cases (`combatSuperiorityHandlerManeuver-conditions.test.js:363` "was pushed 15 feet" from a value: 15 row, `combatSuperiorityAttackRider.test.js:276`). No test deleted.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-extraction (final state).

**Affected files (3 — the flipped/added pins):**
```
npx vitest run src/services/automation/handlers/feats/telekineticShoveHandler.test.js \
               src/services/combat/automation/automationInfoBuilder/class-feature-handlers.test.js \
               src/services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.test.js

 Test Files  3 passed (3)
      Tests  69 passed (69)
   Start at  03:24:57
   Duration  726ms
```
(f1 = 28, f3 = 23, f4 = 18.)

**Controls (13 files — #1224/#1226 landed pins + shove/thrust/telekineticMovement/psionicStrike lanes + builder family + collector routing + combatSuperiority push lanes):**
```
npx vitest run telekineticThrustHandler.test.js psionicStrikeHandler.test.js \
               psionicStrikeHandler.thrustRestGate.test.js telekineticMovementHandler.test.js \
               automationInfoBuilder.test.js misc.test.js psionic.test.js \
               automationCollector.types.test.js conditionEffectsCompute.test.js \
               attackRiderHandler.test.js combatSuperiorityHandlerManeuver-conditions.test.js \
               combatSuperiorityAttackRider.test.js combatSuperiorityHandler.test.js
```
Combined with the 3 affected files in one 16-file run:
```
 Test Files  16 passed (16)
      Tests  519 passed (519)
   Start at  03:23:47
   Duration  1.06s
```

**ESLint (all 6 edited files, `--max-warnings 0`):**
```
npx eslint telekineticShoveHandler.js telekineticShoveHandler.test.js \
           class-feature-handlers.js class-feature-handlers.test.js \
           combatSuperiorityUtils.js combatSuperiorityUtils.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```
First-run record (transparency): the inline f1 saveType guard tripped `complexity 16 > 15` on `handle` → resolved by the `refuseInvalidShoveSaveType` helper extraction (behavior-preserving; the baseline is never raised — the ratchet law, the #1226 face-(b2) precedent).

---

## Follow-ons (report, don't touch — outside the #1229 fence)

- **(A) The wider automationInfoBuilder family `|| default` census.** S206's f3 named the `class-feature-handlers.js` siblings (censused + adjudicated above). The family carries hundreds more value-fabricating string/numeric-default tails NOT censused per-face this pass — core-handlers.js (~93), reaction.js (~57, beyond the already-landed searing/beguiling guards), spell.js (~40), attack.js (~28, beyond the retired `|| '10 ft'`/`|| 10`), temp.js (~21), healing.js, sorcery.js, save.js, passive.js, primal.js, diverse.js, elemental-handlers.js, nature.js, psionic.js, resource.js, starry.js, utility-handlers.js, combatStance.js, combatSuperiority.js, conditional.js, initiative.js. A per-tail producer census of that scale is a program of its own (each tail needs its feature's disk-row trace). The honest-absence tails (`|| []` / `|| ''` / `|| null`) across the family are keep-with-evidence per #1208 face (c).
- **(B) `savePrompt.js` `saveType || 'CON'` tails (:65, :116, :377, :523).** Sibling B5-13 saveType-fabrication faces in the shared save-prompt lane (outside the fence). Same charter Class A shape as f1 — census at their turn.
- **(C) Sibling `saveType || 'STR'` tails in other handlers.** `psionicStrikeHandler.js:204`, `telekineticThrustHandler.js:147`, `warpingImplosionHandler.js:85/:211`, `attackRiderHandler.js:249` — the same laundering f1 guarded, in other lanes (outside the fence).
- **(D) `telekineticShoveHandler.js:104-106` + `class-feature-handlers.js:44-46` — the `saveAbility … || 'INT'` DC-ability tails.** The handler + builder twins; #1226 did not name them and neither does S206. A DC-ability (game value) fabrication face — census at their turn.
- **(E) `class-feature-handlers.js:74` `action || 'bonus_action'` + `:41` `playerStats.proficiency || 0`.** The derived-action fallback (not a direct declared-field read; #1226's f3 named the direct-field tails) and the playerStats-derived proficiency tail. Observation-class; census at their turn.
- **(F) Sibling push-distance `|| N` / `?? N` tails outside the fence.** `useAttackDamageResolution.js:1444` `|| 15` (push_15ft parse) + `:1459` `|| '15_ft_until_start_of_next_turn'`; `wrathOfTheSeaHandler.js:396` `?? DEFAULT_PUSH_DISTANCE_FT`; `weaponMasteryHandler.js` / `brutalStrikeGrants.js` value defaults. Same charter Class A shape — census at their turn.
- **(G) f5 Class-E dead-code question.** The conditionEffects push fold is producer-present but consumer-absent (zero readers of pushEffect/pushDistance). A dead-code-deletion candidate at the 100%-sure bar — #1224 scoped the push fold out; a dedicated ruling (not this pass's guard-only discipline) should decide deletion vs. a consumer-facing re-purpose.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-history-verified this pass (all four faces' target bytes; the sole `telekinetic_shove` / `arcane_ward_bonus_action` / `animal_aspect` / push-maneuver data rows + their authored fields; the clouds_jaunt custom-lane status (races.json type 'teleport'); the 5e maneuvers.json absence; the 8 push-te producers + the zero-consumer census of the folded fields; the #1224/#1226 landed guard shapes + the reaction.js multi-field builder idiom; the delegation probe's no-console-assertion shape).
- Fence honored: edited ONLY the three face files + their three test files (6 files). In-flight lanes (#1227/#1228/#1223/#1225) untouched. `conditionEffects.js` NOT edited (f5 report-only). `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): f1 + f3(a-d) + f4 were auto-dispatchable under Class A (silent value-fabricating fallback, corrupt-only proven). f3(e) (clouds_jaunt load-bearing) + f3(f) (honest-absence) closed as keep-with-evidence. f5 closed as observation → report (inert face; the Class-E dead-code question is a separate ruling — no owner short-list item arose this pass).