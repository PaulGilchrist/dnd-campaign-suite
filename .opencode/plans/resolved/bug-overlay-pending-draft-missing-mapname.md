# Bug: spell-overlay drag-hint confirm draft missing `mapName` — every cone/line/cube placement logs a guard error and the angle preview never draws

## Summary

Regression from the per-active-map scope law shipped 2026-12-06 (improve run, owner
ruling: every overlay row carries the slug of the board it is placed on;
`isValidOverlay` rejects mapless rows). The cone/line/cube placement lane renders a
live drag-hint confirm draft while the user drags the angle. `buildPendingOverlay` in
`src/components/map/Map.jsx` built that draft as
`{ ...spellDraft, shape: spellMode, ...shapeParams, id: 'pending' }` — with no
`mapName`. The draft flows through the SAME shared `renderOverlay` guard in
`SpellOverlayRenderer.jsx` (`isValidOverlay` skip + console.error, backlog 2026-11-02
BD), so since the law landed EVERY drag-hint-shape placement logged one console error
`SpellOverlayRenderer: skipping malformed overlay "pending"` and the pending preview
was silently not drawn for the whole drag. Sphere/cylinder placements commit directly
(no draft) and never hit it. The committed rows were always honest —
`useSpellOverlay.addOverlay` stamps `mapName` at the wire seam — this was a
render-input-only gap.

## Steps to reproduce (pre-fix, witnessed live 2026-12-06 at HEAD `99933f839`)

1. `test-campaign` (GM/localhost), activate an indoor map, open the board.
2. Arm the `Spell` wand; shape select → `Cone`.
3. Press-drag-release on an empty cell to place with an angle.
4. Observe: one `SpellOverlayRenderer: skipping malformed overlay "pending"` console
   error per draft frame and NO live angle preview; the committed row itself is fine
   (`GET /spell-overlay` carries `mapName`).

## Root cause

`src/components/map/Map.jsx` `buildPendingOverlay(spellDraft, spellMode, shapeParams)`
never learned the fourth input the map-scope law requires. The map-scope change
touched the committed-row seams (hook stamp + server guard + client filter) but the
board-local confirm draft is a separate producer of renderer input.

## Fix

Stamp the active map's slug in the same single seam:
`buildPendingOverlay(spellDraft, spellMode, shapeParams, mapName)` returns
`{ ...spellDraft, shape: spellMode, ...shapeParams, id: 'pending', mapName }`, fed
from Map.jsx's own `mapName` prop at the renderer call site (the same canonical slug
`useSpellOverlay` stamps on the wire). Draft bytes stay board-local — the committed
add still builds a fresh row via `createOverlay` and is stamped by the hook, so row
bytes on GET/disk are unchanged. Pinned by
`src/components/map/Map.spell-overlay-pending-draft.test.jsx` (draft renders with the
slug, zero guard errors, zero wire writes; goes red if the stamp regresses).

## Provenance

Found 2026-12-06 by the improve run implementing the controls-card float
(backlog 2026-12-06 run BH follow-up), code-confirmed at HEAD `99933f839` with 2 live
reproductions through unmodified code paths; fixed same run by the author of the
map-scope law. Fix commit: see git log for
`fix(overlay-pending-draft-missing-mapname)` (authored by the map-scope implementer).
