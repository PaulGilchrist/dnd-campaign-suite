# fixpass #1258 — S226: 5e maneuvers.json data gap census + bounded fix

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S226 [#1255 F2] · **Method:** census-first with the #1035 F1 valve, book-verify-first, verify-at-current-bytes, leaf executor (no subagents)

## VERDICT (valve outcome)

**VALVE (a) — CLEAN DATA FIX, PARTIAL SET: `public/data/maneuvers.json` authored with the 13 of the 16 maneuvers of the 2014 Battle Master set whose mechanics the lane executes rules-faithfully today. The remaining 3 (Evasive Footwork, Lunging Attack, Parry) require executor code work → STOP+REPORT as follow-ons (not authored — authoring them with the 2024 vocabulary would be mechanically false data; authoring new effect tokens would produce rows the executor loudly refuses).**

The 5e lane's consumption path is fully rules-aware and already wired end-to-end — the ONLY missing piece was the data file. Zero maneuver-lane code edited (the fence's read-only law held).

## 1. Consumption census (the three census questions, at current bytes)

### Q1 — Does the 5e lane consume maneuvers.json? **YES — all four lanes, rules-aware.**

| Lane | Site | Rules-awareness |
|---|---|---|
| Special-action selection modal | `dispatchers.js:60` (`showCombatSuperioritySelection` → `loadManeuvers(playerStats.rules || '2024')`), `:150` (`handleMultiManeuverSelection` — selection validation filters against the loaded names) | `playerStats.rules` |
| Rules synthesis | `src/services/rules/core/maneuvers.js:16` (`processManeuvers` → `loadManeuvers(playerStats.rules || '2024')`), called UNCONDITIONALLY from `rules.js:556` — shared by BOTH rulesets (`rulesFactory.getPlayerStats` delegates to the unified `rules.getPlayerStats`; `rulesFactory.js:39`) | `playerStats.rules` |
| Query layer | `combatSuperiorityQueries.js:7-14` (`getManeuversForRules(rules)`), `:160`/`:211` (`playerStats.rules || '2024'`), cache keyed by rules (`:17`, `:94`) | `playerStats.rules` |
| Executor | `combatSuperiorityUtils.js:143-146` (`findManeuver(name, rules)` → `loadManeuvers(rules || '2024')`), consumed by every runner: `executeManeuver.js:105`, `executeActionManeuvers.js:251`/`:966`, `executeAttackRider.js` (via `findManeuver`) | `playerStats.rules` |
| Routing | `dataLoader.js:520` → `getDataPath('maneuvers', '5e')` → `/data/maneuvers.json` (`dataLoader.js:56-61`) | version-keyed path |

Test evidence the 5e routing reaches the loader: `combatSuperiorityHandler.test.js:500-511` ("loads maneuvers for 5e ruleset" — pins `loadManeuvers` called with `'5e'` for a `rules: '5e'` character; mock-based, disk-independent).

### Q2 — Does the 5e Battle Master row reference maneuvers? **YES.**

- `public/data/classes.json:6013` — the level-3 Combat Superiority feature `details` HTML carries the FULL 2014 maneuver list (16 maneuvers, names + full book texts verbatim — book-verified below).
- `classes.json:6016-6033` — the `combat_superiority` automation block: `dieExpression: 'superiority_die'`, `uses_max: 4`, `recharge: 'short_rest'` (book: four d8 superiority dice, recharge on short/long rest ✓), `maxOptions: 3` + `maxOptionsScaling: {7:2, 10:2, 15:2}` → 3/5/7/9 known maneuvers (book: "You learn three maneuvers… two additional maneuvers… at 7th, 10th, and 15th level" ✓).
- `classes.json:6015` — maneuver save DC "8 + proficiency bonus + Strength or Dexterity modifier (your choice)" = the 2014 book formula ✓; matches the automation block's `saveAbility: ["STR","DEX"]` + `saveDc: "ability"`.
- NO structured `maneuvers` key on the row — known maneuvers are the runtime selection key `BattleMasterManeuvers_selection` (`combatSuperiorityUtils.js:40-43`), chosen in the modal and validated against maneuvers.json names (`dispatchers.js:150-154`). The row-face reference is the details HTML + the automation block; both exist. **No classes.json row-face authoring need was proven → the row was NOT touched** (fence clause honored).
- Die ladder parity: `getSuperiorityDieSize` (`automationExpressions.js:57-68`) is the shared d8→d10@10→d12@18 ladder (classes.json:6066/:6098 rows: "turn into d10s" @10, "d12s" @18 ✓); `computeSuperiorityDiceMax` (`trackedResources.js:242-247`) reads `major?.name || subclass?.name === 'Battle Master'` — handles BOTH rulesets (5e = `subclass`).

