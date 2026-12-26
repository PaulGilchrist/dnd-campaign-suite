// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Landing-placement contract for the 3D scene. The scene constructor needs
// WebGL (jsdom has none), so only the pure, rng-injected landing math is
// unit-tested here; the flight/animation lanes are verified live (Playwright)
// and the value math lives in diceUtils.test.js.
import { describe, expect, it } from 'vitest';
import { landingSpots } from './diceScene';

const PAIR_SEPARATION = 2.6;

describe('landingSpots — single die', () => {
    it('lands inside the margin-clamped frame', () => {
        for (let i = 0; i < 50; i += 1) {
            const [spot] = landingSpots(1, 8, 6, 2.4);
            expect(Math.abs(spot.x)).toBeLessThanOrEqual(8 - 2.4 + 1e-9);
            // The +0.4 y bias dnd-tools shipped rides on top of the clamp.
            expect(spot.y).toBeLessThanOrEqual(6 - 2.4 + 0.4 + 1e-9);
            expect(spot.y).toBeGreaterThanOrEqual(-(6 - 2.4) - 1e-9);
        }
    });

    it('collapses to the frame center when the margins eat the whole frame', () => {
        const [spot] = landingSpots(1, 2, 2, 2.4, () => 0.9);
        expect(spot.x).toBe(0);
        expect(spot.y).toBeCloseTo(0.4);
    });
});

describe('landingSpots — percentile pair (d100)', () => {
    it('places the two d10s exactly PAIR_SEPARATION apart', () => {
        for (let i = 0; i < 50; i += 1) {
            const [a, b] = landingSpots(2, 8, 6, 2.4);
            expect(b.x - a.x).toBeCloseTo(PAIR_SEPARATION, 9);
            // Opposing jitter: each die moves at most PAIR_Y_JITTER from the
            // shared center line, so the pair's vertical spread tops out at
            // twice the jitter — and the clamp keeps both inside the frame.
            expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1.0 + 1e-9);
            expect(Math.abs(a.y)).toBeLessThanOrEqual(6 - 2.4 + 1e-9);
            expect(Math.abs(b.y)).toBeLessThanOrEqual(6 - 2.4 + 1e-9);
        }
    });

    it('is deterministic under an injected rng (mid-roll: centered, jitter 0.25)', () => {
        const spots = landingSpots(2, 8, 6, 2.4, () => 0.5);
        expect(spots).toHaveLength(2);
        expect(spots[0].x).toBeCloseTo(-PAIR_SEPARATION / 2);
        expect(spots[1].x).toBeCloseTo(PAIR_SEPARATION / 2);
        expect(spots[0].y).toBeCloseTo(0.25);
        expect(spots[1].y).toBeCloseTo(-0.25);
    });

    it('keeps both dice inside the frame on a narrow viewport (y clamps, x degrades to the separation)', () => {
        // halfW smaller than the separation: the pair still lands centered,
        // hugging the frame — graceful edge clamp, never off-screen centers.
        const spots = landingSpots(2, 3, 3, 2.4, () => 0.99);
        for (const spot of spots) {
            expect(Math.abs(spot.y)).toBeLessThanOrEqual(3 - 2.4 + 1e-9);
        }
        expect(spots[1].x - spots[0].x).toBeCloseTo(PAIR_SEPARATION, 9);
    });

    it('returns one spot for one die and two for the pair', () => {
        expect(landingSpots(1, 8, 6, 2.4)).toHaveLength(1);
        expect(landingSpots(2, 8, 6, 2.4)).toHaveLength(2);
    });
});