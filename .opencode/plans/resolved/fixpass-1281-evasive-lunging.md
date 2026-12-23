# fixpass #1281 — S245: Evasive Footwork + Lunging Attack composition census + build (5e maneuvers 16/16)

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S245 · **Fixpass:** #1281 (RETRY of #1280 — infra ECONNREFUSED, task unchanged) · **Owner ruling:** 2026-12-23 "all book written rules must be honestly implemented — build work is fine" · **Method:** census-first, book-verify-first, verify-at-current-bytes, leaf executor (no subagents)

## VERDICT

**BOTH maneuvers BUILT — the 5e Battle Master set is 16/16.**

- **Evasive Footwork (2014):** bounded rider on existing machinery — BUILT. Data row (`movement` actionType + new `ac_bonus_while_moving` effect token) + TWO executor legs (the modal-Use RUNNER_STEPS leg in `executeManeuver.js` + the movement-lane leg in `executeActionManeuvers.js`, mirroring the landed `ac_bonus_disengage` two-seam precedent). The AC bonus rides the app's canonical temporary-AC surface (the `baitAndSwitch*` trio — fully consumed by attack resolution + sheet display, zero consumer edits) with the creature-anchored `bait_and_switch_clear` clear clock. The book's "until you stop moving" boundary is a GM-observed event with NO app observer; the app's clock is the holder's next turn start — the SHORTEST observable automatic seam (documented envelope, book wording carried verbatim in the description).
- **Lunging Attack (2014):** DATA-ONLY build — the book's mechanically modelable clause ("If you hit, you add the superiority die to the attack's damage roll") rides the established attack-rider machinery with ZERO executor code (trigger `melee_weapon_attack_hit` + `damageBonus: true` — both pre-existing generic channels, proven by the Sweeping Attack / Disarming / Pushing / Trip rows). The reach-extension clause ("increase your reach for that attack by 5 feet") is GM-adjudicated via the book-true description: the app's melee-reach gate fires as an auto-miss BEFORE any post-hit rider, its only reach-extension channel (`meleeReachBonus`) is feat-derived and consumed OUTSIDE the fence, and no pre-roll declaration lane exists in ANY ruleset (#1258 §3 documented fact). Full reach enforcement = follow-on F1 (out-of-fence attack-pipeline lane).

## 1. Book verification [cites]

Sources fetched 2026-12-23; the app's own 2014 list (`public/data/classes.json:6013` Battle Master details HTML — #1258 book-verified against the archive.org 2014 PHB full text) cross-checked against independent mirrors:

- **Evasive Footwork (2014 PHB):** *"When you move, you can expend one superiority die, rolling the die and adding the number rolled to your AC until you stop moving."*
  - Mirrors (verbatim): `dnd5e.wikidot.com/fighter:battle-master:maneuvers`, `dnd5ecompendium.wikidot.com/battle-master`, `tabletopjoab.com/battle-master-maneuvers-5e`, `dungeonsanddragonsfan.com/battle-master-maneuvers-dnd-5e`; `classes.json:6013` (app data) identical.
  - **2024 face (contrast):** "As a Bonus Action, you can expend one Superiority Die and take the Disengage action. Roll the die and add the number rolled to your AC until the start of your next turn." (`public/data/2024/maneuvers.json:61-67`, effect `ac_bonus_disengage`) — bonus action + Disengage + AC-until-start-of-next-turn. **A DIFFERENT mechanic** — the 2014 text has NO action cost, NO Disengage, and a movement-event duration.
- **Lunging Attack (2014 PHB):** *"When you make a melee weapon attack on your turn, you can expend one superiority die to increase your reach for that attack by 5 feet. If you hit, you add the superiority die to the attack's damage roll."*
  - Mirrors (verbatim): `dnd5e.wikidot.com/fighter:battle-master:maneuvers`, `tabletopjoab.com/battle-master-maneuvers-5e`, the 4plebs PHB-maneuvers-page scan (`img.4plebs.org/boards/tg/image/1423-26-1423268968696.pdf`), `classes.json:6013` (app data) identical.
  - **2024 face (contrast):** "As a Bonus Action, you can expend one Superiority Die and take the Dash action. If you move at least 5 feet in a straight line immediately before hitting with a melee attack as part of the Attack action this turn, add the Superiority Die to the attack's damage roll." (`public/data/2024/maneuvers.json:90-96`, effect `dash_and_damage`) — bonus action + Dash + straight-line damage. **A DIFFERENT mechanic.**
