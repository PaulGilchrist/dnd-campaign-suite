# Settlement Maps — Implementation Plan

**Origin:** owner request 2026-12-16 (planning session, nine owner rulings recorded below).
**Status:** IN PROGRESS — Phase 0 COMPLETE (2026-12-16): config + registry + geometry module + all ten server seams + MapsManager entry + minimal SettlementMap board. **Ordering restructured per owner rulings 10–11 (2026-12-16): the Blender art batch runs BEFORE 2D authoring (hex POI precedent — one 3D source of truth per type), and every visual phase closes with a Playwright screenshot review.** Phase 1 COMPLETE (committed `695ccd17b`: 23 sprites + 23 bespoke GLBs + census; rulings 12 + title-case copy law). **Phase 2 COMPLETE (committed `a6f6f4dac`, §9.9): roads/buildings authoring, facing laws, inspector, ruler, resize handle, visitor read-only face.** **Phase 3 COMPLETE (committed `db2ea63fd`, §9.11): the all-tab players[] writer seam, token face + stack fan, GM chip panel, NPC rename lane, two-device SSE gate.** **Phase 4 COMPLETE (committed `f9a84d2af`, §9.13): the four links + story bindings.** **AUTHORING-POLISH PASS COMPLETE (committed `72f515196`, §9.15): road-junction paint order + tip burial, the building overlap law; gate frames 36–41b.** **Phase 5 COMPLETE (§9.17, uncommitted): the 3D scene — `Settlement3D/` (scene class + HexMap3D-twin wrapper + per-origin census + css), the 2D⇄3D stage swap (per-client viewMode, every origin), per-type GLBs at exact footprints (ruling 12, no stretch/no tint), road ribbons riding the §9.15 junction laws, token patch lane mirroring the 2D fan + hidden laws; gate frames 42–44 reviewed, `3d-gallery` fixture persists for Phase 7.** Phase 6 COMPLETE (committed `29991a73e`, §9.18: the seeded generator + modal + regenerate settlement mode; starvation bug found and fixed). DOOR-ART FIX PASS COMPLETE (committed `d957f3b0c`, §9.20: st_door material + doors onto the wall faces). **Phase 7 COMPLETE (§9.21/§9.22: the 18-frame p7 QA matrix reviewed, visitor/own-token/SSE laws proved live, map-type radios a11y-fixed, discoverability wiring shipped; ruling 13 — names are signage — closed the hidden-label parity item with the 3D face migrated to the tested 2D law).** THE SETTLEMENT-MAPS PLAN IS COMPLETE — all seven phases plus the authoring-polish and door-art passes shipped.

Settlement maps are a third map type sitting between outdoor (6 mi/hex) and indoor (5 ft/square): town-scale boards where the GM authors roads and named building POIs, players move their own icons, NPCs can be placed, and everything weaves into the existing outdoor-POI / settlement-record / indoor-map link lattice.

---

## 1. Owner rulings (2026-12-16) — locked, do not re-litigate

