// Read-only 3D diorama for outdoor hex maps. Mirrors the indoor
// map3dScene.js lifecycle (init → buildMap → patch lanes → dispose) but
// consumes the hex document shape (terrain/rivers/roads/pois keyed q,r) and
// never mutates it. POIs are Blender-authored GLB models (public/models/pois/)
// loaded through GLTFLoader with a shared per-type cache; terrain, rivers and
// roads stay procedural, and every POI keeps its procedural primitive shape as
// a fallback while the model streams in (or if it fails to load).
import { DEFAULT_TERRAIN, HEX_SIZE, TERRAIN_TYPES } from '../../../config/outdoorConfig.js';
import { HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';
import {
    hexToPixel, hexKey, offsetNeighbors, hexCornerOffset, getAllHexes, decomposeHexChain,
    getHexGridPixelDimensions, isValidHexKey, windingWaypoints, pixelToHex, offsetDistance,
} from '../../../services/maps/hexMapUtils.js';
import { tintedTerrainRgb } from '../../../services/maps/hexColors.js';
import { applyCameraStep } from '../../../services/maps/cameraStep.js';
import { poiModelHref } from '../../../services/maps/poiSprites.js';
import { drawLabelPlate } from '../../../services/maps/labelPlate.js';
import { ndcFromClient, floorHit } from '../../../services/maps/scenePicking.js';
import { formatMoveCost } from '../../../services/campaign/travelService.js';

// World units are the SVG pixel space 1:1 (hexToPixel output), centred on the
// grid middle. The Y axis carries the ELEVATION TOPOGRAPHY — the thing the
// flat 2D board cannot show: each terrain carries a base elevation plus a
// deterministic per-hex relief noise, and the surface is quantised into
// CONTOUR_BAND terraces so every step edge reads as a contour line (index
// bands every-other-line darken, like an index contour on paper maps).
//
// Height units are world px ≈ the indoor 5'/cell scale (a 100-unit range is
// ~mountainous relative to a 30px hex, which is the point).
export const CONTOUR_BAND = 8;

export const TERRAIN_BASE = {
    water: 4,
    swamp: 10,
    beach: 12,
    plains: 18,
    tundra: 16,
    desert: 15,
    forest: 30,
    hills: 52,
    mountains: 100,
};

// Half-amplitude of the deterministic noise added onto the base. Flat
// terrains stay FLAT (contours belong to the highlands — the whole board
// reading as crumpled paper was the first live cut's feedback); hills,
// forests and mountains carry the relief, and their noise also picks the
// ridge path via ridgedNoise().
export const TERRAIN_RELIEF = {
    water: 0,
    swamp: 0,
    beach: 0,
    plains: 0,
    tundra: 0,
    desert: 2,
    forest: 6,
    hills: 14,
    mountains: 26,
};

// Deterministic 0..1 value noise — stable across reloads, same spirit as
// hexVariation's hash (shared look between the 2D tint and the 3D relief).
export function noiseAt(col, row) {
    let h = (col * 374761393 + row * 668265263) | 0;
    h = ((h ^ (h >> 13)) * 1274126177) | 0;
    h ^= h >> 16;
    return (h >>> 0) / 4294967295;
}

// 1 at a spine hex, 0.55 for its 6-neighbours, 0 beyond — noise × this
// corrugates mountain/hill hexes ALONG their ridgelines instead of
// confetti-dotting every cell.
export function ridgeWeight(col, row, terrain) {
    const id = terrain[hexKey(col, row)] || DEFAULT_TERRAIN;
    if (id !== 'mountains' && id !== 'hills') return 0;
    const strong = id === 'mountains' ? 1 : 0.55;
    let best = 0;
    for (const n of [{ col, row }, ...offsetNeighbors(col, row)]) {
        const nid = terrain[hexKey(n.col, n.row)] || DEFAULT_TERRAIN;
        const s = nid === 'mountains' ? 1 : nid === 'hills' ? 0.55 : 0;
        if (s > best) best = s;
    }
    return Math.min(strong, best);
}

export function elevationAt(terrainId, col, row, terrain = {}) {
    const base = TERRAIN_BASE[terrainId] ?? TERRAIN_BASE[DEFAULT_TERRAIN];
    const relief = TERRAIN_RELIEF[terrainId] ?? TERRAIN_RELIEF[DEFAULT_TERRAIN];
    return base + (noiseAt(col, row) * 2 - 1) * relief * ridgeWeight(col, row, terrain);
}

// Terrace the elevation onto contour bands. Every hex/vertex height passes
// through this so mesh surfaces, roads, rivers, POIs and tokens all sit on
// the SAME stepped topography.
export function quantizeElevation(e) {
    return Math.max(0, Math.floor(e / CONTOUR_BAND)) * CONTOUR_BAND + CONTOUR_BAND / 2;
}

// Alternate bands darken slightly — the contour "lines" at every terrace
// edge, emphasised like index contours. Values are linear-space multipliers.
export function contourShade(y) {
    const band = Math.round((y - CONTOUR_BAND / 2) / CONTOUR_BAND);
    return band % 2 === 0 ? 1 : 0.78;
}

// Shared-height corner averaging needs the terrain fill per hex, so the
// relief walk re-derives it from the registry (hexToPixel/hexCornerOffset
// keep the mesh lattice byte-identical to the SVG).
const _ckey = (x, y) => `${Math.round(x * 4)},${Math.round(y * 4)}`;

/**
 * Pure relief gather: per-hex center samples (position/elevation/colour/
 * terrain id) plus per-corner sample lists (up to 3 hexes meet at a corner,
 * whose averaged elevation forms the smooth ridge/valley between terraces).
 * Positions are raw SVG-space px (centring happens in the scene).
 */
export function collectRelief(hexCols, hexRows, terrain = {}) {
    const centers = new Map();
    const corners = new Map();
    for (const { col, row } of getAllHexes(hexCols, hexRows)) {
        const id = terrain[hexKey(col, row)] || DEFAULT_TERRAIN;
        const def = TERRAIN_LOOKUP[id] || TERRAIN_LOOKUP[DEFAULT_TERRAIN];
        const p = hexToPixel(col, row, HEX_SIZE);
        const center = {
            col, row, id,
            x: p.x, z: p.y,
            e: elevationAt(id, col, row, terrain),
            rgb: tintedTerrainRgb(def.fill, col, row),
        };
        centers.set(hexKey(col, row), center);
        for (let i = 0; i < 6; i++) {
            const off = hexCornerOffset(i, HEX_SIZE);
            const k = _ckey(p.x + off.x, p.y + off.y);
            let list = corners.get(k);
            if (!list) {
                list = [];
                corners.set(k, list);
            }
            list.push({ x: p.x + off.x, z: p.y + off.y, e: center.e, rgb: center.rgb, id });
        }
    }
    return { centers, corners };
}

// Corner aggregation (map-visual-polish Phase 2 item 12): land-land corners
// average their samples — the gradient blending across terrain borders the
// diorama is praised for. A corner that MIXES water with land instead SNAPS
// to the majority side: averaging bled every shoreline into a blurry blob
// with no waterline. Ties go to water so lakes never erode at narrow corners.
// Exported pure (linear-space in, linear-space out) so the shoreline law is
// unit-testable without a renderer.
export function aggregateCorner(samples) {
    const n = samples.length;
    const waters = samples.filter((s) => s.id === 'water').length;
    if (waters > 0 && waters < n) {
        const waterWins = waters * 2 >= n;
        const pick = waterWins
            ? samples.find((s) => s.id === 'water')
            : samples.find((s) => s.id !== 'water');
        const lin = linearRgb(pick.rgb);
        return { e: pick.e, rgb: { r: lin.r, g: lin.g, b: lin.b } };
    }
    let e = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const s of samples) {
        const lin = linearRgb(s.rgb);
        e += s.e;
        r += lin.r;
        g += lin.g;
        b += lin.b;
    }
    return { e: e / n, rgb: { r: r / n, g: g / n, b: b / n } };
}

// Weather icons (weatherService.js) → particle lane. cloud-rain/bolt fall
// water, snowflake drifts, smog/mist thicken the air; the 2027-01-01 parity
// lanes complete the set the 2D OVERLAY_CONFIG already paints — cloud drifts
// as a shadow layer, wind streaks blow across the board, extreme (the
// triangle-exclamation icon) is the blizzard/sandstorm streak front. Only a
// truly icon-less sky (clear's sun, or no weather) stays particle-free. Pure
// so the mapping is unit-testable without WebGL.
export function weatherParticlesFor(weather) {
    const icon = weather?.icon;
    if (icon === 'cloud-rain' || icon === 'bolt') return 'rain';
    if (icon === 'snowflake') return 'snow';
    if (icon === 'smog') return 'fog';
    if (icon === 'cloud') return 'cloud';
    if (icon === 'wind') return 'wind';
    if (icon === 'triangle-exclamation') return 'extreme';
    return null;
}

// POI type → procedural part list (shape, dimensions, center-Y, color).
// Exported pure so tests can census every POI_TYPES id without a renderer.
export function poiShapeSpec(typeId) {
    const specs = {
        camp: [
            { shape: 'cone', r: 9, h: 12, cy: 6, color: 0xB98C5F },
        ],
        city: [
            { shape: 'cylinder', r: 11, h: 16, cy: 8, color: 0xD8C8A8 },
            { shape: 'cone', r: 12.5, h: 10, cy: 21, color: 0x9A4A3A },
            { shape: 'cylinder', r: 5, h: 20, cy: 10, x: 13, color: 0xCDBB97 },
            { shape: 'cone', r: 6, h: 8, cy: 24, x: 13, color: 0x8A3A2E },
        ],
        settlement: [
            { shape: 'cylinder', r: 9, h: 11, cy: 5.5, color: 0xD8C8A8 },
            { shape: 'cone', r: 10.5, h: 8, cy: 15, color: 0x9A4A3A },
        ],
        tower: [
            { shape: 'cylinder', r: 6, h: 26, cy: 13, color: 0x8A8A95 },
            { shape: 'cone', r: 8, h: 10, cy: 31, color: 0x4A3A6A },
        ],
        dungeon: [
            { shape: 'box', w: 20, h: 14, d: 14, cy: 7, color: 0x4A4A50 },
            { shape: 'box', w: 7, h: 9, d: 2, cy: 4.5, z: 8, color: 0x14141A },
        ],
        hazard: [
            { shape: 'cone', r: 4, h: 10, cy: 5, x: -7, color: 0xC0392B },
            { shape: 'cone', r: 5, h: 14, cy: 7, color: 0xA93226 },
            { shape: 'cone', r: 4, h: 10, cy: 5, x: 7, color: 0xC0392B },
        ],
        landmark: [
            { shape: 'box', w: 7, h: 22, d: 7, cy: 11, color: 0x9AA0A8 },
        ],
        loreSite: [
            { shape: 'cylinder', r: 2.5, h: 12, cy: 6, x: -8, color: 0xB8B8C0 },
            { shape: 'cylinder', r: 2.5, h: 12, cy: 6, color: 0xB8B8C0 },
            { shape: 'cylinder', r: 2.5, h: 12, cy: 6, x: 8, color: 0xB8B8C0 },
            { shape: 'box', w: 20, h: 3, d: 5, cy: 13.5, color: 0xA8A8B0 },
        ],
        naturalWonder: [
            { shape: 'cone', r: 11, h: 20, cy: 10, color: 0x7FD4E8 },
        ],
        // Phase 3 new types — primitive stand-ins in the diorama language
        // (the Blender GLB swaps in per type once loaded; these are the
        // fallback face and the census's per-type proof).
        bridge: [
            { shape: 'box', w: 22, h: 3, d: 8, cy: 6, color: 0xA8A8B0 },
            { shape: 'cylinder', r: 2, h: 6, cy: 3, x: -8, color: 0x8A8A95 },
            { shape: 'cylinder', r: 2, h: 6, cy: 3, x: 8, color: 0x8A8A95 },
        ],
        cavern: [
            { shape: 'cone', r: 12, h: 12, cy: 6, color: 0x7A6A55 },
            { shape: 'box', w: 5, h: 6, d: 3, cy: 3, z: 9, color: 0x14141A },
        ],
        farm: [
            { shape: 'cylinder', r: 3, h: 14, cy: 7, x: 6, color: 0x8B6F47 },
            { shape: 'cone', r: 5, h: 4, cy: 16, x: 6, color: 0xB89870 },
            { shape: 'box', w: 10, h: 2, d: 6, cy: 1, x: -6, color: 0x6B4F35 },
        ],
        monolith: [
            { shape: 'box', w: 6, h: 24, d: 4, cy: 12, color: 0x3A3A42 },
        ],
        outpost: [
            { shape: 'box', w: 14, h: 2, d: 12, cy: 8, color: 0x8B6F47 },
            { shape: 'cylinder', r: 1.5, h: 8, cy: 4, x: -5, color: 0x6B4F35 },
            { shape: 'cylinder', r: 1.5, h: 8, cy: 4, x: 5, color: 0x6B4F35 },
            { shape: 'cone', r: 1.5, h: 6, cy: 3, z: 8, color: 0x7A5C3A },
        ],
        portal: [
            { shape: 'cylinder', r: 2, h: 14, cy: 7, x: -7, color: 0x8A8A95 },
            { shape: 'cylinder', r: 2, h: 14, cy: 7, x: 7, color: 0x8A8A95 },
            { shape: 'box', w: 18, h: 3, d: 4, cy: 15, color: 0x9AA0A8 },
            { shape: 'cylinder', r: 5, h: 10, cy: 7, color: 0x8B5CF6 },
        ],
        ruins: [
            { shape: 'cylinder', r: 2.5, h: 14, cy: 7, x: -6, color: 0xC4B49A },
            { shape: 'cylinder', r: 2.5, h: 8, cy: 4, x: 0, color: 0xB8A88E },
            { shape: 'box', w: 8, h: 5, d: 4, cy: 2.5, x: 7, color: 0xA89878 },
        ],
        shipwreck: [
            { shape: 'box', w: 16, h: 3, d: 8, cy: 2, color: 0x6B4F35 },
            { shape: 'cylinder', r: 1, h: 12, cy: 6, x: -2, color: 0x5D442C },
            { shape: 'box', w: 6, h: 4, d: 1, cy: 6, x: 3, color: 0xE8E0C8 },
        ],
        hermit: [
            { shape: 'box', w: 7, h: 4, d: 6, cy: 2, color: 0x8B6F47 },
            { shape: 'cone', r: 5.5, h: 3, cy: 5.5, color: 0x5F7A4E },
            { shape: 'box', w: 3, h: 1.5, d: 2, cy: 0.75, x: 6, color: 0x6B4F35 },
        ],
        lair: [
            { shape: 'cone', r: 12, h: 7, cy: 3.5, color: 0x75684F },
            { shape: 'box', w: 6, h: 5, d: 2, cy: 2.5, z: 9, color: 0x14141A },
            { shape: 'cylinder', r: 0.8, h: 6, cy: 3, x: -7, z: 8, color: 0xE8E0C8 },
            { shape: 'cylinder', r: 0.8, h: 6, cy: 3, x: 7, z: 8, color: 0xE8E0C8 },
        ],
    };
    return specs[typeId] || [{ shape: 'box', w: 8, h: 8, d: 8, cy: 4, color: 0x888888 }];
}

