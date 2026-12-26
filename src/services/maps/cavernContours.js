// Cavern contour geometry (owner decision 2026-12-26, same-day rework:
// "rooms need to look like caverns — not just squiggly walls that still make
// rough rectangles").
//
// The per-cell wobble this replaced kept every room a grid rectangle with a
// squiggly edge. Instead we trace the UNION SILHOUETTE of the whole wall mass
// once and smooth it off-grid:
//
//   1. MARCHING SQUARES over the cell-center lattice (values 0/1, so every
//      crossing lands exactly on a cell-boundary midpoint) → oriented
//      staircase loops of the union. Rooms come out as INNER loops (holes),
//      diagonal pinches as saddle cases — the topology handles both. The
//      lattice is padded with one ring of zero samples so wall runs touching
//      the board edge still close their contour.
//   2. CHAIKin corner-cutting (closed loops, 3 passes) rounds every 90° grid
//      corner into an organic arc: rooms become chambers, not rectangles.
//   3. SEAMLESS POSITION NOISE — a two-octave bilinear value field displaced
//      along each loop's normal. Position-based (not arc-length-based), so
//      loop closure is seamless by construction and every tab renders the
//      identical rock (fixed seed, deterministic input).
//
// CONTIGUITY is preserved by construction: one union silhouette per mass —
// adjacent cells were never separate shapes to begin with, so there is no
// seam to gap. The mass keeps its cell width (noise bounded ±0.3 cell,
// symmetric smoothing), so a 1-cell wall never vanishes and rooms never gain
// or lose a cell. RENDERING ONLY: walls stay cell keys on the doc; movement,
// LOS and fog all read the cell data.
import { CELL_SIZE } from '../../config/mapConfig.js';
import { mulberry32 } from './wallNoise.js';

const CHAIKIN_PASSES = 3;
// Three noise octaves displace the smoothed loops along their normals:
// coarse (7-cell spacing, ±8px) bends whole chamber outlines at board zoom,
// mid (2.5-cell, ±7px) breaks the straightness of long wall runs, fine
// (1.5-cell, ±4px) grains the rim AND varies wall thickness (the two sides
// of a 1-cell band sample it ~0.7 wavelengths apart, so it can oppose them).
// PINCH SAFETY: only the fine octave has a wavelength short enough to oppose
// the two sides of a band, so the worst-case 1-cell neck is 40 − 2·4 = 32px
// — coarse/mid shift a band bodily without thinning it. Position-based
// sampling (not arc-length) keeps loop closure seamless and the strata
// geologically consistent across every mass on the board.
const NOISE_COARSE_SPACING = CELL_SIZE * 7;
const NOISE_COARSE_AMP = 8;
const NOISE_MID_SPACING = CELL_SIZE * 2.5;
const NOISE_MID_AMP = 7;
const NOISE_FINE_SPACING = CELL_SIZE * 1.5;
const NOISE_FINE_AMP = 4;
const NOISE_LATTICE = 64;
const NOISE_SEED = 0xC0FFEE;

// Fixed seeded random lattice for the value noise (module-level: the same
// board geometry wiggles identically on every tab and every render).
const noiseLattice = (() => {
    const rand = mulberry32(NOISE_SEED);
    const g = new Float32Array(NOISE_LATTICE * NOISE_LATTICE);
    for (let i = 0; i < g.length; i += 1) g[i] = rand();
    return g;
})();