- The #1258 divergence table (§2) re-confirmed at current bytes for both pairs.

## 2. Composition census [what each rides]

### (a) Evasive Footwork — the AC-bonus surface, NOT the disadvantage surface

The task's census hint floated a "turn-scoped disadvantage-against-you rider." **REJECTED — the book grants an AC bonus, not disadvantage.** The app HAS a disadvantage-against-target surface (te registry + the contextBuilder folds: `lionAura`/`wolfAura`/`hasProtectionEffectAgainst` → `mapDis`, `contextBuilder-map.js:189-215`), but modeling an AC-granting maneuver as a disadvantage rider would be mechanically false data (AC +X makes attacks MISS below the raised AC; disadvantage re-rolls the d20 — different mechanics). Owner standing rule BOOK > DATA > CODE; the hint was a census suggestion, and the task's own step 1 mandates book-verify-first.

What the maneuver RIDES (all pre-existing, all in or adjacent to the fence):

| Mechanism | Face | Status |
|---|---|---|
| AC-bonus surface | `baitAndSwitchActive` / `baitAndSwitchBonus` / `baitAndSwitchSource` runtime trio — consumed by `contextBuilder-sync.js:832-840` (`computeDefensiveBonuses`, gated on Active), `contextBuilder-map.js:148-151` (`getBaitAndSwitchBonus`, gated on Active) → the cover-AC lane → `hitResolution.js:405` (AC total); displayed by `CharSummary.jsx:86-87` (badge renders `baitAndSwitchSource`), `charSummaryCalc.js:355-361`, `DiceRollResult.jsx:425-429`, `useLoggedDiceRollAttack.js:36-37` + `loggedDiceRollUtils.js:87` | **Fully wired — zero consumer edits.** The trio IS the app's canonical temporary-AC surface (Bait and Switch rides it); `baitAndSwitchSource` carries the maneuver name → the sheet badge honestly reads "(+X from Evasive Footwork)". |
| Clear clock | `bait_and_switch_clear` expiration type — turn-start handler `turnStartEffects.js:347-351` + clear handler `clearExpirationEffects.js:691`/`:556`; creature-anchored shape (`expireOnCreatureName` + `rounds: undefined`) fires at the holder's next turn start (`expirationQueue.js:144-146` `isCreatureExpired`: `currentRound > appliedRound`, evaluated at the holder's turn seam) | **Established shape** — byte-identical to both Bait-and-Switch legs. |
| Movement lane | `actionType: 'movement'` → synthesis passthrough (`rules/core/maneuvers.js:108-134` — `combat_superiority_movement` feature, `effect: m.effect` verbatim) → `automationRouter` → `handleCombatSuperiorityMovement` → `executeMovementManeuver`; PLUS the modal Use flow (`useCombatSuperiorityModal.js:196` → `executeManeuver` → RUNNER_STEPS by effect) | **Both production seams exist** — the `ac_bonus_disengage` precedent carries both legs; the new token mirrors them. |
| Action economy | The 2014 text costs NO action / NO bonus action ("When you move…") — the `movement` actionType is the app's channel for movement-attached maneuvers (Bait and Switch rides it; the modal's Use flow shows a "Movement" group, `CombatSuperiorityModal.jsx:14`) | Book-true. |

**Duration census — the crux.** Book: "until you stop moving." App observers of movement: `turnState.hasMoved` (one-way per-turn latch — `spendMovement` sets true, `resetForTurn` clears at turn start; `turnState.js:186-210`) observes "moved this turn," NOT "stopped moving," and the AC consumers cannot read it from the fence. Turn-end seam: `navigationHandlers.applyOutgoingTurnEndPasses` is a FIXED service list (out-of-fence) and the app documents "the app has no turn-end consumer" for holder effects (`turnStartEffects.js:304-305`, CLA-198 precedent). Expiration-queue census: for a self-stamped entry, EVERY automatic clock shape converges on the holder's next turn start (the sweep touches the holder's store only when the holder is active — `expireStaleEffects.js:99-110`; `rounds: 1` and the creature-anchored clock fire at the same seam). **Conclusion: the holder's next turn start (the creature-anchored `bait_and_switch_clear`) is the SHORTEST observable automatic envelope the app has.** The build carries the BOOK's wording verbatim in the description/popup/log and documents the envelope on both executor legs + here. (No-clock/manual would be a strictly larger over-grant; the envelope is the minimal honest one.)