// Flood-fill connected river hex keys into chains (RiverLayer.jsx's private
// builder, re-expressed for the 3D lane — same BFS semantics). Chains carry
// their RAW members: the renderer decomposes each into corridor segments
// (decomposeHexChain) so tributary branches keep their own tube instead of
// being dropped by a single-spine walk.
export function chainRiverHexes(rivers, hexCols, hexRows) {
    // Malformed rows skip themselves (RiverLayer logs the same doc in 2D —
    // no double console noise here), so one junk key never throws mid-build.
    const keys = (rivers || []).filter(isValidHexKey);
    const riverSet = new Set(keys);
    const visited = new Set();
    const chains = [];
    for (const start of keys) {
        if (visited.has(start)) continue;
        const chain = [];
        const stack = [start];
        visited.add(start);
        while (stack.length > 0) {
            const cur = stack.pop();
            const [col, row] = cur.split(',').map(Number);
            chain.push({ col, row });
            for (const n of offsetNeighbors(col, row)) {
                if (n.col < 0 || n.col >= hexCols || n.row < 0 || n.row >= hexRows) continue;
                const nk = hexKey(n.col, n.row);
                if (riverSet.has(nk) && !visited.has(nk)) {
                    visited.add(nk);
                    stack.push(nk);
                }
            }
        }
        chains.push(chain);
    }
    return chains;
}

const TERRAIN_LOOKUP = {};
TERRAIN_TYPES.forEach((t) => { TERRAIN_LOOKUP[t.id] = t; });

// Global terrain-tint multiplier in sRGB space (photographic darkening).
const PALETTE = 0.9;

// Vertex colours live in the renderer's LINEAR working space (r152+ does the
// conversion for THREE.Color inputs but NOT for raw Float32 buffers). Writing
// the 2D sRGB fills straight into the buffer rendered every terrain washed
// out — the "milk" the live passes showed. Convert per channel.
function srgbToLinear(c255, palette = PALETTE) {
    const s = Math.min(1, Math.max(0, (c255 / 255) * palette));
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearRgb(rgb, palette = PALETTE) {
    return { r: srgbToLinear(rgb.r, palette), g: srgbToLinear(rgb.g, palette), b: srgbToLinear(rgb.b, palette) };
}

// 0xRRGGBB → {r,g,b} 0..255 (the vertex-colour lanes speak linear; this is
// the sRGB-side entry point shared by the mountain snowline and the skirt).
function hexToRgb(hex) {
    return {
        r: (hex >> 16) & 0xFF,
        g: (hex >> 8) & 0xFF,
        b: hex & 0xFF,
    };
}

// Boundary edges of an indexed triangle soup: keys "a|b" (a<b) with a count
// of the triangles referencing them. Count-1 keys are the mesh's open rim —
// the skirt lane extrudes exactly those down to the table. Exported pure so
// the winding/agreement is unit-testable without a renderer.
export function edgeFaceCounts(indexArray) {
    const counts = new Map();
    for (let i = 0; i < indexArray.length; i += 3) {
        const tri = [indexArray[i], indexArray[i + 1], indexArray[i + 2]];
        for (let e = 0; e < 3; e++) {
            const a = tri[e];
            const b = tri[(e + 1) % 3];
            const k = a < b ? `${a}|${b}` : `${b}|${a}`;
            counts.set(k, (counts.get(k) || 0) + 1);
        }
    }
    return counts;
}

// Sky / atmosphere / skirt palette (map-visual-polish Phase 2 item 10): the
// flat 0x8FB4D9 backdrop over a dark-olive ground plane read as "void around
// a floating sheet". The sky is now a world-space gradient dome (zenith →
// hazy horizon), the horizon tone doubles as the permanent atmospheric-haze
// fog colour (the far table melts into the sky instead of silhouetting), and
// the ground carries a cool haze-table tone (P1-01) the extruded skirt sits
// on, so the ring behind the board reads as atmosphere, not dirt.
// Mood identity (backlog 2026-12-31 sky-mood lane, owner ruling 2027-01-01
// "subtle per-surface mood"): the hex diorama carries a COOL highland-teal
// sky — the zenith band shifts azure → steel-teal and the horizon tone
// blue-grey → pale teal mist, so the wilds read distinctly from the
// settlement's warm hearth-gold sky (settlement3dScene.js) while each
// surface stays inside its own gradient family (subtle delta, no washout,
// board readability untouched). SKY_HORIZON keeps feeding the table+sky seam
// law below (rim-fade target + backdrop stop), so the pair moves together
// and the seam stays hue-matched at every orbit angle.
const SKY_ZENITH = 0x3A6E8A;
const SKY_HORIZON = 0xB0CECD;
const GROUND = 0x7A6E58;
// The skirt runs from the terrain rim down to the ground plane so the board
// reads as a solid diorama slab sitting ON the table. Two vertex-colour
// strata (soil over deep rock) give the sides geology, not a black slab.
const SKIRT_BOTTOM_Y = -2;
// Table + sky seam law (item 10): at tabletop pitch the true horizon sits
// above the frame, so the "sky" behind the board is the screen-space backdrop
// and the horizon line is the TABLE's rim. The table plane therefore fades
// radially (vertex colours, camera-independent) from its centre tone to
// SKY_HORIZON at the rim, and the backdrop gradient reaches SKY_HORIZON by
// 10% of frame height — the seam meets hue-matched on both sides from every
// orbit angle, with no fog wash over gameplay at max dolly-out.
const GROUND_HALF_SPAN = 1.6;
// P1-01 (visual-enhancement-plan): owner sign-off pass 1 — the ring behind the
// board must read as GROUND (earthy table the slab sits on), not as haze void
// and not as a flat mud band. Middle fade start + per-vertex tonal jitter
// (below) keeps the ground presence while breaking the flat-fill look.
const GROUND_FADE_START = 0.45; // radius fraction where the rim fade begins
// Two-octave per-vertex luminance jitter (deterministic hashes): a flat unlit
// plane reads as paint; soft low-frequency patches plus fine grain read as
// earth. Low octave = broad soil patches, high octave = surface grain.
const GROUND_JITTER_LOW = 0.07;
const GROUND_JITTER_HIGH = 0.04;
const SKIRT_STRATA_TOP = 0x5A4C39;
const SKIRT_STRATA_BOTTOM = 0x2B2620;
// Water/road palette parity with the 2D layers (RiverLayer/RoadLayer hex
// codes — palette law: one family across both surfaces).
const RIVER_WATER = 0x3A82D2;
const RIVER_BANK = 0x2E5E8C;
const ROAD_COLOR = 0xA08060;
const ROAD_BED = 0x4A3B2A;
// Shape-law wind amounts mirror the 2D layers exactly (RiverLayer 12,
// RoadLayer 10) so one board's rivers/roads curve identically on both views.
const RIVER_WIND = 12;
const ROAD_WIND = 10;
// Ribbon half-widths (world px = 2D SVG px 1:1) and surface lifts: bank wider
// and darker under a narrower water band, bed wider under the road — the 2D
// stroke pairs' 3D twins.
const RIVER_WATER_HALF = 2.6;
const RIVER_BANK_HALF = 3.8;
const ROAD_MAIN_HALF = 2.0;
const ROAD_BED_HALF = 2.6;
const RIVER_BANK_Y = 1.0;
const RIVER_WATER_Y = 1.8;
const ROAD_BED_Y = 0.8;
const ROAD_MAIN_Y = 1.6;
// OWNER LAW 2026-12-10 (river-water occlusion), the 3D twin of the 2D WaterLayer:
// over water hexes the river ribbons sink BELOW the lake sheen plane
// (quantize(TERRAIN_BASE.water) + WATER_LIFT), so the river reads as flowing
// into the water with zero overlap — the same occlusion the 2D board gets by
// painting water fills above the river layer. The pool dome sinks far enough
// that its crown (r * 0.35 scale) stays under the plane too. Over land the
// look-law lifts above are unchanged.
const RIVER_BANK_Y_UNDER_WATER = 0.1;
const RIVER_WATER_Y_UNDER_WATER = 0.2;
const POOL_Y_UNDER_WATER = -1.5;
// The lake surface sits a hair above the water terrace so sheen catches the
 // sun without z-fighting the relief mesh underneath.
const WATER_LIFT = 0.5;
const PARTY_COLOR = 0xE8C34A;
const PARTY_RING = 0xFFD700;
// Phase-1 readability palette (plan 3d-gameplay.md): the hover frame rides
// the indoor hover color (one family across surfaces); the lattice's opt-in
// face is the indoor STRONG family — clicking "Hex grid" IS an explicit ask,
// so it gets the readable light-blue lattice (owner 2026-12-31: explicit ON
// must be prominent; the whisper rests only where nothing was asked for) and
// lifts to the emphasis ice while a move/travel action is in flight (the hex
// twin of the indoor setGridEmphasis lane). RULER_COLOR matches the indoor.
const HOVER_FRAME_COLOR = 0x7fd4ff;
const HEX_OUTLINE_REST_COLOR = 0x9db4c9;
const HEX_OUTLINE_REST_OPACITY = 0.8;
const HEX_OUTLINE_EMPHASIS_COLOR = 0xeaf6ff;
const HEX_OUTLINE_LIFT = 0.5;
const HOVER_HEX_LIFT = 0.5;
const RULER_LIFT = 2;
const RULER_COLOR = 0xffd166;

// Blender GLB cache shared across scenes (geometries are immutable per type;
// each placement clones the root and copies materials so per-instance dimming
// never leaks). Failed/absent types cache as null and keep the procedural
// poiShapeSpec fallback permanently.
const POI_MODEL_CACHE = new Map();
// World-px footprint a POI model is normalized to (~1.6 hexes) and the height
// cap. The cap only binds for the tower (~72px ≈ two contour bands) so the
// spire reads as the tallest structure without dwarfing the mountain terraces
// the way the old 110px cap did (live-pass feedback 2026-11-05).
const POI_MODEL_SPAN = 48;
const POI_MODEL_MAX_H = 72;

// Label-sprite canvas metrics: glyph font, stroke outline half-slop, side
// padding, and the world height every label keeps (short names ride the old
// 512×128 floor untouched; long names widen the canvas instead of clipping).
const LABEL_FONT = 'bold 64px -apple-system, sans-serif';
const LABEL_CANVAS_HEIGHT = 128;
const LABEL_OUTLINE = 10;
const LABEL_PADDING = 24;
const LABEL_MIN_WIDTH = 512;
const LABEL_WORLD_HEIGHT = 16;
// Label sizing law (map-visual-polish Phase 2 item 12): world-fixed sprites
// shrink on screen as the board grows (the default camera frames the span, so
// screen px per world unit ∝ 1/span). A world height PROPORTIONAL to the span
// is therefore screen-constant at the default framing on every board — the
// 3D twin of the 2D label law. 0.015 · span lands ≈16px on a 640px-tall
// canvas and ≈24px on a 1000px one at default distance (the old fixed 16
// world units read ≈9px on the 1830-span audit board — the audit's "tiny at
// default camera" finding).
const LABEL_SPAN_RATIO = 0.015;

export function labelHeightForSpan(span) {
    return span * LABEL_SPAN_RATIO;
}

// The ruler's human label — the hex twin of rulerMath.rulerLabel: outdoor
// distance counts HEX STEPS between the two hexes (offsetDistance, the
// offset→axial→cube law), NOT feet — the indoor 5ft/cell law is an
// indoor-board law and does not transfer. Exported pure so the byte string
// is unit-pinnable without a renderer.
export function hexRulerLabel(start, end) {
    const steps = offsetDistance(start, end);
    return `${steps} hex${steps === 1 ? '' : 'es'}`;
}

// Canvas + sprite geometry for a measured text width (px from ctx.measureText).
// Exported pure so tests can pin the sizing lane without a WebGL context: the
// sprite scale stays proportional to the canvas aspect (glyph size constant),
// and the draw centre is always the canvas midpoint at textAlign 'center'.
export function labelSpriteLayout(measuredWidth, worldHeight = LABEL_WORLD_HEIGHT) {
    const needed = Math.ceil(measuredWidth) + LABEL_OUTLINE + LABEL_PADDING * 2;
    const canvasWidth = Math.max(LABEL_MIN_WIDTH, needed);
    return {
        canvasWidth,
        canvasHeight: LABEL_CANVAS_HEIGHT,
        centerX: canvasWidth / 2,
        centerY: LABEL_CANVAS_HEIGHT / 2,
        spriteScaleX: worldHeight * (canvasWidth / LABEL_CANVAS_HEIGHT),
        spriteScaleY: worldHeight,
    };
}

// P1-09c: chord-lerp for the subdivided midpoints' vertex colours.
const lerpRgb = (a, b, t) => ({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
});

// P1-09c: one hex's relief cell — ring with per-side crease duplication, one
// subdivision level with downward-biased midpoints, 24 triangles. Lifted out
// of _buildRelief so the method stays under its statement ratchet.
function reliefHexCell(c, env) {
    const { idx, vIndex, pushVert, cornerInfo, corners, centerX, centerY } = env;
    const qeC = quantizeElevation(c.e);
    const rgbC = linearRgb(c.rgb);
    const ck = _ckey(c.x, c.z);
    let ci = vIndex.get(ck);
    if (ci === undefined) {
        ci = pushVert(c.x - centerX, qeC, c.z - centerY, rgbC);
        vIndex.set(ck, ci);
    }
    const ring = [];
    for (let i = 0; i < 6; i++) {
        const off = hexCornerOffset(i, HEX_SIZE);
        const k = _ckey(c.x + off.x, c.z + off.y);
        const info = cornerInfo.get(k);
        const samples = corners.get(k) || [];
        let lo = Infinity;
        let hi = -Infinity;
        for (const s of samples) {
            const q = quantizeElevation(s.e);
            if (q < lo) lo = q;
            if (q > hi) hi = q;
        }
        // Crease duplication: same coords, own vertex per side, so smooth
        // shading creases at contour steps instead of smearing them.
        const key = hi - lo > 1e-6 ? `${k}@${hexKey(c.col, c.row)}` : k;
        let vi = vIndex.get(key);
        if (vi === undefined) {
            vi = pushVert(info.x - centerX, info.y, info.z - centerY, info.rgb);
            vIndex.set(key, vi);
        }
        ring.push({ vi, x: info.x, z: info.z, y: info.y, rgb: info.rgb });
    }
    const mids = [];
    const rims = [];
    for (let i = 0; i < 6; i++) {
        const r = ring[i];
        const bias = Math.abs(noiseAt(c.col * 19 + i * 7, c.row * 23 - i * 5)) * 2.5;
        mids.push(pushVert(
            (c.x + r.x) / 2 - centerX, (qeC + r.y) / 2 - bias, (c.z + r.z) / 2 - centerY,
            lerpRgb(rgbC, r.rgb, 0.5)));
        const n2 = ring[(i + 1) % 6];
        const bias2 = Math.abs(noiseAt(c.col * 29 - i * 3, c.row * 31 + i * 11)) * 2.5;
        rims.push(pushVert(
            (r.x + n2.x) / 2 - centerX, (r.y + n2.y) / 2 - bias2, (r.z + n2.z) / 2 - centerY,
            lerpRgb(r.rgb, n2.rgb, 0.5)));
    }
    for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        if (env.flipped === null) {
            const a = ring[i];
            const bt = ring[j];
            env.flipped = ((a.z - c.z) * (bt.x - c.x) - (a.x - c.x) * (bt.z - c.z)) < 0;
        }
        const mi = mids[i];
        const mj = mids[j];
        const ei = rims[i];
        const ri = ring[i].vi;
        const rj = ring[j].vi;
        // Sub-triangles of (ci, r_i, r_j) with midpoints M_AB=m_i, M_BC=e_i,
        // M_CA=m_j: (A,M_AB,M_CA) (M_AB,B,M_BC) (M_CA,M_BC,C) (M_AB,M_BC,M_CA)
        // — the centre fan uses BOTH centre-edge midpoints (using the rim
        // midpoint instead flipped the inner triangles: black pinwheels).
        if (env.flipped) {
            idx.push(mj, mi, ci, ei, ri, mi, rj, ei, mj, mj, ei, mi);
        } else {
            idx.push(ci, mi, mj, mi, ri, ei, mj, ei, rj, mi, ei, mj);
        }
    }
}

