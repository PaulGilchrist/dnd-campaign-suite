// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:27:56
import { handle, activateBulwarkOfForce } from './bulwarkOfForceHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

const makePlayerStats = (overrides = {}) => ({
    name: 'Test Fighter',
    level: 5,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    ...overrides,
});

const makeAction = (auto = {}) => ({
    name: 'Bulwark of Force',
    automation: {
        type: 'bulwark_of_force',
        range: '30_ft',
        duration: '1_round',
        casting_time: '1 bonus action',
        ...auto,
    },
});

const campaignName = 'test-campaign';

describe('bulwarkOfForceHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe('handle', () => {
        it('returns modal with creature targets when not already active', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(false);
            damageUtils.getCombatContext.mockResolvedValue({
                creatures: [
                    { name: 'Test Fighter' },
                    { name: 'Ally Joe' },
                    { name: 'Ally Sue' },
                ],
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('bulwarkOfForceTarget');
            expect(result.payload.maxTargets).toBe(3);
            expect(result.payload.creatureTargets).toEqual([
                { name: 'Ally Joe' },
                { name: 'Ally Sue' },
            ]);
        });

        it('returns modal with empty targets list when no combat context', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(false);
            damageUtils.getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('bulwarkOfForceTarget');
            expect(result.payload.creatureTargets).toEqual([]);
        });

        it('returns error popup when bulwark is already active', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(true);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Bulwark of Force is already active.');
        });

        // Floor of max(1, INT modifier): bonus 0 and negative bonus ride the Math.max floor
        // (rules-true finite faces). Identity path (INT > 1) is pinned by the modal test
        // above (INT 3 -> maxTargets 3). Class A flip (modifier-laundering family): the
        // retired `|| 0` tail is GONE — a missing/corrupt Intelligence row no longer
        // resolves "identically to bonus 0"; the validate-first gate refuses it LOUDLY (see
        // the refusal it.each below).
        it.each([
            [0, 1],
            [-5, 1],
        ])('uses max(1, INT modifier) for maxTargets: INT bonus=%i -> maxTargets=%i', async (intBonus, expectedMax) => {
            runtimeState.getRuntimeValue.mockReturnValue(false);

            const stats = makePlayerStats({
                abilities: [{ name: 'Intelligence', bonus: intBonus }],
            });

            const result = await handle(makeAction(), stats, campaignName, 'test-map');

            expect(result.payload.maxTargets).toBe(expectedMax);
        });

        // Class A (modifier-laundering family) regression: the retired `|| 0` tail laundered
        // a corrupt/missing Intelligence row into a fabricated maxTargets of 1. The action
        // firing IS the feature's presence proof, so a non-finite INT is CORRUPT —
        // validate-first refuses LOUDLY (popup, no modal), zero writes.
        it.each([
            ['missing Intelligence row', []],
            ['Intelligence row without bonus', [{ name: 'Intelligence' }]],
            ['non-numeric Intelligence bonus', [{ name: 'Intelligence', bonus: 'abc' }]],
        ])('handle refuses with %s: loud refusal popup, no modal', async (_label, abilities) => {
            runtimeState.getRuntimeValue.mockReturnValue(false);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), makePlayerStats({ abilities }), campaignName, 'test-map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('requires a valid Intelligence modifier');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            consoleErrorSpy.mockRestore();
        });
    });

    describe('activateBulwarkOfForce', () => {
        it('activates bulwark and sets targets', async () => {
            const result = await activateBulwarkOfForce(
                makeAction(),
                makePlayerStats(),
                campaignName,
                ['Ally Joe', 'Ally Sue']
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Ally Joe, Ally Sue');

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Test Fighter',
                'bulwarkOfForceActive',
                true,
                campaignName
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Test Fighter',
                'bulwarkOfForceTargets',
                ['Ally Joe', 'Ally Sue'],
                campaignName
            );
        });

        it('clamps targets to max allowed', async () => {
            const stats = makePlayerStats({
                abilities: [{ name: 'Intelligence', bonus: 1 }],
            });

            await activateBulwarkOfForce(
                makeAction(),
                stats,
                campaignName,
                ['Ally A', 'Ally B', 'Ally C']
            );

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Test Fighter',
                'bulwarkOfForceTargets',
                ['Ally A'],
                campaignName
            );
        });

        it('sets expiration when activating bulwark', async () => {
            await activateBulwarkOfForce(
                makeAction(),
                makePlayerStats(),
                campaignName,
                ['Ally Joe']
            );

            expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'Test Fighter', targetName: 'Test Fighter', effects: [{ type: 'remove_bulwark_of_force' }], campaignName, rounds: undefined, expireOnCreatureName: 'Test Fighter' });
        });

        it('logs the ability use when activating bulwark', async () => {
            await activateBulwarkOfForce(
                makeAction(),
                makePlayerStats(),
                campaignName,
                ['Ally Joe']
            );

            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: 'Test Fighter',
                abilityName: 'Bulwark of Force',
                description: expect.stringContaining('Ally Joe'),
                timestamp: expect.any(Number),
            });
        });

        it('handles empty targets list', async () => {
            const result = await activateBulwarkOfForce(
                makeAction(),
                makePlayerStats(),
                campaignName,
                []
            );

            expect(result.payload.description).toContain('0 target(s)');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Test Fighter',
                'bulwarkOfForceTargets',
                [],
                campaignName
            );
        });

        // Class A (modifier-laundering family) regression — WRITE-LEG twin: a corrupt/missing
        // Intelligence row would launder into a fabricated maxTargets clamp on the written
        // bulwarkOfForceTargets list (a resolving game-state write). Refuse LOUDLY BEFORE any
        // write — zero setRuntimeValue/addExpiration/addEntry.
        it.each([
            ['missing Intelligence row', []],
            ['non-numeric Intelligence bonus', [{ name: 'Intelligence', bonus: 'abc' }]],
        ])('activateBulwarkOfForce refuses with %s: loud refusal popup, ZERO writes', async (_label, abilities) => {
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await activateBulwarkOfForce(
                makeAction(),
                makePlayerStats({ abilities }),
                campaignName,
                ['Ally Joe', 'Ally Sue']
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('requires a valid Intelligence modifier');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            consoleErrorSpy.mockRestore();
        });
    });
});

