# fixpass#1225 — S194 dead-face micro-batch (Class E verify-trace ×2)

**Date:** 2026-12-23 · **Queue line:** S194 (.opencode/plans/test-maintain-bugs.md) — [#1215 follow-on 1 + #1026 follow-on via #1216]
**Faces:** (a) automationCollector.js:94 `spell_breaker.spellLevel || 1` dead stamp · (b) buildResultMessage.js:12 `addled` dead branch
**Method:** verify-first at CURRENT bytes (working tree, incl. other lanes' uncommitted edits); content-grep exhaustive; 100%-sure bar per face. Leaf executor — no subagents. Git read-only. Fence honored: exactly 3 files edited.

---

## Face (a) — `spell_breaker.spellLevel` dead stamp → **100% DEAD → DELETED + pins flipped**

### Path note
The queue's cite `automationCollector.js:94` resolves to `src/services/combat/automation/automationCollector.js` (SPECIAL_AUTOMATIONS pre-router). The stamp sat at line 94: `spellLevel: auto.spellLevel || 1,` inside the `passive_rule`/`spell_breaker` collect.

### Trace table — EVERY site classified

**The stamp (deleted):**
| Site | What | Verdict |
|---|---|---|
| automationCollector.js:94 (pre-edit) | `spellLevel: auto.spellLevel \| 1` stamp on the collected spell_breaker passive | THE FACE — deleted |

**Production readers of the stamped field (repo-wide `spell_breaker` grep = 60 hits, every consumer file opened; `spellLevel` grepped per file):**
| Site | Reads | spellLevel read? |
|---|---|---|
| counterSpellHandler.js:156-174 (`refundSpellBreakerSlot` local) | `slotRetentionSpells` (:158); refund keyed by `castLevel` = `(action.spell?.isUpcast && upcastLevel) \|\| level \|\| 3` (:162, CLA-322) | **NO** |
| helpers.js:167-173 (`resolveDispelCheckBonus`) | existence only (:172 `spellBreaker ? profBonus : 0`) | **NO** |
| helpers.js:201-211 (`refundDispelSpellBreakerSlot`) | `slotRetentionSpells` (:202); its `spellLevel` PARAM = the ACTUAL cast level (`metaCtx?.slotLevel \|\| spell.level`, :237, behind the #1080-family validate-first guard :233-236) | **NO** |
| helpers.js:150-155 (`refundSpellBreakerSlot` export) | param-driven barrel surface; ZERO production importers (documented :143-149; test-pinned per run2#1462 precedent) | **NO** |
| spellCalc2024.js:389-391 | `alwaysPreparedSpells` only | **NO** |
| spellPreparationService.js:1318-1333 (`applyWarlockSpellBreakerStamps`) | existence only — `some(p => p.type === 'spell_breaker')` (:1320) | **NO** |
| spellSectionUtils.js:101-106 (`isSpellBreakerBonusActionSpell`) | `bonusActionSpells` only (:105) | **NO** |
| SpellDetailPopup.jsx:11/:549 | via `isSpellBreakerBonusActionSpell` (bonusActionSpells) | **NO** |
| turnStartEffects.js:136-143 (TWIN collector) | stamps the SAME passive WITHOUT spellLevel (type/name/alwaysPrepared/bonusAction/dispelBonus/slotRetention) | proves non-essentiality |
| server/ | ZERO `spell_breaker` hits (repo-wide grep) | **NO** |

**Generic passives access (sweep: every `passives` iteration in src/ = 36 sites; ALL are `.some()`/`.find()` keyed by a specific type — no spread, no Object.keys/entries, no production JSON serialization of passives or playerStats.automation; the only stringify hits are test purity round-trips):**
| Site | Callers' type args | spell_breaker? |
|---|---|---|
| spellPreparationService.js:440-442 `findAutomationPassive` | 'phantasmal_creatures' (:254/:266/:548/:876/:1012), 'shadow_arts' (:270/:556/:880/:1016) ONLY | **NEVER** |
| spellCalc2024.js:70-76 `addPassiveGrantedSpells` | ('phantasmal_creatures','alwaysPreparedSpells') :732, ('shadow_arts','freeCastSpells') :736 ONLY — `'spellLevel'` never appears as the `spellsField` arg anywhere | **NEVER** |
| charSummaryCalc.js:260 (same-named local) | 'acrobatic_movement'/'elemental_attunement_movement'/'aquatic_affinity'/'fly_speed_equals_walk_speed' ONLY | **NEVER** |
| SpellDetailPopup.jsx:161 `hasPassiveType` | existence boolean only | n/a |
| remaining ~30 sites | other passive types (improved_illusions, arcane_ward, radiant_soul, jack_of_all_trades, weapon_mastery_choice, Aura of Protection, …) | none touch spell_breaker or enumerate fields |

**Disk rows (read-only census):**
| Row | Authors spellLevel? |
|---|---|
| public/data/2024/classes.json:13308-13328 — the ONLY spell_breaker row in all of public/data ("Spell Breaker", lv10 wizard; alwaysPrepared/bonusAction/dispelBonus/slotRetention/casting_time) | **NO** → the `\|\| 1` tail fired on EVERY healthy row (a healthy-row tail, not corrupt-only — the #1215 finding re-verified at current bytes) |
| public/data/classes.json (5e) | ZERO spell_breaker rows (repo-wide grep; independently asserted by spellPreparationService.modifications.test.js:82-83 census-drift guard) |

**Test readers/pins:**
| Site | Status |
|---|---|
| automationCollector.coverage.test.js:44 (expected `spellLevel: 1`), :48 (input `spellLevel: 3`), :50 (expected `spellLevel: 3`) | THE ONLY assertions on the stamped field — **FLIPPED** (see Pins) |
| automationCollector.turnStartEffects.test.js:111-116 | twin-lane pins; expecteds carry NO spellLevel — unaffected, green unedited |
| automationCollector.types.test.js:18-19 | COMMENT ONLY (ownership-split cite pointing at coverage.test.js) — **record correction: #1215's table called this a "pin"; at current bytes it pins nothing** |
| automationModifiers.test.js:206 | input fixture (passive_rule shape, no spellLevel) — unaffected |
| counterSpellHandler.spellBreaker/.rejections/.handleResults.test.js, helpers-spellBreaker/.helpers-dispelMagic.test.js | slotRetentionSpells fixtures — unaffected |
| spellCalc2024-automation.test.js:160-163 | alwaysPreparedSpells — unaffected |
| spellPreparationService.mysticArcanum/.modifications.test.js | casting_time/effect census — unaffected |
| spellSectionUtils.spellBreaker.test.js:41 | inert fixture field `spellLevel: 1` mimicking the stamp — NO assertion reads it (assertions are boolean gates + bonusActionSpells; :118 purity snapshot round-trips the fixture itself) — green unedited — **outside fence → follow-on 2** |
| SpellDetailPopup.spellBreaker/.specialFeatures.test.jsx | bonusActionSpells — unaffected |
| Repo-wide test `spellLevel` sweep (100+ hits) | every other hit is the cast-context lane (pendingMetamagic/action/log `spellLevel`, resolveSpellLevel, dice-expression `spell_level` binding automationExpressions.js:358 `v.spellLevel`) — none reads the spell_breaker passive |

### Verdict (a): **100% DEAD → DELETE** (Class E outcome)
Zero readers anywhere (production/test/server); the twin collector proves the field non-essential; the sole disk row doesn't author it, so the tail fabricated `1` on every healthy row into a zero-reach field. A B5-13 validate-first guard was explicitly WRONG here (#1215 finding, re-confirmed): it would refuse the only legitimate disk row and kill Spell Breaker collection. The correct Class E outcome is the stamp's deletion — recorded as such.

### Deletion (a)
- `src/services/combat/automation/automationCollector.js` — removed `spellLevel: auto.spellLevel || 1,` from the spell_breaker collect. **Why:** zero readers at every classified site; healthy-row fabrication tail; twin-shaped row now byte-matches turnStartEffects.js:136-143. No guard added (guard would refuse the only legitimate row).

---

## Face (b) — buildResultMessage.js:12 `addled` branch → **100% DEAD → DELETED**

### Trace table — EVERY site classified

**Definition:** `src/services/automation/common/buildResultMessage.js:12` (pre-edit) — `if (option.effect === 'addled') return \`${option.name} — target cannot make Opportunity Attacks\`;` inside module-private `getEffectDescription` (NOT exported — no external caller possible).

**Callers (repo-wide `buildResultMessage` grep = 12 hits; exactly TWO production importers):**
| Site | Option source | `effect: 'addled'` reachable? |
|---|---|---|
| openHandTechniqueHandler.js:248 (save-path popup) | `chosenOption` from `auto.options \|\| action.options` — BOTH disk rows author EXACTLY Addle/Push/Topple: 5e classes.json:7003-7019 + 2024/classes.json:6793-6809 (Addle `addled` saveless; Push `push_15ft` STR; Topple `prone` DEX) | **NO — structurally impossible:** the `effect === 'addled'` branch at :172-213 ends in an UNCONDITIONAL `return` (:203) before the save path; :248 therefore only ever sees `push_15ft`/`prone` (the :87 guard exempts addled from the saveType requirement precisely because addled never reaches it) |
| telekineticThrustHandler.js:264 | `chosenOption = options[0]`; the ONLY disk option is `prone_and_push` (2024/classes.json:5637); psionicStrike-chain fixtures likewise `prone_and_push` (psionicStrikeHandler.test.js:193) | **NO** — falls through all branches to the `option.name` fallback; deleting the addled branch is behavior-neutral here (it never matched) |
| psionicStrikeHandler.thrustRestGate.test.js:61-62 | `vi.mock` returning `'result'` | no real call |
| (no other importers; NO test imports buildResultMessage directly; NO dedicated test file exists — glob-verified) | | |

**Sibling branches (informational — NOT touched):** post-edit :12 `disadvantage_next_attack` and :13 `no_reactions` — both callers' option sources are fixed disk sets (above), so these branches ALSO appear producerless from buildResultMessage's call surface. NOTE: `disadvantage_next_attack` is a LIVE te key elsewhere (weaponMasteryHandler.js:22 Sap, viciousMockeryHandler.js:25, rayOfEnfeeblementHandler.js:171, giantAncestryUtils.js:167, maneuvers.json:34 `reactionEffect`, monsters.json:26216 `hit_target_effect`, races.json:595, the `alsoInflicts` family) — but those lanes write te ROWS / reactionEffect fields and never flow into `option.effect` at the two call sites. Deleting sibling branches is a NEW face needing its own producer census → follow-on 1, report don't touch. Related: OpenHandTechniqueModal.jsx:162 hardcodes the 'Cannot make Opportunity Attacks' chooser label (the S196 item — different file, different copy source, untouched).

### Verdict (b): **100% DEAD → DELETE**
Unreachable from both callers by construction (early-return branch + fixed disk option sets); no reader, no pin, no test file. Behavior-neutral at every reachable call.

### Deletion (b)
- `src/services/automation/common/buildResultMessage.js` — removed the `addled` branch line. **Why:** structurally unreachable from the only two production callers; zero pins blessed it (nothing to flip); the addled lane's own popup copy lives in openHandTechniqueHandler.js:209 (untouched, its suite green).

---

## Pins handled

| Pin | Action | Why |
|---|---|---|
| automationCollector.coverage.test.js:44 — expected `spellLevel: 1` (default row) | **FLIPPED** (field removed from expected; flip comment added per the file's landed-flip convention) | The blessing pin for the fabricated default — it blessed the dead stamp's output on the healthy shape |
| automationCollector.coverage.test.js:48 — input `spellLevel: 3` | **FLIPPED** (removed from input) | Passthrough of a field that is no longer part of the row contract; the case keeps pinning the four LIVE fields |
| automationCollector.coverage.test.js:50 — expected `spellLevel: 3` | **FLIPPED** (removed from expected) | Same |
| automationCollector.types.test.js:18 | **NO-OP** — comment only at current bytes | Record correction to #1215 (it called this a pin; it is an ownership-split cite — still accurate, points at coverage.test.js which remains the exact-row-bytes home) |
| Face (b) | **NO PIN EXISTED** — no test file for buildResultMessage.js; no direct-call test; no assertion on the addled copy via this module (the modal's identical-looking copy at OpenHandTechniqueModal.test.jsx:131 pins OpenHandTechniqueModal.jsx:162 — a different source, untouched) | Nothing to flip; recorded |

**Detection power:** the flipped pins are EXACT-shape `toEqual` — re-adding the stamp would introduce an extra key and redden both rows immediately (the mutant direction is implied by toEqual strictness; the pre-edit run was green on old pins + old code, the post-edit run green on new pins + new code). **Zero tests deleted-to-pass; zero test files edited outside the fence.**

## RAW verification numbers

- **vitest (single scoped run, 17 files):** `Test Files 17 passed (17)` · `Tests 300 passed (300)` · 0 failed · vitest v5.1.2 · 1.32s. Files: automationCollector.{coverage,types,turnStartEffects,grappler,sacredWeapon,combatSuperiorityMovement,expertDivination,combatSuperiorityGrantAttack}.test.js (the full collector family = #1215's census-contract controls) · openHandTechniqueHandler{,.addled}.test.js · telekineticThrustHandler.test.js · psionicStrikeHandler{,.thrustRestGate}.test.js (face-b consumers; the thrust file is #1224-in-flight — ran GREEN, no attribution ambiguity) · OpenHandTechniqueModal.test.jsx (label-copy control) · spellSectionUtils.spellBreaker.test.js + counterSpellHandler.spellBreaker.test.js + helpers-spellBreaker.test.js (consumer controls; the inert-fixture file proved green unedited).
- **eslint:** `npx eslint src/services/combat/automation/automationCollector.js src/services/automation/common/buildResultMessage.js src/services/combat/automation/automationCollector.coverage.test.js --max-warnings 0` → exit 0 (LINT_CLEAN).
- **Fence:** exactly 3 files edited (2 source + 1 test). git status confirmed none of the in-flight #1223 (massHealSpellFactory/prayerOfHealingService) or #1224 (conditionEffects/automationInfoBuilder-attack/telekineticThrustHandler) files appear in this pass's diff; all reads of those lanes were read-only at current bytes. Campaign data untouched (code-only lane; public/data read-only census).

## Follow-ons (REPORT, don't touch)

1. **buildResultMessage.js sibling branches (post-edit :12 `disadvantage_next_attack`, :13 `no_reactions`) — producerless candidates, NEW face.** Both callers' option sources are fixed disk sets that never author these effects (face-b trace table). Their deletion needs its own producer census (the `disadvantage_next_attack` te-key lanes are live elsewhere but never feed `option.effect` here) → orchestrator triage.
2. **spellSectionUtils.spellBreaker.test.js:38-46 — stale fixture hygiene (outside this fence).** The `SPELL_BREAKER` fixture still carries `spellLevel: 1` mimicking the deleted stamp (inert — no assertion reads it; green unedited this pass) and stale line-cites: "automationCollector.js:51-59"/":54-59" (now :88-100) and "classes.json 2024 :13366-13385" (now :13308-13328). Fixture-hygiene batch candidate.
3. **#1215 record correction (no code):** its site-1 row called automationCollector.types.test.js:18 a "pin" of exact row bytes — at current bytes it is a COMMENT (ownership-split cite). The exact-row-bytes pins live only in automationCollector.coverage.test.js (now flipped).
