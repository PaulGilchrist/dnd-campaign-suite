// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:35:04
// Lane: the wall-style known set (owner decision 2026-12-26) — the closed
// pair both the 2D cavern renderer and the 3D jitter consult. Mirrors the
// floorStyles lane (config/floorStyles.test.js).
import { describe, it, expect } from 'vitest';
import { WALL_STYLES, knownWallStyle } from './wallStyles.js';

describe('wallStyles', () => {
    it('is the closed two-style set', () => {
        expect(WALL_STYLES).toEqual(['built', 'cavern']);
        expect(Object.isFrozen(WALL_STYLES)).toBe(true);
    });

    it('known ids pass through; junk and absence fall to the built face', () => {
        expect(knownWallStyle('built')).toBe('built');
        expect(knownWallStyle('cavern')).toBe('cavern');
        // Case-sensitive known set — 'Cavern' is junk, not a synonym.
        for (const junk of [undefined, null, '', 'marble', 'Cavern', 42]) {
            expect(knownWallStyle(junk)).toBeNull();
        }
    });
});
