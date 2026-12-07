# Bug: picker-gated SIMPLE_SPELL_SPECS missing `confirmTargets` mis-stamp cast-log rows (SP-127 sweep)

## Summary
The Aura of Vitality cast-log mis-stamp (fixed in `8d1c18a30` by adding `confirmTargets: (d, pending, sel) => toArray(sel)` to its `SIMPLE_SPELL_SPECS` entry) is a BROADER class: other picker-gated specs in `SIMPLE_SPELL_SPECS` omit the SP-127 `confirmTargets` clause, so `createConfirmHandler` (`useConfirmableFlow.js`) stamps `targets = pending.creatureTargets` (all picker candidates) and `targetName = candidates[0]` into the generic `type:'spell'` cast row instead of the actually-chosen creature. Code-confirmed during the AoV fix audit (2026-12-06).

## Confirmed-missing candidates (from fixer code audit)
- Array transport — fix shape `confirmTargets: (d, pending, sel) => toArray(sel)`:
  - `feignDeath`, `longstrider`
- Object transport `{targetName}` — needs `[sel.targetName]`, **NOT** `toArray`:
  - `heal`, `spareTheDying`
- Needs live probe before fixing:
  - `holyAura` — arms pending but no picker mount found in `TargetSpellPopups.jsx`; lane may be unreachable
- Recommended sweep list (picker-gated, clause reportedly absent — verify each against current code before fixing):
  - `bless`, `bane`, `haste`, `invisibility`, `deathWard`, `heroism`, `beaconOfHope`, `circleOfPower`, `compulsion`, `sanctuary`, … (audit any remaining picker-gated SIMPLE_SPECS)

## Steps to reproduce (per spell, template from the AoV repro)
1. In "test-campaign", mount a board with several creatures (e.g. spawn an Ogre via QMS) and a caster whose spell list includes the target spell.
2. Cast the spell through the sheet picker, choosing a specific creature (not the first board creature).
3. Open the Log view / GET `/api/campaigns/test-campaign/log`: the `type:'spell'` cast row carries `targetName` = first candidate and `targets` = full candidate list instead of the chosen creature.

## Expected
Cast-log row carries exactly the chosen target: `targetName` = chosen creature name, `targets` = `[chosen]` (per the aid/trueSeeing/windWalk/foresight precedent).

## Likely location
`src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` (`SIMPLE_SPELL_SPECS` entries) + `useConfirmableFlow.js` `createConfirmHandler` default stamping.

## Suggested fix
Add the correct `confirmTargets` clause per transport shape (array lanes: `toArray(sel)`; object lanes: `(d, pending, sel) => [sel.targetName]`). Pin with the factory-capture regression pattern (`useSimpleSpellHandlers.auraOfVitality-cast-log.test.js` / foresight-sp052 precedent — captures `createConfirmHandler` args; the `confirm-payloads` suite structurally cannot catch cast-row mis-stamps).

## Notes
- Filed per ownership law by the orchestrator from the AoV fixer's audit findings (2026-12-06); repro has been live-confirmed only for Aura of Vitality — each remaining spell needs its own live confirmation before the fix.
- Not fixed by the AoV commit; that change touched only the `auraOfVitality` spec.

## Resolution (2026-12-06, FIX: FIXED)

### What was actually broken (re-derived from current code, picker mounts verified in
`TargetSpellPopups.jsx`, `CreatureTargetPopups.jsx`, `CharActionSpellPopups.jsx`)
38 picker-gated `SIMPLE_SPELL_SPECS` entries lacked the SP-127 `confirmTargets` clause:
- **Array transport** (31) — got `confirmTargets: (d, pending, sel) => toArray(sel)`:
  `bane, bless, faerieFire, holyAura, slow, haste, invisibility, greaterInvisibility,
  feignDeath, longstrider, beaconOfHope, heroesFeast, auraOfLife, auraOfPurity,
  circleOfPower, compulsion, deathWard, heroism, mageArmor, sanctuary` and
  `hex` (raw-string pickers — toArray normalizes), `sleetStorm, holdMonster, holdPerson,
  polymorph, charmPerson, charmMonster, banishment, stinkingCloud, confusion, web`
  (CreatureSelectionModal multi-select lanes) — full census pinned by the sweep suite.
