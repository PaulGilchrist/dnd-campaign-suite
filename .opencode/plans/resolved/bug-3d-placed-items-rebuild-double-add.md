# bug: 3D `_buildPlacedItems` overlaps rebuilds and double-adds item meshes

**Filed:** 2026-12-06 (e2e-improve run, discovered live while implementing the `__map3d` mount-after-build gate).

## Symptom (live witness, test-campaign sandbox `BF3D Sbx`)

A foreign whole-doc PUT adopted while the mount-time scene build is still awaiting cold asset loads triggers two overlapping `buildMap()` generations. The census honestly reports `items: {barrel: 2}` for a doc carrying ONE barrel row — two stacked meshes at the same cell. Warm-cache rebuilds census byte-exact (no await window), so the defect is invisible on first build and on repeat rides.

## Root cause

`Map3DScene._buildPlacedItems` (`src/components/map/Map3D/map3dScene.js:626–649`) checks only `this.disposed` — never `buildGen` — after each per-item `await this._loadAsset(...)`. The sibling stages in `buildMap` all bail with `if (gen !== this.buildGen || this.disposed) return false;`; the per-item loop inside `_buildPlacedItems` does not, so a superseded generation keeps appending item meshes after `clearMap()` of the newer generation already ran (or before it, interleaved).

## Suspected fix

Thread the `gen` through `_buildPlacedItems` and re-check `gen !== this.buildGen || this.disposed` after each asset await / before each add, matching the existing pattern. `hex3dScene.js` should be audited for the same shape (its `buildMap` equally awaits GLTF POI loads).

## Scope notes

- Pre-existing defect, NOT introduced by the 2026-12-06 mount-after-build improve (`buildMap` boolean contract + `built` gate are clean).
- GM/3D-view-only cosmetic-lane race (dev census makes it measurable; visually the duplicates are stacked and invisible).
- Related backlog bullet exists in `docs/app-exploration.md` Improvement backlog (2026-12-06 improve-run).

## Summary

Fixed the 3D `_buildPlacedItems` rebuild double-add: the per-item asset await now re-checks
`gen !== this.buildGen || this.disposed` before appending (gen threaded from `buildMap`),
mirroring the sibling stage guards. A superseded build generation can no longer stack
duplicate item meshes into the newer generation's mapGroup. Deterministic vitest regression
test added (RED `{barrel: 2}` pre-fix → GREEN `{barrel: 1}` post-fix), plus live browser
witness: same mid-build PUT-adoption rig reported `{barrel: 3}` pre-fix vs `{barrel: 1}`
post-fix on the one-barrel sandbox doc. `hex3dScene.js` audited — already correct, unchanged.

## Resolution (2026-12-06, fix subagent)

**What was actually wrong** — exactly as diagnosed: `Map3DScene._buildPlacedItems`
(`src/components/map/Map3D/map3dScene.js`) awaited `this._loadAsset(item.type)` per item and
re-checked only `this.disposed` afterwards. When a foreign whole-doc PUT is adopted mid-build
(map-data SSE → Map3D build effect re-runs → `buildMap()` bumps `buildGen` and `clearMap()`
SWAPS `this.mapGroup`), a superseded generation resuming from its await appended its meshes
into the NEWER generation's group — the census (a live scene-graph traversal) then counted the
duplicates. It really is the only stage missing the check: `_buildWalls`/floor/grid/fog/lights
are synchronous, `_buildPlayers`/`_buildNpcs` thread `gen` into their async texture `.then`
lanes, and post-`_buildPlacedItems` `buildMap` already bails — too late for the appends.

**Hex audit** (`src/components/hex-map/HexMap3D/hex3dScene.js`): CLEAN, no twin fix needed.
Its `_buildPois(pois, isLocalhost, gen)` already threads `gen` and re-checks
`gen !== this.buildGen || this.disposed` after the awaited `Promise.all` of POI model loads
before any `_swapInPoiModel` mutation (:967–971); placeholder groups are appended synchronously
inside their own generation, never post-await.

**Files changed**
- `src/components/map/Map3D/map3dScene.js` — `_buildPlacedItems(items, fog, isLocalhost, gen)`
  + `if (gen !== this.buildGen || this.disposed) return;` after each per-item asset await
  (exact sibling pattern); call site threads `gen`. Lint note: the added double condition put
  the async method's `complexity` at 16 (cap 15), so the one-line rotation conversion
  `(item.rotation || 0) * Math.PI / 180` moved from the loop into its sole consumer
  `_placePlacedItem(mesh, item)` (identical math, single caller, complexity back under cap).
- `src/components/map/Map3D/map3dScene.census.test.js` — new regression test “a generation
  superseded mid-asset-await never appends item meshes into the newer generation”: two
  overlapping `buildMap()` generations against a deferred cold `_loadAsset` promise; asserts
  superseded build resolves `false`, winner `true`, census `items` stays `{barrel: 1}`. Also
  updated `buildAllLanes` to pass `scene.buildGen` (signature change, mirrors the
  `_buildPlayers`/`_buildNpcs` call convention).
- `src/components/map/Map3D/map3dScene.last-known.test.js` — same `gen` arg update.

**How verified**
1. Deterministic RED/GREEN: the new census test on HEAD e133efbfc fails with
   `expected { barrel: 2 } to deeply equal { barrel: 1 }` (exact filed witness); passes with
   the fix.
2. Live browser witness (test-campaign, localhost, throwaway sandbox doc “BF3D Sbx” — 5×5,
   5 walls, ONE barrel row, created/ridden/DELETED, ghost 404): the census mechanism was
   confirmed live first (foreign doc PUT adopted while 3D dwells → census mirrors the doc,
   `items: {barrel: 1}`, walls 5/floor 1). The mid-build race was then driven live with a
   Playwright route delaying every `.glb` request 2 s plus an in-page whole-doc PUT ~150 ms
   into the mount-time build: a prototype wrapper logged THREE overlapping generations
   (`buildStart gen1 t=89ms, gen2 t=180ms, gen3 t=181ms`, all three resuming together at
   t≈2112 ms with `genAtEnd: 3`; superseded builds resolve `filled:false`, the winner
   `filled:true`). With the fix the census reports `items: {barrel: 1}`; with the fix
   temporarily reverted (QA-TEMP, rolled back immediately, same rig re-run) the census
   honestly reported `items: {barrel: 3}` — every superseded generation stacked its barrel
   into the winner's group. Warm rebuilds unaffected (walls/floor/players census exact).
3. Suites: `npx vitest run src/components/map/Map3D/map3dScene.census.test.js` 6/6;
   `npx vitest run src/components/map/Map3D/ src/components/hex-map/HexMap3D/` 125/125
   (10 + 4 files); `npm run lint` 0 errors/0 warnings; `node .opencode/plans/no-timers-guard.mjs` OK.
4. Hygiene: sandbox map deleted (ghost 404), `change-data` GET `{}` + log `[]` after Admin
   clear lanes, temp Playwright driver script removed, dev pair killed by PID, ports dark.
