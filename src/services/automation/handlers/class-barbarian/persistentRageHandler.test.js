// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// persistentRageHandler.handle — deterministic contract tests for the
// Barbarian "Persistent Rage" passive rule: the validation branches (no rages
// at level; already at max, including the unset-ragePoints-defaults-to-full
// face), the corrupt-store validate-first refusal (NaN-GATE TIER-2 FENCE M
// lane 11), the once-per-long-rest refusal, the successful restore path
// (writes ragePoints + persistentRageUsed to the runtime store, logs an
// ability_use entry), and graceful handling of log-service failures. All
// dependencies are mocked; no timers, DOM, or network.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './persistentRageHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({ id: 1, timestamp: Date.now() }),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

describe('persistentRageHandler', () => {
    const campaignName = 'test-campaign';
    const playerName = 'TestBarbarian';

    function makePlayerStats(overrides = {}) {
        return {
            name: playerName,
            level: 15,
            class: {
                name: 'Barbarian',
                class_levels: [{ level: 15, rages: 4 }],
            },
            automation: { passives: [], actions: [] },
            ...overrides,
        };
    }

    function makeAction(overrides = {}) {
        return {
            name: 'Persistent Rage',
            automation: {
                type: 'passive_rule',
                effect: 'persistent_rage',
                ...overrides,
            },
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation(() => null);
        addEntry.mockResolvedValue({ id: 1, timestamp: Date.now() });
    });

    it('returns an info popup when the class level has zero rage uses — no store read, no write, no log', async () => {
        const stats = makePlayerStats({
            class: {
                name: 'Barbarian',
                class_levels: [{ level: 15, rages: 0 }],
            },
        });

        const result = await handle(makeAction(), stats, campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Persistent Rage');
        expect(result.payload.description).toContain('No rage uses available');
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // The max gate reads the stored bucket; an UNSET bucket defaults to the
    // class max via `storedRage ?? rageCount` (nothing to restore), so the
    // feature must not consume its once-per-long-rest use on the default face.
    it.each([
        { label: 'stored ragePoints equal the max', stored: 4 },
        { label: 'ragePoints unset — defaults to the class max', stored: null },
    ])('already at max ($label): info popup, zero writes, no log', async ({ stored }) => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'ragePoints' ? stored : null));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('already at maximum');
        expect(result.payload.description).toContain('4/4');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 11: a corrupt
    // ragePoints bucket coerces through Number() and `NaN >= rageCount` is
    // FALSE — the max gate would PASS and grant a free once-per-long-rest
    // restore. The validate-first guard refuses: loud console.error + defect
    // popup, ZERO writes (neither the restore nor the persistentRageUsed
    // stamp), no log row — a corrupt store is NOT a uses row. Infinity pins
    // that the check is FINITENESS, not NaN-ness.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses a corrupt stored ragePoints bucket (%s) with the defect popup, console.error, and zero writes — no free restore', async (_label, stored) => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'ragePoints' ? stored : null));
        const spy = vi.spyOn(console, 'error').mockReturnValue(undefined);

        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(
                'Persistent Rage could not be used — its stored ragePoints counter is invalid. Nothing was spent.',
            );
            expect(spy).toHaveBeenCalledTimes(1);
            expect(spy).toHaveBeenCalledWith(
                '[persistentRageHandler] Refusing rage-point restore — stored ragePoints is not a finite number:',
                playerName,
                stored,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
        }
    });

    it('blocks with an info popup when persistentRageUsed is true — zero writes, no log', async () => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'ragePoints') return 1;
            if (key === 'persistentRageUsed') return true;
            return null;
        });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Already used');
        expect(result.payload.description).toContain('Long Rest');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('restores rage points to max, marks the feature used, and logs the use', async () => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'ragePoints' ? 1 : null));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('Rage points restored to 4/4');
        // Exactly two writes, in order: the restore, then the once-per-long-rest stamp.
        expect(setRuntimeValue.mock.calls).toEqual([
            [playerName, 'ragePoints', 4, campaignName],
            [playerName, 'persistentRageUsed', true, campaignName],
        ]);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Persistent Rage',
            description: expect.stringContaining('1 -> 4'),
        }));
    });

    it('handles an addEntry rejection gracefully — the restore commits and the success popup still returns', async () => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'ragePoints' ? 1 : null));
        const failure = new Error('Log service unavailable');
        addEntry.mockRejectedValueOnce(failure);

        const spy = vi.spyOn(console, 'error').mockReturnValue(undefined);

        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Rage points restored');
            // The writes happen before the log attempt, so they survive its failure.
            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, 'ragePoints', 4, campaignName],
                [playerName, 'persistentRageUsed', true, campaignName],
            ]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(spy).toHaveBeenCalledWith('[persistentRageHandler:log-error]', failure);
        } finally {
            spy.mockRestore();
        }
    });
});
