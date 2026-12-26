// @maintained-by-ai 2026-12-16
// settlementMapGenerator — the seeded, deterministic settlement MAP generator
// (settlement-maps plan Phase 6, ruling 6). Named for the board it produces:
// services/campaign/settlementGenerator.js already owns the PLANNER's record
// generator (settlement names/NPCs/shops) — one concept per module.
//
// Determinism law (the adjacentDungeonGenerator precedent): every random draw
// rides mulberry32(effectiveSeed) + the seeded Fisher-Yates shuffle — never
// Math.random inside the walk, never a random sort comparator. The same seed +
// options produce a byte-identical document (ids included — the id factories
// are injectable so tests pin the full byte stream). An absent seed resolves
// ONCE to a random draw and is reported back as the effective seed (the
// hexTerrainGenerator law), so the doc on disk is always reproducible.
//
// The two §9.15 laws are inherited through the SAME seams the 2D board rides:
//   • junction law — branch alleys START on a spine cell, so their end lands
//     inside the spine's band and roadMergeOrder paints them UNDER the main
//     road from the first render (no polish needed after generation);
//   • overlap law — every candidate goes through createBuildingRow (the
//     re-face law) and findBuildingOverlap (the disjoint-cells predicate);
//     a colliding candidate is skipped, never forced.
import { mulberry32, shuffle } from './rng.js';
import { getBuildingTypeDef } from '../../config/settlementConfig.js';
import { createBuildingRow, newBuildingId, newRoadId } from './settlementAuthoring.js';
import { findBuildingOverlap, findRoadOverlap } from './settlementGeometry.js';

// Registry type → the shop-names.json pool key. Types WITHOUT a pool keep
// their registry name (the institutional faces — Town Hall, Warehouse, Jail —
// read honestly duplicated; the shop family gets unique pool names).
const NAME_POOL_KEYS = {
    inn: 'inn',
    general_store: 'general_store',
    blacksmith: 'blacksmith',
    alchemist: 'alchemist',
    temple: 'temple',
    tailor: 'tailor',
    bakery: 'bakery',
    butcher: 'butcher',
    stables: 'stable',
    arcane_shop: 'magic_shop',
    guildhall: 'guild',
};

// Size-class profiles (the planner's SIZE vocabulary, one source: the
// SETTLEMENT_SIZE_CLASSES config list). stride = cells between plot samples
// along each street — tuned to BUILDING FRONTAGE: reface snaps every building
// to the nearest road at the setback, so same-side plots closer than a
// footprint's frontage collide and the overlap law refuses them (the starvation
// a stride-2 pass showed: 12/19 placed). Wider strides keep the caps honest.
// skip = the empty-plot probability (realism); cap = the building ceiling
// (plus exactly one market square); types = the class-weighted pool,
// metropolis being the only class that ships the hidden thieves_hideout.
const SIZE_PROFILES = {
    village: {
        stride: 6, skip: 0.30, cap: 7,
        types: ['inn', 'general_store', 'blacksmith', 'temple', 'stables', 'bakery', 'alchemist', 'healer', 'tailor', 'butcher'],
    },
    town: {
        stride: 5, skip: 0.25, cap: 11,
        types: ['inn', 'general_store', 'blacksmith', 'temple', 'stables', 'bakery', 'alchemist', 'healer', 'tailor', 'butcher', 'mill', 'warehouse', 'granary', 'town_hall', 'jail', 'barracks', 'arcane_shop'],
    },
    city: {
        stride: 4, skip: 0.20, cap: 15,
        types: ['inn', 'general_store', 'blacksmith', 'temple', 'stables', 'bakery', 'alchemist', 'healer', 'tailor', 'butcher', 'mill', 'warehouse', 'granary', 'town_hall', 'jail', 'barracks', 'arcane_shop', 'guildhall', 'noble_estate'],
    },
    metropolis: {
        stride: 4, skip: 0.15, cap: 19,
        types: ['inn', 'general_store', 'blacksmith', 'temple', 'stables', 'bakery', 'alchemist', 'healer', 'tailor', 'butcher', 'mill', 'warehouse', 'granary', 'town_hall', 'jail', 'barracks', 'arcane_shop', 'guildhall', 'noble_estate', 'thieves_hideout'],
    },
};

