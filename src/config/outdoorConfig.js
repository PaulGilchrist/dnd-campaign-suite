// Hex map rendering constants
export const HEX_SIZE = 30; // radius of each hex in SVG pixels
export const DEFAULT_GRID_SIZE = 30; // default grid is 26×30 hexes (cols × rows)

// Board scale law (2026-12-08 miPerHex canonical-shape change): every outdoor
// map doc STORES its own `miPerHex` — the map miles one hex spans — because the
// boards differ (carved Faerûn sections + ordinary maps are 6; the whole-plate
// faerun-overview is 24). This constant is the create-lane default the server
// stamps on ordinary outdoor creates and the client stamps on fresh boards;
// world-map docs carry their published scale instead (sections doc / overview
// master). NEVER derive a doc's scale from another field — read `miPerHex`.
export const DEFAULT_MI_PER_HEX = 6;

// Square-board column law (owner ruling 2026-12-08, plan
// .opencode/plans/hex-offset-rectangular-map.md §5=C): pointy-top hex columns
// sit √3·size apart and rows 1.5·size apart, so a SQUARE rendered board needs
// cols = rows × √3/2 (rows ≈ 1.155 × cols) — the inverse of the old 2:1
// parallelogram invariant. NEW generated + newly carved maps derive their
// column count from gridSize through this law; documents carry the result as
// their stored `hexCols` (the Faerûn overview keeps its 2:1 aspect and stamps
// its own hexCols, so nothing derives it from gridSize there).
export const GRID_COLS_PER_ROW = Math.sqrt(3) / 2;
export function hexColsForSquare(rows) {
  return Math.max(1, Math.round(rows * GRID_COLS_PER_ROW));
}
// Grid ceiling (owner ruling 2026-12-08): rows 5..150 (clampGridSize at the
// server). The ceiling board is 150 rows × hexColsForSquare(150)=130 cols =
// 19,500 hexes — inside the proven 20,000-hex client envelope (140×140 "very
// safe", 150×150 "probably safe enough").

// Terrain types with distinct colors.
// Palette law (map-visual-polish Phase 1, owner-approved 2026-12-09): every
// terrain owns a distinct hue AND value slot — the old set had four near-identical
// greens (plains/hills/forest/swamp) and a muddy olive mountains band that read
// as a color-coded test pattern at a glance. Hues stay muted-tabletop (readable
// under labels/sprites) but separate: straw-green plains, olive hills, deep pine
// forest, teal swamp, cool stone mountains, pale ice tundra, deeper water.
export const TERRAIN_TYPES = [
  { id: 'plains',     name: 'Plains',     fill: '#CFD98E', stroke: '#B4C074', label: 'Plains' },
  { id: 'hills',      name: 'Hills',      fill: '#9DB173', stroke: '#82965C', label: 'Hills' },
  { id: 'forest',     name: 'Forest',     fill: '#3F7A4A', stroke: '#2E5E38', label: 'Forest' },
  { id: 'mountains',  name: 'Mountains',  fill: '#8F949C', stroke: '#74787F', label: 'Mts' },
  { id: 'desert',     name: 'Desert',     fill: '#E9D6A2', stroke: '#C8B27E', label: 'Desert' },
  { id: 'swamp',      name: 'Swamp',      fill: '#628A74', stroke: '#496B58', label: 'Swamp' },
  { id: 'tundra',     name: 'Tundra',     fill: '#C9D7DB', stroke: '#A2B2B6', label: 'Tundra' },
  { id: 'water',      name: 'Water',      fill: '#3E72A6', stroke: '#2F5A87', label: 'Water' },
  { id: 'beach',      name: 'Beach',      fill: '#F0DCA0', stroke: '#D4C080', label: 'Beach' },
];

// Default terrain (used when a hex has no assigned terrain)
export const DEFAULT_TERRAIN = 'plains';

// Single source of truth for terrain-id validity. Paint UI only offers
// TERRAIN_TYPES ids, so an id stored outside that set means API/legacy data
// drift — the editor badges such cells instead of silently plains-filling.
const KNOWN_TERRAIN_IDS = new Set(TERRAIN_TYPES.map(t => t.id));

export function isKnownTerrain(id) {
  return KNOWN_TERRAIN_IDS.has(id);
}

