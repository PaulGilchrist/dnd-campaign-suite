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