let shopNamesCache = null;
async function loadShopNames() {
    if (shopNamesCache) return shopNamesCache;
    const response = await fetch('/data/shop-names.json');
    shopNamesCache = await response.json();
    return shopNamesCache;
}

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// The main-road spine: enter one edge, exit toward the opposite side, with
// perpendicular momentum jogs every few cells — the fixture main road's shape
// (long runs + 1–2 cell jogs), which reads as a town street after the
// Catmull-Rom smoothing. The spine crosses through the board's CENTRE (owner
// 2026-12-26: a town is centered on its grid and spreads from there) — a small
// organic offset around the middle, never a uniform edge-to-edge draw that
// could stuff the whole town against one border.
function walkSpine(rng, gridSize) {
    const horizontal = rng() < 0.5;
    const lo = 2;
    const hi = gridSize - 3;
    const offset = (rng() * 2 - 1) * gridSize * 0.08;
    let along = clampInt(Math.round(gridSize / 2 + offset), lo, hi);
    let across = lo;
    const cells = [];
    let step = 0;
    let nextJog = 4 + Math.floor(rng() * 5);
    while (across <= hi && cells.length < gridSize * 2) {
        cells.push(horizontal ? [across, along] : [along, across]);
        across += 1;
        step += 1;
        if (step >= nextJog) {
            const dir = rng() < 0.5 ? -1 : 1;
            along = clampInt(along + dir * (1 + Math.floor(rng() * 2)), lo, hi);
            step = 0;
            nextJog = 4 + Math.floor(rng() * 5);
        }
    }
    return { cells, horizontal };
}

// A branch alley: starts ON a spine cell (the junction law's merger end),
// walks perpendicular with cross-axis jogs, and dead-ends in open ground.
// Returns null when the walk collapses to a single cell (a one-cell road has
// no ribbon — the one-cell law; no invented geometry).
function walkBranch(rng, spineCells, spineHorizontal, gridSize) {
    if (spineCells.length < 6) return null;
    const idx = 2 + Math.floor(rng() * (spineCells.length - 4));
    const [sx, sy] = spineCells[idx];
    const dir = rng() < 0.5 ? -1 : 1;
    const len = 8 + Math.floor(rng() * 12);
    const cells = [[sx, sy]];
    let x = sx;
    let y = sy;
    for (let i = 1; i <= len; i++) {
        if (spineHorizontal) y += dir; else x += dir;
        if (i > 1 && i % (3 + Math.floor(rng() * 3)) === 0) {
            const jdir = rng() < 0.5 ? -1 : 1;
            if (spineHorizontal) x = clampInt(x + jdir, 1, gridSize - 2);
            else y = clampInt(y + jdir, 1, gridSize - 2);
        }
        if (x < 1 || x > gridSize - 2 || y < 1 || y > gridSize - 2) break;
        cells.push([x, y]);
    }
    return cells.length >= 2 ? cells : null;
}

// One placement candidate: the anchor hint is the plot center minus half the
// type's DEFAULT footprint (ruling 12 — the generator never resizes; the GLB
// is authored at the default footprint, so 2D and 3D stay aligned), then
// createBuildingRow re-faces it (rotation + setback + clamp) and the overlap
// predicate gets the FINAL row. Null = refused (collision, off-board, on a
// road surface, or an unknown type) — the caller skips the plot, never forces.
function tryPlace({ typeId, center, roads, buildings, gridSize, idFactory }) {
    const def = getBuildingTypeDef(typeId);
    if (!def) return null;
    const x = Math.round(center.x - def.defaultFootprint.w / 2);
    const y = Math.round(center.y - def.defaultFootprint.h / 2);
    const row = createBuildingRow({ typeId, x, y, roads, gridSize, idFactory });
    if (!row) return null;
    if (findBuildingOverlap(row, buildings)) return null;
    // The building-vs-road law: the setback snap keeps the frontage clear of
    // the NEAREST road, but a jogged spine or a nearby alley can still clip
    // the footprint — refuse those candidates rather than ship a building
    // standing on a street (owner 2026-12-26).
    if (findRoadOverlap(row, roads)) return null;
    return row;
}

