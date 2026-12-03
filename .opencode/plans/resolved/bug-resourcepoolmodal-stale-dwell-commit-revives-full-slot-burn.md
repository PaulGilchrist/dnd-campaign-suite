# bug-resourcepoolmodal-stale-dwell-commit-revives-full-slot-burn

## Summary
The `97ba96385` Wild Resurgence fix gates the reverse conversion (Wild Shape → Level-1 slot) only at RENDER time. `handleReverse` commits from the stale render closure (`currentWS`, `currentSlots`) with no commit-time re-read and no live adoption of `change-<campaign>-<char>` echoes. If the druid's level-1 slots are refilled by an external writer while the ResourcePoolModal is open (mid-dwell), pressing the still-enabled Convert button burns a Wild Shape use and the once-per-Long-Rest latch for a zero-gain slot and logs a false "regain a level 1 spell slot" row — the exact dishonest face the fix eliminated on fresh renders, revived via the stale-render lane. `handleForward` and `handleArchdruidConvert` share the same closure-trusting pattern (stale `currentWS + 1` / `currentSlots[lvl] + 1` writes can also stomp fresher server bucket values).

## Steps to reproduce
1. In test-campaign (localhost), with a clean change-data baseline, create the vacancy seed via the wildcard lane in the mounted tab's page context: `POST /api/campaigns/test-campaign/FixtureLandDruid` body `{"value":{"spell_slots_level_1":3}}` (max L1 slots = 4, so a vacancy exists and the reverse section is legitimately convertible).
2. Open FixtureLandDruid's character sheet; click the Special Actions row `Wild Resurgence:`.
3. Confirm the modal's reverse section renders the ENABLED button `Convert 1 Wild Shape → Level 1 Slot` (fresh render honestly sees the vacancy — this is the post-`97ba96385` correct face).
4. WITH THE MODAL STILL OPEN, refill the slot externally: `PATCH /api/campaigns/test-campaign/FixtureLandDruid` body `{"value":{"spell_slots_level_1":4}}` — the same bytes a rest/recovery seam writes through the store. Wait ~1 s for the SSE echo to land in the client mirror.
5. Observe: the modal face does NOT update (button still enabled, no blocked copy) — the component has no reactive subscription on the slot/uses keys.
6. Press `Convert 1 Wild Shape → Level 1 Slot`.
7. GET `/api/campaigns/test-campaign/FixtureLandDruid` and the campaign log.

## Expected behavior
Either the open modal live-adopts the echo and re-anchors the reverse section to the honest blocked copy `Your level 1 spell slots are already full.` (the `52e60a1aa` SpellDetailPopup adoption pattern), or the commit re-reads the live bucket at press time and refuses with zero writes / zero log (lapsed-gate / commit-guard precedent, e.g. `healingHandler.gateMonkHealCommit`). A commit at full slots must never spend a use or the latch.

## Actual behavior
Lived 2026-12-02 (run AC): step 7 census showed
- `wildShapeUses: 3` (was 4 — a use burned),
- `spell_slots_level_1: 4` (unchanged — the `Math.min(maxSlots[1], currentSlots[1] + 1)` at `ResourcePoolModal.jsx:204` computed `min(4, 3+1)` from the STALE closure, so nothing was regained),
- `wildResurgenceReversedThisRest: true` (once-per-Long-Rest latch burned),
- exactly ONE `ability_use` log row claiming "FixtureLandDruid expended one use of Wild Shape to regain a level 1 spell slot." — the regain never happened (the row lies).

Four in-modal censuses across ~3.6 s after the seed write also proved the face never re-anchors (blocked copy persisted when re-opening was the only way to refresh).

## Likely location
Confident: `src/components/char-sheet/modals/ResourcePoolModal.jsx` — `currentSlots`/`currentWS` are non-reactive `getRuntimeValue` reads computed once per render (lines ~152-163); `handleReverse` (line ~200), `handleForward` (line ~183), `handleArchdruidConvert` (line ~225) all commit from those closure values with no commit-time re-read. The render-time gates (`revSlotsFull`, `revPrereqsMet`, `canForward`, `archdruidCanConvert`) police only the render that produced the button.

## Suggested fix
Mirror the shipped `52e60a1aa` + commit-guard precedents:
1. Cheapest correctness: re-read the live values at commit time inside all three handlers (`getRuntimeValue(name, 'spell_slots_level_1')`, `computeCurrentWildShape`, `getRuntimeValue(name, REV_USED_KEY)`) and re-run the vacancy/prereq predicate before writing; on refusal, keep the modal open and flip to the honest `.resource-pool-blocked` copy (or close with the refusal popup face). This alone kills the write-side hazard regardless of render staleness.
2. Optionally subscribe the modal via `useRuntimeValue` on the slot/uses/latch keys (the SpellDetailPopup adoption pattern) so the FACE also re-anchors live.

