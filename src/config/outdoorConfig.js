// Hex map rendering constants
export const HEX_SIZE = 30; // radius of each hex in SVG pixels
export const DEFAULT_GRID_SIZE = 30; // default grid is 60×30 hexes (cols × rows)
export const GRID_COLS_MULTIPLIER = 2; // columns = gridSize × this

// Terrain types with distinct colors
export const TERRAIN_TYPES = [
  { id: 'plains',     name: 'Plains',     fill: '#C4D9A5', stroke: '#A8C088', label: 'Plains' },
  { id: 'hills',      name: 'Hills',      fill: '#8DB580', stroke: '#70986A', label: 'Hills' },
  { id: 'forest',     name: 'Forest',     fill: '#3D7A4A', stroke: '#2D5E37', label: 'Forest' },
  { id: 'mountains',  name: 'Mountains',  fill: '#8B8B7A', stroke: '#6F6F62', label: 'Mts' },
  { id: 'desert',     name: 'Desert',     fill: '#E8D5A3', stroke: '#C4B080', label: 'Desert' },
  { id: 'swamp',      name: 'Swamp',      fill: '#6B8E6E', stroke: '#4F6E52', label: 'Swamp' },
  { id: 'tundra',     name: 'Tundra',     fill: '#C8D8D8', stroke: '#A0B0B0', label: 'Tundra' },
  { id: 'water',      name: 'Water',      fill: '#4A7FB5', stroke: '#356090', label: 'Water' },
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
export const POI_TYPES = [
  { id: 'camp',          name: 'Camp',          label: 'Camp',          svgId: 'poi-camp',          description: 'Campsite, waystation' },
  { id: 'city',          name: 'City',          label: 'City',          svgId: 'poi-city',          description: 'Large city, metropolis' },
  { id: 'dungeon',       name: 'Dungeon',       label: 'Dungeon',       svgId: 'poi-dungeon',       description: 'Ruins, cave, crypt' },
  { id: 'hazard',        name: 'Hazard',        label: 'Hazard',        svgId: 'poi-hazard',        description: 'Quicksand, toxic swamp' },
  { id: 'landmark',      name: 'Landmark',      label: 'Landmark',      svgId: 'poi-landmark',      description: 'Cliffs, monolith, lone tree' },
  { id: 'loreSite',      name: 'Lore Site',     label: 'Lore Site',     svgId: 'poi-lore-site',     description: 'Shrine, standing stones' },
  { id: 'naturalWonder', name: 'Natural Wonder', label: 'Natural Wonder', svgId: 'poi-natural-wonder', description: 'Waterfall, crystal formation' },
  { id: 'settlement',    name: 'Settlement',    label: 'Settlement',    svgId: 'poi-settlement',    description: 'Village, town, keep' },
  { id: 'tower',         name: 'Tower',         label: 'Tower',         svgId: 'poi-tower',         description: 'Watchtower, mage tower' },
];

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
export const MAX_ZOOM = 8;
