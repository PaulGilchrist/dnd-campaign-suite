// P2-04 lane: the shared settlement grove law — determinism (same inputs,
// byte-identical lanes, forever), the occupancy law (no prop on a building
// footprint or road-centerline cell, +1 margin), and the lane→family mapping
// the 2D sprite layer rides.
import { describe, it, expect } from 'vitest';
import {
    scatterSettlementProps,
    propOccupiedCells,
    LANE_FAMILIES,
} from './settlementPropScatter.js';

const ROADS = [{
    id: 'r1',
    width: 1.5,
    cells: ['4,2', '5,2', '6,2', '7,2', '8,2', '9,2', '10,2', '11,2', '12,2', '13,2'],
}];
const BUILDINGS = [{ id: 'b1', type: 'inn', x: 2, y: 6, w: 4, h: 3, rotation: 0 }];

describe('scatterSettlementProps', () => {
    it('is deterministic: the same board grows the byte-identical grove', () => {
        const a = scatterSettlementProps(20, ROADS, BUILDINGS);
        const b = scatterSettlementProps(20, ROADS, BUILDINGS);
        expect(a).toEqual(b);
    });

    it('grows a real grove on a synthetic town and every item carries its lane family', () => {
        const lanes = scatterSettlementProps(24, ROADS, BUILDINGS);
        const total = Object.values(lanes).flat().length;
        expect(total).toBeGreaterThan(10);
        for (const [lane, family] of Object.entries(LANE_FAMILIES)) {
            for (const item of lanes[lane]) {
                expect(item.family).toBe(family);
            }
        }
    });

    it('never stands a prop on an occupied cell (building footprints + road centerlines, +1 margin)', () => {
        const lanes = scatterSettlementProps(24, ROADS, BUILDINGS);
        const occupied = propOccupiedCells(ROADS, BUILDINGS);
        for (const item of Object.values(lanes).flat()) {
            const cx = Math.floor(item.x);
            const cy = Math.floor(item.z);
            expect(occupied.has(`${cx},${cy}`), `prop at ${cx},${cy} must avoid occupied cells`).toBe(false);
        }
    });

    it('propOccupiedCells covers the building margin ring and the road band', () => {
        const occupied = propOccupiedCells(ROADS, BUILDINGS);
        // Building (2,6,4,3) + 1 margin → (1..6, 5..9).
        expect(occupied.has('2,6')).toBe(true);
        expect(occupied.has('1,5')).toBe(true);
        expect(occupied.has('6,9')).toBe(true);
        // Road centerline row 2 + margin → rows 1..3 along the run.
        expect(occupied.has('8,2')).toBe(true);
        expect(occupied.has('8,3')).toBe(true);
        // Far corner untouched.
        expect(occupied.has('20,20')).toBe(false);
    });
});
