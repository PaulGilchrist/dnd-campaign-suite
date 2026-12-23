# fixpass #1279 — Ray of Enfeeblement 2014 rider CONSUMER lanes (queue line S251)

**Queue line:** S251 (test-maintain-bugs.md) — #1276's landed 2014 attack model under the
owner's 2026-12-23 ruling ["all book written rules must be honestly implemented and accurate
to those rules"]. #1276 built the attack face + stamped the te `ray_of_enfeeble_half_damage`,
but the rider's CONSUMER lanes were unbuilt: the half-damage was STAMPED but NOT applied, and
the end-of-turn save did NOT end the spell. This pass finishes the book rule across the four
consumer faces. **Fixpass #1279.**

**VERDICT: all four consumer faces BUILT and LANDED (in-fence). The 2014 half-damage rider is
now ENFORCED (halve, floor, on a resolved Strength weapon attack), the end-of-turn CON save now
ENDS the spell on success (both faces share the book's end-of-turn semantics, per-face rider
copy), a new initiative roll clears the 2014 te, and the 2014 face renders its own badge with a
live repeat-save dispatch + registry token. The 2024 face is the unchanged control (byte-identical
audit copy, untouched 1d8 leg, untouched badge). 5 source files + 5 test files touched (all in
fence). 11 mutants falsified across the four faces (all restored). Scoped vitest green; ESLint
clean (zero warnings); no-timers guard OK.**