1. **Square grid** (not hex). Settlements reuse the indoor square-grid engine idioms.
2. **`feetPerCell` is per-doc and GM-selectable at creation**: 5 | 10 | 15 | 20, **default 10**. Precedent: outdoor's per-doc `miPerHex` (`src/config/outdoorConfig.js:16`).
3. **3D art = ~12–14 Blender archetypes + per-type variants** (wall/roof tint + hanging-sign icon), NOT 21 bespoke models. 2D gets a sprite/icon per type.
4. **Settlement ↔ map link = `settlementId` on the map doc**, 1 map ↔ 1 settlement. Settlement records are untouched (zero migration). Sidebar deep-link is a derived lookup.
5. **Roads = painted cell strokes, stored raw, rendered as smoothed curves** (Catmull-Rom), per-road width (1|2 cells) and surface (dirt|cobble).
6. **Procedural generator is IN the core plan** (Phase 6), not deferred.
7. **Rotation = free-angle.** Anchor snaps to cells; building art rotates at any angle; rotation auto-derives from the nearest road's curve tangent (auto-facing) and the GM can override with a slider; token occupancy is computed from the rotated footprint. Precedent: indoor `placedItems` already render arbitrary-angle rotation transforms (`PlacedItems.test.jsx` pins rotation 45).
8. **Player-token lane is open to all origins** (client-enforced "own token" convention; server guards shape/erasure/bounds; roads/buildings stay GM-only). Trust model = the owner-ratified `/spell-overlay` shared-table precedent (AGENTS.md "Map Lane Write Authority"). The server has no per-player identity (no auth in the app) — identity enforcement is impossible and not attempted.
9. **Token movement on settlement maps is FREE** — no BFS movement budget (indoor's `resolveMovementBudgetDrop` does not apply). Settlement maps are social/exploration spaces, not tactical boards.
10. **Art BEFORE authoring** (2026-12-16). The Blender archetype batch + top-down flatten runs before the 2D authoring tools, following the hex POI precedent (`poiSprites.js`: one Blender GLB is the source of truth per type; the 2D sprite is a derived render). Because settlement buildings **free-angle rotate** (ruling 7) — hex POIs never rotate — the flatten render must be a **true top-down orthographic projection** (a plan view valid at any rotation), not a fixed-camera render. Old Phase 4 (3D + art) splits: art → Phase 1, 3D scene wiring → Phase 5.
11. **Per-phase Playwright visual gates** (2026-12-16). Every phase that produces visual artifacts — all 2D sprites, all 3D models, and the boards/maps themselves — closes with a Playwright screenshot capture reviewed frame-by-frame in `tests/e2e/screenshots/settlement-maps-2026-12/` BEFORE the phase is called done. "Looks great" is a per-phase gate, not a final checkbox; Phase 7 remains the comprehensive matrix + discoverability pass.
12. **Bespoke-vs-shared GLB checkpoint** (2026-12-16). After the ~12–14 archetype GLBs land in Phase 1 Step 2, if time and context permit, STOP and consult the owner on upgrading to fully bespoke per-type GLBs (one model per building type, tint/sign baked in) rather than shared archetypes with scene-time tinting. The bespoke set is NOT started without that ruling.
13. **Building names are signage** (2026-12-16, post-Phase-7). "Once the player can see a building they should also be able to see the building name, as most buildings would have a store sign plainly visible. They would not however be able to click on the building to get any GM only details." Law: (a) a player who can see a building sees its name — labels are ungated on both faces; (b) the player click lane stays dead — no selection, no popover, no inspector (already true: `useSettlementBuildingEditing.handleBuildingPointerDown` returns early for non-GM; pinned in the render test); (c) a hidden row's EXISTENCE is the secret — players cull the row entirely, and the GM sees it dimmed WITH its label on BOTH faces (this ruling closed the §9.21 parity item: the 3D "no label to GM" half was retired and the 3D face migrated to the tested 2D law in the same change).

---

## 2. Data model

### 2.1 Settlement map document (canonical shape — the ONLY shape; no legacy readers)

Stored as one JSON per map under `public/campaigns/<campaign>/maps/<kebab-slug>.json` (same dir as indoor/outdoor; the doc's `type` field discriminates — `server/routes/maps.js` convention, no formal enum exists).

```js
{
  type: 'settlement',
  displayName: 'Phandalin',        // rename lane rewrites file + name + displayName
  name: 'Phandalin',
  gridSize: 60,                    // scalar; square board; clamp 20..120 (SETTLEMENT_GRID_MIN/MAX)
  feetPerCell: 10,                 // 5 | 10 | 15 | 20 — creation choice, stored per-doc
  settlementId: 'Ironhaven',       // OPTIONAL; settlements-lane row name (idField 'name');
                                   // canonical UNBOUND shape = key ABSENCE (poiStory law)
  roads: [
    { id: 'road-1', cells: ['12,30', '13,30', …], width: 2, surface: 'cobble' }
    // cells = painted cell runs, stored RAW (render-time smoothing); width 1|2 cells; surface dirt|cobble
  ],
  buildings: [
    {
      id: 'b-1',
      type: 'inn',                 // BUILDING_TYPES registry id (§2.3)
      name: 'The Prancing Pony',   // defaults to the type's label at placement; GM-renames
      x: 14, y: 28,                // anchor cell (integer, snapped)
      w: 4, h: 3,                  // footprint in CELLS (integer ≥1; converted to feet via feetPerCell for ruler/labels)
      rotation: 32,                // degrees, ANY angle, 0..360
      autoFacing: true,            // true until manual rotation; re-derives when roads change
      visible: true,               // false = hidden (thieves' hideout law): GM sees HIDDEN_MARKER_OPACITY dim, players never see
      linkedMap: null,             // → indoor interior map display name (Enter lane); null = no link
      // Phase 3 story bindings (same four fields as outdoor POI rows; ABSENCE = unbound):
      // settlementId?, questIds?, npcIds?, factionTags?
    }
  ],
  players: [ { id, name, gridX, gridY } ],   // SAME shape as indoor players[] (server guards apply as-is)
  placedItems: [ /* npc/monster token rows — SAME shape as indoor (GM-authored) */ ],
  zoom, panX, panY,                // same flat view-state fields as the other types
  description: '',
  seed?, generationOpts?           // generator provenance (indoor/outdoor precedent)
}
```

No weather, no travelState, no fog, no lighting, no marchingOrder — settlements are known places on a turn-based board (nothing time-based ever exists; No Game Timers law untouched).

### 2.2 Config module — `src/config/settlementConfig.js` (new)

Following the `outdoorConfig.js` / `mapConfig.js` precedent (registry lives in code config, NOT `public/data/**` — building types are app content, not textbook rules content, so the Data Authority law is not engaged):

- `SETTLEMENT_CELL_SIZE` (px; pick to sit between indoor's 40px and readable-at-zoom-out — decide at implementation, pin here)
- `FEET_PER_CELL_OPTIONS = [5, 10, 15, 20]`, `DEFAULT_FEET_PER_CELL = 10`
- `SETTLEMENT_GRID_MIN = 20`, `SETTLEMENT_GRID_MAX = 120`
- `TOKEN_SCALE = 0.6` — settlement icons render at ~60% of cell (a 5-ft creature in a 10-ft cell); stacking fan reuses `tokenStackOffsets.js` unchanged
- `ROAD_WIDTHS = [1, 2]`, `ROAD_SURFACES = ['dirt', 'cobble']`
- `ROAD_SETBACK_FT` — building front edge sits this far from the road edge when auto-faced (≈ half a cell at default scale)
- `BUILDING_TYPES` — the registry (§2.3)
- Rotation convention constant (0° = door faces grid-south; pinned + tested)

### 2.3 Building type registry — 21 requirement entries → 23 registry ids

The owner's requirement list has 21 bullets; two bullets carry two names each ("Bakery / Butcher", "Warehouse / Granary"). Recommendation (owner may trim): split those into separate ids sharing one archetype — zero art cost, more GM flexibility.

| # | Registry id | Label | Archetype | Kind |
|---|---|---|---|---|
| 1 | `inn` | Inn / Tavern | tavern | building |
| 2 | `general_store` | General Store | shop | building |
| 3 | `blacksmith` | Blacksmith | workshop (chimney + forge awning) | building |
| 4 | `alchemist` | Alchemist / Apothecary | cottage (variant tint) | building |
| 5 | `temple` | Temple / Shrine | temple | building |
| 6 | `market_square` | Market Square | plaza | **area** (paved quad + stall props, no roof) |
| 7 | `town_hall` | Town Hall / Mayor's Manor | hall | building |
| 8 | `barracks` | Guard Barracks / Watchtower | barracks | building |
| 9 | `jail` | Jail / Stockade | jail (small keep) | building |
| 10 | `stables` | Stables | stable (long/low) | building |
| 11 | `arcane_shop` | Arcane Shop / Wizard's Tower | tower | building |
| 12 | `healer` | Healer's House / Clinic | cottage | building |
| 13 | `bakery` | Bakery | shop | building |
| 14 | `butcher` | Butcher | shop (variant) | building |
| 15 | `tailor` | Tailor / Leatherworker | shop (variant) | building |
| 16 | `mill` | Mill | mill (wheel) | building |
| 17 | `warehouse` | Warehouse | warehouse | building |
| 18 | `granary` | Granary | warehouse (variant) | building |
| 19 | `guildhall` | Guildhall | hall (variant) | building |
| 20 | `cemetery` | Cemetery / Crypt | graveyard | **area** (grounds + tombstones + mausoleum prop) |
| 21 | `noble_estate` | Noble Estate | manor | building |
| 22 | `thieves_hideout` | Thieves' Hideout | shop-front shell | building — ships `visible:false` by default (the "hidden behind a legitimate front" law; GM reveals when discovered) |
| 23 | `custom` | Custom Building | generic | building — **the flexibility mechanism**: context-menu "Change type…" retypes it to any registry entry (name/footprint/rotation persist) |

Registry entries: `{ id, name (label), archetype, kind: 'building'|'area', defaultFootprint: {w, h} (cells), description, signIcon }`. `custom`'s default art is the generic shell.

Vocabulary alignment note: the settlements lane's 13 `SERVICE_TYPE_LABELS` (inn, tavern, blacksmith, …) stay UNTOUCHED — service rows are prose on the settlement record; building rows are map objects. Names overlap deliberately; no cross-walk is built (no-legacy law: one canonical shape per concept, and these are different concepts).

---

## 3. Architecture

### 3.1 New client surface — `src/components/settlement-map/` (kebab folder, PascalCase files)

| File | Role |
|---|---|
| `SettlementMap.jsx` | Board root (dispatch target from `Map.jsx`); owns layer composition, tool state, `viewMode` 2D/3D swap (the `HexMap.jsx:417` / `Map.jsx:192` idiom); mount-proof `data-testid="map-editor"` parity |
| `SettlementMap.css` | Component-scoped styles (no inline styles, no `!important`) |
| `SettlementGridLayer.jsx` | Square grid + cell hover/coord readout (indoor `GridAndWalls` idiom, no walls) |
| `SettlementRoadLayer.jsx` | Painted-run → smoothed ribbon render (SVG path; dirt/cobble stroke treatment); hit area for road select/erase |
| `SettlementBuildingLayer.jsx` | Rotated footprint rects + ridge-line roof detail + type icon chip + name label + door marker; hidden-building dim (`HIDDEN_MARKER_OPACITY`, GM-only) |
| `SettlementMapToolbar.jsx` | Tools (select / road paint / road erase / building place / rotate / delete), feetPerCell readout, ruler, zoom, 3D button, back-button (shared `backToMapLabel`), MapSaveStatus (shared) |
| `BuildingPanel.jsx` | Draggable palette, one row per `BUILDING_TYPES` entry (the `POIPanel.jsx` idiom) |
| `BuildingContextMenu.jsx` | Rename (inline), Change type…, Rotate (slider + 90° steps), Resize, Link to Map… (indoor picker), Hide/Reveal, Bind… (Phase 3), Delete (named confirm for areas? standard confirm) |
| `SettlementTokenLayer.jsx` | Players + npc/monster tokens: reuse `tokenStackOffsets.js` (fan-out stacking = the shared-cell requirement), `tokenOwnership.js`, token cosmetics rings; icons at `TOKEN_SCALE`; drag via the shared player-drag hook (§3.3) |
| `Settlement3D/` | `SettlementMap3D.jsx` + `settlement3dScene.js` + `settlement3dCensus.js` (Map3D/HexMap3D pattern: imperative three.js class, dynamic GLTFLoader import, per-archetype cache, `useHeldKeys` camera, dev handle, read-only) |
| `hooks/useSettlementRoadPainting.js` | Cell-run paint/erase; merges adjacent strokes into road rows |
| `hooks/useBuildingPlacement.js` | Palette drop → place at default footprint + auto-facing; drag-move; resize handles; rotation |
| `hooks/useAutoFacing.js` | Re-derives `rotation` for `autoFacing:true` buildings whenever `roads` change or a building moves |

### 3.2 New services

- **`src/services/maps/settlementGeometry.js`** — THE single geometry source (2D render, 3D scene, drag guards, generator all import it):
  - `smoothRoadCenterline(cells)` → Catmull-Rom sampled points through cell centers
  - `nearestRoadPoint(points, x, y)` → `{ roadId, point, tangent, distance }`
  - `autoFacingRotation(tangent)` → degrees (facade perpendicular to street, door side toward road)
  - `buildingCorners(building)` → rotated-rect corner set
  - `occupiedCells(building, gridSize)` → `Set<'x,y'>` (rotated-rect rasterization — token collision source)
  - `footprintFeet(building, feetPerCell)` / ruler conversions
- **`src/services/maps/settlementGenerator.js`** — seeded deterministic generator (Phase 6).
- **`src/services/maps/settlementSprites.js`** — sprite resolution (`public/images/settlements/<typeId>.png` → else inline SVG symbol), mirroring `poiSprites.js` / `itemSprites.js`.

### 3.3 Reuse map (reuse services and idioms; do NOT fork indoor component internals)

**Reused as-is:** `Map.jsx` dispatcher (new branch), `MapSaveStatus`, `MapDescriptionPanel`, `DeleteFromMapModal`, `backToMapLabel`, enter/back-history chain (`App.handleEnterMap` / `mapHistory` / `handleBackFromMap`), `map-data-<campaign>-<slug>` SSE adopt lane (type-blind), `useZoomPan` (indoor copy), `useRuler`, `tokenStackOffsets.js`, `tokenOwnership.js`, `tokenCosmetics`, `useNpcImageCache` + bestiary rename idiom (`MonsterNameAutocomplete`), `POIPanel`/`POIBindModal`/`POIPopover`/`poiStory.js` patterns, `rng.js` + `shop-names.json`/`settlement-names.json` data, `HIDDEN_MARKER_OPACITY`, `useHeldKeys`, dev-census test pattern.

**Extended additively (indoor call sites stay byte-identical):**
- `usePlayerDragging.js` — optional config param for obstacle set (building occupancy instead of walls) and budget-off mode (ruling 9). One implementation, indoor behavior pinned by existing tests.
- `HexMap.jsx` link picker (`:665`, currently `m.type === 'indoor'` only) — see §5.1.
- `poiBindingShapeError` (`maps.js:705`) — generalized to validate binding fields on ANY poi-like row (outdoor `pois[]` and settlement `buildings[]`); outdoor behavior + its tests unchanged.
- `sweepDanglingPoiLinks` (`maps.js:1837`) — extended to rewrite `buildings[].linkedMap` on settlement docs when the target map is deleted.
- Maps list rows — expose `settlementId` (sidebar lookup, §5.3).

**Token layers:** build `SettlementTokenLayer` on the shared services rather than reusing `Players.jsx`/`PlacedItems.jsx` internals (they are indoor-shaped: walls, props, doors, fog). Extract a shared token-chip component ONLY if the extraction is clean and fully test-covered — never refactor indoor files speculatively mid-feature.

### 3.4 Server seams — `server/routes/maps.js` (the ~10 touch points, from the 2026-12-16 survey)

1. `MAP_DOC_TOP_LEVEL_KEYS` (`:519`) += `buildings`, `feetPerCell` (others already in the union).
2. `buildSettlementMapData(name, opts)` create builder (beside `:984`/`:1024`): defaults `gridSize: 60`, `feetPerCell: 10`, empty roads/buildings/players/placedItems, flat zoom/pan; stamps `seed`/`generationOpts` when generated.
3. `ERASURE_GUARD_FIELDS` (`:433`) += `settlement: ['type', 'gridSize', 'feetPerCell', 'roads', 'buildings']` (+ the shared `players` arm).
4. **`settlementEditorDelta(stored, body)`** — GM-only deep-match scope: `{ roads, buildings, placedItems, gridSize, feetPerCell, settlementId, draft }`. All-origin-allowed deltas: `players`, `zoom`, `panX`, `panY`. Mirrors `outdoorEditorDelta` (`:113`) exactly, including the deny-safe missing-stored-doc rule.
5. PUT authority branch in `refuseMapPutUnlessAuthorized` (`:139`, decision at `:1676`): `storedData.type === 'settlement'` → settlement lane (GM editor deltas 403 + `auditWriteRejected`; players/view deltas pass).
6. **`settlementBuildingsShapeError`** — id string; `type` ∈ registry; non-empty string name; integer x/y within grid; integer w/h ≥ 1 (cap w·h sane, e.g. ≤ 400 cells); numeric rotation 0..360; boolean autoFacing/visible; `linkedMap` string|null; binding fields via the generalized POI-binding guard. Plain-English 400 copy (house tone).
7. **`settlementRoadsShapeError`** — id; `cells` array of in-bounds `'x,y'`; `width` ∈ ROAD_WIDTHS; `surface` ∈ ROAD_SURFACES.
8. gridSize clamp 20..120 + `feetPerCell` enum validation on create AND PUT, with honest clamp echo via `saveResponse` (`:1523` precedent).
9. Maps list (`:254`): type fallback + **`settlementId` exposure per row** (for the sidebar Open-Map lookup).
10. `POST` create accepts `{ type: 'settlement', feetPerCell, gridSize, settlementId }` (GM-gated as all creates are).

**No new change-data keys, no `CAMPAIGN_KEYS` registration** — map docs are file documents on the `map-data-` SSE lane, not runtime keys (survey §9). Settlement records keep riding their existing `settlements-list-` lane untouched.

`players[]` guards (erasure `:392`, shape `:736`, id normalization `:545`, coords) are type-blind and apply to settlement docs unchanged.

---

## 4. Phases

Every phase: co-located Vitest coverage, `npm run lint` (zero warnings) + `npm run test:run` green, `node .opencode/plans/no-timers-guard.mjs` clean. One subagent at a time. No backward-compat branches anywhere (new feature — there IS no legacy settlement data; any fixture pinned during development is updated in-place, never dual-read).

**Ordering (owner ruling 10, 2026-12-16): art before authoring.** The Blender archetype batch + top-down flatten runs BEFORE the 2D authoring tools, following the hex POI precedent (`poiSprites.js`: one GLB is the source of truth per type, the 2D sprite is derived). This retires the two biggest visual risks early — the "looks great" gate and the free-angle rotation pipeline (settlement buildings rotate to ANY angle; hex POIs never rotate, so the flatten render must be a true top-down orthographic projection). Old Phase 4 (3D + art) splits: art → Phase 1, 3D scene wiring → Phase 5.

**Visual-verification law (owner ruling 11, 2026-12-16): every phase that produces visual artifacts ends with a Playwright capture + frame-by-frame review** — screenshots land in `tests/e2e/screenshots/settlement-maps-2026-12/` and are reviewed BEFORE the phase is called done ("looks great" is a gate, not a checkbox). This covers all 2D sprites, all 3D models, and the boards/maps themselves — caught per phase, not deferred to the final sweep. Phase 7 remains the comprehensive matrix + discoverability pass.

### Phase 0 — Foundation (doc exists, creates, saves, loads read-only) — COMPLETE 2026-12-16
- Shipped + live-verified; the full implementation record is §9. `src/config/settlementConfig.js` (registry + constants), `settlementGeometry.js` + tests, all ten server seams (`server/routes/maps.js`) + `maps.settlement-lane.test.js`, `Map.jsx` dispatch, minimal `SettlementMap.jsx` + layers + loader, MapsManager settlement radio + create modal.
- **Exit:** MET — an empty settlement map can be created from MapsManager, opened, saved, and is read-only from a LAN-visitor context.

### Phase 1 — Art batch (Blender archetypes + top-down ortho flatten)
**Ruling 10: art before authoring.** Hex precedent (`poiSprites.js`): one Blender GLB per type is the source of truth; the 2D sprite is a derived render. Settlements follow the same pipeline — with the one constraint hex never faced: **buildings free-angle rotate** (ruling 7), so the flatten render must be a **true top-down orthographic projection** (valid at any rotation), not a fixed-camera render.

**Step 1 — one-archetype proof (gates the whole batch):**
- Model ONE archetype (tavern) in Blender to the locked conventions (footprint length axis = `w`, door on the local +y face, origin at footprint center — the Phase 0 geometry laws).
- Flatten it to a top-down ortho PNG (`public/images/settlements/inn.png`).
- Build `settlementSprites.js` (type id → `/images/settlements/<id>.png`, unknown → null → generic face) + rewire `SettlementBuildingLayer` to render sprite-when-resolved / generic-face-otherwise (a poison guard, NOT a legacy branch).
- **Playwright gate:** render it on a live board at 0° / 32° / 90°, screenshot, confirm rotation reads true (ridge line, door tick, tint all rotate). **If the ortho flatten does not survive rotation, fix the render pipeline HERE — before committing to 14 models.**

**Step 2 — full batch:**
- ~12–14 archetype GLBs → `public/models/settlements/` (static-served, the `public/models/pois/` precedent): tavern, shop, workshop, cottage, temple, hall, barracks, jail, stable, tower, mill, warehouse, manor, generic. **Archetypes are stretch-friendly** (repeating roof bays along the length axis, fixed height/depth) so one asset serves every footprint of its type.
- Per-type wall/roof tint + hanging-sign canvas texture (type icon) for instant recognition (23 types share ~14 archetypes).
- Flatten ALL 23 types to top-down ortho PNGs (`public/images/settlements/<typeId>.png`, the `poiSprites.js`/`itemSprites.js` precedent). Area-type props (stall, tombstone, well) reuse existing `src/assets/3d-map/` GLBs (crate/table/fountain…) where possible.
- Generated in-repo via the Blender MCP; art-batch recipe recorded in `docs/test-setup-playbook.md`.
- `settlementSprites` census test: every registry type resolves a sprite href AND the PNG exists on disk (the missing-asset proof, `map3dCensus` pattern).
- **Playwright gate:** 2D contact sheet (all 23 types) + 3D gallery (all archetypes), screenshots reviewed frame-by-frame.

**Exit:** 23 top-down ortho sprites on disk, all resolve via `settlementSprites.js`, census green; the proof validated free-angle rotation on a live board; the contact sheet + 3D gallery are reviewed.

### Phase 2 — 2D authoring (roads + buildings)
- Road paint/erase tool (cell runs → road rows), smoothed ribbon render (dirt/cobble, width 1|2), road select/erase/delete.
- Building place (palette drag, default footprint, name = type label), drag-move (cell-snapped anchor), resize (cell-step handles), free-angle rotate (slider + 90° buttons; sets `autoFacing:false`), rename (inline), Change type… (retype persists name/footprint/rotation), hide/reveal (`visible`), delete. Buildings render as the Phase 1 sprites.
- Auto-facing: on place/move/road-edit, `autoFacing:true` buildings re-derive rotation + setback from `nearestRoadPoint`; "Snap to road" context action re-faces a manual building.
- Area types render as plaza/graveyard quads (no roof), still rotatable/renameable.
- `SettlementMapToolbar` complete (tools, ruler with feet conversion via feetPerCell, zoom, coords).
- **Playwright gate:** authoring-flow capture — a painted road network, named auto-faced + rotated buildings, toolbar/palette open, ruler with feet conversion, the visitor read-only face; screenshots reviewed.
- **Exit:** a GM can paint a wandering road network and populate it with named, auto-faced, rotated buildings; a visitor tab sees it read-only and changes nothing; the authoring capture is reviewed.

### Phase 3 — Tokens (players + NPCs, shared cells)
- `SettlementTokenLayer`: player chips (ItemsPanel-style "Characters" section — chars not yet on the map), drop-to-place (dedupe by name, snap off building-occupied cells), per-player drag via extended `usePlayerDragging` (building occupancy obstacles, NO budget), `TOKEN_SCALE` icons, `tokenStackOffsets` fan stacking (the shared-square requirement), cosmetics rings, own-token context-menu rule for visitors.
- All-origin `players[]` write lane verified end-to-end (ruling 8): visitor moves own token → SSE echo moves it on every tab; visitor PUT touching roads/buildings → 403 + audit row.
- GM NPC/monster tokens in `placedItems` (npc chip → rename via `MonsterNameAutocomplete` → bestiary image via `useNpcImageCache`; monster rows same as indoor).
- **Playwright gate:** stacked tokens (3–4 in one cell, grabbable fan) + two-device player movement over SSE; screenshots reviewed.
- **Exit:** two devices each move their own icon; a cell holding 3+ tokens stays individually grabbable (stack fan); GM places and renames NPC tokens; the token capture is reviewed.

### Phase 4 — Weave (the four links + story bindings)
- **5.1 Outdoor → settlement map:** link picker on `city`/`settlement` POI context menus offers **settlement maps only** (clean hierarchy: outdoor POI → settlement map → building → interior; other POI types keep the indoor-only picker unchanged). The existing Enter lane works as-is (party-adjacency gate + `validLinkedMaps` probe are type-blind); back button returns to the outdoor map.
- **5.2 Building → indoor map:** `linkedMap` via context-menu picker (indoor maps); Enter from building popover/context menu — GM free, players gated on their token adjacent to the building's occupied cells (consistent with the outdoor adjacency law); enter/back via the shared history chain.
- **5.3 Map ↔ Settlements sidebar:** "Open Map" row action on `Settlements.jsx` (lookup: maps list where `type==='settlement' && settlementId===row.name`; 1 hit → activate+navigate; >1 → picker; 0 → offer Create Map pre-filled); "Part of <settlement>" chip on the settlement map chrome (name visible to all origins — settlement names are public via the board lane; deep-link button GM-only, `POIPopover` "Open in Settlements" precedent); creation-modal settlement dropdown stamps `settlementId`.
- **5.4 Building story bindings:** `questIds`/`npcIds`/`factionTags`/`settlementId` on building rows via the generalized bind guard + a `POIBindModal`-pattern bind editor; building popover (read-only, every origin) resolves bindings through `buildPoiStory` generalized to building rows — quest status pills, NPC chips, faction chips; dangling ids omit sections (existing law).
- Dangling-link sweep extended to settlement `buildings[]` on map DELETE.
- **Playwright gate:** all four links — outdoor→settlement Enter, building→interior Enter + back, the Settlements "Open Map" deep link + "Part of" chip, the building popover with bindings; screenshots reviewed.
- **Exit:** all four link directions work live with SSE convergence; a deleted interior map leaves no ghost Enter buttons anywhere; the link capture is reviewed.

### Phase 5 — 3D scene (Settlement3D)
- The assets ALREADY EXIST from Phase 1 (GLBs + sprites) — this phase is scene wiring only.
- `Settlement3D` scene: ground plane; roads as extruded ribbons from sampled centerlines (surface-colored); buildings = archetype GLB at anchor, rotated, length-axis-scaled to footprint (procedural box stand-in until the GLB streams — `hex3dScene` precedent); area quads; tokens as discs + label sprites with the 2D stack fan mirrored; read-only camera (`useHeldKeys` + pointer).
- `settlement3dCensus.js` + census test (the `map3dCensus`/`hex3dScene.census` pattern): every registry type resolves its archetype and the scene builds without missing-asset errors.
- **Playwright gate:** 2D⇄3D toggle on a populated town + a 3D gallery of every type; screenshots reviewed frame-by-frame.
- **Exit:** 2D⇄3D toggle works; every type renders identically identifiable in both views; the 3D capture is reviewed.

### Phase 6 — Generator (core, per ruling 6)
- `settlementGenerator.js` — seeded, deterministic (`rng.js`): wandering main-road spine (momentum random walk between edge points) + 1–3 curved branch alleys → plots sampled along both sides with jitter → buildings auto-faced at setback → type distribution weighted by size class (village: inn/blacksmith/temple/stables…; metropolis: everything incl. guildhall/noble_estate/thieves_hideout hidden) → some plots left empty for realism → market_square biased near the center → names from `shop-names.json` + type-suffix patterns → `seed`/`generationOpts` stamped on the doc.
- Unit tests: seed → byte-identical doc; size-weighted type distribution; all buildings' `autoFacing` derivations valid; determinism across module re-import (the `adjacentDungeonGenerator` test idiom).
- UI: `GenerateSettlementMapModal` in MapsManager (name, seed, gridSize, feetPerCell, settlement dropdown, size class — the `GenerateTerrainModal` pattern) + "Create Map" action on `Settlements.jsx` rows (pre-fills settlementId + size class from the record).
- Optional polish: `qa-starter`/seeded-campaign quick-create seeds one small settlement map (verify against the throwaway-campaign scope law before touching).
- **Playwright gate:** a generated village + a generated metropolis from seed + the generator modal; screenshots reviewed.
- **Exit:** "Generate Settlement" produces a coherent, road-facing town from a seed in one click; the same seed reproduces byte-identically; the generated-board capture is reviewed.

### Phase 7 — QA & discoverability (the owner's MUST-haves)

The per-phase Playwright gates (ruling 11) have already captured most of the matrix below along the way; this phase is the comprehensive review + the discoverability wiring. Re-capture any frame that drifted.

**Playwright visual matrix** — `tests/e2e/screenshots/settlement-maps-2026-12/`, reviewed frame-by-frame; "looks great" is an explicit gate, not a checkbox:

| Frame | Content |
|---|---|
| 01–03 | Empty board (dark desktop); generated village sample; generated metropolis sample |
| 04–05 | Road curves with auto-facing close-up; manual free-angle rotation (odd angle, e.g. 32°) |
| 06–07 | **All 23 types 2D contact sheet; all types 3D gallery** (the "all POI look great" gate) |
| 08–09 | Area types (market square + cemetery); hidden building (GM dim vs player-invisible) |
| 10–11 | Stacked tokens (3–4 in one cell, grabbable fan); two-device player movement over SSE |
| 12–14 | Outdoor map with linked settlement POI + Enter badge; Enter → settlement map; building → interior Enter + back button |
| 15–17 | Building popover with bindings; Settlements "Open Map" deep link; "Part of" chip |
| 18–20 | Light theme set; phone 390px 2D; phone 3D |
| 21–23 | Visitor read-only + own-token move; toolbar/palette open; ruler with feet conversion |
| 24–25 | Create modal (feetPerCell + settlement dropdown); generator modal |

**e2e-explore discoverability** (future runs of `.opencode/commands/e2e-explore.md` must find everything without guidance):
- **Testid families** (mounted in components, documented in the plan + exploration map): `settlement-map-*` (editor root, toolbar tools, view toggle), `settlement-road-*` (paint tool, road row), `settlement-building-*` (palette rows `settlement-building-<type>`, context-menu rows, `settlement-building-rename`, `settlement-building-retype-<type>`, `settlement-building-rotate`, `settlement-building-link`, `settlement-building-hide`, `settlement-building-enter`, `settlement-building-bind`), `settlement-token-*`, `settlement-popover-*`, `settlement-open-map` (sidebar row action), `settlement-part-of` (chrome chip), `generate-settlement-modal-*`.
- `docs/app-exploration.md`: new coverage block "SETTLEMENT-MAPS completion depth seeds" with Coverage/Testids/Screenshot-matrix/Depth-seeds sub-lines tagged with source paths (`src/components/settlement-map/, src/services/maps/settlement*.js, server/routes/maps.js`) — the tag is what makes the event-driven staleness check cheap.
- Depth seeds to plant: visitor own-token × GM building edit interleave; reload mid-drag; auto-facing × road erase under a faced building; retype × hidden hideout; stacked-token grab ambiguity class (the GA-2026-11-10 law on the new layer); generator determinism across tabs; enter × deleted-interior self-heal; two settlement maps racing one settlementId.
- `docs/test-setup-playbook.md`: settlement-map rigs (paint a road fast, generate-from-seed, place-ten-buildings recipe), Blender art-batch recipe.
- `AGENTS.md`: two new rows in the Map Lane Write Authority table (settlement editor PUT = GM-only deltas / all-tab players lane with the spell-overlay trust citation) + a Key Gotchas bullet (building occupancy is derived geometry — never store it; autoFacing re-derivation lives in `settlementGeometry.js`).
- Roadmap funnel: the implement workflow stamps a `Status:` line on this plan file when shipped, so e2e-explore's roadmap-discovery step promotes it to a top Priority Target automatically.

---

## 5. Linking matrix (summary — all four owner requirements)

| Link | Mechanism | Gate |
|---|---|---|
| Outdoor `city`/`settlement` POI → settlement map | `poi.linkedMap` (existing field) + existing Enter lane; picker offers settlement maps for these two POI types only | Party adjacent (existing law) |
| Settlement building → indoor map | `building.linkedMap` + context-menu/popover Enter | GM free; player token adjacent to footprint |
| Settlement map → sidebar Settlements record | `settlementId` on map doc; Settlements row "Open Map" via maps-list lookup; "Part of" chip deep-links back | GM (activate is GM-only; chip name is public) |
| Building → quests/NPCs/factions | Binding fields + generalized bind guard + `buildPoiStory` popover | GM authors; all origins read |

Delete sweeps: deleting any map rewrites `pois[].linkedMap` (existing) AND `buildings[].linkedMap` (new) on every doc that pointed at it. Map rename does not rewrite links — parity with today's indoor behavior (no change).

---

## 6. Write-authority matrix (new settlement-map rows for AGENTS.md)

| Lane | Endpoint | GM | Visitor | Guard |
|---|---|---|---|---|
| Settlement map editor (roads, buildings, gridSize, feetPerCell, settlementId, placedItems, draft) | `PUT /api/campaigns/:c/:mapname` | write | 403 | `settlementEditorDelta` deep-match (mirrors `outdoorEditorDelta`) + `auditWriteRejected` |
| Settlement player tokens + view state | same PUT | write | **write — INTENTIONAL** (ruling 8) | players[] shape/erasure/coord guards; own-token rule is client convention (no auth in app; `/spell-overlay` trust precedent) |
| Settlement map create/rename/activate/deactivate/delete | existing lanes | write | 403 | `refuseUnlessGm` (unchanged) |
| Settlement map read / SSE | existing lanes | read | read | unchanged |

---

## 7. Explicitly out of scope

- Combat/encounters on settlement maps (tokens exist; encounter integration is a follow-up ruling).
- Fog of war, lighting, weather, travel state, marching order — settlements are known places; nothing time-based (No Game Timers law).
- Spell overlays on settlement maps (follow-up).
- Multiple settlement maps per settlement (ruled 1:1) and settlement-record schema changes (zero migration).
- Minimap, free-form (non-cell-snapped) building anchors.
- Cross-walk between settlement `services[]` rows and building rows (different concepts; no dual readers).
- `public/data/**` changes of any kind (registry is app config per §2.2).

---

## 8. Repo laws this plan binds itself to

- **No backward compatibility** — one canonical settlement-doc shape; no dual-readers, no legacy fixtures.
- **No game timers** — nothing on this board advances, expires, or resolves on wall-clock time; `guard:no-timers` stays clean (save debounce is the only timer class touched, already allowlisted).
- **Server-first** — all settlement state flows through map-doc file + SSE lanes; zero localStorage game state (ESLint-enforced).
- **Code conventions** — JS/ESM only, no inline styles, no `!important`, component-scoped CSS, Font Awesome icons, PascalCase components / kebab-case folders / camelCase services, co-located tests.
- **GM localhost-only** except the ratified players[] lane; campaign lockdown: build and test ONLY in `test-campaign` (+ `qa-arena`/`qa-starter` throwaways for generator/seeding lanes), never a production campaign.
- **Data Authority** — not engaged (no `public/data/**` edits; building registry is app config).

---

## 9. Phase 0 implementation record + carry-forward notes (2026-12-16)

**Phase 0 shipped and live-verified.** Lint clean, `guard:no-timers` clean, full suite green (3,935 files / 36,899 tests), and the create → GM-PUT → visitor-403 → visitor-players-200 → list → 400 → DELETE lanes were smoke-proved against a running server in `test-campaign` (smoke map deleted after the run; working tree clean of campaign changes). Phases 1+ read this section before touching code.

### 9.1 What shipped

| Surface | Files |
|---|---|
| Config + registry | `src/config/settlementConfig.js` (+ `.test.js`) |
| Geometry source | `src/services/maps/settlementGeometry.js` (+ `.test.js`) |
| Server lanes | `server/routes/maps.js` (all ten seams) + `server/routes/maps.settlement-lane.test.js` (35 tests) |
| Board | `src/components/settlement-map/` — `SettlementMap.jsx` (+ `.render.test.jsx`), `SettlementGridLayer.jsx`, `SettlementRoadLayer.jsx`, `SettlementBuildingLayer.jsx`, `SettlementMap.css`, `hooks/useSettlementMapLoader.js` (+ `.test.js`) |
| Dispatch | `src/components/map/Map.jsx` (+ `Map.settlement-dispatch.test.jsx`) |
| Create flow | `src/components/maps-manager/MapsManager.jsx` / `.css` (+ `MapsManager.settlement-create.test.jsx`) |

### 9.2 Architecture decisions Phases 1+ MUST know

1. **Map.jsx delegates via a hoisted `DelegatedBoard`** (`DELEGATED_BOARD_TYPES = Set(['outdoor','settlement'])`) — extracted to keep Map under the complexity ceiling. Settlement currently receives: `campaignName, mapName, parentDisplayName, onBack, backMapTarget, isLocalhost`. **Phase 2 adds `characters`/`localCharacterName`; Phase 3 adds `onOpenSettlements`** when tokens/popovers need them (no dead props before then). `key={mapName}` remount law (#798) rides inside DelegatedBoard.
2. **The kind enum is canonical**: `mapDocKind(storedData, body)` → `'indoor' | 'outdoor' | 'settlement'` (deny-safe: unknown/absent → indoor). `wholeMapErasureError(stored, body, kind)` takes the KIND STRING (the old boolean is gone — fixtures in `maps.whole-map-erasure-guard.test.js` and `seededCampaign.erasure-guard.test.js` were migrated in the same change).
3. **Settlement rows are gated POST-CLAMP** in the `refusePutBoundsError` family — its THIRD leg `refuseSettlementRowsBounds(req, res, kind, doc, audit)` runs after `sanitizeIndoorWalls` against the clamped doc, so bounds always see the effective grid. The walls leg now runs for every non-outdoor kind (settlement docs piggyback it as a poison guard for slipped-in `walls` keys). Create side: `refuseCreateRowsError(res, target, body, kind)` skips the hex register for settlement, and `refuseCreateSettlementRows(res, target, kind, mapData)` gates the BUILT doc. Both take a `target` object `{campaign, name, fileName}` — the **max-params: 5 law** forced the fold.
4. **ESLint complexity counts `||`/`&&`** in this repo (hit twice: `buildingRowError` scored 36, MapsManager 19). Consequences: building validation is split into `buildingIdentityError` / `buildingGeometryError` (+ `gridCoordError`) / `buildingOptionsError`; MapsManager's radios + settlement options row are hoisted components (`MapTypeRadios`, `SettlementCreateOptions` — the latter owns the GM-only settlements-dropdown fetch). **Keep new guards/JSX conditionals small; fold into hoisted helpers when a function approaches 13 branch units.**
5. **Loader contract** (`useSettlementMapLoader`): whole-document state; stored bytes ARE the dirty baseline (zero-edit open = zero PUTs); SSE adoption (`map-data-<campaign>-<map>`) re-baselines **unless a local save is queued** (pendingSaveRef wins); GM-only 1s debounced save; `MapSaveStatus` + Retry re-run the chokepoint. **Phase 2's all-tab players[] lane needs its OWN writer path** — visitors must not write from this lane; follow the outdoor party-travel-lane pattern (a narrow players-only flush, or extend the loader with an explicit `savePlayers` seam). Design it before building the token drag UI.
6. **Render laws pinned by tests** (don't drift): root testid is `map-editor` (parity across all three kinds — automation's Open-navigation proof works uniformly); type-specific testids `settlement-map-board` / `-scale` / `-title`; hidden buildings = players never see the row, GM sees `HIDDEN_MARKER_OPACITY` (0.4) dim; unknown building types ride `GENERIC_BUILDING_APPEARANCE` (never a crash); a one-cell road stub renders NO ribbon; building names counter-rotate about the footprint center; door tick sits on local +y (south at 0°).
7. **Geometry API Phase 1 consumes** (all in `settlementGeometry.js`): `smoothRoadCenterline(cells)` / `smoothRoads(roads)` (Catmull-Rom, dedupes consecutive duplicates, ≥2 points or passthrough), `nearestRoadPoint(smoothRoads, x, y)` → `{roadId, point, tangent, distance}`, `autoFacingRotation(building, roads)` (null when no road / center-on-road), `anchorForFacing(building, roadPoint)` (setback placement, exact support at any angle), `occupiedCells(building)` / `pointInBuilding` (rotated-rect rasterization — token collision source), `buildingCorners`, `footprintFeet`, `cellKey`/`parseCellKey`, `normalizeRotation`, `doorNormal(deg)` = `(−sin r, cos r)`.
8. **`SettlementCreateOptions` state lives in MapsManager** (`settlementFeetPerCell` / `settlementGridSize` (string) / `settlementLink`) because `handleCreate` reads them; the dropdown OPTIONS list lives inside the hoisted component. Create payload law: `{type:'settlement', feetPerCell, gridSize? (only when parsed finite), settlementId? (only when non-empty)}` — settlementId ABSENT is the unbound shape.

### 9.3 Test-harness recipes (reuse, don't rediscover)

- **Server settlement-lane tests** (`maps.settlement-lane.test.js`): MOCK_FS + `vi.mock('fs')` with a **Dirent-aware `readdirSync`** (strings by default, `{name, isFile(){}}` under `{withFileTypes:true}` — the /maps list route needs Dirents); `vi.mock('./log.js')` capturing `addEntry` → assert ONE `write_rejected` audit row per refusal; `campaignPaths` mock must include `campaignImagesDir`; visitor = `.set('Host', '192.168.0.224')` (isLocalhost follows the Host header); `readMap(slug)` helper per created name.
- **Render tests**: mock Subscriber at `'../common/Subscriber.jsx'` (from `settlement-map/` — one `../` less than from `hooks/`); the loader hook test uses fake timers + `await act(async () => { await Promise.resolve(); })` microtask flushes.
- **Dispatch test**: `Map.settlement-dispatch.test.jsx` mocks the whole indoor hook set (copied from `Map.outdoor-switch.test.jsx`) + a capitalized `SettlementStub` in the `vi.mock` factory (rules-of-hooks requires the component name) with a mount census proving `key={mapName}` remounts.
- **Live API smoke**: `PORT=8484 node server.js` (background; :8484 free), bounded curl loop until UP, then create → GET → GM-PUT (road+building) → visitor building-delta PUT (expect 403) → visitor players-only PUT (expect 200, editor bytes untouched) → list row check → bad-enum 400 → DELETE → `ls` the maps dir. test-campaign ONLY; delete the smoke map after.

### 9.4 Authoring entry points (Phase 2 — the art batch, Phase 1, runs FIRST per rulings 10–11)

Server authority is DONE (`settlementEditorDelta` already 403s visitor editor deltas + audits them) — authoring is client-only + tests: road paint/erase hook (`useSettlementRoadPainting` — cell runs → road rows with width/surface stamps), building placement (palette drag → default footprint + `autoFacing:true` + name = type label), drag-move / resize handles / rotate (slider + 45° steps → `autoFacing:false`), rename inline, Change type…, hide/reveal, delete, the auto-facing re-derive on road/building changes, `SettlementMapToolbar` (tools + palette + ruler), and the visitor read-only gate on every tool. Buildings render as the Phase 1 sprites via `settlementSprites.js`. Existing seeds to re-use: `POIPanel.jsx` (palette drag rows), `ItemContextMenu.jsx` (menu idiom), `useTerrainPainting.js` (paint-tool gate idiom `isPaintTool`), `MapToolbar.jsx` (chrome). Phase 2's exit gate per §4: a GM paints a wandering road network and populates it with named, auto-faced, rotated buildings; a visitor sees it read-only and changes nothing; the Playwright authoring capture is reviewed.

### 9.5 Phase 1 Step-1 proof record + the ortho render recipe (2026-12-16)

**Proof PASSED.** The one-archetype tavern rendered as a top-down ortho sprite and validated on the live board at 0° / 32° / 90° — the porch/door swept clockwise exactly per the rotation convention (screenshot `tests/e2e/screenshots/settlement-maps-2026-12/00-proof-rotation-0-32-90.png`; proof map `rotation-proof` in test-campaign is a live re-check fixture). The ortho-flatten pipeline is proven; the Step-2 batch reproduces it per type.

**The proven render recipe (Blender MCP — Blender 5.2.2 LTS, addon 2.9, protocol 22):**
- Model in a dedicated `SettlementArt` collection (idempotent: wipe its objects on re-run); never delete the user's startup Cube/Light (hide via `hide_render`). 1 cell = 1 unit; footprint `w` along +x (the length axis), `h` along +y; door on the **+y (south)** face; origin at footprint center; z-up. Gable roof prism (ridge along the length axis) + ridge cap + chimney + door + **canopy/porch step on the +y face** — a pure top-down view cannot see a vertical door, so the porch/canopy is what marks the front.
- Camera: `ORTHO`, `rotation_euler = (0, 0, π)`, above the footprint+porch mass. The π roll puts world +Y (the door) at the BOTTOM of the image = SVG/board south. (A pure rotation cannot put +Y down without also mirroring X — that is a reflection; the 2D sprite accepts the X mirror, the 3D GLB stays canonical.)
- Sun: `rotation_euler = (−26°, 0, 15°)`, energy ~2.6, angle ~20° — a HIGH sun keeps both roof slopes mid-tone (the ridge cap draws the ridge line); a low side-sun splits the roof into two harsh bands and reads the chimney shadow as an artifact. World background strength ~0.85 as ambient fill.
- Render: engine `BLENDER_EEVEE` (read the enum, never hardcode); `view_transform = 'Standard'` — the TYPE-level enum under-reports (`['NONE']`), so assign inside `try/except TypeError` (the instance accepts it; AgX would wash the registry tints); `film_transparent = True` (verified corner alpha 0.0 / center 1.0); resolution = the type's footprint aspect (tavern 4:3 → 512×384) so the board's stretch-to-footprint stays undistorted.
- Output: `public/images/settlements/<typeId>.png` (2D board) and `public/models/settlements/<archetype>.glb` (3D, consumed in Phase 5).

**Wiring shipped (Step 1):** `src/services/maps/settlementSprites.js` — `ART_TYPES` = the full registry, `settlementSpriteHref(typeId)` → `/images/settlements/<id>.png` or null (the poiSprites contract) — plus `SettlementBuildingLayer` renders `<image preserveAspectRatio="none">` stretched across the w×h footprint inside the rotated group when a sprite resolves, else the generic tinted face (poison guard, never a crash). Hidden-building law + counter-rotated name label unchanged. The batch census test pins `ART_TYPES` ↔ PNG-on-disk.

**Batch carry-forward:** each type's PNG rendered at ITS OWN footprint aspect; archetypes shared across the types that share one (per-type wall/roof tint + hanging sign for recognition); the proof validated the conventions (door +y, length axis = w, origin center) — author every archetype to them so auto-facing/setback stay true.

### 9.6 Step-2 batch state + owner checkpoint + the proven Blender skeleton (2026-12-16)

**Live state at the checkpoint:** Step 1 complete — `public/images/settlements/inn.png` on disk (the proof sprite, transparent + Standard-managed). The `SettlementArt` collection in the owner's Blender STILL HOLDS the tavern mesh; its GLB has NOT been exported yet — on batch start export it as `public/models/settlements/tavern.glb` (or re-model it via the skeleton below). Dev server running (`npm run dev`, Vite :5173 / API :80). Proof map `rotation-proof` (test-campaign) is the live re-check fixture. The browser dwells on the settlement board.

**Owner checkpoint (ruling 12):** after the ~12–14 archetype GLBs land, if time/context permit, STOP and consult the owner on bespoke per-type GLBs vs shared archetypes before any bespoke modeling.

**Batch loop (per archetype):** wipe `SettlementArt` → model the archetype to the §9.5 conventions → export `public/models/settlements/<archetype>.glb` → for each member type apply that type's registry tint (+ sign) and flatten a top-down ortho PNG at that type's footprint aspect to `public/images/settlements/<typeId>.png`. Once all 23 PNGs are on disk: add the census test (`ART_TYPES` ↔ PNG-on-disk) + the Step-2 Playwright gate (2D contact sheet of all 23 + 3D gallery of all archetypes), reviewed frame-by-frame.

**Proven Blender skeleton (Blender 5.2.2 / addon 2.9 / protocol 22) — reuse verbatim; geometry is per-archetype:**
```python
import bpy, bmesh, math, os

def srgb_to_linear(c): return c/12.92 if c <= 0.04045 else ((c+0.055)/1.055)**2.4
def hex_to_linear(h):
    h = h.lstrip('#')
    return tuple(srgb_to_linear(int(h[i:i+2], 16)/255) for i in (0, 2, 4)) + (1.0,)

def make_mat(name, hexcolor, rough=0.85):
    old = bpy.data.materials.get(name)
    if old: bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = hex_to_linear(hexcolor)
    bsdf.inputs['Roughness'].default_value = rough
    return mat

def art_collection():                      # idempotent: wipe on re-run
    scene = bpy.context.scene
    art = bpy.data.collections.get('SettlementArt')
    if art is None:
        art = bpy.data.collections.new('SettlementArt'); scene.collection.children.link(art)
    for o in list(art.objects): bpy.data.objects.remove(o, do_unlink=True)
    return art

def box(art, name, cx, cy, cz, sx, sy, sz, mat):
    mesh = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x = v.co.x*sx + cx; v.co.y = v.co.y*sy + cy; v.co.z = v.co.z*sz + cz
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh); obj.data.materials.append(mat)
    art.objects.link(obj); return obj

def render_ortho(ortho_scale, cx, cy, path, res_x, res_y):
    # (0,0,pi) roll => world +Y (the door) lands at the image BOTTOM = board south.
    scene = bpy.context.scene
    for nm in ('st_cam', 'st_sun'):
        old = bpy.data.objects.get(nm)
        if old: bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new('st_cam'); cd.type = 'ORTHO'; cd.ortho_scale = ortho_scale
    cam = bpy.data.objects.new('st_cam', cd); cam.location = (cx, cy, 10)
    cam.rotation_euler = (0, 0, math.pi)
    scene.collection.objects.link(cam); scene.camera = cam
    sd = bpy.data.lights.new('st_sun', type='SUN'); sd.energy = 2.6; sd.angle = math.radians(20)
    sun = bpy.data.objects.new('st_sun', sd); sun.location = (0, 0, 8)
    sun.rotation_euler = (math.radians(-26), 0, math.radians(15))
    scene.collection.objects.link(sun)
    bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.62, 0.64, 0.68, 1.0); bg.inputs['Strength'].default_value = 0.85
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = next(e for e in engines if 'EEVEE' in e)
    scene.render.resolution_x, scene.render.resolution_y = res_x, res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
    try: scene.view_settings.view_transform = 'Standard'   # type-enum under-reports; instance accepts
    except TypeError: pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
```

### 9.7 Phase 1 Step 2 COMPLETE — full batch + texture pass + yard features (2026-12-16)

**Delivered on disk:** 16 archetype GLBs (`public/models/settlements/`) + 23 top-down ortho sprites (`public/images/settlements/`) + 5 tileable textures (`scripts/settlement-art/textures/`). Census test pins registry ↔ disk (`settlementSprites.test.js`: every type's PNG + every archetype's GLB exists). Lint clean, 3,936 files / 36,905 tests green, timers guard OK.

**The batch code lives in `scripts/settlement-art/` (in-repo, re-runnable):** `set_helpers.py` (primitives, UV pass, render/export), `set_builders.py` (16 parametric archetypes), `set_features.py` (per-type yard features), `set_batch.py` (MEMBERS mirror of the registry + driver), `make_textures.py` (numpy texture gen). The §9.6 skeleton is SUPERSEDED by these files — the skeleton's fixed settings are baked in there (ortho margin ×1.16, front_band porch, multiply-node textures).

**Owner rulings added this step (2026-12-16):**
- **Textures over flat colors** (owner question → ruling): GLB embeds image textures; GLTFLoader loads them free; Phase 5 tint lane becomes `map × color` multiply. Route: script-generated tileable PNGs (procedural nodes do NOT survive glTF export). Per-slot maps: roof=shingles, wall=plaster|stone|planks (per-archetype WALL_STYLE: temple/barracks/jail=stone, stable/workshop/warehouse=planks, rest=plaster), trim/wood=planks, stone=stone, ground=paving. Textures average ~1.0 so registry tints stay authoritative. **Gotchas learned:** a direct tex→BaseColor link REPLACES the tint (must Mix-multiply); bmesh primitives ship WITHOUT UVs (dominant-axis projection in `uv_all`; Blender 5.2 dropped `bmesh.ops.uv_cube_project`).
- **Per-type identifiability from above** (owner: "each building as identifiable as possible… from the top they do not all look the same" + owner's stables-outside-stalls/water-trough, blacksmith-fire-pit, granary-grain-piles, warehouse-crates-by-door, barracks-archery-targets ideas): 21 of 23 types carry a yard feature dispatched by type id (`set_features.FEATURES`) — inn barrels+trough, blacksmith forge-ring/anvil/quench/scrap, alchemist herb rows, temple braziers, town_hall flag, barracks archery butts, jail cage, stables stall dividers+trough+hay, arcane rune circles, healer laundry+tub, bakery dome oven+bread rack, butcher block+hook rack, tailor cloth bolts, mill grain sacks, warehouse crates flanking the dock door, granary grain piles, guildhall training dummy, cemetery iron fence, noble_estate garden fountain+topiaries, thieves_hideout cellar hatch, general_store crates+barrel. plaza/market_square, mill wheel, cemetery rows and the generic shell keep archetype signatures; `custom` stays plain by design.
- **Placement law (the bug that taught it):** a full-footprint wall slab swallows every yard prop from the top-down camera — walls AND roof stop at `front_band`, and the band gets a thin stone `yard_floor` so features sit on ground, not on the transparent film. Shop-family awnings hug the front edge so features behind them read. GLB export SKIPS features (type_id=None) — shared archetype GLBs stay pure; Phase 5 may re-add yard props per type at scene time.

**Step-2 Playwright gates (ruling 11), all reviewed frame-by-frame:** `08-contact-sheet-yards.png` (23 sprites, native-res spot checks on inn/blacksmith), `09-gallery-3d-yards.png` (23 tinted GLB instances). QA pages live at `qa/settlement-contact-sheet.html` + `qa/settlement-gallery.html` (dev-only; the production build bundles only index.html).

**Owner ruling added 2026-12-16 (display copy):** human-facing text that names a building type is **Title Case with spaces** ("General Store", "Thieves Hideout") — the snake_case id stays the DATA key (registry ids, `buildings[].type`, sprite/model paths, census) and is never converted there. The map board labels use the authored `building.name` (Phase 2 defaults it to the registry's already-title-cased `name`); the QA gallery labels Title Case the id at render (`typeLabel` in `qa/settlement-gallery.js`).

**Ruling 12 RESOLVED (owner, 2026-12-16): bespoke per-type GLBs.** One GLB per building type — `public/models/settlements/<typeId>.glb` (23 files) with tint AND yard features baked in; the 16 archetype GLBs are RETIRED (census now pins per-type GLBs; the QA gallery loads per-type files with no scene-time tinting; Phase 5 loads `<typeId>.glb` at the type's exact footprint — no length-axis stretching, no tint lane). The per-type scene the sprite renders IS the GLB, so 2D and 3D never drift. Gotcha learned: five type ids share a name with a retired archetype (`temple`, `mill`, `jail`, `barracks`, `warehouse`) — a bulk delete of archetype files also deletes those five fresh type GLBs; re-export those archetypes after any such sweep.

**Next: Phase 2 — 2D authoring (roads + buildings), per §9.4.**

### 9.8 Phase 2 entry checkpoint (2026-12-16 — post-compact anchor)

**Done:** Phase 0 committed (`1068545d6`). Phase 1 Steps 1+2, ruling 12 (bespoke per-type GLBs), and the title-case copy law are COMPLETE but **uncommitted** (repo law: read-only git; commit only with express owner permission). Uncommitted surface: `src/services/maps/settlementSprites.js` (+ census test), `src/components/settlement-map/SettlementBuildingLayer.jsx` + `SettlementMap.render.test.jsx`, `scripts/settlement-art/*` (helpers/builders/features/batch/make_textures + textures/), `qa/settlement-contact-sheet.*`, `qa/settlement-gallery.*`, `public/images/settlements/*.png` (23), `public/models/settlements/*.glb` (23), gate screenshots, this plan.

**Assets:** 23 sprites at 128 px/cell footprint aspect (`public/images/settlements/<typeId>.png`); 23 bespoke GLBs with tint + yard features baked (`public/models/settlements/<typeId>.glb`); 5 tileable textures (`scripts/settlement-art/textures/`). Census test: `src/services/maps/settlementSprites.test.js` (PNG + per-type GLB on disk).

**Batch re-run:** `scripts/settlement-art/` through the Blender MCP (`set_batch.build_archetypes([...])`; modules reload themselves per call). Blender 5.2.2 LTS + addon 2.9 (protocol 22) connected; MCP/render quirks in §9.5–§9.6 (view_transform via try/except TypeError, engine enum read not hardcoded, `code` param is a string).

**Live state:** dev server running (`npm run dev`, Vite :5173 / API :80). `rotation-proof` map in test-campaign (three inns at 0°/32°/90°, 8×6) = rotation re-check fixture. Campaign lockdown: **test-campaign only**. QA pages (dev-only): `/qa/settlement-contact-sheet.html`, `/qa/settlement-gallery.html`; gate screenshots in `tests/e2e/screenshots/settlement-maps-2026-12/`.

**Phase 2 scope + seeds + gate:** §4 Phase 2 and §9.4 (road paint/erase hook, building place/move/resize/rotate/rename/retype/hide/delete, auto-facing re-derive, `SettlementMapToolbar`, visitor read-only gate; seeds: `POIPanel.jsx`, `ItemContextMenu.jsx`, `useTerrainPainting.js`, `MapToolbar.jsx`). Exit gate: Playwright authoring-flow capture (painted roads, named auto-faced + rotated buildings, toolbar/palette, ruler, visitor read-only face) reviewed frame-by-frame in the screenshots dir.

**Copy law (§9.7):** display text naming a building type is Title Case with spaces; snake_case ids stay data keys only. Phase 2 default building names come from the registry `name` field (already Title Case).

### 9.9 Phase 2 COMPLETE — 2D authoring (2026-12-16)

**Delivered surface (uncommitted — Phase 1 shipped as `695ccd17b` before this phase; an owner commit ruling is still required for Phase 2):**
- `src/services/maps/settlementAuthoring.js` (+32-test suite) — the pure transform register: `placementAnchorFor` (cursor centers the default footprint, clamped), `createBuildingRow` (registry defaults + name + autoFacing + road snap), `refaceBuilding` (rotation + setback anchor), `refaceRotationOnly` (the MOVE law), `rederiveAutoFacing` (the ROAD-EDIT law, same-reference when nothing changed), `resizeBuilding` / `setBuildingRotation` (disarms autoFacing) / `toggleAutoFacing` / `snapToRoad` / rename / retype (persists name+footprint+rotation) / visibility / delete, `commitRoadStroke` (consecutive-dedupe, one row per stroke), `eraseCellFromRoads` (middle-cell erase SPLITS runs — first survivor keeps the id, tails are fresh strokes), `updateBuilding` / `deleteRoad`.
- `src/components/settlement-map/hooks/` — `useSettlementRoadPainting` (stroke preview in state, commit re-derives autoFacing in the SAME setMapData update), `useSettlementBuildingEditing` (selection, arming, drag-move with the rotation-only commit law, inspector transforms), `useSettlementBoardControls` (pointer routing + Escape/Delete keyboard lane; the indoor handleToolPanStart idiom).
- `SettlementMapToolbar.jsx` (tools + road width/surface picks + palette/ruler toggles + zoom + coords chip + delete-selection; visitor face = camera + "View only" chip), `SettlementBuildingPalette.jsx` (23 rows, arm-to-place, Title Case names), `SettlementBuildingInspector.jsx` (rename / retype / slider+45° rotation / auto-face toggle / snap / resize steppers with feet readout / hide / delete), `SettlementRulerOverlay.jsx` (cell-center measure, feet through the doc's feetPerCell), `SettlementPlacementGhost` in SettlementMap.jsx (self-gating; same `placementAnchorFor` as the place lane).
- **SE resize handle (plan §4 "cell-step handles"):** the selected building's group carries a gold corner rect at the footprint's SE corner (rides the building's angle); dragging inverse-rotates the pointer into the local frame and measures from the WORLD anchor corner (`resizeFromHandle` — the same anchor-fixed law as the steppers, one concept one rule); the document is the live preview (each cell-stepped move commits, the debounce coalesces). Outside the select tool (or with a type armed) the handle's press bubbles so paint/place own the gesture. Unit-pinned at 0°/90°/clamp + a 32° component drag.
- `SettlementMap.jsx` rewritten as a composition root (complexity-ceiling law: routing lives in hooks); layers gained selection outlines + pointer lanes + drag preview; CSS adds the palette/inspector/toolbar/selection/stroke-preview/hint families (all scoped).
- Camera: the indoor `useZoomPan` adopted UNCHANGED (settlement cell size === indoor CELL_SIZE; the doc's zoom/panX/panY trio rides adopt-on-mount + persist-on-gesture; visitor gestures stay local per the loader gate). WASD/wheel/R hint row mirrors the indoor/hex idiom.

**THE BUG THE GATE CAUGHT (Phase 0 latent):** `SettlementRoadLayer.pathFromPoints` shipped CELL-space coords into the pixel viewBox (width was ×40, path coords were not) — every road network collapsed into a corner blob at 40:1. Invisible until now because the Phase-0/1 proof boards carried `roads: []` and the render tests counted ribbons, never geometry. Fixed in the render layer (the geometry module's cell-space law is correct and untouched); pinned by a new render test (`M 420.00 1220.00` for r1's first cell center).

**Playwright authoring gate (ruling 11), all frames reviewed:** `11-authoring-palette.png` (23-row palette), `12-authoring-roads.png` (wandering dirt spine + cobble width-2 branch + dirt branch), `13-authoring-buildings.png` (bakery/inn/temple/general_store/market_square auto-faced at road-derived rotations), `14-authoring-inspector.png` (inn renamed "The Gilded Lion", 45° step → 269.2°, autoFacing disarmed, selection outline), `15-authoring-ruler.png` (10-cell measure → "100 ft"), `16-authoring-visitor.png` (LAN-IP context: "View only" chip, camera-only chrome, full town readable, building press changes nothing), `17-authoring-resize-handle.png` (clipped: selection outline + gold SE handle on the rotated inn). **Save lane proven on disk:** the authored doc carries 3 roads (surface+width stamps), 5 buildings (autoFacing rows at derived rotations; the renamed inn at autoFacing:false + 269.2°), integer in-grid anchors.
- Fixture: `authoring-proof` (test-campaign, 40×40) is now the populated authoring board alongside `rotation-proof`.
- Gate-ride notes: the visitor sidebar nav reads "Map" (playerLabel, origin-gated — pre-existing law); the visitor "Map" nav opens the ACTIVE map directly, so the gate rides the active board, not the manager list; the "Previously…" session card covers the toolbar on fresh enters — dismiss with Continue before the visitor screenshot.

**Next: Phase 3 — tokens (players + NPCs, shared cells), per §4.**

### 9.10 Phase 3 entry checkpoint (2026-12-16 — post-compact anchor)

**State at entry:** Phase 2 COMPLETE, battery green (lint zero warnings · 3,937 files / 36,950 tests · timers guard OK). Phase 1 shipped as `695ccd17b`; **Phase 2 is UNCOMMITTED** (7 modified + 9 new files: the settlement-map components/hooks/toolbar/palette/inspector/ruler, `settlementAuthoring.js` + test, `settlementConfig.js` tool enum, road-layer px fix, render tests, this plan) — commit only with an express owner ruling. Gate frames `11`–`17` in `tests/e2e/screenshots/settlement-maps-2026-12/` all reviewed.

**Live environment:** dev server up (`npm run dev`, Vite :5173 / API :80). test-campaign fixtures: `rotation-proof` (three inns, rotation re-check) and `authoring-proof` (40×40 populated town: 3 roads + 5 buildings; the inn there was left at 3×5 / 269.2° by the handle probe). GM browser tab dwells on the authoring board with the inn selected. Campaign lockdown: **test-campaign only**.

**Phase 3 contract (§4, quoted):** `SettlementTokenLayer` (player chips in an ItemsPanel-style "Characters" section — chars not yet on the map; drop-to-place deduped by name, snapped OFF building-occupied cells; per-player drag via extended `usePlayerDragging` with building-occupancy obstacles and NO budget; `TOKEN_SCALE` icons; `tokenStackOffsets` fan stacking; cosmetics rings; own-token context-menu rule for visitors); all-origin `players[]` write lane verified end-end (ruling 8: visitor moves own token → SSE echo on every tab; visitor PUT touching roads/buildings → 403 + audit row); GM NPC/monster tokens in `placedItems` (npc chip → `MonsterNameAutocomplete` rename → bestiary image via `useNpcImageCache`; monster rows same as indoor). Gate: stacked tokens (3–4 in one cell, grabbable fan) + two-device player movement over SSE, screenshots reviewed. Exit: two devices each move their own icon; a 3+ token cell stays individually grabbable; GM places/renames NPC tokens; capture reviewed.

**DESIGN PREREQUISITE (plan §3.3 note, line ~352):** the all-tab `players[]` lane needs its OWN writer path — visitors must NOT write from the settlement loader's GM-gated debounce lane. Follow the outdoor party-travel-lane pattern (a narrow players-only flush, or an explicit `savePlayers` seam on the loader). **Design it before building the token drag UI.** Server side already allows it: `settlementEditorDelta` (maps.js ~:156) blocks only roads/buildings/placedItems/gridSize/feetPerCell/settlementId for non-localhost; `players` stays the narrow all-tab lane, and the erasure guard demands its presence on every save envelope.

**Seeds to study before building:** `usePlayerDragging.js` (indoor drag + the button-0 capture guards), `tokenStackOffsets.js` (the shared-square fan), ItemsPanel/Characters section (the "not yet on the map" chip list), `MonsterNameAutocomplete` + `useNpcImageCache` (NPC chips), cosmetics-ring idiom, `settlementGeometry.occupiedCells` (the obstacle set for drag snapping), `TOKEN_SCALE` 0.6 in settlementConfig.

**Session gotchas learned in the Phase 2 ride (harness, not app):** Playwright MCP element refs EXPIRE between `execute` calls — snapshot + act inside ONE `browser_run_code_unsafe`; Code Mode has no `setTimeout`/`sleep`; jsdom has no `getScreenCTM`/`createSVGPoint` — stub them on the svg (the `stubBoardPointer` idiom in `SettlementMap.render.test.jsx`); Vite HMR after source edits drops an open tab to Maps/Select-a-Campaign — re-navigate after edits; the visitor sidebar nav reads **"Map"** (playerLabel) and its nav opens the ACTIVE map directly (no manager list); the "Previously…" session card covers the toolbar on fresh enters — click Continue before visitor screenshots; `eslint --report-unused-disable-directives` + zero warnings means an UNNEEDED eslint-disable fails lint (the `server-first/no-local-game-state` rule fires only on keyword-named state: pending/active/current/target/…/value/state); new files cap at complexity 15 / max-statements 60 — extract hooks (the `useSettlementBoardControls` pattern).

**Copy law (§9.7):** display text naming a building type is Title Case with spaces; snake_case ids stay data keys only.


### 9.11 Phase 3 record — tokens (players + NPCs, shared cells), 2026-12-16

**Phase 3 COMPLETE and gate-reviewed.** The all-tab `players[]` lane, the token face, the GM chip panel and the NPC rename lane all shipped and were live-proved in test-campaign (`authoring-proof` board; frames `18`–`24` in `tests/e2e/screenshots/settlement-maps-2026-12/` reviewed frame-by-frame).

**The players[] writer seam (the §9.2 #5 design prerequisite, delivered first):**
- `useSettlementMapLoader` grows ONE entry point, `updatePlayers(nextPlayers)`; the loader picks the lane: GM edits dirty the document and ride the existing 1s whole-doc debounce; visitors arm a **narrow players-only flush** whose body is `{...lastSavedRef.current, players}` — the baseline supplies the editor bytes, so the PUT delta is players-only by construction and `settlementEditorDelta` passes (server untouched; its visitors-200 leg was already pinned in Phase 0).
- Adoption rides the shipped indoor unflushed-merge law as a pure three-arg function, `mergePlayerTokens(snapshot, local, baseline)` in `settlementAuthoring.js` (locally-moved tokens win, local deletes never resurrect, untouched adopt the snapshot, local additions land; clean board = pure replace).
- **Stale-copy law:** every map-data frame is STASHED first (`latestFrameRef`); a frame that lands while either lane is pending is skipped for adoption but kept on hand. A refused narrow flush (server editor bytes moved behind the skip) REBASES onto the stash, splices the live players through the merge law and re-arms one debounce later; no stash = honest `saveFailed` strip, and the strip's Retry now re-runs BOTH lanes (`flushSave()` + `flushPlayers()`).
- Unload laws on the narrow lane only (the hex QE twin): SPA-unmount flush + `pagehide` keepalive PUT. The GM whole-doc lane keeps its Phase 0 lean law (1s debounce only) — unchanged by design.
- Lint gotchas hit and cleared: `server-first/no-local-game-state` fires on any `useRef`/`useState` name ≥15 chars containing a keyword (`playersPendingRef` → `playerQueueRef`, 14 chars); the complexity ceiling counted the error-face JSX `||`s and the null-guard ternaries, so the board hoists `SettlementBoardError`, `SettlementTokenDock`, `boardTitle` and an `EMPTY_TOKEN_DOC` stand-in, and the menu/drop handlers live in `useSettlementTokenActions`.

**Token face (plan §4 Phase 3):**
- `SettlementTokenLayer.jsx` — TOKEN_SCALE (0.6) discs; portrait joined from the campaign roster by NAME (rows stay `{id,name,gridX,gridY}`), initial fallback; cosmetics rings through a per-token `useRuntimeValue(player.name, TOKEN_COSMETICS_KEY)` read + the global `--token-ring` variables with a board-scoped application rule (the indoor ring CSS is `.map`-scoped); paint order players → monsters → npcs (the stacking contract); hidden placedItems NEVER render for players, GM sees the dimmed row (HIDDEN_MARKER_OPACITY, label suppressed).
- The shared-square fan rides `buildTokenStackOffsets`/`tokenStackTransform` UNCHANGED; the disc is the hit area, so no rect↔circle hit swap was needed.
- `useSettlementTokenDragging.js` — the indoor guard laws verbatim (tool/ruler interlock BEFORE stopPropagation, button-0 guard, capture after guards, drop redirect via `findNearestValid`), adapted: obstacles are the union of `occupiedCells(building)` (no walls, no budget, no BFS), the document is NOT the preview (local `tokenPreview`, commit on drop — the Phase 2 building-drag idiom), players commit through `updatePlayers`, placedItems through `setMapData`. Visitor drags ONLY `name === localCharacterName`; GM any token + Shift bypasses obstacles.
- `SettlementTokenPanel.jsx` (GM-only mount via the toolbar's `tool-tokens` button) — Characters section deduped by NAME (`character:<name>` payloads, the shared `createCharDragGhost`), NPC/Monster creature chips (`npc`/`monster` payloads). The drop lane (`useSettlementTokenActions.handleDrop`) places characters through `placeCharacterToken` (dedupe + building snap + kebab id) and creatures through `createCreatureTokenRow` (the indoor drop-lane shape, default name 'NPC').
- `SettlementTokenContextMenu.jsx` — GM: Remove (players) / Rename + Remove (items); cosmetics block for the GM or a visitor on their OWN token (`isTokenOwnedHere`), reusing the exported `TokenCosmeticsControls`. Rename opens the real `MonsterNameAutocomplete` popover; commit renames by ID and clears the renamed name's cached bestiary image (the indoor law).
- Wiring: `Map.jsx` DelegatedBoard now passes `characters` + `localCharacterName` to SettlementMap (the §9.2 #1 prop law, consumed not dead); `SettlementMapToolbar` carries the tokens toggle.

**Gate proofs (frames reviewed):** `18` tokens on the board (roster portrait live), `19` the 3-token fan (distinct -20/-10/0 offsets), `20` the buried fan member dragged out and committed (disk-verified), `21` the chip panel (dedupe live: on-map characters absent), `22` NPC chip dropped + renamed to "Guard Captain" through the real autocomplete, `23` visitor face (View-only, own-token drag moved ElderPaladin (8,33)→(14,33), stranger's token refused), `24` the GM tab converged by SSE + the narrow PUT on disk with roads/buildings untouched.

**Observations for the owner:**
- **The capped fan overlaps at 4+ tokens.** `MAX_STACK_OFFSET_STEPS = 2` (the shipped indoor law, pinned "unchanged on top" in settlementConfig) gives a 4-token cell offsets -20/-20/-10/0 — two tokens share a position and the bottom twin is ungrabbable. The exit criterion ("3+ tokens stay individually grabbable") is met and demonstrated at 3; a 4-grabbable fan would mean changing the INDOOR fan law — owner ruling required, not taken unilaterally.
- Harness gotchas added to the Phase-2 list: (a) a stale HMR module graph can leave pointer handlers un-armed after mid-edit reloads (console shows the "Should have a queue" conditional-hooks throw) — hard-reload before live probes; (b) synthetic drag dispatches must account for the svg's letterbox (effective scale = min(rect.w, rect.h)/viewBoxSize) — the app's CTM path is honest, harness math was not; (c) `page.dragAndDrop` is unreliable against HTML5 draggable chips under Playwright — dispatch `dragstart/dragover/drop` with a real `DataTransfer` in-page instead.

**Uncommitted surface after Phase 3 (owner commit ruling still pending):** Phase 2's 7 modified + 9 new, plus Phase 3: modified `SettlementMap.jsx`, `SettlementMap.css`, `SettlementMapToolbar.jsx`, `SettlementMap.render.test.jsx`, `useSettlementMapLoader.js` (+test), `settlementAuthoring.js` (+test), `SettlementMapToolbar.jsx`, `Map.jsx`, `ItemsPanel.jsx`, `PlayerContextMenu.jsx`; new `SettlementTokenLayer.jsx`, `SettlementTokenPanel.jsx`, `SettlementTokenContextMenu.jsx`, `hooks/useSettlementTokenDragging.js`, `hooks/useSettlementTokenActions.js`, `src/components/map/charDragGhost.js`.

**Next: Phase 4 — weave (the four links + story bindings), per §4.**

### 9.12 Phase 4 entry checkpoint (2026-12-16 — post-compact anchor)

**State at entry:** Phase 3 COMPLETE, battery green (lint zero warnings · 3,937 files / 36,977 tests · timers guard OK — 52 sites). Phase 1 committed `695ccd17b`; **Phases 2+3 UNCOMMITTED** (full list in §9.11) — commit only with an express owner ruling (still pending). Gate frames `00`–`24` in `tests/e2e/screenshots/settlement-maps-2026-12/` all reviewed.

**Live environment:** dev server up (`npm run dev`, Vite :5173 / API :80). test-campaign fixtures: `rotation-proof` (three inns) and `authoring-proof` (40×40 town: 3 roads + 5 buildings + the Phase-3 token census — players AasimarTest (14,12), FeyRanger (8,8), ElderPaladin (14,33), HexWarlock (12,33); placedItems Gatekeeper npc (8,8), Guard Captain npc (32,32)). `authoring-proof` is the ACTIVE map (activated for the two-device gate). Campaign lockdown: **test-campaign only**. LAN-IP visitor context: `192.168.0.224:5173`. Roster: 15 characters (ElderPaladin, FeyRanger, HexWarlock, AasimarTest, …).

**Phase 4 contract (§4, quoted verbatim):**
- **5.1 Outdoor → settlement map:** link picker on `city`/`settlement` POI context menus offers **settlement maps only** (clean hierarchy: outdoor POI → settlement map → building → interior; other POI types keep the indoor-only picker unchanged). The existing Enter lane works as-is (party-adjacency gate + `validLinkedMaps` probe are type-blind); back button returns to the outdoor map.
- **5.2 Building → indoor map:** `linkedMap` via context-menu picker (indoor maps); Enter from building popover/context menu — GM free, players gated on their token adjacent to the building's occupied cells (consistent with the outdoor adjacency law); enter/back via the shared history chain.
- **5.3 Map ↔ Settlements sidebar:** "Open Map" row action on `Settlements.jsx` (lookup: maps list where `type==='settlement' && settlementId===row.name`; 1 hit → activate+navigate; >1 → picker; 0 → offer Create Map pre-filled); "Part of <settlement>" chip on the settlement map chrome (name visible to all origins — settlement names are public via the board lane; deep-link button GM-only, `POIPopover` "Open in Settlements" precedent); creation-modal settlement dropdown stamps `settlementId`.
- **5.4 Building story bindings:** `questIds`/`npcIds`/`factionTags`/`settlementId` on building rows via the generalized bind guard + a `POIBindModal`-pattern bind editor; building popover (read-only, every origin) resolves bindings through `buildPoiStory` generalized to building rows — quest status pills, NPC chips, faction chips; dangling ids omit sections (existing law).
- Dangling-link sweep extended to settlement `buildings[]` on map DELETE.
- **Playwright gate:** all four links — outdoor→settlement Enter, building→interior Enter + back, the Settlements "Open Map" deep link + "Part of" chip, the building popover with bindings; screenshots reviewed.
- **Exit:** all four link directions work live with SSE convergence; a deleted interior map leaves no ghost Enter buttons anywhere; the link capture is reviewed.

**Seeds to study before building:** the outdoor POI context-menu link picker + `validLinkedMaps` probe + party-adjacency Enter lane (type-blind — find the picker component and the adjacency gate in `src/components/hex-map/`); `buildPoiStory` (story-binding resolution — generalize to building rows); the `POIBindModal` pattern (bind editor precedent); `Settlements.jsx` (the sidebar record component for the "Open Map" row + pre-filled Create); the server DELETE lane's dangling-link sweep (extend to settlement `buildings[]`); `POIPopover`'s "Open in Settlements" button (the `onOpenSettlements` prop chain Map.jsx already carries); building rows ALREADY carry `linkedMap: null` (schema-ready — the picker fills it); `settlementEditorDelta` already 403s visitor building-row deltas, so 5.4 bindings are GM-authored with read-only popover faces for every origin (no server change expected beyond the DELETE sweep).

**Harness gotchas added in the Phase-3 ride (harness, not app):** (a) a stale HMR module graph can leave pointer handlers un-armed after mid-edit reloads (console shows the "Should have a queue" conditional-hooks throw) — HARD-RELOAD before live probes; (b) synthetic drag dispatches must account for the svg letterbox (effective scale = min(rect.w, rect.h)/viewBoxSize) — the app's CTM path is honest, harness math was not; (c) `page.dragAndDrop` is unreliable against HTML5 draggable chips — dispatch `dragstart/dragover/drop` with a real `DataTransfer` in-page; (d) a context menu on a corner token can render off-viewport — activate its rows via `page.evaluate` dispatch; (e) react-refresh allows only COMPONENT exports alongside a component file (`charDragGhost.js` precedent for shared helpers); (f) `server-first/no-local-game-state` fires on any useState/useRef name ≥15 chars containing a keyword (`playerQueueRef`, 14 chars, is the idiom); (g) the complexity ceiling (15) counted error-face JSX `||`s — hoist faces/docks/helpers out of big components (`SettlementBoardError`, `SettlementTokenDock`, `boardTitle`, `EMPTY_TOKEN_DOC`, `useSettlementTokenActions`).

**Open owner items:** (1) commit ruling for the Phase 2+3 uncommitted surface; (2) the capped-fan observation (§9.11): 4+ tokens in one cell overlap at the -20 step (shipped indoor law) — a 4-grabbable fan would change the INDOOR fan law; ruling required, not taken. Rulings 1–12 all stand; title-case copy law stands.

**Next move:** 1) study the seeds above (outdoor picker/adjacency/`buildPoiStory`/`Settlements.jsx`/DELETE sweep); 2) build 5.1 (outdoor→settlement picker, settlement-maps-only for city/settlement POI types); 3) 5.2 (building `linkedMap` picker + popover + Enter/history chain + player adjacency gate on `occupiedCells`); 4) 5.3 (Settlements "Open Map" + "Part of" chip + create-modal stamp check); 5) 5.4 (building bind editor + generalized `buildPoiStory` popover); 6) DELETE sweep extension; 7) Playwright gate frames `25+` reviewed frame-by-frame; 8) end with `npm run lint`, `npm run test:run`, `node .opencode/plans/no-timers-guard.mjs` green.

### 9.13 Phase 4 record — weave (the four links + story bindings), 2026-12-16

**Phase 4 COMPLETE and gate-reviewed** (frames `25`–`35` in `tests/e2e/screenshots/settlement-maps-2026-12/`, all reviewed frame-by-frame). All four link directions work live with SSE convergence; the deleted-interior ghost check passes.

**5.1 Outdoor → settlement:** `outdoorConfig.js` gains the ONE law — `SETTLEMENT_LINK_POI_TYPES` ({city, settlement}) + `poiLinkSourceKind()`; HexMap loads BOTH picker lists from one maps-list fetch (`linkMapsByKind`); POIContextMenu picks by the selected POI's type (`indoorMaps` prop retired — migrated in the four menu test files, including the new city→settlement-only / other→indoor-only pins and the dynamic "No settlement maps available" copy). The Enter lane + `validLinkedMaps` probe were type-blind and rode unchanged — live-proved: Thornhold (city, story-bound) → picker shows Authoring Proof + Rotation Proof ONLY → link → party-adjacent golden Enter → settlement board (frames 26/27).

**5.2 Building → interior:** `useSettlementWeave` (the `usePoiWeave` precedent) owns the board's story index + popover + bind door + link lane. The inspector gains the "Linked interior map" picker (indoor-only; the dangling face — "(no longer exists)" — keeps a dead link visible+clearable; canonical unlink is `linkedMap: null`, the row's stamped shape) and the "Story bindings…" button. The popover (`SettlementBuildingPopover`, reusing the exported POIPopover sections + the `.poi-popover` global chrome) carries the Enter law: GM free, visitor gated on their OWN token touching the building (`isAdjacentToBuilding` — Chebyshev ≤1 over `occupiedCells`, diagonals count). The stale-gate twins ride the hex laws: mount-time probe + maps-list SSE version bump + click-time re-check (confirmed-missing ⇒ GM self-heals the row + the named notice; a visitor — whose unlink would 403 as an editor delta — is refused with the honest copy). Enter rides the SAME shared history chain (`onPoiEntered` → App `handleEnterMap`): outdoor → settlement → interior → Back → settlement, with the dynamic "Back to Authoring Proof" label proving the stack.

**5.3 Map ↔ Settlements:** the row "Open Map" chip (advertised only when both navigation handlers ride in) resolves from the maps list ALONE (the list row carries `settlementId` — the server stamp, no per-row whole-doc GET): 1 hit → activate+navigate; >1 → the picker modal (`SettlementMapPickerModal`, useModalDismiss family); 0 → the pre-filled Create lane (App's `useSettlementMapNavigation` stages `{type:'settlement', settlementId}` and arms the manager LISTING in lockstep — the handleMapsClick law; MapsManager consumes the intent once). The "Part of <settlement>" chip reads on every origin (settlement names are public); the deep-link button is GM-only (POIPopover precedent). The create-modal stamp itself already existed from Phase 0.

**5.4 Story bindings:** building rows carry the four keys server-side already (`buildingOptionsError` → `bindingFieldsError`); the apply merge generalized to `rowWithBindings` in `poiStory.js` (set-on-presence, DELETE-on-absence — the canonical unbound shape) and `usePoiWeave.handleApplyBinding` now rides it too (ONE merge, two boards). `POIBindModal` generalized `poi` → `entity` (display name = `label || name`); the building popover resolves through `buildPoiStory` UNCHANGED (building rows carry the same keys; dangling ids omit sections). Live-proved: quest + NPC + faction + settlement bound through the modal → disk → popover resolves all sections (frames 30/31).

**The DELETE sweep needed NOTHING** — Phase 0's `sweepDanglingPoiLinks` already covers `buildings[]` (§3.4). The ghost check live-proved it: deleting Ghost Interior swept the General Store's `linkedMap` to null on disk, the bound sections survived, no Enter button anywhere, the inspector reads "— None —" (frames 35).

**THREE REAL BUGS found and fixed en route (the gate earned its keep):**
1. **Regression `1ff0a8a57` (the owner's no-legacy commit) blanked EVERY outdoor open post-hydration.** The sweep removed the load lane's `|| []` on the premise "every loaded doc carries `players`" — but `useMapLoader` stays mounted for the DELEGATED boards and outdoor docs never carry the lane. With a roster hydrated, the load effect re-ran, `reconcilePlayersWithRoster(undefined)` threw, and the rejected-load fall-through blanked the board (+ a 400 blank-autosave the erasure guard caught). Fixed with the kind-honest scope guard (`Array.isArray(loadedData.players)` — the reconcile is a players-LANE operation, not a second-shape tolerance) + the regression pin restored in `useMapLoader.token-eviction.test.js` ("doc with NO players lane (outdoor): silent clean open"). Latent since 2026-12-15; every settlement-phase gate missed it because no gate opened an outdoor map in a browser.
2. **The visitor building-click lane was dead on arrival** — a real click never survives the pan's pointer capture (the POILayer hit-area law: capture retargets the click to the svg). The popover now arms on the PRESS seam (`handleBuildingPress` visitor branch → `onVisitorBuildingPress`, content-gated); the layer's `onBuildingClick` prop was retired the same change (no dead lanes). Found because the gate's first visitor real-click opened nothing while a synthetic dispatch "worked" — the dispatch had been hitting the fiber's onClick, which no real event ever reaches.
3. **The 0-hit deep link rendered NOTHING for the GM** — `handleCreateSettlementMap` set only `activeView`, leaving `mapsView.type === 'none'` (MapsAreaView renders null for the GM on 'none'). Fixed in `useSettlementMapNavigation` (arms `{type:'manager'}` in lockstep) + the hook test pins it.

**Observations for the owner (no action taken):**
- The GM tab briefly parked on "Loading settlement map…" right after the DELETE sweep's SSE storm (a reload recovered it; the fresh-mount ghost check passed). Unexplained transient — flagged, not chased.
- One React "concurrent rendering … recovered synchronously" notice in a visitor session (no component stack, no functional impact). Flagged, not chased.
- The POI context menu's picker rows crowd the Delete row at small menu heights (pre-existing density, pinned by the viewport-clamp geometry tests — not a Phase 4 regression).
- Thornhold's story-bound law (click → popover, Enter lives inside) initially read as a dead Enter badge during the gate — the badge + popover are BOTH correct; the bound-POI law routes the click.

**Test surface added:** `useSettlementWeave.test.js` (10 — picker/probe/Enter law/self-heal/visitor gate/bind door/funnel), `Settlements.openmap.test.jsx` (5), `MapsManager.settlement-intent.test.jsx` (3), `useSettlementMapNavigation.test.js` (2), `rowWithBindings` (3), `isAdjacentToBuilding` (5), the Phase-4 render block (11: chip ×3, inspector doors ×3, popover faces ×4, Enter law ×2 incl. the self-heal), the migrated menu pins, and the outdoor-loader regression pin.

**Uncommitted surface after Phase 4 (owner commit ruling still pending):** Phases 2+3+4 together — the §9.11 list plus this phase's: modified `outdoorConfig.js`, `HexMap.jsx`, `POIContextMenu.jsx` (+4 tests), `POIBindModal.jsx` (+test), `POIPopover.jsx`, `usePoiWeave.js`, `SettlementMap.jsx` (+css,+render tests), `SettlementBuildingLayer.jsx`, `SettlementBuildingInspector.jsx`, `useSettlementBuildingEditing.js`, `useSettlementBoardControls.js`, `Map.jsx`, `poiStory.js` (+test), `settlementGeometry.js` (+test), `Settlements.jsx` (+css), `MapsManager.jsx`, `App.jsx`, `useMapLoader.js` (+token-eviction test), `no-timers-guard.mjs` (the notice-strip classification); new `SettlementBuildingPopover.jsx`, `useSettlementWeave.js` (+test), `Settlements.openmap.test.jsx`, `MapsManager.settlement-intent.test.jsx`, `useSettlementMapNavigation.js` (+test).

**Phase 5 (the 3D scene — per the §9.14 plan correction, NOT "settlement generation") is next per §4; the owner-ruled authoring-polish pass (§9.15) ran first, and Phase 5 awaits the owner go-ahead.**

### 9.14 Authoring-polish pre-pass checkpoint (2026-12-16 — post-compact anchor)

**State at entry:** Phase 4 COMMITTED (`f9a84d2af`, owner ruled; owner committed Phases 2+3 themselves as `a6f6f4dac`/`db2ea63fd`). Battery green at commit: lint zero warnings · 3,941 files / 37,023 tests · timers guard OK (53 sites). Gate frames 00–35 all reviewed. Dev server up (Vite :5173 / API :80). **Owner ruling 2026-12-16: the road-junction paint order AND the building overlap law are BOTH addressed now, as one focused polish pass, BEFORE Phase 5** (the generator must inherit both laws from day one).

**Owner's two observations (the pass's mandate):**
1. Road junctions: `SettlementRoadLayer` paints each road (edge pass width+4 under surface pass width, round caps) in ROW order — nothing knows about merges, so an ending road that is the later row shows its cap + dark edge crossing the through road's surface.
2. Building overlap: NO overlap law exists anywhere — placement, drag-move, resize, rotation and the server guard all commit without checking other buildings' occupied cells. Fixture proof: authoring-proof's Market Square (19,18,6×6 → x19–24) vs The Gilded Lion (24,19,3×5 → x24–26) share column x24 (5 cells), visible in every frame since Phase 2.

**Design — DECIDED (do not re-derive):**
- **Roads (render-only, pure):** two helpers in `settlementGeometry.js`. (a) `roadMergeOrder(roads)` — paint order: a road whose endpoint lands within `otherWidth/2 + 0.25` of ANOTHER road's smoothed centerline is a MERGER and paints FIRST (under); mergers and non-mergers each keep row order (stable); a mutual-merge cycle falls back to row order (degenerate two-stub artifact — acceptable). (b) `roadRenderPoints(road, allRoads)` — the smoothed centerline with a RENDER-ONLY burial: at a merger endpoint, extend/replace the drawn last point to the projection onto the other road's centerline (only when the endpoint hasn't reached it), so the stem visibly enters the through road regardless of paint precision. Stored cells, `smoothRoads`, `nearestRoadPoint` and autoFacing are UNTOUCHED. Polygon-union rendering = REJECTED (boolean-geometry machinery not worth it; documented here so nobody re-proposes it).
- **Buildings (data law):** occupied cells DISJOINT across ALL building rows — buildings AND areas, one rule, no kiosk-in-plaza exception until the owner asks (the proposal as stated was owner-endorsed with the "both now" ruling). Pure predicate in `settlementGeometry.js` (set-intersection of `occupiedCells`). FOUR choke points in `useSettlementBuildingEditing`: (1) `placeArmedBuildingAt` refuses the placement; (2) `handleDragEnd` refuses the commit (snap back) — `dragPreview` gains an `overlap` flag and `SettlementBuildingLayer` tints the preview outline red; (3) `handleResizeMove` sticks (skip the write on overlap — the corner stops at the neighbor); (4) `transformSelected` sticks (rotate/snap/autoFacing refuse; rename/retype pass — geometry unchanged). Feedback law (refusal never silent): expose `showNotice` from `useSettlementWeave` and wire it into the editing hook as `onOverlapRefused` (the board's amber notice strip). `SettlementPlacementGhost` gains a `buildings` prop → red stroke + `data-overlap` attribute when the armed footprint at the hover anchor overlaps.
- **Server backstop:** `server/routes/maps.js` already imports client config (`outdoorConfig` at :16 — the precedent), so importing the pure `settlementGeometry.js` is consistent: add `settlementBuildingsOverlapError(mapData)` next to `settlementBuildingsShapeError` (:976, chained at :1060) — plain-English 400 on the PUT lane.
- **Fixture migration (no-legacy, same change, cold-disk doctrine):** move The Gilded Lion off Market Square to a non-overlapping anchor — compute with the row's ACTUAL rotation via the predicate (candidate east of x24; verify against Temple (28,15,5×4) + Bakery + General Store). Check rotation-proof's three inns for overlap; migrate if any. Migrate through the RUNNING server's PUT lane (map PUTs write straight to disk — no debounce layer races), then verify on disk.
- **Gate (frames 36+, ruling 11):** live overlap refusal (place-attempt on an overlap → nothing lands + the notice; drag into an overlap → snap back), red ghost frame, and a clean T-junction frame (a stub ending into an existing road paints under it). End with lint + test:run + timers guard green, then §9.15 record + status line + commit ruling ask.
- **Tests to add:** geometry (merge order stability/cycle fallback, burial extension, disjoint predicate incl. rotation + area rows), choke points (place refuse, drag refuse + snap, resize stick, rotate stick, notice fires), ghost tint attribute, layer preview tint, server overlap 400, migration verified on disk.

**PLAN CORRECTION (fold into the polish commit):** the status line and §9.13's tail say "Phase 5 — settlement generation" — WRONG per §4: **Phase 5 = 3D scene (`Settlement3D/`: 2D⇄3D toggle, extruded road ribbons, archetype GLB buildings, token discs; gate = 2D⇄3D toggle on a populated town + 3D gallery), Phase 6 = generator, Phase 7 = QA/discoverability matrix.** The owner asked whether 3D testing is in Phases 5–7 — answered: yes, Phase 5 owns the toggle + its gate; the current board intentionally has no 3D button; the GLB/sprite assets already exist from Phase 1. Fix both mislabeled mentions.

**Live campaign state (test-campaign, post-Phase-4-gate):** authoring-proof = ACTIVE settlement (settlementId Ironhaven; General Store bound quest 39ee4cc0-3472-47b9-ba28-2da57384a801 + Marta Copperkettle + faction qa-dup + settlementId Ironhaven, linkedMap NULL after the ghost check; ElderPaladin token (14,26)); rotation-proof settlementId Ironhaven (the >1-hit picker fixture); poi-showcase party (4,1) adjacent to Thornhold (city, story-bound, linkedMap 'Authoring Proof'); Neverwinter settlement row exists with NO map (the 0-hit create fixture); ghost-interior DELETED (sweep proved). Roster 15; LAN-IP visitor `192.168.0.224:5173`.

**Harness gotchas added in the Phase-4 gate ride:** (a) a STORY-BOUND outdoor POI opens its POPOVER on click — the Enter button lives inside it; a "dead Enter badge" is the bound-POI law, not a bug. (b) Visitor building interaction MUST ride PRESS — the pan's pointer capture retargets real clicks to the svg (the POILayer hit-area law); synthetic fiber dispatch "works" for probes but real clicks are the only honest proof for interaction lanes. (c) The GM tab briefly parked on "Loading settlement map…" after the DELETE-sweep SSE storm (reload recovered; unexplained — flagged, not chased). (d) One React "concurrent rendering recovered synchronously" notice (no stack, no impact — flagged). (e) SVG `className` is an SVGAnimatedString object — probe classes with `getAttribute('class')`. (f) The POI menu's picker rows crowd the Delete row at small menu heights (pre-existing, pinned by the viewport-clamp geometry tests). (g) `elementFromPoint` + rect-center dispatch is the reliable probe idiom when letterboxed svg scale math bites.

**Open owner items:** the capped-fan ruling (§9.11 — 4+ tokens in one cell overlap at the -20 step; changing it means changing the INDOOR fan law). Commit rulings for Phases 2–4 are RESOLVED (owner committed 2+3; `f9a84d2af` = Phase 4). The polish pass will need a NEW commit ruling when it lands.

**Next move:** 1) pure helpers + tests (merge order, burial, disjoint predicate); 2) the four choke points + ghost/preview tints + notice wiring + tests; 3) server overlap 400 + test; 4) fixture migration (Gilded Lion; check rotation-proof) + disk verify; 5) Playwright gate frames 36+ reviewed frame-by-frame; 6) battery green; 7) §9.15 record + status line + the Phase 5/6/7 name corrections; 8) ask the commit ruling.

