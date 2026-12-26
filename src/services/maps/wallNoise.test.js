// Lane: the seeded PRNG behind the cavern wall rendering (owner decision
// 2026-12-26). The contract the contour noise relies on: same seed → same
// sequence, values inside [0, 1). The consumer-level determinism (same walls
// + gridSize → byte-identical contour) is pinned in cavernContours.test.js.
import { describe, it, expect } from 'vitest';
import { mulberry32 } from './wallNoise.js';

describe('wallNoise (mulberry32)', () => {
    it('is seed-deterministic and stays in [0, 1)', () => {
        const take = (rand, n) => Array.from({ length: n }, () => rand());
        const a = take(mulberry32(12345), 50);
        const b = take(mulberry32(12345), 50);
        expect(a).toEqual(b);
        for (const v of a) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });

    it('distinct seeds diverge', () => {
        const take = (seed, n) => Array.from({ length: n }, () => mulberry32(seed)());
        expect(take(1, 20)).not.toEqual(take(2, 20));
    });
});
