// @maintained-by-ai 2026-12-14
// overchannelHandler: deterministic automation popup handler and the CLA-244
// necrotic backlash damage table over the (mocked) runtime store. No timers,
// no DOM — stable contract, no churn as the app moves.
//
// EXPORT LIVENESS (verified by grep 2026-12-14; the four orphan helpers were
// deleted alongside these pins in the module-census pass):
// - handle                    LIVE — automation/index.js router ('overchannel')
// - getOverchannelNecroticDamage LIVE — SpellDetailPopup.jsx (damage notice;
//                              also exercised via UI in SpellDetailPopup.overchannel.test.jsx)
// Live overchannel lanes that do NOT route through this file (verified at
// current bytes): the use-count increment is computeOverchannel() in
// spellCastService/execution/damageCalculation.js (pinned by
// damageCalculation.test.js + aoeHealingSpecial.test.js), the popup reads
// 'Overchannel_useCount' directly via useRuntimeValue, and the long-rest reset
// is the restRules-longRest.js key table (restRules-longRest.test.js).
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
        it('returns popup with automation_info type and correct payload structure', async () => {
            const result = await handle(makeAction(), mockPlayerStats, campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Overchannel');
        });

        it('describes first use as having no adverse effect', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(0);

            const result = await handle(makeAction(), mockPlayerStats, campaignName, null);

            expect(result.payload.description).toContain('First use');
            expect(result.payload.description).toContain('no adverse effect');
        });

        it('describes subsequent uses with escalating necrotic damage per spell slot level', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(5);

            const result = await handle(makeAction(), mockPlayerStats, campaignName, null);

            expect(result.payload.description).toContain('Use #6');
            expect(result.payload.description).toContain('6d12 necrotic damage per spell slot level');
        });

        it('uses custom action name when provided', async () => {
            const result = await handle(
                makeAction({ name: 'Custom Overchannel' }),
                mockPlayerStats,
                campaignName,
                null
            );

            expect(result.payload.name).toBe('Custom Overchannel');
            expect(result.payload.description).toContain('Custom Overchannel');
        });

        it('passes through automation object unchanged', async () => {
            const customAutomation = { type: 'overchannel', customField: true };
            const result = await handle(
                makeAction({ automation: customAutomation }),
                mockPlayerStats,
                campaignName,
                null
            );

            expect(result.payload.automation).toBe(customAutomation);
        });

        it('handles missing action.automation', async () => {
            const result = await handle(
                { name: 'Overchannel' },
                mockPlayerStats,
                campaignName,
                null
            );

            expect(result.payload.automation).toBeUndefined();
        });

        it('refuses a corrupt stored use count with the defect popup, console.error, and zero writes — no fabricated Use #NaN labels (FENCE M lane 12)', async () => {
            // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 12: a corrupt
            // Overchannel_useCount coerces to NaN through Number() (the
            // default leg is the literal 0 — BARE form), and the consumption
            // leg would compute nextUseCount = NaN + 1 and fabricate the
            // "Use #NaN" / "take NaNd12 necrotic damage" labels. The
            // validate-first guard refuses: loud console.error + defect popup,
            // ZERO writes, no fabricated labels. (The pipeline charge-write
            // leg is damageCalculation.js computeOverchannel — FENCE R.)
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

        it('falls back to the first-use baseline when the use count key is unset', async () => {
            // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 12 unset-baseline
            // pin: an unwritten Overchannel_useCount keeps the rules-true 0
            // seed ("First use", no adverse effect) — the guard never fires
            // on the absent key.
            runtimeState.getRuntimeValue.mockReturnValue(undefined);

            const result = await handle(makeAction(), mockPlayerStats, campaignName, null);

            expect(result.payload.description).toContain('First use');
            expect(result.payload.description).toContain('no adverse effect');
        });
    });

    describe('getOverchannelNecroticDamage', () => {
        it('returns 0 for use counts of 1 or less (first use has no backlash)', () => {
            expect(getOverchannelNecroticDamage(3, 1)).toBe(0);
            expect(getOverchannelNecroticDamage(3, 0)).toBe(0);
            expect(getOverchannelNecroticDamage(3, -1)).toBe(0);
        });

        it('returns RAW 2d12-per-slot payload with full flag shape for use #2', () => {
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
            expect(getOverchannelNecroticDamage(3, 4).formula).toBe('4d12');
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
