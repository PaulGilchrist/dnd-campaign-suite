# fixpass#1236 — S209 conditionEffects fold-table reader census (systematic inert-face sweep)

**Queue line:** S209 — conditionEffects fold-table reader census [#1234 follow-on] (census-first, inert-face discovery)
**Fixpass:** #1236 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1234-push-fold-inert-trace.md` (the deletion method — zero-consumer re-verification + orphan analysis + tombstone + producer-shape inertness pin) + `.opencode/plans/fixpass-1224-push-lane-residuals.md` (the prone_and_push precedent — producerless fold → DELETE).

---

## The fold-table enumeration (current bytes, pre-pass)

Two handler maps in `conditionEffects.js`: `EARLY_TARGET_EFFECT_HANDLERS` (24 folds) + `LATE_TARGET_EFFECT_HANDLERS` (30 folds) = **54 folds** writing into **57 distinct `effects.*` fields** (plus the generic saveType+condition leg at `applyTargetEffect` — NOT a fold, outside the fold-table unit; see the save-bundle family debt). Post-pass: **49 folds** (EARLY 22 + LATE 27) — five fold deletions.

Dispatch contract (re-verified at current bytes): `applyTargetEffect` does `EARLY[te.effect]` → generic legs (`noOpportunityAttacks === true`; `te.saveType && te.condition` five-slot bundle) → `LATE[te.effect]`. Unregistered/absent keys are inert by contract (no crash, no byte moves). Handler maps have NO existence-readers (only the two definitions + the two key-lookups; no `Object.keys`/iteration anywhere — #1234's finding re-verified).

## Method (+ one methodology correction)

1. **Per-field repo-wide content-grep** — every distinct folded field name across `src/` + `server/` + `public/` (`*.js`/`*.jsx`/`*.json`), every hit classified reader/writer/fixture/comment.
2. **METHODOLOGY CORRECTION (caught mid-census):** the first-pass "external" grep excluded `conditionEffects.js` itself — which UNDERCOUNTED readers for the vex/attacksOther channels: `combineAttackModes` (conditionEffects.js :906-919, the module's own export) reads `attackerEffects.vexAdvantageTargets` (:910), `attackerEffects.attacksOtherDisadvantageSource` (:915), `attackerEffects.targetAttackDisadvantageCount` (:908). Corrected by auditing EVERY internal `effects.*` read/write in the module before verdicts. `vexAdvantageTargets` + `attacksOtherDisadvantageSource` are therefore **KEEP** (internal live readers) — the initial external=0 signal was a false inert-face candidate.
3. **No dynamic access** — `Object.entries/keys/values(effects…)` zero hits in src+server (re-verified; #1234's face-2 note holds). Bracket access is impossible without the literal appearing — it appears nowhere else.
4. **No stored-state surface** — every dead-field literal: ZERO hits in `server/` + `public/campaigns/**` (computed ephemera, never in the runtime store — no migration question).
5. **Caller audit** — all five `computeConditionEffects` callers (MonsterCardModal, MonsterCardBody, CharSheet.conditionEffects.js pass-through, ConditionEffectBadges `ctx.effects`, handlePlayerSaveDamage) audited for field reads; the save-prompt lane reads the PENDING PROMPT object's `current.saveType`/`current.condition` (lane channel), never the computed effects.
6. **Deletion bar (#1234):** zero consumers + orphan analysis of the producers' te rows (producers keep their fate — badge registry path / direct te-row consumers / grant logs) + pin census → delete + tombstone + producer-shape inertness pin. NOT fully traceable within the fold-table unit → REPORT only.

## Per-field reader census table (57 folded fields)

### KEEP — live readers named (39 fields)

| Folded field | Writing folds | Named live readers |
|---|---|---|
| riderSaveDisadvantage | disadvantage_on_next_save | MonsterCardBody.jsx:158 · ConditionEffectBadges.jsx:423 |
| saveDisadvantageCount | disadvantage_on_next_save · hex_save_disadvantage | ConditionEffectBadges.jsx:432 |
| vexAdvantageTargets | next_attack_advantage · marked_as_prey | combineAttackModes (conditionEffects.js:910 — INTERNAL reader; the external=0 signal was the methodology blind spot) |
| attackAdvantageCount | next_attack_advantage · marked_as_prey · foresight · bolster_advantage · advantage_attacks | CharSheet.conditionEffects.js:314 · combineAttackModes :907 |
| attackAdvantageReasons | same set | ConditionEffectBadges.jsx:69 |
| riderAttackBonus | next_attack_bonus · damage_bonus | MonsterCardModal.jsx:2934 · MonsterCardBody.jsx:159 · ConditionEffectBadges.jsx:448 |
| targetAdvantageCount | distracting_strike_advantage · crusher_enhanced_critical · reckless_attack · clairvoyant_combatant · faerie_fire | CharSheet.conditionEffects.js:123 · ConditionEffectBadges.jsx:411 |
| targetAdvantageReasons | same set | ConditionEffectBadges.jsx:79 |
| targetAttackDisadvantageCount | slasher_enhanced_critical · clairvoyant_combatant | combineAttackModes :908 · ConditionEffectBadges.jsx:400 |
| attackDisadvantageCount | disadvantage_next_attack · pesky_swarm · disadvantage_attack_rolls | CharSheet.conditionEffects.js:314 · combineAttackModes :908 |
| abilityCheckDisadvantage | pesky_swarm · symbol_discord · disadvantage_perception_checks | CharAbilities.jsx:30 |
| targetDisadvantageCount | escape_the_horde · protection · multiattack_defense · foresight · blur · holy_aura · dodge | combineAttackModes :908 |
| attacksOtherDisadvantageSource | taunting_step · compelled_duel | combineAttackModes :915 (INTERNAL reader) |
| speedReduction | speed_reduction · frozen_grip | charSummaryCalc.js:131 · ConditionEffectBadges.jsx:336 |
| speedHalved | speed_half | CharSummary.jsx:158 |
| speedHalvedSource | speed_half | CharSummary.jsx:158 (attribution title/text) |
| abilityCheckAdvantage | foresight · bolster_advantage · advantage_abilities | CharAbilities.jsx:31 · useCharActionsBaseActions.js:80 |
| abilityCheckAdvantageReasons | same set | ConditionEffectBadges.jsx:105 |
| saveAdvantageCount | foresight · bolster_advantage · advantage_saves · holy_aura | CharAbilities.jsx:142 |
| saveAdvantageReasons | foresight · bolster_advantage · advantage_saves · holy_aura · beacon_of_hope · circle_of_power | ConditionEffectBadges.jsx:86 |
| abilityCheckDisadvantageAbilities | hex_ability_check_disadvantage | CharAbilities.jsx:49 |
| abilityCheckAdvantageAbilities | enhance_ability | CharAbilities.jsx:41 · CharConditions.jsx:53 |
| saveDisadvantage | hex_save_disadvantage · dodge · dex_save_disadvantage · ability_save_disadvantage | CharAbilities.jsx:171 · ConditionEffectBadges.jsx:131 |
| strCheckDisadvantage | ray_of_enfeeble_debuff · weakening_breath | CharAbilities.jsx:47 · useCharActionsBaseActions.js:377 |
| rayOfEnfeebleDamageReduction | ray_of_enfeeble_debuff | ConditionEffectBadges.jsx:517 |
| weakeningBreathDamageSubtract | weakening_breath | ConditionEffectBadges.jsx:523 (badge guard) |
| resistanceDamageReduction | resistance_damage_reduction | ConditionEffectBadges.jsx:528 |
| acPenalty | ac_penalty | CharSummary.jsx:108 |
| acPenaltySource | ac_penalty | CharSummary.jsx:108 |
| saveAdvantage | dodge · circle_of_power | CharAbilities.jsx:135 ('against_spell' gate) |
| banePenalty | bane_penalty | ConditionEffectBadges.jsx:507 |
| blessBonus | bless_bonus | ConditionEffectBadges.jsx:533 |
| beaconOfHope | beacon_of_hope | ConditionEffectBadges.jsx:538 |
| saveAdvantageAbilities | beacon_of_hope | CharAbilities.jsx:173 |
| passWithoutTraceBonus | pass_without_trace_bonus | CharAbilities.jsx:341 (call site reads `conditionEffects?.passWithoutTraceBonus`) |

### REPORTED-DEBT — zero readers, writes KEPT (save-bundle family, 5 fields)

| Folded field | Writing folds (+ generic leg) | Census result |
|---|---|---|
| saveType | mass_fear (fold deleted this pass) · death_strike · incapacitated · topple · generic leg :719-724 | ZERO readers — SavePromptModal reads `current.saveType` on the PENDING PROMPT (lane channel); the 4546 repo hits are `auto.saveType`/`te.saveType`/`action.save_type` (lane channels) |
| saveDc | same | ZERO readers of the folded field (same census) |
| saveAbility | same | ZERO readers of the folded field |
| conditionToApply | mass_fear (deleted) · incapacitated · topple · generic leg | ZERO readers (only conditionEffects.js writes + test pins — the 15 hits fully enumerated) |
| conditionDuration | same | ZERO readers of the folded field (reaction.js:310 is a DIFFERENT object — the automation info builder's own config) |

**Why REPORT, not delete (the trace is complete for the READER face, incomplete for a fold-table-scoped DELETION):** the generic leg (`applyTargetEffect` :719-724 — not a fold, outside the handler maps) also writes all five fields; deleting them from the folds alone leaves the fields half-written and still dead. #998 explicitly pinned the bytes ("kept per #998" rows), and `conditionEffects.symbol-discord.test.js:39` + `conditionEffects.clairvoyant.test.js:57` pin the DEFAULTS' existence (`toBeNull()`) — removing the defaults would break those out-of-fence files. The complete cure spans generic leg + folds + defaults + pins = one owner-adjudicated family sweep (charter hard-gate territory: the save-bundle's intended consumer lane is a semantics question the code alone can't answer — the save prompts demonstrably route through the lane-channel pending-prompt object instead).

### DELETED — inert faces (18 fields across 5 folds + 8 stripped legs)

| Folded field | Fold | Trace face | Verdict |
|---|---|---|---|
| attachedBy | attached | consumer-absent | fold DELETED |
| riderNoReactions | no_reactions · frozen_grip | consumer-absent | fold DELETED + frozen_grip byte stripped |
| massFearRange | mass_fear | PRODUCERLESS (#1224 shape) | fold DELETED |
| cleaveAttack / cleaveTarget / cleaveSource | cleave | consumer-absent | fold DELETED |
| nickExtraAttack / nickTarget / nickSource | nick | consumer-absent AND producerless | fold DELETED |
| riderDamageExpression / riderDamageType | damage_bonus | consumer-absent | legs stripped + defaults deleted |
| weakeningBreathDamageSubtractDie | weakening_breath | consumer-absent | leg stripped + default deleted |
| slowDexSaveDisadvantage | dex_save_disadvantage | consumer-absent | stamp stripped |
| noAdvantageAgainstInvisible | faerie_fire | consumer-absent | leg stripped |
| toppleEffect | topple | consumer-absent | stamp stripped + default deleted |
| damageDoubled | death_strike | consumer-absent | leg stripped + default deleted |
| hurlThroughHell | incapacitated | consumer-absent | marker stripped |

## Deletions — each with its complete #1234-style trace

### 1. `attached` fold (EARLY) — consumer-absent
- **Zero consumers:** `attachedBy` — fold was the SOLE writer (internal grep: 1 hit = the write; never had a default — fold-only ephemera); ZERO external readers (external hits were the 2 test pins + 1 comment).
- **Orphan analysis — producer te rows:** the hit_target_effect lane (MonsterCardHelpers.js:1051 `action?.hit_target_effect`; monsters.json Darkmantle Crush / Stirge Proboscis rows) keeps writing the te row. The row's fate is INDEPENDENT: 'attached' is REGISTERED (targetEffectDefinitions.js:1607) — the badge lane's generic registry path renders it; the hitClause owner lane (handlePlainDamage.hitClause.test.js:231/:252) pins the row LANDING and reads the REGISTRY label (TE_LABELS :128), never the folded field. No orphaning.
- **Dispatch post-deletion:** unregistered-fold key → inert by contract (the `if (late)` guard).
- **Pins:** OVERRIDE `attached` entry REMOVED + tombstone (census then expects {} — registered key); parameterized MA-1531 row (:265) FLIPPED to `{}` = the producer-shape inertness pin (source/target-bearing row). Falsifier: re-adding the fold fails both.

### 2. `no_reactions` fold (EARLY) — consumer-absent
- **Zero consumers:** `riderNoReactions` — ZERO production readers repo-wide (all 11 hits: default + 2 fold writes + 3 compute-test pins + 1 dead test mock + 3 comments). The reaction denial is enforced on the TE-ROW KEY channel — **assertCanAct.js:40** blocks the reaction bucket on `te.effect === 'no_reactions'` — never the folded field. The openHandTechniqueHandler.js:304 comment's "conditionEffects riderNoReactions" enforcement claim named this dead stamp (the assertCanAct leg is the real enforcement — comment follow-on below).
- **Orphan analysis — producer te rows:** the 5e Addle (openHandTechniqueHandler noReactionsRows), the Slow clause lanes (MonsterCardHelpers.js:179/:226) and SaveAttackAoeModal keep writing no_reactions te rows. Fate independent: key is REGISTERED (badge renders) + assertCanAct enforces. No orphaning.
- **frozen_grip shared byte:** the `riderNoReactions` byte stripped from the frozen_grip fold (its live output speedReduction stays — charSummaryCalc.js:131). The Ice Spear's "no Reactions" claim becomes registry-copy GM-enforced advisory (§70 — the fold's own Bonus-Action/move clauses were already advisory; the marker fed no consumer).
- **Pins:** OVERRIDE `no_reactions` entry REMOVED + tombstone; frozen_grip OVERRIDE byte stripped (:195→`{speedReduction: 10}`) + parameterized :257 stripped; NEW producer-shape inertness pin (5e Addle row shape → `{}`). Controls: ConditionEffectBadges.ma1012-frozen-grip.test.jsx (dead mock field, green unedited) + assertCanAct family (4 files, green).

### 3. `cleave` fold (LATE) — consumer-absent
- **Zero consumers:** cleaveAttack/cleaveTarget/cleaveSource — ZERO readers repo-wide (no pins existed — the fold was never census-covered: 'cleave' is UNREGISTERED, so the registry census never iterated it).
- **Orphan analysis — producer te rows:** weaponMasteryHandler `applyMasteryEffect` (via the WeaponMasteryModal lane) keeps writing the cleave te row (buildMasteryEffectPayload copy). The row's fate: UNREGISTERED → the badge lane refuses it (#1222 face (b)); no direct te-row consumer — the Cleave MECHANIC is modal-driven (useCharActionsCleave.handleCleaveAttack takes the target from the selection modal; the te row is a marker+log standing). The row is inert by contract post-deletion — the identical contract #1234 pinned for push. No orphaning.
- **Pins:** none existed → NEW producer-shape inertness pin (applyMasteryEffect row shape → `{}`). Falsifier: re-adding the fold fails the row.

### 4. `nick` fold (LATE) — consumer-absent AND producerless
- **Zero consumers:** nickExtraAttack/nickTarget/nickSource — ZERO readers repo-wide (no pins).
- **Producerless:** NO te row is ever written for the key — applyNickMastery writes the `_Nick_UsedRound` round-latch channel (weaponMasteryHandler.js: "It is a self-mode flag, so no targetEffect is written"), which the extra Light-attack enforcement reads (CharBonusActions.jsx:552 / CharSheet.jsx:427 compare the latch against getCurrentCombatRound); applyPostDamageMasteryEffects logs only (the `if (masteryName === 'Nick')` continue). UNREGISTERED (badge refuses). The fold never fired.
- **Pins:** none existed → NEW bare-shape inertness pin (`{ effect: 'nick' }` → `{}`).

### 5. `mass_fear` fold (LATE) — PRODUCERLESS (#1224 prone_and_push shape)
- **Zero producers (exhaustive):** the only 'mass_fear' effect string in ALL data is the Stalker's Flurry attack_rider OPTION (2024/classes.json:8881 — `options: [{name:'Mass Fear', effect:'mass_fear', saveType:'WIS', …}]`). Both consuming lanes — attackRiderHandler.js:985 delegation + stalkersFlurry.js:13 — call `resolveMassFear`, which resolves saves directly and writes the frightened CONDITION (massFearHandler.js `applyFearCondition` → setRuntimeValue activeConditions), NEVER a te row (massFearHandler has zero writeTargetEffectsBucket/registerTargetEffect calls — grep-verified). UNREGISTERED → not GM-addable via EffectAdder. Zero 'mass_fear' rows in public/campaigns.
- **Field faces:** massFearRange — ZERO readers (fold-only). The save-bundle bytes the fold wrote (saveType/saveDc/saveAbility/conditionToApply/conditionDuration) belong to the dead save-bundle family (reported above) — they die WITH the producerless fold (it never fired; the generic leg keeps those fields as write targets for other keys).
- **Dispatch post-deletion:** a hypothetical mass_fear te row carrying saveType+condition still folds the GENERIC five-slot bundle (applyTargetEffect's generic leg fires on the row shape, independent of the fold) — pinned in the flipped rows.
- **Pins:** parameterized :249/:250 FLIPPED — the rows keep their fixtures (range-bearing + default) and now expect the GENERIC-leg bytes only (massFearRange gone). Falsifier: re-adding the fold fails both (massFearRange reappears). Lane controls: massFearHandler.test.js + .saveResults + .summary (green unedited — the lane never touched the fold).

### 6. Field-level strippings (legs inside LIVE folds)

Each: zero readers + fold-exclusive writer (internal-grep 1 hit = the write) + no generic-leg writer + pin flipped.

| Stripped leg | Why zero readers (the real channel) | Fold keeps | Pins flipped |
|---|---|---|---|
| damage_bonus `riderDamageExpression`/`riderDamageType` | the damage expression rides the OPTION lane — `chosenOption.damageExpression` (useAttackDamageResolution.js:181 / useModalHandlers.js:311 / AttackRiderModal.jsx:34); the folded copy was a dead parallel channel | riderAttackBonus (live — 3 named readers) | compute :234 → `{riderAttackBonus: 5}` |
| weakening_breath `weakeningBreathDamageSubtractDie` | handlePlainDamage.js:97 (`rollExpression(te.damageSubtractDie \|\| '1d6')`) + the badge tooltip (ConditionEffectBadges.jsx:524 `ctx.te?.damageSubtractDie`) read the TE ROW directly | strCheckDisadvantage + weakeningBreathDamageSubtract (live badge guard :523) | none needed (bare census already {} — the leg was te-field-gated) |
| dex_save_disadvantage `slowDexSaveDisadvantage` | the Slow DEX-save disadvantage is enforced through the saveDisadvantage bucket (CharAbilities.jsx:171) | the saveDisadvantage push | OVERRIDE :169 → `{saveDisadvantage: ['dex']}` |
| faerie_fire `noAdvantageAgainstInvisible` | the Invisible-suppression is ACTUALLY enforced via `conditionCtx.hasFaerieFire` (:927 → the invisible condition handler :196) — the te-row channel; the field claimed a mechanism it never fed | targetAdvantageCount/Reasons (live) | OVERRIDE :186 + parameterized :264 |
| topple `toppleEffect` | zero readers; the te row's fate is independent — toppleCleanup.js:8/:41 collects on te.effect/te.appliedRound (te-row channel) | the save-bundle bytes (family debt) | compute :247 + conditionEffects.test.js dispatch-order pin (byte removed — the LATE-over-generic ORDER face is unchanged) |
| death_strike `damageDoubled` | hitResolution.js:372 gates on the AUTOMATION rider's damageDoubled (attack.js:167 / attackRiderHandler.js:699 copy the rider row's own field) — the lane channel; the te row keeps its fate (handlePlainDamage.js:395/:473 reads it directly) | the save-bundle bytes (family debt) | compute :251 → `{saveType: 'CON'}` |
| incapacitated `hurlThroughHell` | HurlThroughHellModal operates on props + the te-row channel (it writes the incapacitated te row itself at :233), never the folded stamp | the save-bundle bytes (family debt) | compute :252 |
| frozen_grip `riderNoReactions` byte | see deletion 2 (assertCanAct te-row channel) | speedReduction (live) | OVERRIDE :195 + parameterized :257 |

**Orphaned defaults deleted (fold-exclusive writers, zero readers):** `riderDamageExpression`, `riderDamageType`, `damageDoubled`, `riderNoReactions`, `weakeningBreathDamageSubtractDie`, `cleaveAttack`, `nickExtraAttack`, `toppleEffect` — with a tombstone comment block at the buildBaseEffects site (#1234 deletion-2 pattern: the fold was their sole writer; leaving them would be dead code "just in case"). Symmetric-safe: both test files' `folded()` helpers compute DEFAULTS dynamically; no test asserts the full literal shape (pin census: the only test hits were the flipped rows).

**NOT deleted (deliberately):** the save-bundle family (reported debt — generic-leg entanglement + #998 pins + out-of-fence toBeNull pins); `targetEffectDefinitions.js` (outside the fence — #1234 kept it load-bearing for attached/no_reactions badge fate); the producers (weaponMasteryHandler/openHandTechniqueHandler/MonsterCardHelpers/massFearHandler lanes — outside the fence; their te rows, logs, and popups keep their fate); the `te.value || 10` tails on speed_reduction/frozen_grip (#1234 follow-on (C) — consumers-present B5-13 family, census at its turn).

## Pins handled (strongest form — flips/additions, no deletions)

1. **OVERRIDE map (conditionEffectsCompute.test.js):** `no_reactions` entry REMOVED + tombstone (census expects {} — registered key); `attached` entry REMOVED + tombstone; `dex_save_disadvantage` byte stripped; `faerie_fire` byte stripped; `frozen_grip` byte stripped + comment corrected.
2. **Parameterized rows flipped:** damage_bonus (:234), topple (:247), mass_fear ×2 (:249/:250), death_strike (:251), incapacitated (:252), frozen_grip (:257), faerie_fire (:264), attached/MA-1531 (:265 → `{}` producer-shape inertness pin).
3. **Pins ADDED (producer-shape inertness):** cleave (applyMasteryEffect row shape → `{}`), nick (bare shape → `{}` — producerless contract), no_reactions (5e Addle row shape → `{}`).
4. **conditionEffects.test.js dispatch-order pin:** toppleEffect byte removed — the LATE-over-generic ORDER face unchanged (topple still wins saveAbility + conditionToApply).
5. **Controls (unchanged, all green, UNEDITED):** #1224/#1234 landed pins (prone_and_push + push inertness rows, telekineticThrustHandler honest-log) · the hitClause owner lane (handlePlainDamage.hitClause.test.js — attached row landing + registry labels) · the cleave/nick/topple modal lanes (WeaponMasteryModal/TacticalMasterModal/useCharActionsCleave tests) · the massFearHandler lanes ×3 · the assertCanAct family ×4 (reaction-bucket enforcement) · the ma1012 badge lane (dead mock field) · the ma1569 modal lane · the HTH handler + death-strike lanes · the registry golden + generic-registry-badge lane · the conditionEffects siblings (clairvoyant/symbol-discord/animal-spirit/combine — the toBeNull conditionToApply pins stay green because the save-bundle defaults are KEPT) · the push-te producer lanes (WM-004/shieldBash/tavernBrawler/brutalStrike/attackRider/cold-gale/repulsion-breath). No test deleted.

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state).

**Affected files (2 — the edited lane + its census sibling + the dispatch-order sibling):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/services/combat/conditions/conditionEffects.test.js

 Test Files  2 passed (2)
      Tests  282 passed (282)
   Start at  03:55:15
   Duration  688ms
```
(279 at #1234 + 3 new producer-shape pins = 282.)

**Control batch 1 (16 files — #1224/#1234 landed pins + push-te producer lanes + registry golden + badge lane + conditionEffects siblings):**
```
npx vitest run conditionEffects.clairvoyant.test.js conditionEffects.symbol-discord.test.js \
               conditionEffects.animal-spirit.test.js conditionEffectsCombine.test.js \
               weaponMasteryHandler.push.test.js weaponMasteryHandler.test.js shieldBash.test.js \
               tavernBrawlerPush.test.js attackRollBonuses-brutalStrike.test.js attackRiderHandler.test.js \
               useAttackDamageResolution.feats.test.js SaveAttackAoeModal.cold-gale.test.jsx \
               SaveAttackAoeModal.repulsion-breath.test.jsx targetEffectDefinitions.test.js \
               ConditionEffectBadges.generic-registry-badge.test.jsx telekineticThrustHandler.test.js

 Test Files  16 passed (16)
      Tests  363 passed (363)
   Start at  03:55:22
   Duration  1.18s
```

**Control batch 2 (11 files — consumer lanes of the deleted folds: hitClause attached owner, cleave/nick modal lanes, cleave mechanic, assertCanAct reaction family, ma1012 badge lane, weakening-breath damage consumer, ma1569 modal lane):**
```
 Test Files  11 passed (11)
      Tests  106 passed (106)
   Start at  03:55:32
   Duration  1.09s
```

**Control batch 3 (6 files — massFearHandler lanes ×3, tacticalMaster + standaloneResumeFamily, clearExpirationEffects weakening-breath):**
```
 Test Files  6 passed (6)
      Tests  47 passed (47)
   Start at  03:55:36
   Duration  754ms
```

**Control batch 4 (5 files — openHandTechniqueHandler ×2 (no_reactions producer), SaveAttackAoeModal weakening-breath, handlePlainDamage, CharReactions.slow):**
```
 Test Files  5 passed (5)
      Tests  52 passed (52)
   Start at  03:55:44
   Duration  835ms
```

**Control batch 5 (2 files — hitResolution.death-strike (damageDoubled lane channel), hurlThroughHellHandler):**
```
 Test Files  2 passed (2)
      Tests  37 passed (37)
   Start at  03:56:08
   Duration  402ms
```

**ESLint (all 3 edited files, `--max-warnings 0`):**
```
npx eslint src/services/combat/conditions/conditionEffects.js \
           src/services/combat/conditions/conditionEffectsCompute.test.js \
           src/services/combat/conditions/conditionEffects.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check conditionEffects.js` OK; post-edit fold-map audit: EARLY 22 + LATE 27 keys, ZERO residual writes to any deleted field (grep-verified).

---

## Follow-ons (report, don't touch)

- **(A) The save-bundle family sweep (owner short-list — charter hard-gate: semantics question).** `saveType`/`saveDc`/`saveAbility`/`conditionToApply`/`conditionDuration` as FOLDED fields have zero readers (census complete above), but the deletion is not fold-table-scoped: the generic leg (`applyTargetEffect` :719-724) also writes them, #998 pinned the bytes, and `conditionEffects.symbol-discord.test.js:39` + `conditionEffects.clairvoyant.test.js:57` pin the DEFAULTS' existence (`toBeNull()`). The complete cure (generic leg + death_strike/incapacitated/topple folds' bundle legs + the five defaults + those pins) is one owner-adjudicated family pass. The census evidence for the ruling: the save prompts demonstrably route through the pending-prompt lane channel (`SavePromptModal` reads `current.saveType`/`current.condition`; massFearHandler/monster-action lanes build prompts from their OWN params) — the folded bundle was a never-wired parallel channel.
- **(B) Dead-defaults sweep (buildBaseEffects orphans — outside the folded-field unit).** `toppleSaveType`/`toppleSaveDc`/`toppleSaveAbility` (:117-119) — ZERO writers (the topple fold writes saveType/saveDc/saveAbility instead), zero readers. `hexSaveDisadvantage`/`hexSaveDisadvantageAbility` (:107-108) — ZERO writers (the hex_save_disadvantage fold writes saveDisadvantage/saveDisadvantageCount), zero readers. Same census shape as this pass's deleted defaults — one mini-sweep at its turn.
- **(C) Comment-accuracy follow-ons (outside the fence).** `openHandTechniqueHandler.js:304` — the "both enforcement consumers key on this effect key (assertCanAct reaction bucket, conditionEffects riderNoReactions)" claim: the assertCanAct leg is real (:40), the riderNoReactions leg named a dead stamp (deleted this pass) — comment should name assertCanAct as the sole enforcement. `MonsterCardModal.ma1569-…test.jsx:35` header — "condition write + attachedBy + grant log" loose reference (the hitClause lane owns the te-ROW landing; the attachedBy folded field is deleted). `ConditionEffectBadges.ma1012-frozen-grip.test.jsx:67` — dead `riderNoReactions: true` mock field (harmless; the badge guard reads speedReduction).
- **(D) #1234 follow-on (B) is RESOLVED by this pass** — the sibling inert-fold census: the systematic folded-field→reader census across BOTH handler maps is now landed. Findings: 2 further producer-side dead folds (cleave/nick — the #1224 shape) + 2 consumer-absent dead folds (attached/no_reactions — the #1234 shape) + 1 producerless fold (mass_fear) + 8 stripped dead legs inside live folds + the save-bundle family debt (A).
- **(E) #1234 follow-on (C) stands** — the `speed_reduction`/`frozen_grip` `te.value || 10` tails: consumers-present (charSummaryCalc) B5-13 fabricator tails — corrupt-only census at its turn (this pass touched the frozen_grip COMMENT only; the tail is untouched). Same family: damage_bonus `te.value || 0`, ac_penalty `te.value || 2`, pass_without_trace_bonus `te.bonusExpression || '10'` — all untouched (consumer-present, outside the census unit).

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read-verified this pass (the 54-fold enumeration; the 57-field census with the internal-reader correction; the no-dynamic-access + no-stored-state + no-existence-readers re-verifications; the five-caller audit; the per-deletion producer/orphan/pin traces incl. assertCanAct.js:40, handlePlainDamage.js:97/:395, toppleCleanup.js:8/:41, useCharActionsCleave, `_Nick_UsedRound` latch consumers, conditionCtx.hasFaerieFire :927→:196, massFearHandler condition-write internals, classes.json:8881 option lane, monsters.json:38410 frozen_grip producer).
- Fence honored: edited ONLY `conditionEffects.js` + `conditionEffectsCompute.test.js` + `conditionEffects.test.js` (the dispatch-order pin — a test pinning a deleted byte, per the fence's parenthetical). The producers (weaponMasteryHandler/openHandTechniqueHandler/MonsterCardHelpers/massFearHandler/hitResolution/HurlThroughHellModal lanes), the registry (targetEffectDefinitions.js — load-bearing for attached/no_reactions badge fate), and every other lane NOT touched. In-flight lanes untouched (#1233 saveDc/resilient-sphere/CON-fallback + spell data rows; #1235 High Elf / stamp-mechanism). `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): S209 was filed as a census and executed as such — discovery reports are first-class results: 4 fold deletions + 1 producerless fold deletion + 8 field strippings all landed on complete #1234-style traces; the save-bundle family (A) + dead-defaults (B) are reported debts (the former an owner short-list semantics question, the latter a mechanical follow-on). No owner short-list item arose from the deletions themselves.