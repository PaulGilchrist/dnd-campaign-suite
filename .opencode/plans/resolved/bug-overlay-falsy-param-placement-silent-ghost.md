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

## Resolution

Fixed 2026-12-06 on both lanes the report named — the lying input AND the silent ghost — so a falsy param can no longer reach the transport, and any *other* refused write (server guard, future validator) can no longer die silently.

**Root cause (confirmed as filed, with one correction).** The input lane stored falsy/below-min values (`parseFloat(value) || 0`) while `ShapeParamField` rendered `value || field.fallback`, so the face showed `20` for state `0`; `handleSpellPointerDown` then placed unconditionally. Correction to the report's step 6: the ghost logs **2×** `SpellOverlayRenderer: skipping malformed overlay` per placement (one per render), not 3×, and the panel's `Active (N)` count never *changes* because malformed rows are pre-screened out of `visibleOverlays` — so with an empty board the section is absent entirely rather than stuck at a stale count.

**Changes**

- `src/components/map/SpellOverlayControls.jsx` — `handleParamChange` now looks up the field definition for the selected shape and coerces: finite input is clamped up to the field's declared `min` (`Math.max(min, num)`), unparseable/empty input falls back to the field's `fallback`. `ShapeParamField` renders `value ?? field.fallback` (not `||`), so the face mirrors state — a stored `0` would now display `0`, and post-fix state can never be `0`. Cone's `max=360` spread cap is deliberately left unenforced (that's the separate `over-range` face already recorded by the run-BH report).
- `src/components/map/hooks/useSpellOverlay.js` — `sendAction` reads a non-OK response body and returns its plain-English `error` copy (with an honest status-named fallback if the body has none), logging exactly one `Spell overlay <action> refused (<status>):` console line; accepted and transport-failed writes return `null` (the pre-existing keep-optimistic-on-network-failure law stays, since a dropped request may or may not have landed). `addOverlay` now chains on that result: a refusal filters its own optimistic row back out by `id` and calls the new `onWriteRejected` callback. Optional third arg `{ onWriteRejected }` keeps the hook's other callers/tests unchanged.
- `src/components/map/Map.jsx` — passes `showMapNotice` as `onWriteRejected`, reusing the shared `.map-toast` notice channel (`MapNoticeToast`, `role="status"`) that already carries the rejected-load/eviction/opportunity-attack advisories. No new toast component, no new CSS.

The server route was verified correct and left untouched (guard mirrored, named 400, fail-closed, visitor-writable-by-design lane with no GM gate added).

**Tests**

- New `src/components/map/hooks/useSpellOverlay.refusal-rollback.test.js` (5 tests): refusal rolls back the refused row only and surfaces the copy verbatim + logs one refusal line; accepted add keeps the row and shows no notice; transport failure keeps the row and shows no notice; missing `error` body still yields an honest status-named copy; refusal survives with no callback wired.
- `src/components/map/SpellOverlayControls.test.jsx`: the old `treats non-numeric and empty input values as 0` pin (which locked the defect) is replaced by `clamps below-min input to the field min and unparseable input to the fallback` (`0`/`-3`/`4` → 5; `not-a-number`/`''` → 20; `25` stays 25), plus a new pin that the input renders a stored `0` verbatim instead of masking it with the fallback.
- `npx vitest run src/components/map` → 130 files / 1135 tests passed. `npm run lint` → clean at `--max-warnings 0`.

**Live re-verification** (`test-campaign`, Vite :5173, fresh `BH`-style sandbox `Fix Overlay Sbx` 20×20 created + activated via API, torn down after):

1. Arm `Spell` → shape `Cylinder` → `fill('0')` → input now reads **5** (was 20); `-3` → 5; cleared → 20; `5` → 5.
2. Click empty cell `(19,8)` → cylinder renders, panel shows `Active (1)`, and `GET /spell-overlay` echoes exactly one row `{shape:'cylinder', startGridX:19, startGridY:8, radiusFt:5}` — honest placement, no ghost, no renderer errors.
3. Refusal lane proven with `page.route` on `/spell-overlay?campaign=test-campaign` → 400 `{error: <verbatim report copy>}`: the new click's row is rolled back (`Active (2)` and 2 rendered zones stay exactly as they were, the refused one never appears in the panel), the `.map-toast` carries the server sentence verbatim, and the console holds exactly one `Spell overlay add refused (400): …` line.
4. Unroute → next placement lands again (`Active (3)`, disk has all three cylinders at radius 5) — adjacent behaviour intact.
5. Hygiene: overlays cleared through the panel's named confirm (`Clear all 3 spell overlays? This removes overlays placed by everyone.` → `Yes, Clear All`), sandbox deactivated + deleted, Admin `Yes, Clear Change Data` → `{}` and `Yes, Clear Log` → `[]`, browser closed, disk store files absent, 5 baseline campaign folders only, `git status --porcelain public/` empty.
