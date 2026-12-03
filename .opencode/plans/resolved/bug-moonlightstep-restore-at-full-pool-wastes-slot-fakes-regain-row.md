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

## Resolution

**FIXED 2026-12-03 (fix run).** The diagnosis in "Likely location" was confirmed verbatim against the code: `canConvert` gated only on slot availability, `handleConvert`'s commit-time re-read re-checked only `liveSlots[selectedLevel] <= 0`, and the `Math.min(maxUses, …)` clamp absorbed the zero-gain spend while the same handler's `${newUses}/${maxUses}` interpolation logged the false row. The `97ba96385` vacancy-gate half of the Wild Resurgence precedent had indeed never been ported to this sibling (the `87e103f66` fix only ported the stale-dwell re-read/refuse/echo lanes).

**Files changed:**
- `src/components/char-sheet/modals/MoonlightStepResourceModal.jsx` — ported the parent's vacancy law: `const usesPoolFull = currentUses >= maxUses`; `canConvert = !usesPoolFull && availableSlots[selectedLevel] > 0`; at full pool the ladder + CTA are replaced by the honest `.resource-pool-blocked` copy `Your Moonlight Step uses are already full.` (mirrors the parent's blocked faces — "button gone", not merely disabled); `handleConvert`'s commit-time re-read now re-runs BOTH predicates against the live buckets (`liveSlots[selectedLevel] <= 0 || liveUses >= maxUses`) and refuses via `refuseStaleCommit()` zero-write/zero-log. The `Math.min` stays as the parent's belt-and-braces shape but is now unreachable as a regain absorber (guarded `liveUses < maxUses`). The pre-existing `addStorageChangeListener` echo subscription makes the dwelling face re-anchor bidirectionally for free.
- `src/components/char-sheet/modals/MoonlightStepResourceModal.test.jsx` — migrated the pre-fix pins: the "never restores uses above maxUses (payload stays 1)" test (which pinned the zero-gain spend itself) is rewritten as the full-pool refusal pin; the fixture-face tests (title/buttons, level census, default-selection, sp-overlay shell, missing-data) gained `moonlightStepUses: '1'` vacancy seeds since the default null-runtime read derives a FULL pool; the missing-data test now asserts the honest 0/0 blocked face (maxUses 0 ⇒ pool full ⇒ ladder gone) instead of a zeroed disabled table.
- `src/components/char-sheet/modals/MoonlightStepResourceModal.full-pool-refusal.test.jsx` — NEW regression pin mirroring `ResourcePoolModal.full-slot-refusal.test.jsx`: explicit-full refuse face; the live repro face (absent bucket defaults uses to max — CTA never renders); mid-dwell echo fill re-anchors ENABLED → blocked copy zero-write; the stale-dwell commit-time refusal (mirror flips before re-render, render-ENABLED button clicked → zero writes/zero log/re-anchored face); and the honest regain control (vacancy press spends slot, restores use, exact `(2/2)` row).

**Dual-ruleset check:** Moonlight Step is authored only in `public/data/2024/classes.json` (2024 Circle of the Moon); no 5e twin exists — no sibling port needed. This modal is the ONLY +1 regain writer for `moonlightStepUses` (writers census).

**Live re-verification (test-campaign, sanctioned Circle-of-the-Moon cold-disk rig on FixtureLandDruid, restored byte-exact `e4f00d7c…` afterward with the browser closed):**
- Repro pre-fix: pool 3/3, `Expend Level 2 Slot` ENABLED; press spent `spell_slots_level_2`→2, `moonlightStepUses` stayed 3, one false row `(3/3)`, tracker still `3/3` — bug confirmed exactly as filed.
- Post-fix full-pool face: modal re-opened at 3/3 → `Your Moonlight Step uses are already full.` renders, CTA count 0, table count 0, bucket byte-unchanged (`slot2: 2, uses: 3`) — zero write confirmed.
- Honest adjacent path: vacancy seeded (`moonlightStepUses`→1) — the DWELLING modal re-anchored live via echo (hint `Current uses: 1/3`, CTA returned enabled); press committed honestly: `spell_slots_level_2` 2→1, `moonlightStepUses` 1→2, new row reads `(2/3)`, tracker renders `2/3`, modal closed.
- Churn swept: closed-tab admin clears, change-data `{}` + log `[]` GET-verified, store files disk-ABSENT; dev pair killed, :80/:5173 dark; all fixture md5s back at baseline pins.

**Test/lint results:** `npx vitest run` on the three MoonlightStep files: 20/20 green; full `src/components/char-sheet/modals/` folder: 274 files / 2213 tests all green; `npm run lint`: zero warnings.
