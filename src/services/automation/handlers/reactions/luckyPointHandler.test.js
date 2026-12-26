// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// luckyPointHandler lane: spends a Luck Point and arms luckyAdvantageActive /
// luckyDisadvantageActive via setRuntimeValue delegation; the committed leg
// stamps the ledger #21 `resolved: true` charge marker, refusals stay unmarked.
// Consumption of those flags is owned by useLoggedDiceRollAttack.misc-effects.test.js
// and d20RollComputation; the automation-info builder shape is owned by
// automationInfoBuilder/reaction.test.js — neither is re-pinned here.
// Handler attaches .catch to addEntry, so no unhandledRejection suppressor needed.

import { handle } from './luckyPointHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js');
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

describe('luckyPointHandler.handle', () => {
    const mockCampaignName = 'TestCampaign';

    function makePlayerStats(overrides = {}) {
        return {
            name: 'TestFighter',
            level: 10,
            feats: ['Lucky'],
            _trackedResources: { luckyPoints: { current: 5, max: 5 } },
            ...overrides,
        };
    }

    // Must MERGE automation overrides, not replace wholesale.
    function makeAction(overrides = {}) {
        const { automation: automationOverrides, ...rest } = overrides;
        return {
            name: 'Lucky Break',
            ...rest,
            automation: {
                type: 'lucky_point',
                effect: 'advantage',
                target: 'd20',
                cost: 1,
                ...(automationOverrides || {}),
            },
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('validation', () => {
        // Both rows hit the zero gate via different resolution paths: a stored
        // 0 must WIN over the tracked max of 5 (else the message would read
        // "5 remaining"), and an unset bucket with no tracked max must refuse
        // rather than fabricate a balance.
        it.each([
            { label: 'stored 0 beats the tracked max of 5', stored: 0, tracked: { luckyPoints: { current: 5, max: 5 } } },
            { label: 'unset stored bucket with no tracked max', stored: undefined, tracked: {} },
        ])('refuses with a popup and writes nothing — $label', async ({ stored, tracked }) => {
            runtimeState.getRuntimeValue.mockReturnValue(stored);

            const result = await handle(makeAction(), makePlayerStats({ _trackedResources: tracked }), mockCampaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Lucky Feat');
            expect(result.payload.description).toBe('Requires at least 1 Luck Point. You have 0 remaining.');
            expect(result.resolved).toBeUndefined(); // refusal — not a committed use, no reaction charge
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling):
        // the corrupt _trackedResources max ('abc' survives the `|| 0` leg —
        // truthy) flows into currentLP RAW when the stored bucket is ABSENT →
        // Number('abc') = NaN → `NaN <= 0` FALSE → the zero gate would PASS
        // into the NaN−1 spend. The single-operand guard validates the resolved
        // counter REGARDLESS of stored presence.
        it('corrupt tracked max + ABSENT stored luckyPoints refuses loudly — no NaN−1 spend (wave-77 absent-stored ruling, digest #25)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            runtimeState.getRuntimeValue.mockReturnValue(undefined); // stored ABSENT

            const result = await handle(
                makeAction(),
                makePlayerStats({ _trackedResources: { luckyPoints: { current: 5, max: 'abc' } } }),
                mockCampaignName,
            );

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe('Lucky Feat');
            expect(result.payload.description).toBe('Lucky Feat could not be used — its Luck Points counter is invalid. Nothing was spent.');
            expect(result.resolved).toBeUndefined(); // refusal — no reaction charge
            expect(consoleError).toHaveBeenCalledTimes(1);
            // ZERO writes: no NaN−1 spend, no flag arm.
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });
    });

    describe('spending', () => {
        it('spends one point from the runtime value, arms luckyAdvantageActive, returns the resolved popup and logs ability_use', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(3);
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), mockCampaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyPoints', 2, mockCampaignName
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyAdvantageActive', true, mockCampaignName
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter', 'luckyDisadvantageActive', true, mockCampaignName
            );
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Lucky Feat');
            expect(result.payload.description).toBe('Advantage on next d20 test.');
            expect(result.payload.automation).toBe(action.automation);
            expect(result.resolved).toBe(true); // ledger #21 Design I — LP spent + flag armed (committed use); charges the reaction
            expect(logService.addEntry).toHaveBeenCalledWith(
                mockCampaignName,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestFighter',
                    abilityName: 'Lucky Feat',
                    description: 'TestFighter used Lucky Feat — Advantage active on next d20 test (1 LP spent, 2 LP remaining).',
                })
            );
        });

        it('falls back to the tracked max when the runtime bucket is unset and spends from it', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(undefined);

            const result = await handle(makeAction(), makePlayerStats(), mockCampaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyPoints', 4, mockCampaignName
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyAdvantageActive', true, mockCampaignName
            );
            expect(result.payload.description).toBe('Advantage on next d20 test.');
        });

        it('arms luckyDisadvantageActive (and not advantage) for the disadvantage effect', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            const result = await handle(
                makeAction({ automation: { effect: 'disadvantage' } }),
                makePlayerStats(),
                mockCampaignName
            );

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyPoints', 0, mockCampaignName
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyDisadvantageActive', true, mockCampaignName
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter', 'luckyAdvantageActive', true, mockCampaignName
            );
            expect(result.payload.name).toBe('Lucky Feat');
            expect(result.payload.description).toBe('Disadvantage on next d20 attack roll against you.');
        });

        it('defaults to the advantage branch when automation.effect is omitted', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            const result = await handle(
                makeAction({ automation: { effect: undefined } }),
                makePlayerStats(),
                mockCampaignName
            );

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyAdvantageActive', true, mockCampaignName
            );
            expect(result.payload.description).toBe('Advantage on next d20 test.');
        });
    });

    describe('fire-and-forget resilience', () => {
        it('still completes the spend and returns popup when logService.addEntry rejects', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);
            logService.addEntry.mockRejectedValueOnce(new Error('Log service unavailable'));
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), makePlayerStats(), mockCampaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe('Lucky Feat');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', 'luckyPoints', 0, mockCampaignName
            );
            await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalled());
            consoleSpy.mockRestore();
        });
    });
});
