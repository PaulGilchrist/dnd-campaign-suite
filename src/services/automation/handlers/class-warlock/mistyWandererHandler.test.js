// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic handler-contract suite: pins handle()/confirmMistyWanderer() return shapes,
// the owned _<FeatureName>_freeCastCount runtime pool key (exact-key pins), full-string own
// popup composition, and CLA-229 log content. The zero-exhaustion face and the NaN-GATE
// corrupt-bucket refusal fence are the SAME contract on BOTH legs (the source duplicates the
// guard per leg), so each is pinned ONCE via describe.each over a { name, run } leg table —
// one parameterized pin per face, both legs covered. Only churns if handler behaviour changes
// on purpose.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, confirmMistyWanderer } from './mistyWandererHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockImplementation(async () => {}),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationExpressions.js');
const { addEntry } = await import('../../../ui/logService.js');

function makeAction(overrides = {}) {
    return {
        name: 'Misty Wanderer',
        description: 'Cast Misty Step without spell slot.',
        automation: {
            type: 'misty_wanderer',
            uses_expression: 'WIS modifier_min_1',
            recharge: 'long_rest',
            range: '5_ft',
            casting_time: '1 bonus action',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'Test Character',
        abilities: [
            { name: 'Strength', bonus: 0 },
            { name: 'Dexterity', bonus: 0 },
            { name: 'Constitution', bonus: 0 },
            { name: 'Intelligence', bonus: 0 },
            { name: 'Wisdom', bonus: 3 },
            { name: 'Charisma', bonus: 0 },
        ],
        ...overrides,
    };
}

// Both public legs read the SAME _<FeatureName>_freeCastCount bucket through the SAME
// guard shape, so the shared gate faces are pinned once across the pair (house pattern:
// combatSuperiorityChoices.test.js CHOOSERS leg table).
const LEGS = [
    {
        name: 'handle',
        run: (action, playerStats, campaignName) => handle(action, playerStats, campaignName, 'map'),
    },
    {
        name: 'confirmMistyWanderer',
        run: (action, playerStats, campaignName) => confirmMistyWanderer(action, playerStats, campaignName, false, null),
    },
];

describe('mistyWandererHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        evaluateAutoExpression.mockReturnValue(3);
    });

    describe('handle', () => {
        it('opens the mistyWanderer modal carrying the action, stats, campaign and evaluated usesMax', async () => {
            getRuntimeValue.mockReturnValue(3);
            const action = makeAction();
            const playerStats = makePlayerStats();

            const result = await handle(action, playerStats, 'campaign', 'map');

            // The uses count is config-driven: the automation's uses_expression is what
            // gets evaluated, and the result flows to the modal as usesMax.
            expect(evaluateAutoExpression).toHaveBeenCalledWith('WIS modifier_min_1', playerStats);
            expect(result).toEqual({
                type: 'modal',
                modalName: 'mistyWanderer',
                payload: {
                    action,
                    playerStats,
                    campaignName: 'campaign',
                    usesMax: 3,
                },
            });
        });

        it('defaults usesMax to 1 (the rules-true "minimum once") when the uses expression evaluates falsy', async () => {
            // A falsy evaluator result must not fabricate 0 or NaN uses — the feature
            // rules floor the pool at one use per long rest.
            evaluateAutoExpression.mockReturnValue(null);
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('modal');
            expect(result.payload.usesMax).toBe(1);
        });
    });

    describe('confirmMistyWanderer', () => {
        it('decrements the pool and returns the success popup with triggerMistyStep', async () => {
            getRuntimeValue.mockReturnValue(3);
            const action = makeAction();

            const result = await confirmMistyWanderer(action, makePlayerStats(), 'campaign', false, null);

            expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', '_Misty_Wanderer_freeCastCount', 2, 'campaign');
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Misty Wanderer',
                    description: 'Misty Wanderer: Cast Misty Step (2 remaining).',
                    automation: action.automation,
                    triggerMistyStep: true,
                },
            });
        });

        it('consumes the pool and appends the ally clause when a named companion is brought', async () => {
            getRuntimeValue.mockReturnValue(3);

            const result = await confirmMistyWanderer(makeAction(), makePlayerStats(), 'campaign', true, 'Ally Name');

            expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', '_Misty_Wanderer_freeCastCount', 2, 'campaign');
            expect(result.payload.description).toBe(
                'Misty Wanderer: Cast Misty Step (2 remaining). Brought Ally Name to an unoccupied space within 5 feet of your destination.',
            );
        });

        it('omits the ally clause when bringAlly is set but no ally name is given', async () => {
            getRuntimeValue.mockReturnValue(3);

            const result = await confirmMistyWanderer(makeAction(), makePlayerStats(), 'campaign', true, null);

            expect(result.payload.description).toBe('Misty Wanderer: Cast Misty Step (2 remaining).');
            expect(result.payload.description).not.toContain('Brought');
        });

        it('derives the pool key and display name from the feature name (custom feature)', async () => {
            getRuntimeValue.mockReturnValue(2);

            const result = await confirmMistyWanderer(makeAction({ name: 'Custom Feature' }), makePlayerStats(), 'campaign', false, null);

            expect(result.payload.name).toBe('Custom Feature');
            expect(result.payload.description).toBe('Custom Feature: Cast Misty Step (1 remaining).');
            expect(getRuntimeValue).toHaveBeenCalledWith('Test Character', '_Custom_Feature_freeCastCount', 'campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', '_Custom_Feature_freeCastCount', 1, 'campaign');
        });

        // CLA-229: confirm must log consumption + teleport text, and carry the
        // bringAlly clause in the campaign log.
        it('logs the ability_use row with teleport text and pool consumption (CLA-229)', async () => {
            getRuntimeValue.mockReturnValue(3);

            await confirmMistyWanderer(makeAction(), makePlayerStats(), 'campaign', false, null);

            expect(addEntry).toHaveBeenCalledTimes(1);
            const [campaign, entry] = addEntry.mock.calls[0];
            expect(campaign).toBe('campaign');
            expect(entry.type).toBe('ability_use');
            expect(entry.characterName).toBe('Test Character');
            expect(entry.abilityName).toBe('Misty Wanderer');
            expect(entry.description).toContain('Misty Step for free');
            expect(entry.description).toContain('no spell slot consumed');
            expect(entry.description).toContain('teleporting up to 30 feet');
            expect(entry.description).toContain('2 of 3 free casts remaining');
            expect(entry.freeCastsRemaining).toBe(2);
            expect(entry.broughtAlly).toBeNull();
        });

        it('logs the bringAlly clause when a companion is brought (CLA-229)', async () => {
            getRuntimeValue.mockReturnValue(3);

            await confirmMistyWanderer(makeAction(), makePlayerStats(), 'campaign', true, 'HexWarlock');

            const [campaign, entry] = addEntry.mock.calls[0];
            expect(campaign).toBe('campaign');
            expect(entry.description).toContain('Brought HexWarlock to an unoccupied space within 5 feet');
            expect(entry.broughtAlly).toBe('HexWarlock');
        });

        it('spends from the usesMax default when the bucket is unset — the guard must never refuse an absent key', async () => {
            // beforeEach: evaluateAutoExpression → 3. The key is genuinely absent —
            // the rules-true usesMax default (3) flows and the free cast spends
            // from it (the UNSET baseline the corrupt-bucket fence must not fire on).
            getRuntimeValue.mockReturnValue(null);

            const result = await confirmMistyWanderer(makeAction(), makePlayerStats(), 'campaign', false, null);

            expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', '_Misty_Wanderer_freeCastCount', 2, 'campaign');
            expect(result.payload.description).toBe('Misty Wanderer: Cast Misty Step (2 remaining).');
            expect(result.payload.triggerMistyStep).toBe(true);
        });
    });

    // The two legs duplicate the same guard shape per leg (same key, same
    // evaluator-backed usesMax default, same refusal popup), so each shared
    // face is pinned ONCE across the pair.
    describe.each(LEGS)('$name — shared free-cast gate', ({ run }) => {
        it('refuses the exhausted face with the info popup and zero side effects', async () => {
            getRuntimeValue.mockReturnValue(0);
            const action = makeAction();

            const result = await run(action, makePlayerStats(), 'campaign');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Misty Wanderer',
                    description: 'No free casts remaining. Finish a Long Rest to regain them.',
                    automation: action.automation,
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('refuses the corrupt face with a full-shape popup, one console.error, and zero writes (NaN-GATE FENCE W)', async () => {
            // Validate-first (fixpass#842 census): 'abc' coerces to NaN through
            // Number(), `NaN <= 0` is FALSE — pre-fix the zero gate PASSED and
            // the modal opened over a corrupt counter. Finiteness, not typeof.
            // Each leg guards its OWN read of the same key: the spend (NaN−1)
            // and the CLA-229 log row must never run on a corrupt counter.
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                getRuntimeValue.mockReturnValue('abc');
                const action = makeAction();

                const result = await run(action, makePlayerStats(), 'campaign');

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Misty Wanderer',
                        description: 'Misty Wanderer could not be used — its stored _Misty_Wanderer_freeCastCount counter is invalid. Nothing was spent.',
                        automation: action.automation,
                    },
                });
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleError.mockRestore();
            }
        });
    });
});