# bug-mass-heal-picker-includes-away-heroes

### Summary
The mass-heal target lanes (Mass Cure Wounds / Mass Healing Word / Prayer of Healing) build their candidate list WITHOUT the split-party presence gate, so a hero marked `away:true` (Split Party — removed from the encounter) still appears as a heal candidate and can be selected and healed. This violates the app's canonical split-party law — the target collector `getCsAndTargets` carries the explicit comment *"Split-party law: away PCs hold no slot and are not valid targets"* and filters `isCreaturePresent`, and every other target lane (TargetSelect, EffectAdder, AreaEffectTargetModalBase, metamagic helpers) does the same. The mass-heal lane is the exception that forgot the gate.

### Steps to reproduce
1. In **test-campaign**, mount **Initiative** (the 13-PC select-bake board).
2. Flip one PC away — either via the toolbar **Split Party** dialog (uncheck "Keep FeyRanger present" → Apply) or by wire: `PATCH /api/campaigns/test-campaign/combatSummary {value:{creatures:[{name:'FeyRanger', away:true, initiative:''}]}}`. Confirm the cs row now reads `away:true`.
3. Wound a few PCs so the picker has candidates (e.g. `POST /api/campaigns/test-campaign/<Name> {value:{currentHitPoints:N}}` for AasimarTest/AberrantSorcerer/War_Cleric/FeyRanger — the picker % chip reads the BUCKET).
4. Open **Wild_Sage_Druid**'s sheet (2024 Druid 20 — natively holds Mass Cure Wounds, zero surgery). In the **Actions** table click the **Mass Cure Wounds** row → **Cast Spell**.
5. The multi-target picker ("Mass Cure Wounds — Choose up to 6 allies within 30 feet to heal") opens. **Observe: the away FeyRanger is listed** as a selectable checkbox ("FeyRanger, 30 of 89 HP") with no away/invalid indication.
6. Select the away FeyRanger (+ any present ally) → press **Cure (2)**.
7. Observe the campaign log + FeyRanger's bucket.

### Expected behavior
The away hero is NOT a valid target and does not appear in the picker — matching the canonical `getCsAndTargets` ("away PCs hold no slot and are not valid targets") and every other target lane. (Split-party law §236/§598: away heroes "vanish from EVERY target select".)

### Actual behavior
The away hero is listed, selectable, and — on confirm — actually healed. Live reproduction:
- The picker listed all 13 PCs INCLUDING the away FeyRanger ("FeyRanger, 30 of 89 HP"); CTA read "Cure (2)" with FeyRanger + AasimarTest checked.
- After **Cure (2)**: FeyRanger's bucket went `currentHitPoints 30 → 55` (+25) and the log carries `{type:'hp_change', targetName:'FeyRanger', delta:25, currentHp:55, maxHp:89, sourceName:'Wild_Sage_Druid', note:'Mass Cure Wounds', isHealing:true}` — a heal applied to a hero who has left the encounter.

**Decisive control (same board, same instant):** the canonical collector `getCsAndTargets('test-campaign')` returns **12** targets and **excludes** FeyRanger; `isCreaturePresent` also returns **12** (excludes her); but the mass-heal lane's own `eligible` filter returns **13** and **includes** her. The only difference is the missing presence gate.

### Likely location
`src/services/automation/handlers/healing/massHealUtils.js` — `createMassHealHandler`'s `handle()`, line ≈162:
```js
const allCreatures = combatSummary.creatures || [];
const exclusionApplies = is5eUndeadConstructContext(playerStats);
const eligible = allCreatures.filter(c => c.name && !(exclusionApplies && isUndeadOrConstruct(c)));
```
The filter excludes nameless + undead/construct creatures but never calls `isCreaturePresent`. Compare `src/hooks/combat/spellGateHelpers.js:10-26` (`getCsAndTargets`) which does `cs.creatures.filter(isCreaturePresent)` with the comment *"Split-party law: away PCs hold no slot and are not valid targets."* (Confident — the control above isolates the gate as the sole difference.)

