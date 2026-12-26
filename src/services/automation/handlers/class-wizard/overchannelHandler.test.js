// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// overchannelHandler: deterministic automation popup handler and the CLA-244
// necrotic backlash damage table over the (mocked) runtime store. No timers,
// no DOM — stable contract, no churn as the app moves.
//
// Export liveness (re-verified 2026-12-25): handle — automation/index.js router
// ('overchannel'); getOverchannelNecroticDamage — SpellDetailPopup.jsx, the only
// production consumer (it reads .expression; the popup table is additionally
// pinned through the UI in SpellDetailPopup.overchannel.test.jsx). Sibling
// lanes that do NOT route through this file: the use-count increment is
// computeOverchannel() in spellCastService/execution/damageCalculation.js
// (damageCalculation.test.js), the popup reads 'Overchannel_useCount' directly
// via useRuntimeValue, and the long-rest reset is the restRules-longRest.js key
// table (restRules-longRest.test.js). The refusal pin below is this handler's
// no-fallback lane (validate-first guard, zero writes).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    handle,
    getOverchannelNecroticDamage,
} from './overchannelHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
}));

const mockPlayerStats = { name: 'TestWizard' };
const campaignName = 'test-campaign';

beforeEach(() => {
    vi.clearAllMocks();
});

function makeAction(overrides = {}) {
    return {
        name: 'Overchannel',
        automation: { type: 'overchannel', ...overrides.automation },
        ...overrides,
    };
}

describe('overchannelHandler', () => {
    describe('handle', () => {
        it.each([
            { label: 'a stored 0', value: 0 },
            { label: 'an unset key (undefined)', value: undefined },
            { label: 'a numeric string', value: '0' },
        ])('returns an automation_info popup and treats $label as first use — no adverse effect', async ({ value }) => {
            // Covers the popup structure contract AND the rules-true 0 seed:
            // the ?? 0 default leg (undefined) and the Number() coercion leg
            // (numeric string) both keep the guard silent — only non-finite
            // stored values refuse (see the refusal pin below).
            runtimeState.getRuntimeValue.mockReturnValue(value);

            const result = await handle(makeAction(), mockPlayerStats, campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Overchannel');
            expect(result.payload.description).toContain('First use');
            expect(result.payload.description).toContain('no adverse effect');
        });

        it('labels subsequent uses with the action name, the use number, and the escalating dice (Use #6 at 6d12)', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(5);

            const result = await handle(
                makeAction({ name: 'Custom Overchannel' }),
                mockPlayerStats,
                campaignName,
                null
            );

            expect(result.payload.name).toBe('Custom Overchannel');
            expect(result.payload.description).toContain('Custom Overchannel');
            expect(result.payload.description).toContain('Use #6');
            expect(result.payload.description).toContain('6d12 necrotic damage per spell slot level');
        });

        it('passes action.automation through to the payload, or omits it when the action has none', async () => {
            const customAutomation = { type: 'overchannel', customField: true };

            const withAutomation = await handle(
                makeAction({ automation: customAutomation }),
                mockPlayerStats,
                campaignName,
                null
            );
            expect(withAutomation.payload.automation).toBe(customAutomation);

            const withoutAutomation = await handle(
                { name: 'Overchannel' },
                mockPlayerStats,
                campaignName,
                null
            );
            expect(withoutAutomation.payload.automation).toBeUndefined();
        });

        it('refuses a corrupt stored use count with the defect popup, console.error, and zero writes — no fabricated Use #NaN labels', async () => {
            // No-fallback lane: a corrupt Overchannel_useCount coerces to NaN
            // through Number(), and the label legs would fabricate
            // "Use #NaN" / "take NaNd12 necrotic damage". The validate-first
            // guard refuses loudly: defect popup + console.error naming the
            // defect + ZERO writes. (The pipeline charge-write leg is
            // damageCalculation.js computeOverchannel — a separate lane.)
            runtimeState.getRuntimeValue.mockReturnValue('abc');
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), mockPlayerStats, campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Overchannel');
            expect(result.payload.description).toBe(
                'Overchannel could not be used — its stored Overchannel_useCount counter is invalid. Nothing was spent.',
            );
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy).toHaveBeenCalledWith(
                '[overchannelHandler] Refusing Overchannel use read — stored Overchannel_useCount is not a finite number:',
                'TestWizard',
                'abc',
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

            consoleSpy.mockRestore();
        });
    });

    describe('getOverchannelNecroticDamage', () => {
        it('returns 0 for use counts of 1 or less (first use has no backlash)', () => {
            expect(getOverchannelNecroticDamage(3, 1)).toBe(0);
            expect(getOverchannelNecroticDamage(3, 0)).toBe(0);
        });

        it('returns the RAW 2d12-per-slot payload with full flag shape for use #2', () => {
            const result = getOverchannelNecroticDamage(3, 2);

            expect(result.formula).toBe('2d12');
            expect(result.damageType).toBe('Necrotic');
            expect(result.ignoresResistance).toBe(true);
            expect(result.ignoresImmunity).toBe(true);
            expect(result.perSpellLevel).toBe(true);
            expect(result.expression).toBe('6d12');
        });

        it('scales dice by use count and slot level (dicePerLevel = max(2, useCount), CLA-244)', () => {
            expect(getOverchannelNecroticDamage(3, 3).formula).toBe('3d12');
            expect(getOverchannelNecroticDamage(3, 3).expression).toBe('9d12');
            expect(getOverchannelNecroticDamage(3, 4).expression).toBe('12d12');
            // slot-level multiplication at a different slot level
            expect(getOverchannelNecroticDamage(2, 2).expression).toBe('4d12');
        });

        it('defaults spellLevel to 1 when falsy', () => {
            expect(getOverchannelNecroticDamage(null, 2).expression).toBe('2d12');
            expect(getOverchannelNecroticDamage(undefined, 2).expression).toBe('2d12');
            expect(getOverchannelNecroticDamage(0, 2).expression).toBe('2d12');
        });
    });
});
