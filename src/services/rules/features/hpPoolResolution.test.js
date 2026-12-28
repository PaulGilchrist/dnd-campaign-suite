// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:57:30
// S247 FACE 2 — the pure HP-pool resolution core (hpPoolResolution.resolveHpPool).
// Pins the 2014 book's shared pool shape: ascending current-HP application order,
// subtract-each-creature's-hp, stop at the first creature whose hp exceeds the
// remaining pool, exact-fit inclusive ("equal to or less than"). The dice roll +
// the area/immunity gates + the effect application stay with the caller — the
// sleepService.hpPool / colorSprayService.hpPool faces fake ONLY the roll and ride
// this real core, so this file owns the RESOLUTION and they own their own lanes.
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

    it('stops at the first creature that exceeds the REMAINING pool — not merely the full pool — and the leftover passes through unchanged', () => {
        const candidates = [
            { name: 'A', currentHp: 10 },
            { name: 'B', currentHp: 12 },
            { name: 'C', currentHp: 30 },
        ];

        // pool 15: A (10) fits → remaining 5; B (12) fits 15 overall but > 5
        // remaining → STOP (C also excluded); this is the pin that kills a
        // compare-against-poolTotal-instead-of-remaining implementation.
        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 15 });

        expect(affected).toEqual(['A']);
        expect(remaining).toBe(5);
    });

    it('the fit boundary is INCLUSIVE — hp EQUAL to the remaining total is affected, one point over is not ("equal to or less than the remaining total")', () => {
        const candidates = [
            { name: 'Exact', currentHp: 15 },
            { name: 'Over', currentHp: 16 },
        ];

        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 15 });

        expect(affected).toEqual(['Exact']);
        expect(remaining).toBe(0);
    });

    it.each([
        ['an empty candidate set', []],
        ['a pool smaller than the lowest-HP creature', [{ name: 'Tanky', currentHp: 50 }, { name: 'Tougher', currentHp: 70 }]],
    ])('nobody is affected — %s: empty affected + the full pool remaining', (_label, candidates) => {
        const { affected, remaining } = resolveHpPool({ candidates, poolTotal: 12 });

        expect(affected).toEqual([]);
        expect(remaining).toBe(12);
    });

    it('equal-HP ties preserve the caller order (the book does not order equal-HP creatures — the table\'s selection order stands)', () => {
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

    it.each([
        ['undefined', undefined],
        ['NaN', NaN],
        ['Infinity', Infinity],
    ])('a non-finite poolTotal (%s) is a LOUD refusal — console.error + honest empty result, never a fabricated pool (no-fallbacks law)', (_label, poolTotal) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
        const candidates = [{ name: 'A', currentHp: 5 }];

        const result = resolveHpPool({ candidates, poolTotal });

        expect(result).toEqual({ affected: [], remaining: 0 });
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toContain('poolTotal is not a finite number');
    });

    it('every creature fits when the pool is large — the walk completes without a stop, all affected in ascending order, the remainder returned', () => {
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