**Family (Class C — extend the fix to identical instances):**
- `createMassHealHandler` is the shared factory behind **Mass Cure Wounds** (`massCureWoundsHandler.js`), **Mass Healing Word** (`massHealingWordHandler.js`), and **Prayer of Healing** (`prayerOfHealingHandler.js`) — all three inherit the gap (the picker lane). Confirmed live on Mass Cure Wounds; the other two share the identical `handle()`.
- The sibling **spellCast-trigger** lane `src/services/rules/features/massHealSpellFactory.js` — `selectLawfulTargets` (line ≈273-285) — has the SAME missing presence gate (it filters only undead/construct + `isWithinRange`; and range is fail-open per the isWithinRange law, so it will not exclude an away hero whose token is unplaced). This lane auto-resolves (no picker) but should carry the same gate for consistency.

### Suggested fix
Add the presence gate to the mass-heal candidate filters so they enforce the split-party law like every other target lane:
- `massHealUtils.js` `handle()`: import `isCreaturePresent` from `services/combat/creaturePresence.js` and fold it into the `eligible` filter, e.g. `allCreatures.filter(c => c.name && isCreaturePresent(c) && !(exclusionApplies && isUndeadOrConstruct(c)))`.
- `massHealSpellFactory.js` `selectLawfulTargets()`: add the same `isCreaturePresent(creature)` check in the loop (skip away creatures before the range test).
- Prefer the minimal per-lane `isCreaturePresent` fold over re-routing through `getCsAndTargets` — these lanes are async (`getCombatContext`) while `getCsAndTargets` is sync (`getCombatSummary`), so the gate fold is the surgical, shape-preserving fix.
- Add a pin: an away player cs row is excluded from the mass-heal picker candidates (and present rows still included) — mirror the existing `EffectAdder.creatures.test.jsx` / `MonsterCardModal.target-arm.test.jsx` away-exclusion pins.
- Verify both legs: away hero excluded from the picker AND from the auto-resolve trigger lane; present heroes unaffected.

### Severity
**Data integrity risk.** The app applied an unauthorized game effect to a hero who, per its own canonical law, is not a valid target — confirmed live: the away FeyRanger was healed 30→55 and the log carries an `hp_change` row for her. The encounter record now reflects a heal the rules do not authorize. Blast radius is limited (it requires the GM/player to actively select the away hero, and healing is mechanically harmless), but this is an internal-consistency violation of an explicit, documented app law (getCsAndTargets / §236 / §598) affecting three spell lanes plus the trigger lane — auto-dispatch territory per the charter's internal-consistency clause.

## Resolution

**Status: FIXED.** The filed diagnosis was confirmed against the code verbatim (no divergence): `massHealUtils.createMassHealHandler`'s `handle()` filtered `combatSummary.creatures` by `c.name` + the 5e undead/construct gate only, never calling `isCreaturePresent`; the sibling auto-resolve lane `massHealSpellFactory.selectLawfulTargets` filtered undead/construct + `isWithinRange` only. Live repro before the fix: the away FeyRanger (`away:true` via scoped cs PATCH) was listed in the Mass Cure Wounds picker ("FeyRanger, 30 of 89 HP"), selectable, and healed 30→56 (+25/+26 clamped) with an `hp_change` row — while the canonical `getCsAndTargets` control returned 12 and excluded her.

**Files changed:**
- `src/services/automation/handlers/healing/massHealUtils.js` — imported `isCreaturePresent` from `services/combat/creaturePresence.js` (the canonical predicate `getCsAndTargets` folds) and folded it into the `eligible` filter in `handle()`: `c.name && isCreaturePresent(c) && !(exclusionApplies && isUndeadOrConstruct(c))`. This ONE shared-factory edit covers all three picker lanes (Mass Cure Wounds / Mass Healing Word / Prayer of Healing are thin wrappers over `createMassHealHandler`).
- `src/services/rules/features/massHealSpellFactory.js` — imported `isCreaturePresent` and added `if (!isCreaturePresent(creature)) continue;` in `selectLawfulTargets` BEFORE the range seam (the gate must precede `isWithinRange` because range is fail-open per the owner law and can never exclude an unplaced away token). The import preserves the factory's strict module-graph boundary (creaturePresence → thiefsReflexesService → useRuntimeState/logService/usesKey — no postCastHealService/massHealUtils pull; verified by the 30-test massCureWoundsService suite staying green).
- NEW `src/services/automation/handlers/healing/massHealUtils.away-exclusion.test.js` — picker-lane pin (4 tests): modal candidates exclude the away player + keep present player/npc; auto-confirm handoff excludes the away player (no heal, no hp_change row); away-only board → empty-targets popup; away:false player + npc control kept.
- NEW `src/services/rules/features/massHealSpellFactory.away-exclusion.test.js` — trigger-lane pin (3 tests): away hero excluded from the lawful pool + NEVER range-consulted (`isWithinRange` called once, for the present hero only) + no store read; away-only board → `{noTargets:true}` with zero dice/writes; present player + NPC control both healed.

