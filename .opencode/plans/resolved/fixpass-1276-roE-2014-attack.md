# fixpass #1276 — true 2014 Ray of Enfeeblement attack model (S247 FACE 1)

**Queue line:** S247 FACE 1 (test-maintain-bugs.md) — re-adjudicated + reopened under the
owner's 2026-12-23 ruling ["all book written rules must be honestly implemented and accurate
to those rules — build work is fine"]. Replaces the #1263 interim refusal floor.

**VERDICT: the 2014 attack model is BUILT and LANDED (in-fence). The #1263 validate-first
refusal on attack-face rows is RETIRED — a 5e RoE cast now EXECUTES the book structure:
ranged spell attack (rollD20 + spell-attack mod vs combat-summary AC, PP39 tri-state) → on a
hit, the book's effect stamps under a NEW te key `ray_of_enfeeble_half_damage` (registry
entry, the B1-3 same-spell-second-face precedent) + concentration + the {10,'combat'}
backstop + the book's end-of-turn CON-save record. NO cast save is stamped (the book grants
none). The 2024 CON-save lane is the unchanged control (byte-identical). The 5e data row is
book-true — NO data edit. 4 files touched (handler + test, registry + registry census).
Seven scoped control batches green (706 tests). Mutant-verified per face (5 mutants + 2
re-verified post-hoist).**

