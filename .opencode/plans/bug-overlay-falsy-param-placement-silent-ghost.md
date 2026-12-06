# Bug: Spell-overlay falsy param (e.g. Radius 0) — input re-displays the fallback value, placement commits a client ghost then dies silently on a 400

## Summary

With the overlay wand armed, typing `0` into a shape parameter (e.g. Cylinder "Radius (ft)") leaves the client state at 0 while the input visually re-displays the fallback (`20`). Clicking the map then optimistically appends a zero-size overlay row, POSTs `action:'add'` with `radiusFt: 0`, and the server correctly refuses with a named 400 — but the writing client shows **zero visible feedback**: no toast/strip, the rejected ghost row lingers in local store (rendered nowhere, only spamming `SpellOverlayRenderer: skipping malformed overlay` console errors), and the panel count never changes, so the user’s click into a board that promised radius 20 simply does nothing.

## Steps to reproduce

1. In `test-campaign` (GM/localhost), activate an indoor map (any sandbox is fine; this run used `BH Overlay Sbx`, 20×20) and open it in the Map view.
2. Arm the `Spell` wand (`button[aria-label="Spell"]`); the `.spell-overlay-controls` panel appears.
3. Shape select → `Cylinder`. `Radius (ft)` shows 20.
4. Type `0` into the Radius input and blur — the input re-displays **20** (state is actually 0).
5. Click an EMPTY board cell (pick a cell far right, e.g. (19,8) — keep clear of existing zones and of the full-width `.spell-overlay-controls` bar docked above the board, and clear of the sidebar column).
6. Observe: no zone is drawn, the `Active (N)` panel count does not change, no toast/error strip appears anywhere. Console shows two `SpellOverlayRenderer: skipping malformed overlay "<id>"` errors and a `400 (Bad Request)` resource line for `POST /spell-overlay?campaign=test-campaign`.
7. CONTROL (same session): repeat with Radius `5` at another empty cell — the zone places honestly, panel count increments, row persists on `GET /spell-overlay`.

## Expected behavior

Either the input should refuse/clamp the 0 (min=5 is already declared on the field), or the placement press should surface the server’s plain-English refusal (`Spell overlay rejected: every overlay needs … radiusFt must be a positive number for a cylinder.`) visibly — the app’s own law on every other write lane (map-save strip, planner strips, named 400 overlay battery `ea2b4ea5e`). At minimum the optimistic ghost row must be rolled back on rejection.

## Actual behavior

- Input displays the fallback (20) while `shapeParams.radiusFt === 0` — the face lies about the state (`value || field.fallback` in `ShapeParamField`).
- Placement fires `addOverlay` unconditionally: the row lands in local state + `POST {action:'add', … radiusFt:0 …}`.
- Server 400s with a fully-named copy and persists nothing (fail-CLOSED, verified — disk had exactly the 6 valid rows; no `write_rejected` fallout observed for this lane).
- Writing client: rejected row remains a store ghost (never renders, never in panel, no reconcile/rollback), zero visible feedback; only 2× `console.error` per placement + a red 400 resource line.
- Other clients are honest: a mounted LAN-visitor tab adopted only the valid zones (6 zones / Active (6)) and never saw the ghost (no SSE frame for refused writes).

## Likely location

Confident on the mechanism, guessing on the preferred fix site:
- `src/components/map/SpellOverlayControls.jsx` — `ShapeParamField` `value={value || field.fallback}` (fallback-display hides the 0 state) and `handleParamChange` `parseFloat(value) || 0` (stores falsy 0).
- `src/components/map/hooks/useSpellHandlers.js` — `handleSpellPointerDown` places `createOverlay(spellMode, gx, gy, 0, shapeParams)` with no positive-size validation before `addOverlay`.
- `src/components/map/hooks/useSpellOverlay.js` — `addOverlay` POSTs and never reconciles a rejected add (no rollback, no error surface).
- The server guard itself is correct (`server/routes/spell-overlay.js` mirrored `isValidOverlay` positive-size check, named 400).

## Suggested fix

Clamp/reject falsy params at the input lane: in `handleParamChange`, coerce below-`min` values to the field’s `min` (or keep state null so `value || fallback` and the placed row agree), and/or validate the created row with `isValidOverlay` in `addOverlay` before POSTing — on refusal, show the plain-English server copy on the existing map toast lane and drop the optimistic row (mirrors the `spell-overlay` named-400 posture from `ea2b4ea5e`).

## Severity

Minor UX issue — data integrity is safe (server fail-closed, cross-client honest); the defect is a silently-inert placement click behind an input face that promises a valid value, plus a lingering local ghost row until reload.
