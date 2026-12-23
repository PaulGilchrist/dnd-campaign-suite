# Fixpass #1179 — Bundled Data-Authoring Dispatch (S117 + S118)

**Executor:** LOCAL subagent, fixpass #1179. **Date:** 2026-12-22.
**Authority:** Owner STANDING DATA-AUTHORIZATION [gated.md 2026-12-22: data changes pre-authorized when the investigation reports them needed] + CLOSE-WITH-FIXES directive. LEAF EXECUTOR (no subagents, git read-only, scoped vitest only, never touch `public/campaigns/**`).
**Queue lines:** S117 (the 2024 Imprisonment saveAbility gap, surfaced by #1176's follow-on 2) + S118 (the Aura of Purity 5e row, surfaced by #1176's follow-on 3 + #1172's follow-on 4).

---

## COLD-DISK GATE (pre-edit, binding)

`lsof -nP -iTCP:80 -sTCP:LISTEN` → **EXIT 1 (no listener)** — cold-disk verified BEFORE any data edit. Both data faces proceeded.

---

## [S117] the 2024 Imprisonment saveAbility gap — **LANDED: Class B data correction, `saveDc: 'ability'` → `saveDc: 'spell_save_dc'` (the dispatch's `saveAbility` hint SUPERSEDED BY THE BOOK)**

### Book verification (multi-source, this pass)

**Face 1 — the spell's save (what ability does the book grant the SAVE?):**
2024 PHB Imprisonment (p.288 / SRD 5.2 p.142), **7 sources byte-identical**: "You create a magical restraint to hold a creature that you can see within range. **The target must make a Wisdom saving throw.**" — dnd2024.wikidot.com/spell:imprisonment (FETCHED) + rollquest.io/dnd/spells/2024/imprisonment + thievesguild.cc (spellid=839, "Player's Handbook (2024)(page 288)") + dndbeyond.com/spells/2619175-imprisonment ("Player's Handbook, pg. 288") + dnd-wiki.org/wiki/Imprisonment_(5e24) (SRD 5.2 p.142 + PHB 2024 p.288) + tavernbag.com + maguslair.com. Level 9 Abjuration, Warlock/Wizard, duration Until dispelled.
→ **The book grants WIS to the TARGET's saving throw.** The row's `saveType: 'WIS'` (2024 spells.json:7748) + the handler's hardcoded WIS (imprisonmentHandler.js:84 `rollSaveForCreature(…, 'WIS', …)`, :242 `saveConfig.saveType: 'WIS'`) are book-true. **No gap on the save face.**

**Face 2 — the DC (what ability does the book grant the DC?):**
General spell-save-DC rule, **4 sources**: DDB Basic Rules 2024 "Creating a Character" — "Spell save DC = 8 + spellcasting ability modifier + Proficiency Bonus. Your spellcasting ability modifier for a spell is determined by whatever feature gives you the ability to cast the spell." + DDB Basic Rules 2024 "Spells → Saving Throws" (same formula) + Roll20 2024 Step 5 (same) + PHB'14 p.205 ("The DC to resist one of your spells equals 8 + your spellcasting ability modifier + your proficiency bonus + any special modifiers", via dndlounge PHB quotation).
→ **The book grants the CASTER's spellcasting ability (class-dependent: Warlock=CHA, Wizard=INT for this spell) to the DC — never a fixed ability score.**

### Verdict (the dispatch's question answered)

- "What ability does the book grant for the modeled save?" — **WIS for the target's save (already modeled, byte-true); the CASTER's spellcasting ability for the DC (not a fixed value).**
- **Authoring `saveAbility: 'WIS'` is NOT book-supported and would fabricate a DC:** `buildSaveDc` (savePrompt.js:41-47) computes the DC from `saveAbility` as `8 + caster's-modifier + prof` — a fixed-WIS DC (8+WIS+prof) is wrong for **every** possible caster (Imprisonment is Warlock/CHA + Wizard/INT in BOTH editions; no WIS-based class casts it). WIS is the target's SAVE ability, not the caster's DC ability. The dispatch's own guardrail: "the WIS-cross-edition argument alone is not book evidence." The cross-edition argument (#1176's trace) actually reads: the 5e service synthesizes `saveType: 'WIS'` + a NUMERIC `saveDc` = the caster's real spell save DC (imprisonmentService.js:9 `metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || …`, :20) — WIS is the save TYPE there, not the DC ability.
- **The book-supported shape is `saveDc: 'spell_save_dc'`** — the app's canonical vocabulary for "the caster's real spell save DC": 19 uses in the 2024 file + 13 in the 5e file; `buildSaveDc` (savePrompt.js:48-55) resolves it to `playerStats.spellAbilities.saveDc` (the same source the 5e service synthesizes); the display builder tolerates the token by design (save.js:20-30 `resolveAbilitySaveDc` — "#495 buildSaveDc contract … any other truthy token ('spell_save_dc') rides through to the resolution lane"; pinned: automation/index.test.js:398-417 Eyebite/Freezing-Sphere disk declarations).
- **The current CON default is an objective error:** `saveDc: 'ability'` without `saveAbility` → `buildSaveDc`'s `auto.saveAbility || 'CON'` (savePrompt.js:42) → DC = 8+CON+prof — an ability NO rule grants this spell's DC (the caster's CON is irrelevant to spellcasting; the save is WIS, never CON). #1176 follow-on 2 recorded exactly this ("not the caster's spell save DC (the book's general spell rule; the 5e service lane correctly uses the real spell save DC)").
- **Class B** (book-text data correction — objective, unambiguous error in `public/data/**` where the book text is known). The dispatch hint superseded by the book — the Data-Authority law working as designed (the S59[b] precedent shape: "the dispatch's 5-type menu hint was SUPERSEDED BY THE BOOK").
- **Alternatives rejected (recorded):** (a) `saveAbility: 'WIS'` — fabricates a DC the book does not grant (above). (b) `saveAbility: 'CON'` — would bless the book-wrong status quo. (c) record-only "book silent" — the book is NOT silent (the general rule is explicit, 4 sources); leaving a book-contradicting value on disk would violate CLOSE-WITH-FIXES.
- **Derivability (hard-gate 4 check):** the fix is derivable from the S117 queue line itself + the book's general rule + the 5e lane's established DC semantics for this very spell (imprisonmentService.js) + #1176's recorded diagnosis. Not a hard gate.
- **Owner item 23** (the `|| 'Slumber'` display lane, imprisonmentHandler.js:89) — SEPARATE per the dispatch; NOT touched, NOT conflated.

### Exact diff (public/data/2024/spells.json, +1/−1, at the imprisonment automation block :7745-7748)

```diff
         "automation": {
             "type": "imprisonment",
-            "saveDc": "ability",
+            "saveDc": "spell_save_dc",
             "saveType": "WIS",
```
(JSON validity confirmed: 394 rows, unchanged count. Anchor `"type": "imprisonment"` is unique in the file — the other three `saveDc: "ability"` rows untouched.)

### Pin migration (strongest-form — never delete-to-pass)

- `imprisonmentService.test.js:92` — the disk-canon pin `saveDc: 'ability'` → `'spell_save_dc'` (the pin now locks the NEW book-true byte; the `toEqual(diskAuto)` assertion + the lane's numeric-DC assertion `.toBe(17)` both intact).
- `imprisonmentService.test.js` header (:26-36) — the "Divergence pinned honestly: 2024 disk automation carries saveDc 'ability'" docblock migrated to the new honest state (DC-face history: the missing-saveAbility CON default → the #1179 S117 migration → the token now NAMES the DC the lane synthesizes; form differs, resolved value aligns).
- `imprisonmentService.test.js` inline (:101-105) — the "divergence pinned" comment migrated to the alignment statement (buildSaveDc:48-55 → the same `playerStats.spellAbilities.saveDc` 17).

### Behavior note (for the record)

The 2024 Imprisonment DC now resolves to the caster's real spell save DC (8+spellcasting-ability+prof per class) instead of 8+CON+prof — cross-edition alignment with the 5e service lane (same source byte). The `|| 'CON'` fallback itself (savePrompt.js:42) is a PINNED-INTENTIONAL contract (savePrompt.test.js:98 "defaults to CON ability when saveAbility is not set") → Class A EXCLUDED (report-only; follow-on 4). Post-S117 census: NO live-consumed disk automation row relies on the CON default (the only remaining saveAbility-less 'ability' rows — resilient-sphere both editions — are SERVICE_HANDLED/declined: their blocks are never consumed by the generic arm; flesh-to-stone/forcecage author explicit saveAbility values — follow-on 1).

---

## [S118] the Aura of Purity 5e row — **AUTHORED (Class B completeness gap; the same class as #1176's S59[a])**

### Book verification (multi-source, this pass)

**2014 PHB p.216 — 9 sources; the text below is byte-identical across archive.org (full-PHB djvu transcription) + dumbdecision.de ("Player's Handbook (2014), p. 216") + runerollers + onyx5e + 5e-spellbook + dnd-5e.fandom ("page 216") ["nonhostile" spelling]; wikidot + dndgrove + maguslair carry the "non-hostile" hyphen variant — the PHB transcription + majority form "nonhostile" authored:**

> "Purifying energy radiates from you in an aura with a 30-foot radius. Until the spell ends, the aura moves with you, centered on you. Each nonhostile creature in the aura (including you) can't become diseased, has resistance to poison damage, and has advantage on saving throws against effects that cause any of the following conditions: blinded, charmed, deafened, frightened, paralyzed, poisoned, and stunned."

Header (all sources agree): 4th-level abjuration · Casting Time 1 action · Range Self (30-foot radius) · Components V · Duration Concentration, up to 10 minutes.
Classes: **Cleric + Paladin** (5e-spellbook "Classes: Cleric, Paladin" + dnd-wiki.org pointer "Casters: Cleric, Paladin" [PHB ISBN 9780786965606 p.209, 216] + wikidot "Cleric (Optional), Paladin" + maguslair "Cleric Paladin").
Subclass grant: **Peace Domain** (Tasha's Cauldron of Everything p.33 — 7th-level Cleric grants "Aura of Purity, Otiluke's Resilient Sphere" as 4th-level domain spells) — dnd-5e.fandom Cleric page + dnd5e.wikidot.com/cleric:peace + worldanvil + caverns-and-creatures + theroleplayersguild (5 sources). [dnd-wiki's "Unity Domain" note is UA 2020 playtest — UNOFFICIAL, excluded.]
Edition delta (5e-spellbook, corroborating #1172's find): "The 2024 version drops the 'can't become diseased' protection, and it changes who benefits from the aura from nonhostile creatures to you and your allies."

### 5e-lane reachability census (the dispatch's block question — **VERDICT: MIRROR the 2024 automation block**)

1. **Live cast lane (gate — name-keyed, EDITION-BLIND):** `'auraofpurity'` is registered in `spellGateMap` (spellGates.js:1306) via `normalizeGateKey` (spellGates.js:1245-1246 — lowercase + whitespace-collapsed; NO edition scoping anywhere in the lookup); the sole production caller `gateMetamagic` (useSpellMetamagicGates.js:479 `tryGateSpell(spell.name, …)`) → `gateAuraOfPurity` (spellGates.js:1133-1143) arms the pending → the confirm lane forwards the BARE DISK automation (useSimpleSpellHandlers.js:454 `run: applySpell(() => applyAuraOfPurityEffect, p => ({ automation: p.spell.automation }))` — the #1092 bare-disk forward) → `applyAuraOfPurity` reads BOTH faces validate-first (#1131 Class A: `resistanceTypes` + `saveAdvantageConditions` BOTH required, corrupt → loud console.error + ZERO writes, post-spend console-only per W13=A).
2. **Generic arm (executeSpellCast):** `aura_of_purity` IS registered in HANDLER_MAP (automation/index.js:506) and is NOT in SERVICE_HANDLED_SPELLS (triggerSpells.js:42-69) → the generic arm CONSUMES it → the routing census 5e 44→45.
3. **Prose-only row = INERT cast (the #1092 Death Ward shape):** no disk automation → the gate lane's bare-disk forward carries `undefined` → #1131 refuses loudly (zero writes) → slot spent, zero effect. The handler is EDITION-BLIND — it reads the row's authored faces, not the edition (#1162's "handler intentionally unchanged per #1092 INERT precedent" holds: the handler needed NO change for a 5e row; it is FENCED here regardless — the S1180 aura-te bundle owns it).
→ **The block is reachable on both lanes; mirroring the 2024 twin's block is the census verdict, not a guess.** The 2014 text grants the same TWO mechanics the handler enforces (poison resistance + advantage on saves against the SAME 7 conditions), so the block's faces are byte-identical to the twin's.
4. **The disease-immunity face ("can't become diseased") — prose-only, recorded:** the app has NO disease condition/mechanic (conditions registry grep: zero `diseased` matches; races carry a 'Disease' IMMUNITY label — 5e.js:19/:23 Purity of Body/Divine Health — but no disease status exists to be immune against; Heal's "any diseases" clause is likewise prose-only, healService.js:20-23). The description carries the book text (honest prose); enforcement would require a new app-wide disease mechanic = feature-sized build → OWNER SHORT-LIST (follow-on 2; charter hard gate 2).

### Per-field book cites (2014 PHB p.216 unless noted)

| Field | Value | Cite |
|---|---|---|
| index / name | `aura-of-purity` / `Aura of Purity` | PHB'14 p.216 |
| description | full 2014 text ("…nonhostile… can't become diseased… effects that cause any of the following conditions: blinded, charmed, deafened, frightened, paralyzed, poisoned, and stunned.") | archive.org PHB transcription + 5 mirrors byte-identical ("nonhostile" majority form); the "cause" framing is 2014-specific (2024: "avoid or end") |
| range | `Self` | App convention — #1176 CoP precedent + Holy Aura 5e mirror + 2024 twin all `Self`; the 2014 range line "Self (30-foot radius)" — the 30-foot radius rides `area_of_effect` |
| components | `["V"]` | PHB'14 p.216 (Components: V). No `material` key (V-only — 5e-file convention omits when absent: Beacon of Hope/CoP precedent) |
| ritual / concentration | `false` / `true` | PHB'14 (no ritual tag; concentration duration) |
| duration | `Concentration, up to 10 minutes` (top-level AND automation) | PHB'14 p.216 book string; #1176 CoP precedent (same completeness class, designated fresh precedent); the 2024 twin byte-identical. **Census noted:** the 5e file's top-level convention is "Up to X" (138:1 — darkness/control-water/fly, all 2014 spells with the same book duration); the designated precedent + the book's literal string + the twin mirror win (duration is a display/echo byte — the aura's expiry is concentration-based, #1162 S69[1]; no clock consumes the spell row's duration) |
| casting_time | `1 action` | PHB'14 p.216 |
| level / school | `4` / `Abjuration` | PHB'14 p.216 |
| area_of_effect | `{type:'sphere', size:30}` | 5e-file vocabulary (Holy Aura mirror identical — same "aura… 30-foot radius" 2014 prose); 2014 "aura moves with you, centered on you" (the 2024 'emanation' shape is 2024 vocabulary — #1176's CoP record drew the same line) |
| classes | `["Cleric", "Paladin"]` | 5e-spellbook + dnd-wiki.org pointer + archive.org PHB (see above) |
| subclasses | `[]` | The app's 5e dataset ships NO Peace Domain (classes.json census: zero "Peace" matches — it ships Lore/Life/Devotion, which is what augury/beacon-of-hope track); the #1176 CoP precedent did not track TCoE domain grants (CoP/Twilight) → [] is the app-consistent + precedent-consistent choice. If a Peace Domain ever ships, the field updates with it |
| automation | mirror of the 2024 twin: `{type:'aura_of_purity', duration, auraRange:30, resistanceTypes:['poison'], saveAdvantageConditions:[7 lowercase]}` | reachability census above; the 2014 text grants the same two enforced mechanics; lowercase faces match the twin + the #1131 validate-first + the S19 verbatim-copy idiom (#1172's interpolated popup/log copy) |

No `dc`/`damage`/`attack_type`/`status_effects`/`material` keys (none apply — the 2014 spell has no save/damage; the 5e file omits the 2024-only null-key convention, Holy Aura/Beacon/CoP precedent).

### Exact diff (public/data/spells.json, +43 lines, inserted at the augury→awaken seam)

```json
+    {
+        "index": "aura-of-purity",
+        "name": "Aura of Purity",
+        "description": [
+            "Purifying energy radiates from you in an aura with a 30-foot radius. Until the spell ends, the aura moves with you, centered on you. Each nonhostile creature in the aura (including you) can't become diseased, has resistance to poison damage, and has advantage on saving throws against effects that cause any of the following conditions: blinded, charmed, deafened, frightened, paralyzed, poisoned, and stunned."
+        ],
+        "range": "Self",
+        "components": [
+            "V"
+        ],
+        "ritual": false,
+        "duration": "Concentration, up to 10 minutes",
+        "concentration": true,
+        "casting_time": "1 action",
+        "level": 4,
+        "area_of_effect": {
+            "type": "sphere",
+            "size": 30
+        },
+        "school": "Abjuration",
+        "classes": [
+            "Cleric",
+            "Paladin"
+        ],
+        "subclasses": [],
+        "automation": {
+            "type": "aura_of_purity",
+            "duration": "Concentration, up to 10 minutes",
+            "auraRange": 30,
+            "resistanceTypes": [
+                "poison"
+            ],
+            "saveAdvantageConditions": [
+                "blinded",
+                "charmed",
+                "deafened",
+                "frightened",
+                "paralyzed",
+                "poisoned",
+                "stunned"
+            ]
+        }
+    },
```
(JSON validity confirmed: 342 → 343 rows; neighbors `augury` → `aura-of-purity` → `awaken` — file-order 19/20, alphabetically clean; the file's 6 sort exceptions sit at 15/41/73/124/190/341, none at the seam.)

---

## CENSUS SCAN + PIN MIGRATION (binding after the edits)

**Method:** grepped the test tree for spells.json consumers; isolated the GENERIC whole-file census (consumes EVERY row by construction) + the authored-row lanes + the data-consumer families per #1176's batch pattern.

- **`earlyReturns-generic.test.js`** — the REAL-gate whole-file census. The new 5e row carries `automation.type='aura_of_purity'` (registered HANDLER_MAP :506; not service-handled) → the generic arm consumes it → **5e consumed 44→45**. Migration: `consumed: 44` → `consumed: 45` + a 17-line evidence paragraph appended to the standing migration-history comment (#1129/#1135/#1145/#1176 idiom). **2024 consumed stays 79** (S117 fills the EXISTING `imprisonment` block — no new automation row, invisible to the routing census). `castCount` is dynamic (`spells5e.length + spells2024.length`) — self-adjusts.
- **`imprisonmentService.test.js`** — the disk-canon pin migrated (S117 section above).
- **No raw row-count pins** (342/343) exist anywhere in the test tree (grep-verified — the only `spells5e.length` consumer is the census's dynamic `castCount`).
- **attackLane-cast-row-count / classifyBucket(.2024-audit) / earlyReturns-noDamage.arm-reachability.census** — no pins affected (name-lane/fixture-driven; the noDamage census's `diskRow(name)` lookups are name-based, no full sweep; classifyBucket.2024-audit has zero imprisonment/saveDc pins). All ran green.
- **automationInfoBuilder** — fixture-driven (the disk anchors are comment-only; no live spells.json import in the directory); the imprisonment display entry (`save.js:300-309`) tolerates the `spell_save_dc` token by the #495 contract (`resolveAbilitySaveDc` save.js:27-30). Ran green.
- **Remaining `saveDc:'ability'` family (record-only → follow-on 1):** flesh-to-stone (saveAbility CON — both editions), forcecage (saveAbility CHA — both editions), resilient-sphere (saveAbility MISSING → CON default — both editions, but SERVICE_HANDLED/declined in both → the generic arm never consumes the block). After S117, the `|| 'CON'` default has NO live-consumed disk row relying on it.

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; full suite NOT run — orchestrator owns the checkpoint sweep)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Migrated pins: earlyReturns-generic + imprisonmentService | 2 | 27 | **0** |
| 2 | Imprisonment lanes: imprisonmentHandler + .helpers + .restore-balance + imprisonmentService | 4 | 56 | **0** |
| 3 | Aura lanes: auraOfPurityHandler + circleOfPowerHandler (twin control) + CharSpells.Popups.targetSelection + ConditionEffectBadges.auras + targetEffectDefinitions + useSimpleSpellHandlers.confirm-targets-sweep | 6 | 343 | **0** |
| 4 | Census family (#1176 batch 1): earlyReturns-noDamage.arm-reachability.census + attackLane-cast-row-count + classifyBucket.2024-audit + classifyBucket | 4 | 93 | **0** |
| 5 | Data consumers (#1176 batch 3): spellCalc + spellCalc2024 + quickBuildService + rulesetSwitchPreview + castableRowTestId + materialComponents + spellPreparationService | 7 | 158 | **0** |
| 6 | Full spellCastService/execution/ directory (census family) | 57 | 489 | **0** |
| 7 | spellPreparationService family (all 24 files) | 24 | 197 | **0** |
| 8 | Display/gate family: automationInfoBuilder/ (29) + useSpellMetamagicFlow.simple-handlers + saveResultHandlers + spellGates.host-audit + spellGates.stoneskin-routing | 33 | 412 | **0** |
| 9 | Build family (#1176 batch 4): CharacterCreationWizard×8 + confirm-payloads | 9 | 72 | **0** |
| | **TOTAL (overlapping runs)** | **146** | **1,847** | **0** |

- Run 6 = 489 tests vs #1176's recorded 488 — the **+1 delta is FOREIGN**: attributed to #1178's in-flight `modalSpells.massSuggestion-pay-at-confirm.test.js` (working-tree-modified, #1178's fence set). My census migration adds NO `it` blocks. File count unchanged (57).
- **Lint:** `npm run lint` → **EXIT 0, zero warnings** (full run; no foreign transients from #1175/#1178 surfaced this pass).
- **JSON validity:** both data files re-parsed clean after every edit (5e 343 rows; 2024 394 rows).
- **Files changed (exactly 4 — all in-fence):**
  - `public/data/spells.json` (MAY TOUCH — named face S118)
  - `public/data/2024/spells.json` (MAY TOUCH — named face S117)
  - `src/services/rules/features/imprisonmentService.test.js` (co-located test — the disk-canon pin migration)
  - `src/services/rules/spells/spellCastService/execution/earlyReturns-generic.test.js` (co-located test — the census pin migration, named by the dispatch)

---

## GIT STATE NOTE (for the orchestrator's checkpoint)

The working tree at pass-end contains, IN ADDITION to my 4 files:
- **#1176's UNCOMMITTED data edits** (the 5e `circle-of-power` row + the 2024 Resistance `damageTypes` 11-type menu + their census paragraph/pin 43→44) — the `git diff` vs HEAD therefore shows the census pin as 43→45 (both migrations compressed) and both data files carry #1176's hunks alongside mine. **The next checkpoint must sweep them together** (the census pin's final state is 45; #1176's report recorded 44).
- **#1175/#1178's in-flight changes** (damageCalculation*, modalSpells*, triggerSpells*, triggerSpellsGz*, helpers-regenerate — their fences) — untouched by me.

No fence violations: spellGates.js (S116) read-only; #1175/#1178 sets untouched; auraOfPurityHandler.js / CreatureTargetPopups.jsx / ConditionEffectBadges.jsx untouched; imprisonmentService.js read-only reference; 2024/classes.json / spellCalc.js / monsters.json / feats.json / races.json untouched; `public/campaigns/**` never touched.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter)

1. **[Class C candidate — auto-dispatchable, orchestrator dispatches] the `saveDc:'ability'` family (both editions):** the S117-adjudicated shape (a spell row's save DC is the CASTER's spell save DC — author `spell_save_dc`, never a fixed ability the book does not grant) extends to **flesh-to-stone** (saveAbility CON — DC 8+CON+prof; casters Druid/Sorcerer/Wizard = WIS/CHA/INT, CON fits none) and **forcecage** (saveAbility CHA — DC 8+CHA+prof; casters Bard/Warlock/Wizard, CHA fits two of three) in BOTH `public/data/spells.json` + `public/data/2024/spells.json`. Each instance needs its OWN book-verification pass (class lists + book text per spell) before the shape lands — identical-instances → Class C auto-dispatch; any divergent/ambiguous instance → owner. **resilient-sphere** (both editions, saveAbility missing → CON default): its block is NEVER consumed (SERVICE_HANDLED + declined in both) → **Class E candidate** (dead-block delete at the verify-trace 100%-sure bar) — or keep if the service lane is proven to read it.
2. **[Owner short-list — charter hard gate 2, feature-sized] the 2014 disease-immunity face ("can't become diseased"):** the app has NO disease condition/mechanic (conditions registry: zero `diseased`; race 'Disease' immunity labels have nothing to bite; Heal's diseases clause is prose-only). The 5e row's description carries the book text (honest prose); enforcement would require a new app-wide disease mechanic. The 2024 text dropped the clause (5e-spellbook edition-delta note), so the twin never faced it. Owner call whether to ever build the mechanic.
3. **[Observation — no action] the 2014 "cause" vs 2024 "avoid or end" framing:** the 5e row's description carries the 2014 framing (book-faithful per edition); the enforcement lane (conditionSaveService condition-save advantage) is the existing one landed for the 2024 row — the mechanical face (advantage vs the SAME 7 conditions) is identical. The handler is FENCED (S1180 aura-te bundle). If the owner wants enforcement-framing alignment, it rides that bundle or a ruling.
4. **[Report-only — Class A EXCLUDED, pinned-intentional] `buildSaveDc`'s `|| 'CON'` fallback (savePrompt.js:42):** pinned intentional (savePrompt.test.js:98) → excluded from Class A per the charter. Post-S117 census: NO live-consumed disk automation row relies on it (see census section). savePrompt.js is outside this pass's fence; the fallback stays.
5. **[Record] Owner item 23** (the `|| 'Slumber'` display lane) — SEPARATE per the dispatch; NOT touched, NOT conflated.

---

## SUMMARY OF OUTCOMES

- **S117:** the 2024 Imprisonment DC face corrected to the book's contract — `saveDc: 'ability'` → `'spell_save_dc'` (Class B; the dispatch's `saveAbility` hint SUPERSEDED BY THE BOOK: no fixed ability is book-supported for this DC — WIS is the target's SAVE ability, already modeled; the book's general rule grants the CASTER's spellcasting ability, which the canonical `spell_save_dc` token resolves per-caster, aligning the 2024 lane with the 5e service lane's established DC semantics). Disk-canon pin + both divergence comments migrated strongest-form.
- **S118:** the 5e Aura of Purity row **AUTHORED** (book-true 2014 PHB p.216, 9-source verified; Cleric+Paladin lv4 Abjuration, V, Conc up to 10 min, Self + {type:'sphere',size:30}; automation mirrors the 2024 twin per the reachability census — the gate lane's bare-disk forward + #1131's validate-first make a prose-only row INERT, the #1092 Death Ward shape; the disease face is prose-only — no app disease mechanic exists). Inserted at the augury→awaken seam; 342→343 rows; census 5e consumed 44→45 migrated with a 17-line evidence paragraph.
- **146 file-runs / 1,847 tests / 0 failed · lint exit 0 · both JSONs valid · 4 in-fence files changed.**