Method: BOOK-VERIFY-FIRST (multi-mirror, every source cited) → census at current bytes
(handler/gate/service/data/registry/consumer lanes all dumped pre-edit — no memory
adjudications) → build reusing the established machinery (warMagicSpellHandler handler-side
spell-attack shape, the 2024 face's te/meta/concentration/backstop seams, buildSaveDc) →
strongest-form pins → mutant-verify each face → scoped vitest (never the full suite).
Git read-only. No campaign data touched (test-campaign not needed — no server interaction;
public/data untouched).

## 1. Book verification — the EXACT 2014 structure (multi-source) + the 2024 contrast

### 2014 Ray of Enfeeblement (PHB p.269 / SRD 5.1) — governs the 5e row

**Sources (every one consulted; full-text verbatim where noted):**
- **dandwiki 5e SRD** (OGL 1.0a SRD mirror) — FULL TEXT verbatim.
- **dnd.plus** (Great Journey Arcanum, SRD 5.1/5.2 CC-BY-4.0 mirror) — FULL TEXT verbatim.
- **The app's own 5e data row** (`public/data/spells.json:8546`) — verbatim (already book-true).
- Snippet-confirmed (all identical wording): tabrpg.com · dnd.nessy.info ·
  lore.eldritch-foundry (World Anvil) · tabletopjoab.com · lumenvtt.com · thedungeonmasters.ca.

**Verbatim 2014 text (dandwiki SRD + dnd.plus + the app row, all three identical):**
> 2nd-level necromancy. Casting Time: 1 action. Range: 60 feet. Components: V, S.
> Duration: **Concentration, up to 1 minute.**
> "A black beam of enervating energy springs from your finger toward a creature within range.
> **Make a ranged spell attack against the target. On a hit, the target deals only half damage
> with weapon attacks that use Strength until the spell ends.**
> **At the end of each of the target's turns, it can make a Constitution saving throw against
> the spell. On a success, the spell ends.**"

**The EXACT 2014 structure (the S247 descriptor "end-of-turn CON save to end" is CONFIRMED
as the end-of-turn face, but is INCOMPLETE — the book ALSO grants the attack + the hit rider):**
| Face | Book truth |
|---|---|
| Cast resolution | **RANGED SPELL ATTACK** (d20 + spell-attack mod vs AC). **NO cast save.** |
| Hit effect | **Status rider — NO damage:** "the target deals only half damage with weapon attacks that use Strength until the spell ends." (NOT disadvantage, NOT −1d8, NOT a save.) |
| End-of-turn face | "At the end of each of the target's turns, **it can** make a Constitution saving throw against the spell. **On a success, the spell ends.**" — optional, target-driven, ends the spell. DC = the spell's save DC. |
| Duration | Concentration, up to 1 minute. |
| Misc | Level 2 Necromancy, 1 action, 60 ft, V/S, Warlock/Wizard. No upcast scaling (no higher_level on the row). |

### 2024 Ray of Enfeeblement (PHB 2024 p.311) — the contrast face (the 2024 row's model)

**Sources:** Roll20 2024 compendium (FULL TEXT verbatim) · kassoon.com 2024 spell list ·
getcritforge.com · D&D Beyond forums (2024 clarification thread) · the app's own 2024 row
(`public/data/2024/spells.json:10760`) verbatim.

> "The target must make a Constitution saving throw. On a successful save, the target has
> Disadvantage on the next attack roll it makes until the start of your next turn. On a failed
> save, the target has Disadvantage on Strength-based D20 Tests for the duration. During that
> time, it also subtracts 1d8 from all its damage rolls. The target repeats the save at the
> end of each of its turns, ending the spell on a success."

**2024 structure:** CON SAVE at cast (NO attack) → success = Disadvantage on next attack roll
until start of your next turn; fail = Disadvantage on Strength-based d20 tests + subtract 1d8
from ALL damage rolls; repeat save at end of each turn (ends on success).

### Data verdict — the 5e row is book-true, NO data edit

The 5e row (`public/data/spells.json:8543-8567`) at current bytes: description = 2014 verbatim ·
`attack_type: "ranged"` (book-correct, #1257 §1 KEPT-with-evidence by #1264) · NO `damage` ·
NO `dc` (no cast save) · `duration: "Up to 1 minute"` + `concentration: true` (the 5e file's
honest mixed-range shape — 142 "Up to" rows per #1264 §2; the `concentration` byte carries the
book's truth; the handler's backstop clock parses 'Up to 1 minute') · level 2 Necromancy,
Warlock/Wizard/Lore. **Every face book-true → the fence's data clause ("ONLY if
book-verification proves a data-face correction") is NOT triggered. `public/data/**` untouched.**

## 2. Census at current bytes — the refusal + the reusable machinery

### The #1263 refusal (the interim floor being replaced)

- **Gate:** `handleRayOfEnfeeblement` (`triggerSpells.js:317`, name-keyed, ruleset-blind) sits
  in the early service-name chain (`execution/index.js:469`, `swallow`) — routes BOTH rulesets'
  casts to the service → handler. (Gate is shared-lane code, out of fence — #1263 F3.)
- **Service:** `rayOfEnfeeblementService.js:4` forwards the disk row (`spell: spell`) +
  fabricates `saveDc` via the `|| 2` proficiency chain (#1263 F2, out of fence — carried below).
- **Handler (pre-fix):** `rayOfEnfeeblementHandler.js:43-54` — validate-first refusal on
  `spell?.attack_type` truthy (loud console.error + honest popup, zero writes). The 2024
  CON-save face (PHB'24 p.311) below it: cast-time CON-save prompt → fail = `ray_of_enfeeble_debuff`
  te (strCheckDisadvantage + rayOfEnfeebleDamageReduction) / success = `disadvantage_next_attack`.

### The reusable machinery (REUSED, never re-invented)

| Face | Existing machinery | Reused how |
|---|---|---|
| Spell-attack roll | `warMagicSpellHandler.js:543-576 resolveSpellAttackDamage` — the handler-side spell-attack precedent: `rollD20()` + `playerStats.spellAbilities?.toHit ?? 0` + combat-summary `?.ac ?? null`, PP39 tri-state (`d20 === 1 ? false : (targetAc != null ? ... : null)`, :555) | The verdict shape is copied verbatim into `resolveAttackVerdict` (complexity-budget hoist). The hub's `rollAttack` lane is UI-driven (`useLoggedDiceRoll.js:76`) and unreachable from the handler (the cast is swallowed by the service arm) — the handler-side precedent IS the machinery. |
| te write | The 2024 face's find/replace-or-push block (`rayOfEnfeeblementHandler.js:93-115`; the byte-twin `viciousMockeryHandler` notes it) + `writeTargetEffectsBucket` | Same shape, new key. |
| End-of-turn save record | The 2024 face's `activeConditionMeta` stamp (`:118-126`) + te `dc` | Same shape (dc + ability 'con'). |
| Concentration | The 2024 face's `addConcentration` + `storage.set` + `combat-summary-updated` (`:128-134`) | Same shape. |
| Backstop clock | `CONCENTRATION_BACKSTOP_AUTHORED_DURATION` ('Up to 1 minute') + `clauseDurationClock` → {rounds:10, until:'combat'} (G2 D1=B, owner duration law) | Same constant + parser (the 5e row's authored duration). |
| DC resolution | `buildSaveDc(auto, playerStats)` (`savePrompt.js:36`) — the fleet's DC machinery (validate-first, error-sentinel) | Reused for the book's end-of-turn save DC. |
| te registry | `targetEffectDefinitions.js` (the #820 golden-once registry; the GM EffectAdder + the generic-badge fallback `ConditionEffectBadges.jsx:782-804 buildGenericBadges` read it) | New entry added via the established pattern. |

### The consumer census (why a NEW te key, not the 2024 key)

`ray_of_enfeeble_debuff` is saturated with **2024 semantics across five name-keyed consumers**
(all out of fence):
1. `handlePlainDamage.js:81-87 rollRayOfEnfeebleReduction` — keys on `te.effect === 'ray_of_enfeeble_debuff'`
   (NAME-only, no flag check) → subtracts 1d8 from ALL damage the attacker rolls.
2. `MonsterCardModal.jsx:1883` — keys on the effect name → forces STR-check disadvantage on the
   monster card.
3. `ConditionEffectBadges.jsx:546` — the dedicated badge + repeat-save dispatch, hard-keyed.
4. `createRollConditionSaveHandler.js:290/:379` — the repeat-save success/failure lane, hard-keyed.
5. `useInitiativeEffects.js:23 CONCENTRATION_SOURCE_EFFECTS` — the initiative seam, spell-name + key.

**Reusing the 2024 key for the 2014 face would fabricate the 2024 riders (1d8-on-all-damage +
STR disadvantage) on a 2014 face — the exact wrong-ruleset defect #1263 refused.** So the 2014
face gets its OWN key `ray_of_enfeeble_half_damage` (the B1-3 `resistance_save_bonus`
same-spell-second-face precedent, `targetEffectDefinitions.js:1068-1085`): the 2024 key's
name-keyed consumers NEVER fire on it. The fold is map-lookup (`conditionEffects.js:838-866
applyTargetEffect`) — an unregistered/flag-less key folds NOTHING (inert by contract, :531), so
no fold-handler edit is needed (and none is in fence). The generic-badge fallback renders the
new key from its registry def (label/description/icon/cls, removable, click-inert — no fabricated
repeat-save affordance).

## 3. The implementation (in-fence)

### `rayOfEnfeeblementHandler.js`

- **Face dispatch** (`handle()`, :42): `spell?.attack_type` truthy → `handleAttackFace` (the 2014
  attack face); else → the 2024 CON-save lane (unchanged control). The #1263 refusal is REMOVED —
  every row shape this name-keyed handler can receive is buildable (attack face / save face), so
  no refusal leg remains. (A corrupt valueless `attack_type: ''` is falsy → the save face, whose
  `buildSaveDc` seam refuses a dc-less row loudly — the census names exactly two row faces,
  'ranged' / null, both covered; no unbuildable face exists to refuse.)
- **`handleAttackFace`** (:220-329):
  - `buildSaveDc` (the book's end-of-turn save DC) + `spellAbilities?.toHit ?? 0` + `rollD20()`.
  - `resolveAttackVerdict` (:214-218, complexity-budget hoist per the §45/BATCH-2 idiom): the
    combat-summary AC lookup + PP39 tri-state (natural 1 = definitive miss; nullish AC = null
    verdict — never a fabricated AC, never a hit claim on an unconfirmed roll).
  - Attack-roll log (`addEntry` type 'roll', rollType 'attack', the warMagic handler-side shape —
    rolls/total/bonus/isNatural20/isNatural1/targetName/targetAc/hit). NO `isCrit` (no damage face
    — a crit implies doubled damage that does not exist).
  - **Miss (hit === false) / null verdict (AC unknown):** honest popup (no effect), the roll row
    records the verdict. Null verdict = PP39 honest face (NOT a defect — no console.error).
  - **Hit:** te `ray_of_enfeeble_half_damage` (find/replace-or-push, `duration: 'concentration'`,
    `dc`, NO 2024 rider flags, NO fabricated slotLevel — RoE has no upcast scaling) +
    `activeConditionMeta` (dc + ability 'con', the book's end-of-turn save record) + concentration
    (+ storage.set + event) + the {10,'combat'} backstop on the new key + condition log + popup
    (book copy). **NO cast-save face:** no `createSaveListener`, no `storeSpellLastAttack` (a
    'spell-save' snapshot would fabricate a save this face does not have), no `addTargetResult`.

### `targetEffectDefinitions.js` — the registry entry (standing-rule scope)

`ray_of_enfeeble_half_damage` / label 'Ray of Enfeeblement (Half Damage)' (the '(Save Bonus)'
qualifier convention keeps the EffectAdder picker + golden-once census accessible names UNIQUE) /
fa-hand-fist / effect-disadvantage / Spells / fields ['source'] — inserted adjacent to the 2024
sibling (the B1-3 adjacency precedent), with the book-cite comment. The description is the book's
operational clause (no §-nomenclature, #616 register).

### `targetEffectDefinitions.test.js` — the golden-census row (the registry pattern's own friction)

The #820 golden-once mandate's documented friction: "Adding/removing an effect MUST update this
table (roster test fails otherwise)." One CENSUS row added (the golden bytes transcribed verbatim
from the live module). **FENCE NOTE for orchestrator ratification:** this test file is not
strictly "the handler's test file," but the census-row update IS the established registry pattern
the standing rule puts in scope ("adding it via the established registry pattern is in scope").

## 4. Pins + mutant evidence

### Pins (strongest form) — `rayOfEnfeeblementHandler.test.js`

The #1263 refusal suite is MIGRATED (not deleted-to-pass — the task mandates "replace the #1263
refusal with the real implementation"; the same `RAY_5E_FACE` input row now pins the new behavior):
- **FALSIFIER** — a hit casts the book face: the attack roll resolves (rollD20 called once) + the
  half-damage te stamps under the NEW key (NOT the 2024 key) + NO cast-save face (no prompt, no
  spell-save snapshot, no save record). NOT a refusal.
- **Hit — exact attack-roll log** (PP39 verdict, the warMagic shape).
- **Hit — exact te write** (half-damage key, NO 2024 riders via strict toEqual, no fabricated
  slotLevel, the book end-of-turn dc).
- **Hit — meta + concentration + persistence + {10,'combat'} backstop** on the new key.
- **Hit — exact condition log + popup** (book copy, the end-of-turn save named).
- **NO-FABRICATION** — the hit face stamps NO cast save: no prompt/snapshot/save-record, and the
  2024 cast bytes ("must make a CON save", "save-ray-of-enfeeblement") never appear.
- **Miss ×2** — natural 1 = definitive miss (PP39 auto-miss, AC-independent: 1+20 vs AC 15 would
  hit, the auto-miss rule wins) + plain miss (8 < 15): roll logged, ZERO effect writes.
- **Null verdict** — AC unknown (a player-row face): roll logs hit:null, NO effect, NO
  console.error (PP39 honest face, not a defect).
- **2024 control** — `RAY_2024_FACE` rides the full CON-save lane, byte-identical (buildSaveDc
  once + exact createSaveListener args).

Registry pins ride `targetEffectDefinitions.test.js` (the golden census + roster + copy guards —
the new entry's golden bytes are transcribed verbatim).

### Mutant evidence (each face falsified; all restored)

| # | Mutant | Result |
|---|---|---|
| 1 | Hit face: `if (hit !== true)` → `if (true)` (never apply the effect) | **5 failed** (falsifier + all 4 hit pins) \| 26 passed — miss/null/2024 stay green (guard-independent) |
| 2 | Auto-miss: drop `d20 === 1 ? false :` | **1 failed** (the natural-1 pin) \| 30 passed |
| 3 | AC fabrication: `?? null` → `?? 10` | **1 failed** (the null-verdict pin) \| 30 passed |
| 4 | Save fabrication: inject `createSaveListener(...)` into the attack face | **3 failed** (falsifier + no-fabrication + natural-1 miss) \| 28 passed |
| 5 | Dispatch: `if (spell?.attack_type)` → `if (false)` (attack row falls to the 2024 lane) | **9 failed** (all attack-face pins) \| 22 passed — the 2024 control stays green (dispatch-independent) |

**Post-hoist re-verification** (the verdict logic moved verbatim into `resolveAttackVerdict` for
the complexity-budget fix): mutant 2 (auto-miss) → 1 failed (natural-1 pin); mutant 3 (AC
fabrication) → 1 failed (null-verdict pin). Both restored. The refactor is behavior-preserving
(all 31 handler tests green pre- and post-hoist).

## 5. RAW vitest numbers (scoped — never the full suite)

**Edited files (2):**
```
 Test Files  2 passed (2)
      Tests  219 passed (219)
```
(rayOfEnfeeblementHandler.test.js 31 + targetEffectDefinitions.test.js 188.)

**Final comprehensive scoped control batch (18 files — every RoE-lane, registry-consuming,
badge/repeat-save/initiative, and spell-attack-family control):**
```
 Test Files  18 passed (18)
      Tests  706 passed (706)
   Duration  1.14s
```
Files: rayOfEnfeeblementHandler · targetEffectDefinitions · rayOfEnfeeblementService ·
concentrationBackstopDrainMatrix · earlyReturns-noDamage · spellCastService.noformula-utility ·
spells5eSrdAudit · earlyReturns-generic · viciousMockeryHandler · conditionEffectsCompute ·
tokenStatus · ConditionEffectBadges.spell-effects · createRollConditionSaveHandler ·
useInitiativeEffects.concentrationClearing · ConditionEffectBadges.repeatSaveGate ·
ConditionEffectBadges.dc-absent · warMagicSpellHandler · warMagicCantripHandler.

**Mutant runs** (handler file alone): see §4 — 5/1/1/3/9 failed respectively, all restored.

**ESLint:** `npx eslint` on all four edited files `--max-warnings 0` → **CLEAN (exit 0)** (after
the complexity-budget hoist cleared the one `handleAttackFace` complexity-18 warning).

**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → **OK (exit 0)** — 53 timer
sites, all benign UI categories (unchanged; this pass adds no timer surface — rollD20 is
synchronous).

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

The 2014 cast face is BUILT and honest. The remaining faces are CONSUMER lanes outside this
pass's fence (handler + test + registry only). None is a fabrication — each is a reported gap
with the te as the GM-facing record until the lane lands:

- **F1 — the half-damage consumer (the book's hit-effect ENFORCEMENT, CODE):** no existing te
  consumer implements "deals only half damage with weapon attacks that use Strength" (#1263 F1
  re-confirmed at current bytes). The natural home is `handlePlainDamage.js` (a
  `ray_of_enfeeble_half_damage` leg beside `rollRayOfEnfeebleReduction`: when the target deals
  damage with a Strength weapon attack, halve it — floor). Until it lands the te is the
  GM-facing record + registry-described badge. (The 2024 sibling's 1d8 leg is the precedent
  shape; the 2014 leg is a halving, gated on the Strength-weapon-attack discriminator.)
- **F2 — the end-of-turn save REMOVAL lane (CODE):** `createRollConditionSaveHandler.js`
  (SUCCESS_CLEANUPS :290 + the failure branch :379 + `handleEnfeeblementSuccess/Failure`) is
  hard-keyed to `ray_of_enfeeble_debuff`. Extend to `ray_of_enfeeble_half_damage` (same book
  semantics: success ends the spell). The badge lane (`ConditionEffectBadges.jsx:546` + a
  repeat-save dispatch for the new key) follows the same extension. NOTE: the failure-branch log
  text (:270 "(-1d8 damage rolls, Disadvantage on STR checks)") is 2024-specific — the 2014
  face's failure log must carry the 2014 rider copy. Until F2 lands, the GM ends the spell by
  badge-× removal, concentration break (the source+duration-keyed
  `clearCasterConcentrationTargetEffects` already covers this te), or the backstop clock.
- **F3 — the initiative seam (CODE):** `useInitiativeEffects.js CONCENTRATION_SOURCE_EFFECTS`
  needs a `['Ray of Enfeeblement', 'ray_of_enfeeble_half_damage']` row (the B1-3 Resistance
  precedent :26-31) so a new initiative roll clears the 2014 te (currently only the 2024 key is
  listed). The concentration-break purge already covers both (source+duration keyed).
- **F4 — #1263 F2 carried (CODE, out of fence):** `rayOfEnfeeblementService.js:4`
  `metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2)`
  — the `|| 2` proficiency fabrication + the whole chain fabricating a DC for rows with no save.
  Unchanged by this pass; validate-first per B5-13 if dispatched. (The 2014 face consumes the
  envelope's saveDc via `buildSaveDc` for the book's end-of-turn save — a real caster-derived DC
  in live casts.)
- **F5 — player-target AC face (CODE, report-only):** the handler-side attack resolves AC from
  the combat summary (monster rows carry `ac`; player rows do not — the warMagic precedent, with
  the character record as the player-AC source via `targetAcComputation.js`, a hub/UI-lane
  resolver). A player-targeted 5e RoE resolves a null verdict (honest, no effect — PP39). The
  canonical player-AC resolution + gate-level routing (a 5e attack cast reaching the hub's
  rollAttack lane) is #1263 F3 territory (shared lane, charter hard gate 5 if semantics change).
- **F6 — `effectDescriptions.js` badge tokens (CODE, display-only):** the token file carries
  'STR Disadv' / '-1d8 dmg' (the 2024 riders); a 2014-face token would be added when the badge
  lane follows (F2).

## 7. Fence audit (files touched — ALL in-fence)

| file | what |
|---|---|
| `src/services/automation/handlers/spells/rayOfEnfeeblementHandler.js` | face dispatch (#1263 refusal REMOVED) + `handleAttackFace` + `resolveAttackVerdict` hoist + the rollD20 import |
| `src/services/automation/handlers/spells/rayOfEnfeeblementHandler.test.js` | header docblock + diceRoller mock/import + the #1263 refusal suite MIGRATED to the attack-face pin suite (falsifier + hit/miss/null/no-fabrication + 2024 control) |
| `src/services/combat/conditions/targetEffectDefinitions.js` | the `ray_of_enfeeble_half_damage` registry entry (standing-rule scope — the established registry pattern) |
| `targetEffectDefinitions.test.js` | the golden-census row (the #820 mandate's documented friction — flagged for orchestrator ratification, §3) |

**NO data file edited** (the 5e row is book-true — §1). **NO consumer file edited** (all
consumer-face findings are REPORTS: F1-F6). **IN-FLIGHT LANES UNTOUCHED:** #1273 (dominate /
rider lanes — `dominateHandler.js` etc. in the working tree are theirs), #1275
(`useActionSpellMetamagic.js` is theirs), #1274 (`spellCalc.js` LANDED, disjoint). The other
working-tree hunks (git status) are concurrent/prior fixpass lanes — attributed per the #1264 §2
discipline, NOT charged to this pass; every edit call in this pass targeted exactly the four
files above. Git read-only (no commit/checkout/stash). Campaign data: test-campaign only (none
needed — no server interaction; `public/data/**` untouched, so no cold-disk probe required).