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