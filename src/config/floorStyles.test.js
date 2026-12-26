// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// Lane: the floor-style known set (map-visual-polish Phase 3, audit item 15) —
// the closed rules set both the 2D patterns and the 3D textures consult.
import { describe, it, expect } from 'vitest';
import { FLOOR_STYLES, knownFloorStyle, floorPatternId } from './floorStyles.js';

describe('floorStyles', () => {
    it('is the closed four-material set', () => {
        expect(FLOOR_STYLES).toEqual(['stone', 'tile', 'wood', 'dirt']);
    });

    it('known ids pass through; junk and absence fall to the theme face', () => {
        expect(knownFloorStyle('wood')).toBe('wood');
        for (const junk of [undefined, null, '', 'marble', 42]) {
            expect(knownFloorStyle(junk)).toBeNull();
        }
    });

    it('the pattern id follows the known set only', () => {
        expect(floorPatternId('tile')).toBe('map-floor-tile');
        expect(floorPatternId('junk')).toBeNull();
        expect(floorPatternId(undefined)).toBeNull();
    });
});