### 9.15 Authoring-polish pass record — road junctions + the building overlap law, 2026-12-16

**COMPLETE per owner ruling 2026-12-16 ("both now, pre-Phase 5")** — the generator (Phase 6) inherits both laws from day one. Gate frames `36`–`41b` in `tests/e2e/screenshots/settlement-maps-2026-12/`, all reviewed frame-by-frame (ruling 11).

**The owner's two observations, fixed:**

**1. Road junctions (render-only — stored data untouched).** Two pure helpers in `settlementGeometry.js`, both consumed by `SettlementRoadLayer`:
- `roadMergeOrder(roads)` — the decided §9.14 design verbatim: a road whose endpoint lands within `otherWidth/2 + 0.25` of another road's smoothed centerline is a MERGER and paints FIRST (under its target); mergers and non-mergers each keep row order (stable); mutual-merge pairs are demoted BOTH ways (the accepted two-stub artifact). Polygon-union rendering stays REJECTED (recorded in the module header so nobody re-proposes it).
- `roadRenderPoints(road, allRoads)` — render-only tip burial: a merger tip that stopped OUTSIDE the target's surface band (`dist > halfWidth`) is redrawn to its projection on the target's centerline; a tip already inside the band is covered as painted. Shared internals: `projectOnPolyline` + `roadMergeAnalysis` (nearest-target-per-endpoint). Stored cells, `smoothRoads`, `nearestRoadPoint` and autoFacing are UNTOUCHED.
- Live proof: painting a stub at x30 into the main road (frame 41/41b) yields a clean T — the main road's surface runs continuous, the stub's edge stops at its boundary. The DOM paint order pinned it: `[cobble, southwest, stub, main]` — the stub (merger) paints under the main road. **Bonus the gate found for free:** the main road's centerline JOGS (35 cells for 33 columns), so the cobble road's start and the southwest road's start were ALREADY merges into it — both pre-existing junctions now paint clean too (frames 41/41b show them; they had the cap-crossing artifact before this pass).

