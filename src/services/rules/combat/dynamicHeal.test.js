// @maintained-by-ai 2026-12-23
// fixpass#300 (#22 warMagic trio — ruling A) capability unit pins: the
// 'half_damage' dynamic-heal contract. resolveDynamicHealAmount faces (even /
// odd / floor-to-zero / zero / non-finite loud refusal / out-of-contract
// tokens never given semantics), resolveDynamicHealToken slot-ladder law
// (highest tier at or below the slot — exact tier and gap fallback — plus
// absent/non-object ladders; the VT DISK row's transport is pinned end-to-end
// in spellCastService/execution/noSavePath.test.js T1b, and the wiring lane in
// hooks/combat/handlers/handlePlainDamage.dynamicHeal.test.js), and the
// applyDynamicHealAfterDamage dispatch (canonical applyHealingToTarget
// chokepoint + one hp_change row; honest-zero faces write nothing).
// Mocks: the applyHealing chokepoint + logService only — the capability's own
// arithmetic is the behavioral core and is never mocked. Campaign lockdown:
// 'test-campaign'. NO-CLOCK: timestamps via expect.any(Number), no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { applyHealingToTarget } from './applyHealing.js';
import { addEntry } from '../../ui/logService.js';
import {
    DYNAMIC_HEAL_HALF_DAMAGE,
    resolveDynamicHealToken,
    resolveDynamicHealAmount,
    applyDynamicHealAfterDamage,
} from './dynamicHeal.js';

const CAMPAIGN = 'test-campaign';

describe('dynamicHeal capability', () => {
    let errorSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('resolveDynamicHealAmount — floor(finalDamage/2) faces', () => {
        it.each([
            ['even damage', 8, 4],
            ['odd damage floors down', 7, 3],
            ['single odd damage floors to zero', 1, 0],
            ['zero damage (immune/resistance floor)', 0, 0],
        ])('%s: %i → %i', (_label, finalDamage, expected) => {
            expect(resolveDynamicHealAmount(DYNAMIC_HEAL_HALF_DAMAGE, finalDamage)).toBe(expected);
        });

        it.each([
            ['NaN', NaN],
            ['undefined', undefined],
            ['Infinity', Infinity],
            ['a numeric string', '7'],
        ])('refuses LOUDLY on non-finite finalDamage (%s) — never fabricates a heal', (_label, finalDamage) => {
            expect(resolveDynamicHealAmount(DYNAMIC_HEAL_HALF_DAMAGE, finalDamage)).toBeNull();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('not finite'));
        });

        it.each([
            ['max', 'max'],
            ['a dice ladder', '1d8 + MOD'],
            ['a rest-dice token', '2 short rest dice'],
            ['a flat token', '1'],
        ])('never gives invented semantics to an out-of-contract token (%s) — loud refusal', (_label, token) => {
            expect(resolveDynamicHealAmount(token, 10)).toBeNull();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out of the dynamic-heal contract'));
        });

        it.each([['null', null], ['empty string', '']])(
            'is a silent no-op for an absent token (%s) — every non-heal row stays inert', (_label, token) => {
                expect(resolveDynamicHealAmount(token, 10)).toBeNull();
                expect(errorSpy).not.toHaveBeenCalled();
            });
    });

    describe('resolveDynamicHealToken — slot-ladder law', () => {
        it('reads the highest tier at or below the slot (exact tier + gap fallback)', () => {
            const spell = { heal_at_slot_level: { 2: 'half_damage', 5: 'other' } };
            expect(resolveDynamicHealToken(spell, 2)).toBe('half_damage'); // exact tier
            expect(resolveDynamicHealToken(spell, 4)).toBe('half_damage'); // highest below 5
            expect(resolveDynamicHealToken(spell, 5)).toBe('other');       // exact tier at the top
        });

        it.each([
            ['no heal ladder', { name: 'Fire Bolt' }],
            ['a non-object ladder', { heal_at_slot_level: 'half_damage' }],
            ['an empty ladder', { heal_at_slot_level: {} }],
            ['a null spell', null],
        ])('returns null for %s', (_label, spell) => {
            expect(resolveDynamicHealToken(spell, 3)).toBeNull();
        });

        it('returns null when the slot sits below every authored tier', () => {
            expect(resolveDynamicHealToken({ heal_at_slot_level: { 3: 'half_damage' } }, 1)).toBeNull();
        });
    });

    describe('applyDynamicHealAfterDamage — the ONE dispatch', () => {
        const COMBAT_SUMMARY = { creatures: [{ name: 'TestWizard', type: 'player', currentHp: 20, maxHp: 30 }] };
        const dispatchArgs = (over = {}) => ({
            spellName: 'Vampiric Touch',
            token: DYNAMIC_HEAL_HALF_DAMAGE,
            finalDamage: 7,
            casterName: 'TestWizard',
            combatSummary: COMBAT_SUMMARY,
            campaignName: CAMPAIGN,
            ...over,
        });

        it('heals the caster floor(7/2)=3 — never up — through the canonical chokepoint + one hp_change row', () => {
            applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 20, newHp: 23, maxHp: 30 });

            const result = applyDynamicHealAfterDamage(dispatchArgs());

            expect(result).toEqual({ healAmount: 3 });
            expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
            expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_SUMMARY, 'TestWizard', 3, CAMPAIGN);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
            expect(addEntry.mock.calls[0][1]).toEqual({
                type: 'hp_change',
                targetName: 'TestWizard',
                delta: 3,
                currentHp: 23,
                maxHp: 30,
                isHealing: true,
                sourceName: 'TestWizard',
                note: 'Vampiric Touch',
                formula: 'half_damage',
                timestamp: expect.any(Number),
            });
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it.each([
            ['zero finalDamage (immune floor)', 0],
            ['single-point finalDamage', 1],
        ])('writes NOTHING for an honest zero heal (%s) — no chokepoint call, no hp_change row, no refusal noise', (_label, finalDamage) => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ finalDamage }));
            expect(result).toEqual({ healAmount: 0 });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it.each([
            ['non-finite finalDamage', { finalDamage: NaN }, 'not finite'],
            ['an out-of-contract token', { token: 'max' }, 'out of the dynamic-heal contract'],
            ['an absent token', { token: null }, null],
        ])('never writes for %s — healAmount null, loud exactly when the resolver refuses', (_label, over, expectedError) => {
            const result = applyDynamicHealAfterDamage(dispatchArgs(over));
            expect(result).toEqual({ healAmount: null });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            if (expectedError) {
                expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(expectedError));
            } else {
                expect(errorSpy).not.toHaveBeenCalled();
            }
        });

        it('console.errors and reports zero when the chokepoint resolves no result (no target row)', () => {
            applyHealingToTarget.mockReturnValue(null);
            const result = applyDynamicHealAfterDamage(dispatchArgs());
            expect(result).toEqual({ healAmount: 0 });
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('resolved no result'));
        });

        it('rides a seam-blocked heal back as an honest zero (no_healing / dead target)', () => {
            applyHealingToTarget.mockReturnValue({ actualHeal: 0, oldHp: 20, newHp: 20, maxHp: 30 });
            const result = applyDynamicHealAfterDamage(dispatchArgs());
            expect(result).toEqual({ healAmount: 0 });
            // the fleet idiom: one hp_change row per successful chokepoint call
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][1].delta).toBe(0);
        });
    });
});
