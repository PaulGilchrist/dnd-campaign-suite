// Per-hex terrain detail motifs (map-visual-polish Phase 1, owner-approved
// 2026-12-09). The flat-mosaic look came from one flat fill per hex with a
// jitter too subtle to read; this module supplies the texture layer that sits
// ABOVE the base fills and BELOW rivers/grid/roads: a few deterministic micro
// motifs per hex (grass tufts, canopy dots, ridge chevrons, dune arcs, reeds,
 // snow specks, wave dashes) so terrain reads as ground, not as a test pattern,
 // and so decorations near hex borders organically bridge terrain seams at
 // close zoom (the 2D counterpart of the 3D diorama's decoration density).
//
// LAW (owner 2026-12-08 tile geometry): motifs are decoration only — they never
 // touch tile fills, never overlap tiles, never stroke seams. The layer that
 // renders these is zoom-gated (DETAIL_MIN_ZOOM) and viewport-culled, so big
 // boards pay nothing at overview zoom.
//
// Determinism: motifs derive ONLY from (terrainId, col, row) through mulberry32
 // (src/services/maps/rng.js) — same seed, same bytes, across reloads and both
 // themes. No Date, no Math.random.

import { mulberry32 } from './rng.js';
import { hexToRgb, applyVariation, rgbToString } from './hexColors.js';
import { hexToPixel } from './hexMapUtils.js';
import { TERRAIN_TYPES } from '../../config/outdoorConfig.js';

// Fill per terrain id for motif shading — the ONE palette source (config on
 // disk), never a second copy of the swatches.
const FILL_BY_ID = Object.fromEntries(TERRAIN_TYPES.map(t => [t.id, t.fill]));

// Below this zoom the detail layer renders nothing (motifs would alias into
 // noise at overview scale and cost draw calls on 19.5k-hex boards).
export const DETAIL_MIN_ZOOM = 1.1;

// Shaded variant of a terrain fill: factor < 0 darkens, > 0 lifts.
function shade(fill, factor) {
    const { r, g, b } = hexToRgb(fill);
    const v = applyVariation(r, g, b, factor);
    return rgbToString(v.r, v.g, v.b);
}

// FNV-ish mix of (terrainId, col, row) into one uint32 seed.
function seedFor(terrainId, col, row) {
    let h = 2166136261;
    for (let i = 0; i < terrainId.length; i++) {
        h ^= terrainId.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    h ^= Math.imul(col + 1, 374761393);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= Math.imul(row + 1, 668265263);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return (h ^ (h >>> 13)) >>> 0;
}

// Motif shapes: {shape:'path', d, stroke, sw, op} | {shape:'circle', cx, cy, r, fill, op}
// Positions stay inside ~0.55·size of the hex centre so nothing crosses a tile.

function plainsMotifs(rng, x, y, size, fill) {
    const out = [];
    const dark = shade(fill, -0.3);
    const tufts = 2 + (rng() < 0.4 ? 1 : 0);
    for (let i = 0; i < tufts; i++) {
        const tx = x + (rng() - 0.5) * size * 0.9;
        const ty = y + (rng() - 0.5) * size * 0.8;
        const s = size * 0.09;
        out.push({
            shape: 'path',
            d: `M ${tx} ${ty} l ${-s} ${-s * 1.6} M ${tx} ${ty} l 0 ${-s * 2} M ${tx} ${ty} l ${s} ${-s * 1.6}`,
            stroke: dark,
            sw: 1,
        });
    }
    return out;
}

function hillsMotifs(rng, x, y, size, fill) {
    const out = [];
    const dark = shade(fill, -0.22);
    const arcs = 1 + (rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < arcs; i++) {
        const ax = x + (rng() - 0.5) * size * 0.8;
        const ay = y + (rng() - 0.5) * size * 0.8;
        const w = size * 0.4;
        out.push({ shape: 'path', d: `M ${ax - w / 2} ${ay} q ${w / 2} ${-w * 0.3} ${w} 0`, stroke: dark, sw: 1 });
    }
    return out;
}

function forestMotifs(rng, x, y, size, fill) {
    const out = [];
    const canopy = shade(fill, -0.38);
    const light = shade(fill, -0.16);
    const trees = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < trees; i++) {
        out.push({
            shape: 'circle',
            cx: x + (rng() - 0.5) * size * 0.9,
            cy: y + (rng() - 0.5) * size * 0.8,
            r: size * 0.07,
            fill: canopy,
        });
    }
    out.push({
        shape: 'circle',
        cx: x + (rng() - 0.5) * size * 0.9,
        cy: y + (rng() - 0.5) * size * 0.8,
        r: size * 0.035,
        fill: light,
    });
    return out;
}

