// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:49:13
// Lane: the seeded PRNG behind the cavern wall rendering (owner decision
// 2026-12-26). cavernContours.js seeds ONE fixed stream (NOISE_SEED) to build
// its value-noise lattice at module load, so every tab and every reload renders
// the identical rock. The contract that lattice relies on: the stream is a
// deterministic function of the seed, every value lands in [0, 1), and the
// stream actually advances — a stuck seed would flatten the lattice to one value
// and erase every contour's wobble. Consumer-level determinism (same walls +
// gridSize → byte-identical contour) is pinned in cavernContours.test.js.
import { describe, it, expect } from 'vitest';
import { mulberry32 } from './wallNoise.js';

describe('wallNoise (mulberry32)', () => {
    it('is a deterministic, in-range, advancing, seed-sensitive stream', () => {
        const draw = (seed, n) => {
            const rand = mulberry32(seed);
            return Array.from({ length: n }, () => rand());
        };
        const seq = draw(12345, 64);
        // Determinism: the same seed replays the identical stream.
        expect(draw(12345, 64)).toEqual(seq);
        // Range: every value lands in [0, 1) — the value-noise field depends on it.
        for (const v of seq) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
        // Advances: not stuck on a single value (a dead state mutation would
        // flatten the noise lattice and erase the wall wobble).
        expect(new Set(seq).size).toBeGreaterThan(1);
        // Seed-sensitive: a different seed is a different stream.
        expect(draw(54321, 64)).not.toEqual(seq);
    });
});