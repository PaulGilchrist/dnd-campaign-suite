# fixpass #1233 — S138: saveDc:'ability' family book-verify + resilient-sphere dead block + CON-fallback guard

**Executor:** LOCAL subagent, fixpass #1233. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md:25` (S138 — surfaced by #1179's follow-ons 1+4).
**Predecessor records read at current bytes:** `.opencode/plans/resolved/fixpass-1179-data-authoring-2.md` (the S117 book-superseded DC correction shape + follow-ons 1/4) + `.opencode/plans/fixpass-1216-addle-constant-spellthief-flip.md` (the item-26a spellThief fabrication-blessing flip precedent face (c) cites; its follow-on 2 reserved the CON-fallback family for S138).
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run. **The book governed PER FACE — no hint-copying** (the dispatch's "likely saveDc:'spell_save_dc'" hint was independently re-derived per face from the book text + the general rule before landing).

---

## COLD-DISK GATE (pre-edit, binding)

`curl -s --max-time 2 http://localhost:80/` → **HTTP 000, curl exit 7 (connection refused — no listener)** — cold-disk verified BEFORE any data edit. All four data hunks proceeded.

---

## [FACE (a)] the saveDc:'ability' family — **LANDED: Class B data correction, ALL FOUR FACES DIVERGE**

### Current-bytes census (pre-edit)

| Row | File:line (pre-edit) | automation saveDc face |
|---|---|---|
| flesh-to-stone | public/data/spells.json:4551 | `{type:'flesh_to_stone', saveType:'CON', saveDc:'ability', saveAbility:'CON'}` |
| forcecage | public/data/spells.json:4706 | `{type:'forcecage', saveDc:'ability', saveAbility:'CHA', duration:'1 hour', concentration:false, ruleset:'5e', range:'100 feet'}` |
| flesh-to-stone | public/data/2024/spells.json:5716 | identical to the 5e twin |
| forcecage | public/data/2024/spells.json:5895 | identical shape, 2024 duration/concentration/ruleset |

Resolution lane: `buildSaveDc` (src/services/automation/common/savePrompt.js:36-59) — `saveDc:'ability'` → `8 + getAbilityModifier(saveAbility) + prof` (:41-47); `saveDc:'spell_save_dc'` → `playerStats.spellAbilities.saveDc` (:48-55, the app's canonical caster-DC token — 13 uses in the 5e file + 19 in the 2024 file pre-pass).

### Consumer census (where the blocks actually resolve)

ALL FOUR blocks are **consumer-dead on the saveDc face** — the name-keyed service arms intercept every cast before the generic arm can consume the disk block:

- **flesh-to-stone:** chain arm `handleFleshToStone` (triggerSpells.js:92-98, name-keyed) runs at execution/index.js:420 — BEFORE `handleGenericAutomation` (:1190) — and always matches "flesh to stone" → `{handled:true}` stops the chain. The service (`fleshToStoneService.js:16-21`) synthesizes its OWN envelope: `{type:'flesh_to_stone', saveDc: <NUMERIC spellSaveDc>, saveType:'CON', saveAbility:'CON'}` where `spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (prof || 2)` (:7) — **the caster's real spell save DC**. The disk block's fields are never read (the service reads only `spell.name` / `spell.level`). The synthesized `saveAbility:'CON'` is inert (numeric saveDc → buildSaveDc's numeric branch).
- **forcecage:** chain arm `handleForcecage` (triggerSpells.js:379-388) at index.js:472 → `forcecageService.js:30-42` synthesizes `{type:'forcecage', saveDc:'ability', saveAbility:'CHA', ...diskRow(hardcoded per-edition literals), range: spell.range}` — **saveDc/saveAbility/duration/concentration/ruleset are ALL hardcoded in the service; the disk block is never read** (only `spell.name`/`spell.level`/`spell.range` top-level). The handler's `resolveForcecageDc` (forcecageHandler.js:421-427) then OVERRIDES: `if (auto.saveDc === 'ability' && playerStats.spellAbilities?.saveDc != null) dc = playerStats.spellAbilities.saveDc` → **the player-lane DC resolves to the caster's real spell save DC** (book-true); the 8+CHA+prof buildSaveDc output survives only when `spellAbilities.saveDc` is null (no player class casting Forcecage lacks one).
- Neither spell is in SERVICE_HANDLED_SPELLS (triggerSpells.js:42-71), but the name-keyed arms make the generic arm unreachable regardless (the #1179 imprisonment shape).

### Book verification — per face (4 faces, multi-source, this pass)

**Face 1 — Flesh to Stone 2014** (public/data/spells.json): "If the target's body is made of flesh, the creature must make a **Constitution saving throw**." — 8 sources: DDB "Basic Rules (2014), pg. 243" (FETCHED via search) + PHB BnW OCR flipbook (p:223 printing) + RollQuest 2014 + PlaneFoundry + RuneRollers ("Player's Handbook (2014)") + Tavernsong + OldMurmur + Talewrite — byte-identical text. Classes: **Warlock, Wizard** (DDB + RollQuest + PlaneFoundry + RuneRollers + Tavernsong + OldMurmur + Talewrite — MATCHES the app row's `classes`). **No fixed-ability DC clause in the spell text.**

**Face 2 — Flesh to Stone 2024** (public/data/2024/spells.json): "The target makes a **Constitution saving throw**. On a failed save, it has the Restrained condition..." — dnd2024.wikidot.com/spell:flesh-to-stone (FETCHED, "Source: Player's Handbook") — *Level 6 Transmutation (**Druid, Sorcerer, Wizard**)* — MATCHES the app row. **No fixed-ability DC clause.**

**Face 3 — Forcecage 2014** (public/data/spells.json): "If the creature tries to use teleportation or interplanar travel to leave the cage, it must first make a **Charisma saving throw**." — 7 sources: DDB "Basic Rules (2014), pg. 243" (FETCHED) + Thieves Guild ("Player's Handbook [5th Edition](page 243)", "Save: Charisma") + thedragonstable + RollQuest 2014 + PlaneFoundry + Silvarian's Notes + spiralworlds. Classes: **Bard, Warlock, Wizard** (all — MATCHES the app row). **No fixed-ability DC clause.**

**Face 4 — Forcecage 2024** (public/data/2024/spells.json): "it must first make a **Charisma saving throw**" — dnd2024.wikidot.com/spell:forcecage (FETCHED, "Source: Player's Handbook") — *Level 7 Evocation (**Bard, Warlock, Wizard**)* — MATCHES the app row. **No fixed-ability DC clause.**

**The general DC rule (both editions):** PHB'14 p.205 — "The DC to resist one of your spells equals **8 + your spellcasting ability modifier** + your proficiency bonus + any special modifiers" + "The spell specifies the ability that the **target** uses for the save" (DDB Basic Rules 2014 Spellcasting chapter — FETCHED + archive.org full-PHB djvu transcription + rpg.stackexchange ×3 byte-identical citations); 2024: "Spell save DC = 8 + spellcasting ability modifier + Proficiency Bonus" (#1179's 4-source verification — DDB Basic Rules 2024 ×2 + Roll20 2024 — the same general rule). **The book grants the CASTER's spellcasting ability to the DC — never a fixed ability score.**

**Class-ability backstop (app's own data, read-only):** classes.json/2024/classes.json `spell_casting_ability` — Bard=Charisma, Druid=Wisdom, Sorcerer=Charisma, Warlock=Charisma, Wizard=Intelligence (both editions). **CON is no class's spellcasting ability in either edition**; CHA fits Forcecage's Bard/Warlock but **never its Wizard (INT)**.

### Verdicts (per face)

- **Flesh to Stone (BOTH editions): DIVERGENCE → Class B.** The row's `saveDc:'ability'` + `saveAbility:'CON'` fabricates DC = 8+CON+prof — an ability **no rule grants** this spell's DC (casters: 5e Warlock/CHA + Wizard/INT; 2024 Druid/WIS + Sorcerer/CHA + Wizard/INT — CON fits none). The book-supported shape is `saveDc:'spell_save_dc'` (the canonical caster-DC token; buildSaveDc:48-55 resolves it to `playerStats.spellAbilities.saveDc` — the SAME source the flesh-to-stone service already synthesizes at :7). `saveType:'CON'` STAYS (book-true target save). `saveAbility:'CON'` is REMOVED: its only resolution-lane meaning (buildSaveDc:42's DC-ability source under `'ability'`) dies with the token, and keeping it would leave a fixed-DC-source claim on disk that contradicts both the book and the new token — the canonical `spell_save_dc` shape is 21-of-22 rows WITHOUT saveAbility (the lone outlier, Counterspell, is inert + filed as follow-on 3).
- **Forcecage (BOTH editions): DIVERGENCE → Class B.** `saveDc:'ability'` + `saveAbility:'CHA'` fabricates DC = 8+CHA+prof — wrong for the **Wizard (INT)** caster (CHA fits only 2 of the 3 classes). Book-supported shape: `saveDc:'spell_save_dc'`; `saveAbility:'CHA'` removed (same reasoning). The block carries no `saveType` (the book's target save is CHA) — a completeness gap OUTSIDE the queue's saveDc-face scope; recorded as follow-on 4, NOT authored (markers-only).
- **Behavior: ZERO change.** The fix is data-truth alignment (the S117 shape: "the token now NAMES the DC the lane synthesizes") — the live lanes already resolve the caster's real spell save DC (flesh-to-stone service :7 numeric synth; forcecage handler :423-425 override). The disk tokens now agree with what the lanes compute.
- **Routing census: invisible** — the flips fill EXISTING automation.type blocks (no row added/removed, no type changed): earlyReturns-generic consumed stays 45/78 (ran green; same logic as #1179's imprisonment flip note).

### Exact diff (the four hunks — markers-only)

```diff
--- a/public/data/spells.json (5e)
@@ flesh-to-stone (:4551)
         "automation": {
             "type": "flesh_to_stone",
             "saveType": "CON",
-            "saveDc": "ability",
-            "saveAbility": "CON"
+            "saveDc": "spell_save_dc"
         }
@@ forcecage (:4704)
         "automation": {
             "type": "forcecage",
-            "saveDc": "ability",
-            "saveAbility": "CHA",
+            "saveDc": "spell_save_dc",
             "duration": "1 hour",

--- a/public/data/2024/spells.json
@@ flesh-to-stone (:5716)  — identical hunk to the 5e twin
@@ forcecage (:5893)
         "automation": {
             "type": "forcecage",
-            "saveDc": "ability",
-            "saveAbility": "CHA",
+            "saveDc": "spell_save_dc",
             "duration": "Concentration, up to 1 hour",
```

JSON validity: both files re-parsed clean (343 / 394 rows — counts unchanged). `git diff` verified: exactly these 4 hunks are mine in the data files (see GIT STATE NOTE for the foreign pre-existing hunks).

---

## [FACE (b)] resilient-sphere dead block — **KEEP-WITH-EVIDENCE: the block is NOT 100% dead**

### Trace at the 100%-sure bar (current bytes)

The disk blocks (5e `resilient-sphere` spells.json:8706 / 2024 `otilukes-resilient-sphere` :9751): `{type:'resilient_sphere', saveDc:'ability', saveType:'DEX', duration:'…'}`.

Every consumer classified:

1. **`resilientSphereService.js:41` — LIVE on `duration`:** `duration: spell.automation?.duration` — the service threads the block's duration onto the synthesized handler envelope. The handler's #1089 Class A validate-first guard (`resilientSphereHandler.js:164-165` → `refuseMissingResilientSphereDuration` :48-58) **REFUSES the cast with zero writes** when the duration is absent. Deleting the block (or its duration field) would break the #1089 lane: every resilient-sphere cast refused. **The block is load-bearing on this field.**
2. **Generic arm — DECLINED:** `handleGenericAutomation` (triggerSpells.js:513-529) gates on `!SERVICE_HANDLED_SPELLS.has(spellNameLower)` — "otiluke's resilient sphere" + "resilient sphere" ARE in the set (:44). Double-shielded: the name-keyed chain arm `handleResilientSphere` (index.js:460) intercepts before :1190 regardless. The block's `saveDc:'ability'`/`saveType:'DEX'`/`type` fields are NEVER consumed — the service synthesizes `saveDc` NUMERIC (`metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (prof || 2)` — :21, the caster's real spell save DC) + hardcodes `saveType:'DEX'` (:32).
3. **Collector/ROUTES — spells never enter:** `allFeatures` (rules.js:497-503) = the playerStats action channels (class features + race traits + feats) — spell rows are NOT in them; the ROUTES 'resilient_sphere' entry (automationRouter.js:187) + the save.js:197 builder are exercised only by synthetic fixtures (automationCollector.types.test.js:73 is a routing census over `makeFeature`, not a disk consumer).
4. **Runtime-effect lanes — different concept:** automationPassives.js:367-383 / concentrationService.js:439 / targetEffectDefinitions.js:1096 read the `resilient_sphere` EFFECT (stamped by the handler at runtime), not the disk block.

### Verdict

**KEEP-WITH-EVIDENCE — no delete, no edits, no pin handling** (nothing deleted → nothing to record). #1179's own caveat governs: "or keep if the service lane is proven to read it" — **proven** (duration, consumer 1). #1179's finding on the OTHER faces is confirmed at current bytes (saveDc/saveType/type consumer-dead — consumer 2), but the block-as-a-whole survives on its duration field, so the Class E delete bar ("100% dead") is NOT met.

**Observation (recorded, not acted):** the block's `saveDc:'ability'` token describes neither what the service synthesizes (the caster's real spell save DC — :21) nor the book's general rule; an S117-shape alignment of that dead token ('spell_save_dc') would be data-truth-only (zero consumers) — a trivial future follow-on if the owner wants it. NOT queued: face (b) is the dead-block question, and the field is invisible to every consumer.

---

## [FACE (c)] the `|| 'CON'` fallback — **KEEP-WITH-EVIDENCE: the dispatch's premise is FALSIFIED at current bytes**

### Location + the census question

Site: `buildSaveDc` — src/services/automation/common/savePrompt.js:42 `let ability = auto.saveAbility || 'CON';` (the `'ability'` branch's DC-ability default). (#1216's follow-on 2 also names :65 `config.saveType || 'CON'` — a DIFFERENT face: the prompt-payload saveType default, not the saveDc resolution; the queue's census question is the saveDc-family CON default. :65 noted, not in this face's scope.)

#1179's report-only note ("post-S117 NO live-consumed row relies on it") was **spells.json-scoped** — its census section enumerated only the spell family. Verified at current bytes repo-wide (every disk row with `saveDc:'ability'` and NO `saveAbility`, across ALL of public/data/**):

| Row | Live consumer of the CON default? | Trace |
|---|---|---|
| 5e races.json Dragonborn **Breath Weapon** (traits[1], save_attack) | **YES — LIVE** | RAW disk channel: CharActions.jsx:163 (`playerStats.actions`) → useCharActionsAutomation.js:566 `executeHandler(action)` → index.js:698 `auto = action.automation` (disk bytes) → saveAttackHandler.js:551 `buildSaveDc(auto)` → CON default → 8+CON+prof. Book (5e PHB): "The DC for this saving throw equals **8 + your Constitution modifier** + your proficiency bonus" → **value book-correct, but ONLY by coincidence** — the row lacks an explicit `saveAbility:'CON'`. |
| 2024 races.json Dragonborn **Breath Weapon** (traits[1]) | **YES — LIVE** | Same lane. Book (2024 PHB): "DC 8 plus your **Constitution** modifier and Proficiency Bonus" → book-correct-by-coincidence. |
| 2024 races.json Aasimar **Necrotic Shroud** (traits[7].automation[0], save_attack) | **YES — LIVE, BOOK-WRONG** | Same lane (array automation → executeHandler :707-725 picks the actionable save_attack entry; routed to bonusActions by resolveCastingTime CLA-218). Book: "DC 8 plus your **Charisma** modifier and Proficiency Bonus" → the CON default produces 8+CON+prof — **a live book-wrong DC on a pressable action row**. (The PICKER lane — traits[4] 'celestial_revelation' → celestialRevelationHandler.applyNecroticShroud :124-130 — synthesizes an explicit `saveAbility:'CHA'` automation, pinned CLA-239 conditionHandler-necroticShroud.test.js:106; the direct save_attack row is a SECOND live producer the picker lane does not cover.) |
| resilient-sphere ×2 (spells) | NO | Service synthesizes numeric DC (face (b) consumer 2); generic arm declines. |
| 2024 classes.json Monk/Warrior-of-Mercy **Hand of Harm** (reaction_damage) | NO | reactionDamageHandler.js:809-810 stamps `saveAbility` BEFORE buildSaveDc (`playerStats.class?.name === 'Monk' ? 'WIS' : 'CON'` — CLA-158; the feature is Monk-exclusive → WIS). |
| 2024 + 5e classes.json **Avenging Angel** ×2 (avenging_angel) | NO | avengingAngelHandler.js:189 hardcodes `buildSaveDc({ saveDc: 'ability', saveAbility: 'Charisma' }, …)` — the row's missing saveAbility never reaches the fallback. |

### Verdict

**KEEP-WITH-EVIDENCE — the fallback stays; the pin stays; the guard/retire is filed as a follow-on.**

- The dispatch's premise ("NO live-consumed row relies on it") is **falsified repo-wide**: 3 live disk rows reach `buildSaveDc` with `saveDc:'ability'` + no `saveAbility` (the RAW-channel trace above — CharActions renders `playerStats.actions`, the disk channel, NOT the builder output; the builder's own CON defaults — save.js:27-30/:49 — are a SEPARATE lane, #1216's follow-on F1).
- **Guarding/retiring per B5-13 now would REGRESS two book-correct casts** (Dragonborn Breath Weapon ×2 would hit a loud refusal instead of their book-correct 8+CON+prof DC). The migration those rows need — explicit `saveAbility` authoring — lives in **races.json, OUTSIDE this pass's fence** ("NEVER edit any other file"; the fence names the saveDc resolution lane + the resilient-sphere block site + the CON-fallback site + the four spell rows' data files + their test files).
- **The #1216 spellThief parallel does NOT hold:** that `|| 'INT'` tail was **corrupt-only** (the sole disk row authors `saveType:'INT'` explicitly — the tail never fired on healthy data, so flipping to refusal was zero-behavior-change). This fallback **fires on healthy disk data** — a different situation the charter's intake discipline routes to the owner: "divergent or ambiguous instances return to the owner" + hard gate 4 (behavior change not derivable from an existing ruling).
- The pin (savePrompt.test.js:98 "defaults to CON ability when saveAbility is not set") **stays** — it documents a load-bearing contract until the races.json migration lands; flipping it now would bless a refusal on 3 live rows. Recorded as **pinned-intentional-by-census**: the charter's Class A exclusion applies on its own terms (the fallback is not corrupt-only; it is load-bearing on 3 healthy rows, one of which it serves book-wrong).
- savePrompt.js: **ZERO edits this pass** (the fence permitted the site; the census verdict is keep).

---

## Pins flipped/added (strongest form — never delete-a-test-to-pass)

| # | File | Action |
|---|---|---|
| 1 | forcecageService.test.js disk-canon (:95-111 pre-edit) | **FLIPPED** — `saveDc 'ability'` → `'spell_save_dc'`; `saveAbility 'CHA'` → `toBeUndefined()`; the `AUTO` full-equality (`toEqual(AUTO[...])`) replaced with an explicit full disk-shape pin (type/saveDc/saveAbility-absence/duration/concentration/ruleset/range — every field, no indirection); the AUTO literal KEPT as the SERVICE-envelope fixture (the envelope tests :138/:161 pin `triggerForcecage`'s output — the service hardcodes 'ability'+'CHA', unchanged) with a 17-line divergence comment (service literal vs book-true disk token; the handler override aligns the player lane; aligning the service = follow-on 2); stale line-number cites de-referenced (#1216 discipline); test titles record the flip. Mutant-proven (M2). |
| 2 | fleshToStoneService.test.js disk-canon (:55-68 pre-edit) | **ADDED** (both editions — the test is `it.each` over both datasets) — `automation.type 'flesh_to_stone'` + `saveType 'CON'` + `saveDc 'spell_save_dc'` + `not.toHaveProperty('saveAbility')` with the per-edition class-ability reasoning comment. The pre-existing pin covered only level + `dc.dc_type` — the new bytes are now locked at the consumer boundary. Mutant-proven (M1). |
| 3 | useAreaEffectHandlers.forcecage-envelope.test.js | **TITLE/COMMENT TRUTHFULNESS ONLY** — assertions byte-identical (the committed envelope = the SERVICE literal 'ability'+'CHA', which the test's ENVELOPE_ROWS pin correctly; the disk precondition :142-145 is `toMatchObject` on duration/concentration — unaffected). The it() title's "byte-equal to the ruleset's disk-row envelope" claim + a new ENVELOPE_ROWS comment record the S138 saveDc-face divergence (disk = 'spell_save_dc'; service = pre-S117 literal; the handler override aligns the resolved DC). Ran green (4 tests). |
| — | savePrompt.test.js:98 (the CON-default blessing pin) | **KEPT UNEDITED** — face (c) verdict keep-with-evidence; the pin documents a load-bearing contract (3 live rows) until the races.json migration lands. Recorded, not flipped. |
| — | resilientSphereService.test.js / resilientSphereHandler.test.js | **KEPT UNEDITED** — face (b) no-op; the fixtures (service.test.js:154 mirrors the disk block shape; handler.test.js:188 corrupt-action fixture) stay true to disk. |

**Mutants (pin strength proven, reverted, residue-grep clean):**
- **M1:** 5e flesh-to-stone reverted to the OLD shape (`saveDc:'ability'` + `saveAbility:'CON'`) → fleshToStoneService.test.js **1 failed / 20 passed** (the disk-canon pin reddens). Reverted.
- **M2:** 5e forcecage reverted to the OLD shape → forcecageService.test.js **1 failed / 15 passed** (the disk-canon pin reddens). Reverted.
- Residue check: zero `saveAbility` residue in either data file's edited rows; the only remaining `"saveAbility": "CHA"` hits (spells.json:2346 / 2024:3107) are the **pre-existing Counterspell outlier rows** (follow-on 3) — `git diff` confirms exactly 4 `saveAbility` deletion lines = my 4 hunks.

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Migrated pins + handler lanes: forcecageService + fleshToStoneService + forcecageHandler + forcecageHandler.teleport-gate + fleshToStoneHandler | 5 | 94 | **0** |
| 2 | Queue controls: imprisonmentService (#1179 S117) + savePrompt + savePrompt.auto-resolved-save (save-DC lanes) + spellThiefHandler (#1216 flip precedent) | 4 | 88 | **0** |
| 3 | Census + face (b): earlyReturns-generic + resilientSphereService + resilientSphereHandler | 3 | 44 | **0** |
| 4 | Sibling census + save-DC lanes: earlyReturns-noDamage.arm-reachability.census + attackLane-cast-row-count + savePrompt.consumerless-resolution + savePrompt.save-result-attribution | 4 | 33 | **0** |
| M1 | MUTANT 1 — 5e flesh-to-stone old shape restored | 1 | 21 | **1** (REDDENS as designed; reverted) |
| M2 | MUTANT 2 — 5e forcecage old shape restored | 1 | 16 | **1** (REDDENS as designed; reverted) |
| 5 | FINAL consolidated — all 17 affected + control files in one run | 17 | 263 | **0** |

- First-run note: batch 1's first attempt hit a SYNTAX error (an apostrophe in a describe title I had just written — "rows'" inside a single-quoted string); fixed before any test semantics ran (not a test failure; the 4 other files in that batch passed 78/78 on the broken run).
- **Lint:** `npx eslint <3 edited test files> --max-warnings 0` → CLEAN (exit 0).
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign — unchanged).
- **JSON validity:** both data files re-parsed clean after every edit + after mutant revert (343 / 394 rows).
- **Files changed (exactly 5 — all in-fence):**
  - `public/data/spells.json` (face (a) — 2 hunks: flesh-to-stone + forcecage)
  - `public/data/2024/spells.json` (face (a) — 2 hunks: flesh-to-stone + forcecage)
  - `src/services/rules/features/forcecageService.test.js` (pin flip — "their test files")
  - `src/services/rules/features/fleshToStoneService.test.js` (pin addition — "their test files")
  - `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.forcecage-envelope.test.js` (title/comment truthfulness — a forcecage-row test file; assertions byte-identical)
- **Fence honored:** savePrompt.js ZERO edits (face (c) keep); forcecageService.js / fleshToStoneService.js / resilientSphereService.js / forcecageHandler.js ZERO edits (service lanes out of fence — follow-ons); in-flight lanes (#1229: telekineticShoveHandler / automationInfoBuilder family / combatSuperiorityUtils / conditionEffects; #1232: holyAura) UNTOUCHED; automationInfoBuilder tests not run (fixture-driven — no live spells.json import per #1179's record; #1229's fence); `public/campaigns/**` never touched; git read-only.

## GIT STATE NOTE (for the orchestrator's checkpoint)

`public/data/2024/spells.json` carries, IN ADDITION to my 2 hunks, **pre-existing uncommitted foreign hunks**: the `aura-of-vitality` `casting_time: "Action"` addition (:837 — #1187 lineage) + the Stone Skin `protection_from_energy` automation-face removal (:12600 — #1206 S126, recorded in earlyReturns-generic.test.js's census comment). `public/data/spells.json` carries ONLY my 2 hunks. The working tree also carries other in-flight passes' changes (git status) — untouched by me. My 4 data hunks are git-diff-verified distinct from all foreign state.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[Owner short-list — races.json migration, THEN the CON-fallback guard becomes safe] the 3 live CON-default rows:** author explicit book-true `saveAbility` on (i) 2024 races.json Aasimar **Necrotic Shroud** → `'CHA'` — **a LIVE book-wrong DC defect** (the pressable save_attack action row resolves 8+CON+prof; the book grants 8+CHA+prof; the picker lane is already correct — CLA-239); (ii)+(iii) 5e + 2024 races.json Dragonborn **Breath Weapon** → `'CON'` (book-correct today only by the fallback's coincidence — decoupling them makes the rows book-explicit). After those three land, NO disk row depends on the fallback (the spell side is already clean — face (a) flipped the family; the resilient-sphere blocks are consumer-dead) → the savePrompt.js:42 guard/retire + the savePrompt.test.js:98 pin flip (#1216 strongest-form precedent) become a zero-regression future pass. **Not auto-dispatchable now:** the guard-before-migration would regress 2 book-correct casts (hard gate 4 — behavior change not derivable from an existing ruling; races.json is outside #1233's fence).
2. **[Observation — behavior-affecting, owner/future pass] forcecageService.js:34-35's hardcoded `saveDc:'ability'` + `saveAbility:'CHA'` envelope** is the pre-S117 token shape (the disk row now carries the book-true 'spell_save_dc' — this pass). The player lane is book-true TODAY via forcecageHandler.js:421-427's `resolveForcecageDc` override (→ `spellAbilities.saveDc`). Aligning the service literal to 'spell_save_dc' + retiring the override would change the null-`spellAbilities.saveDc` fallback shape (8+CHA+prof → 8+(modifier ?? CHA)+prof) → behavior change, out of fence, owner call. The forcecageService.test.js AUTO comment + the forcecage-envelope test record the divergence at both pin sites.
3. **[Observation — Class B candidate, future pass] the Counterspell outlier rows** (spells.json:2346 + 2024/spells.json:3107): `saveDc:'spell_save_dc'` + `saveAbility:'CHA'` + `saveType:'CON'` — the saveAbility is INERT on the resolution lane (the spell_save_dc branch never reads it) and CHA fits only 2 of the row's 3 caster classes (Sorcerer/Warlock CHA; Wizard INT — the row's own `classes`). Same "fixed saveAbility on a spell_save_dc row" shape #1233 removed from flesh-to-stone/forcecage — removal candidate under the same Class B reasoning. NOT in S138's family (the queue names flesh-to-stone + forcecage only). Sibling: the 2024 classes.json Mass Fear option row (`{saveDc:'spell_save_dc', saveAbility:'WIS'}`) — feature lane, same shape.
4. **[Observation — completeness gap, out of the queue's saveDc-face scope] the forcecage rows' automation carries NO `saveType`** (the book's target save is CHA — "must first make a Charisma saving throw"); the live lane hardcodes CHA (forcecageHandler.js:235 save listener + :370 te stamp). Adding `saveType:'CHA'` to the (consumer-dead) blocks would be data-completeness authoring — markers-only scope kept this pass to the saveDc face per the queue line.
5. **[Observation — display/handler divergence, pre-existing] CharActions.jsx:181** renders the badge DC for `saveDc:'ability'` feature rows as `playerStats.spellAbilities?.saveDc` (the caster's SPELL save DC), while saveAttackHandler computes `8 + saveAbility-default + prof` — the Breath Weapon / Aasimar rows show a badge DC that can differ from the rolled DC. Rides with follow-on 1's migration review (the badge lane keys on the 'ability' token regardless of saveAbility). Untouched.

---

## SUMMARY OF OUTCOMES

- **FACE (a): LANDED — Class B, all four faces diverge.** Flesh to Stone (5e+2024) + Forcecage (5e+2024): `saveDc:'ability'` → `'spell_save_dc'`, the fabricated fixed `saveAbility` (CON/CHA) removed, `saveType` kept (flesh-to-stone). Book-verified per face (8+7+1+1 sources; the general rule PHB'14 p.205 / PHB'24 grants the CASTER's spellcasting ability — CON is no caster's for Flesh to Stone; CHA never fits Forcecage's Wizard). Zero behavior change (the blocks are consumer-dead; the live lanes already synthesize the caster's real spell save DC — the S117 "token names the lane's DC" shape). Census invisible (45/78 unchanged).
- **FACE (b): KEEP-WITH-EVIDENCE.** The resilient-sphere blocks are NOT 100% dead — `duration` is load-bearing (resilientSphereService.js:41 threads it; the #1089 handler guard refuses the cast without it). #1179's saveDc/saveType/type deadness confirmed; #1179's own "keep if the service lane is proven to read it" caveat governs. No edits.
- **FACE (c): KEEP-WITH-EVIDENCE — premise falsified.** #1179's "no live-consumed row relies on it" was spells-scoped; repo-wide, 3 live races.json rows depend on the CON default (Dragonborn Breath Weapon ×2 book-correct-by-coincidence; Aasimar Necrotic Shroud book-WRONG). Guarding now regresses 2 book-correct casts; the migration is out-of-fence → owner short-list with the full trace. savePrompt.js + its pin: zero edits.
- **RAW: 7 scoped runs — final 17 files / 263 tests / 0 failed · both mutants red as designed · lint clean (3 files, --max-warnings 0) · no-timers OK · both JSONs valid · 5 in-fence files changed · zero tests deleted-to-pass.**