function mountainsMotifs(rng, x, y, size, fill) {
    const out = [];
    const dark = shade(fill, -0.3);
    const ridges = 1 + (rng() < 0.6 ? 1 : 0);
    for (let i = 0; i < ridges; i++) {
        const rx = x + (rng() - 0.5) * size * 0.8;
        const ry = y + (rng() - 0.5) * size * 0.7;
        const w = size * 0.34;
        out.push({ shape: 'path', d: `M ${rx - w / 2} ${ry + w * 0.16} l ${w / 2} ${-w * 0.36} l ${w / 2} ${w * 0.36}`, stroke: dark, sw: 1.1 });
    }
    return out;
}

function desertMotifs(rng, x, y, size, fill) {
    const out = [];
    const dark = shade(fill, -0.16);
    const dunes = 1 + (rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < dunes; i++) {
        const ax = x + (rng() - 0.5) * size * 0.7;
        const ay = y + (rng() - 0.5) * size * 0.8;
        const w = size * 0.46;
        out.push({ shape: 'path', d: `M ${ax - w / 2} ${ay} q ${w / 2} ${-w * 0.22} ${w} 0`, stroke: dark, sw: 1 });
    }
    return out;
}

function swampMotifs(rng, x, y, size, fill) {
    const out = [];
    const reed = shade(fill, -0.32);
    const pool = shade(fill, 0.22);
    const reeds = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < reeds; i++) {
        const rx = x + (rng() - 0.5) * size * 0.8;
        const ry = y + (rng() - 0.5) * size * 0.7;
        out.push({ shape: 'path', d: `M ${rx} ${ry} l 0 ${-size * 0.2}`, stroke: reed, sw: 1 });
    }
    out.push({
        shape: 'circle',
        cx: x + (rng() - 0.5) * size * 0.8,
        cy: y + (rng() - 0.5) * size * 0.7,
        r: size * 0.045,
        fill: pool,
        op: 0.8,
    });
    return out;
}

function tundraMotifs(rng, x, y, size, fill) {
    const out = [];
    const speck = shade(fill, 0.28);
    for (let i = 0; i < 3; i++) {
        out.push({
            shape: 'circle',
            cx: x + (rng() - 0.5) * size * 0.9,
            cy: y + (rng() - 0.5) * size * 0.8,
            r: size * 0.03,
            fill: speck,
        });
    }
    return out;
}

function beachMotifs(rng, x, y, size, fill) {
    const out = [];
    const grain = shade(fill, -0.14);
    for (let i = 0; i < 3; i++) {
        out.push({
            shape: 'circle',
            cx: x + (rng() - 0.5) * size * 0.9,
            cy: y + (rng() - 0.5) * size * 0.8,
            r: size * 0.022,
            fill: grain,
        });
    }
    return out;
}

function waterMotifs(rng, x, y, size, fill) {
    const out = [];
    const wave = shade(fill, 0.3);
    const dashes = 1 + (rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < dashes; i++) {
        const wx = x + (rng() - 0.5) * size * 0.7;
        const wy = y + (rng() - 0.5) * size * 0.8;
        const w = size * 0.3;
        out.push({ shape: 'path', d: `M ${wx - w / 2} ${wy} q ${w / 4} ${-w * 0.16} ${w / 2} 0 q ${w / 4} ${w * 0.16} ${w / 2} 0`, stroke: wave, sw: 1, op: 0.7 });
    }
    return out;
}

const MOTIF_GENERATORS = {
    plains: plainsMotifs,
    hills: hillsMotifs,
    forest: forestMotifs,
    mountains: mountainsMotifs,
    desert: desertMotifs,
    swamp: swampMotifs,
    tundra: tundraMotifs,
    beach: beachMotifs,
    water: waterMotifs,
};

/**
 * Deterministic motif list for one hex. Unknown/missing terrain ids fall back
 * to plains motifs — byte-identical to the base-fill fallback law in
 * TerrainLayer (a stored unknown id paints plains + a ⚠ badge).
 * @returns {Array<{shape:'path'|'circle'}>}
 */
export function detailMotifsForHex(terrainId, col, row, size) {
    const { x, y } = hexToPixel(col, row, size);
    const generator = MOTIF_GENERATORS[terrainId] || MOTIF_GENERATORS.plains;
    const fill = FILL_BY_ID[terrainId] || FILL_BY_ID.plains;
    return generator(mulberry32(seedFor(terrainId, col, row)), x, y, size, fill);
}