// P1-09c: the whole relief mesh's vertex/index arrays.
function buildReliefArrays(centers, cornerInfo, corners, centerX, centerY) {
    const pos = [];
    const col = [];
    const idx = [];
    const vIndex = new Map();
    const pushVert = (px, py, pz, rgb) => {
        const shade = contourShade(py);
        pos.push(px, py, pz);
        col.push(rgb.r * shade, rgb.g * shade, rgb.b * shade);
        return pos.length / 3 - 1;
    };
    const env = { cornerInfo, corners, centerX, centerY, pos, col, idx, vIndex, pushVert, flipped: null };
    for (const c of centers.values()) reliefHexCell(c, env);
    return { pos, col, idx };
}

// The sky gradient's stop list as a pure seam (co-located pin target): the
// seam law above requires the backdrop to reach SKY_HORIZON by 10% of frame
// height so the table rim's fade meets the sky hue-matched, so the stop list
// IS the seam contract — _makeSkyTexture paints exactly these stops and the
// palette pin reads them from here.
export function skyGradientStops() {
    return [
        { offset: 0, color: SKY_ZENITH },
        { offset: 0.1, color: SKY_HORIZON },
        { offset: 1, color: SKY_HORIZON },
    ];
}

export class Hex3DScene {
    constructor(container) {
        this.container = container;
        this.THREE = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.controls = null;
        this.mapGroup = null;
        this.partyGroup = null;
        this.weatherGroup = null;
        this.showLabels = true;
        this.showWeather = true;
        this.disposed = false;
        this.buildGen = 0;
        this._raf = 0;
        this._resizeObserver = null;
        this._framedFor = null;
        this._weatherKind = null;
        this._weatherCondition = null;
        this._weatherPoints = null;
        // Fog haze lane (backlog 2026-12-31): the soft radial sprite the fog
        // Points share — cache-owned per scene instance like the relief kit,
        // NEVER disposed by _clearGroup (only dispose() releases it).
        this._fogHazeTexture = null;
        this._mapSpan = 0;
        this._labelWorldH = LABEL_WORLD_HEIGHT;
        this._hexCols = 0;
        this._hexRows = 0;
        this._terrain = {};
        this._relief = null;
        this._riverHexes = 0;
        this._tintScratch = null;
        // Phase-1 gameplay readability lanes (plan 3d-gameplay.md): opt-in hex
        // lattice + move/travel emphasis, hover hex highlight, party cell
        // footprint, ruler. Owner ruling 2026-12-31: at rest the lattice stays
        // a whisper (default OFF — the diorama's own tint/contours carry the
        // read); a move/travel action in flight lifts it via setHexEmphasis
        // (the trigger wires in a later phase — the lane + pins land now).
        this._hexOutlineOn = false;
        this._hexEmphasis = false;
        this._hexOutlineLines = null;
        this._hoverMesh = null;
        this._hoverHexKey = null;
        this.rulerGroup = null;
        this._rulerStart = null;
        this._rulerEnd = null;
        this._onHover = null;
        this._onPick = null;
        this._pointerDownAt = null;
        // Phase-4 POI pick lane (plan 3d-gameplay.md): the built POI groups —
        // the raycast targets for click-to-enter / click-for-story over the
        // diorama. Reset by every buildMap clear, collected by _buildPois.
        this._poiGroups = [];
        this._poiRaycaster = null;
        // Phase-4 step-cost decision face (owner ruling R12): the chips live
        // in their OWN group (the rulerGroup precedent — a scene rebuild never
        // erases a live decision face) + the dedupe key of the last fed
        // entries (travel ticks re-feed identical bytes and must not rebuild).
        this.stepCostGroup = null;
        this._stepCostKey = null;
    }

    // ---- coordinates -----------------------------------------------------------
    _world(col, row) {
        const p = hexToPixel(col, row, HEX_SIZE);
        return { x: p.x - this._centerX, z: p.y - this._centerY };
    }

    _terrainAt(col, row) {
        return this._terrain[hexKey(col, row)] || DEFAULT_TERRAIN;
    }

    async init() {
        const [THREE, controlsModule] = await Promise.all([
            import('three'),
            import('three/addons/controls/OrbitControls.js'),
        ]);
        if (this.disposed) return;
        this.THREE = THREE;

        const width = this.container.clientWidth || 1;
        const height = this.container.clientHeight || 1;
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = true;
        // P1-02 owner pass 2: soft penumbra edges + lighter shadow cores.
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.9;
        this.container.appendChild(renderer.domElement);
        renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
        this.renderer = renderer;

        const scene = new THREE.Scene();
        this._skyTexture = this._makeSkyTexture();
        scene.background = this._skyTexture;
        this.scene = scene;
        const camera = new THREE.PerspectiveCamera(50, width / height, 1, 40000);
        this.camera = camera;

        // Same mouse map as the indoor view (LEFT pan / RIGHT orbit / wheel zoom).
        const controls = new controlsModule.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.maxPolarAngle = Math.PI * 0.495; // never dive under the board
        controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
        this.controls = controls;

        // Softer rig than the indoor dungeon: flat plains facets face all
        // three lights head-on, and the first live cut proved the indoor
        // intensities blow the pastel terrain tints out to milk.
        // P1-02: lower sun (≈39° elevation) so relief facets, trees and POIs
        // cast readable shadows instead of hiding under their own footprints;
        // fill lights trimmed so the shadows read without milking the pastels.
        scene.add(new THREE.AmbientLight(0xffffff, 0.38));
        scene.add(new THREE.HemisphereLight(0xdfeaff, 0x2a2e26, 0.42));
        const dir = new THREE.DirectionalLight(0xfff1e0, 1.3);
        dir.position.set(650, 640, 460);
        dir.castShadow = true;
        dir.shadow.mapSize.set(2048, 2048);
        dir.shadow.normalBias = 1.5; // low-sun facet acne guard
        this._sun = dir;
        scene.add(dir);

        this.mapGroup = new THREE.Group();
        scene.add(this.mapGroup);
        // Patch lanes live OUTSIDE mapGroup so party/weather churn
        // never tears down (or re-frames) the terrain — the indoor
        // updateSpellOverlays camera-reset-safety lane.
        this.partyGroup = new THREE.Group();
        scene.add(this.partyGroup);
        this.weatherGroup = new THREE.Group();
        scene.add(this.weatherGroup);
        // Ruler + party-footprint + step-cost lanes live OUTSIDE mapGroup (the
        // indoor rulerGroup/overlayGroup precedent): a scene rebuild never
        // erases a measurement in flight, the bobbing party marker's float
        // never lifts the footprint anchor off its terrace, and the R12 cost
        // chips never vanish under a mid-trip rebuild.
        this.rulerGroup = new THREE.Group();
        scene.add(this.rulerGroup);
        this.footprintGroup = new THREE.Group();
        scene.add(this.footprintGroup);
        this.stepCostGroup = new THREE.Group();
        scene.add(this.stepCostGroup);

        // Pointer pick lane (plan 3d-gameplay Phase 1): hover highlight +
        // click-to-act. OrbitControls keeps left-drag pan / right-drag orbit;
        // a pointerup within a 6px threshold of its pointerdown is a CLICK,
        // anything farther is a camera gesture and never acts.
        const dom = renderer.domElement;
        dom.addEventListener('pointermove', (e) => this._handlePointerMove(e));
        dom.addEventListener('pointerdown', (e) => { this._pointerDownAt = { x: e.clientX, y: e.clientY }; });
        dom.addEventListener('pointerup', (e) => this._handlePointerUp(e));
        dom.addEventListener('pointerleave', () => {
            this._pointerDownAt = null;
            this._setHoverHex(null);
            if (this._onHover) this._onHover(null);
        });

        this._resizeObserver = new ResizeObserver(() => this._onResize());
        this._resizeObserver.observe(this.container);

        const loop = () => {
            if (this.disposed) return;
            this._raf = requestAnimationFrame(loop);
            this._animate();
            controls.update();
            this.renderer.render(scene, camera);
        };
        loop();
    }

