// Settlement map rendering + authoring constants (owner rulings 2026-12-16,
// settlement-maps — the plan file retired to git history on code-complete).
//
// Settlement maps are the THIRD map type (doc `type: 'settlement'`): town-scale
// boards between the outdoor hex maps (6 mi/hex) and the indoor tactical maps
// (5 ft/square). Square grid (owner ruling), GM-authored roads + building POIs,
// per-player tokens on the all-tab players[] lane.
//
// Registry law: this is app config, NOT `public/data/**` rules content — the
// building vocabulary is app-defined (the POI_TYPES precedent in
// outdoorConfig.js), so the Data Authority law is not engaged.

// Board cell size in SVG pixels. Matches the indoor CELL_SIZE (mapConfig.js)
// so token art, zoom feel and label scale read identically across the two
// square-grid map types.
export const SETTLEMENT_CELL_SIZE = 40;

// ── Board scale law (owner ruling 2026-12-16) ─────────────────────────────
// Every settlement doc STORES its own `feetPerCell` — the exact precedent of
// the outdoor per-doc `miPerHex` (outdoorConfig.js): the boards differ, so a
// hamlet can run 5-ft precision and a metropolis 20-ft sprawl. The GM picks
// at creation; the create lane defaults to 10. NEVER derive a doc's scale
// from another field — read `feetPerCell`.
export const FEET_PER_CELL_OPTIONS = [5, 10, 15, 20];
export const DEFAULT_FEET_PER_CELL = 10;

// Square board: one scalar gridSize (rows === cols). Clamp law mirrors the
// outdoor 5..150 ceiling ruling: 20..120 cells — at the default 10 ft that is
// a 200 ft hamlet core up to a 1,200 ft city core.
export const SETTLEMENT_GRID_MIN = 20;
export const SETTLEMENT_GRID_MAX = 120;
export const DEFAULT_SETTLEMENT_GRID_SIZE = 60;

// ── Token law (owner ruling 2026-12-16) ───────────────────────────────────
// A settlement cell is bigger than a creature (default 10 ft vs a 5-ft
// Medium), so tokens render at 60% of the cell — the shared-square stacking
// fan (services/maps/tokenStackOffsets.js) stays unchanged on top.
export const TOKEN_SCALE = 0.6;

// ── Authoring tools (settlement-maps authoring pass) ──────────────────────
// The settlement board's tool enum — the outdoorConfig TOOL_* precedent. The
// building palette is NOT a tool: arming a palette type is a placement mode
// the select lane reads (armedType), so the tool count stays three.
export const TOOL_SELECT = 'select';
export const TOOL_ROAD = 'road';
export const TOOL_ERASE = 'erase';

// ── Road law (owner ruling 2026-12-16: painted strokes, smoothed) ─────────
// Roads store painted CELL runs raw (`cells: ['x,y', …]`) and render as
// Catmull-Rom-smoothed ribbons (services/maps/settlementGeometry.js owns the
// curve math). Width is in cells; surface is the render treatment. The enum
// carries a half-cell step: 1.5 is the generated main street's width (owner
// 2026-12-26 — wider than the 1-cell alleys, but the double-wide 2 read as a
// highway against the buildings).
export const ROAD_WIDTHS = [1, 1.5, 2];
export const DEFAULT_ROAD_WIDTH = 1;
export const ROAD_SURFACES = ['dirt', 'cobble'];
export const DEFAULT_ROAD_SURFACE = 'dirt';
export const ROAD_SURFACE_COLORS = {
  dirt: { fill: '#8a7355', edge: '#6e5a41' },
  cobble: { fill: '#8f8b83', edge: '#6f6b64' },
};

// Auto-facing setback: a faced building's front edge sits this many cells off
// the road edge (≈ half a cell at the default scale — the plan's "frontage"
// distance). Geometry consumes this; the slider override never does.
export const ROAD_SETBACK_CELLS = 0.5;