// The perpendicular unit normal of the spine's local tangent at cell i.
function spineNormal(cells, i) {
    const prev = cells[Math.max(i - 1, 0)];
    const next = cells[Math.min(i + 1, cells.length - 1)];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    return { nx: -ty, ny: tx };
}

// The road network: the spine first (width 1.5 cobble — wider than the
// 1-cell alleys but not double wide; owner 2026-12-26: the width-2 main
// street read as a highway against the buildings), then 1–3 branch alleys
// that START on a spine cell — the §9.15 junction law's merger end, so the
// alleys paint UNDER the main road from the first render. The branches ride
// back as their own list: the plot lane walks them after the spine, which is
// how the town spreads off its main street instead of hugging one band.
function buildRoadNetwork(rng, gridSize, roadIdFactory) {
    const spine = walkSpine(rng, gridSize);
    const roads = [{
        id: roadIdFactory(),
        cells: spine.cells.map(([x, y]) => `${x},${y}`),
        width: 1.5,
        surface: 'cobble',
    }];
    const branches = [];
    const branchCount = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < branchCount; i++) {
        const cells = walkBranch(rng, spine.cells, spine.horizontal, gridSize);
        if (!cells) continue;
        const road = {
            id: roadIdFactory(),
            cells: cells.map(([x, y]) => `${x},${y}`),
            width: 1,
            surface: 'dirt',
        };
        roads.push(road);
        // The plot lane samples the RAW cell walk (the [x,y] pairs, the same
        // shape as spine.cells) — the road row above is its document
        // serialization, not its internal representation.
        branches.push({ id: road.id, cells });
    }
    return { roads, spine, branches };
}

// The market square: exactly one, biased to the board center (the center-most
// spine cell, one setback off, either side — first clean placement wins).
function placeMarketSquare(spine, roads, buildings, gridSize, idFactory) {
    const centerX = gridSize / 2;
    const centerY = gridSize / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    spine.cells.forEach(([x, y], i) => {
        const d = Math.hypot(x - centerX, y - centerY);
        if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
        }
    });
    const plazaDef = getBuildingTypeDef('market_square');
    for (const side of [1, -1]) {
        const { nx, ny } = spineNormal(spine.cells, bestIdx);
        const offset = 2 + plazaDef.defaultFootprint.h / 2;
        const center = {
            x: spine.cells[bestIdx][0] + nx * side * offset,
            y: spine.cells[bestIdx][1] + ny * side * offset,
        };
        const plaza = tryPlace({ typeId: 'market_square', center, roads, buildings, gridSize, idFactory });
        if (plaza) {
            buildings.push(plaza);
            return;
        }
    }
}

// The per-town name chooser: pool names shuffled once and consumed without
// replacement (exhaustion → the registry name, honest duplication). Blank
// pool entries are filtered — a pool row that is not a name must never stamp
// an empty building name (the server guard refuses).
function makeNameChooser(names, rng) {
    const pools = {};
    const cursors = {};
    return (typeId, def) => {
        const key = NAME_POOL_KEYS[typeId];
        if (!key || !names[key] || !names[key].length) return def.name;
        if (!pools[key]) {
            pools[key] = shuffle(
                names[key].filter((n) => typeof n === 'string' && n.length > 0), rng);
            cursors[key] = 0;
        }
        const pool = pools[key];
        const cursor = cursors[key];
        if (cursor >= pool.length) return def.name;
        cursors[key] = cursor + 1;
        return pool[cursor];
    };
}