    _onResize() {
        if (!this.renderer) return;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (!width || !height) return;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    // Benign UI animation only (bobbing marker, drifting particles) — moves
    // zero game state, per the no-game-timers policy (RAF, like the 3D indoor
    // view's damping).
    _animate() {
        // Frame-tick clock (RAF increments) instead of performance.now() —
        // keeps the eslint browser-globals list untouched. Benign UI
        // animation only (bobbing marker, drifting particles): zero game
        // state moves on this lane, per the no-game-timers policy.
        this._tick = (this._tick || 0) + 1;
        // P1-09: water sheen ripple drift — benign UI animation (zero game
        // state moves on this lane, per the no-game-timers policy).
        if (this._waterNormal) {
            this._waterNormal.offset.x = this._tick * 0.0005;
            this._waterNormal.offset.y = this._tick * 0.0003;
        }
        if (this.partyGroup.children.length > 0) {
            this.partyGroup.position.y = Math.abs(Math.sin(this._tick * 0.05)) * 3;
        }
        const pts = this._weatherPoints;
        if (pts && pts.visible) {
            const pos = pts.geometry.attributes.position;
            this._driftWeatherPoints(pos);
            pos.needsUpdate = true;
        }
    }

    // Per-kind particle drift, dispatched by kind — split out of _animate
    // (the complexity ceiling): one method per treatment, each mirroring its
    // builder 1:1. rAF-only (this loop is the caller): zero timers, zero game
    // state moves — the no-game-timers policy's benign-UI category.
    _driftWeatherPoints(pos) {
        if (this._weatherKind === 'fog') this._driftFogHaze(pos);
        else if (this._weatherKind === 'cloud') this._driftCloudShadows(pos);
        else if (this._weatherKind === 'wind') this._driftWindGusts(pos);
        else if (this._weatherKind === 'extreme') this._driftExtremeFront(pos);
        else this._driftPrecipitation(pos);
    }

    // Fog haze drifts sideways (a slow per-point sine wander, bounded by
    // integrating the sine — no fall: the band hangs over the board).
    _driftFogHaze(pos) {
        const half = (this._mapSpan || 1000) * 0.62;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i) + Math.sin(this._tick * 0.004 + i * 1.7) * 0.6;
            pos.setX(i, x > half ? -half : (x < -half ? half : x));
        }
    }

    // Cloud shadows slide slowly with a gentle sine wander (the 2D cloudDrift's
    // 25-45s traverse, in tick units) — overcast, not gale.
    _driftCloudShadows(pos) {
        const half = (this._mapSpan || 1000) * 0.62;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i) + 0.8 + Math.sin(this._tick * 0.002 + i * 2.3) * 0.25;
            pos.setX(i, x > half ? -half : (x < -half ? half : x));
        }
    }

    // Wind gusts blow fast and flat — purely lateral, no fall (wind is not
    // precipitation; the 2D windBlow's horizontal streaks).
    _driftWindGusts(pos) {
        const half = (this._mapSpan || 1000) * 0.62;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i) + 6.5;
            pos.setX(i, x > half ? -half : x);
        }
    }

    // The extreme front drives fast laterally WITH fall — wind-blown
    // precipitation (the 2D extreme-streak's gusts over the blown tint); both
    // axes wrap (lateral at the board edge, fall through the rain ceiling).
    _driftExtremeFront(pos) {
        const half = (this._mapSpan || 1000) * 0.62;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i) + 11;
            pos.setX(i, x > half ? -half : x);
            let y = pos.getY(i) - 3.5;
            if (y < 0) y = this._weatherCeil;
            pos.setY(i, y);
        }
    }

    // Rain falls fast, snow falls slow with a lateral sway (the pre-2027
    // precipitation lane, unchanged).
    _driftPrecipitation(pos) {
        const rain = this._weatherKind === 'rain';
        const fall = rain ? 9 : 1.6;
        for (let i = 0; i < pos.count; i++) {
            let y = pos.getY(i) - fall;
            if (y < 0) y = this._weatherCeil;
            pos.setY(i, y);
            if (!rain) {
                pos.setX(i, pos.getX(i) + Math.sin(this._tick * 0.02 + i) * 0.35);
            }
        }
    }

    setToggles({ showLabels, showWeather }) {
        if (showLabels !== undefined) this.showLabels = showLabels;
        if (showWeather !== undefined) this.showWeather = showWeather;
        if (this.scene) {
            [this.mapGroup, this.partyGroup].forEach((g) => {
                if (!g) return;
                g.traverse((o) => {
                    if (o.userData.isTokenLabel) o.visible = this.showLabels;
                });
            });
            if (this.weatherGroup) this.weatherGroup.visible = this.showWeather;
            this._applySceneFog();
        }
    }

    topDown() {
        if (!this.renderer) return;
        const size = this._mapSpan || 1000;
        this.camera.position.set(0, size * 1.15, 0.01);
        this.controls.target.set(0, 0, 0);
        this.controls.update();
    }

    // Keyboard camera lane (trackpad game-day, owner 2026-11-25): one step of
    // the shared pure-math driver against the LIVE camera/controls. The rAF
    // loop's controls.update() then damps it like any mouse gesture.
    stepCamera(input) {
        return applyCameraStep(this.controls, this.camera, input);
    }

    // ---- Phase-1 gameplay readability lanes (plan 3d-gameplay.md) ----------

    /** Install the hover/click callbacks (HexMap3D.jsx owns mode routing). */
    setPickHandlers({ onHover, onPick }) {
        this._onHover = onHover;
        this._onPick = onPick;
    }

    // Floor picking on the hex board: raycast the y=0 plane — the board's
    // LATTICE plane; elevation is presentation, the lattice address is what a
    // pick means — then invert through the scene's centring offset (_world is
    // the forward transform) into the board-aware nearest hex.
    _pickHexFromEvent(e) {
        if (!this.camera || !this.renderer || !this._hexCols) return null;
        const ndc = ndcFromClient(this.renderer.domElement, e.clientX, e.clientY);
        const hit = floorHit(this.THREE, this.camera, ndc, 0);
        if (!hit) return null;
        return pixelToHex(hit.x + this._centerX, hit.z + this._centerY, this._hexCols, this._hexRows);
    }

    // Phase-4 POI pick (plan 3d-gameplay.md): raycast the built POI groups —
    // the landmark models AND their floating labels are one hit target (a
    // label click is a POI click). Returns { poiId } for the nearest hit or
    // null; the COMPONENT resolves the live row from its own pois prop and
    // routes bound/enterable (the scene keeps the id ONLY — a row held here
    // would go stale between SSE edits and the next rebuild). Hidden-POI
    // culling is unchanged: LAN clients never build hidden rows
    // (_buildPois skips them), so they can never be hit.
    _pickPoiFromEvent(e) {
        if (!this.camera || !this.renderer || this._poiGroups.length === 0) return null;
        if (!this._poiRaycaster) this._poiRaycaster = new this.THREE.Raycaster();
        const ndc = ndcFromClient(this.renderer.domElement, e.clientX, e.clientY);
        this._poiRaycaster.setFromCamera(ndc, this.camera);
        const hits = this._poiRaycaster.intersectObjects(this._poiGroups, true);
        if (hits.length === 0) return null;
        let obj = hits[0].object;
        while (obj && !obj.userData.poiId) obj = obj.parent;
        return obj ? { poiId: obj.userData.poiId } : null;
    }

    _handlePointerMove(e) {
        if (this._pointerDownAt) return; // camera drag in progress — hover holds
        const hex = this._pickHexFromEvent(e);
        this._setHoverHex(hex);
        // Phase-4: a POI under the pointer rides the hover feed too — the
        // chip names the landmark (the component resolves the label) instead
        // of the bare hex address.
        const poiHit = this._pickPoiFromEvent(e);
        if (this._onHover) this._onHover(hex, e.clientX, e.clientY, poiHit ? poiHit.poiId : null);
    }

    _handlePointerUp(e) {
        const down = this._pointerDownAt;
        this._pointerDownAt = null;
        if (!down) return;
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        if (dx * dx + dy * dy > 36) return; // orbit/pan drag — not a click
        if (this._onPick) this._onPick(this._pickHexFromEvent(e), e, this._pickPoiFromEvent(e));
    }

    _setHoverHex(hex) {
        const key = hex ? hexKey(hex.col, hex.row) : null;
        if (key === this._hoverHexKey) return;
        this._hoverHexKey = key;
        const mesh = this._hoverMesh;
        if (!mesh) return;
        if (!hex) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        const { x, z } = this._world(hex.col, hex.row);
        mesh.position.set(x, this._surface(hex.col, hex.row) + HOVER_HEX_LIFT, z);
    }

    /**
     * A flat hexagonal RING frame — the hover highlight / party footprint
     * primitive: a Shape with a hexagonal hole (hexCornerOffset ring points),
     * real geometry width, because WebGL ignores linewidth and a 1px line
     * vanished at grazing orbit angles (the indoor squareFrameMesh law).
     * depthTest off + renderOrder 1001: terraced relief occludes a
     * depth-tested frame at valley hovers — the frame is a UI affordance (the
     * ruler lane's law), and the coord chip names the hex regardless. Lies on
     * the XY plane; the caller rotates/positions. frameWidth < outerRadius.
     */
    _hexFrameMesh(outerRadius, frameWidth, color, opacity) {
        const THREE = this.THREE;
        const inner = outerRadius - frameWidth;
        const ringPoints = (radius) => {
            const pts = [];
            for (let i = 0; i < 6; i++) pts.push(hexCornerOffset(i, radius));
            return pts;
        };
        const shape = new THREE.Shape();
        ringPoints(outerRadius).forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
        shape.closePath();
        const hole = new THREE.Path();
        ringPoints(inner).forEach((p, i) => (i === 0 ? hole.moveTo(p.x, p.y) : hole.lineTo(p.x, p.y)));
        hole.closePath();
        shape.holes.push(hole);
        const mesh = new THREE.Mesh(
            new THREE.ShapeGeometry(shape),
            new THREE.MeshBasicMaterial({
                color, transparent: true, opacity,
                side: THREE.DoubleSide, depthWrite: false, depthTest: false,
            }));
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = 1001;
        return mesh;
    }

    // Hover hex highlight (Phase 1): the hexagonal RING frame that tracks the
    // pointer across the board — the "which hex am I on" answer while
    // orbiting, riding the terraced surface.
    _buildHoverHex() {
        this._hoverMesh = this._hexFrameMesh(HEX_SIZE - 1, 4, HOVER_FRAME_COLOR, 0.85);
        this._hoverMesh.visible = false;
        this._hoverMesh.userData.census = { kind: 'hoverHex' };
        this.mapGroup.add(this._hoverMesh);
    }

    setHexOutline(on) {
        this._hexOutlineOn = Boolean(on);
        this._applyHexOutline();
    }

    /**
     * Move/travel-mode emphasis (owner ruling 2026-12-31, the hex twin of the
     * indoor setGridEmphasis): while a move/travel action is in flight the
     * lattice FORCES ON and brightens; clearing restores the resting toggle
     * state. The trigger (selection on / commit-off) wires in a later phase —
     * the lane + pins land now.
     */
    setHexEmphasis(active) {
        this._hexEmphasis = Boolean(active);
        this._applyHexOutline();
    }

    _applyHexOutline() {
        const show = this._hexOutlineOn || this._hexEmphasis;
        // Build-on-demand: the lattice drapes on the relief gather, so it
        // exists only post-build; a toggle that arrives pre-build is a state
        // record buildMap re-applies — never a silent no-build.
        if (show && !this._hexOutlineLines && this._relief) this._buildHexOutline();
        const lines = this._hexOutlineLines;
        if (!lines) return;
        lines.visible = show;
        const mat = lines.material;
        if (this._hexEmphasis) {
            mat.color.set(HEX_OUTLINE_EMPHASIS_COLOR);
            mat.opacity = 1;
        } else {
            mat.color.set(HEX_OUTLINE_REST_COLOR);
            mat.opacity = HEX_OUTLINE_REST_OPACITY;
        }
    }

    // The opt-in lattice (plan 3d-gameplay Phase 1 item 5): ONE merged
    // LineSegments over every hex boundary edge, deduplicated at shared
    // corners. 1px lines are acceptable HERE — an opt-in overlay the player
    // asked for, not the primary reading instrument (the hover frame + chip +
    // footprint + ruler carry the read at rest; the indoor law against 1px
    // lines governs THOSE). Vertex Y drapes on the relief mesh's OWN corner
    // elevations (aggregateCorner over the corner samples — byte-identical to
    // the mesh's corner vertices), so the lattice follows the contour
    // terraces instead of slicing through them.
    _buildHexOutline() {
        const THREE = this.THREE;
        const pos = [];
        const seen = new Set();
        for (const c of this._relief.centers.values()) {
            const corners = [];
            for (let i = 0; i < 6; i++) {
                const off = hexCornerOffset(i, HEX_SIZE);
                const k = _ckey(c.x + off.x, c.z + off.y);
                corners.push({ k, x: c.x + off.x - this._centerX, z: c.z + off.y - this._centerY });
            }
            for (let i = 0; i < 6; i++) {
                const a = corners[i];
                const b = corners[(i + 1) % 6];
                const ek = a.k < b.k ? `${a.k}|${b.k}` : `${b.k}|${a.k}`;
                if (seen.has(ek)) continue; // shared edge — drawn once
                seen.add(ek);
                const ya = this._cornerElevation(a.k);
                const yb = this._cornerElevation(b.k);
                if (ya === null || yb === null) continue; // logged inside
                pos.push(a.x, ya + HEX_OUTLINE_LIFT, a.z, b.x, yb + HEX_OUTLINE_LIFT, b.z);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
            color: HEX_OUTLINE_REST_COLOR,
            transparent: true,
            opacity: HEX_OUTLINE_REST_OPACITY,
            depthWrite: false,
        }));
        lines.visible = false;
        lines.userData.census = { kind: 'hexOutline' };
        this._hexOutlineLines = lines;
        this.mapGroup.add(lines);
    }

    // A relief corner's mesh height — the SAME aggregateCorner + quantize
    // recipe _buildRelief feeds the mesh's corner vertices. A corner the
    // relief never saw is a data error: loud refusal, never a zero-height
    // invitation to sink the lattice.
    _cornerElevation(cornerKey) {
        const samples = this._relief.corners.get(cornerKey);
        if (!samples) {
            console.error(`[hex3dScene] outline corner "${cornerKey}" missing from the relief gather — lattice edge skipped`);
            return null;
        }
        return quantizeElevation(aggregateCorner(samples).e);
    }

    /**
     * Ruler patch lane: rebuild the measure line/points/label in place.
     * Outdoor distance is HEX STEPS (offsetDistance), not feet — the
     * rulerMath 5ft/cell law is an indoor-board law and does not transfer.
     */
    setRuler({ start, end }) {
        this._rulerStart = start || null;
        this._rulerEnd = end || null;
        this._rebuildRuler();
    }

    _rebuildRuler() {
        if (!this.rulerGroup) return;
        for (const child of [...this.rulerGroup.children]) {
            this._disposeObject(child);
            this.rulerGroup.remove(child);
        }
        const start = this._rulerStart;
        if (!start) return;
        const THREE = this.THREE;
        const at = (hex) => {
            const { x, z } = this._world(hex.col, hex.row);
            return new THREE.Vector3(x, this._surface(hex.col, hex.row) + RULER_LIFT, z);
        };
        const a = at(start);
        const end = this._rulerEnd;
        if (end) {
            const b = at(end);
            const line = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([a, b]),
                new THREE.LineBasicMaterial({ color: RULER_COLOR, depthTest: false }));
            line.renderOrder = 1003;
            line.userData.census = { kind: 'rulerLine' };
            this.rulerGroup.add(line);
            const label = this._makeRulerLabel(hexRulerLabel(start, end), a.clone().add(b).multiplyScalar(0.5));
            if (label) this.rulerGroup.add(label);
        }
        for (const p of end ? [a, at(end)] : [a]) {
            const dot = new THREE.Mesh(
                // Board-scaled: a fixed radius-4 sphere is sub-pixel on a
                // 500-hex board (the ruler read as "clicks do nothing" —
                // owner report 2026-12-31). HEX_SIZE-proportioned keeps the
                // dot visible at fit zoom on every outdoor board.
                new THREE.SphereGeometry(HEX_SIZE * 0.22, 12, 12),
                new THREE.MeshBasicMaterial({ color: RULER_COLOR, depthTest: false }));
            dot.position.copy(p);
            dot.renderOrder = 1003;
            dot.userData.census = { kind: 'rulerPoint' };
            this.rulerGroup.add(dot);
        }
    }

    /**
     * Phase-4 step-cost decision face (owner ruling R12 — the 3D twin of
     * HexStepCostBadges, owner report 2026-12-31: "in 3d travel mode you do
     * not see the difficulty value on the adjacent hexes"): one chip per
     * adjacent hex while travel mode is active, gold within the day's
     * remaining budget / red over it — the players declare the next hex, so
     * every option's price is visible before anyone commits. The hook owns
     * the economics AND the BELIEVED-ring law (stepCostEntries); this lane
     * only draws. DEDUPED on a serialized key (the setOverlayPreview law):
     * travel ticks re-feed identical bytes and must never rebuild sprites.
     */
    setStepCosts(entries) {
        if (!this.stepCostGroup) return;
        const list = Array.isArray(entries) ? entries : [];
        const key = list.map((e) => `${e.hex.col},${e.hex.row}:${e.cost}:${e.exceeds ? 1 : 0}`).join('|');
        if (key === this._stepCostKey) return;
        this._stepCostKey = key;
        this._clearGroup(this.stepCostGroup);
        for (const entry of list) {
            const chip = this._makeStepCostChip(formatMoveCost(entry.cost), entry.exceeds);
            if (!chip) continue;
            const { x, z } = this._world(entry.hex.col, entry.hex.row);
            chip.position.set(x, this._surface(entry.hex.col, entry.hex.row) + chip.scale.y * 0.8, z);
            chip.userData.census = { kind: 'stepCostChip' };
            this.stepCostGroup.add(chip);
        }
    }

    // The R12 chip's 3D face: a round badge with the formatted step cost at
    // the centre — the 2D HexStepCostBadges circle+text in ONE canvas (the
    // snug-canvas law), board-proportional (the ruler/POI label law: screen-
    // constant at the default framing) and colored byte-for-byte from the 2D
    // face (gold ring / cream text within budget; red ring / pink text over).
    // Honest refusal when the host has no 2D canvas — never a silent blank.
    _makeStepCostChip(text, exceeds) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        const size = LABEL_CANVAS_HEIGHT;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            console.error('[hex3dScene] step-cost chip refused — no 2D canvas context on the host');
            return null;
        }
        const cx = size / 2;
        const r = size / 2 - 8;
        ctx.beginPath();
        ctx.arc(cx, cx, r, 0, Math.PI * 2);
        ctx.fillStyle = exceeds ? 'rgba(120, 30, 30, 0.85)' : 'rgba(40, 40, 40, 0.85)';
        ctx.fill();
        ctx.lineWidth = 7;
        ctx.strokeStyle = exceeds ? '#E05555' : '#FFD700';
        ctx.stroke();
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(text, cx, cx);
        ctx.fillStyle = exceeds ? '#FFD9D9' : '#FFF3C4';
        ctx.fillText(text, cx, cx);
        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 4;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        const h = this._labelWorldH * 1.6;
        sprite.scale.set(h, h, 1);
        sprite.renderOrder = 1002;
        return sprite;
    }

    // The ruler's label sprite (indoor _makeRulerLabel's twin): honest refusal
    // when the host has no 2D canvas — never a silent blank label.
    _makeRulerLabel(text, position) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.height = 96;
        const ctx0 = canvas.getContext('2d');
        if (!ctx0) {
            console.error('[hex3dScene] No 2D canvas context for ruler label');
            return null;
        }
        // Snug canvas (the _makeLabel law): the sprite is sized to the BOARD
        // (12% of span), so a fixed 512px canvas spent most of it on margin
        // and the glyphs read tiny at play zoom (owner report 2026-12-31).
        ctx0.font = 'bold 44px -apple-system, sans-serif';
        canvas.width = Math.ceil(ctx0.measureText(text).width) + 48;
        const ctx = canvas.getContext('2d'); // width assignment resets state
        ctx.font = 'bold 44px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(text, canvas.width / 2, 48);
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(text, canvas.width / 2, 48);
        const tex = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        // Board-proportional legibility (owner report 2026-12-31: the fixed
        // 64×12 sprite read tiny at play zoom on a 500-hex board): width =
        // 12% of the board span, height from the snug canvas aspect.
        // Pre-build headless harnesses derive the span from the board dims.
        const span = this._mapSpan
            || (this._hexCols ? this._hexCols * HEX_SIZE * Math.sqrt(3) : 0);
        const w = span * 0.12;
        const h = w * (canvas.height / canvas.width);
        sprite.scale.set(w, h, 1);
        sprite.position.copy(position).add(new THREE.Vector3(0, h * 1.1, 0));
        sprite.renderOrder = 1004;
        sprite.userData.census = { kind: 'rulerLabel' };
        return sprite;
    }

    _frameCamera(mapKey) {
        if (this._framedFor === mapKey) return;
        this._framedFor = mapKey;
        const size = this._mapSpan;
        this.camera.near = 1;
        this.camera.far = size * 10;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(size * 0.1, size * 0.36, size * 0.55);
        this.controls.target.set(0, 0, 0);
        // Keep the camera in a sane shell around the board for BOTH the wheel
        // dolly and the keyboard +/- lane (update() clamps to these).
        this.controls.minDistance = size * 0.06;
        this.controls.maxDistance = size * 3;
        this.controls.update();
        const sc = this._sun.shadow.camera;
        sc.left = -size * 0.7;
        sc.right = size * 0.7;
        sc.top = size * 0.7;
        sc.bottom = -size * 0.7;
        sc.near = 1;
        sc.far = size * 4;
        sc.updateProjectionMatrix();
    }

    // ---- labels ---------------------------------------------------------------
    _makeLabel(text) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        // Measure on the default context, then size the canvas around the text
        // so first/last glyphs never clip (resizing resets ctx state, so all
        // styling is (re)applied afterwards).
        const measureCtx = canvas.getContext('2d');
        measureCtx.font = LABEL_FONT;
        const measured = measureCtx.measureText(text).width;
        const layout = labelSpriteLayout(measured, this._labelWorldH);
        canvas.width = layout.canvasWidth;
        canvas.height = layout.canvasHeight;
        const ctx = canvas.getContext('2d');
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = LABEL_OUTLINE;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        // P1-05: backing plate under the glyphs — white text dissolves over
        // pale sky/haze/plaza without it (one plate law, all three surfaces).
        drawLabelPlate(ctx, {
            centerX: layout.centerX,
            textHalfWidth: measured / 2,
            canvasWidth: layout.canvasWidth,
            canvasHeight: layout.canvasHeight,
        });
        ctx.strokeText(text, layout.centerX, layout.centerY);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, layout.centerX, layout.centerY);
        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 4;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        sprite.scale.set(layout.spriteScaleX, layout.spriteScaleY, 1);
        sprite.renderOrder = 999;
        sprite.userData.isTokenLabel = true;
        sprite.visible = this.showLabels;
        return sprite;
    }

    // ---- disposal ---------------------------------------------------------------
    _disposeObject(obj) {
        obj.traverse((o) => {
            // POI model geometries are cache-owned and shared across
            // instances — never dispose them with a single placement.
            if (o.geometry && !o.userData.sharedPoiAsset) o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
            for (const m of mats) {
                // Sprite labels own their canvas texture; the fog haze material's
                // map is the cache-owned soft sprite (_fogHazeTexture) — never
                // disposed here, only by dispose().
                if (o.isSprite && m.map) m.map.dispose();
                m.dispose();
            }
        });
    }

    _clearGroup(group) {
        for (const child of [...group.children]) {
            group.remove(child);
            this._disposeObject(child);
        }
    }

    // P1-09: relief kit from public/models/textures — detail grain tiles the hex
    // terrain in world space (UV = world/64) to break the flat-fill read; water
    // ripples scroll on the lake sheen for living water. Linear color space
    // (relief, not colour); RepeatWrapping for tiling.
    _loadReliefKit() {
        if (this._reliefKit) return this._reliefKit;
        const THREE = this.THREE;
        const loader = new THREE.TextureLoader();
        const load = (url) => new Promise((resolve) => {
            loader.load(url, (tex) => {
                tex.colorSpace = THREE.NoColorSpace;
                tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                tex.anisotropy = 8;
                resolve(tex);
            }, undefined, () => {
                console.error(`[hex3dScene] relief texture "${url}" failed — that surface keeps its flat-shaded read`);
                resolve(null);
            });
        });
        this._reliefKit = Promise.all([
            load('/models/textures/detail_grain_normal.png'),
            load('/models/textures/detail_grain_roughness.png'),
            load('/models/textures/water_ripples_normal.png'),
        ]).then(([grainNormal, grainRough, waterNormal]) => ({ grainNormal, grainRough, waterNormal }));
        return this._reliefKit;
    }

    // ---- build ------------------------------------------------------------------
    // Resolves `true` ONLY when this generation fully populated the scene.
    // Renderer-less, superseded (a newer buildGen started), and disposed
    // builds resolve `false` — the HexMap3D dev-handle readiness gate mounts
    // globalThis.__hexmap3d only after the first `true` (twin of the indoor
    // map3dScene.js contract, run BF 2026-12-06).
    async buildMap(data) {
        if (!this.renderer) return false;
        const gen = ++this.buildGen;
        const { hexCols, hexRows, terrain, rivers, roads, pois, isLocalhost } = data;
        this._hexCols = hexCols;
        this._hexRows = hexRows;
        this._terrain = terrain || {};
        // P1-09: relief kit is fire-and-apply (never blocks the build — the
        // headless stubs' loaders are inert and an await would hang the lane);
        // the relief/water lanes attach it when it resolves.
        this._loadReliefKit();

        const dims = getHexGridPixelDimensions(hexCols, hexRows, HEX_SIZE);
        this._centerX = dims.centerX;
        this._centerY = dims.centerY;
        this._mapSpan = Math.max(dims.width, dims.height);
        this._labelWorldH = labelHeightForSpan(this._mapSpan);

        this._clearGroup(this.mapGroup);
        this._terrainMesh = null;
        // Phase-1 lanes die with the clear: the hover frame + lattice are
        // rebuilt for the NEW relief (and the stale hover key must not
        // suppress the fresh mesh's first show).
        this._hoverMesh = null;
        this._hoverHexKey = null;
        this._hexOutlineLines = null;
        // Phase-4 pick lane: the POI groups die with the clear (stale ids
        // would raycast against a board that no longer exists).
        this._poiGroups = [];
        this._buildBackdrop();
        this._buildRelief();
        this._buildSkirt();
        this._buildWater();
        this._buildDecorations();
        this._buildHoverHex();
        this._buildRivers(rivers);
        this._buildRoads(roads);
        await this._buildPois(pois, isLocalhost, gen);
        if (gen !== this.buildGen || this.disposed) return false;
        // Re-apply the lattice state against the NEW relief (a toggle set
        // pre-build materializes here — never a silent no-build).
        this._applyHexOutline();
        this._frameCamera(`${hexCols}x${hexRows}`);
        return true;
    }

    // Dev-only automation handle (backlog 2026-11-10 HD), twin of
    // Map3DScene.getCensus: reads the LIVE scene graph every call (patch
    // lanes — party/weather — and rebuilds show through with no
    // remount). Hex3DScene.jsx exposes it as globalThis.__hexmap3d behind
    // import.meta.env.DEV, mounted only after the first successful buildMap
    // (see buildMap's boolean contract above). `hexes` counts the relief mesh's per-hex centers;
    // `pois` is a POI-type→placement map; tree/peak lanes are instanced meshes
    // whose census is the instance count.
    getCensus() {
        const census = {
            hexes: this._relief ? this._relief.centers.size : 0,
            ground: 0,
            terrain: 0,
            trees: 0,
            peaks: 0,
            rivers: 0,
            riverHexes: this._riverHexes,
            roads: 0,
            pois: {},
            party: this.partyGroup && this.partyGroup.children.length > 0 ? 1 : 0,
            // Verbatim doc condition when the weather object carries one
            // ("clear", "storm"); otherwise the visual bucket (icon-derived
            // rain/snow/fog or null) — see setWeather.
            weather: this._weatherCondition || this._weatherKind,
            // Phase-1 readability lanes (plan 3d-gameplay.md): hover hex
            // highlight, opt-in lattice, party cell footprint, ruler lane.
            // Unknown kinds NaN this object, so every tagged kind gets a seed.
            hoverHex: 0,
            hexOutline: 0,
            partyFootprint: 0,
            rulerLine: 0,
            rulerPoint: 0,
            rulerLabel: 0,
            // Phase-4 step-cost decision face (R12): one chip per adjacent
            // hex while travel is active.
            stepCostChip: 0,
            // Fog haze lane (backlog 2026-12-31): the over-board fog Points
            // cloud — 1 while weather buckets to fog, 0 for every other sky
            // (the rain/snow Points stay untagged; this kind is the fog
            // treatment's census face).
            fogHaze: 0,
            // Parity treatment lanes (owner decision 2027-01-01): one census
            // kind per new treatment — the cloudy shadow drift, the wind gust
            // streaks, the extreme storm front. Each reads 1 while its weather
            // buckets to that kind and 0 for every other sky (the rain/snow
            // Points stay untagged, as before).
            cloudDrift: 0,
            windStreaks: 0,
            extremeStreaks: 0,
        };
        const visit = (obj) => {
            const tag = obj.userData.census;
            if (!tag) return;
            if (tag.kind === 'poi') {
                census.pois[tag.type] = (census.pois[tag.type] || 0) + 1;
            } else {
                census[tag.kind] += obj.isInstancedMesh ? obj.count : 1;
            }
        };
        if (this.mapGroup) this.mapGroup.children.forEach(visit);
        if (this.footprintGroup) this.footprintGroup.children.forEach(visit);
        if (this.rulerGroup) this.rulerGroup.children.forEach(visit);
        if (this.stepCostGroup) this.stepCostGroup.children.forEach(visit);
        // The weather lane's census face: the fog haze and the three parity
        // treatments (cloudDrift/windStreaks/extremeStreaks) are tagged; the
        // rain/snow Points carry no kind, so this traversal never changes a
        // rain/snow census.
        if (this.weatherGroup) this.weatherGroup.children.forEach(visit);
        return census;
    }

    _buildBackdrop() {
        const THREE = this.THREE;
        const size = this._mapSpan * 2 * GROUND_HALF_SPAN;
        // Segmented so the rim fade has vertices to carry the gradient: a
        // single quad cannot express a radial vertex-colour falloff.
        const geo = new THREE.PlaneGeometry(size, size, 48, 48);
        const pos = geo.attributes.position;
        // palette 1: the table seam must round-trip to the SAME space as the
        // backdrop texture (which carries no terrain PALETTE darkening).
        const centre = linearRgb(hexToRgb(GROUND), 1);
        const rim = linearRgb(hexToRgb(SKY_HORIZON), 1);
        const col = new Float32Array(pos.count * 3);
        const half = size / 2;
        for (let i = 0; i < pos.count; i++) {
            // Plane-local XY before the -90° X rotation; radius is euclidean
            // (circular falloff) clamped at the rim stop.
            const gx = pos.getX(i);
            const gy = pos.getY(i);
            const r = Math.min(1, Math.hypot(gx, gy) / half);
            const t0 = Math.max(0, (r - GROUND_FADE_START) / (1 - GROUND_FADE_START));
            const k = t0 * t0 * (3 - 2 * t0); // smoothstep: table stays table, rim melts
            // P1-01: deterministic two-octave jitter so the unlit table reads as
            // earth, not flat paint (hashes of plane-local coords — stable per board).
            const u = gx / half;
            const v = gy / half;
            const hl = Math.sin(u * 7.3 + v * 5.1) * 43758.5453;
            const hh = Math.sin(u * 61.7 + v * 53.3) * 43758.5453;
            const j = 1 + ((hl - Math.floor(hl)) - 0.5) * 2 * GROUND_JITTER_LOW
                      + ((hh - Math.floor(hh)) - 0.5) * 2 * GROUND_JITTER_HIGH;
            col[i * 3] = (centre.r + (rim.r - centre.r) * k) * j;
            col[i * 3 + 1] = (centre.g + (rim.g - centre.g) * k) * j;
            col[i * 3 + 2] = (centre.b + (rim.b - centre.b) * k) * j;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        // UNLIT on purpose: a lit surface's albedo would clip before reaching
        // the sky's horizon luminance, leaving a seam step no constant can
        // fix. Unlit vertex colours round-trip to the backdrop's own space,
        // so the rim fade meets the sky hue-matched at every orbit angle.
        const ground = new THREE.Mesh(
            geo,
            new THREE.MeshBasicMaterial({ vertexColors: true }));
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = SKIRT_BOTTOM_Y;
        ground.userData.census = { kind: 'ground' };
        this.mapGroup.add(ground);
    }

    // Vertical sky gradient (zenith band → horizon tone) as the screen-space
    // backdrop: at tabletop pitch the true horizon sits above the frame, so
    // this backdrop IS the sky behind the board. The horizon stop lands at
    // 10% of frame height so the backdrop hue-matches the table rim's fade
    // target (SKY_HORIZON) exactly where the two meet.
    _makeSkyTexture() {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.width = 2;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;
        for (const stop of skyGradientStops()) grad.addColorStop(stop.offset, css(stop.color));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }

    // Diorama skirt (item 10): extrude the relief mesh's open rim down to the
    // ground plane so the board reads as a solid slab sitting on the table
    // instead of a floating sheet over a void. The side walls carry two
    // vertex-colour strata (soil over deep rock) — geology, not a black slab.
    _buildSkirt() {
        const THREE = this.THREE;
        if (!this._terrainMesh) return;
        const pos = this._terrainMesh.geometry.attributes.position;
        const counts = edgeFaceCounts(this._terrainMesh.geometry.index.array);
        const p = [];
        const col = [];
        const idx = [];
        const top = linearRgb(hexToRgb(SKIRT_STRATA_TOP));
        const bottom = linearRgb(hexToRgb(SKIRT_STRATA_BOTTOM));
        for (const [key, n] of counts) {
            if (n !== 1) continue; // interior edges are shared by two faces
            const [ai, bi] = key.split('|').map(Number);
            const base = p.length / 3;
            p.push(
                pos.getX(ai), pos.getY(ai), pos.getZ(ai),
                pos.getX(bi), pos.getY(bi), pos.getZ(bi),
                pos.getX(bi), SKIRT_BOTTOM_Y, pos.getZ(bi),
                pos.getX(ai), SKIRT_BOTTOM_Y, pos.getZ(ai));
            for (const c of [top, top, bottom, bottom]) col.push(c.r, c.g, c.b);
            idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
        if (idx.length === 0) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        // DoubleSide: the rim winding follows the relief triangles, which do
        // not carry an outward-normal contract of their own.
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 1,
            flatShading: true,
            side: THREE.DoubleSide,
        }));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.mapGroup.add(mesh);
    }

    // Surface height the patch lanes stand on — byte-identical to the mesh's
    // center-vertex height, so roads/rivers/POIs/tokens never sink into or
    // float above the terraced topography.
    _surface(col, row) {
        return quantizeElevation(elevationAt(this._terrainAt(col, row), col, row, this._terrain));
    }

    // The topographic surface: one triangulated mesh (6 triangles per hex),
    // center vertices at the hex's terraced elevation and shared corner
    // vertices at the averaged elevation of the ≤3 hexes meeting there.
    // Quantised heights make every terrace edge a contour line; vertex
    // colours blend terrain tints across borders and darken alternate bands.
    _buildRelief() {
        const THREE = this.THREE;
        this._relief = collectRelief(this._hexCols, this._hexRows, this._terrain);
        const { centers, corners } = this._relief;
        const cornerInfo = new Map();
        for (const [k, samples] of corners) {
            const { e, rgb } = aggregateCorner(samples);
            cornerInfo.set(k, {
                x: samples[0].x, z: samples[0].z,
                y: quantizeElevation(e),
                rgb,
            });
        }

        // P1-09c: vertex/index arrays come from the module builder — the relief
        // cell logic (subdivision + crease duplication + downward-biased
        // midpoints) lives there so this method stays under its ratchet.
        const { pos, col, idx } = buildReliefArrays(
            centers, cornerInfo, corners, this._centerX, this._centerY);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        // P1-09: world-space UVs (one tile = 64 world units) so the detail-grain
        // relief tiles continuously across the whole board instead of per-hex.
        const positionAttr = geo.attributes.position;
        const uvArr = new Float32Array(positionAttr.count * 2);
        for (let i = 0; i < positionAttr.count; i += 1) {
            uvArr[i * 2] = positionAttr.getX(i) / 64;
            uvArr[i * 2 + 1] = positionAttr.getZ(i) / 64;
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        // FLAT shading: smooth normals blended across the step between contour
        // bands and smeared the elevation into a soft gradient (the "haze" the
        // front skirt showed). Per-face normals give crisp stacked-contour
        // topography. flatShading derives these in-shader, so the shared
        // indexed geometry stays.
        const terrainMat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.92,
            // P1-09c: SMOOTH shading over the subdivided fan — flat facets were
            // the jagged read; contour steps stay crisp via the per-side corner
            // duplication, so smooth normals cannot smear them.
            flatShading: false,
        });
        // P1-09: the grain kit modulates light on the flat fills — per-hex tint
        // and the terrace law stay untouched (the kit is relief, not colour).
        // Attaches when the kit resolves (never blocks the build).
        this._loadReliefKit().then((k) => {
            if (this.disposed || !k.grainNormal) return;
            terrainMat.normalMap = k.grainNormal;
            // P1-09c: 0.6 read as a whisper at board zoom — 0.9 gives the
            // fills visible surface tooth without turning them to gravel.
            terrainMat.normalScale.set(0.9, 0.9);
            terrainMat.roughnessMap = k.grainRough;
            terrainMat.needsUpdate = true;
        });
        const mesh = new THREE.Mesh(geo, terrainMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.census = { kind: 'terrain' };
        this._terrainMesh = mesh;
        this.mapGroup.add(mesh);
    }

    // Forest trees, hill ridges and mountain snow caps sit exactly on the
    // terraced surface (same quantizeElevation the mesh uses at hex centers).
    // Every decoration is noise-jittered (girth, height, yaw) so nothing
    // repeats as a perfect solid of revolution — the terrain already reads as
    // hand-sculpted relief, and the props have to match that.
    _buildDecorations() {
        const THREE = this.THREE;
        const place = (geo, colorHex, items, rough = 0.9, vertexColors = false) => {
            if (items.length === 0) return null;
            const mat = new THREE.MeshStandardMaterial({
                color: vertexColors ? 0xffffff : colorHex,
                roughness: rough,
                flatShading: true,
                vertexColors,
            });
            const inst = new THREE.InstancedMesh(geo, mat, items.length);
            items.forEach((it, i) => {
                inst.setMatrixAt(i, this._instanceMatrix(it));
            });
            inst.castShadow = true;
            inst.receiveShadow = true;
            inst.instanceMatrix.needsUpdate = true;
            this.mapGroup.add(inst);
            return inst;
        };
        const trees = [];
        const peaks = [];
        for (const c of this._relief.centers.values()) {
            const h = quantizeElevation(c.e);
            const x = c.x - this._centerX;
            const z = c.z - this._centerY;
            const n = noiseAt(c.col * 3 + 17, c.row * 5 - 11); // per-hex prop seed
            const yaw = n * Math.PI * 2;
            if (c.id === 'forest') {
                trees.push({ x, y: h + 8, z, s: 0.8 + n * 0.5, qy: yaw });
            } else if (c.id === 'hills') {
                // No props: the terraced contour relief IS the hill. Mound
                // props sat on top of the terrace as lit discs and read as
                // foreign objects (live-pass feedback 2026-11-05).
            } else if (c.id === 'mountains') {
                const s = 0.85 + n * 0.5;
                peaks.push({ x, y: h, z, s, qy: yaw });
                // P1-09c: 1–2 seeded satellite lobes per massif — overlapping
                // crags read as a ridge, not one lathe-perfect cone (the
                // owner's "less cone shaped"). Same baked-snow geometry, so the
                // snowline still follows whatever height the rock reaches.
                const lobes = 1 + Math.floor(noiseAt(c.col * 23 + 5, c.row * 37 - 9) * 2);
                for (let li = 0; li < lobes; li++) {
                    const la = noiseAt(c.col * 41 + li * 13, c.row * 43 - li * 7) * Math.PI * 2;
                    const lr = 20 + noiseAt(c.col - li * 17, c.row + li * 29) * 14;
                    peaks.push({
                        x: x + Math.cos(la) * lr, y: h, z: z + Math.sin(la) * lr,
                        s: 0.45 + noiseAt(c.col + li * 31, c.row - li * 11) * 0.3,
                        sy: 0.7 + noiseAt(c.col - li * 23, c.row + li * 41) * 0.4,
                        qy: yaw * (1.3 + li * 0.9),
                    });
                }
            }
        }
        const treeLane = place(this._jitteredCone(1, 9, 17, { segs: 7 }), 0x2D5E37, trees);
        if (treeLane) treeLane.userData.census = { kind: 'trees' };
        const peakLane = place(this._mountainGeometry(), 0xA8A89C, peaks, 0.95, true);
        if (peakLane) peakLane.userData.census = { kind: 'peaks' };
    }

    _instanceMatrix(it) {
        const THREE = this.THREE;
        this._m = this._m || new THREE.Matrix4();
        this._q = this._q || new THREE.Quaternion();
        this._p = this._p || new THREE.Vector3();
        this._s = this._s || new THREE.Vector3();
        this._e = this._e || new THREE.Euler();
        if (it.qy) this._e.set(0, it.qy, 0);
        else this._e.set(0, 0, 0);
        this._q.setFromEuler(this._e);
        this._p.set(it.x, it.y, it.z);
        const s = it.s ?? 1;
        this._s.set((it.sx ?? 1) * s, (it.sy ?? 1) * s, (it.sz ?? 1) * s);
        return this._m.compose(this._p, this._q, this._s);
    }

    // Cone (or blunt-tipped frustum) whose base ring / girth / height are
    // deterministic-noise jittered — removes the "lathe-perfect cone" game-
    // token silhouette. A blunt rTop gives craggy flat summits that snow can
    // actually sit on.
    _jitteredCone(seed, r, h, { segs = 7, rTop = 0, amp = 0.25 } = {}) {
        const THREE = this.THREE;
        const geo = rTop > 0
            ? new THREE.CylinderGeometry(rTop, r, h, segs, 2)
            : new THREE.ConeGeometry(r, h, segs, 2);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);
            if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) continue; // apex
            const n1 = noiseAt(Math.round(x * 13 + seed * 31), Math.round(z * 17 - seed * 13));
            const n2 = noiseAt(Math.round(z * 11 + seed * 7), Math.round(x * 19 + seed * 3));
            // amp 0.25 reproduces the old 0.75..1.25 girth exactly; massifs
            // pass a wider amp so crags read irregular, not lathe-turned.
            const k = (1 - amp) + n1 * amp * 2;
            pos.setX(i, x * k);
            pos.setZ(i, z * ((1 - amp) + n2 * amp * 2));
            pos.setY(i, y * (0.85 + n1 * 0.4));
        }
        geo.computeVertexNormals();
        geo.translate(0, -2, 0); // bury the jittered base rim into the terrace
        return geo;
    }

    // Craggy peak with the snowline BAKED into vertex colours: tinting the
    // real (jittered) summit surface instead of dropping a separate snow blob
    // on top means snow can never float or sink — it follows whatever height
    // the rock actually reaches.
    _mountainGeometry() {
        const THREE = this.THREE;
        // A ROOTED massif: the cone's skirt runs ~60 units below the hex
        // surface — deeper than the terrace step down to the neighbouring
        // hills (~48) — so no part of the rim ever overhangs lower ground
        // (that overhang was the "floating boulder" look). Only the rocky
        // crest (+1..+14 after jitter) emerges above the surface (y=0).
        const geo = this._jitteredCone(2, 40, 60, { segs: 8, rTop: 6, amp: 0.4 });
        geo.translate(0, -22, 0);
        const pos = geo.attributes.position;
        const base = linearRgb(hexToRgb(parseInt((TERRAIN_LOOKUP.mountains?.fill || '#8B8B7A').slice(1), 16)));
        const rock = linearRgb({ r: 0x95, g: 0x95, b: 0x89 }); // barely a step above the terrace
        const snow = linearRgb({ r: 0xF2, g: 0xF5, b: 0xFA });
        const baseV = [base.r, base.g, base.b];
        const rockV = [rock.r, rock.g, rock.b];
        const snowV = [snow.r, snow.g, snow.b];
        const col = new Float32Array(pos.count * 3);
        // Instance sits AT the surface, so local y=0 is exactly the terrace
        // line: colour starts as the terrain tint there and grows into rock,
        // with snow on the crest — the seam can never be a hard edge.
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i);
            // Gentle ramp: terrain tint at the surface easing into rock only
            // near the crest (smoothstep keeps the transition free of a band).
            const u = Math.max(0, Math.min(1, y / 13));
            const tRock = u * u * (3 - 2 * u);
            const tSnow = Math.max(0, Math.min(1, (y - 4) / 8));
            for (let c = 0; c < 3; c++) {
                const lower = baseV[c] + (rockV[c] - baseV[c]) * tRock;
                col[i * 3 + c] = lower + (snowV[c] - lower) * tSnow;
            }
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return geo;
    }

    _curveThrough(points) {
        const THREE = this.THREE;
        if (points.length < 2) return null;
        return new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    }

    // SVG-pixel → world coords (the winding lanes hand back 2D-space points;
    // _world() takes hex coords, this takes the meandered pixels).
    _worldPixel(px, py) {
        return { x: px - this._centerX, z: py - this._centerY };
    }

    // Flat ribbon laid along a curve (items 11/12): rivers and roads read as
    // water/road BANDS on the terrain, not round pipes — a pipe silhouette
    // from the side and a bare polyline from above were both audit findings.
    // Vertices step left/right of the in-XZ tangent; the curve's y (per
    // waypoint source-hex surface) drapes the band over contour terraces.
    // DoubleSide: the strip winding follows the path direction, which carries
    // no outward-normal contract.
    _ribbonGeometry(curve, halfWidth, samples) {
        const THREE = this.THREE;
        const pts = curve.getPoints(samples);
        const pos = [];
        const idx = [];
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            const prev = pts[Math.max(0, i - 1)];
            const next = pts[Math.min(pts.length - 1, i + 1)];
            let tx = next.x - prev.x;
            let tz = next.z - prev.z;
            const len = Math.hypot(tx, tz) || 1;
            tx /= len;
            tz /= len;
            const px = -tz;
            const pz = tx;
            pos.push(p.x + px * halfWidth, p.y, p.z + pz * halfWidth);
            pos.push(p.x - px * halfWidth, p.y, p.z - pz * halfWidth);
            if (i > 0) {
                const a = (i - 1) * 2;
                idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
        }
        // P1-04: joint cap discs. An offset strip cracks at every bend where
        // adjacent quads twist — a hairline gap exposing the ground below.
        // A flat disc per sample fills every crack; the disc sits a hair ABOVE
        // the strip (a below-surface fill sits in the strip's own shadow and
        // still reads as a crack) with a per-sample stagger so overlapping
        // discs are never coplanar. On straight runs the 0.02 lift is invisible.
        const CAP_SEGMENTS = 10;
        const CAP_LIFT = 0.02;
        // 0.94 radius: the strip's straight edges are chords of the disc circle,
        // so a full-radius rim peeks out between samples as a serrated edge at
        // bends; 0.94 keeps the rim tucked under while still filling the twist
        // crack at the inner edge.
        const CAP_RADIUS = halfWidth * 0.94;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            const y = p.y + CAP_LIFT + i * 0.001;
            const c = pos.length / 3;
            pos.push(p.x, y, p.z);
            for (let s = 0; s < CAP_SEGMENTS; s++) {
                const a = (s / CAP_SEGMENTS) * Math.PI * 2;
                pos.push(p.x + Math.cos(a) * CAP_RADIUS, y, p.z + Math.sin(a) * CAP_RADIUS);
            }
            for (let s = 0; s < CAP_SEGMENTS; s++) {
                idx.push(c, c + 1 + s, c + 1 + ((s + 1) % CAP_SEGMENTS));
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo;
    }

    // One ribbon mesh per point series (the lift is baked into the points).
    // yEps lifts a ribbon a hair above the previous one in the same lane so
    // segment-end extensions (below) overlap without coplanar z-fighting.
    _ribbon(pts, halfWidth, color, { roughness = 1, census = null, yEps = 0 } = {}) {
        const THREE = this.THREE;
        // P1-04: extend the series past both ends along the terminal tangent so
        // consecutive segments overlap at junctions instead of opening a wedge
        // gap where the background shows through.
        const ext = pts.slice();
        const first = pts[0];
        const second = pts[1];
        const last = pts[pts.length - 1];
        const penult = pts[pts.length - 2];
        if (second) {
            const dx = first.x - second.x;
            const dz = first.z - second.z;
            const l = Math.hypot(dx, dz) || 1;
            ext.unshift({ x: first.x + (dx / l) * halfWidth, y: first.y, z: first.z + (dz / l) * halfWidth });
        }
        if (penult) {
            const dx = last.x - penult.x;
            const dz = last.z - penult.z;
            const l = Math.hypot(dx, dz) || 1;
            ext.push({ x: last.x + (dx / l) * halfWidth, y: last.y, z: last.z + (dz / l) * halfWidth });
        }
        const lifted = yEps ? ext.map((p) => ({ x: p.x, y: p.y + yEps, z: p.z })) : ext;
        const curve = this._curveThrough(lifted);
        if (!curve) return null;
        const mesh = new THREE.Mesh(
            this._ribbonGeometry(curve, halfWidth, pts.length * 3),
            new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide }));
        mesh.receiveShadow = true;
        if (census) mesh.userData.census = census;
        this.mapGroup.add(mesh);
        return mesh;
    }

    // Lake/sea surface (item 12): water hexes get a flat sheen plane a hair
    // above their terrace — low roughness catches the sun so water reads as
    // water, while the relief mesh's snapped water corners (aggregateCorner)
    // give it a crisp shoreline instead of the old blurry blob.
    _buildWater() {
        const THREE = this.THREE;
        // P1-09c: ONE flat sea/lake plane at a single water level replaces the
        // per-hex fans. The fans (sealed to the relief's corner ring by P1-04)
        // tilted every shoreline hex a little differently — the water surface
        // read uneven hex to hex (owner catch). A single plane is perfectly
        // even: land terraces above water level hide it everywhere except true
        // water, and the waterline falls on the land slope exactly where the
        // surface crosses water+lift. The P1-04 occlusion law survives: river
        // ribbons over water hexes still sink BELOW this plane.
        const level = quantizeElevation(TERRAIN_BASE.water) + WATER_LIFT;
        const dims = getHexGridPixelDimensions(this._hexCols, this._hexRows, HEX_SIZE);
        const waterMat = new THREE.MeshStandardMaterial({
            color: RIVER_WATER,
            roughness: 0.15,
            metalness: 0.05,
            side: THREE.DoubleSide,
        });
        // P1-09: rippled relief on the sheen, scrolled in _animate for living
        // water; attaches when the kit resolves (never blocks the build). The
        // repeat is water-only, so setting it on the shared tex is safe.
        this._loadReliefKit().then((k) => {
            if (this.disposed || !k.waterNormal) return;
            waterMat.normalMap = k.waterNormal;
            waterMat.normalMap.repeat.set(4, 4);
            waterMat.normalScale.set(0.35, 0.35);
            waterMat.needsUpdate = true;
            this._waterNormal = waterMat.normalMap;
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(dims.width, dims.height), waterMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = level;
        mesh.receiveShadow = true;
        this.mapGroup.add(mesh);
    }

    _buildRivers(rivers) {
        const THREE = this.THREE;
        const chains = chainRiverHexes(rivers, this._hexCols, this._hexRows);
        // Census semantics: the raw chains partition the doc's unique river
        // keys and EVERY member gets geometry below, so the raw sum is the
        // honest built-hex count. A branching chain contributes its whole
        // network — the old post-orderHexPath sum dropped every hex past a
        // junction (bug-river-branches-dropped-by-orderHexPath).
        this._riverHexes = chains.reduce((n, chain) => n + chain.length, 0);
        // Owner law 2026-12-10: a river hex whose stored terrain is water sits
        // under the lake sheen plane, not over it (the 3D twin of the 2D
        // WaterLayer-above-RiverLayer occlusion).
        const underWater = (col, row) => this._terrain[hexKey(col, row)] === 'water';
        for (const chain of chains) {
            if (chain.length === 1) {
                const { x, z } = this._world(chain[0].col, chain[0].row);
                const pool = new THREE.Mesh(
                    new THREE.SphereGeometry(5.5, 12, 8),
                    new THREE.MeshStandardMaterial({ color: RIVER_WATER, roughness: 0.2, metalness: 0.1 }));
                pool.position.set(
                    x,
                    this._surface(chain[0].col, chain[0].row)
                        + (underWater(chain[0].col, chain[0].row) ? POOL_Y_UNDER_WATER : 1),
                    z);
                pool.scale.y = 0.35;
                pool.userData.census = { kind: 'rivers' };
                this.mapGroup.add(pool);
                continue;
            }
            // One ribbon pair per corridor segment: a branching chain renders
            // each tributary; segments share junction hexes so the network
            // stays connected. A plain chain decomposes to exactly one
            // segment. Shape rides the SAME winding waypoints as the 2D
            // RiverLayer (windAmount 12), so top-down and side views agree
            // with the 2D board's curve.
            decomposeHexChain(chain).forEach((segment, segIdx) => {
                const wps = windingWaypoints(segment, HEX_SIZE, RIVER_WIND);
                if (wps.length < 2) return;
                const bankPts = wps.map((w) => {
                    const { x, z } = this._worldPixel(w.x, w.y);
                    return {
                        x,
                        y: this._surface(w.col, w.row)
                            + (underWater(w.col, w.row) ? RIVER_BANK_Y_UNDER_WATER : RIVER_BANK_Y),
                        z,
                    };
                });
                const waterPts = wps.map((w) => {
                    const { x, z } = this._worldPixel(w.x, w.y);
                    return {
                        x,
                        y: this._surface(w.col, w.row)
                            + (underWater(w.col, w.row) ? RIVER_WATER_Y_UNDER_WATER : RIVER_WATER_Y),
                        z,
                    };
                });
                // Bank underneath, water on top — the 2D river look law's 3D
                // twin (wider dark stroke under the brighter water stroke).
                this._ribbon(bankPts, RIVER_BANK_HALF, RIVER_BANK, { yEps: segIdx * 0.02 });
                this._ribbon(waterPts, RIVER_WATER_HALF, RIVER_WATER,
                    { roughness: 0.25, census: { kind: 'rivers' }, yEps: segIdx * 0.02 });
            });
        }
    }

    _buildRoads(roads) {
        (roads || []).forEach((road, roadIdx) => {
            if (!road || !road.hexes || road.hexes.length < 2) return;
            const hexes = road.hexes.filter(isValidHexKey).map((k) => {
                const [col, row] = k.split(',').map(Number);
                return { col, row };
            });
            if (hexes.length < 2) return;
            // Road shape law parity: RoadLayer draws windAmount 10 through the
            // same waypoints, so the 3D ribbon follows the 2D road's curve
            // instead of the old straight hex-center polyline.
            const wps = windingWaypoints(hexes, HEX_SIZE, ROAD_WIND);
            if (wps.length < 2) return;
            const bedPts = wps.map((w) => {
                const { x, z } = this._worldPixel(w.x, w.y);
                return { x, y: this._surface(w.col, w.row) + ROAD_BED_Y, z };
            });
            const mainPts = wps.map((w) => {
                const { x, z } = this._worldPixel(w.x, w.y);
                return { x, y: this._surface(w.col, w.row) + ROAD_MAIN_Y, z };
            });
            this._ribbon(bedPts, ROAD_BED_HALF, ROAD_BED, { yEps: roadIdx * 0.02 });
            this._ribbon(mainPts, ROAD_MAIN_HALF, ROAD_COLOR,
                { census: { kind: 'roads' }, yEps: roadIdx * 0.02 });
        });
    }

    // Mirrors POILayer.jsx:29 — players never see hidden POIs; the GM sees
    // them dimmed. Procedural primitives paint immediately; the Blender GLB
    // for the type swaps in as soon as it loads (per-type cache, so re-builds
    // are instant). Unknown types / failed loads keep the primitives.
    async _buildPois(pois, isLocalhost, gen) {
        const placed = [];
        for (const poi of pois || []) {
            if (!isLocalhost && poi.visible === false) continue;
            const { group, label } = this._buildPoiPlaceholder(poi, isLocalhost);
            group.userData.census = { kind: 'poi', type: poi.type };
            // Phase-4 pick lane: the id is the ONLY row data the scene keeps
            // (the component resolves the live row — a scene-held row would
            // go stale between SSE edits and the next rebuild).
            group.userData.poiId = poi.id;
            this._poiGroups.push(group);
            this.mapGroup.add(group);
            if (poiModelHref(poi.type)) {
                placed.push({ type: poi.type, group, label, dimmed: isLocalhost && poi.visible === false });
            }
        }
        if (placed.length === 0) return;
        await Promise.all(placed.map(async (p) => {
            p.model = await this._loadPoiModel(p.type);
        }));
        if (gen !== this.buildGen || this.disposed) return;
        for (const p of placed) this._swapInPoiModel(p);
    }

    // Primitive stand-in group (cone/box/cylinder recipe + floating label).
    _buildPoiPlaceholder(poi, isLocalhost) {
        const THREE = this.THREE;
        const group = new THREE.Group();
        let top = 0;
        for (const part of poiShapeSpec(poi.type)) {
            let geo;
            if (part.shape === 'cone') geo = new THREE.ConeGeometry(part.r, part.h, 6);
            else if (part.shape === 'cylinder') geo = new THREE.CylinderGeometry(part.r, part.r, part.h, 10);
            else geo = new THREE.BoxGeometry(part.w, part.h, part.d);
            const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: part.color, roughness: 0.85 }));
            mesh.position.set(part.x || 0, part.cy, part.z || 0);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            top = Math.max(top, part.cy + part.h / 2);
        }
        const label = this._makeLabel(poi.label || poi.type);
        label.position.y = top + 12;
        group.add(label);
        const { x, z } = this._world(poi.col, poi.row);
        group.position.set(x, this._surface(poi.col, poi.row), z);
        if (isLocalhost && poi.visible === false) this._setDimmed(group);
        return { group, label };
    }

    _swapInPoiModel(p) {
        if (!p.model) return;
        const instance = this._instantiatePoiModel(p.model);
        if (!instance) return;
        // Drop the primitive stand-ins (everything except the label sprite).
        for (const child of [...p.group.children]) {
            if (child === p.label) continue;
            p.group.remove(child);
            this._disposeObject(child);
        }
        p.group.add(instance.root);
        p.label.position.y = instance.height + 12;
        if (p.dimmed) this._setDimmed(instance.root);
    }

    async _loadPoiModel(type) {
        const href = poiModelHref(type);
        if (!href) return null;
        if (!POI_MODEL_CACHE.has(type)) {
            POI_MODEL_CACHE.set(type, (async () => {
                try {
                    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
                    const gltf = await new GLTFLoader().loadAsync(href);
                    return gltf.scene;
                } catch (err) {
                    console.error(`[hex3dScene] POI model load failed for ${href}:`, err);
                    return null;
                }
            })());
        }
        const root = await POI_MODEL_CACHE.get(type);
        return root || null;
    }

    // Clone the cached template for one placement: shared (cache-owned)
    // geometry, per-instance materials (dimming is per POI), normalized to the
    // board's pixel scale with the model's base on y=0.
    _instantiatePoiModel(template) {
        const THREE = this.THREE;
        try {
            const root = template.clone(true);
            const box = new THREE.Box3().setFromObject(root);
            const size = box.getSize(new THREE.Vector3());
            const span = Math.max(size.x, size.z);
            if (!isFinite(span) || span <= 0 || !isFinite(size.y)) return null;
            let s = POI_MODEL_SPAN / span;
            if (size.y * s > POI_MODEL_MAX_H) s = POI_MODEL_MAX_H / size.y;
            root.scale.setScalar(s);
            const box2 = new THREE.Box3().setFromObject(root);
            const center = box2.getCenter(new THREE.Vector3());
            // Settle models ~3px into the terraced surface so flat bottoms
            // and disc-shaped props (pools, pads) never show a floating rim.
            root.position.set(-center.x, -box2.min.y - 3, -center.z);
            root.traverse((o) => {
                if (!o.isMesh) return;
                o.castShadow = true;
                o.receiveShadow = true;
                o.userData.sharedPoiAsset = true; // cache owns the geometry
                if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
                else if (o.material) o.material = o.material.clone();
            });
            return { root, height: size.y * s };
        } catch (err) {
            console.error('[hex3dScene] POI model instance failed:', err);
            return null;
        }
    }

    _setDimmed(obj) {
        obj.traverse((o) => {
            if (o.isMesh && o.material) {
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                for (const m of mats) {
                    m.transparent = true;
                    m.opacity = HIDDEN_MARKER_OPACITY;
                    m.depthWrite = false;
                }
            }
        });
    }

    // ---- patch lanes (never touch mapGroup, never re-frame the camera) ---------

    updateParty(partyPosition) {
        if (!this.renderer) return;
        this._clearGroup(this.partyGroup);
        this._clearGroup(this.footprintGroup);
        if (!partyPosition) return;
        const THREE = this.THREE;
        const g = this.partyGroup;
        const { x, z } = this._world(partyPosition.col, partyPosition.row);
        const y = this._surface(partyPosition.col, partyPosition.row);
        const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(14, 14, 6, 20),
            new THREE.MeshStandardMaterial({ color: PARTY_COLOR, roughness: 0.4, metalness: 0.35 }));
        disc.position.set(x, y + 3, z);
        disc.castShadow = true;
        g.add(disc);
        const gem = new THREE.Mesh(
            new THREE.OctahedronGeometry(6),
            new THREE.MeshStandardMaterial({ color: PARTY_RING, roughness: 0.25, metalness: 0.5, emissive: 0x665500, emissiveIntensity: 0.4 }));
        gem.position.set(x, y + 16, z);
        gem.castShadow = true;
        g.add(gem);
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(17, 20, 28),
            new THREE.MeshBasicMaterial({ color: PARTY_RING, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, y + 0.5, z);
        g.add(ring);
        const label = this._makeLabel('Party');
        label.position.set(x, y + 30, z);
        g.add(label);
        // Phase-1 cell anchor (plan 3d-gameplay item 2): a hexagonal ring
        // frame ON the party's hex — the cell anchor that survives orbit
        // angles. Lives in footprintGroup, OUTSIDE the bobbing partyGroup, so
        // the marker's float never lifts the anchor off its terrace.
        const footprint = this._hexFrameMesh(HEX_SIZE - 2, 3.5, PARTY_RING, 0.8);
        footprint.position.set(x, y + 0.5, z);
        footprint.userData.census = { kind: 'partyFootprint' };
        this.footprintGroup.add(footprint);
    }

    setWeather(weather) {
        if (!this.renderer) return;
        this._clearGroup(this.weatherGroup);
        this._weatherPoints = null;
        this._weatherKind = weatherParticlesFor(weather);
        // Census stamp (backlog JT 2026-11-11): the doc's verbatim condition
        // string, so `clear` weather reads "clear" instead of the null the
        // visual bucket gives — null (no weather) vs "clear" distinguishable.
        this._weatherCondition =
            typeof weather?.condition === 'string' && weather.condition ? weather.condition : null;
        this._applySceneFog();
        if (this._weatherKind !== 'rain' && this._weatherKind !== 'snow') {
            // The over-board (non-precipitation) treatments — the fog haze's
            // build/teardown seam (backlog 2026-12-31) plus the three 2027-01-01
            // parity lanes, dispatched in ONE method (the complexity ceiling).
            this._buildOverBoardTreatment();
            this.weatherGroup.visible = this.showWeather;
            return;
        }
        const THREE = this.THREE;
        const span = this._mapSpan || 1000;
        const count = this._weatherKind === 'rain' ? 550 : 420;
        this._weatherCeil = 260;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * span * 1.1;
            positions[i * 3 + 1] = Math.random() * this._weatherCeil;
            positions[i * 3 + 2] = (Math.random() - 0.5) * span * 1.1;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            color: this._weatherKind === 'rain' ? 0x9FC4E8 : 0xFFFFFF,
            size: this._weatherKind === 'rain' ? 1.6 : 2.6,
            transparent: true,
            opacity: this._weatherKind === 'rain' ? 0.7 : 0.9,
            depthWrite: false,
        });
        const pts = new THREE.Points(geo, mat);
        this.weatherGroup.add(pts);
        this._weatherPoints = pts;
        this.weatherGroup.visible = this.showWeather;
    }

    // The over-board (non-precipitation) treatments — dispatched by kind,
    // split out of setWeather (the complexity ceiling). The fog haze (backlog
    // 2026-12-31): the scene.fog distance wash alone leaves the PLAY-ZOOM face
    // bare — at play distance the board sits inside the fog near-plane, so
    // nothing reads over the board; the haze Points cloud is the rain/snow
    // lane's twin. The three 2027-01-01 parity lanes (cloud/wind/extreme) ride
    // the SAME seam — each mirrors its 2D OVERLAY_CONFIG particle language
    // (cloud → shadow drift, wind → gust streaks, extreme → blizzard/sandstorm
    // front) with the identical build/teardown/drift shape. Every treatment
    // shares the group clear at the top of setWeather as its teardown.
    _buildOverBoardTreatment() {
        if (this._weatherKind === 'fog') this._buildFogHaze();
        else if (this._weatherKind === 'cloud') this._buildCloudDrift();
        else if (this._weatherKind === 'wind') this._buildWindStreaks();
        else if (this._weatherKind === 'extreme') this._buildExtremeStreaks();
    }

    // The fog bucket's over-board haze (backlog 2026-12-31): one Points cloud
    // of soft radial puffs drifting in a low band over the board — the
    // rain/snow lane's structural twin (BufferGeometry positions + a single
    // material, built per setWeather, torn down by the group clear at its
    // top). Sizes derive from the map span like the rain/snow spread, so the
    // treatment reads at BOTH the atlas fit and a play zoom dolly.
    _buildFogHaze() {
        const THREE = this.THREE;
        const span = this._mapSpan || 1000;
        // Density is a COVERAGE law, not a sparkle law: at atlas fit the puffs
        // project ~100-140 px each, so a sparse cloud reads as isolated dots
        // over the table instead of a fog bank. 700 overlapping puffs cohere
        // into a layer at fit AND keep the play-zoom veil solid.
        const count = 700;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            // Spread stays INSIDE the board footprint (±0.45 span): a wider
            // slab scatters puffs over the bare table beyond the board, where
            // at atlas fit they read as isolated dots instead of fog.
            positions[i * 3] = (Math.random() - 0.5) * span * 0.9;
            // Band ABOVE the tallest relief (mountains top out ≈126 with
            // noise): a low band sinks inside the highlands and the depth
            // test hides it there — the haze must read over land AND water.
            // Still well under the play-zoom camera: a layer you look DOWN
            // through.
            positions[i * 3 + 1] = 120 + Math.random() * 100;
            positions[i * 3 + 2] = (Math.random() - 0.5) * span * 0.9;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            map: this._fogSpriteTexture(),
            color: 0xC8D0D4,
            size: span * 0.06,
            transparent: true,
            // Soft radial edges dilute a low opacity — 0.32 read as a faint
            // sheen over land at play zoom (the water puffs read, the land
            // veil did not). The 700-puff overlap now carries the density, so
            // a middling opacity keeps the layering soft but the wash real.
            opacity: 0.4,
            depthWrite: false,
        });
        const pts = new THREE.Points(geo, mat);
        pts.userData.census = { kind: 'fogHaze' };
        this.weatherGroup.add(pts);
        this._weatherPoints = pts;
    }

    // The cloudy bucket's over-board shadow layer (owner decision 2027-01-01,
    // parity with the 2D OVERLAY_CONFIG `cloud` language — .cloud-shadow's
    // slow dark drifting patches): a sparse Points cloud of big soft dark-
    // slate puffs riding HIGH over the board. The fog haze's structural twin
    // (BufferGeometry + one material, built per setWeather, torn down by the
    // group clear at its top, rAF drift lane) — but bigger, sparser, darker
    // and higher: an overcast ceiling that reads as shadow, not veil.
    _buildCloudDrift() {
        const THREE = this.THREE;
        const span = this._mapSpan || 1000;
        // Sparse + big: the 2D law is 5 huge blurred patches, not a dense
        // field — a sparse layer coheres into overcast at fit and keeps the
        // play-zoom read without burying the board.
        const count = 90;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * span * 0.9;
            // High band — above the fog haze's 120-220 layer (an overcast
            // ceiling), still well under the play-zoom camera: a layer you
            // look DOWN through, like the haze.
            positions[i * 3 + 1] = 240 + Math.random() * 120;
            positions[i * 3 + 2] = (Math.random() - 0.5) * span * 0.9;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            // The cache-owned soft radial sprite (never disposed here — same
            // law as the fog haze; dispose() is its only release).
            map: this._fogSpriteTexture(),
            // The 2D cloud-shadow's exact dark slate (rgba(80,100,130)) —
            // overcast reads as shadow, not white haze.
            color: 0x506482,
            size: span * 0.14,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
        });
        const pts = new THREE.Points(geo, mat);
        pts.userData.census = { kind: 'cloudDrift' };
        this.weatherGroup.add(pts);
        this._weatherPoints = pts;
    }

    // The wind bucket's gust streaks (owner decision 2027-01-01, parity with
    // the 2D OVERLAY_CONFIG `wind` language — .wind-line's bright near-white
    // horizontal streaks): small bright Points blowing fast and FLAT across
    // the board. Points are dots, not lines — the streak read comes from the
    // motion (fast, purely lateral, no fall), the 2D language's own identity.
    _buildWindStreaks() {
        const THREE = this.THREE;
        const span = this._mapSpan || 1000;
        const count = 480;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * span * 1.1;
            // Low-to-mid band: wind is a ground-level phenomenon — the read
            // stays over the relief, not in the sky.
            positions[i * 3 + 1] = 30 + Math.random() * 130;
            positions[i * 3 + 2] = (Math.random() - 0.5) * span * 1.1;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            // The 2D wind-line's exact near-white (rgba(240,248,255)) — the
            // Phase-1 audit's legibility law: bright streaks survive mid-tone
            // terrain where tinted ones vanished.
            color: 0xF0F8FF,
            size: 2.4,
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
        });
        const pts = new THREE.Points(geo, mat);
        pts.userData.census = { kind: 'windStreaks' };
        this.weatherGroup.add(pts);
        this._weatherPoints = pts;
    }

    // The extreme bucket's blizzard/sandstorm front (owner decision 2027-01-01,
    // parity with the 2D OVERLAY_CONFIG `extreme` language — .extreme-streak's
    // fast long dense gusts under the directional blown tint): a dense bright
    // Points cloud driving fast laterally WITH fall — wind-blown precipitation,
    // the 2D front's own motion language in 3D. Both axes wrap.
    _buildExtremeStreaks() {
        const THREE = this.THREE;
        const span = this._mapSpan || 1000;
        // Densest of the particle lanes (rain is 550): the 2D extreme is the
        // board's densest streak field — a front, not a sprinkle.
        const count = 650;
        // Full column like rain (the fall wraps through _weatherCeil).
        this._weatherCeil = 260;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * span * 1.1;
            positions[i * 3 + 1] = Math.random() * this._weatherCeil;
            positions[i * 3 + 2] = (Math.random() - 0.5) * span * 1.1;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            // The 2D extreme-streak's blown white-blue (rgba(235,242,252)).
            color: 0xEBF2FC,
            size: 2.2,
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
        });
        const pts = new THREE.Points(geo, mat);
        pts.userData.census = { kind: 'extremeStreaks' };
        this.weatherGroup.add(pts);
        this._weatherPoints = pts;
    }

    // The soft radial sprite every haze puff samples — canvas-baked once per
    // scene instance (cache-owned like the relief kit: _clearGroup disposes
    // the per-build geometry/material but NEVER this texture; dispose() is
    // its only release).
    _fogSpriteTexture() {
        if (this._fogHazeTexture) return this._fogHazeTexture;
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        // Hard-ish core: a fully soft gradient shrinks each puff's effective
        // core below its on-screen spacing, so a dense cloud still reads as
        // scattered dots at atlas fit. The wide 0.6 stop keeps the core wide
        // enough that neighbours overlap into a layer.
        const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'rgba(255,255,255,0.9)');
        grad.addColorStop(0.6, 'rgba(255,255,255,0.5)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 128);
        this._fogHazeTexture = new this.THREE.CanvasTexture(canvas);
        return this._fogHazeTexture;
    }

    _applySceneFog() {
        if (!this.scene) return;
        const size = this._mapSpan || 1000;
        // Weather fog only: the permanent horizon softening lives in the
        // table rim's vertex-colour fade (camera-independent, no wash over
        // gameplay at max dolly-out), so clear weather keeps fog null.
        if (this._weatherKind === 'fog' && this.showWeather) {
            this.scene.fog = new this.THREE.Fog(0xC8D0D4, size * 0.15, size * 1.4);
        } else {
            this.scene.fog = null;
        }
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this._raf) cancelAnimationFrame(this._raf);
        this._resizeObserver?.disconnect();
        this._resizeObserver = null;
        if (this.renderer) {
            for (const g of [this.mapGroup, this.partyGroup, this.weatherGroup, this.footprintGroup, this.rulerGroup]) {
                if (!g) continue;
                this._clearGroup(g);
                this.scene.remove(g);
            }
            this.mapGroup = null;
            this.partyGroup = null;
            this.weatherGroup = null;
            this.footprintGroup = null;
            this.rulerGroup = null;
            // P1-09: the relief-kit textures are owned by this scene instance.
            for (const t of Object.values(this._reliefKit || {})) {
                if (t && typeof t.dispose === 'function') t.dispose();
            }
            this._reliefKit = null;
            this._waterNormal = null;
            this.renderer.dispose();
            this.renderer.domElement.remove();
            this.renderer = null;
            this.scene = null;
            this.camera = null;
            this.controls = null;
        }
        this._skyTexture?.dispose();
        this._skyTexture = null;
        this._fogHazeTexture?.dispose();
        this._fogHazeTexture = null;
        this._weatherPoints = null;
    }
}
