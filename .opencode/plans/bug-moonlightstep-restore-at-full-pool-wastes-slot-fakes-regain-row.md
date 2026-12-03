# bug: Moonlight Step restore converts at a FULL uses pool — slot wasted, regain row false

## Summary

`MoonlightStepResourceModal` ("Moonlight Step — Restore Uses") gates its `Expend Level N Slot` button ONLY on slot availability (`canConvert = availableSlots[selectedLevel] > 0`) — there is **no vacancy term on the Moonlight Step uses pool**. With the pool at `3/3`, the commit spends a level-2+ spell slot, the `Math.min(maxUses, currentUses + 1)` clamp silently forfeits the regain, and the `ability_use` audit row falsely claims `restored 1 use of Moonlight Step (3/3)` while the tracker stays `3/3`. This is the exact dishonest face of `bug-wildresurgence-reverse-conversion-wastes-use-at-full-slot` (FIXED `97ba96385` with a vacancy term + honest blocked copy), but the vacancy-gate half of that precedent was never ported to this sibling — the `87e103f66` sibling fix only ported the stale-dwell re-read/refuse/echo pattern.

## Steps to reproduce

1. Cold disk, in `public/campaigns/test-campaign/FixtureLandDruid.json`, set `class.subclass.name` `Circle of the Land` → `Circle of the Moon` (single occurrence; the sanctioned Circle-of-the-Moon rig, playbook §11; restore after).
2. Serve the app on localhost, enter `test-campaign`, select `FixtureLandDruid`.
3. The sheet auto-derives `Moonlight Step Uses: 3/3 (cur/max)` — confirm the pool is FULL.
4. Click the `Restore Uses` button (`b.clickable.moonlight-step-restore-btn`, title "Expend a level 2+ spell slot to regain 1 use of Moonlight Step").
5. In the modal, Level 2 is pre-selected and `Expend Level 2 Slot` is ENABLED even though uses are 3/3. Click it.
6. Wait ~2 s. Check the change-data bucket (`GET /api/campaigns/test-campaign/change-data` → `FixtureLandDruid`) and the campaign log.

## Expected behavior

With the uses pool at max, the conversion must refuse with zero write and honest blocked copy — the shipped sibling law for the identical face (`97ba96385`: reverse Wild Resurgence refuses at full slots with `Your level 1 spell slots are already full.`, zero-write/zero-log; Archdruid regain rows disabled at `>= max`). The disk text itself says "**restore** uses by expending level 2+ spell slot" (`public/data/2024/classes.json` Moonlight Step, `conversion: spell_slot_to_moonlight_step`, `conversionRate: level_2_plus`) — a restore onto a full pool is a no-op the app should gate, not perform.

## Actual behavior

LIVED FACE (pool 3/3, level-2 bucket absent = 3/3):
- After the press: `spell_slots_level_2: 2` (slot SPENT) and `moonlightStepUses: 3` (UNCHANGED — the `4` clamped away).
- Exactly one log row: `{"type":"ability_use","abilityName":"Moonlight Step","description":"FixtureLandDruid expended a level 2 spell slot to restore 1 use of Moonlight Step (3/3)."}` — the row claims a restoration that did not happen; the tracker still renders `Moonlight Step Uses: 3/3`.
- No blocked copy, no refusal, no console error — a silent zero-gain spend.

CONTROL (same modal, uses seeded 1/3): the identical press is HONEST — `spell_slots_level_2` 2→1, `moonlightStepUses` 1→2, row reads `(2/3)`. The lane is slot-availability-gated only; the vacancy gap is the bug.

## Likely location

Confident: `src/components/char-sheet/modals/MoonlightStepResourceModal.jsx` —
- `const canConvert = availableSlots[selectedLevel] > 0` (~:63) lacks a `currentUses < maxUses` vacancy term;
- `handleConvert` (~:90) commit-time re-read re-checks only `liveSlots[selectedLevel] <= 0` and then writes `moonlightStepUses: Math.min(maxUses, computeCurrentMoonlightUses(...) + 1)` — the clamp is the zero-gain absorber;
- the false `(N/N)` log row is the `${newUses}/${maxUses}` interpolation in the same handler.

## Suggested fix

Port the `97ba96385` vacancy pattern to this modal: add `const usesPoolFull = currentUses >= maxUses` to the render-time face (disable the convert button and render `resource-pool-blocked` copy e.g. `Your Moonlight Step uses are already full.`) and `usesPoolFull` to `handleConvert`'s commit-time re-read guard (`refuseStaleCommit()` zero-write/zero-log path). Update `MoonlightStepResourceModal.stale-dwell-commit.test.jsx` (or a new co-located file) to pin the full-pool refusal face + the honest regain face, mirroring `ResourcePoolModal.full-slot-refusal.test.jsx`.

## Severity

Data integrity risk — every full-pool press destroys a spell slot (resource loss the player cannot see coming) and pollutes the campaign log with a false restoration claim; a shipped sibling already treats this exact face as a bug.
