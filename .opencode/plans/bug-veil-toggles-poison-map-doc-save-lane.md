# Torchlight / Last Seen toggles poison the whole map doc — every later save 400s until reload, and the toggles never persist

## Summary

Pressing the indoor board's `Torchlight` or `Last Seen` toolbar toggle writes `lighting`/`lastKnownMode` into the map-document object (both toggles are designed to persist on the document — `Map.jsx:703-708`, "the GM press rides the ~1s autosave"). The server's whole-doc PUT whitelist `MAP_DOC_TOP_LEVEL_KEYS` (`server/routes/maps.js`) does NOT contain either key, so the debounced PUT is rejected 400 `Map save rejected: unknown map field(s): "lighting", "lastKnownMode"`. Worse than a failed toggle: the poisoned key stays in the client's `mapData` (even after toggling back OFF — the key exists with value `false`, and unknown-in-whitelist means unknown whatever the value), so EVERY subsequent map edit from that board — token drags, wall drawing, camera sync — also 400s until the board is remounted. The features are simultaneously inert (the flag never reaches disk) and destructive (the whole board's save lane is dead for the session).

## Steps to reproduce

1. In `test-campaign` (GM/localhost origin), create a throwaway indoor map via API (any doc works — none of the four baseline docs carry the fields either):
   `POST /api/campaigns/test-campaign/maps` body `{"name":"BA Veil Sandbox","type":"indoor","gridSize":20,"players":[{"id":"feyranger","name":"FeyRanger","gridX":2,"gridY":2}]}`
2. Maps → `Open "BA Veil Sandbox"`. Verify a plain token drag autosaves 200 (GET the doc, position moved).
3. Press the `Torchlight` toolbar button (`button[aria-label="Torchlight"]`; also press `Last Seen Ghosts`). Watch the console: ~1 s later `Error saving map data: Error: Map save rejected: unknown map field(s): "lighting", "lastKnownMode" — …` (400) appears, and the `.map-save-status[role=alert]` strip `Save failed — nothing was saved. Try again.` / `Retry` shows.
4. CONTROL probe: press both toggles again to turn them OFF (board chrome unmounts), then drag a token to a new cell and wait ~2.5 s.
5. `GET /api/campaigns/test-campaign/maps/ba-veil-sandbox`.

## Expected behavior

Either the toggles persist their flags (a 200 PUT and the field on disk, per `useSSESync.js:64-69` which already merges a `lastKnownMode` snapshot key, and per the design comments "per-map document flag … the GM press rides the ~1s autosave"), or the flags are session-local and never enter the save payload at all. And an unrelated later edit (a token drag) must never be refused because a view toggle was pressed.

## Actual behavior

- Steps 3: two 400s + two red console lines `Error saving map data: Error: Map save rejected: unknown map field(s): "lighting", "lastKnownMode" — a map document carries only its known top-level fields…` (stack `mapsService.js:172 saveMapData`). The toggle chrome itself flips (`aria-pressed=true/false` both ways; `light-cell-ring` layer mounts/unmounts with Torchlight) so it LOOKS live.
- Step 4 control: the ordinary token drag PUT carries `players [[FeyRanger,4,4],[FixtureFighter5e,8,5]]` → **status 400**; the board shows the failure strip; disk still holds `FeyRanger (6,5)` — the drag never lands. Console error count keeps climbing as the `1b5dd29ae` retry ladder re-PUTs the poisoned queued doc.
- Step 5: disk doc carries NEITHER `lighting` nor `lastKnownMode` (toggles do not survive reload — the press is silently lost).
- Scope is universal, not sandbox-specific: none of the four baseline maps (`battle-arena`, `item-showcase`, `poi-showcase`, `test-map`) carry the fields at top level (disk grep), so any press on any existing doc produces the same 400.

## Likely location

Confident (code read, not guess):

- `src/components/map/Map.jsx:705-708` — `onToggleLastKnown`/`onToggleLighting` spread `lastKnownMode`/`lighting` into `mapData` (the save payload source).
- `server/routes/maps.js` — `MAP_DOC_TOP_LEVEL_KEYS` (the freeze-set around line 416) + `wholeMapUnknownFieldError`; its inventory comment says it was audited "live 2026-11-30 against the create builders [and] every client PUT producer", but both flag features landed outside that audit: `git log -S` shows the whitelist came from `2ef43098f` (nested-view foot-gun guard), while `177b50ec4` (Last Seen, claiming "zero server route/guard/key changes") and `c8137b5ae` (lighting veil) added document-flag producers without extending the set.
- `src/services/maps/mapsService.js:172` — where the refusal surfaces as `Error saving map data:`.

## Suggested fix

Add `'lastKnownMode'` and `'lighting'` to `MAP_DOC_TOP_LEVEL_KEYS` in `server/routes/maps.js` — both are legitimate top-level document flags: `useSSESync.js` already merges `lastKnownMode` from the broadcast snapshot ("a GM-authored boolean flag on the document"), the PUT route publishes the body verbatim, and the client GET→PUT spread round-trips them. Then pin the round-trip: server test that a PUT carrying either flag 200s + lands on disk + echoes through `map-data-*`; client test that a toggle press flushes exactly one successful PUT. Also consider a guard test that enumerates every `setMapData(prev => ({...prev, <key>}))` producer in the indoor editor against the whitelist so the next document flag cannot ship the same way.

## Severity

Broken feature + data integrity risk — two shipped GM controls are silently non-persistent, and pressing either kills the entire map save lane for the mounted board until reload (every later edit 400s; only the `1b5dd29ae` failure strip hints at it, and it reads as an unexplained "Save failed" for unrelated work).
