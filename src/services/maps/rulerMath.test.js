// One reading of ruler distance, shared by the 2D overlay and every 3D lane
// (plan 3d-gameplay Phase 1). The bytes below are the ones RulerOverlay.jsx
// has always rendered — this file pins the seam they were extracted from.
import { describe, it, expect } from 'vitest';
import { rulerLegCells, rulerLabel } from './rulerMath.js';

describe('rulerLegCells', () => {
    it('is euclidean in cells', () => {
        expect(rulerLegCells({ gridX: 0, gridY: 0 }, { gridX: 3, gridY: 4 })).toBe(5);
        expect(rulerLegCells({ gridX: 2, gridY: 2 }, { gridX: 2, gridY: 2 })).toBe(0);
    });
});

describe('rulerLabel', () => {
    it('reads feet + cells with the historical 2D bytes', () => {
        expect(rulerLabel({ gridX: 0, gridY: 0 }, { gridX: 0, gridY: 0 })).toBe('0 ft (0 cells)');
        expect(rulerLabel({ gridX: 0, gridY: 0 }, { gridX: 1, gridY: 0 })).toBe('5 ft (1 cell)');
        expect(rulerLabel({ gridX: 0, gridY: 0 }, { gridX: 3, gridY: 4 })).toBe('25 ft (5 cells)');
    });
});
