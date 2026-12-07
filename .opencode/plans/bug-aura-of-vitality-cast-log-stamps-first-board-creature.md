# Bug: Aura of Vitality cast-log row stamps the first board creature, not the healed target

## Summary
Casting Aura of Vitality through the sheet picker commits its generic `type:'spell'` cast-log row with `targetName` = the FIRST creature on the initiative board and `targets` = the full 18-creature candidate list, instead of the creature actually chosen and healed. The Log view renders it verbatim as `Cast Aura of Vitality → Ogre` — the ledger visibly attributes a healing spell to a hostile creature. (The companion `hp_change`/`ability_use` rows and all game state — slot payment, healing, te badges, concentration — are honest; the defect is the cast-log row only.)

## Steps to reproduce
1. In `test-campaign`, mount Initiative and add at least one monster (e.g. `+ Monster` → search Ogre → `Spawn 1× Ogre`) so the combatSummary order starts with a non-player creature.
2. Open a character sheet that has **Aura of Vitality** available (2024 spell list; during this QA run it was TEMPORARILY granted to ElderPaladin via `spells:["Aura of Vitality"]` on the char JSON + full reload — the lane ships for any Paladin that knows it).
3. Click the `Aura of Vitality` spell row → `Cast Spell` in the detail popup.
4. In the `Aura of Vitality` target picker (`SecondaryTargetModal`), select a wounded player character (e.g. `Select FixtureFighter5e, 30 of 52 HP` radio) and press `Cast Aura of Vitality`.
5. Read the campaign log (`GET /api/campaigns/test-campaign/log`) and open the Log view.

## Expected behavior
The `spell` cast row carries the chooser selection — `targetName:"FixtureFighter5e"` and `targets:["FixtureFighter5e"]` (aid/trueSeeing/windWalk `confirmTargets` law, SP-127) — and the Log view shows `Cast Aura of Vitality → FixtureFighter5e`.

## Actual behavior
Witnessed live 2026-12-06 on HEAD `07a3c28e0`:

```json
{ "type": "spell", "characterName": "ElderPaladin",
  "targetName": "Ogre",
  "targets": ["Ogre","Bugbear","Goblin","AasimarTest", ... all 18 board creatures ...],
  "spellName": "Aura of Vitality", "spellLevel": 3,
  "message": "ElderPaladin — Spell: Aura of Vitality" }
```

while the very next rows tell the truth (`hp_change` `FixtureFighter5e heals 5 HP (35/52 HP)`, `ability_use` `...casts Aura of Vitality on FixtureFighter5e...`). `LogSpellEntry.jsx:19` renders `{entry.targetName && <span className="log-target">→ {entry.targetName}</span>}` — users see `Cast Aura of Vitality → Ogre`. Zero console errors; healing, slot spend (lv3 3→2), te badges and concentration all land on/for the chosen target.

## Likely location
Confident. `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js:353` — the `auraOfVitality` SIMPLE_SPELL_SPECS entry omits the `confirmTargets` clause that the SP-127 comment (`:312-314`) prescribes: "confirmTargets reports ONLY the chooser selection — the allTargets default stamped every combatant (plus a stray targetName) in the cast log". Fixed siblings carry `confirmTargets: (d, pending, sel) => toArray(sel)` (`aid` :315, `trueSeeing` :333, `windWalk` :338); the shared `createConfirmHandler` default (allTargets) still runs for AoV, stamping `pending.creatureTargets` (picker candidates, cs order) and `targetName = candidates[0]`. Other picker-gated specs without the clause share the class (candidates to audit while fixing: `holyAura`, `feignDeath`, `spareTheDying`, `longstrider`, `heal`-family runners).

## Suggested fix
Add `confirmTargets: (d, pending, sel) => toArray(sel)` to the `auraOfVitality` spec (exact aid/trueSeeing/windWalk precedent) and pin it with an AoV leg in `useSpellMetamagicFlow.confirm-payloads.test.js`. Then audit the remaining picker-gated specs listed above for the same missing clause.

## Severity
Data-integrity risk (log ledger + Log UI misattribute the spell target; replay/export/audit consumers of the log get a false target). No game-state corruption — all enforcement lanes are honest.
