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

## Resolution
FIXED 2026-12-06. The black-box diagnosis was confirmed verbatim: the `auraOfVitality` entry in `SIMPLE_SPELL_SPECS` (`src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js`) omitted the SP-127 `confirmTargets` clause, so `createConfirmHandler` (`useConfirmableFlow.js:212-222`) stamped its `targets = pending.creatureTargets` (picker candidates, cs order) and `targetName = candidates[0]` into the generic `type:'spell'` cast row. Game-state lanes (slot payment, healing, te badges, concentration) read the selection directly and were never affected.

**Files changed:**
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` — added `confirmTargets: (d, pending, sel) => toArray(sel)` to the `auraOfVitality` spec (exact aid/trueSeeing/windWalk/foresight precedent; picker transports `[targetName]`, verified at `TargetSpellPopups.jsx:145`).
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.auraOfVitality-cast-log.test.js` — NEW regression suite mirroring the `foresight-sp052` sibling. The bug file suggested an AoV leg in `confirm-payloads.test.js`, but that suite pins only the popup payload and cannot catch a mis-stamp (its own header says so) — the dedicated factory-seam suite pins `getTargets(pending, selection) === selection` for disjoint selections (neither is `creatureTargets[0]`) plus runner threading.

**Verification:**
- Live repro (pre-fix): QMS `+ Monster` → Spawn 1× Ogre; FixtureFighter5e bucket seeded 30/52; ElderPaladin TEMP `spells:["Aura of Vitality"]` grant (backup md5 `6e4341e4…`, run-BK pin). Cast via picker → log row `targetName:"Ogre"`, `targets` = all 16 candidates; Log view rendered `→ Ogre` + candidate list. Confirmed against `GET /log` and the Log view DOM.
- Live re-verify (post-fix, full reload): picker `Select FixtureFighter5e, 20 of 52 HP` → cast row now `targetName:"FixtureFighter5e"`, `targets:["FixtureFighter5e"]`, `spellLevel:3`; `hp_change` heals 20→29 honest; Log view renders `→ FixtureFighter5e`. Adjacent lanes untouched: te rows land on target + caster, runner/`showPopupIfPayload` unchanged (lv3 stayed 2 — that is the separate filed free-recast lane, out of scope here).
- Tests: new file 3/3 green; folder `useSpellMetamagicFlow/` 21 files/169 tests green; `useConfirmableFlow*` 3 files/13 tests green; `npm run lint` zero problems.
- Hygiene: ElderPaladin cold-restored byte-exact (`6e4341e4242234fd9178a9cc3a3171c7`); browser closed before Admin clears; `change-data {}` + log `[]` GET-verified, store files absent.

**Audit of the bug file's candidate list (same missing clause, picker-armed `creatureTargets` confirmed in `spellGates.js`; NOT fixed here — each needs its own tracker + verify per ownership law):**
- `feignDeath` (gate :365, picker passes `[targetName]`), `longstrider` (:383, `[targetName]`), `heal` (:374, picker passes `{targetName}` — object transport, needs `[sel.targetName]`, NOT `toArray`), `spareTheDying` (:427, `{targetName}` object transport, and its `creatureTargets` is the dying-only subset so the mis-stamp window is narrower but real), `holyAura` (:283 arms pending but no picker mount found in `TargetSpellPopups.jsx` — lane appears unreachable from the sheet, needs a live probe before filing).
- The class is broader than the bug file's list: many other picker-gated SIMPLE_SPECS lack the clause (`bless`, `bane`, `haste`, `invisibility`, `deathWard`, `heroism`, `beaconOfHope`, `circleOfPower`, `compulsion`, `sanctuary`, …) — several fix siblings individually added it (aid/trueSeeing/windWalk/foresight), so a sweep bug covering the remaining array-transport picker lanes is recommended.
