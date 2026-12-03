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
