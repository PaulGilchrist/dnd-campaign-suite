// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// SP-125 AC-bonus seam: wardingBondHandler stamps acBonus:1 on the WARDEE's
// activeBuffs (public/data/spells.json "Warding Bond": +1 AC, +1 saves,
// resistance to all damage, shared damage). The caster-side bond buff carries
// NO acBonus, so the guard `b.effect === 'warding_bond' && b.acBonus` keeps
// the caster from folding it. getWardingBondAcBonus reads the target-side
// stamp for useLoggedDiceRollAttack to fold into effectiveAc — the fold and
// hit/miss boundaries live in useLoggedDiceRollAttack.warding-bond.test.js,
// so don't re-test them here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { getWardingBondAcBonus } from './loggedDiceRollUtils.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
});

describe('getWardingBondAcBonus', () => {
    it('folds the acBonus stamped on the ward-ee, reading the target-side runtime key', () => {
        // Exact shape stamped by wardingBondHandler (SP-125: +1 AC).
        getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs'
            ? [{ name: 'Warding Bond', effect: 'warding_bond', acBonus: 1, saveBonus: 1, sourceCharacter: 'Divine_Cleric' }]
            : null));
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(1);
        expect(getRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'activeBuffs', 'test-campaign');
    });

    it('returns 0 without a usable stamp — other buffs, the caster-side bond shape, or a null/non-array store', () => {
        getRuntimeValue.mockReturnValue([{ effect: 'shield_of_faith' }]);
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(0);

        // Caster-side buff from wardingBondHandler: warding_bond effect, no acBonus.
        getRuntimeValue.mockReturnValue([{ effect: 'warding_bond', sourceCharacter: 'Divine_Cleric', bondTarget: 'EvasiveFighter' }]);
        expect(getWardingBondAcBonus('Divine_Cleric', 'test-campaign')).toBe(0);

        // A missing or malformed store reads as 0 without throwing.
        getRuntimeValue.mockReturnValue(null);
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(0);
        getRuntimeValue.mockReturnValue('nonsense');
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(0);
    });

    // fixpass#739 (owner ruling 2026-12-18, gated addendum 11, verbatim):
    // "They do not sum or take first. The highest AC is used from any single
    // warding bond." Concurrent bonds do not stack — the reader takes the MAX.
    it('takes the HIGHEST single bond across concurrent bonds (MAX — not sum, not first, not last)', () => {
        // Three bonds with the max in the MIDDLE: first=3, sum=9, last=1 — a
        // first/sum/last reader returns 3/9/1 instead of the ruling's 5.
        getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs'
            ? [
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 3, sourceCharacter: 'Divine_Cleric' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 5, sourceCharacter: 'Elder_Paladin' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 1, sourceCharacter: 'Wizard' },
            ]
            : null));
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(5);

        // Negative bonds compare honestly: the highest of {-2, -1} is -1 (a
        // "most negative wins" or first-wins reader returns -2).
        getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs'
            ? [
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: -2, sourceCharacter: 'Divine_Cleric' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: -1, sourceCharacter: 'Elder_Paladin' },
            ]
            : null));
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(-1);

        // A dialed 0 bond stays HIDDEN (truthy gate) and must not cancel an
        // honest negative: the highest of {-5, 0} is -5, not 0. This is the
        // ONLY shape where the zero gate is observable — dropping it flips
        // this result to 0.
        getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs'
            ? [
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: -5, sourceCharacter: 'Divine_Cleric' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 0, sourceCharacter: 'Elder_Paladin' },
            ]
            : null));
        expect(getWardingBondAcBonus('EvasiveFighter', 'test-campaign')).toBe(-5);
    });

    it('returns 0 without a target name and skips the runtime read', () => {
        expect(getWardingBondAcBonus(null, 'test-campaign')).toBe(0);
        expect(getRuntimeValue).not.toHaveBeenCalled();
    });
});