- **Object transport `{targetName}`** (7) — got `confirmTargets: (d, pending, sel) => [sel.targetName]`:
  `heal, spareTheDying, regenerate, healingWord, removeCurse, lesserRestoration,
  greaterRestoration` (the two restorations confirm with `{targetName, condition|selections}`
  from their second-stage pickers — creature name still rides `sel.targetName`).

### Already correct / not broken (verified, untouched)
- `aid, trueSeeing, windWalk, foresight, auraOfVitality, protectionFromEvilAndGood,
  revivify` already carried clause-appropriate `confirmTargets`.
- `cureWounds, animalFriendship, prismatic_spray` are `castLogOwnedByExecution` — the
  confirm seam stamps NO row, so no mis-stamp is possible (pinned in the new suite).
- **holyAura verdict: REACHABLE, was broken, fixed.** The bug file's "no picker mount"
  claim was stale — the mount exists in `CreatureTargetPopups.jsx` LATE_CREATURE_POPUP_RENDERERS
  (pendingHolyAura guard, CreatureSelectionModal array transport), and `gateHolyAura`
  arms `creatureTargets` (`spellGates.js:281-292`).
- The 2024 lane needs nothing extra: `SIMPLE_SPELL_SPECS` is one ruleset-neutral list —
  both rulesets run through the same confirm seam (all repro casts were made on 2024 chars).

### Live repro (before fix, test-campaign, :5173)
- `Longstrider` (array, Wild_Sage_Druid, chose LAST candidate Wild_Sage_Druid): cast row
  `targetName: "AasimarTest"`, `targets` = all 15 candidates. REPRODUCED.
- `Heal` (object, AberrantSorcerer temp-granted `spells[] +Heal`, chose HexWarlock): cast
  row `targetName: "AasimarTest"`, `targets` = all 15. REPRODUCED.
- After fix, same lanes re-cast: `Longstrider → targets ["FeyRanger"] targetName FeyRanger`,
  `Heal → targets ["HexWarlock"] targetName HexWarlock` — exact. Adjacent unchanged lane
  sanity: `Aid` multi-select ["FeyRanger","HexWarlock"] still stamps the selection exactly.
- Remaining specs: code-proved via the transport-shape census above + pinned by the new
  table-driven suite (per-spec live casts for 38 lanes not required; the defect is one
  shared default, two transport families, both live-witnessed).

### Changed files
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` — 38 `confirmTargets`
  clauses + one sweep law comment; one row each, no new architectures, no new event types,
  no double rows.
- NEW `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.confirm-targets-sweep.test.js`
  — factory-capture pattern (auraOfVitality twin): census test forces every spec into a
  transport bucket, per-spec pins for both families, two-stage restoration payloads,
  protectionFromEvilAndGood custom clause, castLogOwnedByExecution flags.
- Fixture migration (same change, per no-legacy law): `useSpellMetamagicFlow.complex-handlers.charm-heal.test.js`
  (charmPerson cast-row expectation was pinning the mis-stamp — all 3 gate candidates) and
  `useSpellMetamagicFlow.spellConfirm.test.js` (removeCurse fixture called the object-transport
  lane with the array shape the real popups never dispatch; handler itself requires
  `result.targetName`).

### Verification
- New suite 48/48; `src/hooks/combat/` folder 263 files / 2000 tests green; FULL suite
  `npm run test:run` 759 files / 11402 tests green; `npm run lint` zero warnings.
- Cleanup: temp rigs restored byte-exact (ElderPaladin `6e4341e4…`, AberrantSorcerer
  `b4864b73…`); browser closed BEFORE admin clears; change-data `{}` + log `[]` GET-verified,
  store files ABSENT; `git status --porcelain public/` EMPTY.
