// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S247 FACE 2 — the pure HP-pool resolution core (hpPoolResolution.resolveHpPool).
// Pins the 2014 book's shared pool shape: ascending current-HP application order,
// subtract-each-creature's-hp, stop at the first creature whose hp exceeds the
// remaining pool, exact-fit inclusive ("equal to or less than"). The dice roll +
// the area/immunity gates + the effect application stay with the caller (the
// sleepService face / the Color Spray follow-on) — this file pins the RESOLUTION only.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveHpPool } from './hpPoolResolution.js';

describe('resolveHpPool — 2014 hit-point-pool resolution', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('applies in ASCENDING current-HP order regardless of input order (the book: "starting with the creature that has the lowest")', () => {
        const candidates = [
            { name: 'Mid', currentHp: 20 },
            { name: 'Lowest', currentHp: 5 },
            { name: 'Highest', currentHp: 40 },
        ];

        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 25 });

        // 5 (Lowest) + 20 (Mid) = 25 fits exactly; 40 (Highest) exceeds.
        expect(affected).toEqual(['Lowest', 'Mid']);
        expect(remaining).toBe(0);
    });

    it('stops at the first creature that exceeds the remaining pool — higher-HP creatures are NOT affected either', () => {
        const candidates = [
            { name: 'A', currentHp: 10 },
            { name: 'B', currentHp: 12 },
            { name: 'C', currentHp: 30 },
        ];

        // pool 15: A (10) fits → remaining 5; B (12) > 5 → STOP (C also excluded).
        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 15 });

        expect(affected).toEqual(['A']);
        expect(remaining).toBe(5);
    });

    it('exact fit is INCLUSIVE — "equal to or less than the remaining total" (hp == remaining is affected)', () => {
        const candidates = [
            { name: 'Exact', currentHp: 15 },
            { name: 'Over', currentHp: 16 },
        ];

        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 15 });

        expect(affected).toEqual(['Exact']);
        expect(remaining).toBe(0);
    });

    it('an empty candidate set resolves to no affected + the full pool remaining', () => {
        const { affected, remaining } = resolveHpPool({ candidates: [], poolTotal: 23 });

        expect(affected).toEqual([]);
        expect(remaining).toBe(23);
    });

    it('a pool smaller than the lowest-HP creature affects nobody (remaining = the full pool)', () => {
        const candidates = [
            { name: 'Tanky', currentHp: 50 },
            { name: 'Tougher', currentHp: 70 },
        ];

        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 12 });

        expect(affected).toEqual([]);
        expect(remaining).toBe(12);
    });

    it('equal-HP ties preserve the caller order (stable sort — the book does not order equal-HP creatures)', () => {
        const candidates = [
            { name: 'First', currentHp: 10 },
            { name: 'Second', currentHp: 10 },
            { name: 'Third', currentHp: 10 },
        ];

        // pool 25: First (10) → 15, Second (10) → 5, Third (10) > 5 → stop.
        const { affected } = resolveHpPool({ candidates, poolTotal: 25 });

        expect(affected).toEqual(['First', 'Second']);
    });

    it('does NOT mutate the caller candidate array (copies before sorting)', () => {
        const candidates = [
            { name: 'B', currentHp: 20 },
            { name: 'A', currentHp: 5 },
        ];
        const snapshot = candidates.map(c => c.name);

        resolveHpPool({ candidates, poolTotal: 100 });

        expect(candidates.map(c => c.name)).toEqual(snapshot);
    });

    it('a non-finite poolTotal is a LOUD refusal — console.error + honest empty result, never a fabricated pool (no-fallbacks law)', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
        const candidates = [{ name: 'A', currentHp: 5 }];

        const result = resolveHpPool({ candidates, poolTotal: undefined });

        expect(result).toEqual({ affected: [], remaining: 0 });
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toContain('poolTotal is not a finite number');
    });

    it('every creature fits when the pool is large — all affected in ascending order, the remainder returned', () => {
        const candidates = [
            { name: 'C', currentHp: 7 },
            { name: 'A', currentHp: 1 },
            { name: 'B', currentHp: 3 },
        ];

        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 100 });

        expect(affected).toEqual(['A', 'B', 'C']);
        expect(remaining).toBe(89); // 100 - 1 - 3 - 7
    });
});