### Q3 — Are 5e maneuvers functional today? **NO — total data gap.**

`/data/maneuvers.json` absent (ls-verified) → `loadManeuvers('5e')` → 404 → silent `[]` (the non-ok arm falls through, `dataLoader.js:522-530`) → every lane honest-refuses:
- Selection modal: "No maneuver data available." popup (`dispatchers.js:62-71`).
- Selection validation: every pick filtered against the empty name list → "No valid maneuvers selected." (`dispatchers.js:156-158`).
- Synthesis: `processManeuvers` can never receive a non-empty selection (circular: no data → no selection → `knownNames.length === 0` → return, `maneuvers.js:14`).
- Executors: `findManeuver` → null → not-found popup (`combatSuperiorityUtils.js:143-146` + `buildManeuverNotFoundPopup`).
- Pinned at current bytes: `dataLoader.test.js:185-192` (the `existsOnDisk === false` pin — migrated by this fixpass) + the census comment at `combatSuperiorityUtils.js:209-210` (code file — read-only fence; stale-comment follow-on F3 below).
- Campaign-data migration: NONE needed — a 5e selection could never be non-empty (validation against the empty list always stored `[]`), so no stored `BattleMasterManeuvers_selection` value references a now-existing row differently.

## 2. Book verification [cites]

