// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock — RAW sign of the §8.3 zones half-cover lane
// (bug-zones-half-cover-ac-sign-inverted): half cover RAISES the target's AC by
// +2 (PHB 2024 ch.9), so an interposed target is HARDER to hit. A prior
// producer shipped HALF_COVER_AC = -2, making covered targets EASIER to hit
// (live: AC 10 resolved as 8).
//
// The lane's two ends are pinned with literal values elsewhere — stamp shape +
// enforcement_cover log bytes in coverService.test.js, reader fold + effective-
// AC/hit arithmetic + audit text in targetAcComputation.cover-no-stack.test.js
// (whose stamp is hand-seeded, never produced). What ONLY this file owns is the
// WIRE BETWEEN THEM: the stamp adjudicateCoverShot actually writes is the stamp
// computeTargetAc actually reads and folds. One end-to-end test pins the sign
// across that seam with a literal +2 (never −2), so the two unit suites cannot
// drift the stamp shape on one side while both stay green.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../encounters/combatData.js', () => ({ getCurrentCombatRound: () => 1 }));
vi.mock('../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
// rangeValidation + maps/lineOfSight stay UNMOCKED: pure, real geometry.

import { adjudicateCoverShot } from './coverService.js';
import { computeTargetAc } from '../../hooks/combat/targetAcComputation.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
// Straight ray (0,0)→(6,0) with the Goblin on interior cell (3,0) — the same
// hand-derived geometry coverService.test.js pins (interior (1,0)…(5,0)).
const from = { gridX: 0, gridY: 0 };
const to = { gridX: 6, gridY: 0 };
const blocker = { name: 'Goblin', gridX: 3, gridY: 0 };

describe('§8.3 half-cover RAW sign across the producer→reader wire (+2, never −2)', () => {
    const store = {};

    beforeEach(() => {
        vi.clearAllMocks();
        for (const k of Object.keys(store)) delete store[k];
        // The real runtime store is write-then-read; bridge the mocks the same
        // way so the producer's stamp is visible to the reader exactly as in
        // production (no hand-seeded shapes anywhere in this test).
        getRuntimeValue.mockImplementation((name, key) => (store[`${name}.${key}`] ?? null));
        setRuntimeValue.mockImplementation((name, key, value) => { store[`${name}.${key}`] = value; });
    });

    it('the stamp adjudicateCoverShot writes is the stamp computeTargetAc folds: raw AC 10 stays 10, cover channel carries +2 (never −2)', () => {
        const stamp = adjudicateCoverShot({
            campaignName: CAMPAIGN,
            attackerName: 'Hero',
            targetName: 'Guard',
            from,
            to,
            players: [blocker],
        });
        expect(stamp).not.toBeNull(); // the shot through the Goblin's cell is covered

        const ctx = { rollType: 'attack', attackerName: 'Hero' };
        // targetAc stays RAW; the +2 rides the context cover channel
        // (computeEffectiveAc folds it), so the row reads 10 + 2 = 12, never 8.
        expect(computeTargetAc(ctx, { name: 'Guard', type: 'npc', ac: 10 }, [], CAMPAIGN)).toBe(10);
        expect(ctx.coverAcBonus).toBe(2);
        expect(ctx.coverLevel).toBe('half');
        expect(ctx.coverReason).toBe('Goblin');
    });
});