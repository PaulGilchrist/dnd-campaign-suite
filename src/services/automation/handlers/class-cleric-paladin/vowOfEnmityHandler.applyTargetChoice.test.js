// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic: mocks the runtime-state and combat-context seams at module
// boundaries, no timers/DOM/network. Pins the stable applyTargetChoice
// contract (empty-target guard popup; stored-charge coercion + paid-activation
// runtime writes; corrupt-bucket loud refusal with zero writes) consumed by
// restRules, useInitiativeEffects, soulOfVengeanceHandler, and
// ConditionEffectBadges.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyTargetChoice } from './vowOfEnmityHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

// Level-matched row authoring channel_divinity: 2 — the fixture MUST author
// charges at the matched level, or resolveMaxChannelDivinityCharges logs a
// loud refusal and the silence assertions fail.
function makePlayerStats() {
    return {
        name: 'Paladin1',
        level: 7,
        class: { class_levels: [{ level: 7, channel_divinity: 2 }] },
    };
}

function makeAction() {
    return { name: 'Vow of Enmity', automation: { type: 'vow_of_enmity' } };
}

function mockRuntimeValues(getters, state = {}) {
    Object.assign(state, getters);
    vi.spyOn(runtimeState, 'getRuntimeValue').mockImplementation((targetName, key, campaign) => {
        const k = `${targetName}:${key}:${campaign}`;
        if (k in state) return state[k];
        if (key in getters) return getters[key];
        return null;
    });
    vi.spyOn(runtimeState, 'setRuntimeValue').mockImplementation(async (targetName, key, value, campaign) => {
        state[`${targetName}:${key}:${campaign}`] = value;
        state[key] = value;
    });
}

// ─── applyTargetChoice ───
//
// Coverage split across the vowOfEnmity trio:
// - vowOfEnmityHandler.test.js           → handle() entry (charges, modal, activation, transfers)
// - vowOfEnmityHandler.listeners.test.js → setupVowTransferListener, level/maxCharge fallbacks,
//                                          applyTargetChoice stored-null → maxCharges fallback
// - this file                            → applyTargetChoice contract (the modal-selection lane):
//                                          empty-target guard, paid-activation writes,
//                                          corrupt-bucket refusal

describe('vowOfEnmityHandler.applyTargetChoice', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns info popup with "No target selected" for null or empty target', async () => {
        let result = await applyTargetChoice(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Vow of Enmity');
        expect(result.payload.description).toBe('No target selected.');
        expect(result.payload.automationType).toBe('vow_of_enmity');
        expect(result.payload.automation).toEqual({ type: 'vow_of_enmity' });

        vi.clearAllMocks();
        result = await applyTargetChoice(makeAction(), makePlayerStats(), campaignName, '');
        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('No target selected.');
    });

    it('activates vow with chosen target: a finite numeric-string bucket coerces, spends one charge, stores target/cost/buff silently', async () => {
        // '2' is the strongest single fixture: it rides the guard's FINITENESS-
        // not-typeof contract (a typeof-based guard would over-refuse it) AND
        // pins the Number() coercion + decrement + full paid write-set of
        // activateVowOfEnmity. The numeric-bucket and stored-null → maxCharges
        // twins live in the sibling files (handle() lane / listeners lane).
        mockRuntimeValues({ channelDivinityCharges: '2', activeBuffs: [] });
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue({
            creatures: [{ name: 'Orc' }],
        });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await applyTargetChoice(makeAction(), makePlayerStats(), campaignName, 'Orc');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Vow of Enmity',
                    automationType: 'vow_of_enmity',
                    description: 'Vow of Enmity activated against Orc. (1 Channel Divinity charge remaining).',
                    automation: { type: 'vow_of_enmity' },
                },
            });
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['Paladin1', 'channelDivinityCharges', 1, campaignName],
                ['Paladin1', 'vowOfEnmityTarget', 'Orc', campaignName],
                ['Paladin1', 'vowOfEnmityCostPaid', true, campaignName],
                ['Orc', 'activeBuffs', [{
                    name: 'Vow of Enmity',
                    effect: 'vow_of_enmity',
                    duration: '1_minute',
                    source: 'Paladin1',
                }], campaignName],
            ]);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ── Corrupt channelDivinityCharges bucket (validate-first, NaN-GATE family face) ───
    // The confirm lane RE-READS the store with no exhaustion gate of its own —
    // fixpass#18 landed the same validate-first guard here (#360): a corrupt
    // bucket would sail straight into activateVowOfEnmity's `currentCharges - 1`
    // write. Loud console.error, the same refusal popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a W13=A exhaustion row). Two
    // representative faces suffice: a non-numeric string (Number() → NaN) and a
    // finite-type non-finite number (catches an isFinite→isNaN regression);
    // {} and NaN-literal reduce to the same NaN branch as 'abc'. (The handle()
    // twin guard is pinned in vowOfEnmityHandler.test.js.)
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when channelDivinityCharges is %s', async (_label, corrupt) => {
        mockRuntimeValues({ channelDivinityCharges: corrupt });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await applyTargetChoice(makeAction(), makePlayerStats(), campaignName, 'Orc');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Vow of Enmity',
                    automationType: 'vow_of_enmity',
                    description: 'No Channel Divinity charges remaining.',
                    automation: makeAction().automation,
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[vowOfEnmity] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
                'Paladin1', corrupt,
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });
});