**2. The building overlap law (data law — owner: "should never happen in real life").** Occupied cells are DISJOINT across ALL building rows — buildings AND areas, one rule, no kiosk-in-plaza exception.
- Predicate: `findBuildingOverlap(row, rows)` → `{ building, cells }` | null (same-id rows skipped; touching edges are NOT overlap — only shared cells).
- FOUR choke points in `useSettlementBuildingEditing`: (1) `placeArmedBuildingAt` refuses (nothing lands, no selection); (2) `handleDragEnd` refuses the commit — snap back to the stored anchor; (3) `handleResizeMove` STICKS — the functional updater is the authoritative stick (a refused step writes nothing, the corner stops at the neighbor), the notice fires once per blocked gesture via `resizeBlockedRef`; (4) `transformSelected` refuses geometry-changing transforms (rotate/snap/auto-face/resize) while non-geometry ones (rename/retype/visibility/link) pass untouched (same occupied cells → the predicate finds nothing). The drag preview carries `overlap` (the layer tints it red); the commit re-checks the FINAL row (an autoFacing re-face can change the verdict).
- Refusal is never silent: `useSettlementWeave` exposes `showNotice`; the board wires `onOverlapRefused` → "Blocked — the footprint overlaps <neighbor>." (3s, the notice strip lane).
- Faces: `SettlementPlacementGhost` takes `buildings`+`roads` and tints its outline `BUILDING_OVERLAP_STROKE` (#e05252, one constant in `settlementConfig.js`) with `data-overlap="true"` when the REAL candidate row (`createBuildingRow` — the re-faced row the place lane would write, not the drawn unrotated footprint) collides. `SettlementBuildingLayer` draws the red dashed preview outline as ONE sibling above the rows (the map callback was at the complexity ceiling — the outline hoisted out, `rotationOf` helper extracted).
- Server backstop: `settlementBuildingsOverlapError(mapData)` next to the shape guard, chained into `settlementRowsShapeError` AFTER it (every row it sees is a validated numeric row) — plain-English 400 naming the pair + shared-cell count, ONE write_rejected audit row, byte-inert doc. Live-proved on the running route: an overlapping PUT 400s with `building "The Gilded Lion" (entry 1) and building "Market Square" (entry 4) occupy the same cells (6 shared) — buildings may not overlap.`

**Fixture migration (no-legacy, same change):** The Gilded Lion moved (24,19) → (26,24) — the predicate-proven CLEAN candidate computed with the row's ACTUAL 269.17° rotation (cells x25–29, y25–27; clear of Market Square, Temple, General Store, Bakery, and south of the main road). Rotation UNTOUCHED, story bindings intact, verified on disk; the whole doc re-checked CLEAN by the predicate. **rotation-proof's three inns: CLEAN — no migration needed** (the >1-hit picker fixture stands). Migrated through the running server's PUT lane (map PUTs write straight to disk), then disk-verified.

**Gate (frames 36–41b, reviewed):** 36 migrated board (Lion clear of the plaza); 37 red ghost over Market Square (`data-overlap="true"`, stroke #e05252); 38 refused placement + notice, building count unchanged; 39 red preview outline mid-drag (inspector open, selection lane live); 40 snap back to the stored transform + notice + outline gone; 41/41b the painted T-junction clean at full-board and crop. The gate's stub road (x30, y20–25) PERSISTS in the fixture — the proof board now carries a real T-junction for future gates.

**Battery green at record-write: lint zero warnings · 3,942 files / 37,054 tests · timers guard OK (53 sites)** — the predicted +1 file / +31 pins over the Phase-4 baseline, exact.

**Test surface added:** geometry 16 new pins (48 total: overlap predicate incl. rotation-created + area-row + same-id; merge order T/multi-stub/mutual/no-merge/empty; burial extend/start-end/inside-band/non-merger/one-cell), `useSettlementBuildingEditing.test.js` NEW (8: place refuse + clean, drag refuse + snap + clean, resize stick + once-per-gesture notice, rotate refuse, rename pass, pure-select untouched), render 4 new (54 total: ghost tint, place refuse + notice, clean place, drag red + snap back), server 3 new (38 total: create 400, PUT 400 + audit + byte-inert, touching-buildings 200).

**Observations (no action taken):**
- The complexity ceiling bit once: the building layer's map callback hit 16 after the preview outline went in — fixed by hoisting the outline to a layer sibling + extracting `rotationOf`. Any future per-building face addition should follow the same hoist.
- The gate's drag test initially compared the transform DURING the preview (the layer draws the previewed building at the preview anchor) — a test-math artifact, not a product bug; the pin now captures the stored transform before the press.

**Uncommitted surface (commit ruling pending):** `.opencode/plans/settlement-maps.md`, `src/config/settlementConfig.js`, `src/services/maps/settlementGeometry.js` (+test), `src/components/settlement-map/SettlementRoadLayer.jsx`, `SettlementBuildingLayer.jsx`, `SettlementMap.jsx` (+render test), `hooks/useSettlementBuildingEditing.js` (+NEW test), `hooks/useSettlementWeave.js`, `server/routes/maps.js` (+settlement-lane test). (`public/campaigns/**` is untracked runtime data — the migration rides the disk, not the commit.)

**Next: Phase 5 — the 3D scene per §4 (the §9.14 name correction applied above and in §9.13's tail): `Settlement3D/` wiring — 2D⇄3D toggle, extruded road ribbons, archetype GLB buildings, token discs; gate = the toggle over a populated town. Phase 6 = generator (inherits both laws of this pass), Phase 7 = QA/discoverability matrix.**

### 9.16 Pre-Phase-5 anchor (2026-12-16 — post-compact entry point)

**State at entry:** the authoring-polish pass (§9.15) is COMPLETE and gate-reviewed (frames 36–41b); the tree carries 13 uncommitted files awaiting the owner's commit ruling (asked at the end of the §9.15 turn — if the ruling landed before the compact, the commit may already exist: check `git log --oneline -3`). The full battery (`npm run lint` + `npm run test:run` + `node .opencode/plans/no-timers-guard.mjs`) was launched in the background at record-write time (shell `sh_280ade1b0001ZBLDU3ExXOHhqw`); expected green: lint zero warnings, **3,942 files / 37,054 tests** (baseline 3,941/37,023 + 1 new file + 31 pins: geometry 16, hook file 8, render 4, server 3), timers guard OK. The battery landed green AFTER the record was written — the numbers are folded into §9.15; nothing left to re-run.

**Then:** the commit ruling per the owner's answer; then **Phase 5 per §4 — read the §4 Phase 5 list FIRST** (the 3D scene: `Settlement3D/` wiring — the 2D⇄3D toggle, extruded road ribbons, archetype GLB buildings from the Phase 1 assets, token discs; gate = the toggle over a populated town + 3D gallery frames, ruling 11). The §9.14 correction fixed the phase names everywhere (Phase 5 = 3D scene, Phase 6 = generator, Phase 7 = QA matrix); the generator inherits BOTH §9.15 laws from day one.

**Gotchas added this pass:**
- The complexity ceiling: per-building face/outline additions to `SettlementBuildingLayer`'s map callback hit 16 — hoist new sibling faces OUT of the callback and extract row-shape helpers (`rotationOf` is the pattern).
- Real-mouse gate idiom (jsdom's `stubBoardPointer` is for unit tests only): `svg.createSVGPoint()` + `getScreenCTM().matrixTransform` converts cell coords → viewport coords; real `mouse.down/move/up` drives the building-drag and road-paint lanes honestly (the svg's pointer capture keeps tracking mid-drag).
- The building layer draws the previewed building AT the preview anchor — a test capturing a "before" transform mid-drag captures the preview, not the stored position; capture before the press.
- Palette rows TOGGLE: clicking the armed row disarms it — the way out of an armed placement lane before testing building presses (`handleBuildingPress` ignores presses while `armedType` is set).
- `public/campaigns/**` is untracked runtime data — fixture migrations ride the disk, never the commit.
- The main road's centerline JOGS (35 cells for 33 columns): other roads' starts were ALREADY merges into it, so §9.15's laws repaired those pre-existing junctions too — expect unrelated roads to reorder in `roadMergeOrder` output; that is the law working, not drift.

**Open owner items (unchanged):** the capped-fan ruling (§9.11 — 4+ tokens in one cell overlap at the -20 step; fixing means changing the INDOOR fan law); the polish-pass commit ruling (this anchor).

### 9.17 Phase 5 record — the 3D scene (Settlement3D), 2026-12-16

**COMPLETE, gate-reviewed (frames 42–44, ruling 11).** The scene wiring phase: assets already existed from Phase 1 (ruling 12's per-type GLBs); this phase is the `Settlement3D/` lane + the 2D⇄3D stage swap.

**Architecture (the HexMap3D twin, verbatim lifecycle):**
- `Settlement3D/settlement3dScene.js` — `Settlement3DScene` class: init → buildMap → patch lanes → dispose, the Map3DScene/Hex3DScene contract (boolean buildMap generation guard, `_framed` one-frame-per-board, dev census handle `globalThis.__settlement3d` mounted after the first `true`).
- `Settlement3D/Settlement3D.jsx` — the HexMap3D.jsx wrapper twin: structural build effect (gridSize/roads/buildings/isLocalhost), the TOKEN PATCH effect (`updateTokens` — SSE token ticks never tear down or re-frame the town), setToggles (Labels), useHeldKeys camera, per-origin census line, camera-hint row.
- `Settlement3D/settlement3dCensus.js` — the map3dCensus law: per-origin counts (players never count a hidden building/placedItem row; GM keeps full doc counts), `CREATURE_ITEM_TYPES` filter, honest empty face.
- `Settlement3D/Settlement3D.css` — the hex3d-* chrome idiom under `settlement3d-*` names (the "diorama mounts inside the board's scoped chrome" lesson applied up front, light theme included).
- Wiring: `SettlementMap` owns `viewMode` (per-client useState — the lane-matrix law, no server lane) and swaps through a hoisted `SettlementStage` (the HexMapStage precedent — the branch never inflates the board's complexity). `SettlementMapToolbar` gains the 3D button (every origin — "Read-only view, players included", the hex toolbar's comment). Subscriber + MapSaveStatus stay OUTSIDE the stage (SSE keeps flowing in 3D).

**World laws (all test-pinned in `settlement3dScene.test.js`, real three.js headless):**
- **Scale: 1 cell = 1 world unit.** The art is authored at exactly that scale (MEMBERS w/h in cells), so ruling 12 holds with NO stretching and NO tint lane — the building IS its GLB.
- **Orientation: `rotation.y = π − r`** (`buildingRotationY`, pure + pinned). Derivation: art door on Blender +Y (set_builders.py), glTF export maps Blender +Y → glTF −Z; the 2D law is 0° = door south (+y screen-down = +z world), positive toward west. Live-proved in frame 43: the Bakery's front porch band (rotation 3.97°) faces the main road exactly as the 2D sprite does.
- **Roads: flat ribbons from the SAME geometry laws** — `roadMergeOrder` becomes the paint order, `roadRenderPoints` the tip burial; in 3D paint order = a per-road Y lift (0.02 + 0.005·index), so a through road's surface always covers the merger's end. `ribbonVertexXZ` pure + pinned. One-cell roads stay point roads (no invented geometry).
- **Tokens: patch lane, 2D mirror.** Cylinder+ring+label at TOKEN_SCALE (r 0.3, h 0.72), the CSS disc palette (player/npc/monster), the stack fan converted px→units (÷SETTLEMENT_CELL_SIZE — pinned against the real `buildTokenStackOffsets` entries), the buried 0.55 fade, the hidden law (players cull, GM dims at HIDDEN_MARKER_OPACITY + no label), monsters paint before npcs, `itemAvatarUrl` mirrors the 2D art precedence (imagePath → bestiary cache → plain disc). TWO generation counters (buildGen/tokenGen) so an SSE tick can never cancel an in-flight building placement.
- **Buildings: per-row GLB clone** (module-level template cache, the POI_MODEL_CACHE idiom; cache-owned geometry flagged), placed at the footprint CENTER (x+w/2, y+h/2) — the row's own w/h, so a resized row still seats its GLB correctly. Hidden law both faces. GLB load failure → honest footprint placeholder box in the type roof tint + console.error (never silent, census-identical — the map3dScene fallback precedent).
- Areas (market_square/cemetery) ride the same GLB lane — their GLBs ARE the ground treatment (ruling 12 supersedes the old "area quads" line).

**Refactors (reuse, no duplication):** `computePlayerAvatars` extracted from Map3D.jsx to `services/maps/playerAvatars.js` (+ new test) — both 3D wrappers now ride one source; `labelHeightForSpan`/`labelSpriteLayout` imported from hex3dScene (the exported-pure-for-reuse contract working as designed).

**Observed (no action taken):**
- **Row-vs-type footprint divergence:** the fixture's Gilded Lion row is 3×5 while the Inn GLB is authored 4×3 — ruling 12's exact wording ("loads `<typeId>.glb` at the type's EXACT footprint — no length-axis stretching") means 3D shows the untuned GLB while 2D stretches the sprite to the resized row. Identifiable in both views (the exit law holds); a resize-aware 3D fit would be a NEW ruling, not a Phase 5 bug.
- Label collisions in dense cells (AasimarTest token label over the Bakery label in frame 42) — 3D sprites have no halo layout; 2D has the same class of overlap at close cells.
- The gallery gate's first run read a STALE census (board auto-restored to authoring-proof; the old `__settlement3d` handle survived the poll) — the gate script now force-navigates + drops the stale handle; a PRODUCT non-issue (the handle is dev-only), recorded because the poll-then-assert idiom needs the drop.

**Gate (frames 42–44, reviewed):** 42 default orbit over the populated town (5 bespoke GLBs, plaza with stalls/fountain/trees, dirt+cobble ribbons, token discs + Guard Captain portrait, counts line, full chrome); 43 top-down — cell-for-cell layout match with the 2D board + the orientation proof above + the T-junction clean under the main road; 44 the all-types gallery top-down (23/23 census, every type identifiable — arcane tower, mill fan, blacksmith forge glow, cemetery grounds, custom shell). **Zero console errors across all three frames.** The `3d-gallery` fixture (23 types, API-created, test-campaign) PERSISTS for Phase 7's re-captures.

**Battery green:** lint zero warnings · 3,945 files / 37,087 tests (baseline +3 files / +33 pins, exact) · timers guard OK (53 sites).

**Test surface added:** scene 16 pins (pure laws: orientation/ribbon/art-precedence; headless build: census, placement center+rotation, hidden law both faces, label-above-roof, placeholder lane, merger-under-main Y lift, ribbon vertex count; patch lane: counts, hidden tokens, fan mirror, replace-without-rebuild, toggles, dispose idempotence), census 7, sprites +2 (model href per-type + custom fallback), render +4 (button+swap, exit restore, visitor button, no-doc-write), playerAvatars 4.

**Next: Phase 6 — the generator per §4 (inherits BOTH §9.15 laws from day one), then Phase 7 — the QA/discoverability matrix.**

### 9.18 Phase 6 record — the generator, 2026-12-16

**COMPLETE, gate-reviewed (frames 45–47 + 46b, ruling 11).** The seeded, deterministic town generator + its three UI doors + the regenerate lane.

**Naming deviation (recorded):** the plan's `settlementGenerator.js` name is TAKEN — `services/campaign/settlementGenerator.js` already owns the PLANNER's record generator (settlement names/NPCs/shops/rumors). The map generator ships as **`services/maps/settlementMapGenerator.js`** — one concept per module, next to the geometry/authoring seams it consumes.

**Generator (`generateSettlementMap` / `generateSettlementMapSync`):**
- **Determinism law (the adjacentDungeonGenerator precedent):** every draw rides `mulberry32(effectiveSeed)` + the seeded Fisher-Yates; an absent seed resolves ONCE to a random draw and is reported back as `result.seed` (the hexTerrainGenerator law); ids ride INJECTABLE factories so the byte-identical-seed pin covers the full stream. Sync core + async wrapper split: the regenerate lane dispatches generators SYNCHRONOUSLY, the create modal may fetch — the sync core REQUIRES injected shop-names (clear throw, never a silent fetch).
- **Seams:** `walkSpine` (edge-to-edge momentum walk with perpendicular jogs — the fixture main road's shape), `walkBranch` (starts ON a spine cell, perpendicular with cross-jogs, dead-ends; a one-cell collapse returns null — the one-cell law), `buildRoadNetwork` (spine = width 2 cobble, 1–3 dirt alleys), `placeMarketSquare` (exactly one, center-most spine cell, first clean side), `makeNameChooser` (per-type pools shuffled once, consumed without replacement, blanks filtered, exhaustion → registry name), `placeTownBuildings` (stride/skip/cap/type-pool per class), `tryPlace` (anchor hint = plot center − half the DEFAULT footprint → `createBuildingRow` re-faces → `findBuildingOverlap` verdicts the FINAL row).
- **The §9.15 laws inherited through the SAME seams:** alleys start on the spine ⇒ every one is a merger ⇒ `roadMergeOrder` paints them under the main road from the first render (frame 46/46b show clean T-junctions in 2D AND 3D); every candidate passes the overlap predicate ⇒ disjoint cells by construction (13 pins scan five seeds × city density for collisions).
- **Ruling 12 honored:** default footprints only — the generator never resizes, so 2D sprites and 3D GLBs stay aligned (no row-vs-type divergence by construction).
- **thieves_hideout ships `visible: false`** — the registry's own description ("ships hidden until the GM reveals it") made into generator output; metropolis is the only class whose pool carries it.
- **Size classes:** `SETTLEMENT_SIZE_CLASSES` (village/town/city/metropolis) added to `settlementConfig.js` — ONE vocabulary shared by the planner's size field, the modal's select, and the profiles; `Settlements.jsx`'s SIZE_OPTIONS now derives from it (icons stay local). Profiles: stride/skip/cap/type-pool per class; the metropolis pool is the only one with guildhall/noble_estate/thieves_hideout.
- **THE STARVATION BUG the gate caught:** `refaceBuilding` snaps EVERY building to the nearest road at the setback — so same-side plots closer than a footprint's frontage self-collide and the overlap law refuses them. The first gate run placed 12/19 metropolis buildings (stride 2). Fix: class strides tuned to frontage (village 6 / town 5 / city 4 / metropolis 4) + a starvation pin (seed 777 @ 80-grid ≥ 14). Re-run: 18/20. The refusal law was RIGHT; the density was starving.

**UI doors:**
- `GenerateSettlementMapModal` (maps-manager) — the third generate TWIN: name/seed/grid validation (`parseGridInput` 20–120, `parseSeedInput`, inline block banners), the shared `useModalDismiss` lane, `gen-modal-*` shared child styling, `SEED_INPUT_PLACEHOLDER` — plus the settlement knobs (size class + recommended-board hints, board scale, GM-only 1:1 settlement dropdown). The generate button folds `roads/buildings/seed/generationOpts` into the SAME settlement create POST the empty-map form uses — the server's create gate (row shapes + overlap backstop) validates the generated doc like any other.
- `MapsManager`: `GENERATE_BUTTONS.settlement` + `generateModalOpeners.settlement` + the modal behind a hoisted `SettlementGenModalDock` (the complexity-ceiling hoist — the file's precedent).
- **The Settlements deep-link landing MIGRATED (no-legacy):** the create intent now opens the GENERATOR modal pre-filled (settlementId + the record's size class — the plan's pre-fill contract; the size class is a generator knob, so the generator is the landing). The old arm-the-create-form behavior is gone; `MapsManager.settlement-intent.test.jsx` migrated with it. `useSettlementMapNavigation.handleCreateSettlementMap(settlementName, sizeClass)`; `Settlements.jsx` passes `settlement.size`.
- **Parity extended to the TRIPLET:** `generateModalParity.test.js` now pins the settlement twin (root identifier, shared CSS import, shared tokens, seed placeholder, no shared-token redefinition). The modal's selects carry a dedicated `settlement-gen-select` class — a selector reaching INTO a shared token reads as a redefinition to the parity guard.

**Regenerate lane (`regenerateMap.js`):** `settlement` mode registered — `LAYOUT_FIELDS_BY_MODE.settlement = ['roads', 'buildings']` (players[]/placedItems[] ride the town untouched — the generator authors no tokens; settlementId/feetPerCell/description are identity), `MODE_LABELS.settlement`, `MODE_DISPLAY_KEYS.settlement = ['sizeClass']` + the `Size: …` fragment. `regenerateMapDocument` primes the shop-names cache before the sync dispatch. The stamped settlement doc's row Regenerate control now WORKS instead of throwing.

**Gate (frames 45–47 + 46b, reviewed):** 45 the filled modal (size-class hints, board-scale + feet hint, GM dropdown, focused seed); 46 the generated village (seed 12345, 40-grid: cobbled spine, 3 alleys merged under it, pool-named road-facing buildings, plaza near center); 46b the SAME village in 3D top-down — census matches the 2D board exactly (7 buildings · 4 roads), alleys merge under the spine in 3D too; 47 the generated metropolis (seed 777, 80-grid: 18 buildings dense along the spine, full pool). **Zero console errors.** The `Generated Village` / `Generated Metropolis` fixtures PERSIST in test-campaign for Phase 7's matrix (frames 02–03 want exactly these samples).

**Test surface added:** generator 13 (determinism ×3 + effective seed + unknown-class throw; overlap scan ×5 seeds; merger-under-spine; board/shape domain; starvation pin; village pool law; hidden-hideout scan; plaza uniqueness+center; name uniqueness + blank-pool fallback), modal 8 (create-body contract, seed 0 fidelity, selects steer, grid banner, seed block+recover, link stamp, visitor face, intent pre-fill), regenerate +2 (settlement replace/keep + priming; Size fragment), intent test migrated (3 pins, new landing), settlement-create test migrated (generator button + modal door), openmap test migrated (size class rides the intent), parity extended to the triplet.

**Observations (no action taken):**
- **`getByRole('radio', …)` finds nothing in the LIVE browser** (Chromium's a11y tree) where jsdom passes — the gate clicks the label instead (`.map-type-option:has-text("Settlement")`). The radios are native visible inputs inside labels; why the a11y tree drops them is unexplained — Phase 7 should verify the map-type radios' accessible names for real screen readers.
- **Single-spine design:** the plan's contract is one crossing spine + 1–3 alleys; the metropolis therefore reads as a dense STREET town with board margin east. A branching spine network would be a generator-v2 idea — NOT in the contract, recorded so nobody mistakes the margin for a bug.
- The first gate run's 30s timeout on the radio locator cost one debug cycle — the label-click idiom is now the gate's standing law for these radios.

**Full battery (2026-12-16, GREEN):** lint zero warnings · **3,947 test files / 37,113 tests passed** (= Phase-5 baseline 3,945/37,087 + 2 new test files + 26 pins, exactly as predicted) · timers guard OK (53 sites).

**Next: Phase 7 — the QA/discoverability matrix per §4 (re-capture the drifted frames, the 23-type contact sheets, phone/visitor/light-theme faces; the generated samples + `3d-gallery` fixture are already on disk for it).**

### 9.19 Pre-Phase-7 anchor (2026-12-16 — post-compact entry point)

**State at entry:** Phase 6 (the generator) is COMPLETE and gate-reviewed (frames 45–47 + 46b, §9.18); the surface is UNCOMMITTED (10 modified + 5 new files — see §9.18) awaiting the owner's commit ruling. The full battery (`npm run lint` + `npm run test:run` + `node .opencode/plans/no-timers-guard.mjs`) was launched in the background at record-write time (shell `sh_280d44de0002yi3QzTijU0d3p5`); expected green: lint zero warnings, **3,947 files / 37,113 tests** (Phase-5 baseline 3,945/37,087 + 2 new test files + 26 pins: generator 13, modal 8, regenerate 2, parity +3 from the triplet extension; migrated intent/create/openmap pins are count-neutral), timers guard OK. If the notification was lost across the compact, re-run the three commands (bounded, ~3–4 min), fold the numbers into §9.18, and ask the commit ruling.

**Then:** the commit ruling; then **Phase 7 per §4 — read the §4 Phase 7 list FIRST** (the QA/discoverability matrix: the Playwright visual-frames table, re-capturing drifted frames, the all-types 2D contact sheet + 3D gallery, phone/visitor/light-theme faces, discoverability wiring). The gate fixtures for it are ALREADY ON DISK in test-campaign: `Generated Village` (seed 12345, 40-grid), `Generated Metropolis` (seed 777, 80-grid), `3d-gallery` (23 types, 56-grid), plus the standing proof boards (`authoring-proof` active settlement, `rotation-proof`, `poi-showcase`).

**Gate-script idiom (Phase 5/6 standing laws — reuse, don't rediscover):**
- Throwaway `.opencode/gate-phaseN-*.mjs` scripts using `import { chromium } from '@playwright/test'` (chromium_headless_shell-1255 is installed and matches the repo's playwright 1.65.2); delete the script after the gate.
- The MapsManager map-type radios: **`getByRole('radio')` finds NOTHING in the live browser** (Chromium a11y tree) — click the label instead: `.map-type-option:has-text("Settlement")`. (jsdom passes where Chromium does not; Phase 7 owes an a11y-name verification.)
- Board auto-restores to the ACTIVE map on load — force-navigate through the Maps list for any other board, and `delete globalThis.__settlement3d` before polling the census (a stale handle from the previous mount reads as a false success).
- Idempotent gates: `DELETE` the gate's own fixture slugs first (`/api/campaigns/test-campaign/maps/<slug>`, localhost = GM) so a re-run never 400s on "already exists".
- Real-mouse cell math (2D board): `svg.createSVGPoint()` + `getScreenCTM().matrixTransform`; palette rows TOGGLE to disarm.

**Environment:** dev stack runs in background shell `sh_280c4d5ff001bv4PY2RlB9T6QN` (`npm run dev`, 4h bound — if it died, relaunch with a bounded background timeout and health-poll `:5173` + `:80`). LAN visitor origin `192.168.0.224:5173`. test-campaign lockdown stands: it is the ONLY campaign any agent touches.

**Open owner items (unchanged):** the capped-fan ruling (§9.11 — 4+ tokens in one cell overlap at the -20 step; fixing means changing the INDOOR fan law); the Phase-6 commit ruling (this anchor); the map-type radio a11y observation (Phase 7 verifies); the single-spine generator-v2 idea (recorded in §9.18, NOT in the contract).

### 9.20 Door-art fix pass (owner report 2026-12-16), 2026-12-16

**Owner saw two defects live in the 3D scene:** (1) "a black wall on the front of every 3D building where the door would be"; (2) "some of those doors are not even on the wall of the building but rather the edge of the 3D object which may be the outer porch or other outside item." Both confirmed from the GLB geometry itself — and both were invisible to the Phase 5 gate by construction: the all-types gallery was TOP-DOWN (doors face away from the camera) and the orbit frames were town-scale (the door panel is 0.9×0.9 at ground level).

**Root cause 1 — material:** every GLB's `door` mesh rode `st_trim` (baseColor 0.05, 0.04, 0.03 — near-black; 21 of 23 types), and the cemetery's `crypt_door` rode `st_dark` (0.03, 0.02, 0.02 — blacker). `st_trim` is a legitimate dark accent elsewhere (ridge caps, barrel rims, canopy posts); the door was the one large PANEL wearing it.

**Root cause 2 — placement:** 17 of the 21 door nodes stood at the OUTER EDGE of their porch/yard slab — 0.58–1.14 units in front of the wall face (inn: door z −1.53…−1.43 vs wall front −0.85) — reading as a slab at the object's edge under the canopy posts. FOUR models already embed the door in the wall face and are the layout law: mill (door straddles −1.2), noble_estate (straddles −0.85, canopy over it — the correct porch-over-entrance layout), arcane_shop (straddles the tower face −1.15), cemetery crypt (straddles +1.25). `market_square` and `stables` ship no door mesh at all.

**Fix — two idempotent surgical GLB JSON-chunk patches (kept at `.opencode/fix-door-material.mjs` + `.opencode/fix-door-placement.mjs`; there is NO .blend source — the GLBs ARE the art source, committed in Phase 1 `695ccd17b`):**
- `fix-door-material`: adds ONE warm-wood material `st_door` (baseColor 0.42, 0.26, 0.14, roughness 0.75) and re-points ONLY the `door`/`crypt_door` primitives from st_trim/st_dark at it. Geometry, UVs, every other material and the BIN chunk stay byte-identical.
- `fix-door-placement`: translates the 17 off-wall door nodes (all identity-transformed, geometry baked) by the per-model delta = wallFrontZ − doorCenterZ (0.63 for most, 0.58 blacksmith, 1.14 temple) so the door center lands ON the wall face — half-embedded, matching the four law models. The container is rebuilt with the glTF padding law (JSON chunk space-padded to 4 bytes); the BIN chunk rides byte-identical.

**Verification:** per-file world-space bbox dump — all 21 door centers on their wall face (the four untouched straddle within 0.03); live orbit gate **frames 48/48b** reviewed: warm-brown doors sitting on the walls under the canopies, no slabs, zero console errors. 2D sprites untouched (GLB-only fix).

**Full battery (2026-12-16, GREEN):** lint zero warnings (after deleting the throwaway gate script — its `page.evaluate` callbacks tripped `no-undef` on `document`, the `.mjs` globals block has no DOM identifiers) · **3,947 test files / 37,113 tests passed** (unchanged — GLB binaries no test reads) · timers guard OK (53 sites).

**Lesson for the art gate:** an all-types gallery must include a STREET-LEVEL orbit frame per archetype row, not only top-down — a ground-level defect is invisible from above. Phase 7's matrix re-captures carry this.

### 9.21 Phase 7 record — the QA/discoverability matrix, 2026-12-16

**COMPLETE — 18 new gate frames (`p7-*`), all reviewed frame-by-frame (ruling 11), zero console errors across three gate runs + one follow-up run.** Matrix slots 02/03 cite the current Phase-6 samples (46/47), 06 the Phase-1 contact sheets, 07 the Phase-5 gallery (44) plus the NEW street-level frame `p7-07b` (the §9.20 lesson: a ground-level defect is invisible top-down), 04 the polish-pass junction crops (41/41b) + `p7-05` (0/32/90 rotations on Rotation Proof), 12/13/14 the Phase-4 outdoor/indoor-side frames (their chrome never changed) with the entered-settlement visual state represented by the current-chrome p7 board faces.

**New frames:** 01 empty board (API-created fixture, captured, deleted); 09a/09b hidden hideout ZOOMED on cell (1,10) both faces — GM dimmed sprite, visitor empty ground at the identical zoom; 10 stack fan (four tokens one cell); 11 two-device SSE pair; 18 light theme; 19/20 phone 390×844 2D/3D; 21 visitor read-only face; 22 palette open; 23 ruler with feet readout; 24 create face; 15 popover; 17 Part-of chip; 07b street-level gallery.

**Laws and faces the gate proved live (some twice, because pixels lied):**
- **The two-device law is proved from the DOCUMENT, not pixels:** the visitor's drag wrote `AasimarTest@25,20` into the shared doc while the other three rows stayed put; the GM board converged to the same cells. The first drag attempt was a NO-OP and the full-board screenshot looked "moved" — the own-token law (`pressAllowed`: a visitor drags only the token named as their active character) plus a fan-occluded grab point made it silent. Gate idiom: isolate the target token, target it by `data-token-id`, prove with a GET.
- **Visitor nav faces:** the visitor's view label is "Map" (singular); a visitor reload restores the LAST view (Characters), not the map; and the visitor's Map view IS the active board (no manager list) — the only way to show a visitor a non-active board is GM `activate` + visitor reload. All three cost a gate cycle each.
- **Map-type radios a11y FIXED (Phase 6 debt):** `display: none` excluded them from Chromium's a11y tree — keyboard/screen-reader users had no lane to the type choice. Now sr-only-idiom hidden (focusable, in-tree) + a `:has(input:focus-visible)` ring on the pill; live probe: `getByRole('radio')` finds 3 named radios. The label-click gate idiom still works and stays harmless.
- **Teardown discipline held:** every gate restored `players: []`, re-activated `authoring-proof`, and deleted its own fixture; re-runs are idempotent (drop-first).

**OWNER DECISION ITEM — hidden-building label parity:** the 2D face pins "GM sees hidden buildings DIMMED WITH THE NAME" (SettlementMap.render.test.jsx:189–201, `getByText('Hidden Cellar')` at opacity 0.4) while the 3D face pins "GM dimmed, NO label" (settlement3dScene.test.js:161). Both faces are each unit-tested; frames 09a/09b prove the dim-vs-invisible half of the law on both faces. One of the two label halves has to yield — owner ruling picks the law; until then the divergence is recorded, not silently reconciled.

**Observations (no action):** phone-3D chrome is cramped — the counts line wraps to a vertical stack at 390px (honest but ugly; a phone-specific counts layout is a follow-up idea); light theme switches the chrome while the board's ground green is map art and stays theme-invariant by design; the single-spine generator's board margin remains the recorded generator-v2 idea (§9.18).

**Discoverability wiring SHIPPED:** AGENTS.md — two Map Lane Write Authority rows (settlement editor PUT = GM-only `settlementEditorDelta`; players[] all-tab lane with the own-token citation) + the Key Gotchas bullet (building occupancy is DERIVED geometry in `settlementGeometry.js`, never stored); `docs/app-exploration.md` — the SETTLEMENT-MAPS completion depth-seeds block (Coverage/Testids/Screenshot-matrix/Depth-seeds + the visitor-nav faces); `docs/test-setup-playbook.md` — §19 settlement rigs (road paint, generate-from-seed, place-ten-buildings frontage law, two-device doc-proof idiom, the GLB JSON-chunk art-patch recipe).

**Full battery:** pending at record-write time (numbers folded in when it lands).

### 9.22 Ruling 13 pass — names are signage, 2026-12-16

**Owner ruling 13 (verbatim in §2):** visible buildings show their names to players; players never click for GM-only details; (by implication, closing the §9.21 parity item) the hidden row's EXISTENCE is the secret, not its name.

**What the ruling found already-true (pinned, unchanged):**
- Labels ungated on both faces: the 2D building layer renders names for every origin; the 3D scene adds a label to every visible row regardless of origin (frame 09b's visitor metropolis carries labels).
- The player click lane is dead: `useSettlementBuildingEditing.handleBuildingPointerDown` returns early for non-GM — a visitor cannot select, so no popover/inspector/document change; pinned at SettlementMap.render.test "a visitor cannot select a building".
- Hidden rows cull for players on both faces (2D layer line 118; 3D `_placeBuilding` early return; pins on both suites).

**What the ruling CHANGED:** the 3D face's "GM dimmed, no label" half retired — `settlement3dScene._placeBuilding` now adds the label for the dimmed GM row (ruling-13 comment in place of the old "the name is the secret" comment); the 3D pin flipped to `labels === 1` with the ruling citation; the test header comment updated. One canonical hidden law now: **players cull the row; the GM sees it dimmed WITH its label — on both faces.**

**New pin:** SettlementMap.render.test "ruling 13 (2026-12-16): names are signage" — visitor face shows the visible building name AND a visitor pointer-down opens neither the popover nor the inspector.

**Verification:** the two touched suites green (75 tests); full battery GREEN (2026-12-16): lint zero warnings · **3,947 test files / 37,114 tests passed** (= Phase-7 baseline 37,113 + the ruling-13 signage pin) · timers guard OK (53 sites).

**Stray-button report (owner, 2026-12-16):** "buttons outside of the Maps.jsx window" in the owner's live Chrome — NOT reproducible in headless Chromium (manager + board sweeps clean), and gone for the owner after a Chrome reset; owner's follow-up attribution: "may have been a playwright thing". Either way: transient session artifact, no code defect, no action taken.
