// Seeded PRNG for the cavern wall rendering (owner decision 2026-12-26):
// the 2D contour noise (services/maps/cavernContours.js) samples a FIXED
// seeded lattice so every tab and every reload renders the identical rock.
// Determinism is the whole contract — render-time Math.random would flicker
// the wall faces between renders.

// mulberry32 — small, fast, well-distributed PRNG over a 32-bit seed.
// Returns a function yielding [0, 1).
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