**The 2014 PHB Battle Master set is exactly 16 maneuvers** (Ambush / Bait and Switch / Commanding Presence / Tactical Assessment are 2024 additions — the 2024 file's 20 rows = the 16 + those 4). Sources fetched 2026-12-23:

- **archive.org full-text 2014 PHB** (the #1255 mirror): `https://archive.org/stream/dungeon-masters-guide/Player%27s%20Handbook_djvu.txt` — the Maneuvers section ("The maneuvers are presented in alphabetical order") carries all 16 texts; they match `classes.json:6013` verbatim (the classes.json HTML IS the 2014 list, book-true). Downloaded to a throwaway workspace file, grepped, deleted (no repo residue).
- **Feinting Attack cross-check** (the archive.org OCR drops "this turn"): four independent mirrors carry "…advantage on your next attack roll against that creature **this turn**. If that attack hits…" — reddit r/dndtopics/1evqpu2, myths-n-monsters.fandom.com/wiki/Feinting_Attack, rpg.stackexchange.com/questions/131964, thenerdd.com — the classes.json text ("this turn") is book-true; the OCR mirror is the outlier.
- **Precision Attack 2014** — verified by #1255 (§1 of fixpass-1255): "When you make a weapon attack roll against a creature, you can expend one superiority die to add it to the roll. You can use this maneuver before or after making the attack roll, but before any effects of the attack are applied." + archive.org mirror re-confirmed here (PHB text:13235-13239).
- **Mechanic divergences 2014 vs 2024 (the authoring-decision drivers), all mirror-verified:**
  - Evasive Footwork 2014: "When you move… adding the number rolled to your AC **until you stop moving**" (no action, no target, no Disengage) ≠ 2024 bonus-action Disengage + AC-until-next-turn.
  - Lunging Attack 2014: "**increase your reach for that attack by 5 feet**" ≠ 2024 bonus-action Dash + straight-line damage.
  - Parry 2014: "+ your **Dexterity** modifier" (DEX only) ≠ 2024 "Strength or Dexterity modifier (your choice)".
  - Rally 2014: "die roll + your **Charisma modifier**", NO range ≠ 2024 "die + half your Fighter level", 30 ft.
  - Commander's Strike 2014: "forgo one of your attacks and use a bonus action" = 2024 "replace one of your attacks" (same mechanic, different wording).
  - Precision Attack 2014: "before or after making the attack roll" ≠ 2024 miss-only.

## 3. Valve outcome [the #1035 F1 valve, applied]

Branch (a) condition TRUE: the 5e lane consumes maneuvers.json by rules-aware path (census Q1) and only the 5e DATA was missing (Q3). → **author the 5e rows under the standing owner data-authorization** [cold-disk: `curl --max-time 2` probe of :80 returned `000` — server DOWN, cold-disk confirmed; markers-only per the 2024 row shape; JSON-validity verified].

**Scope discipline (#4) — 13 of 16 authored, 3 STOP+REPORTed.** The census proves the lane consumes the 13 rules-faithfully (every effect token has a live executor — they are the 2024 siblings' effects; every trigger has both a `TRIGGER_MATCHERS` entry (`combatSuperiorityQueries.js:47-58`) and a modal `TRIGGER_PREDICATES` entry (`CombatSuperiorityModal.jsx:49-57`); every hint exists (`TRIGGER_HINTS:25-32`)). The 3 divergent-mechanic maneuvers are beyond the consumed reach:

| Maneuver (2014) | Book mechanic | Why NOT authored (code work — STOP+REPORT) |
|---|---|---|
| **Evasive Footwork** | AC bonus while moving, until you stop moving | No effect token, no movement-trigger lane, no AC-until-stop executor. The 2024 `ac_bonus_disengage` (BONUS_EFFECT_APPLIERS, `executeActionManeuvers.js:178-218`) is a DIFFERENT mechanic (bonus action + Disengage + AC-until-next-turn). Authoring it under the 2024 vocabulary = mechanically false data (book violation); a new token = a row the executor loudly refuses (dead row). Needs: new trigger + effect + executor leg. |
| **Lunging Attack** | +5 ft reach on that melee attack | No reach-extension lane exists anywhere in the maneuver vocabulary. The 2024 `dash_and_damage` (:244-247) is a DIFFERENT mechanic. Needs: a reach-modifier mechanic. |
| **Parry** | die + DEX modifier (DEX only) | The executor HARDCODES `Math.max(strMod, dexMod)` (`applyManeuverDamageReduction`, `executeActionManeuvers.js:888-894`) and IGNORES the row's `modifierAbility` — its sole consumer is the synthesis passthrough (`maneuvers.js:65`). A DEX-only row would still compute max(STR,DEX): a STR-16/DEX-10 fighter would get +3 the book does not grant — a rules violation shipped as data. Needs: the executor to honor `modifierAbility`. |

**Precision Attack modeling note (the S226/#1255-F2 centerpiece — authored):** the row carries the 2014 book text VERBATIM ("before or after making the attack roll…") with the established miss-conversion channel (`trigger: 'attack_roll_miss'`, `effect: 'attack_roll_bonus'` — the MN-014 routing, pinned "offered on MISS only, never on hits" by `combatSuperiorityQueries.mn014.test.js`). Rationale: the miss→hit conversion is the ONLY mechanically meaningful use of the 2014 maneuver in this app's architecture — a pre-roll declaration lane does not exist for ANY ruleset (the manual modal re-resolves from `lastAttackRoll`, `useCombatSuperiorityModal.js:135-174`, i.e. post-roll), and post-roll use ON A HIT is inert (the 5e attack-roll total changes no outcome once hit/miss is decided). The description stays book-true; the trigger is the app's functional channel. If the orchestrator rules this a semantics question, the row is a one-line deletion (no other row depends on it).

## 4. Authoring diff [valve (a)]

### 4a. `public/data/maneuvers.json` — NEW FILE, 13 rows, alphabetical (the 2014 book's own order)

Shape: markers-only mirror of the 2024 sibling rows (same key sets/order per maneuver; 2024 file = the shape template). Descriptions = the 2014 book texts verbatim (archive.org mirror ⇄ `classes.json:6013` cross-verified). The 13: Commander's Strike, Disarming Attack, Distracting Strike, Feinting Attack, Goading Attack, Maneuvering Attack, Menacing Attack, Precision Attack, Pushing Attack, Rally, Riposte, Sweeping Attack, Trip Attack.

Per-row authoring decisions (beyond the verbatim descriptions):
- **Commander's Strike** — `grant_attack`/`replace_attack`/`range: "30_ft"`: the lane consumes range for grant_attack (`maneuvers.js:95` defaults `'30_ft'`); the 2024 row's 30_ft is the app's canonical modeling — mirrored (behavior identical whether authored or defaulted).
- **Rally** — `extraHpExpression: "CHA modifier"` (the 2014 book formula): the token RESOLVES — `[/CHA modifier/gi, v.charisma]` exists (`automationExpressions.js:372`), `computeRallyExtraHp` evaluates it via `evaluateAutoExpression` (`executeActionManeuvers.js:135-142`). **`range` OMITTED**: the 2014 book grants NO range for Rally ("choose a friendly creature who can see or hear you") and the field is inert in the temp_hp lane (the rallyChoice ally list range-filters nothing — `gateRallyAllies:109-133`); authoring 30_ft would add a restriction the book does not grant. Negative-CHA edge: `setTempHp` clamps honestly (`Math.max(0, …)`, `tempHpService.js:14`) — existing lane behavior, no data change warranted.
- **Sweeping Attack** — `range: "5 ft"` (book-true: "within 5 feet of the original target and within your reach"; the executor hardcodes `isWithinRange(…, 5)` at `combatSuperiorityUtils.js:480` regardless). The 2024 row's `"8 ft"` is a 2024-file quirk — NOT mirrored (book-true wins for the new file; the 2024 quirk is follow-on F5, outside this fence).
- **Pushing Attack** — `value: 15` (book: "push the target up to 15 feet away"), `sizeLimit: "large_or_smaller"` — mirrors the 2024 row (both push rows now author a valid distance; the #1229 push-branch guard stays corrupt-only).
- **conditionInflicted values** mirror the 2024 rows verbatim (`disarmed`/`goaded` lowercase, `Frightened`/`Prone` capitalized) — the description builders consume them as-is (`combatSuperiorityUtils.js:248-260`).
- JSON-validity: `JSON.parse` clean; 13 rows; every row carries name/description/actionType/dieExpression (node-checked).

### 4b. `src/services/ui/dataLoader.test.js` — gap-pin migration (no-legacy law: fixtures pinning the removed state migrate with it)

1. ROUTE_TABLE: added `['loadManeuvers("5e")', () => loadManeuvers('5e'), '/data/maneuvers.json']` beside the 2024 row — the table's law is "every routed filename is disk-existence-proven"; both maneuver routes are now proven end-to-end with real bytes.
2. The `existsOnDisk('/data/maneuvers.json') === false` pin block (:185-192, "the default '5e' route 404s… resolves [] WITHOUT caching") — rewritten to the post-migration truth: the route exists on disk, `loadManeuvers()` returns the real file bytes, caches them (one fetch for two calls), no new console.error. The test title's "a failed fetch is never cached" clause no longer applies to this test's maneuvers leg (the 404 lane is gone from production); the general failure laws stay pinned by the `failure arms` block (:273+, loadClassData 500/reject + backgrounds). The unknown-version-guard leg is UNCHANGED (loud refusal, zero fetches).

### 4c. `src/services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.test.js` — comment-only stale-census fix

The #1229 census comment ("…the 5e lane ships no maneuvers.json — so the tail was corrupt-only") was made FALSE by this migration. Comment-only replacement: both rulesets' Pushing Attack rows now author `value: 15`; the guard's corrupt-only characterization HOLDS (assertions untouched — the file's tests passed in the scoped run). NOTE: the file's working-tree diff also carries the #1229 fixpass's pre-existing uncommitted block (+90 lines total); my contribution is the 4-line census-comment replacement INSIDE that block. No assertion, import, or fixture touched.

### 4d. NOT touched (fence)

- `public/data/classes.json` — the 5e Battle Master row needed NO row-face authoring (census Q2: the details HTML + automation block already carry the maneuver reference). The working tree's `M public/data/classes.json` is another session's in-flight work — NOT mine.
- All maneuver-lane code (read-only per fence): `dispatchers.js`, `combatSuperiorityQueries.js`, `combatSuperiorityUtils.js`, `executeManeuver.js`, `executeAttackRider.js`, `executeActionManeuvers.js`, `rules/core/maneuvers.js`, `dataLoader.js`, `CombatSuperiorityModal.jsx`, `useCombatSuperiorityModal.js`, `useLoggedDiceRollAttack.js` — read for census, never edited.
- In-flight lanes: damageRollback.js / animalFriendship / dominate (#1256) and the spell data rows (#1257) — not read-modified, never touched.
- Campaign data: none (no migration needed — §1 Q3).
- Git: read-only inspection only.

## 5. RAW vitest numbers

Scoped runs at current bytes (2026-12-23):

```
# Run 1 — the migrated pin:
npx vitest run src/services/ui/dataLoader.test.js
 Test Files  1 passed (1)
      Tests  42 passed (42)
   Duration  449ms

# Run 2 — maneuvers family core + ALL #1255 census pins (controls):
npx vitest run \
  src/services/rules/core/maneuvers.test.js \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.test.js \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityHandlerNonManeuver.test.js \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.test.js \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityQueries.mn014.test.js \
  src/components/char-sheet/useAttackDamageResolution.missManeuver.test.js \
  src/components/char-sheet/DiceRollResult.missManeuver.test.jsx \
  src/hooks/combat/useCombatSuperiorityModal.precision-attack.test.js \
  src/services/combat/steps/attackRollRiders.test.js \
  src/components/char-sheet/useAttackDamageResolution.mn014.test.js \
  src/hooks/combat/useLoggedDiceRollAttack.test.js \
  src/components/char-sheet/useAttackDamageResolution.maneuvers.test.js
 Test Files  12 passed (12)
      Tests  188 passed (188)
   Duration  966ms

# Run 3 — the rest of the maneuvers lane family (modal + executor tiers; #1255's
# precision-attack pin excluded — already in Run 2; unrelated rogue/monk/warlock
# handlers in the same folder excluded — not the maneuvers family):
[32 CombatSuperiorityModal*/combatSuperiority*/commandingPresence/
 executeActionManeuvers*/executeAttackRider*/executeManeuver*/validateSizeLimit test files]
 Test Files  32 passed (32)
      Tests  393 passed (393)
   Duration  1.93s
```

**45 files / 623 tests / 0 failures across the three scoped runs.** ESLint on both edited JS files: **CLEAN** (zero warnings). Full suite NOT run (scoped discipline — the task's fence).

Controls confirmation: all eight #1255 lane-census pins are in Run 2 and green (missManeuver ×2, precision-attack modal, attackRollRiders, mn014 ×2, useLoggedDiceRollAttack, maneuvers) — the 2024 Precision Attack lane is untouched by this data-only change, as designed.

## 6. Follow-ons (charter-triaged at filing)

- **F1 — 3 maneuvers await executor code work (STOP+REPORT per the valve; owner short-list as code work, NOT auto-dispatch data):** Evasive Footwork (2014 AC-while-moving: new movement trigger + effect + executor), Lunging Attack (2014 reach-extension: new mechanic), Parry (2014 DEX-only: `applyManeuverDamageReduction` must honor the row's `modifierAbility` instead of the hardcoded max(STR,DEX) — `executeActionManeuvers.js:888-894`). Until they land, a 5e Battle Master's selection modal offers 13 of the book's 16 — an honest, visible gap (the 3 are absent, never broken). Charter note: these are code-work items (hard gate 4 — behavior not derivable from an existing ruling); the 2014 texts are book-verified and ready in §3's table for whoever dispatches them.
- **F2 — stale census comment in READ-ONLY code:** `combatSuperiorityUtils.js:209-210` still claims "the 5e lane ships no maneuvers.json (findManeuver → null → not-found popup), so the branch is 2024-only" — FALSE post-migration (the push branch is now reachable from both rulesets; both rows author value 15, so the guard's corrupt-only characterization still holds). Comment-only fix, outside this fixpass's fence — dispatch to the file's owner lane.
- **F3 — `computeRallyExtraHp` silent-fallback observation (charter Class A shape, code read-only here):** `executeActionManeuvers.js:135-142` — a maneuver row with NO `extraHpExpression`, or one that resolves to a non-number, silently falls back to `Math.floor(level/2)` (the 2024 Rally model) with no log. Pre-migration this was 2024-only-reachable; the 5e Rally row authors `"CHA modifier"` so the healthy path is expression-driven, but a CORRUPT 5e row would still silently receive the 2024-model value. Class A (silent value-fabricating fallback) — validate-first + loud refusal + honest fallback-free path is the charter shape; code fence held, recorded for dispatch.
- **F4 — Precision Attack 2014 "before or after" modeling (informational):** the authored row uses the established miss-conversion channel with the book-verbatim description (§3 modeling note). The pre-roll declaration use is unmodelable in the app architecture (no pre-roll maneuver lane exists for ANY ruleset) and post-hit-roll use is inert. If the orchestrator wants a pre-roll declaration lane, that is feature-scale → owner.
- **F5 — 2024 Sweeping Attack `range: "8 ft"` quirk (informational, 2024 file — outside this fence):** the 2024 row authors `"8 ft"` while both books say "within 5 feet of the original target and within your reach" and the executor hardcodes 5 (`combatSuperiorityUtils.js:480`). Inert field (nothing consumes the attack_rider range), but suspicious vs. the book. Class B census material for the 2024 file's owner lane — NOT fixed here (2024 file is outside the fence; the 5e row authors the book-true "5 ft").
- **F6 — manifest (informational):** `docs/automations-manifest.json` MN-014 carries Precision Attack as a maneuver-type automation; the manifest is ruleset-agnostic documentation — no update required by this data fix, noted for completeness.

## Fence compliance

- Edited files: `public/data/maneuvers.json` (NEW — the 5e rows, under the valve verdict + cold-disk probe), `src/services/ui/dataLoader.test.js` (gap-pin migration), `src/services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.test.js` (comment-only stale-census fix inside the #1229 block). All three are within the fence ("public/data/maneuvers.json [the 5e rows] + their test files"); the classes.json row-face clause was NOT triggered (census proved no row-face need).
- Maneuver-lane code: READ-ONLY — zero edits (the valve's code-work branch produced STOP+REPORT follow-ons, not edits).
- In-flight lanes (#1256 damageRollback/animalFriendship/dominate, #1257 spell rows): untouched.
- Campaign data: untouched (test-campaign only rule never engaged — no campaign writes at all).
- Cold-disk: :80 probed (`curl --max-time 2` → `000`, server down) BEFORE the data write.
- Git: read-only inspection only (status/diff).