// POI types
// The panel stays SORTED (owner ruling 2026-12-09): rows are alphabetical by
// id, new types insert in place rather than appending.
export const POI_TYPES = [
  { id: 'bridge',        name: 'Bridge',        label: 'Bridge',        svgId: 'poi-bridge',        description: 'Ford, crossing, rope bridge' },
  { id: 'camp',          name: 'Camp',          label: 'Camp',          svgId: 'poi-camp',          description: 'Campsite, waystation' },
  { id: 'cavern',        name: 'Cavern',        label: 'Cavern',        svgId: 'poi-cavern',        description: 'Cave mouth, mine entrance' },
  { id: 'city',          name: 'City',          label: 'City',          svgId: 'poi-city',          description: 'Large city, metropolis' },
  { id: 'dungeon',       name: 'Dungeon',       label: 'Dungeon',       svgId: 'poi-dungeon',       description: 'Ruins, cave, crypt' },
  { id: 'farm',          name: 'Farm',          label: 'Farm',          svgId: 'poi-farm',          description: 'Fields, mill, homestead' },
  { id: 'hazard',        name: 'Hazard',        label: 'Hazard',        svgId: 'poi-hazard',        description: 'Quicksand, toxic swamp' },
  { id: 'hermit',        name: 'Hermit',        label: 'Hermit',        svgId: 'poi-hermit',        description: "Hermit's hovel, druid's home" },
  { id: 'lair',          name: 'Lair',          label: 'Lair',          svgId: 'poi-lair',          description: 'Monster lair, beast den' },
  { id: 'landmark',      name: 'Landmark',      label: 'Landmark',      svgId: 'poi-landmark',      description: 'Cliffs, monolith, lone tree' },
  { id: 'loreSite',      name: 'Lore Site',     label: 'Lore Site',     svgId: 'poi-lore-site',     description: 'Shrine, standing stones' },
  { id: 'monolith',      name: 'Monolith',      label: 'Monolith',      svgId: 'poi-monolith',      description: 'Lone standing stone, menhir' },
  { id: 'naturalWonder', name: 'Natural Wonder', label: 'Natural Wonder', svgId: 'poi-natural-wonder', description: 'Waterfall, crystal formation' },
  { id: 'outpost',       name: 'Outpost',       label: 'Outpost',       svgId: 'poi-outpost',       description: 'Watch post, patrol camp' },
  { id: 'portal',        name: 'Portal',        label: 'Portal',        svgId: 'poi-portal',        description: 'Gate, planar rift, portal' },
  { id: 'ruins',         name: 'Ruins',         label: 'Ruins',         svgId: 'poi-ruins',         description: 'Broken temple, old walls' },
  { id: 'settlement',    name: 'Settlement',    label: 'Settlement',    svgId: 'poi-settlement',    description: 'Village, town, keep' },
  { id: 'shipwreck',     name: 'Shipwreck',     label: 'Shipwreck',     svgId: 'poi-shipwreck',     description: 'Wrecked hull, beach debris' },
  { id: 'tower',         name: 'Tower',         label: 'Tower',         svgId: 'poi-tower',         description: 'Watchtower, mage tower' },
];

// POI → link-source law (settlement-maps plan §4 item 5.1): the clean
// hierarchy is outdoor POI → settlement map → building → interior, so the
// city/settlement POI menus offer SETTLEMENT maps only and every other POI
// type keeps the indoor-only picker. The Enter lane (party-adjacency gate +
// validLinkedMaps probe) is type-blind and works for either target kind.
export const SETTLEMENT_LINK_POI_TYPES = new Set(['city', 'settlement']);

// The picker list kind for one POI type: 'settlement' | 'indoor'. ONE source
// — HexMap loads both lists, POIContextMenu picks by this verdict.
export const poiLinkSourceKind = (poiType) => (
  SETTLEMENT_LINK_POI_TYPES.has(poiType) ? 'settlement' : 'indoor'
);

// Tool mode constants
export const TOOL_NONE = 'none';
export const TOOL_PAINT = 'paint';
export const TOOL_ERASE = 'erase';
export const TOOL_RIVER = 'river';
export const TOOL_PAN = 'pan';
export const TOOL_ROAD = 'road';
export const TOOL_TRAVEL = 'travel';

// Zoom at which non-city POI labels render (city labels always). World-scale
// boards (carved Faerûn sections, the overview map) carry hundreds of POIs:
// at fit-zoom their labels would pile into illegible mush, so towns/sites and
// the rest wait until the GM zooms in. Small regional maps only lose village
// names at fit-zoom — one nudge of the wheel brings them back.
export const POI_MINOR_LABEL_ZOOM = 1.5;

// Zoom limits. The floor sits BELOW the old 2 because the mount auto-fit
// (hexViewMath.fitHexView) must be able to show the whole board extent inside
// the viewport with its edge inset — with the viewBox-as-crop model the board
// fills the viewport at zoom 1, so any inset needs zoom < 1 (the indoor lane's
// mapConfig uses the same 0.25 floor). A persisted sub-floor zoom would also
// bounce off normalizeExistingView's MIN_ZOOM clamp and re-dirty the document
// on every open.
export const MIN_ZOOM = 0.25;
// Ceiling = 1000% on the toolbar indicator (`zoom × 50`%, owner request
// 2026-12-10 — POI label legibility): the old 8 (400%) cap left a 150-row
// world board's settlement names unreadable even fully zoomed, because the
// label law's fixed 3-user-unit floor is ~3px at world-board scale. Finite —
// never Infinity — so the interactive lanes keep a hard clamp and the
// indicator stays sane; readability itself is guaranteed by POILayer's
// measured screen-size floor (MIN_LABEL_SCREEN_PX), not by this cap.
export const MAX_ZOOM = 20;
