# Bug: Travel `event_skip` / `event_reroll` log rows always stamp `terrain: null` while `event_accept` stamps the real terrain

## Summary

The travel audit lane logs `event_accept` rows with the hex's terrain filled in, but the sibling `event_skip` and `event_reroll` rows hardcode `null` for terrain even though the same handler has the position available. Every skip/reroll row in the chronicle/log ledger therefore carries a permanently-missing terrain field that is trivially derivable and that its sibling rows record.

## Steps to reproduce

Start state: in `test-campaign`, GM on localhost, on any hex board.

1. Arm **Travel mode** and plan a route (hex click), then advance until any event dialog appears (`Advance One Hex`; the event roll can be forced by pinning `Math.random` low during one press — see Playbook pin discipline).
2. Press **Re-roll**, then when a new event shows press **Skip**.
3. Open the Log view (or `GET /api/campaigns/test-campaign/log`) and read the three rows.

## Expected behavior

`travel/event_skip` and `travel/event_reroll` rows carry the same field set as `travel/event_accept`, including the hex terrain (`terrain: "plains"` etc.) — the position is known in both handlers.

## Actual behavior

Verbatim rows from a live run (same hex `(6,2)`, same weather):

- `advance_with_event`: `"terrain": "plains"` ✓
- `event_reroll`: `"terrain": null` ✗
- `event_accept`: `"terrain": "plains"` ✓

Both the accept handler (`HexMap.jsx handleEventAccept`, ~:624-626) and the advance path compute `tileTerrain = terrain[hexKey(pos.q,pos.r)] || 'plains'` before logging; the skip and reroll handlers pass a literal `null` in that slot instead.

## Likely location

Confident: `src/components/hex-map/HexMap.jsx` — `handleEventSkip` (~:678-683) and `handleEventReroll` (~:685-690) call `logTravel('event_skip'|'event_reroll', pos, null, weather, { evt })`, while `handleEventAccept` derives `tileTerrain` from the same `pos`/`terrain` and passes it. No comment justifies the null; the `terrain` prop is in scope in both handlers.

## Suggested fix

In `handleEventSkip` and `handleEventReroll`, derive the terrain exactly as `handleEventAccept` does (`const tileTerrain = terrain[hexKey(pos.q,pos.r)] || 'plains'`) and pass it to `logTravel`. Consider hoisting the pos/terrain derivation once (shared helper) so all three event lanes and the accept chain can never drift again. Update/extend the co-located `HexMap.additional.test.jsx` event-logging rigs to pin terrain on all three actions.

## Severity

**Minor UX issue** — no feature breaks, but the travel audit ledger is silently incomplete for two of the four event actions, and the Chronicle/log consumers that display terrain per row will show a hole on skip/reroll beats. One-line fix at the producer.

## Resolution

**FIXED** (verified 2026-12-08). The black-box diagnosis was accurate: `handleEventSkip`/`handleEventReroll` in `src/components/hex-map/HexMap.jsx` passed a literal `null` in the terrain slot of `logTravel(...)` while `handleEventAccept` (and `handleAdvance`) derived `terrain[hexKey(pos.q,pos.r)] || 'plains'` from the same `pos`.

**What changed:**
- `src/components/hex-map/HexMap.jsx` — hoisted the accept path's derivation into a file-local pure helper `hexTerrainAt(terrain, pos)` (module scope, non-exported — no `react-refresh/only-export-components` trip) and used it in all three event handlers (`event_accept` derivation is byte-identical, `event_skip`/`event_reroll` now fill the terrain slot; both gained `terrain` in their `useCallback` deps). Null/absent `pos` keeps the historical `terrain: null`. No game state moves — audit-log producer only; row shape/field set unchanged.
- `src/components/hex-map/HexMap.additional.test.jsx` — the "Event skip and reroll" rig now mounts with `terrain: { '12,6': 'forest' }` on the event hex and pins `terrain: 'forest'` on both rows (previously pinned the broken `terrain: null`). Accept rows were already terrain-pinned by existing rigs.

**Ruleset check:** the lane is ruleset-neutral — `event_skip`/`event_reroll` are produced only by `HexMap.jsx` (repo-wide grep); no 2024-ruleset sibling needed the fix.

**Verification:**
- Live repro before fix (`test-campaign`, sandbox outdoor map, `Math.random` pinned to land the same "Hill Giant" combat event on hex 21;10): `travel/advance_with_event` terrain `"hills"` but `travel/event_skip` and `travel/event_reroll` terrain `null`.
- Live re-verification after fix (same rig): `advance_with_event` `"hills"`, `event_skip` `"hills"`, `event_reroll` `"hills"`, and a fresh Accept → `event_accept` `"hills"` with the trip resuming normally (pathIndex advances, dialog closes). Zero console errors.
- `npx vitest run src/components/hex-map` — 624 passed; touched-hook run (`src/hooks/management`) green; `npm run lint` exit 0 (zero warnings).
- Cleanup done: throwaway `qa-terrain-sandbox` map deleted, Admin → "Yes, Clear Change Data" + "Yes, Clear Log" (GET-verified `change-data` `{}`, `log` `[]`).