// Footprint sanity cap: a building row's w·h may
// not exceed this many cells — the server's buildings guard refuses above it
// (a 120×120 board's worth of "building" is a flatten bug, not architecture).
export const SETTLEMENT_MAX_BUILDING_CELLS = 400;

// The overlap law's refusal tint (owner ruling 2026-12-16, plan §9.14): the
// placement ghost and the drag preview both stroke this red while the armed /
// dragged footprint sits on another row's occupied cells — ONE color, two
// surfaces, so the refusal reads identically wherever it is warned.
export const BUILDING_OVERLAP_STROKE = '#e05252';

// Rotation convention (pinned by settlementGeometry.test.js): `rotation` is
// degrees, ANY angle (owner ruling: free-angle, auto-derived from the nearest
// road tangent, GM-overridable). 0° = the door faces grid SOUTH (+y, screen
// down); positive angles rotate the door normal toward WEST on screen (the
// standard y-down screen rotation). The door normal vector is
// (-sin r, cos r) — see settlementGeometry.js.
export const ROTATION_STEP_DEGREES = 45;

// ── Settlement size classes (settlement-maps Phase 6) ─────────────────────
// The ONE vocabulary shared by the Settlements planner's size field, the
// generator modal's size-class select, and the map generator's type-distribution
// profiles. The planner's display icons stay local to Settlements.jsx; the
// VALUES live here so a record's size always resolves a generator profile.
export const SETTLEMENT_SIZE_CLASSES = [
  { id: 'village', label: 'Village' },
  { id: 'town', label: 'Town' },
  { id: 'city', label: 'City' },
  { id: 'metropolis', label: 'Metropolis' },
];

