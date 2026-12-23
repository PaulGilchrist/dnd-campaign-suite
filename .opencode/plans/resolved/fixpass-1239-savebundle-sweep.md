# fixpass#1239 — S214 save-bundle fold family sweep + dead defaults (Class E deletion)

**Queue line:** S214 — save-bundle fold family sweep + dead defaults [#1236 REPORTED-DEBT — self-adjudicated from owner-candidate: the Class E trace is COMPLETE — zero readers verified via the full internal read/write audit; the entanglement is a fence question, not semantics]
**Fixpass:** #1239 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1236-fold-table-census.md` (the REPORTED-DEBT section — the family's exact fields + the entanglement map: the generic leg, the #998 pins, the out-of-fence toBeNull() pins) + `.opencode/plans/fixpass-1234-push-fold-inert-trace.md` (the deletion method — zero-consumer re-verification + orphan analysis + tombstone + producer-shape inertness pin).

---

## The re-verified zero-reader census (current bytes)

Every claim below is content-grep/read-verified this pass at current bytes (the landed #1234/#1236 state).

### (a) The save-bundle family — `saveType`/`saveDc`/`saveAbility`/`conditionToApply`/`conditionDuration` AS FOLDED FIELDS

**Writers (complete, pre-edit):** `conditionEffects.js` only — the five `buildBaseEffects` defaults (:102-106), the `death_strike` LATE fold (:507-509), the `incapacitated` LATE fold (:529-533), the `topple` LATE fold (:697-704), and the generic `te.saveType && te.condition` leg in `applyTargetEffect` (:784-790). No other writer exists repo-wide.

**Readers — ZERO, verified four ways:**

1. **Prefix greps** across `src/` (`*.js` + `*.jsx`): `effects.saveType|effects.saveDc|effects.saveAbility|effects.conditionToApply|effects.conditionDuration` (+ `?.` forms) → hits ONLY the writer lines inside `conditionEffects.js`. `conditionEffects.X` / `condEffects.X` forms (the prop/alias names the consumers use) → ZERO hits repo-wide.
2. **`conditionToApply` repo-wide** (the rarest of the five — 22 hits pre-edit, fully enumerated): the 4 writer sites + the test pins (symbol-discord:39, clairvoyant:57, conditionEffects.test.js:143/:150/:159, compute:278/:279/:287/:288/:298) + docs/plans. No production reader.
3. **Caller audit — all 6 production call sites of `computeConditionEffects` (5 modules; import-grep exhaustive):**
   - `CharSheet.conditionEffects.js:284` — zero hits for any of the five fields in the whole module (reads cannotAct/attackAdvantageCount/attackDisadvantageCount; passes the object through).
   - `handlePlayerSaveDamage.js:257` — reads `autoRerollForSaves`/`autoRerollCondition`/`autoRerollBonus`/`saveAdvantageCount`/`saveAdvantageAbilities` only (:28/:31/:38/:185-186/:404); its `saveType` at :378/:404 is the LOCAL pending-prompt parameter, not the effects field.
   - `ConditionEffectBadges.jsx:951` — reads the accumulator fields only (zero five-field hits via the `effects.` grep).
   - `MonsterCardModal.jsx:1820` (`targetEffectData`) / `:2929` (`attackerEffects`) — reads `noAdvantageAgainst`/`targetDisadvantageCount`/`speedyOaReason`/`riderAttackBonus`/`autoCritWithin5ft` only.
   - `MonsterCardBody.jsx:64` (`condEffects`) — reads `noAdvantageAgainst`/`targetDisadvantageCount`/`riderSaveDisadvantage`/`riderAttackBonus`/`riderCannotOpportunityAttack` only.
   - `combineAttackModes`/`hasSaveAdvantage` (the module's own exports) — read the counter/bucket fields, never the five (the `hasSaveAdvantage(effects, saveType)` param is the lane's argument — CharConditions.jsx:52 `conditionKey`, CharAbilities.jsx:459/:470 `ability.name`).
4. **Real-output sibling tests** (the other files that call the REAL `computeConditionEffects`): bolster / animal-spirit / combine / internal / restoreBalance — ZERO hits for the five fields (the mock-based badge/handlePlayerSaveDamage test families mock the module, never the real shape).

**No stored-state surface:** `server/` → ZERO hits for all five names; `public/campaigns/**` → ZERO hits. Computed ephemera only — no migration question.

**Lane-channel classification (the #1236 census holds — these hits are NOT the folded field):**
- **Automation rows** (`auto.saveType`/`auto.saveDc`/`auto.saveAbility`): `buildSaveDc` (savePrompt.js:36-59), `attackRollPostDamage.js:276`, the automationInfoBuilder family (spell.js:139, sorcery.js:30/:106, save.js:29/:106, reaction.js, core-handlers.js, class-feature-handlers.js:77), `massFearHandler.js:61` (option), `attackRiderHandler.js:251/:690/:846`, `dispatchers.js:200/:224`, `maneuvers.js:31`, `conditionHandler.js:22`, `postCastRiderService.js:137`, `reactionDamageHandler.js:809`, `versatileTricksterHandler.js:92`, `useAttackDamageResolution.js:1108`, `createEffectAdderHandlers.js:44-47` (te-ROW stamp), `combatSuperiorityQueries.js:137`, `bonusAttacksHandler.js:683/:690`, `spellCalc2024.js:527` (#1237 lane).
- **Pending-prompt objects** (`current.saveType`/`current.condition`): `SavePromptModal.jsx:44/:59/:184/:187/:251/:278/:295/:566`, `savePromptHandlers.js`, `savePromptBreakdown.js`, `savePromptUtils.js:28`, `promptStakes.js:35`, `saveRollAdvantage.js:48/:68/:132/:145` — the save-prompt lane channel (built by `buildPromptPayload`/`createSaveListener` from the lane's own params).
- **saveModifier rows** (`mod.saveType` — conditionEffectsInternal.js:159/:358) and the **ctx param** (`saveType: null` — conditionEffects.js:922 compute passes null into `applySaveModifiers`; conditionEffectsInternal.test.js:6 pins "compute passes saveType:null"). KEPT — the ctx param is a live lane channel, not a folded field.
- **Searing Vengeance automation `conditionDuration`:** `2024/classes.json:12291` (data row inside the feature's `automation` object), `reaction.js:310` (the automation info builder's own config object), `searingVengeanceHandler.test.js:92` (mock of that automation row) — a DIFFERENT object, per #1236.
- **`conditionDurationNote`** — a different field entirely (the save-context lane; MonsterCardHelpers/saveProcessing/SaveAttackAoeModal). Untouched.

### (b) The dead defaults — `toppleSaveType`/`toppleSaveDc`/`toppleSaveAbility` + `hexSaveDisadvantage`/`hexSaveDisadvantageAbility`

Repo-wide grep for each name: **ZERO writers, ZERO readers** — the only code hits are the `buildBaseEffects` declarations themselves (the #1236 follow-on (B) census holds at current bytes). The topple fold wrote `saveType`/`saveDc`/`saveAbility` (never the `toppleSave*` names); the `hex_save_disadvantage` fold writes `saveDisadvantage`/`saveDisadvantageCount` (both live — ConditionEffectBadges.jsx:432 + CharAbilities.jsx:171), never the `hexSave*` names.

### Registry membership (for the orphan analysis)

`targetEffectDefinitions.js`: `death_strike` IS registered (:845 — the badge lane's generic registry path renders the producer rows; the registry golden stays green UNEDITED); `incapacitated` + `topple` are UNREGISTERED te keys. Post-sweep the three keys fold NOTHING — inert by contract (`applyTargetEffect`'s `if (early)`/`if (late)` dispatch guards).

## Deletions — each with its complete trace

### 1. The generic `saveType && condition` leg (`applyTargetEffect`, pre-edit :783-790)
- **Trace:** all five writes died with the family (zero readers — census above). The leg was the generic writer for the bundle; the producers' save mechanics demonstrably route through the pending-prompt lane (`buildPromptPayload`/`createSaveListener` build the prompt from the lane's own params; `SavePromptModal` reads `current.saveType`/`current.condition`) — the folded bundle was a never-wired parallel channel (#1236's census evidence, re-verified).
- **Post-deletion:** a te row carrying `saveType`+`condition` folds NOTHING beyond its EARLY/LATE handler — inert by contract. Tombstone at the site.
- **Fate of the producers:** none — the leg consumed no producer writes; the te rows keep their bucket fate (badge lane / toppleCleanup / HTH props).

### 2. The `death_strike` LATE fold (pre-edit :506-510)
- **Trace:** its ONLY writes were `saveType`/`saveDc`/`saveAbility` — all dead folded fields. Fold body empty after the family removal → fold DELETED (the #1234/#1236 fold-deletion idiom), tombstone at the site.
- **Orphan analysis — producer te rows:** the key stays REGISTERED (targetEffectDefinitions.js:845 — badge lane renders the rows); the producer rows keep their own consumers — `handlePlainDamage.js:395/:473` reads the death_strike te row directly from the bucket (control: `handlePlainDamage.deathStrike.test.js` green UNEDITED). No orphaning.
- **Falsifier:** re-adding the fold fails the census row + the parameterized pin (both expect `{}`).

### 3. The `incapacitated` LATE fold (pre-edit :527-534)
- **Trace:** its ONLY writes were the five bundle fields (guarded by `if (!te.saveType) return;`) → fold DELETED, tombstone.
- **Orphan analysis:** UNREGISTERED key; the producer te row (HurlThroughHellModal :233) keeps its fate on the te-row/props channel (control: `hurlThroughHellHandler.test.js` green UNEDITED). **The `incapacitated` CONDITION handler (`CONDITION_EFFECT_HANDLERS` — cannotAct/concentrationBroken) is a DIFFERENT map and is KEPT** (live — the condition census row pins it).
- **Falsifier:** re-adding the fold fails the parameterized pin.

### 4. The `topple` LATE fold (pre-edit :696-705)
- **Trace:** its ONLY writes were the five bundle fields — including the `te.saveDc ?? 'ability'` tail (#495 idiom). The tail died WITH the write: the #495 saveDc:0 contract lives in the PENDING-PROMPT lane (`buildPromptPayload`/`buildSaveDc`), which is untouched. Fold DELETED, tombstone.
- **Orphan analysis:** UNREGISTERED key; the producer te row (`weaponMasteryHandler.js:15`, the WeaponMasteryModal lane) keeps its fate — `toppleCleanup.js:8/:41` collects on te.effect/te.appliedRound (the te-row channel). Controls green UNEDITED: `weaponMasteryHandler.test.js` (:356 topple te row), `expirations_expireStaleEffects.test.js` (:378), `WeaponMasteryModal.test.jsx`, `TacticalMasterModal.test.jsx`. No orphaning.
- **Falsifier:** re-adding the fold fails the two topple pins (compute :278 + conditionEffects.test.js dispatch block).

### 5. The five `buildBaseEffects` defaults (`saveType`/`saveDc`/`saveAbility`/`conditionToApply`/`conditionDuration`, pre-edit :102-106)
- **Trace:** orphaned by deletions 1-4 — the folds + generic leg were their SOLE writers (writer census complete above). Zero readers. Deleted + tombstone (the #1234 deletion-2 pattern — no dead code "just in case"). Symmetric-safe: both test files' `folded()` helpers compute DEFAULTS dynamically; no test asserts the full literal shape (grep-verified: no `toEqual(DEFAULTS)`-style pins outside the census files).

### 6. `toppleSaveType`/`toppleSaveDc`/`toppleSaveAbility` defaults (pre-edit :129-131)
- **Trace:** #1236 follow-on (B) — ZERO writers repo-wide (the topple fold wrote `saveType`/`saveDc`/`saveAbility` instead — itself deleted in this pass), zero readers. Deleted; the #1236 orphan-comment updated to the #1239 tombstone.

### 7. `hexSaveDisadvantage`/`hexSaveDisadvantageAbility` defaults (pre-edit :107-108)
- **Trace:** #1236 follow-on (B) — ZERO writers (the `hex_save_disadvantage` fold writes `saveDisadvantage`/`saveDisadvantageCount`, both live), zero readers. Deleted + tombstone.

### 8. Stale tombstone clause corrected (comment-only, #1234 deletion-3 precedent)
- The `mass_fear` tombstone's "the generic leg keeps those fields as write targets" / "still folds the GENERIC five-slot bundle" claims became FALSE the moment the generic leg died — corrected in place to the post-sweep truth (mass_fear rows fold NOTHING).

**Fold-map audit post-edit:** EARLY 22 keys (untouched) + LATE 24 keys (27 − death_strike/incapacitated/topple); zero residual writes to any deleted field (grep-verified); `node --check` OK.

**NOT deleted (deliberately):** the `death_strike` REGISTRY entry (outside the fence — load-bearing for the badge lane); the producers (weaponMasteryHandler/HurlThroughHellModal/handlePlainDamage lanes — outside the fence; their te rows, logs, popups keep their fate); `targetEffectDefinitions.js` (outside the fence); the `applySaveModifiers` ctx `saveType: null` param (:922 — the live lane channel, conditionEffectsInternal reads `ctx.saveType`); the pending-prompt lane (savePrompt.js — #1238 in-flight, read-only verification only).

## Pins handled — each with its why (flips, no deletions)

1. **compute OVERRIDE `death_strike: { saveType: 'CON' }` — REMOVED + tombstone.** The census iterates the REAL registry; with the fold gone the bare death_strike te folds NOTHING → the entry is absent from OVERRIDE and the census expects `{}` automatically (the #1234 push / #1236 no_reactions precedent). Falsifier: re-adding the fold fails the row.
2. **compute :278 topple row — FLIPPED to `{}`** (producer-shape inertness pin; the fixture keeps saveType/saveDc — the #998/#1236 pin had pinned the bundle bytes, which are deleted).
3. **compute :279 generic row — FLIPPED to `{}`** (the generic leg is deleted; a bare saveType+condition te folds NOTHING).
4. **compute :287/:288 mass_fear rows — FLIPPED to `{}`** (they rode the generic leg — deleted; the fold was already deleted in #1236).
5. **compute :293 death_strike row — FLIPPED to `{}`** (the CON default saveType was one of the dead fields).
6. **compute :298 incapacitated row — FLIPPED to `{}`** (the fold is deleted).
7. **compute header family map — updated** (the late-over-generic order face RETIRED with the family).
8. **conditionEffects.test.js crusher dispatch pin (:127) — FLIPPED:** the fixture KEEPS saveType/condition/saveDc (the producer shape still carries them) and the expectation drops the four bundle bytes; renamed "EARLY handler + generic channel fold in one te" — the dispatch-order face SURVIVES via the `noOpportunityAttacks` generic channel. Falsifier: re-adding the generic leg fails (bundle bytes reappear).
9. **conditionEffects.test.js topple LATE-over-generic pin (:148) — FLIPPED to an inertness pin** (renamed; expectation `{}`). The ordering face is RETIRED: both writers of the order (the generic leg + the topple bundle leg) are gone, so no ordering remains to pin; the topple producer shape's inertness is pinned here + in the compute census. No test deleted — the pin transformed to the strongest honest form.
10. **conditionEffects.test.js header — updated** (the LATE-over-generic face retired note).
11. **symbol-discord.test.js :38-39 `toBeNull()` pins — FLIPPED to `not.toHaveProperty('saveType')` / `not.toHaveProperty('conditionToApply')`.** Why: the pins existed to prove "the Discord te (saveType, NO condition) stamps no save bundle" while the bundle fields existed as null defaults; the fields are now DELETED from the engine, so `toBeNull()` would fail on `undefined` — the absence assertion is STRONGER than the old default-existence pin and keeps the lane's documented falsifier ("this lane moves zero save-bundle bytes"). The fixture's saveType/dc/duration now stamp nothing BY CONSTRUCTION (the gate itself is deleted) — header comment updated.
12. **clairvoyant.test.js :56-57 `toBeNull()` pins — FLIPPED to the same `not.toHaveProperty` form** (same why; the header's "generic applyTargetEffect:679 branch must leave the save buckets null" claim updated — the branch is deleted).
13. **Controls (unchanged, all green, UNEDITED):** the #1224/#1234/#1236 landed pins (prone_and_push + push + attached/cleave/nick/no_reactions/mass_fear inertness rows — inside the two census files, green) · the registry golden (`targetEffectDefinitions.test.js` — death_strike stays registered) · the topple consumer lanes (weaponMasteryHandler + expirations_expireStaleEffects + WeaponMasteryModal + TacticalMasterModal) · the death_strike consumer lane (handlePlainDamage.deathStrike.test.js) · the hitClause owner lane (handlePlainDamage.hitClause.test.js) · the HTH producer lane (hurlThroughHellHandler.test.js) · the badge lanes (generic-registry-badge + control-spells). No test deleted.

## The no-interaction proof (#1233 face (c) — the spell-side saveAbility consumers)

The sweep touches ONLY folded-field writes inside `conditionEffects.js` + its test pins. The spell-side consumers read the **AUTOMATION row**, verified at current bytes:
- `buildSaveDc` (savePrompt.js:36-59) reads `auto.saveDc` ('ability' → `auto.saveAbility || 'CON'`; 'spell_save_dc' → `playerStats.spellAbilities`; number → passthrough) — the automation row, never `effects.saveDc`.
- `attackRollPostDamage.js:276` gates on `auto.saveType`/`auto.saveDc`/`auto.saveAbility` — the automation rider row.
- automationInfoBuilder spell.js:139 / sorcery.js:30,106 / save.js:29,106 / reaction.js:20,130,198,269-271,352 / core-handlers.js / class-feature-handlers.js:77 — all `auto.saveAbility` (automation rows).
- Option/prompt builders: massFearHandler.js:61, attackRiderHandler.js:251/:690/:846, versatileTricksterHandler.js:92 — `option.saveAbility` (option rows).
- `git diff --stat` on the conditions dir: EXACTLY the 5 fenced files. Zero automation-row files touched. The in-flight lanes (#1238 races.json/CharActions.jsx/savePrompt.js, #1237 spellCalc.js) untouched (savePrompt.js + spellCalc2024.js read-only verified only).

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state).

**Affected files (4 — the three edited test files + the symbol-discord/clairvoyant pin files):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/services/combat/conditions/conditionEffects.test.js \
               src/services/combat/conditions/conditionEffects.symbol-discord.test.js \
               src/services/combat/conditions/conditionEffects.clairvoyant.test.js

 Test Files  4 passed (4)
      Tests  286 passed (286)
   Start at  04:12:42
   Duration  730ms (environment 56%, tests 22%, setup 10%, transform 9%, import 2%, worker 1%)
```
(282 at #1236 for the two census files + the symbol-discord (2) + clairvoyant (2) pin-file tests = 286.)

**Control batch 1 (6 files — the conditionEffects family + #998 lanes + registry golden):**
```
npx vitest run conditionEffects.bolster.test.js conditionEffects.animal-spirit.test.js \
               conditionEffectsCombine.test.js conditionEffectsInternal.test.js \
               restoreBalance.test.js targetEffectDefinitions.test.js

 Test Files  6 passed (6)
      Tests  303 passed (303)
   Start at  04:12:59
   Duration  684ms
```

**Control batch 2 (7 files — consumer lanes of the deleted folds: topple producer/cleanup/modals, death_strike consumer, hitClause owner, HTH producer):**
```
npx vitest run weaponMasteryHandler.test.js expirations_expireStaleEffects.test.js \
               handlePlainDamage.deathStrike.test.js handlePlainDamage.hitClause.test.js \
               hurlThroughHellHandler.test.js WeaponMasteryModal.test.jsx \
               TacticalMasterModal.test.jsx

 Test Files  7 passed (7)
      Tests  117 passed (117)
   Start at  04:13:05
   Duration  949ms
```

**Control batch 3 (2 files — badge lanes):**
```
npx vitest run ConditionEffectBadges.generic-registry-badge.test.jsx \
               ConditionEffectBadges.control-spells.test.jsx

 Test Files  2 passed (2)
      Tests  32 passed (32)
   Start at  04:13:43
   Duration  741ms
```

**ESLint (all 5 edited files, `--max-warnings 0`):**
```
npx eslint src/services/combat/conditions/conditionEffects.js \
           src/services/combat/conditions/conditionEffectsCompute.test.js \
           src/services/combat/conditions/conditionEffects.test.js \
           src/services/combat/conditions/conditionEffects.symbol-discord.test.js \
           src/services/combat/conditions/conditionEffects.clairvoyant.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check conditionEffects.js` OK; post-edit fold-map audit: EARLY 22 + LATE 24 keys, ZERO residual writes to any deleted field (grep-verified; the only surviving `saveType` literal in the module is the `applySaveModifiers` ctx param at :922 — the live lane channel).

---

## Follow-ons (report, don't touch)

- **#1236 follow-on (A) is RESOLVED by this pass** — the save-bundle family sweep (generic leg + death_strike/incapacitated/topple bundle legs + the five defaults + the #998/toBeNull pins) landed on the complete #1234/#1236 trace.
- **#1236 follow-on (B) is RESOLVED by this pass** — the dead-defaults sweep (toppleSave* + hexSaveDisadvantage*) landed.
- **#1236 follow-on (C) STANDS** — the comment-accuracy items outside the fence (openHandTechniqueHandler.js:304 enforcement claim, MonsterCardModal.ma1569 header, ma1012 dead mock field) — untouched.
- **#1236 follow-on (E) STANDS** — the `te.value || 10` tails (speed_reduction/frozen_grip) + the sibling B5-13 fabricator tails (damage_bonus `te.value || 0`, ac_penalty `te.value || 2`, pass_without_trace_bonus `te.bonusExpression || '10'`) — consumers-present family, corrupt-only census at its turn. NOTE: the topple fold's `te.saveDc ?? 'ability'` tail DIED with the fold (a dead fold launders into nothing — the #1215 precedent); it is NOT a surviving tail.
- **Informational:** post-sweep, a te row carrying `saveType`+`condition` folds NOTHING — if a future lane ever wants a save-bundle fold it must be wired intentionally (the pending-prompt lane — buildPromptPayload/createSaveListener → SavePromptModal — is the canonical, live channel).

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read-verified this pass (the four-way reader census; the 6-call-site audit; the writer census; the registry membership check; the lane-channel classification incl. buildSaveDc/pending-prompt/ctx-param/searing-automation; the topple producer trace weaponMasteryHandler.js:15; the post-edit fold-map audit + residual-write grep + full-shape-pin grep).
- Fence honored: edited ONLY `conditionEffects.js` + `conditionEffectsCompute.test.js` + `conditionEffects.test.js` + the two #1236-named toBeNull pin files (`conditionEffects.symbol-discord.test.js` + `conditionEffects.clairvoyant.test.js`) — all five inside the dispatch fence. The producers (weaponMasteryHandler/HurlThroughHellModal/handlePlainDamage lanes), the registry (targetEffectDefinitions.js), and every other lane NOT touched. In-flight lanes untouched (#1238 races.json + CharActions.jsx + savePrompt.js — savePrompt.js read-only verified; #1237 spellCalc.js — read-only verified). `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): S214 was filed as a Class E sweep with the trace already complete (#1236) and executed as such — verify-trace at the 100%-sure bar → DELETE + honest pin handling. No owner short-list item arose; the #1236 REPORTED-DEBT is now a landed deletion. The `git diff --stat` on the conditions dir shows the 5 fenced files (the conditionEffects.js diff includes the pre-existing landed #1234/#1236 uncommitted work — not this pass).
