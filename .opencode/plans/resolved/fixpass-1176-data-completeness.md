# Fixpass #1176 — Bundled Data-Completeness Dispatch (S59 + S95)

**Executor:** LOCAL subagent, fixpass #1176. **Date:** 2026-12-22.
**Authority:** Owner STANDING DATA-AUTHORIZATION [gated.md 2026-12-22: data changes pre-authorized when the investigation reports them needed] + CLOSE-WITH-FIXES directive. LEAF EXECUTOR (no subagents, git read-only, scoped vitest only, never touch `public/campaigns/**`).
**Queue lines:** S59 (data-row completeness: 5e Circle of Power + 2024 Resistance empty menu + O-5) + S95 (5e Imprisonment missing automation block).

---

## COLD-DISK GATE (pre-edit, binding)

`lsof -nP -iTCP:80 -sTCP:LISTEN` → **EXIT 1 (no listener)** — cold-disk verified BEFORE any data edit. Both data faces proceeded.

---

## REACHABILITY / CENSUS INVESTIGATION (verify-first, at current bytes)

### Lane trace — how each spell's cast actually routes

**Imprisonment (both editions):**
- `executeSpellCast` (execution/index.js:1114) → early chain (:1152) → `handleGenericAutomation` (triggerSpells.js:507, invoked index.js:1190). Gate: `spell.automation?.type && !effects.fail && !effects.success && !SERVICE_HANDLED_SPELLS.has(name)`. **`imprisonment` is NOT in `SERVICE_HANDLED_SPELLS`** (triggerSpells.js:42-63 — the set is otto's-dance/resilient-sphere/blur/expeditious-retreat/friends/crown-of-madness/animal-friendship/dominate×3/tasha's/ray-of-enfeeblement/hex/command/regenerate).
- **2024 Imprisonment row [201]** authors `automation {type:'imprisonment', saveDc:'ability', saveType:'WIS', options:[5], duration:'Until dispelled'}` → generic arm CONSUMES it → `executeHandler` → `HANDLER_MAP.imprisonment` (automation/index.js:581) → `imprisonmentHandler.handle`. Disk block IS consumed.
- **5e Imprisonment row [181]** authors NO automation (verified: `grep -c` for automation on the row = none; the row carries a `dc` block but no `automation`). Generic arm gate fails (`spell.automation?.type` undefined) → passes. Falls to `runNoDamagePath` (index.js:1241) → `noDamageTriggers` → **`handleImprisonment` (index.js:478 → triggerSpells.js:437, NAME-based)** → `triggerImprisonment` (imprisonmentService.js:5) → **SYNTHESIZES** `automation {type:'imprisonment', saveDc:<spellSaveDc>, saveType:'WIS', options:['Burial','Chaining','Hedged Prison','Minimus Containment','Slumber']}` (imprisonmentService.js:16-27) → `executeHandler` → same handler.
- The handler (`imprisonmentHandler.js`) reads `auto.options?.[0] || 'Slumber'` (prisonType, :89) + `buildSaveDc(auto, playerStats)` (:162). Service-synthesized `saveDc` is a NUMBER → `buildSaveDc` numeric path → DC = the caster's real spell save DC.

