# fixpass #1177 — S50 fleet-wide recharge-tail census

**Item:** S50 — the fleet-wide `recharge || 'long_rest'`-class builder-tail census (surfaced by #1116 §5.3 item 8).
**Mode:** investigate-first. **The census IS the work.**
**Verdict:** **ZERO guards landed. All 25 in-fence faces → LOG/EXCLUDE (inert display metadata).** The queue's explicit warning is honored: *"Do NOT force 20 guards on a display-metadata contract."* The census proved the contract IS display-metadata — the collected info row's `recharge`/`usesRecharge` field has **no production consumer that reads it for behavior**, because the pressed/rendered row for every census type is the **feature-derived RAW row**, not the collected info row.
**Code changed:** NONE (census-only). Working tree untouched by this pass (the `git status` modifications are #1175/#1176's in-flight sets).

---

## 1. Method (the two governing precedents)

- **#1116 face [b] (damage_aura, LANDED):** the collected `damage_aura.recharge` is **INERT metadata** — *"consumers read the RAW row; no component reads the collected field."* The tail was converted to the honest `|| ''` (damage.js:172, the control below). The census method: **do NOT stop at the builder — trace who reads the collected field.**
- **#1110 (LANDED):** core-handlers' **info-lane defaults are PINNED-INTENTIONAL** — *"display lane, zero writes, dedicated defaults-arm pins."* The `DEFAULTS_CASES` / tranche-1 empty-automation pins (core-handlers-more.test.js:534+, core-handlers.test.js:1046) freeze the exact default envelopes (e.g. `modify_d20_roll → 'initiative_or_short_or_long_rest'`, `wild_magic_tamed → 'long_rest'`). That is the pinned-family contract.

**The census question per face:** (1) what does the tail's field FEED; (2) who READS the collected field (consumer trace, #1116 method); (3) is it game-value-reachable (→ bounded guard) or inert display metadata + pinned family (→ log/exclude).

---

## 2. The reachability linchpin (why collected rows are never pressed)

Two parallel row surfaces exist per character:

- **Feature-derived rows** — `playerStats.{actions,bonusActions,reactions,specialActions}` built by `getActions` (rules-actions.js) from `getFeatures`/`getTraits`/`addFeatFeatures`. Each row's `.automation` is the **RAW disk automation** — `buildItemSummary` (featureCategorizationUtils.js:24-30) preserves `automation: item.automation` verbatim.
- **Collected info rows** — `playerStats.automation.{…}` built by `collectAutomationFromFeatures` → `buildAttackInfo` (the builder tails live here), routed by `automationRouter.js`.

The collected rows reach a press/render lane only through **name-collision-filtered** seams:
- `CharReactions.appendDynamicReactions` (CharReactions.jsx:86-98) — adds a collected reaction **only if its name is NOT already in `playerStats.reactions`**.
- `mergeAutomationSpecialActions` (rules-helpers.js:21-30) — merges a collected specialAction **only if its name is NOT in `playerStats.specialActions`**.
- `buildUniqueSpecialActions` (CharSpecialActions.jsx:147-166) — **filters out** any specialAction whose name collides with `actions`/`bonusActions`/`reactions`/`characterAdvancement`.

`categorizeFeatures` (featureCategorizationUtils.js:103-146) lands **every** feature in some bucket (casting-time map, else the `specialActions` fallback at :74/:97). So every class/race/feat feature of a census type is feature-derived (RAW); its collected twin is dropped by the name-collision filters above. **The pressed row's `.automation` is therefore RAW for every census type — the builder tail never reaches a handler.** (Structural argument; mechanism cited. The only Lane-B rows are collector-only passives like Replenishing Meal — no census face's disk rows exercise it.)

---

## 3. The census table — 25 in-fence faces

Disk authorship from a read-only scan of `public/data/**` + `public/data/2024/**` (scan script: session temp `fixpass-1177-census-scan.mjs`). "ABSENT" = the healthy disk row omits `recharge` (the tail would fire on it IF the collected row were ever read).

| # | Face (file:line) | Type | Tail | Disk authorship | Feeds | Consumer trace (#1116 method) | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | reaction.js:179 | `reaction_debuff` | `\|\| 'long_rest'` | 5 rows, 4 ABSENT (Warding Flare declares) | collected info row | `reactionDebuffHandler:1131 rechargeLabel` — **DISPLAY only**; label collapses every non-`'short_rest'` → `'Long Rest'` (≡ honest absence). Pressed row RAW (feature-derived). | **EXCLUDE** — display-inert (label identical either way) |
| 2 | reaction.js:274 | `beguiling_defenses` | `\|\| 'long_rest'` | 2 rows, 0 ABSENT | collected info row | `beguilingDefensesHandler` — **no field read** (uses `pactMagicRecharge`, a different field). Pressed row RAW. | **EXCLUDE** — no consumer |
| 3 | reaction.js:315 | `searing_vengeance` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | `searingVengeanceHandler` — **no field read** (:262 is a comment). Pressed row RAW. | **EXCLUDE** — no consumer |
| 4 | reaction.js:333 | `illusory_self` | `\|\| 'short_or_long_rest'` | 1 row, 0 ABSENT | collected info row | `illusorySelfHandler:133/146` — **HARDCODED** `'Short or Long Rest'` copy, no field read. Pressed row RAW. | **EXCLUDE** — no consumer |
| 5 | reaction.js:486 | `dread_ambush_damage` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | `dreadAmbushHandler:95` — **HARDCODED** copy, no field read. Pressed row RAW. | **EXCLUDE** — no consumer |
| 6 | attack.js:133 | `attack_rider` | `\|\| 'long_rest'` | 27 rows, **26 ABSENT** (only Rend Mind declares) | collected info row + feat rows via `findProcessedAttackRider` (rules.js:121/230) | **NO consumer reads `attack_rider.recharge`.** Rider lane (attackRollRiders/crusher/shieldBash/grappler/stalkersFlurry/eldritchStrikes/rendMind/attackRollPostDamage) reads trigger/effect/options/damage — never recharge. The `attackRollBonuses:510/521` uses-budget gate reads `bonus.recharge` but `collectWeaponHitBonuses` filters `type === 'damage_bonus'` (NOT attack_rider). | **EXCLUDE** — inert (load-bearing tail, zero readers) |
| 7 | attack.js:209 | `bonus_action_attack` | `\|\| 'long_rest'` | 7 rows, 6 ABSENT (only War Priest declares) | collected info row | `bonusActionAttackHandler:473/476 rechargeLabel` — **DISPLAY only**; the handler carries its **own `\|\| 'long_rest'` default** (bonusActionAttackHandler.js:17-18), so the builder tail is display-redundant (both → `'Long Rest'`). Pressed row RAW. | **EXCLUDE** — display-inert (handler default subsumes) |
| 8 | core-handlers.js:26 | `auto_effect` | `\|\| 'long_rest'` | 11 rows, 6 ABSENT | collected info row | No consumer reads `auto_effect.recharge` (routed to passives; consumers read effect/value). **PINNED family** (#1110). | **EXCLUDE** — pinned + inert |
| 9 | core-handlers.js:76 | `countercharm` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | `countercharmHandler:63` — **HARDCODED** copy. **PINNED family.** | **EXCLUDE** — pinned + inert |
| 10 | core-handlers.js:127 | `steps_of_the_fey` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | No consumer reads the field. **PINNED family.** | **EXCLUDE** — pinned + inert |
| 11 | core-handlers.js:161 | `post_cast_rider` | `\|\| 'long_rest'` | (passive_rule/riderSave lane) | collected info row | `postCastRiderService:142` **reads `rider.recharge`** (collected) → copies into `riderConfig` → `postCastRiderHandler` **IGNORES it** (rides unconsumed). `restRules-longRest:106` reads the **nested** `p.riderSave?.recharge` (a DIFFERENT field the flat builder never emits). **PINNED family.** | **EXCLUDE** — read-but-unconsumed (behaviorally inert) |
| 12 | core-handlers.js:334 | `stroke_of_luck` | `\|\| 'short_or_long_rest'` | 2 rows, 0 ABSENT | collected info row | No consumer reads the field. **PINNED family.** | **EXCLUDE** — pinned + inert |
| 13 | core-handlers.js:347 | `modify_d20_roll` | `\|\| 'initiative_or_short_or_long_rest'` | 1 row, 0 ABSENT | collected info row | No consumer reads the field. **PINNED family** — `DEFAULTS_CASES` pin (core-handlers-more.test.js:545). | **EXCLUDE** — pinned + inert |
| 14 | core-handlers.js:397 | `wild_magic_tamed` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | `wildMagicSurgeHandler` — **HARDCODED** copy. **PINNED family** — `DEFAULTS_CASES` pin (:591). | **EXCLUDE** — pinned + inert |
| 15 | core-handlers.js:523 | `create_thrall` | `\|\| 'long_rest'` | 1 row, 1 ABSENT | collected info row | No consumer reads the field. **PINNED family** — `DEFAULTS_CASES` pin (:674). | **EXCLUDE** — pinned + inert |
| 16 | core-handlers.js:592 | `phantasmal_creatures` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | Per-spell free-cast lane (`spellPreparationService.perSpellFreeCastAvailable`) reads `freeCastSpells`/`usesMax` — **NOT recharge**. **PINNED family** — `DEFAULTS_CASES` pin (:725). | **EXCLUDE** — pinned + inert |
| 17 | core-handlers.js:611 | `shadow_arts` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | Per-spell free-cast lane reads `freeCastSpells`/`usesMax` — **NOT recharge**. **PINNED family.** | **EXCLUDE** — pinned + inert |
| 18 | core-handlers.js:645 | `celestial_revelation` | `\|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | `celestialRevelationHandler:149-156` **SYNTHESIZES its own row** (`recharge: 'long_rest'` literal) for the confirm lane — never reads the builder's. **PINNED family** — `DEFAULTS_CASES` pin (:740). | **EXCLUDE** — pinned + inert |
| 19 | initiative.js:14 | `initiative_action` | `\|\| 'long_rest'` | 5 rows, 4 ABSENT | collected info row | `useInitiativeEffects:331/346` reads `.effect` (wild_shape_regen / regain_bardic), **NOT recharge**. No other reader. | **EXCLUDE** — inert |
| 20 | temp.js:32 | `temp_buff` | `pickDefault(…'long_rest')` | 31 rows, **26 ABSENT** | collected info row | `buffHandler:37/318` — **GAME-VALUE gate** (`recharge === 'long_rest' && !uses` → once-per-LR refusal; `isLongRestFlightBuff`). **BUT the pressed temp_buff row is ALWAYS RAW** (structural argument §2): class/race rows name-collide or bucket-filter; the two feat rows (Blink Steps, Improved Dash — both `casting_time '1 action'`) land RAW in `playerStats.actions` and their merged collected twin is filtered by `buildUniqueSpecialActions`. The gate-design rows (Draconic Flight, Heavenly Wings) **declare** `'long_rest'` on disk → RAW carries it. Tail production-inert. | **EXCLUDE** — inert (game-value consumer exists but never sees the collected row). **WATCH-ITEM:** the only in-fence face with a game-value consumer — if the merge/filter mechanics ever change, re-trace. |
| 21 | temp.js:188 | `dragon_wings` | `\|\| 'long_rest'` | 2 rows, 0 ABSENT | collected info row | `handleDragonWings` — **no field read**. Pressed row RAW. | **EXCLUDE** — no consumer |
| 22 | class-feature-handlers.js:116 | `clouds_jaunt` | `\|\| 'long_rest'` | (custom-feature lane; no stock disk row) | collected info row | `cloudsJauntHandler` — **no field read**. | **EXCLUDE** — no consumer |
| 23 | bardic.js:44 | `bardic_inspiration` | `usesRecharge: \|\| 'long_rest'` | 5 rows, 0 ABSENT | collected info row | **`usesRecharge` has ZERO production consumers** (fleet grep: builder + tests only). | **EXCLUDE** — inert (field nobody reads) |
| 24 | starry.js:51 | `cosmic_omen` | `usesRecharge: \|\| 'long_rest'` | 1 row, 0 ABSENT | collected info row | `cosmicOmenHandler:41` — **HARDCODED** copy. `usesRecharge` — **ZERO consumers**. | **EXCLUDE** — inert |
| 25 | combatSuperiority.js:64 | `combat_superiority` | `usesRecharge: \|\| 'short_rest'` | 2 rows, 0 ABSENT | collected info row | `buildCombatSuperiorityAction` (useAttackDamageResolution.js:1101-1111) reads `saveDc`/`saveAbility` — **NOT usesRecharge**. `usesRecharge` — **ZERO consumers**. | **EXCLUDE** — inert |

**Control (already landed, NOT a census face):** damage.js:172 `damage_aura` — `recharge: auto.recharge || ''` (#1116 face [b], the honest-absence idiom). Its consumer (`turnStartEffects`) reads the RAW row. This is the shape every in-fence face above resolves to.

---

## 4. Out-of-fence siblings discovered by the census (RECORD-ONLY — NOT touched)

The dispatch fence enumerates 9 builder files; the queue's S50 line enumerates the same 9. A fleet grep surfaced **additional same-family tails in files outside the fence**. They are recorded here for orchestrator triage, **not** adjudicated or edited by this pass:

| File:line(s) | Type(s) | Consumer status (quick trace) | Triage |
|---|---|---|---|
| **spell.js:18** | `free_spell` | **FEEDS `spellPreparationService` `entry.recharge` recharge-pool gate (:103/:205/:711) — a GAME-VALUE consumer.** Row-source lane (builder vs rules.js code-synth) + reachability need a dedicated census. | **Owner short-list / Class A census-first** — out-of-fence; the ONE sibling that is NOT obviously inert. |
| **spell.js:44** | `fey_reinforcements` | Same `FREE_CAST_ENTRY_TYPES` gate as free_spell. | Same as above. |
| **spell.js:80** | `dragon_companion` | Same `FREE_CAST_ENTRY_TYPES` gate. | Same as above. |
| spell.js:60 | `contact_patron` | Not a free-cast entry type; no field reader found. | Likely inert — census-first if dispatched. |
| healing.js:63/121/156 | `healing`/`healing_pool`/`self_healing` | `healingHandler:692/698/699/1032/1042/1043` — **DISPLAY** copy (`recharge === 'long_rest' ? 'Long/Short Rest'`). Pressed row RAW. | Display-metadata — census-first (mirror of the in-fence verdict). |
| healing.js:176/194 | `usesRecharge` (×2) | `usesRecharge` — ZERO consumers. | Inert. |
| healing.js:225 | (usesRecharge/recharge) | — | census-first. |
| diverse.js:22 | `extra_action` | `extraActionHandler:74/130 rechargeLabel` — **DISPLAY**, handler-side `\|\| 'Short Rest'` default **PINNED** (extraActionHandler.js:15-21 comment). | Display-metadata, pinned default. |
| diverse.js:9 | `divine_intervention` | `divineInterventionHandler` — hardcoded copy. | Inert. |
| save.js:54 | `save_attack` (via `withAutoDefaults` SAVE_ATTACK_DEFAULTS) | `saveAttackHandler:256/277` — **DISPLAY + rage-payment gate** (`long_rest_or_expend_rage`). Same tail family through the shared `infoDefaults.js` helper. | census-first — out-of-fence; has a game-value leg. |
| elemental-handlers.js:13/30/49/63/79 | `fire_burn`/`frosts_chill`/`hills_tumble`/`stones_endurance`/`storms_thunder` | No field reader found (giant-ancestry handlers use hardcoded copy). | Likely inert — census-first. |
| sorcery.js:40 | `sorcery_aura` | No field reader found. | Likely inert. |
| conditional.js:74 | `passive_rule` | No field reader found. | Likely inert. |
| resource.js:36 | (resource_restoration/natural_recovery) | No field reader found. (resource.js:11-12 are `recharge_short_rest`/`recharge_long_rest` — DIFFERENT fields, already honest `''`.) | Likely inert. |

**Note on the fence:** spell.js / healing.js / diverse.js / save.js / elemental-handlers.js / sorcery.js / conditional.js / resource.js are **not** in the #1177 fence. The three `FREE_CAST_ENTRY_TYPES` tails (spell.js free_spell/fey_reinforcements/dragon_companion) are the only out-of-fence siblings with a confirmed game-value consumer (`spellPreparationService`) — they are the highest-priority follow-on, but they belong to a dedicated census, not this pass.

---

## 5. Guards applied

**NONE.** The census resolved all 25 in-fence faces to inert display metadata (#1116 shape) and/or the pinned info-lane family (#1110 shape). Forcing guards would violate the queue's explicit warning and the no-fallback-law's own exclusion for *"pinned intentional contracts."* The collected `recharge`/`usesRecharge` field is a display/metadata lane whose only behavioral readers sit on the RAW row, which the tails never touch.

---

## 6. Pin handling

**All pins UNTOUCHED** (excluded faces — the pinned defaults-arms are the contract, per the dispatch PINS section). The core-handlers `DEFAULTS_CASES` (core-handlers-more.test.js:534+) and tranche-1 empty-automation pins (core-handlers.test.js:1046) remain the frozen contract. No corrupt-face pins were created (no faces guarded).

---

## 7. Verification — RAW numbers

No code changed → all runs are byte-identity controls (expected green).

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | In-fence builder families + defaults-arm pins (reaction/attack/core-handlers/core-handlers-more/initiative/temp/class-feature-handlers/bardic/starry/combatSuperiority `.test.js`) | **10** | **189** | **0** |
| 2 | Consumer lanes #1 (buffHandler.basic-effects, reactionDebuffHandler.earlyExits, bonusActionAttackHandler, extraActionHandler, postCastRiderService, earlyReturns-generic canary) | **6** | **122** | **0** |
| 3 | Consumer lanes #2 (saveAttackHandler.handle, saveAttackHandler.handle-2, healingHandler, healingHandler.targeted, restRules-longRest, spellPreparationService) | **6** | **137** | **0** |

- **Run 1:** `Test Files 10 passed (10) · Tests 189 passed (189)` (521ms)
- **Run 2:** `Test Files 6 passed (6) · Tests 122 passed (122)` (814ms)
- **Run 3:** `Test Files 6 passed (6) · Tests 137 passed (137)` (894ms)
- **Canary:** `earlyReturns-generic.test.js` green (run 2).
- **Full suite:** NOT run (orchestrator owns the checkpoint sweep), per dispatch.

**Lint:** `npm run lint` (full, `--max-warnings 0`) — **CLEAN, zero warnings, zero errors.** No foreign transients from #1175/#1176's in-flight lanes surfaced.

---

## 8. Follow-ons triaged per the charter

| Follow-on | Charter class | Disposition |
|---|---|---|
| **spell.js free_spell/fey_reinforcements/dragon_companion `recharge` tails → `spellPreparationService` `entry.recharge` game-value gate** | **Class A census-first** (potential no-fallback face — the ONE out-of-fence sibling with a confirmed game-value consumer) | **Out-of-fence for #1177.** Dispatch a dedicated census (row-source lane: builder vs rules.js code-synth; reachability). Owner short-list if the row-source is load-bearing. |
| save.js:54 `save_attack` tail (via `withAutoDefaults`) → `saveAttackHandler` display + rage gate | Class A census-first | Out-of-fence. Census-first (same tail family through the shared helper; has a game-value leg). |
| healing.js / diverse.js / elemental-handlers.js / sorcery.js / conditional.js / resource.js tails | Class A census-first (likely inert display-metadata) | Out-of-fence. Low priority — quick traces found no field readers (display/hardcoded copy only). |
| temp.js:32 `temp_buff` — the only in-fence face with a game-value consumer (buffHandler) | Informational / WATCH-ITEM | Excluded this pass (collected row never pressed — structural argument §2). If the merge/filter mechanics (mergeAutomationSpecialActions / buildUniqueSpecialActions / appendDynamicReactions) ever change, re-trace before any Lane-B temp_buff row can reach buffHandler. |
| post_cast_rider flat-`recharge` vs restRules-longRest nested-`riderSave.recharge` shape mismatch (restRules-longRest.js:106 reads `p.riderSave?.recharge`; the flat builder never emits `riderSave`) | Informational (possible pre-existing gap, NOT a tail-fabrication face) | Logged, not triaged — out of S50 scope (the census is about the tail feeding a consumer; here the consumer reads a different field). Owner discretion. |

---

## 9. Bottom line

The S50 fleet is a **display-metadata contract**, exactly as the queue suspected. All 25 in-fence `recharge`/`usesRecharge` builder tails feed a collected info row whose field **no production consumer reads for behavior** — the pressed/rendered row for every census type is the feature-derived RAW row (name-collision + bucket-filter mechanics), and the handler/service consumers that do read `.recharge` sit on that RAW row (#1116 damage_aura shape) or are hardcoded/display-only. The 11 core-handlers faces are additionally the **#1110 pinned info-lane family** (frozen `DEFAULTS_CASES`/tranche-1 pins). **Zero guards; zero code changes; pins untouched; all controls green; lint clean.** The only genuinely game-value-reachable members of the wider tail family are the **out-of-fence** spell.js free-cast trio (→ `spellPreparationService`), filed as a dedicated census-first follow-on.