### (b) Lunging Attack — the damage clause rides; the reach clause is out-of-fence

| Clause | Census | Verdict |
|---|---|---|
| "If you hit, you add the superiority die to the attack's damage roll" | The established rider channel: trigger `melee_weapon_attack_hit` — matcher `combatSuperiorityQueries.js:52` (`isMeleeAttack && hit === true`) + predicate `CombatSuperiorityModal.jsx:51` (both pre-existing; Sweeping Attack rides the trigger) — + `damageBonus: true` → `executeAttackRider.js:483-485` ("Added X to the damage roll") + the host fold `useAttackDamageResolution.js:1006-1041` (`applyRiderDieBonusToFormula` — generic on `damageBonus`, stamps `attackRiderDieValue`) + consumption `attackRollDamageCalc.js:384` / `handleSuperiorityBonuses.js:13`. The null-effect row flows clean through `handleAttackRiderManeuverUse:1385` (the precision gate keys `effect === 'attack_roll_bonus'` — null falls to the generic path). | **Fully modeled — DATA-ONLY, zero executor code.** |
| "increase your reach for that attack by 5 feet" | The app's melee-reach gate: `computeRangeEffect` (`rangeValidation.js:93-103`) — melee auto-miss beyond `MELEE_RANGE_FT (8) + meleeReachBonus`. The ONLY reach-extension channel is `meleeReachBonus` — FEAT-derived (`featRangeService.js` from disk passive stamps; `contextBuilder-map.js:92` Elemental Attunement) and consumed OUTSIDE the fence (`contextBuilder-map.js:218-233`, `damageRoll.js:92-117`). The gate fires as an auto-miss BEFORE the post-hit rider prompt (`attackPostProcessing.js:221` stamps `pendingCombatSuperiorityPrompt` post-resolution; a hit-triggered rider is not offered on an auto-miss) — a post-hit rider cannot retroactively extend a resolved attack's reach. No pre-roll maneuver-declaration lane exists in ANY ruleset (#1258 §3 documented fact). A one-shot reach stamp would need a consumer leg in the attack pipeline — outside the fence. | **GM-adjudicated** — the book-true description carries the clause (the app's documented posture for spatial truth: "placement GM-enforced", "GM-adjudicated" residuals). Full enforcement = follow-on F1. |

The row's `range` field is NOT authored: inert for attack_rider rows (#1258 F5 census — nothing consumes the rider range) and a scalar cannot express a +5 delta anyway. No `effect` token: the row's entire mechanical payload IS the damage bonus (`damageBonus: true`); a token with no consumer would be the #1258-valve dead-row anti-pattern (precedent for a no-effect row: Commander's Strike). Synthesis: attack_rider rows are not synthesized into feature rows (`processManeuvers` covers bonus_action/reaction/grant_attack/movement/skill_check only) — nothing to extend.

## 3. Build [the diff]

### 3a. `public/data/maneuvers.json` — 2 rows (cold-disk: `curl --max-time 2` :80 → `000`, server DOWN, BEFORE the write; JSON-validity + 16-row parse verified; alphabetical = the 2014 book's own order)

- **Evasive Footwork** (between Distracting Strike and Feinting Attack): `actionType: 'movement'`, `effect: 'ac_bonus_while_moving'` (NEW token), `dieExpression: 'superiority_die'`, description = 2014 book text VERBATIM. NO `duration` field authored: the book's duration ("until you stop moving") has no app token, and the field is descriptive-only (no executor consumes `maneuver.duration` — grep-verified); the description carries the book wording, the executor legs carry the envelope documentation.
- **Lunging Attack** (between Goading Attack and Maneuvering Attack): `actionType: 'attack_rider'`, `trigger: 'melee_weapon_attack_hit'` (book-true melee specificity), `damageBonus: true`, `dieExpression: 'superiority_die'`, description = 2014 book text VERBATIM (both clauses — the reach clause rides as GM-adjudicated copy).

### 3b. `executeManeuver.js` — the modal-Use leg (RUNNER_STEPS)

New step keyed `m.effect === 'ac_bonus_while_moving'` (placed beside the `ac_bonus_disengage` twin): stamps the trio (`baitAndSwitchActive: true` / `baitAndSwitchBonus: dieValue` / `baitAndSwitchSource: maneuver.name`) + the creature-anchored `bait_and_switch_clear` clock (`rounds: undefined`, `expireOnCreatureName` = holder — byte-shape of the Bait-and-Switch 2024 leg) + returns the book-wording append (" You add X to your AC until you stop moving."). `'ac_bonus_while_moving'` added to `NO_TARGET_SUFFIX_EFFECTS` (the maneuver is targetless — no "Target: X." suffix). Die spend: handle-time (not a picker effect — the W10(a) deferral is `PICKER_EFFECTS` only; unchanged).

### 3c. `executeActionManeuvers.js` — the movement-lane leg (`executeMovementManeuver`)

Branch after the handle-time spend, BEFORE the Bait-and-Switch popup-fallback flow (early return — zero interaction with the landed Bait flow): same trio + same clock + the lane's `<b>`-markup popup + an honest `ability_use` log row ("Used Evasive Footwork. Rolled d8 for X. <name> adds X to their AC until they stop moving."). The 2024 `ac_bonus_disengage` leg (BONUS_EFFECT_APPLIERS) is untouched — a different mechanic on a different seam.

### 3d. Lunging Attack — ZERO code

Census-proven generic machinery (3b table): the row rides `executeAttackRiderManeuver`'s damageBonus branch + the host's `applyRiderDieBonusToFormula` fold. No executor file touched for it.

### 3e. NOT touched (fence)

- `targetEffectDefinitions.js` — the fence clause "if new te keys are needed" NOT triggered: the AC bonus rides the runtime trio (the consumers read the trio, never te rows); a visibility-only te row would be dead data (no consumer). The sheet display rides the pre-existing `AC_BONUS_KEYS` badge via `baitAndSwitchSource`.
- `public/data/classes.json` — no row-face authoring need (#1258 Q2: the details HTML already carries all 16 names + book texts verbatim; the automation block is generic). The working tree's `M classes.json` is another session's in-flight work.
- `public/data/2024/maneuvers.json` — the 2024 faces are untouched (different mechanics, different file).
- All attack-pipeline / contextBuilder / expiration / navigation files — READ for census, never edited.
- In-flight lanes (#1279 consumer lanes, #1277 spellCalc, #1276/#1278 RoE): untouched (disjoint — verified via `git status`: the other sessions' modified files are all outside my fence).
- Campaign data: none (no migration — a 5e selection could never reference these names before; the selection modal validates against the loaded names, so new rows are opt-in per fighter).
- Git: read-only inspection only.

## 4. Pins + mutant evidence

### Pins added (strongest form)

1. **`combatSuperiorityMovementManeuvers.test.js`** (the `executeMovementManeuver` lane's test file):
   - Mock row added: the 5e Evasive Footwork row (the file's stub list is rules-agnostic; no name collision — the 2024 twin lives in other files' mocks).
   - **Pin 1 (fire):** exact popup description (book wording), the trio stamped with the ROLLED face + `baitAndSwitchSource: 'Evasive Footwork'`, the exact clear-clock shape (`bait_and_switch_clear`, creature-anchored, `rounds: undefined`), `addExpiration` called EXACTLY ONCE, die rolled + spent (4→3), the honest log row.
   - **Pin 2 (CONTRAST — the 2014/2024 line):** NO `lastDisengageAction` event write, NO `targetEffects` write, only the single trio-clear clock, description contains no "Disengage" — a mutant that copies the 2024 leg's stamps into this branch fails here.
2. **`combatSuperiorityHandlerManeuver-attack.test.js`** (the `executeManeuver` RUNNER_STEPS lane's test file):
   - Mock made RULES-AWARE (the maneuver name collides with the 2024 `ac_bonus_disengage` row in the same mock — production loads one file per ruleset; the mock now mirrors that: `'5e'` → the new row, default → the untouched 2024 list).
   - **Pin 3 (fire):** exact targetless description ("Evasive Footwork: Rolled d8 for 4. You add 4 to your AC until you stop moving." — no "Target: Goblin." suffix), trio + exact clock shape, handle-time spend, CONTRAST faces (no Disengage event, no te write).
3. **`dataLoader.test.js`** (the data-surface test file — #1258's established home for the 5e maneuvers.json pins):
   - **Pin 4 (disk bytes → row shape):** the full 16-name sorted set (strongest form — a deleted/renamed/duplicated row fails; the selection modal validates picks against these names), both new rows' exact field shapes (`toMatchObject`) + book-verbatim descriptions. The #1258 block's stale census comment ("13 rows… Evasive Footwork / Lunging Attack / Parry await executor code work") updated to the post-#1281 truth (the #1258-F2 stale-comment discipline — a comment that lies is a defect).

### Mutant verification (each mutant run, failure observed, reverted — final state verified via git diff + 16-row JSON parse)

| Mutant | Injection | Result |
|---|---|---|
| A | Dropped the `baitAndSwitchSource` stamp + the `addExpiration` call from the movement-lane leg | **CAUGHT** — Pin 1 + Pin 2 failed (2 failed / 5 passed, no collateral) |
| B | Injected `stampDisengageActionEvent` into the modal-Use RUNNER_STEPS leg (the 2024 leg's stamp) | **CAUGHT** — Pin 3's CONTRAST face failed (1 failed / 8 passed) |
| C | Removed `'ac_bonus_while_moving'` from `NO_TARGET_SUFFIX_EFFECTS` | **CAUGHT** — Pin 3's exact-description pin failed (the "Target: Goblin." suffix appeared; 1 failed / 8 passed) |
| D | Lunging Attack `trigger: 'melee_weapon_attack_hit'` → `'weapon_attack_hit'` (the book-violating ranged-inclusive mutant) | **CAUGHT** — Pin 4 failed (1 failed / 41 passed) |
| E | Deleted the Evasive Footwork row | **CAUGHT** — Pin 4's name-set/length pin failed (1 failed / 41 passed) |

No test was deleted to pass; every pre-existing assertion in the touched files is intact (the only deletions in the diff are the mock restructure — the 2024 list bytes are preserved verbatim inside `MANEUVERS_2024` — and the stale census comment text).

## 5. RAW vitest numbers

Scoped runs at current bytes (2026-12-23):

```
# Run 1 — the three edited test files:
npx vitest run \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityMovementManeuvers.test.js \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityHandlerManeuver-attack.test.js \
  src/services/ui/dataLoader.test.js
 Test Files  3 passed (3)
      Tests  58 passed (58)
   Duration  385ms

# Run 2 — the full scoped family + controls (#1258's tiers + #1261 Parry pins +
# #1270 MN-003 funnel pins + the maneuver family + the AC consumers + the
# expiration lane the new clock rides + the data surface):
npx vitest run \
  src/services/automation/handlers/class-fighter-rogue/ \
  src/services/rules/core/maneuvers.test.js \
  src/components/char-sheet/useAttackDamageResolution.missManeuver.test.js \
  src/components/char-sheet/DiceRollResult.missManeuver.test.jsx \
  src/hooks/combat/useCombatSuperiorityModal.precision-attack.test.js \
  src/services/combat/steps/attackRollRiders.test.js \
  src/components/char-sheet/useAttackDamageResolution.mn014.test.js \
  src/hooks/combat/useLoggedDiceRollAttack.test.js \
  src/components/char-sheet/useAttackDamageResolution.maneuvers.test.js \
  src/services/automation/contextBuilder-sync.test.js \
  src/services/automation/contextBuilder-map.test.js \
  src/components/char-sheet/modals/CombatSuperiorityModal.test.jsx \
  src/services/rules/effects/applyTurnStartEffects.test.js \
  src/services/rules/effects/clearExpirationEffects.test.js \
  src/services/rules/effects/clearAllExpirationEffects_additional.test.js \
  src/hooks/combat/handlers/handleSuperiorityBonuses.test.js \
  src/services/ui/dataLoader.test.js
 Test Files  59 passed (59)
      Tests  945 passed (945)
   Duration  2.47s
```

**59 files / 945 tests / 0 failures.** ESLint on all five edited code files: **CLEAN** (`--max-warnings 0`, zero warnings). Full suite NOT run (scoped discipline — the task's fence).

Controls confirmation: the whole `class-fighter-rogue` folder ran green (53 of Run 2's 59 files) — #1258's maneuvers tiers, #1261's Parry pins (`executeActionManeuvers.parry.mn013`), #1270's MN-003 funnel pins (`combatSuperiorityGrantAttack.mn003`), the executeManeuver/executeAttackRider/executeActionManeuvers tiers, the query layer (TRIGGER_MATCHERS incl. `melee_weapon_attack_hit`), and the choice lanes all green. The AC-consumer controls (`contextBuilder-sync`/`contextBuilder-map` — the trio's readers) and the expiration-lane controls (`applyTurnStartEffects`/`clearExpirationEffects`/`clearAllExpirationEffects_additional` — the `bait_and_switch_clear` handlers) are green: the new clock rides the established handlers unchanged.

## 6. Follow-ons (charter-triaged at filing)

- **F1 — Lunging Attack reach-clause enforcement (owner short-list — hard gate 4, behavior not derivable from an existing ruling):** the +5-ft reach clause is GM-adjudicated today (book-true description; the app's melee gate is a positioned-map advisory that fires pre-rider). Full enforcement needs ONE of: (a) a one-shot reach stamp consumed by the melee-reach gate — the consumer legs live in `contextBuilder-map.js`/`damageRoll.js`/`rangeValidation.js` (all outside this fixpass's fence; the existing `meleeReachBonus` channel is feat-derived via `featRangeService.js`); or (b) a pre-roll maneuver-declaration lane — which does not exist in ANY ruleset (#1258 §3 / F4 sibling). Both are attack-pipeline builds, not maneuver-lane builds. The maneuver itself is fully functional (the damage clause is the book's mechanically modelable half and is built).
- **F2 — Evasive Footwork duration envelope (informational):** the app's clock is the holder's next turn start (the shortest observable automatic seam — census §2a); the book's boundary ("until you stop moving") is GM-observed. If the owner wants turn-scoped enforcement, the seam is a turn-end pass registration in `navigationHandlers.applyOutgoingTurnEndPasses` (a fixed service list — outside the fence, new service registration). Not dispatched without an owner ruling.
- **F3 — DiceRollResult AC-breakdown label (informational, pre-existing):** `DiceRollResult.jsx:425-429` labels the trio's bonus as "reaction" in the defender's AC breakdown — a generic-surface quirk the Bait-and-Switch legs ride identically; the new leg inherits it (the bonus is a movement-maneuver grant, not a reaction). Out-of-fence display copy; class-B census material for the component's owner lane.
- **F4 — #1258 F3 (`computeRallyExtraHp` silent fallback, `executeActionManeuvers.js:136-143`):** unchanged, still open (read-only lane here — the charter Class-A shape stands as filed).

## Fence compliance

- Edited files (all within the fence): `public/data/maneuvers.json` (the 2 data rows — cold-disk probed `000` first), `executeManeuver.js` + `executeActionManeuvers.js` (the two fenced executor files — the Evasive Footwork legs), `combatSuperiorityMovementManeuvers.test.js` + `combatSuperiorityHandlerManeuver-attack.test.js` (the fenced executors' test files), `dataLoader.test.js` (the data-surface test file — #1258's established home for the maneuvers.json pins; the "their test file(s)" clause for the data row). `targetEffectDefinitions.js` NOT touched (no te key needed — §3e). `classes.json` NOT touched (no row-face need).
- In-flight lanes (#1279 consumer lanes, #1277 spellCalc, #1276/#1278 RoE): untouched — `git status` shows their files modified by their sessions; my diff touches none of them.
- Campaign data: untouched. Git: read-only inspection only.