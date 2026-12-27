// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:41:21
// Lane: the floor-style known set (map-visual-polish Phase 3, audit item 15) —
// the closed rules set both the 2D patterns and the 3D textures consult.
// This file owns the known/junk boundary (GridAndWalls.test.jsx delegates it
// here); consumer lanes cover the render face: fill priority + pattern defs
// (GridAndWalls.test.jsx), 3D texture (map3dScene.floor.test.js), picker
// options (MapToolbar.test.jsx).
import { describe, it, expect } from 'vitest';
import { FLOOR_STYLES, knownFloorStyle, floorPatternId } from './floorStyles.js';

describe('floorStyles', () => {
    it('is the closed, frozen four-material set', () => {
        expect(FLOOR_STYLES).toEqual(['stone', 'tile', 'wood', 'dirt']);
        expect(Object.isFrozen(FLOOR_STYLES)).toBe(true);
    });

    it('known ids pass through to their pattern; junk and absence fall to the theme face', () => {
        expect(knownFloorStyle('wood')).toBe('wood');
        expect(floorPatternId('wood')).toBe('map-floor-wood');
        // Case-sensitive known set — 'Wood' is junk, not a synonym.
        for (const junk of [undefined, null, '', 'marble', 'Wood', 42]) {
            expect(knownFloorStyle(junk)).toBeNull();
            expect(floorPatternId(junk)).toBeNull();
        }
    });
});