// Bilinear + smoothstep sample of the lattice at a world position.
const sampleNoise = (x, y, spacing) => {
    const gx = x / spacing;
    const gy = y / spacing;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const wrap = (v) => ((v % NOISE_LATTICE) + NOISE_LATTICE) % NOISE_LATTICE;
    const at = (ix, iy) => noiseLattice[wrap(iy) * NOISE_LATTICE + wrap(ix)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
};

// Directed marching-squares segments per 4-corner case (bits: TL=8, TR=4,
// BR=2, BL=1). The direction keeps the value-1 side consistently on one
// side, so nested loops (rooms inside a mass) wind oppositely and the nonzero
// fill rule cuts them as holes. Saddles (5/10) split into per-corner chords —
// a diagonal touch reads as two boulders, never a bridge across an open cell.
const CASE_SEGMENTS = {
    1: [['B', 'L']], 14: [['L', 'B']],
    2: [['R', 'B']], 13: [['B', 'R']],
    4: [['T', 'R']], 11: [['R', 'T']],
    8: [['L', 'T']], 7: [['T', 'L']],
    3: [['R', 'L']], 12: [['L', 'R']],
    9: [['B', 'T']], 6: [['T', 'B']],
    // Saddles: bits 5 = TR+BL, 10 = TL+BR — each splits into the two
    // per-corner chords that fence its own 1-corners off from the 0-corners.
    5: [['T', 'R'], ['B', 'L']],
    10: [['L', 'T'], ['R', 'B']],
};

// One marching-squares cell → its segments. Crossings sit at the midpoint of
// the edge whose two corner samples differ — the lattice is cell centers, so
// that midpoint is exactly a cell-boundary line.
const cellSegments = (i, j, wallAt) => {
    const bits = (wallAt(i, j) ? 8 : 0)
        + (wallAt(i + 1, j) ? 4 : 0)
        + (wallAt(i + 1, j + 1) ? 2 : 0)
        + (wallAt(i, j + 1) ? 1 : 0);
    const segs = CASE_SEGMENTS[bits];
    if (!segs) return [];
    const point = {
        T: [(i + 1) * CELL_SIZE, (j + 0.5) * CELL_SIZE],
        R: [(i + 1.5) * CELL_SIZE, (j + 1) * CELL_SIZE],
        B: [(i + 1) * CELL_SIZE, (j + 1.5) * CELL_SIZE],
        L: [(i + 0.5) * CELL_SIZE, (j + 1) * CELL_SIZE],
    };
    return segs.map(([from, to]) => [point[from], point[to]]);
};

// Chain segments head-to-tail into closed loops. Crossing coordinates are
// exact multiples of CELL_SIZE/2, so equality chaining is safe; a correct
// directed contour has exactly one unused outgoing segment at every point,
// and anything else is a table bug — loud throw, never silent garbage.
const chainLoops = (segments) => {
    const key = (p) => `${p[0]},${p[1]}`;
    const startAt = new Map();
    segments.forEach(([a], idx) => {
        const k = key(a);
        if (!startAt.has(k)) startAt.set(k, []);
        startAt.get(k).push(idx);
    });
    const used = new Array(segments.length).fill(false);
    const loops = [];
    for (let s = 0; s < segments.length; s += 1) {
        if (used[s]) continue;
        const loop = [];
        let cur = s;
        for (;;) {
            used[cur] = true;
            const [a, b] = segments[cur];
            loop.push(a);
            if (key(b) === key(segments[s][0])) break;
            const next = (startAt.get(key(b)) || []).filter((idx) => !used[idx]);
            if (next.length !== 1) {
                throw new Error(`cavernContours: contour chain ${next.length}-way at ${key(b)}`);
            }
            cur = next[0];
        }
        loops.push(loop);
    }
    return loops;
};

// Chaikin corner-cutting on a CLOSED polyline.
const chaikin = (pts) => {
    let out = pts;
    for (let pass = 0; pass < CHAIKIN_PASSES; pass += 1) {
        const next = [];
        const n = out.length;
        for (let i = 0; i < n; i += 1) {
            const [x1, y1] = out[i];
            const [x2, y2] = out[(i + 1) % n];
            next.push([x1 * 0.75 + x2 * 0.25, y1 * 0.75 + y2 * 0.25]);
            next.push([x1 * 0.25 + x2 * 0.75, y1 * 0.25 + y2 * 0.75]);
        }
        out = next;
    }
    return out;
};

// Displace a smoothed loop along its normals by the seeded position noise.
const displace = (pts) => pts.map(([x, y], i) => {
    const [px, py] = pts[(i - 1 + pts.length) % pts.length];
    const [nx, ny] = pts[(i + 1) % pts.length];
    let tx = nx - px;
    let ty = ny - py;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const n = NOISE_COARSE_AMP * (sampleNoise(x, y, NOISE_COARSE_SPACING) - 0.5) * 2
        + NOISE_MID_AMP * (sampleNoise(x, y, NOISE_MID_SPACING) - 0.5) * 2
        + NOISE_FINE_AMP * (sampleNoise(x, y, NOISE_FINE_SPACING) - 0.5) * 2;
    return [x - ty * n, y + tx * n];
});

const round1 = (v) => Math.round(v * 10) / 10;

// Loops → one path `d` (every loop closed with Z; the nonzero fill rule cuts
// inner loops as room holes). Consecutive duplicate points (post-rounding)
// are dropped to keep the string lean.
const loopsToD = (loops) => loops.map((loop) => {
    let d = '';
    let prev = null;
    for (const [x, y] of loop) {
        const rx = round1(x);
        const ry = round1(y);
        if (prev && prev[0] === rx && prev[1] === ry) continue;
        d += d ? ` L ${rx} ${ry}` : `M ${rx} ${ry}`;
        prev = [rx, ry];
    }
    return `${d} Z`;
}).join(' ');

// The smoothed, displaced loops of a wall set — the single seam both exports
// share. The marching-squares lattice runs i,j = -1 .. gridSize-1 so the
// zero-padding ring closes contours around board-edge wall runs.
const buildLoops = (walls, gridSize) => {
    const wallSet = walls instanceof Set ? walls : new Set(walls || []);
    if (!wallSet.size) return [];
    const wallAt = (i, j) => (i >= 0 && j >= 0 && i < gridSize && j < gridSize)
        && wallSet.has(`${i},${j}`);
    const segments = [];
    for (let j = -1; j < gridSize; j += 1) {
        for (let i = -1; i < gridSize; i += 1) {
            segments.push(...cellSegments(i, j, wallAt));
        }
    }
    if (!segments.length) return [];
    return chainLoops(segments).map((loop) => displace(chaikin(loop)));
};

/**
 * The cavern silhouette for a wall set: one path `d` holding every loop of
 * the union (outer silhouettes + room holes), ready for a filled + stroked
 * path pair. Empty/absent walls → '' (render nothing).
 */
export function buildCavernContourD(walls, gridSize) {
    return loopsToD(buildLoops(walls, gridSize));
}

// Exposed for the unit lane: the raw smoothed loops (closed point arrays).
export function buildCavernLoops(walls, gridSize) {
    return buildLoops(walls, gridSize);
}