Method: VERIFY-FIRST at current bytes (every consumer face + the #1276 landed handler/registry +
the 2024 siblings + the data census dumped pre-edit — no memory adjudications) → build reusing
the established machinery (#1276's te key, the 2024 sibling's leg/badge/save shapes, the B1-3
same-spell-second-face precedent, the #968 dc-absent gate, the Sentinel OA lastAttack read) →
strongest-form pins → mutant-verify each face → scoped vitest (never the full suite). Git
read-only. No campaign data touched (no server interaction; `public/data/**` untouched — the 5e
row is book-true per #1276 §1).

## 0. Book verification (cited from #1276 — the mirrors it already verified)

The 2014 rider text is #1276's verified book truth (PHB p.269 / SRD 5.1; dandwiki + dnd.plus +
the app's own 5e row `public/data/spells.json:8546`, all three verbatim-identical):

> "Make a ranged spell attack against the target. On a hit, **the target deals only half damage
> with weapon attacks that use Strength until the spell ends.** At the end of each of the
> target's turns, it can make a Constitution saving throw against the spell. **On a success, the
> spell ends.**"

This governs each face below. The 2024 contrast (PHB'24 p.311: Str-test disadvantage + −1d8 to
all damage rolls) is the unchanged control — its rider copy must NEVER leak onto the 2014 face
(#1276 F2 flagged the old `:270` failure note as 2024-specific).

## 1. Census at current bytes (pre-edit)

- **#1276 landed (controls — read, not regressed):** `rayOfEnfeeblementHandler.js` face dispatch
  (`attack_type` truthy → `handleAttackFace`) stamps te `ray_of_enfeeble_half_damage` + the
  `{dc, ability:'con'}` end-of-turn-save meta + concentration + the `{10,'combat'}` backstop.
  Registry entry `targetEffectDefinitions.js:1109` (label 'Ray of Enfeeblement (Half Damage)',
  fields `['source']`, flag-less — no 2024 rider flags).
- **The five 2024-name-keyed consumers (all hard-keyed to `ray_of_enfeeble_debuff`, all needed
  a 2014 sibling/extension):** `handlePlainDamage.js:81 rollRayOfEnfeebleReduction` (1d8-on-all-
  damage), `createRollConditionSaveHandler.js:290/:379` (repeat-save success/failure),
  `useInitiativeEffects.js:23 CONCENTRATION_SOURCE_EFFECTS`, `ConditionEffectBadges.jsx:546`
  (badge + repeat-save dispatch), `effectDescriptions.js` (the 'STR Disadv'/'-1d8 dmg' tokens).
- **The reusable machinery:** the 2024 sibling's leg shape (`rollRayOfEnfeebleReduction` — same
  te read, same seam), the B1-3 `resistance_save_bonus` same-spell-second-face precedent (a
  second ruleset face gets its OWN key + its OWN CONCENTRATION_SOURCE_EFFECTS row), the #968
  `resolveTeSaveDc` dc-absent gate (the save-reroll badge family), the Sentinel OA gate's
  campaign-`lastAttack` read (the resolved-attack identity the halving gate reuses), and the
  `handleNpcSaveDamage.js:56` spell-origin trio (`isSpellDamage`/`isCantrip`/`autoDamageSchool`).
- **Data census (the Strength-weapon-attack discriminator's honest limit):** `monsters.json` —
  636 monsters, ZERO per-row ability fields beyond the two Duergar `strength_based` flags (the
  MA-0655 Enlarge rider's discriminator). The damage context carries NO ability discriminator
  (the attack lane's weapon/ability knowledge is upstream — `MonsterCardModal` buildAttackRoll-
  Options / `useAttackDamageResolution` minimalCtx — out of this fence). So the seam's honest
  Strength-weapon-attack reading is the book's own: melee weapon attack → Strength (PHB Making an
  Attack), ranged → Dexterity, spell attack → not a weapon attack.

## 2. The implementation (in-fence)

### F1 — the half-damage consumer (`handlePlainDamage.js`)

`rayOfEnfeebleHalfDamageApplies(attacker, lastAttack, context)` beside `rollRayOfEnfeebleReduction`
(the 2024 sibling's precedent shape — same te read, same seam). Halves `adjustedTotal` (FLOOR)
BEFORE the die reductions in `applyDamageForTarget`; the 2024/Weakening/Resistance legs then
subtract as before (a mixed-campaign creature carrying both faces composes halve-then-subtract —
pinned). Gated on the book's Strength-weapon-attack discriminator:

1. **te present:** attacker carries `ray_of_enfeeble_half_damage` (the 2024 key NEVER fires this
   leg and vice versa — distinct keys, no cross-contamination).
2. **identity:** the campaign `lastAttack` (the resolved attack that preceded this damage — the
   Sentinel OA gate's read, already in `applyDamageForTarget` scope) names this attacker AND hit.
   A damage event with no resolved attack from this attacker (a fixed-damage chip, a spell cast)
   never matches.
3. **melee:** `lastAttack.weaponType === 'melee'` — the book's ability discriminator (ranged
   weapon attacks use Dexterity, PHB Making an Attack). A ranged press never halves.
4. **not spell-origin:** the damage context carries no spell stamp (the `handleNpcSaveDamage.js:56`
   trio). Spell attacks are not weapon attacks.

NO disclosure fields stamped: the halving rolls no die (the row's `rayOfEnfeebleReduction`/
`rayOfEnfeebleRoll` stay at their honest no-reduction baseline — no fabricated d8 claim, #628
canon: the row claims exactly what applied). The halving is visible as `total` (rolled) vs
`finalDamage` (applied).

### F2 — the end-of-turn save REMOVAL lane (`createRollConditionSaveHandler.js`)

`ENFEEBLEMMENT_FACES` — a per-face copy table (conditionLabel / successTail / failureTail) keyed
by te. `handleEnfeeblementSuccess` + `handleEnfeeblementFailure` are now FACE-AWARE: they read the
dispatched key from `condition.key`, look up the face, and remove/keep THAT te. SUCCESS_CLEANUPS
`:290` + the failure branch `:379` extended from `ray_of_enfeeble_debuff` to BOTH keys. Success
ends the spell (same book semantics both faces — the caster's `Ray of Enfeeblement` concentration
breaks). **The 2014 failure log carries the 2014 rider copy** ("the target deals only half damage
with weapon attacks that use Strength"), NEVER the 2024 "-1d8 / Disadvantage on STR checks" text
(#1276 F2's flagged leak). The 2024 face's audit copy is byte-identical (the table's 2024 row
reproduces the original strings verbatim). The te key IS the face: the badge lane dispatches the
key of the te that stands, so the dispatched key and the stored te can never diverge.

### F3 — the initiative seam (`useInitiativeEffects.js`)

`CONCENTRATION_SOURCE_EFFECTS` gains `['Ray of Enfeeblement', 'ray_of_enfeeble_half_damage']`
(the B1-3 Resistance precedent — the SAME spell name concentrates, so both RoE rows match
together; each is a source+effect-keyed no-op for the other ruleset's bucket). A new initiative
roll now clears the 2014 te (previously only the 2024 key was listed — the 2014 te would
orphan-badge past the seam).

### F6 — the badge token + badge face (`effectDescriptions.js` + `ConditionEffectBadges.jsx`)

- `effectDescriptions.js`: the 2014-face token `'Enfeeblement (Half Damage)'` (the half-damage
  rider copy), sibling of the two 2024 RoE tokens.
- `ConditionEffectBadges.jsx`: `buildEnfeebleHalfDamageBadge` (the sibling of `buildEnfeebleBadge`
  — same repeat-save dispatch shape, 2014 rider copy, label carries the `(Half Damage)` qualifier
  so it is dedupe-safe beside the 2024 sibling's 'Enfeeblement'). BADGE_SPECS gains a find-only
  spec adjacent to the 2024 sibling (the B1-3 adjacency precedent) — NO compute guard (the 2014 te
  is flag-less by design, #1276, so there is no folded effect to guard on). The dc-less face rides
  the #968 `resolveTeSaveDc` gate (loud builder+key error, no DC claim, no reroll offer).

## 3. Pins + mutant evidence

### Pins (strongest form) — added/extended per face

- **F1** (`handlePlainDamage.test.js`, new `describe`): halves a Strength weapon attack (floor,
  rolling NO die — the row claims exactly what applied, disclosure fields at no-reduction
  baseline) · floors on an odd total (7 → 3) · does NOT halve a ranged weapon attack · does NOT
  halve spell-origin damage (isSpellDamage / isCantrip / autoDamageSchool — it.each ×3) · does NOT
  halve with a different attacker / a missed lastAttack / no lastAttack (it.each ×3) · composes
  halve-then-subtract when BOTH faces stand. The 2024 1d8 leg's existing tests are the unchanged
  control (byte-identical).
- **F2** (`createRollConditionSaveHandler.test.jsx`): 2014 half-damage success (evicts the te,
  breaks caster concentration, logs the 2014 face copy, unrelated concentration survives rerun) ·
  2014 half-damage failure (logs "kept" with the 2014 rider copy + the #1276-F2 falsifier: the
  note never contains "-1d8" or "Disadvantage") · the dispatch-matrix routed-key leg extended to
  the half-damage key (no-te early return pinned). The 2024 success/failure tests are the unchanged
  control.
- **F3** (`useInitiativeEffects.concentrationClearing.test.js`): the SOURCE_TABLE mirror gains the
  half-damage row → the `it.each` pins "losing Ray of Enfeeblement concentration removes only
  TestMonk-sourced ray_of_enfeeble_half_damage, byte-exact" (the cross-bucket no-op: the 2024
  debuff te survives this roll).
- **F6** (`ConditionEffectBadges.spell-effects.test.jsx` + `.dc-absent.test.jsx`): the golden
  coexistence render extended (10 badges — the two RoE faces coexist with distinct labels +
  exact tooltip bytes) · the 2014 repeat-save click dispatch (exact payload, the new te key) · the
  dc-less 2014 face joins the #968 family (inert span, no DC claim, no reroll, loud builder+key
  error; the five-face coexistence).

### Mutant evidence (each face falsified; all restored — `grep "MUTANT M"` → zero residue)

| # | Face | Mutant | Result |
|---|---|---|---|
| M1 | F1 | `rayOfEnfeebleHalfDamageApplies` → `return false` (never halve) | **3 failed** (halve + floor + compose) \| 22 passed — the no-halve guards stay green (guard-independent) |
| M2 | F1 | drop the melee gate | **1 failed** (the ranged pin) \| 24 passed |
| M3 | F1 | `Math.floor` → `Math.ceil` | **1 failed** (the floor pin) \| 24 passed |
| M4 | F1 | drop the spell-origin trio | **3 failed** (isSpellDamage/isCantrip/autoDamageSchool) \| 22 passed |
| M5 | F1 | drop the attackerName identity leg | **1 failed** (the different-attacker pin) \| 24 passed |
| M6 | F2 | drop the half-damage key from SUCCESS_CLEANUPS | **1 failed** (the 2014 success pin) \| 30 passed |
| M7 | F2 | drop the half-damage key from the failure branch | **1 failed** (the 2014 failure pin) \| 30 passed |
| M8 | F2 | 2014 failureTail ← the 2024 "-1d8/Disadvantage" text | **1 failed** (the 2014 failure copy + falsifier) \| 30 passed — the 2024 failure control stays green |
| M9 | F3 | drop the `ray_of_enfeeble_half_damage` CONCENTRATION row | **1 failed** (the new initiative row) \| 15 passed |
| M10 | F6 | drop the half-damage BADGE_SPECS entry (falls to generic) | **4 failed** (coexistence count/label/tooltip + click + dc-absent face + five-face coexistence) \| 22 passed |
| M11 | F6 | wrong dispatch key (`ray_of_enfeeble_debuff`) in the onClick payload | **1 failed** (the 2014 click pin) \| 14 passed |

(M11's first application used an inline `//` comment that swallowed the rest of the one-line
return — a syntax error, not a clean mutant; restored and re-applied as a pure key change. The
final M11 above is the clean re-run.)

## 4. RAW vitest numbers (scoped — never the full suite)

**Edited test files (5):**
```
 Test Files  5 passed (5)
      Tests  98 passed (98)
```
Per file: handlePlainDamage.test.js 25 · createRollConditionSaveHandler.test.jsx 31 ·
useInitiativeEffects.concentrationClearing.test.js 16 · ConditionEffectBadges.spell-effects.test.jsx
15 · ConditionEffectBadges.dc-absent.test.jsx 11.

**Family controls (scoped):**
```
handlePlainDamage family (31 files):        Tests  172 passed (172)
ConditionEffectBadges + save-handler (23):  Tests  174 passed (174)
useInitiativeEffects family (12 files):     Tests  100 passed (100)
```

**#1276 RoE pins + 2024 control + damage/save/badge families (7 files):**
```
 Test Files  7 passed (7)
      Tests  479 passed (479)
```
Files: rayOfEnfeeblementHandler · targetEffectDefinitions · rayOfEnfeeblementService ·
conditionEffectsCompute · concentrationService · turnStartEffects.resistancePerTurn ·
d20RollComputation.weakening-breath.

**Mutant runs:** see §3 — 11 mutants, each falsified the expected pins, all restored.

**ESLint:** `npx eslint` on all 10 edited files (5 source + 5 test) `--max-warnings 0` →
**CLEAN (exit 0)**.

**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → **OK (exit 0)** — 53 timer
sites, all benign UI categories (unchanged; this pass adds no timer surface — the halving, the
save removal, the initiative clear, and the badge are all synchronous/event-driven).

## 5. Fence audit (files touched — ALL in-fence)

| file | what |
|---|---|
| `src/hooks/combat/handlers/handlePlainDamage.js` | F1 — `rayOfEnfeebleHalfDamageApplies` + the halve-before-reductions leg in `applyDamageForTarget` |
| `src/components/initiative/createRollConditionSaveHandler.js` | F2 — `ENFEEBLEMMENT_FACES` + face-aware success/failure + the matcher/branch extension |
| `src/components/char-sheet/useInitiativeEffects.js` | F3 — the `ray_of_enfeeble_half_damage` CONCENTRATION_SOURCE_EFFECTS row |
| `src/services/combat/conditions/effectDescriptions.js` | F6 — the 2014-face token |
| `src/components/initiative/ConditionEffectBadges.jsx` | F6 — `buildEnfeebleHalfDamageBadge` + the find-only BADGE_SPECS entry |
| `handlePlainDamage.test.js` · `createRollConditionSaveHandler.test.jsx` · `useInitiativeEffects.concentrationClearing.test.js` · `ConditionEffectBadges.spell-effects.test.jsx` · `ConditionEffectBadges.dc-absent.test.jsx` | the pins (F1/F2/F3/F6) |

**NO data file edited** (the 5e row is book-true — #1276 §1). **NO #1276 landed handler/registry
file edited** (controls — read only). **IN-FLIGHT lanes untouched:** #1277 (S244 spellCalc/race/
counter) and #1280 (S245 maneuver executor) — disjoint; every edit call in this pass targeted
exactly the 10 files above. Git read-only (no commit/checkout/stash). Campaign data:
test-campaign only (none needed — no server interaction; `public/data/**` untouched).

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

The 2014 rider's consumer lanes are now BUILT. Remaining findings are reports, not blockers:

- **F1-boundary (CODE, report-only — upstream transport):** the seam's Strength-weapon-attack
  discriminator reads melee-vs-ranged + spell-origin from the damage context, because the damage
  context carries NO per-attack ability discriminator. A PC's finesse-weapon DEX choice (a DEX
  finesse hit on a RoE'd PC should NOT halve — the attack does not "use Strength") and the
  thrown-STR edge are not knowable at this seam; the attack lane's weapon/ability knowledge
  (`MonsterCardModal` buildAttackRollOptions / `useAttackDamageResolution`) is upstream, out of
  this fence. Threading an `abilityName`/`strengthBased` discriminator onto the auto-damage
  transport would close it — a shared-lane transport change (charter hard gate 5 if semantics
  move). The monster melee default (Strength) is book-true and data-corroborated (the Duergar
  `strength_based` flags), so the live monster-target case is honest today.
- **F1-disclosure (CODE, display-only — renderer):** the halving is not disclosed as a
  reduction badge on the damage row (RollModifierBadges / RollAdjustmentNotices render the
  `rayOfEnfeebleReduction`/`weakeningBreath`/`resistance` die fields; the halving rolls no die,
  so it has no field to render). The row claims exactly what applied (#628 canon — `total` rolled
  vs `finalDamage` applied). A halving-disclosure chip would be a renderer follow-on.
- **F4 (carried from #1276, out of fence):** `rayOfEnfeeblementService.js:4` the `|| 2`
  proficiency-fabrication dc chain — unchanged by this pass; validate-first per B5-13 if
  dispatched (→ S207 batch 5).
- **F5 (carried from #1276, report-only):** the player-target AC face (the handler-side attack
  resolves AC from the combat summary; player rows carry none → a null verdict). #1263 F3 /
  shared-lane territory — census-first if touched, hard-gate-5 on a semantics change.
