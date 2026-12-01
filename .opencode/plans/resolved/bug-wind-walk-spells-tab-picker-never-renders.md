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

## Resolution (FIXED 2026-11-30, fixer run)

**What was actually wrong (deeper than the "Likely location"):** the dead gate had TWO stacked layers, both verified live before any code was touched.

1. **Root layer — `src/hooks/combat/useSpellMetamagicFlow/index.js` never re-exposed the Wind Walk trio.** `buildPendingStates` produces `pendingWindWalk` and `useSimpleSpellHandlers` builds `handleWindWalkConfirm`/`handleWindWalkSkip` (SIMPLE_SPECS key `WindWalk`), but the composition hook destructures/returns an explicit name-list that omitted all three. Every host destructuring them (CharSpells AND CharActions — whose `actionPendingWindWalk` at `CharActions.jsx:639` was pulling `undefined`) got dead props, which is why the ALLY_SELECTION_MODAL_SPECS entry at `CharActionSpellPopups.jsx:48` never fired either — effectively NO host anywhere could render the picker. (Live tell during the fix: wiring only the Spells-tab host per this file's suggestion still reproduced the silent no-op — the pending simply never reached the component.)
2. **Host layer (this file's diagnosis, confirmed):** `CharSpells.jsx` never destructured/passed the trio and no `char-spells/` renderer existed for it — confirmed by the first live repro (Cast Spell → popup closes; 0 overlays, 0 toasts, 0 log rows, no `Wild_Sage_Druid` change-data bucket, zero console).

**Correction to the suggested fix:** the renderer belongs in `char-spells/CreatureTargetPopups.jsx`, NOT `TargetSpellPopups.jsx`. Wind Walk is a multi-target chooser (up to 10) — its twins are the Pass Without Trace / Bless `CreatureSelectionModal` entries (which support `maxTargets`); `TargetSpellPopups` hosts single-radio `SecondaryTargetModal`s with no cap concept. The filed suggestion conflated the two files.

**Files changed:**
- `src/hooks/combat/useSpellMetamagicFlow/index.js` — export `pendingWindWalk`, `handleWindWalkConfirm`, `handleWindWalkSkip` (mirror the True Seeing wiring).
- `src/components/char-sheet/char-spells/CharSpells.jsx` — destructure the trio; pass as props into `<CreatureTargetPopups>` beside the Pass Without Trace wiring.
- `src/components/char-sheet/char-spells/CreatureTargetPopups.jsx` — new `pendingWindWalk` entry in `LATE_CREATURE_POPUP_RENDERERS` (title/icon/copy byte-matching the CharActions host's WW1 spec; `maxTargets` threaded via `flowMaxTargets` so the disk 10-cap rides the pending).
- `src/components/char-sheet/char-spells/CharSpells.Popups.targetSelection.test.jsx` — regression pins: `CREATURE_MODAL_SPELLS` Wind Walk row (pending → modal → confirm-array/skip routing) + a cap pin asserting the gate's `maxTargets` byte threads to the chooser and dispatches only the checked names.

**Verification:**
- Red-once: renderer guard disabled → both new pins fail with NO dialog (the exact broken face); restored.
- Tests: `CharSpells.Popups.targetSelection.test.jsx` 64/64; `src/components/char-sheet/char-spells/` 348/348; `src/hooks/combat/useSpellMetamagicFlow/` 145/145. Lint: zero warnings.
- Live (test-campaign, grant recipe + restore per file, md5 `5eb3c237a…` verified byte-exact after): Wind Walk Cast press now opens the `.sp-overlay` picker ("Wind Walk" / 16 candidates incl. caster + Goblin / "Cast Wind Walk (0)" / "Skip"); selecting 10 disables the remaining 6 (disk cap honored); confirming 2 lands `spell` cast row + two `ability_use` rows ("Goblin assumes a gaseous cloud form (Wind Walk, 8 hours) — Fly Speed 300 feet (hover)…"), lv6 slot 2→1, and the `{expiryRounds: 4800, 'rest'}` ladder clock in `pendingExpirations` — the WW machine now arms its clock/buff/revert chain from the sheet entry (the run-B "natural cast producer legs" unblock).
- Adjacency sanity: Pass Without Trace control from the same tab opens and Skip closes zero-write.
- Closeout: tab closed → admin clear-change-data `{}` + clear-log `[]` → fixture restored byte-exact → dev pair killed, ports dark → `git status public/` clean.

Note: `pendingShieldOfFaith` remains a producerless pending (no `spellGates` entry) — untouched, per this file's own ruling. The gate-picker host-audit guard-test idea in the improvement backlog would have caught the index.js drop-layer too.