// The plot lane: samples along both sides of EVERY street at the class stride
// — the main spine first (the town's frontage), then the branch alleys — and
// places the class-weighted type pool in shuffled order. The alley pass is how
// the town spreads off its main street to use the grid instead of hugging one
// band: the cap stops either pass, so the town fills its main street and spills
// into the alleys with whatever capacity is left. A skipped or colliding
// candidate leaves the plot empty — the overlap/road laws refuse, they never
// force.
function placeTownBuildings({ spine, branches, roads, buildings, profile, gridSize, idFactory, nameFor, rng }) {
    const poolOrder = shuffle(profile.types.slice(), rng);
    let typeCursor = 0;
    const placeAlong = (cells) => {
        for (let i = 0; i < cells.length && buildings.length < profile.cap + 1; i += profile.stride) {
            const [cx, cy] = cells[i];
            const { nx, ny } = spineNormal(cells, i);
            for (const side of [1, -1]) {
                if (buildings.length >= profile.cap + 1) break;
                if (typeCursor >= poolOrder.length) break;
                if (rng() < profile.skip) continue; // the empty plot, for realism
                const typeId = poolOrder[typeCursor];
                const def = getBuildingTypeDef(typeId);
                typeCursor += 1;
                const depth = Math.max(def.defaultFootprint.w, def.defaultFootprint.h) / 2 + 1.5;
                const jitter = rng() * 1.5;
                const center = {
                    x: cx + nx * side * (depth + jitter),
                    y: cy + ny * side * (depth + jitter),
                };
                const row = tryPlace({ typeId, center, roads, buildings, gridSize, idFactory });
                if (!row) continue; // collision — the plot stays empty
                row.name = nameFor(typeId, def);
                // The hideout ships hidden (the registry's own description: "ships
                // hidden until the GM reveals it") — the hidden-building law's
                // player face from the first render.
                if (typeId === 'thieves_hideout') row.visible = false;
                buildings.push(row);
            }
        }
    };
    placeAlong(spine.cells);
    for (const road of branches) placeAlong(road.cells);
}

// The generator's single entry (the regenerate lane calls it with the STAMPED
// opts verbatim — it reads only the keys it knows, the dungeon-twin law).
// Returns the layout + the reproducibility stamp; the CREATE modal folds it
// into the POST body, the regenerate merge replaces only roads/buildings.
//
// SYNC CORE + ASYNC WRAPPER split: the regenerate lane dispatches generators
// SYNCHRONOUSLY (buildRegeneratedDocument), while the create modal may need
// the shop-names fetch — the wrapper resolves the data and delegates; the
// sync core REQUIRES injected names (a clear throw, never a silent fetch in a
// sync context).
export async function generateSettlementMap(opts = {}) {
    const { shopNames, ...rest } = opts;
    const names = shopNames || await loadShopNames();
    return generateSettlementMapSync({ ...rest, shopNames: names });
}

// Prime the module's shop-names cache (the regenerate lane calls this before
// the sync dispatch; the async entry calls loadShopNames itself).
export async function primeSettlementShopNames() {
    return loadShopNames();
}

// The primed cache, or null when nothing primed it yet (the sync core's
// throw message names this seam).
export function getCachedSettlementShopNames() {
    return shopNamesCache;
}

export function generateSettlementMapSync({
    gridSize = 40,
    seed,
    sizeClass = 'village',
    idFactory = newBuildingId,
    roadIdFactory = newRoadId,
    shopNames,
} = {}) {
    if (!shopNames) {
        throw new Error('settlementMapGenerator: shopNames required — prime via primeSettlementShopNames() on async lanes');
    }
    const profile = SIZE_PROFILES[sizeClass];
    if (!profile) {
        throw new Error(`settlementMapGenerator: unknown size class "${sizeClass}"`);
    }
    const effectiveSeed = seed !== undefined ? seed : Math.floor(Math.random() * 100000);
    const rng = mulberry32(effectiveSeed);

    const { roads, spine, branches } = buildRoadNetwork(rng, gridSize, roadIdFactory);
    const buildings = [];
    placeMarketSquare(spine, roads, buildings, gridSize, idFactory);
    placeTownBuildings({
        spine, branches, roads, buildings, profile, gridSize, idFactory,
        nameFor: makeNameChooser(shopNames, rng),
        rng,
    });

    return {
        roads,
        buildings,
        seed: effectiveSeed,
        generationOpts: {
            mode: 'settlement',
            seed: effectiveSeed,
            sizeClass,
            gridSize,
        },
    };
}