## Severity
Data integrity risk — a confirmed burn of a per-day resource + a once-per-Long-Rest latch with a false audit row, and the same stale-batch pattern can stomp fresher bucket values (`wildShapeUses`) across a concurrent rest seam. Reachable by a two-tab/long-rest interleave (GM tabs can rest any character while a player tab dwells the modal); proven live via the same store bytes that lane writes.

## Resolution
FIXED 2026-12-03 (fix subagent run). Root cause confirmed as diagnosed: the `97ba96385` vacancy gate was render-time only, and all three converters (`handleForward`/`handleReverse`/`handleArchdruidConvert`) committed from the render closure with no commit-time re-read and no echo subscription.

### What changed
`src/components/char-sheet/modals/ResourcePoolModal.jsx`:
1. **Commit-time re-read guard in all three handlers** (the `healingHandler.gateMonkHealCommit` refuse-before-spend precedent): each press re-reads the live buckets (`readCurrentSlots` — extracted so render and commit derive from one shared reader — `computeCurrentWildShape`, the FWD/REV keys, and `getCurrentCombatRound`), re-runs the same vacancy/prereq predicate, and on refusal spends NOTHING — zero `setRuntimeBatch` writes, zero `addEntry` log rows, modal stays open; the tick re-render flips the section to the honest `.resource-pool-blocked` copy. Passing commits now WRITE FROM THE LIVE VALUES (stale `currentWS ± 1` / `currentSlots[lvl] + 1` arithmetic replaced by `liveWS`/`liveSlots`), so a fresher server-side bucket is never stomped.
2. **Live adoption** (the `52e60a1aa` open-modal echo era, `useTrackedResource`'s `addStorageChangeListener` store-listener idiom): the modal subscribes to the character's runtime-store notifies; any bucket change re-renders, so an open modal re-anchors every section face (button enable/disable, blocked copy) as echoes land — no click is ever needed to discover the lapsed gate.

Dual-ruleset: `ResourcePoolModal.jsx` is ruleset-agnostic (single shared component; `resourcePoolHandler.js` only opens the modal, no duplicated commit lane) — no 2024 sibling needed the fix. `MoonlightStepResourceModal.jsx` shares the closure-trusting pattern but is circle-of-the-Moon-only with no roster carrier; left untouched (scope), flagged for the backlog.

### Verification
- **Live repro pre-fix (test-campaign, localhost, run AC steps 1–7 verbatim):** vacancy seed `POST /:c/FixtureLandDruid {value:{spell_slots_level_1:3}}` → ENABLED button → mid-dwell `PATCH {spell_slots_level_1:4}` → face never re-anchored, press burned `wildShapeUses 4→3` + latch + false regain row. Bug reproduced exactly.
- **Live re-verification post-fix, same steps:** after the mid-dwell `PATCH 4` the OPEN modal live-adopts the echo (~1.5 s) — Convert button disappears, honest `Your level 1 spell slots are already full.` renders, modal stays open; bucket census `{spell_slots_level_1:4}` ONLY (no `wildShapeUses`, no `wildResurgenceReversedThisRest`), log `[]` — zero writes, zero rows. Flipping the slot back to a vacancy re-anchors the face to the ENABLED button and the press commits honestly (`uses 4→3`, `slot 2→3`, latch, ONE accurate `ability_use` row). Forward leg re-derived live (`uses 0→1`, `slot 3→2`, round stamp, ONE honest row). Zero console errors/warnings.
- **New regression test** `ResourcePoolModal.stale-dwell-commit.test.jsx` — 11 tests: live-adoption re-anchor (both directions), commit-refusal faces (refilled slot / externally armed latch / drained uses / refilled archdruid target / drained archdruid uses / same-round cross-tab stamp / drained selected slot), and commit-from-live-value pins (rev `2+1=3` not stale `3+1=4`; fwd spends live `1→0` not stale `2→1`). All pass.
- `npx vitest run src/components/char-sheet/modals` → 272 files / 2202 tests GREEN (the two existing ResourcePoolModal test files gained `addStorageChangeListener` in their module-mock factories).
- `npm run lint` → zero warnings. `node .opencode/plans/no-timers-guard.mjs` → OK (no timers added).
- Exit baseline: change-data `{}` + log `[]` (closed-tab admin clears), `FixtureLandDruid.json` md5 `e4f00d7c3633b4650b93e22641e5b46d` byte-exact (registry baseline wildShapeUses 4 / slots full / latch false is the bucket-ABSENT default), dev pair killed.