**Verification (repro re-run + tests + lint):**
- **Live (Playwright, test-campaign):** re-ran the exact repro after the fix (page reload so Vite picked up the source edits). Wild_Sage_Druid (2024 Druid 20) → Actions → Mass Cure Wounds → Cast Spell: the picker opened with **12** candidates — the away FeyRanger is **NOT listed** (`feyrangerListed: false`), all 12 present heroes unaffected (wounded AasimarTest/War_Cleric/AberrantSorcerer + full-HP rows with the "At full HP" cue intact). This matches the filed decisive control exactly (canonical `getCsAndTargets` = 12, excludes FeyRanger).
- **Trigger lane (auto-resolve):** pinned by the dedicated unit test above. Its live UI path is the **5e** MCW cast (`public/data/spells.json` MCW carries `automation: null` → not consumed by handleGenericAutomation → `triggerSpells.handleMassCureWounds` → `triggerMassCureWounds` → `selectLawfulTargets`, auto-resolve, no picker). The 2024 row carries `automation:{type:mass_cure_wounds}` → picker lane (what WSD exercised). The test-campaign roster has **no 5e character holding MCW** (FixtureFighter5e is the only 5e char and lacks MCW), so a live trigger-lane cast would require fixture surgery + a multi-character auto-resolve heal (invasive, concurrent-lane cleanup risk) — deliberately NOT done; the unit test exercises the real factory directly instead.
- **Regression order (per dispatch):** new test files 7/7 pass → touched-folder suites green (`handlers/healing/` 25 files / 282 tests; `rules/features/` massHeal subset 5 files / 108 tests) → `npm run lint` clean (0 warnings, after fixing one unused-var in the new trigger test). Full `npm run test:run` run in background as due diligence.
- **Cleanup (lane-scoped per orchestrator STEP 8 OVERRIDE — NO full Admin clears):** DELETEd the 3 bucket keys I seeded (FeyRanger / War_Cleric / AberrantSorcerer — all absent pre-repro), restored AasimarTest to its pre-repro thin `{hitPoints:143}` (full-replace POST dropped the `currentHitPoints` I seeded + the repro heal left it at), restored FeyRanger's cs row to present (`away:false`; initiative `''` unchanged). Shared log + all other keys left alone for the orchestrator's final clear. The concurrent lane's `DivinationWizard.json` / `savePrompt.js` work was NOT touched.

**Family census note (Class C — surfaced for orchestrator dispatch, NOT fixed in this dispatch):** the dispatch scoped the family to the `createMassHealHandler` factory + the `massHealSpellFactory` trigger lane, both now fixed. A code census during investigation found THREE further lanes carrying the IDENTICAL missing-gate shape (heal-picker candidate builders that never call `isCreaturePresent`), outside the filed family: `massHealHandler.js` `collectAlliesInRange` (Mass Heal lv9 → `massHealTarget`/MassHealModal), `healingPoolHandler.js` `handle` (healing_pool → Preserve Life / Warrior of the Gods / Recover Vitality → HealingPoolModal; also lacks the undead/construct gate — a separate adjudicated concern), and `healingHandler.js` `collectTouchTargets` (monk touch-range heal picker → HandOfHealingModal family). Each takes the same one-line `isCreaturePresent` fold + an away-exclusion pin. Recommend a Class C follow-up dispatch rather than silently expanding this changeset; none were live-reproduced here.