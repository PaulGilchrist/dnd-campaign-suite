// fixpass#300 (#22 warMagic trio — ruling A) capability unit pins: the
// 'half_damage' dynamic-heal contract. resolveDynamicHealAmount faces (even /
// odd / zero / 1-damage floor / non-finite loud refusal / out-of-contract
// tokens never given semantics), resolveDynamicHealToken slot-ladder law
// (exact tier, highest-below, absent/non-object ladders), and the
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

// Disk Vampiric Touch heal ladder shape (public/data/2024/spells.json):
// every tier 3-9 authors the SAME dynamic token.
const VT_LADDER = { 3: 'half_damage', 4: 'half_damage', 5: 'half_damage', 6: 'half_damage', 7: 'half_damage', 8: 'half_damage', 9: 'half_damage' };

describe('dynamicHeal capability', () => {
    let errorSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('resolveDynamicHealAmount — floor(finalDamage/2) faces', () => {
        it.each([
            ['even damage', 8, 4],
            ['odd damage floors', 7, 3],
            ['single odd damage', 1, 0],
            ['zero damage (immune/resistance floor)', 0, 0],
            ['large odd damage', 17, 8],
            ['large even damage', 18, 9],
        ])('%s: %i → %i', (_label, finalDamage, expected) => {
            expect(resolveDynamicHealAmount(DYNAMIC_HEAL_HALF_DAMAGE, finalDamage)).toBe(expected);
        });

        it.each([
            ['NaN', NaN],
            ['undefined', undefined],
            ['null', null],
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

        it.each([['null', null], ['undefined', undefined], ['empty string', '']])(
            'is a silent no-op for an absent token (%s) — every non-heal row stays inert', (_label, token) => {
                expect(resolveDynamicHealAmount(token, 10)).toBeNull();
                expect(errorSpy).not.toHaveBeenCalled();
            });
    });

    describe('resolveDynamicHealToken — slot-ladder law', () => {
        it('reads the exact tier at the cast slot level (VT ladder, any slot 3-9)', () => {
            const spell = { name: 'Vampiric Touch', heal_at_slot_level: VT_LADDER };
            expect(resolveDynamicHealToken(spell, 3)).toBe('half_damage');
            expect(resolveDynamicHealToken(spell, 6)).toBe('half_damage');
            expect(resolveDynamicHealToken(spell, 9)).toBe('half_damage');
        });

        it('falls back to the highest tier at or below the slot (synthetic gap ladder)', () => {
            const spell = { heal_at_slot_level: { 2: 'half_damage', 5: 'other' } };
            expect(resolveDynamicHealToken(spell, 2)).toBe('half_damage');
            expect(resolveDynamicHealToken(spell, 4)).toBe('half_damage'); // highest below 5
            expect(resolveDynamicHealToken(spell, 5)).toBe('other');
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

        it('heals the caster floor(finalDamage/2) through the canonical chokepoint + one hp_change row', () => {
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

        it('heals an ODD finalDamage down (7 → 3), never up', () => {
            applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 0, newHp: 3, maxHp: 30 });
            applyDynamicHealAfterDamage(dispatchArgs({ finalDamage: 7 }));
            expect(applyHealingToTarget.mock.calls[0][2]).toBe(3);
        });

        it.each([
            ['zero finalDamage (immune floor)', 0],
            ['single-point finalDamage', 1],
        ])('writes NOTHING for an honest zero heal (%s) — no chokepoint call, no hp_change row', (_label, finalDamage) => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ finalDamage }));
            expect(result).toEqual({ healAmount: 0 });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('refuses LOUDLY and writes nothing when finalDamage is non-finite', () => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ finalDamage: NaN }));
            expect(result).toEqual({ healAmount: null });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('not finite'));
        });

        it('never dispatches an out-of-contract token (loud, no write)', () => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ token: 'max' }));
            expect(result).toEqual({ healAmount: null });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out of the dynamic-heal contract'));
        });

        it('is a silent no-op without a token (every non-heal row)', () => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ token: null }));
            expect(result).toEqual({ healAmount: null });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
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