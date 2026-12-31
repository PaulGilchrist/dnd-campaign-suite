// P2-04: the settlement prop scatter — ONE seeded law shared by BOTH boards.
// The 3D diorama (settlement3dScene._placePropLanes) draws these lanes as
// instanced primitives; the 2D authoring board (SettlementPropLayer) draws the
// SAME items as family sprites (itemSpriteHref), so a town grows the SAME grove
// on both surfaces (owner parity call 2026-12-30: the encounter 2D maps already
// wear tree/rock sprites — the settlement 2D board joins them).
//
// Pure: no THREE, no DOM — cell-unit coordinates, deterministic hash per cell
// (propGeometry.hashCell), occupancy law = building footprints (+1 margin) and
// every road centerline cell (+1 margin), scan stride 2 so the grove never
// reads as a lattice.

import { hashCell } from './propGeometry.js';
import { roadRenderPoints } from './settlementGeometry.js';

// Lane → 2D sprite family (the encounter 2D mapping law: species ride their
// family's art — tree.png / boulder.png / bush.png).
export const LANE_FAMILIES = {
    spruce: 'tree',
    pine: 'tree',
    broad: 'tree',
    willow: 'tree',
    rocksA: 'boulder',
    rocksB: 'boulder',
    bushes: 'bush',
};

// Cells a prop must not stand on — building footprints (+1 margin) and every
// road centerline cell (+1 margin). Lifted verbatim from the 3D scene's
// _propOccupied so both boards obey ONE occupancy law.
export function propOccupiedCells(roads, buildings) {
    const occupied = new Set();
    for (const b of buildings || []) {
        for (let gx = b.x - 1; gx < b.x + b.w + 1; gx += 1) {
            for (let gy = b.y - 1; gy < b.y + b.h + 1; gy += 1) occupied.add(`${gx},${gy}`);
        }
    }
    for (const road of roads || []) {
        const pts = roadRenderPoints(road, roads || []);
        for (const p of pts) {
            const cx = Math.floor(p.x);
            const cz = Math.floor(p.y);
            for (let dx = -1; dx <= 1; dx += 1) {
                for (let dz = -1; dz <= 1; dz += 1) occupied.add(`${cx + dx},${cz + dz}`);
            }
        }
    }
    return occupied;
}

/**
 * The seeded grove for one board. Items carry cell-unit {x, z, qy, s, sy}
 * (3D) plus `s`/`family` for the 2D sprite face; `warm` marks maple canopies.
 * Same inputs → byte-identical lanes, forever (the hash law).
 */
export function scatterSettlementProps(gridSize, roads, buildings) {
    const occupied = propOccupiedCells(roads, buildings);
    const lanes = { spruce: [], pine: [], broad: [], willow: [], rocksA: [], rocksB: [], bushes: [] };
    for (let gx = 1; gx < gridSize - 1; gx += 2) {
        for (let gy = 1; gy < gridSize - 1; gy += 2) {
            if (occupied.has(`${gx},${gy}`)) continue;
            const h1 = hashCell(gx, gy, 101);
            if (h1 > 0.14) continue;
            const h2 = hashCell(gx, gy, 211);
            const h3 = hashCell(gx, gy, 307);
            const item = {
                x: gx + 0.5 + (h2 - 0.5) * 0.6,
                z: gy + 0.5 + (h3 - 0.5) * 0.6,
                qy: h3 * Math.PI * 2,
                sy: 0.8 + hashCell(gx, gy, 701) * 0.5,
            };
            // VARIETY law (P1-10 pass 2): two conifer shapes, oak/maple
            // broadleaf, willow, two rock shapes, bushes — no repeated solid.
            if (h1 < 0.03) lanes.spruce.push({ ...item, s: 0.65 + h2 * 0.6, family: LANE_FAMILIES.spruce });
            else if (h1 < 0.045) lanes.pine.push({ ...item, s: 0.75 + h2 * 0.6, family: LANE_FAMILIES.pine });
            else if (h1 < 0.07) lanes.broad.push({ ...item, s: 0.7 + h2 * 0.6, warm: hashCell(gx, gy, 601) > 0.5, family: LANE_FAMILIES.broad });
            else if (h1 < 0.085) lanes.willow.push({ ...item, s: 0.7 + h2 * 0.5, family: LANE_FAMILIES.willow });
            else if (h1 < 0.11) {
                const rock = { ...item, s: 0.6 + h2 * 0.6, family: LANE_FAMILIES.rocksA };
                (hashCell(gx, gy, 803) > 0.5 ? lanes.rocksA : lanes.rocksB).push(rock);
            } else lanes.bushes.push({ ...item, s: 0.7 + h3 * 0.5, family: LANE_FAMILIES.bushes });
        }
    }
    return lanes;
}
