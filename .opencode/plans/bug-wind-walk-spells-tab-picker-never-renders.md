# bug-wind-walk-spells-tab-picker-never-renders

## Summary
Casting **Wind Walk** from the character sheet Spells tab is a silent no-op: the spell-detail popup closes and NOTHING happens — no target picker, no popup, no log row, no slot spend, no console error. The cast is consumed by `gateWindWalk` (which returns `handled=true`), but the Spells-tab host never renders the resulting `pendingWindWalk` picker, so the entire LANE WW1/WW2 cast entry is unreachable from the sheet and fails with zero feedback.

## Steps to reproduce
1. In `test-campaign`, temporarily grant Wind Walk to a Druid (this run: appended `"Wind Walk"` to `public/campaigns/test-campaign/Wild_Sage_Druid.json` `spells`, restore byte-exact after — md5 `5eb3c237a61cd55916232fc1a02de20f`).
2. Open the Wild_Sage_Druid sheet (Spells tab). The level-6 table lists “Wind Walk” (1 min / 30 feet / 8 hours).
3. Click the Wind Walk row → the spell detail popup opens (shows 2024 disk prose, “Slots Remaining: 2 slots”).
4. Click **Cast Spell**.
5. Observe: popup closes, no overlay, no toast, no log row, no change-data write. Re-confirm: `GET /api/campaigns/test-campaign/log` stays `[]` and `GET .../change-data` shows NO `Wild_Sage_Druid` bucket.
6. Control A (same tab, same gate family): cast **Pass Without Trace** from Wild_Sage_Druid → the `.sp-overlay` target picker opens (“Cast Pass Without Trace (0)” / “Skip”).
7. Control B: cast **Aid** (temporarily granted to War_Cleric, restored) → the Aid picker opens normally (“Cast Aid (0)” / “Skip”).
8. Console census after the Wind Walk press: 0 errors, 0 warnings.

## Expected behavior
Per `src/hooks/combat/spellGates.js` `gateWindWalk` (+410–417) and the WW1 handler header (“the LIVE target chooser is the gated confirm lane: spellGates gateWindWalk → CreatureSelectionModal”), pressing Cast Spell should open the Wind Walk target picker (up to 10 creatures, caster included).

## Actual behavior
`gateMetamagic` → `tryGateSpell('wind walk')` → `gateWindWalk` sets `cfSetPending('windWalk', …)` and returns `handled:true`, so `useSpellMetamagicGates.js:433` short-circuits `if (handled) return;`. In the Spells-tab host the pending is written into a store nothing reads: the popup closes and the cast vanishes silently. No fallback refusal face, nothing spent.

## Likely location (confident, code-verified)
- `src/components/char-sheet/char-spells/CharSpells.jsx` — the `useSpellMetamagicFlow` destructure at line 168 does NOT include `pendingWindWalk` / `handleWindWalkConfirm` / `handleWindWalkSkip`; the popup prop block (~line 358, where `pendingTrueSeeing={...}` etc. are passed) has no Wind Walk entry.
- `src/components/char-sheet/char-spells/SpellTargetPopups.jsx` + `TargetSpellPopups.jsx` — no `pendingWindWalk` renderer anywhere in `char-spells/` (grep count 0).
- The renderer DOES exist for other hosts: `src/components/char-sheet/CharActions.jsx:639/822–824` + `src/components/char-sheet/CharActionSpellPopups.jsx:48` — but the Actions-tab gate entry (`handleActionSpellDamageClick`) only fires for spell rows with damage chips; Wind Walk is a Utility spell, so effectively NO mounted host ever renders the picker from a sheet cast.
- Registry diff (`pendingStates.js` 66 keys vs CharSpells destructure): `windWalk` and `shieldOfFaith` are the missing pair; `aid` looked missing to the regex but is live-proven rendering (control B), so Wind Walk is the only live-confirmed dead gate. `pendingShieldOfFaith` has no `spellGates` entry (no gate producer found) so it was not treated as a bug.

## Suggested fix
Mirror the Pass Without Trace / True Seeing wiring on the Spells-tab host: destructure `pendingWindWalk, handleWindWalkConfirm, handleWindWalkSkip` in `CharSpells.jsx` (line 168), pass them as props into the popups host (~line 358), and add a `p.pendingWindWalk &&` multi-target picker block in `TargetSpellPopups.jsx` (twin the `pendingTrueSeeing`/`pendingPassWithoutTrace` renderer, honoring `maxTargets` from the pending). A regression test should assert the picker opens from the sheet Spells tab (the SIMPLE_SPECS `windWalk` confirm runner at `useSimpleSpellHandlers.js:339` is already in place).

## Severity
Broken feature — a fully built, owner-sanctioned lane (WW1/WW2, shipped 2026-11-30) has an inert primary cast entry that silently swallows the press with zero feedback; the cast can never arm its clock/buff/revert machine.