**Circle of Power:**
- 5e file had **NO** `circle-of-power` row (verified: `grep -c "circle-of-power" public/data/spells.json` = 0). 2024 file has it [51] with `automation {type:'circle_of_power', duration, auraRange:30}` (#1129-authored).
- `circle_of_power` IS registered in `HANDLER_MAP` (automation/index.js:509). `gateCircleOfPower` exists (spellGates.js:1145, registered :1307) → it is a GATE spell; the live cast lane is gate → `useSimpleSpellHandlers` circleOfPower spec (bare disk forward `p => ({ automation: p.spell.automation })`, :461) → `applyCircleOfPowerEffect`. `executeSpellCast` is NOT the live cast path for it (no double-routing risk).
- `circleOfPowerHandler` reads **only `auto.type`** (popup `automationType` echo, :119) + echoes `automation: auto`. `duration`/`auraRange` are display/echo bytes — **no mechanic reads them** (#1092 INERT precedent, confirmed in-handler). `automationInfoBuilder/spell.js` has NO circle_of_power entry (auraRange not consumed there either).

**Resistance (2024):**
- `gateResistance` (spellGates.js:820) arms the 2024 chooser with a **hardcoded** `damageTypes` array (spellGates.js:832): `['Acid','Bludgeoning','Cold','Fire','Lightning','Necrotic','Piercing','Poison','Radiant','Slashing','Thunder']` (11 types). The 5e lane (`effectMode:'save_bonus'`) has NO chooser.
- The pending's `damageTypes` feeds `TargetSpellPopups.jsx:518` → `SingleResistanceSelectionModal` (`action={{ automation: { damageTypes: p.pendingResistance.damageTypes } }}`).
- `useTwoStageHandlers.handleResistanceTypeSelect` (:161) synthesizes its OWN automation for `applyResistanceEffect` with `damageTypes: []` hardcoded. `applyResistance` (resistanceHandler.js:23) ignores `auto.damageTypes` (reads the `chosenDamageType` arg).
- **The disk row's `damageTypes: []` is consumed by NOBODY in the live lane** (gate hardcodes; lane synthesizes; handler ignores; modal reads pending). It is a dead field — but one that contradicted the book + the row's own description.

### Service-synthesis is established architecture
`forcecageService` / `banishmentService` / `mazeService` / `imprisonmentService` all SYNTHESIZE their automation in-service (name-based lanes). The 5e file is MIXED: some rows author automation blocks (Forcecage [137], 51 rows total), some rely on service synthesis (Banishment, Maze, Imprisonment). The 5e Imprisonment row lacking a block is consistent with the banishment/maze pattern — NOT an objective data error.

---

## FACE-BY-FACE VERDICTS + WORK

### [S95] 5e Imprisonment row's missing automation block — **VERDICT: NO AUTHORING (lane functional; authoring = reroute + DC regression)**

**Reachability verdict (the dispatch's [1]):** the 5e Imprisonment cast lane is **REACHABLE and functional** — but it does **NOT** consume a disk automation block. It routes through the NAME-based service lane (`handleImprisonment` → `imprisonmentService.js`), which **synthesizes** the automation block (book-true: 5 options, WIS save, caster's real spell save DC). The missing disk block does **NOT** zero-effect the cast.

**S16 Death Ward shape is INAPPLICABLE.** #1092's Death Ward zero-effect bug occurred because `handleGenericAutomation` was Death Ward's ONLY lane (no name-based service) — a missing block meant the cast consumed a slot with zero effect. Imprisonment has a SECOND, name-based lane (`handleImprisonment`) that fires when the generic arm passes. #1158's census note "handler is 2024-reachable only" is **FALSIFIED** by this trace — the handler IS 5e-reachable via the service lane.

**Why authoring is NOT needed (and would be wrong):**
1. The 5e lane does not consume the disk block — authoring fills no dead lane.
2. Authoring a block (mirroring 2024's `saveDc:'ability'`) would **reroute** the cast: `handleGenericAutomation` would consume it (imprisonment ∉ SERVICE_HANDLED_SPELLS), changing DC semantics from the service's real spell save DC to **CON-based** (`buildSaveDc` 'ability' path defaults `saveAbility` → 'CON' → 8+CON+prof, savePrompt.js:36-46). That is a behavior regression the book does not mandate.
3. The 2024 twin's block itself carries the same latent quirk (see follow-on #2) — mirroring it imports the quirk into 5e.
4. The service-synthesis pattern is the established 5e architecture for this spell family.

**Standing-authorization condition:** the permission covers "authoring that the investigation reports as **needed**." This investigation reports authoring is **NOT needed** (lane functional; authoring = regression). The line therefore closes with the **verified reachability verdict**, which is exactly what the authorization conditions on. (The dispatch as a whole still closes with actual authoring via S59[a]+S59[b].)

**Owner item 23** (the `|| 'Slumber'` display lane — imprisonmentHandler.js:89 + ConditionEffectBadges.jsx:619, pinned-intentional display metadata) is **SEPARATE** — not touched, not conflated (per the dispatch + gated.md item 23).

### [S59[a]] 5e Circle of Power row — **AUTHORED (Class B completeness gap)**

The 5e dataset carried no Circle of Power row — a genuine completeness gap (book-true 2014 PHB spell; the 5e dataset carries non-SRD spells per the spiritual-weapon precedent). Authored under standing authorization, inserted alphabetically between `circle-of-death` and `clairvoyance`.

**Per-field book cites (2014 PHB p.221, multi-source verified — 7 sources):**
| Field | Value | Cite |
|---|---|---|
| index / name | `circle-of-power` / `Circle of Power` | PHB'14 p.221 |
| description | full 2014 text ("Divine energy radiates from you… **the sphere moves with you**… advantage on saving throws against spells and other magical effects… takes no damage if it succeeds") | PHB'14 p.221 — dumbdecision ("Player's Handbook (2014), p. 221") + runerollers + 5ecompendium ("PHB.221") + dnd-portal + gmbinder ("phb 221") + onyx5e + arcanalab — **all byte-identical**. The 'sphere' prose is 2014-specific (2024 uses 'emanation'). |
| range | `Self` | App convention — Holy Aura 5e mirror + 2024 twin both `Self`; the 30-foot radius rides `area_of_effect`. (2014 range line "Self (30-foot radius)" expressed as range:'Self' + AoE sphere.) |
| components | `["V"]` | PHB'14 p.221 (Components: V) |
| ritual / duration / concentration / casting_time / level / school | `false` / `Concentration, up to 10 minutes` / `true` / `1 action` / `5` / `Abjuration` | PHB'14 p.221 |
| area_of_effect | `{type:'sphere', size:30}` | 5e-file vocabulary (`{type, size}` numeric — Holy Aura 5e mirror identical); 2014 'sphere' prose; 30-foot radius |
| classes | `["Paladin"]` | PHB'14 — Paladin-only (runerollers/dnd-portal/arcanalab confirm; gmbinder's "Blackguard" is a DMG NPC class, not a player option) |
| subclasses | `[]` | No 2014 subclass grants it |
| automation | `{type:'circle_of_power', duration:'Concentration, up to 10 minutes', auraRange:30}` | Mirrors the 2024 twin (#1129) + the 5e Holy Aura mirror shape; `circle_of_power` registered HANDLER_MAP (automation/index.js:509). Handler reads only `auto.type`; duration/auraRange are display/echo bytes book-true to the 30-foot radius. |

No `material` key (V-only — file convention omits material when absent, like Beacon of Hope/Heroism). No `dc`/`damage`/`attack_type`/`status_effects` (none apply — sparse 5e schema).

**Exact diff** (public/data/spells.json, +30 lines, inserted at the circle-of-death/clairvoyance seam):
```json
+    {
+        "index": "circle-of-power",
+        "name": "Circle of Power",
+        "description": [
+            "Divine energy radiates from you, distorting and diffusing magical energy within 30 feet of you. Until the spell ends, the sphere moves with you, centered on you. For the duration, each friendly creature in the area (including you) has advantage on saving throws against spells and other magical effects. Additionally, when an affected creature succeeds on a saving throw made against a spell or magical effect that allows it to make a saving throw to take only half damage, it instead takes no damage if it succeeds on the saving throw."
+        ],
+        "range": "Self",
+        "components": [ "V" ],
+        "ritual": false,
+        "duration": "Concentration, up to 10 minutes",
+        "concentration": true,
+        "casting_time": "1 action",
+        "level": 5,
+        "area_of_effect": { "type": "sphere", "size": 30 },
+        "school": "Abjuration",
+        "classes": [ "Paladin" ],
+        "subclasses": [],
+        "automation": {
+            "type": "circle_of_power",
+            "duration": "Concentration, up to 10 minutes",
+            "auraRange": 30
+        }
+    },
```
(JSON validity confirmed: 341 → 342 rows.)

### [S59[b]] 2024 Resistance `damageTypes: []` — **AUTHORED the book-true 11-type menu (Class B)**

**Book verify (PHB 2024 p.312, 8 sources):** "You touch a willing creature and choose a damage type: **Acid, Bludgeoning, Cold, Fire, Lightning, Necrotic, Piercing, Poison, Radiant, Slashing, or Thunder**." — **11 types** (all except Psychic/Force). Sources: DDB (PHB 2024 p.312) + DDB Basic Rules 2024 + rollquest + dnd2024.wikidot + theros (PHB 2024 p.312) + dndalmanac + 5e-spellbook + trakkur — **all byte-identical**.

**Dispatch-hint deviation (documented):** the dispatch suggested "author the 5-type menu [Acid/Cold/Fire/Lightning/Thunder per #1138's census]." That 5-type set is the **Elemental Adept / Protection-from-Energy** vocabulary, NOT the Resistance menu. The book text governs (Data Authority law: "When JSON and the textbook disagree: fix the JSON"). The book enumerates 11 → authored the **11-type menu**, which byte-matches both the row's OWN description and the gate's hardcoded constant (spellGates.js:832).

**Empty-as-intentional verdict: REJECTED.** `[]` contradicted the book (11 enumerated) AND the row's own description (11 enumerated) — not intentional; a long-standing gap (git: present since `d91ec0948`, the original 2024 data build).

**Exact diff** (public/data/2024/spells.json, +12/−1):
```json
-            "damageTypes": [],
+            "damageTypes": [
+                "Acid", "Bludgeoning", "Cold", "Fire", "Lightning",
+                "Necrotic", "Piercing", "Poison", "Radiant", "Slashing", "Thunder"
+            ],
```
(JSON validity confirmed: 394 rows, unchanged count.)

**Note:** the disk field is not consumed by the live lane (gate hardcodes the menu; lane synthesizes; handler ignores). This authoring is **data fidelity** (the row now matches the book), not a behavior change. The data-authority-correct wiring (gate reads disk) is the O-5 code-face follow-on (#1 below). No census pin shifts (the `damage_reduction` automation.type already existed; the routing count is unchanged).

### [S59[c]] O-5 — gateResistance:832 hardcoded 11-type constant — **VERDICT: KEEP-WITH-EVIDENCE (content book-true) + code-face follow-on (spellGates.js FENCED)**

**Census (what it feeds):** `gateResistance` (spellGates.js:820) stamps the 11-type `damageTypes` for the 2024 Resistance chooser (2024 host only). It feeds `pending.damageTypes` → `TargetSpellPopups.jsx:518` → `SingleResistanceSelectionModal` (the 2024 chooser UI). It does **not** fabricate a menu past the book — it presents **exactly** the book's 11-type enumeration (PHB'24 p.312), byte-matching the row's own description.

**Verdict:** the constant's **content is book-true → keep-with-evidence**. It is NOT a Class-A fabrication (not a `|| [default]` fallback; it is the sole menu source and book-true). Per the dispatch: "if it is the display constant for a legitimately broad menu → keep-with-evidence."

**Fence note (binding):** the dispatch MAY-TOUCH listed "the gateResistance lane file [read-only unless face [c]'s verdict is a guard]," but MUST-NOT-TOUCH **explicitly names `spellGates.js`**. The census located `gateResistance` INSIDE `spellGates.js`. The explicit MUST-NOT-TOUCH on the named file wins → **read-only this pass**. The data-authority-correct wiring (gate reads the now-authored disk `damageTypes` instead of hardcoding) is recorded as **follow-on #1**, unblocked by the S59[b] authoring (disk now carries the menu). NOT executed (fenced); NOT owner-short-list (it is data-authority wiring of a book-true menu — no semantics fork).

---

## CENSUS SCAN + PIN MIGRATION (#1129/#1135 lesson — binding after data edits)

**Method:** grepped the test tree for `spells.json` consumers. 366 files reference the string; ~120 import the whole file. Isolated the GENERIC whole-file census (which consumes EVERY row by construction) + the authored-row lanes + the Resistance chooser lane + build/preparation/spell-list consumers.

**Pin migrated (with evidence, strongest-form — never delete-to-pass):**
- `earlyReturns-generic.test.js` — the REAL-gate consumed/declined disk census. The new 5e Circle of Power row carries `automation.type='circle_of_power'` (registered HANDLER_MAP :509) → the generic arm consumes it → **5e consumed 43→44**. Migration: `consumed: 43` → `consumed: 44` + a 14-line evidence paragraph appended to the file's standing migration-history comment (following the #1129/#1135/#1145 idiom). **2024 consumed stays 79** (the Resistance edit fills an EXISTING `damage_reduction` block — adds NO new automation row, invisible to the routing census). `castCount` is dynamic (`spells5e.length + spells2024.length`) — self-adjusts.
- No raw row-count pins (341/394) exist anywhere in the test tree (verified by grep).

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; full suite NOT run — orchestrator owns the checkpoint sweep)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Generic census: earlyReturns-generic + earlyReturns-noDamage.arm-reachability.census + attackLane-cast-row-count + classifyBucket.2024-audit | 4 | 55 | **0** |
| 2 | Authored-row lanes: circleOfPowerHandler + imprisonmentService + resistanceHandler + useTwoStageHandlers.resistance + SingleResistanceSelectionModal | 5 | 75 | **0** |
| 3 | Data consumers: spellCalc + spellCalc2024 + quickBuildService + rulesetSwitchPreview + castableRowTestId + materialComponents + spellPreparationService | 7 | 158 | **0** |
| 4 | Build + CoP lanes: CharacterCreationWizard×2 + useSpellMetamagicFlow.simple-handlers + confirm-payloads + gate + CharSpells.Popups.targetSelection + saveResultHandlers | 7 | 167 | **0** |
| 5 | Full `spellCastService/execution/` directory (census family) | 57 | 488 | **0** |
| 6 | CoP mechanic/badge: SaveAttackAoeModal.circle-of-power + useLoggedDiceRollDamage.circle-of-power + ConditionEffectBadges.auras + saveRollAdvantage + aoeService + evasionUtils + targetEffectDefinitions + restRules-shortRest + restRules-longRest-special + useSimpleSpellHandlers.one-cast-row | 10 | 326 | **0** |
| 7 | Gates + PfE: spellGates.host-audit + spellGates.stoneskin-routing + useTwoStageHandlers.protectionFromEnergy | 3 | 19 | **0** |
| 8 | Resistance stage: useSpellMetamagicFlow.gate-two-stage + handler-guards + automationInfoBuilder/core-handlers + automationPassives.stormbornResistance + CharSummary-AdditionalCoverage | 5 | 68 | **0** |
| 9 | spellCastService.* + spellPreparationService.* families (12 files) | 12 | 121 | **0** |
| | **TOTAL** | **110** | **1,477** | **0** |

**Lint:** `npm run lint` → **EXIT 0, zero warnings** (full run; no foreign transients from #1174/#1175 surfaced this pass).

**JSON validity:** both data files re-parsed clean after every edit (5e 342 rows; 2024 394 rows).

**Files changed (exactly 3 — all in-fence):**
- `public/data/spells.json` (MAY TOUCH — named face S59[a])
- `public/data/2024/spells.json` (MAY TOUCH — named face S59[b])
- `src/services/rules/spells/spellCastService/execution/earlyReturns-generic.test.js` (co-located test — the census pin)

No fence violations: MonsterCardHelpers (#1174), FiendishLegacyModal/getPreSelectedSpells/docs/automations-manifest (#1175), aura lanes (#1172), 2024/classes.json, spellCalc.js, attack-lane files, monsters/feats/races.json, spellGates.js, `public/campaigns/**` — all untouched.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter)

1. **[Class A/B — data-authority wiring] O-5: `gateResistance` (spellGates.js:832) should READ the disk row's `damageTypes` instead of hardcoding the 11-type constant.** Now UNBLOCKED by S59[b] (the disk row carries the book-true 11-type menu, byte-identical to the gate's constant). `spellGates.js` is FENCED for this pass → dispatch to a fixpass that owns it. NOT owner-short-list (book-true menu, no semantics fork). The 5e `save_bonus` lane stays chooser-free (B1-3 owner ruling).

2. **[Class B candidate — book-text data correction, RECORD-ONLY] 2024 Imprisonment block's `saveDc:'ability'` lacks `saveAbility` → `buildSaveDc` defaults to 'CON'** (savePrompt.js:40) → the 2024 Imprisonment DC computes as 8+CON+prof, NOT the caster's spell save DC (the book's general spell rule; the 5e service lane correctly uses the real spell save DC). Cross-edition DC inconsistency for the same spell. This is the **2024 face — outside this dispatch's named faces** (S95 = the 5e row), and fixing it is a behavior change (DC source) needing its own investigation. Recorded for orchestrator/owner discretion; NOT auto-dispatched (separate row, separate investigate).

3. **[Class B — book-true completeness gap, RECORD-ONLY] Aura of Purity 5e row.** Folded into S59's queue line (#1162 observation) and #1172 multi-source-verified the 2014 PHB p.216 text — the SAME completeness-gap class as S59[a]. BUT it is **not a named face of this dispatch** and **not in the standing-authorization scope list** (gated.md names "S59's 5e Circle of Power row + the 2024 Resistance menu + the gateResistance:832 constant"). Recorded as a follow-on (own authoring pass); NOT auto-dispatched here (out of fence/scope).

4. **No follow-on** for the 5e Imprisonment service lane (functional; verdict recorded) or the Resistance chooser lane (green).

---

## SUMMARY OF OUTCOMES

- **S95:** verified reachability — the 5e Imprisonment cast is FUNCTIONAL via the name-based service lane (imprisonmentService synthesizes the block); the missing disk block does NOT zero-effect (S16 shape inapplicable); authoring would reroute + regress DC → **NO AUTHORING, verdict recorded** (the authorization conditions on "authoring the investigation reports as needed" — it reports none needed).
- **S59[a]:** 5e Circle of Power row **AUTHORED** (book-true 2014 PHB p.221, 7-source verified) + census pin 43→44 migrated with evidence.
- **S59[b]:** 2024 Resistance `damageTypes` **AUTHORED** to the book-true 11-type menu (PHB'24 p.312, 8-source verified); dispatch's 5-type hint superseded by the book (Data Authority law); empty-as-intentional rejected.
- **S59[c]:** O-5 gate constant **KEEP-WITH-EVIDENCE** (book-true content) + code-face follow-on #1 (spellGates.js fenced).
- **110 files / 1,477 tests / 0 failed · lint exit 0 · both JSON valid · 3 in-fence files changed.**
