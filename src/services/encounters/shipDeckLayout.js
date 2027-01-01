// Underwater-encounters Phase 2 — the SHIP-DECK layout, the ONE source of truth
// (owner pivot 2026-12-31: the ship is a Blender-rendered top-down sprite placed
// on an all-water map; the Blender art script (scripts/map-art/ship_deck.py) and
// the 3D lane mirror these numbers). 1 cell = 5 ft.
//
// Scale + shape (owner 2026-12-31: "not a smooth bow nor wide stern ... needs to
// be longer so width and length are in balance to a real ship ... how do I know
// which is the bow"): a 42-cell (210 ft) galleon with a 13-cell beam (3.2:1, the
// reference's proportion) on a 50x50 board. The hull outline is a SMOOTH curve —
// cosine-interpolated half-beam stations sampled finely — not per-column steps,
// so the bow tapers sleekly to a point and the stern rounds to a transom with no
// staircase. Orientation cues: BOW = left (pointed prow + bowsprit + figurehead);
// STERN = right (transom + stern lanterns + tiller + raised quarterdeck cabin).

export const SHIP_ART_IMAGE = '/images/maps/ship-sloop.png';

// The ship-deck encounter board: a real-sized ship needs room around it (the
// hull is 42 cells + the bowsprit; the water margins are the Phase-3 ring).
export const SHIP_DECK_GRID = 50;

export const SHIP_LENGTH = 42;
export const SHIP_CENTERLINE = 6;

// Half-beam control stations (x in cells, half-beam in cells). Cosine-
// interpolated between stations and sampled finely by shipHullOutlinePoints —
// the smooth sheer curve of the hull. BOW (left): a CONCAVE taper — slow then
// flaring — so the prow reads as a smooth ship curve, never a straight V.
// STERN (right): BLUNT and rounded — the beam holds then rounds to a small
// transom — never a continuing taper. Mirrored in scripts/map-art/ship_deck.py.
export const SHIP_HB_STATIONS = [
    [0, 0], [1, 0.35], [2, 0.9], [3, 1.6], [4, 2.4], [6, 3.8], [8, 4.8],
    [10, 5.5], [12, 5.9], [16, 6.0], [26, 6.0], [30, 5.9], [33, 5.7],
    [36, 5.3], [38, 4.8], [40, 4.0], [41.5, 2.8], [42, 1.8],
];

// Art bounds in LOCAL cells (the bowsprit reaches past the prow; yards overhang
// the rail). The sprite covers minX..maxX × minY..maxY inclusive.
export const SHIP_ART_BOUNDS = { minX: -3, maxX: 43, minY: -1, maxY: 13 };

/** Smooth half-beam at x (cosine-interpolated between stations). */
export function shipHalfBeamAt(x) {
    const s = SHIP_HB_STATIONS;
    if (x <= s[0][0]) return s[0][1];
    if (x >= s[s.length - 1][0]) return s[s.length - 1][1];
    for (let i = 0; i < s.length - 1; i += 1) {
        const [x0, h0] = s[i];
        const [x1, h1] = s[i + 1];
        if (x >= x0 && x <= x1) {
            const t = (x - x0) / (x1 - x0);
            const u = (1 - Math.cos(t * Math.PI)) / 2;
            return h0 + (h1 - h0) * u;
        }
    }
    return s[s.length - 1][1];
}

/** Smooth hull outline polygon (cell units), sampled finely: top edge bow→stern,
 *  transom cap, bottom edge stern→bow. The 3D lane and the Blender script build
 *  their hull from this same curve. */
export function shipHullOutlinePoints(step = 0.25) {
    const pts = [];
    for (let x = 0; x <= SHIP_LENGTH; x += step) pts.push([x, SHIP_CENTERLINE + shipHalfBeamAt(x)]);
    pts.push([SHIP_LENGTH + 1, SHIP_CENTERLINE + shipHalfBeamAt(SHIP_LENGTH) - 0.5]);
    pts.push([SHIP_LENGTH + 1, SHIP_CENTERLINE - shipHalfBeamAt(SHIP_LENGTH) + 0.5]);
    for (let x = SHIP_LENGTH; x >= 0; x -= step) pts.push([x, SHIP_CENTERLINE - shipHalfBeamAt(x)]);
    return pts;
}

// Deck fittings (sprite art only — NOT placedItems: the sprite paints them, so
// a mast token would double-render). Cell coords, bow left.
export const SHIP_FITTINGS = [
    { type: 'mast', x: 14, y: 6 },
    { type: 'mast', x: 26, y: 6 },
    { type: 'hatch', x: 18, y: 5, w: 4, h: 3 },
    { type: 'helm', x: 29, y: 6 },
    { type: 'stairs', x: 12, y: 3 },
    { type: 'stairs', x: 12, y: 9 },
    { type: 'stairs', x: 24, y: 3 },
    { type: 'stairs', x: 24, y: 9 },
    { type: 'crate', x: 16, y: 9 },
    { type: 'crate', x: 22, y: 3 },
    { type: 'barrel', x: 14, y: 3 },
    { type: 'barrel', x: 26, y: 9 },
    { type: 'capstan', x: 27, y: 4 },
    { type: 'anchor', x: 5, y: 7 },
];

// The deck SURFACE height in model cells (deck solid top 0.68 + the deck-stack
// root empty 1.75) — the 3D token lane lifts players/monsters onto the deck
// instead of the water-plane floor (owner 2026-12-31: avatars "below the deck").
// Mirrored in scripts/map-art/ship_deck.py (ship_deck z1 + ship_root z).
export const SHIP_DECK_TOP_CELLS = 2.43;

/** Where the ship sprite sits on a gridSize board (centered) + its cell box. */
export function shipSceneArt(gridSize) {
    const b = SHIP_ART_BOUNDS;
    const cellsW = b.maxX - b.minX + 1;
    const cellsH = b.maxY - b.minY + 1;
    return {
        image: SHIP_ART_IMAGE,
        gridX: Math.floor((gridSize - cellsW) / 2),
        gridY: Math.floor((gridSize - cellsH) / 2),
        cellsW,
        cellsH,
    };
}

/** Local (sprite) cell → board cell, via the sceneArt box origin. */
export function shipLocalToBoard(localX, localY, sceneArt) {
    return {
        gridX: sceneArt.gridX + (localX - SHIP_ART_BOUNDS.minX),
        gridY: sceneArt.gridY + (localY - SHIP_ART_BOUNDS.minY),
    };
}

/** Party spawn: clear deck rows just inside the rails, amidships (the centerline
 *  holds masts/hatch/wheel). Returns up to `count` local cells. */
export function shipSpawnCells(count) {
    const cells = [];
    for (const y of [2, 10]) {
        for (let x = 18; x <= 22 && cells.length < count; x += 1) cells.push({ x, y });
    }
    return cells.slice(0, count);
}