// ── Building type registry (owner requirement list, 2026-12-16) ───────────
// The 21 requirement entries; the two double-named bullets (Bakery/Butcher,
// Warehouse/Granary) ship as separate ids sharing one archetype (plan §2.3 —
// zero art cost, more GM flexibility). `custom` is the flexibility mechanism:
// a generic shell the GM retypes via the context menu ("Change type…") to any
// registry entry — name/footprint/rotation persist across the retype.
//
// Fields: id, name (palette + default building name), archetype (the Blender
// mesh family, Phase 4), kind ('building' | 'area' — areas render as ground
// treatment + props, never a roofed footprint), defaultFootprint in CELLS,
// roof/wall tints (2D roof fill + 3D material tint), icon (Font Awesome
// palette/sign glyph), description (palette tooltip).
export const BUILDING_TYPES = [
  { id: 'inn', name: 'Inn / Tavern', archetype: 'tavern', kind: 'building', defaultFootprint: { w: 4, h: 3 }, roof: '#a8552e', wall: '#d9c4a3', icon: 'fa-solid fa-beer-mug-empty', description: 'Lodging, rumors, quest hooks' },
  { id: 'general_store', name: 'General Store', archetype: 'shop', kind: 'building', defaultFootprint: { w: 3, h: 2 }, roof: '#7a8b5c', wall: '#d6cbb0', icon: 'fa-solid fa-boxes-stacked', description: 'Basic adventuring gear and supplies' },
  { id: 'blacksmith', name: 'Blacksmith', archetype: 'workshop', kind: 'building', defaultFootprint: { w: 3, h: 3 }, roof: '#4a4e55', wall: '#b0a89a', icon: 'fa-solid fa-hammer', description: 'Weapons, armor, repairs' },
  { id: 'alchemist', name: 'Alchemist / Apothecary', archetype: 'cottage', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#5e7a6b', wall: '#cfc9b4', icon: 'fa-solid fa-flask', description: 'Potions, herbs, reagents' },
  { id: 'temple', name: 'Temple / Shrine', archetype: 'temple', kind: 'building', defaultFootprint: { w: 5, h: 4 }, roof: '#c9c2a9', wall: '#e4ddc8', icon: 'fa-solid fa-place-of-worship', description: 'Healing, blessings, religious services' },
  { id: 'market_square', name: 'Market Square', archetype: 'plaza', kind: 'area', defaultFootprint: { w: 6, h: 6 }, roof: '#b9a87e', wall: '#b9a87e', icon: 'fa-solid fa-store', description: 'Stalls, traveling merchants, announcements' },
  { id: 'town_hall', name: "Town Hall / Mayor's Manor", archetype: 'hall', kind: 'building', defaultFootprint: { w: 4, h: 4 }, roof: '#8a6b4f', wall: '#d8c8ab', icon: 'fa-solid fa-landmark', description: 'Government, records, taxes' },
  { id: 'barracks', name: 'Guard Barracks / Watchtower', archetype: 'barracks', kind: 'building', defaultFootprint: { w: 4, h: 3 }, roof: '#5c6b7a', wall: '#b9bec4', icon: 'fa-solid fa-shield-halved', description: 'Law enforcement and defense' },
  { id: 'jail', name: 'Jail / Stockade', archetype: 'jail', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#555962', wall: '#9a9da3', icon: 'fa-solid fa-lock', description: 'Holding cells for the rowdy and the framed' },
  { id: 'stables', name: 'Stables', archetype: 'stable', kind: 'building', defaultFootprint: { w: 5, h: 3 }, roof: '#8b7355', wall: '#cbb894', icon: 'fa-solid fa-horse', description: 'Mounts, carts, and travel services' },
  { id: 'arcane_shop', name: "Arcane Shop / Wizard's Tower", archetype: 'tower', kind: 'building', defaultFootprint: { w: 2, h: 3 }, roof: '#6b5e8b', wall: '#c4bcd4', icon: 'fa-solid fa-hat-wizard', description: 'Magic items, scrolls, identification, spellcasting services' },
  { id: 'healer', name: "Healer's House / Clinic", archetype: 'cottage', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#b08d57', wall: '#e0d4b8', icon: 'fa-solid fa-kit-medical', description: 'Mundane medicine' },
  { id: 'bakery', name: 'Bakery', archetype: 'shop', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#c08a4e', wall: '#e3d2b4', icon: 'fa-solid fa-bread-slice', description: 'Daily bread and pastries' },
  { id: 'butcher', name: 'Butcher', archetype: 'shop', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#9e5c4e', wall: '#d8c0b0', icon: 'fa-solid fa-drumstick-bite', description: 'Daily meat supply' },
  { id: 'tailor', name: 'Tailor / Leatherworker', archetype: 'shop', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#6e7f9e', wall: '#ccd2dc', icon: 'fa-solid fa-shirt', description: 'Clothing, boots, cloaks, saddles' },
  { id: 'mill', name: 'Mill', archetype: 'mill', kind: 'building', defaultFootprint: { w: 3, h: 3 }, roof: '#a0937b', wall: '#d4c9b2', icon: 'fa-solid fa-fan', description: 'Grain — plus a classic spot for sabotage or secrets' },
  { id: 'warehouse', name: 'Warehouse', archetype: 'warehouse', kind: 'building', defaultFootprint: { w: 5, h: 4 }, roof: '#7d7461', wall: '#c2b9a5', icon: 'fa-solid fa-warehouse', description: 'Storage and trade goods' },
  { id: 'granary', name: 'Granary', archetype: 'warehouse', kind: 'building', defaultFootprint: { w: 3, h: 3 }, roof: '#b39b62', wall: '#dccfa8', icon: 'fa-solid fa-wheat-awn', description: 'Grain storage for the trade season' },
  { id: 'guildhall', name: 'Guildhall', archetype: 'hall', kind: 'building', defaultFootprint: { w: 4, h: 4 }, roof: '#8b5e5e', wall: '#d4b8b0', icon: 'fa-solid fa-handshake', description: 'Merchants, crafters, or adventurers' },
  { id: 'cemetery', name: 'Cemetery / Crypt', archetype: 'graveyard', kind: 'area', defaultFootprint: { w: 5, h: 5 }, roof: '#6e7a6e', wall: '#6e7a6e', icon: 'fa-solid fa-cross', description: 'Burials, undead hooks, a creepy groundskeeper' },
  { id: 'noble_estate', name: 'Noble Estate', archetype: 'manor', kind: 'building', defaultFootprint: { w: 5, h: 4 }, roof: '#8f7b4f', wall: '#ddd0ae', icon: 'fa-solid fa-crown', description: 'The local lord, politics, intrigue' },
  { id: 'thieves_hideout', name: "Thieves' Hideout", archetype: 'shop', kind: 'building', defaultFootprint: { w: 2, h: 2 }, roof: '#5a544e', wall: '#a39c92', icon: 'fa-solid fa-mask', description: 'Hidden behind a legitimate front — ships hidden until the GM reveals it' },
  // 2026-12-27 POI expansion batch (owner-approved): each new entry is a
  // bespoke Blender archetype with its own mesh family + per-type GLB/sprite
  // (settlementSprites census pins registry ↔ disk). Inserted above `custom`
  // so the flexibility shell stays last.
  { id: 'arena', name: 'Arena / Fighting Pits', archetype: 'arena', kind: 'area', defaultFootprint: { w: 6, h: 6 }, roof: '#b99a63', wall: '#b99a63', icon: 'fa-solid fa-hand-fist', description: 'Betting bouts, champion trials, crowd politics' },
  { id: 'bank', name: 'Bank / Vault', archetype: 'bank', kind: 'building', defaultFootprint: { w: 3, h: 3 }, roof: '#4e5a66', wall: '#c9ccd1', icon: 'fa-solid fa-vault', description: 'Gems and jewelry for gold, loans, safekeeping' },
  { id: 'fountain', name: 'Fountain', archetype: 'fountain', kind: 'area', defaultFootprint: { w: 3, h: 3 }, roof: '#7f8fa0', wall: '#7f8fa0', icon: 'fa-solid fa-water', description: 'Town-square gathering point, wishes, idle rumors' },
  { id: 'library', name: 'Library / Scriptorium', archetype: 'library', kind: 'building', defaultFootprint: { w: 4, h: 3 }, roof: '#6b4f3a', wall: '#d8cbb0', icon: 'fa-solid fa-book', description: 'Research, lore, scribes, spell-copying' },
  { id: 'seat_of_power', name: 'Seat of Power', archetype: 'seat_of_power', kind: 'building', defaultFootprint: { w: 4, h: 4 }, roof: '#4a3a6a', wall: '#b8aed0', icon: 'fa-solid fa-chess-king', description: 'Faction headquarters, arcane authority, intrigue' },
  { id: 'well', name: 'Well', archetype: 'well', kind: 'area', defaultFootprint: { w: 2, h: 2 }, roof: '#7a5c3e', wall: '#8a8378', icon: 'fa-solid fa-droplet', description: 'Village water, wishes, hidden depths' },
  { id: 'custom', name: 'Custom Building', archetype: 'generic', kind: 'building', defaultFootprint: { w: 3, h: 3 }, roof: '#8c8577', wall: '#c9c2b4', icon: 'fa-solid fa-building', description: 'Generic shell — change its type to any building kind' },
];

// Registry lookup (the targetEffects-registry law: look the definition up
// before consuming a row — a dangling type id resolves to null, never a
// crash). Unknown ids render the generic shell face.
export const getBuildingTypeDef = (typeId) =>
  BUILDING_TYPES.find((t) => t.id === typeId) || null;

export const BUILDING_TYPE_IDS = BUILDING_TYPES.map((t) => t.id);

// The generic-shell fallback for unknown/absent types (render law — mirrors
// poiSprites' unknown-id fallback, never a crash).
export const GENERIC_BUILDING_APPEARANCE = {
  archetype: 'generic',
  roof: '#8c8577',
  wall: '#c9c2b4',
  icon: 'fa-solid fa-building',
};
