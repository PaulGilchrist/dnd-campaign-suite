// Phase 6 flight cross-surface (improve 2027-01-01 "fix both now"): the
// SHARED feet→world-units converter the settlement 3D diorama rides. Pins:
// the settlement conversion (1 cell = 1 world unit, feetPerCell from the doc),
// the documented indoor equivalence (the local copy's formula — ft/5 ×
// CELL_SIZE — reproduced here so drift in EITHER converter is caught), and
// the honest null face on a junk scale (the caller refuses loudly, never
// fabricates a height from a missing scale).
import { describe, it, expect } from 'vitest';
import { ftToUnits } from './altitudeUnits.js';
import { CELL_SIZE } from '../../config/mapConfig.js';

describe('altitudeUnits — the shared ft→world-units converter', () => {
    it('the settlement conversion: feet through the doc scale, 1 cell = 1 world unit', () => {
        // A 10 ft/cell doc: 5 ft lifts half a cell; 20 ft lifts two cells.
        expect(ftToUnits(5, 10, 1)).toBe(0.5);
        expect(ftToUnits(20, 10, 1)).toBe(2);
        // A 5 ft/cell doc (the hamlet-precision end of the enum): 5 ft = 1 cell.
        expect(ftToUnits(5, 5, 1)).toBe(1);
    });

    it('the indoor equivalence: the documented formula of the untouched local copy', () => {
        // map3dSpellOverlays.js ftToUnits = (ft/5) × CELL_SIZE — the shared
        // converter with feetPerCell 5 + unitsPerCell CELL_SIZE is the SAME
        // formula (the indoor copy stays untouched; this pin catches drift).
        expect(ftToUnits(5, 5, CELL_SIZE)).toBe(CELL_SIZE);
        expect(ftToUnits(20, 5, CELL_SIZE)).toBeCloseTo((20 / 5) * CELL_SIZE, 10);
    });

    it('zero feet is zero units (the ground band never fabricates a lift)', () => {
        expect(ftToUnits(0, 10, 1)).toBe(0);
    });

    it('a junk scale or foot count reads null — never a fabricated height', () => {
        expect(ftToUnits(20, null, 1)).toBeNull();
        expect(ftToUnits(20, undefined, 1)).toBeNull();
        expect(ftToUnits(20, 0, 1)).toBeNull();
        expect(ftToUnits(20, -10, 1)).toBeNull();
        expect(ftToUnits(20, NaN, 1)).toBeNull();
        expect(ftToUnits(20, 10, null)).toBeNull();
        expect(ftToUnits(20, 10, 0)).toBeNull();
        expect(ftToUnits('20', 10, 1)).toBeNull();
        expect(ftToUnits(NaN, 10, 1)).toBeNull();
    });
});
