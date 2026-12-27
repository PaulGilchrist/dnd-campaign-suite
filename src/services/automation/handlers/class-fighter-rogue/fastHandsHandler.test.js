// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:18:50
// Deterministic contract tests for the Fast Hands bonus-action handler's
// handle lane: popup/modal shapes and exact '_FastHands_usedRound' latch
// delegation through the oncePerTurn seam (latch internals are pinned in
// oncePerTurn.test.js — here we pin only the handler seam). The apply side
// (option selection → latch stamp → log row → description popup) lives in
// bonusActionChoiceHandler and is pinned in its own lane. Pure
// data-in/data-out over mocked seams — no timers, no DOM, no app churn.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

// Module-graph insurance: oncePerTurn.js (real module, loaded through the
// handle → checkOncePerTurn chain) imports addEntry from logService — the
// mock keeps this lane hermetic. Inert here: the handle lane writes no rows.
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

import { handle } from './fastHandsHandler.js';

beforeEach(() => {
    vi.clearAllMocks();
    // Order-independent defaults: latch unset, round 1 on the mirror.
    getRuntimeValue.mockReturnValue(null);
    getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: 'TestRogue' });
});

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestRogue',
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    const baseOptions = [
        { name: 'Sleight of Hand', description: 'Make a Sleight of Hand check.' },
        { name: "Thieves' Tools", description: "Use thieves' tools." },
        { name: 'Use an Object', description: 'Use an object.' },
    ];

    const { automation: overrideAutomation, ...restOverrides } = overrides;

    const automation = {
        type: 'fast_hands',
        options: overrideAutomation?.options ?? baseOptions,
        ...overrideAutomation,
    };

    return {
        name: 'Fast Hands',
        automation,
        ...restOverrides,
    };
}

describe('fastHandsHandler', () => {
    describe('handle', () => {
        it('returns error popup when options are empty or missing', async () => {
            const result = await handle(
                makeAction({ automation: { options: [] } }),
                makePlayerStats(),
                'test-campaign'
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fast Hands');
            expect(result.payload.description).toContain('no options available');
            expect(result.payload.automation).toEqual({ type: 'fast_hands', options: [] });

            // Raw action without an options key exercises the `auto.options || []` guard.
            const missingResult = await handle(
                { name: 'Fast Hands', automation: { type: 'fast_hands' } },
                makePlayerStats(),
                'test-campaign'
            );

            expect(missingResult.type).toBe('popup');
            expect(missingResult.payload.description).toContain('no options available');
            expect(missingResult.payload.automation).toEqual({ type: 'fast_hands' });
        });

        it.each([
            ['omitted', {}],
            ['false', { oncePerTurn: false }],
        ])('returns modal and skips the latch check when oncePerTurn is %s', async (_label, automationOverride) => {
            const action = makeAction({ automation: automationOverride });
            const result = await handle(action, makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('bonusActionChoice');
            expect(result.payload.action).toBe(action);
            expect(result.payload.options).toHaveLength(3);

            const names = result.payload.options.map(o => o.name);
            expect(names).toContain('Sleight of Hand');
            expect(names).toContain("Thieves' Tools");
            expect(names).toContain('Use an Object');

            // Falsy oncePerTurn must never consult the once-per-turn latch.
            expect(getCombatContext).not.toHaveBeenCalled();
            expect(getRuntimeValue).not.toHaveBeenCalled();
        });

        it('returns once-per-turn popup when the latch was set this round', async () => {
            getCombatContext.mockResolvedValue({ round: 3, activeCreatureName: 'TestRogue' });
            getRuntimeValue.mockReturnValue({ round: 3, activeCreature: 'TestRogue' });

            const action = makeAction({ automation: { oncePerTurn: true } });
            const result = await handle(action, makePlayerStats(), 'test-campaign');

            expect(getRuntimeValue).toHaveBeenCalledWith('TestRogue', '_FastHands_usedRound');
            // Campaign wiring through the checkOncePerTurn seam: a dropped
            // campaignName would silently read the wrong campaign's context.
            expect(getCombatContext).toHaveBeenCalledWith('test-campaign');
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fast Hands');
            expect(result.payload.description).toContain('once per turn');
        });

        it('returns modal when oncePerTurn round has advanced past stored round', async () => {
            getCombatContext.mockResolvedValue({ round: 4, activeCreatureName: 'TestRogue' });
            getRuntimeValue.mockReturnValue({ round: 3, activeCreature: 'TestRogue' });

            const action = makeAction({ automation: { oncePerTurn: true } });
            const result = await handle(action, makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('bonusActionChoice');
        });
    });
});
