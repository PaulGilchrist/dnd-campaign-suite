// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-15
// Contract suite for largeFormHandler (Giant ancestry "Large Form" toggle):
// exact popup strings, exact runtime-key writes (largeFormActive,
// largeFormActive_restUsed, activeBuffs), buff-entry shape, and campaign-log
// pin. Fully deterministic — runtime store and log service mocked, no timers
// (game is strictly turn-based). Update in step with handler source changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './largeFormHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';
const playerName = 'Test Character';

const ACTIVATED_DESCRIPTION = 'Large Form activated! Size changes to Large, Speed increases by 10 feet, Advantage on Strength checks for 10 minutes.';
const LOG_DESCRIPTION = `${playerName} activated Large Form! Size changes to Large, Speed increases by 10 feet, Advantage on Strength checks for 10 minutes.`;

function makeAction(overrides = {}) {
    return {
        name: 'Large Form',
        automation: {
            type: 'large_form',
            duration: '10_minutes',
            casting_time: '1_bonus_action',
            resourceCost: 'long_rest',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 5,
        class: { name: 'Giant' },
        ...overrides,
    };
}

// Router over the runtime-store keys the handler reads; unlisted keys -> null.
function mockRuntime(values = {}) {
    getRuntimeValue.mockImplementation((_name, key) =>
        Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null,
    );
}

function buffWrites() {
    return vi.mocked(setRuntimeValue).mock.calls.filter(call => call[1] === 'activeBuffs');
}

// Latest value per runtime key across all setRuntimeValue calls in this test.
function writesByKey() {
    return Object.fromEntries(
        vi.mocked(setRuntimeValue).mock.calls.map(([, key, value]) => [key, value]),
    );
}

describe('largeFormHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it('blocks activation below level 5 — exact info popup, no writes', async () => {
            const result = await handle(makeAction(), makePlayerStats({ level: 4 }), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Large Form',
                    automationType: 'large_form',
                    description: 'Large Form requires character level 5.',
                    automation: makeAction().automation,
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal fix 2026-12-15): the level-5 refusal
            // now leaves exactly one campaign-log row (popup unchanged).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'large_form_refused',
                reason: 'insufficient_level',
                characterName: playerName,
                abilityName: 'Large Form',
                description: 'Large Form refused: requires character level 5. Nothing spent.',
            }));
        });

        it('blocks activation once used until a Long Rest — exact popup, no writes', async () => {
            mockRuntime({ largeFormActive: false, largeFormActive_restUsed: true });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Large Form has been used and cannot be used again until a Long Rest.',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal fix 2026-12-15): the long-rest-latch
            // refusal now leaves exactly one campaign-log row (popup unchanged).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'large_form_refused',
                reason: 'long_rest_latched',
                characterName: playerName,
                abilityName: 'Large Form',
                description: 'Large Form refused: already used since the last Long Rest. Nothing spent.',
            }));
        });

        it('toggles off when active — ends form, clears flag, preserves other buffs', async () => {
            mockRuntime({
                largeFormActive: true,
                activeBuffs: [
                    { name: 'Large Form', effect: 'large_form' },
                    { name: 'Other Buff', effect: 'other' },
                ],
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Large Form ended.');
            // Observable outcome: exactly two writes, correct final values.
            // Order is not asserted — these are independent runtime keys whose
            // final state is what callers observe.
            const writes = writesByKey();
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(writes.activeBuffs).toEqual([{ name: 'Other Buff', effect: 'other' }]);
            expect(writes.largeFormActive).toBe(false);
        });

        it('coerces non-array stored buffs to [] when toggling off', async () => {
            mockRuntime({ largeFormActive: true, activeBuffs: 'not-an-array' });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.payload.description).toBe('Large Form ended.');
            expect(buffWrites()).toHaveLength(1);
            expect(buffWrites()[0][2]).toEqual([]);
        });

        it('activates — full popup, ordered runtime writes, exact buff shape, and log entry', async () => {
            mockRuntime({ largeFormActive: false, activeBuffs: [{ name: 'Other Buff', effect: 'other' }] });
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Large Form',
                    automationType: 'large_form',
                    description: ACTIVATED_DESCRIPTION,
                    automation: action.automation,
                },
            });
            // Observable outcome: exactly three writes with correct final values
            // (flag on, rest-used latch on, appended buff list). Write order is
            // intentionally NOT pinned — the keys are independent.
            expect(setRuntimeValue).toHaveBeenCalledTimes(3);
            const writes = writesByKey();
            expect(writes.largeFormActive).toBe(true);
            expect(writes.largeFormActive_restUsed).toBe(true);
            expect(writes.activeBuffs).toEqual([
                { name: 'Other Buff', effect: 'other' },
                { name: 'Large Form', effect: 'large_form', duration: '10_minutes', hasAutomation: true },
            ]);
            // AGENTS.md: every automation logs to the campaign log when triggered.
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Large Form',
                description: LOG_DESCRIPTION,
                timestamp: expect.any(Number),
            });
        });

        it('does not duplicate the buff entry when one already exists', async () => {
            const existing = [{ name: 'Large Form', effect: 'large_form' }];
            mockRuntime({ largeFormActive: false, activeBuffs: existing });

            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(buffWrites()).toHaveLength(1);
            expect(buffWrites()[0][2]).toHaveLength(1);
            expect(buffWrites()[0][2]).toEqual(existing);
        });

        it('coerces non-array stored buffs to a single fresh buff when activating', async () => {
            mockRuntime({ largeFormActive: false, activeBuffs: 'not-an-array' });

            await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(buffWrites()).toHaveLength(1);
            expect(buffWrites()[0][2]).toHaveLength(1);
            expect(buffWrites()[0][2][0].name).toBe('Large Form');
        });

        it.each([
            ['1_hour', '1_hour'],
            [undefined, '10_minutes'],
        ])('stamps buff duration from automation (duration: %s)', async (duration, expected) => {
            mockRuntime({ largeFormActive: false, activeBuffs: [] });
            const action = makeAction({
                automation: duration === undefined
                    ? { type: 'large_form', casting_time: '1_bonus_action', resourceCost: 'long_rest' }
                    : { duration },
            });

            await handle(action, makePlayerStats(), campaignName, null);

            expect(buffWrites()).toHaveLength(1);
            expect(buffWrites()[0][2][0].duration).toBe(expected);
        });

        it('logs and swallows addEntry rejection — popup still returned', async () => {
            mockRuntime({ largeFormActive: false, activeBuffs: [] });
            addEntry.mockRejectedValueOnce(new Error('db error'));
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(consoleSpy).toHaveBeenCalledWith('[largeForm] Error:', new Error('db error'));
            consoleSpy.mockRestore();
        });
    });
});
