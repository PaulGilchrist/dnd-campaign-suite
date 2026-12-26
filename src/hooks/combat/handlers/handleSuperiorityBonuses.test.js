// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { applySuperiorityDamageBonuses } from './handleSuperiorityBonuses.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// Fake runtime store: getRuntimeValue reads, setRuntimeValue writes — so the
// MN-003 "read the source stamp BEFORE it is cleared" ordering fails if swapped.
let store;
let errSpy;

const apply = (overrides = {}) => applySuperiorityDamageBonuses({
    characterName: 'Fighter',
    campaignName: 'test-campaign',
    formula: '1d8+5',
    total: 9,
    rolls: [4, 5],
    context: { damageType: 'slashing' },
    ...overrides,
});

describe('applySuperiorityDamageBonuses', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        store = {};
        getRuntimeValue.mockImplementation((_name, key) => store[key] ?? null);
        setRuntimeValue.mockImplementation((_name, key, value) => { store[key] = value; });
        errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        errSpy.mockRestore();
    });

    it('folds every armed bonus into formula, total, and rolls in registry order, clearing each consumed key', () => {
        store.feintingAttackDieValue = 4;
        store.commanderStrikeBonus = 6;
        store.commanderStrikeSource = "Commander's Strike";
        store.lungingAttackDieValue = 3;
        store.attackRiderDieValue = 5;

        const result = apply();

        expect(result.formula).toBe("1d8+5 + 4 [slashing] + 6 [Commander's Strike] + 3 [slashing] + 5 [slashing]");
        expect(result.total).toBe(27);
        expect(result.rolls).toEqual([4, 5, 4, 6, 3, 5]);
        for (const key of ['feintingAttackDieValue', 'commanderStrikeBonus', 'commanderStrikeActive', 'commanderStrikeSource', 'lungingAttackDieValue', 'attackRiderDieValue']) {
            expect(setRuntimeValue).toHaveBeenCalledWith('Fighter', key, null, 'test-campaign');
        }
    });

    it("labels the commander's die from the source stamp read before clear, falling back to the maneuver name", () => {
        store.commanderStrikeBonus = 7;
        store.commanderStrikeSource = "Commander's Strike (Bandit)";

        expect(apply().formula).toBe("1d8+5 + 7 [Commander's Strike (Bandit)]");

        // No stamp present → fallback label, not the weapon damage type.
        store = { commanderStrikeBonus: 7 };
        expect(apply().formula).toBe("1d8+5 + 7 [Commander's Strike]");
    });

    it('contributes only positive numeric bonuses — empty store passes through byte-identical, numeric strings coerce, zero/negative/NaN ignored with zero writes', () => {
        // Empty store: the return value is byte-identical to the input.
        const passthrough = apply();
        expect(passthrough).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();

        // Numeric strings coerce and fold.
        store.attackRiderDieValue = '6';
        const coerced = apply();
        expect(coerced.formula).toBe('1d8+5 + 6 [slashing]');
        expect(coerced.total).toBe(15);

        // Zero, negative, and non-numeric never fold and never clear their keys.
        vi.clearAllMocks();
        store = { feintingAttackDieValue: 0, lungingAttackDieValue: -2, attackRiderDieValue: 'abc' };

        const ignored = apply();
        expect(ignored).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // fixpass#1154 (S86): the retired `|| 'same_as_weapon'` tail FABRICATED the
    // folded-die label whenever the context type was unresolvable — the token is
    // a DECLARATION, never a default, and this lane has no authored legs to
    // resolve it through. Every unresolvable face REFUSES per-source: no formula
    // append, zero writes, sticky stays armed (a spent superiority die is never
    // consumed on a corrupt face), loud console.error.
    // MUTANT: revert the resolver to `|| 'same_as_weapon'` → every row reddens
    // (formula gains the fabricated label AND setRuntimeValue fires).
    it.each([
        { name: 'typeless context', context: undefined, key: 'lungingAttackDieValue', value: 2 },
        { name: 'declared same_as_weapon token', context: { damageType: 'same_as_weapon' }, key: 'feintingAttackDieValue', value: 4 },
        { name: 'empty-string absence idiom — unrelated context fields never scavenged as a type', context: { damageType: '', attackName: 'Longsword' }, key: 'attackRiderDieValue', value: 5 },
        { name: 'non-string damageType (corrupt context)', context: { damageType: 5 }, key: 'lungingAttackDieValue', value: 2 },
    ])('refuses a $name — no fabricated label, zero writes, sticky untouched', ({ context, key, value }) => {
        store[key] = value;

        const result = apply({ context });

        expect(result).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(store[key]).toBe(value);
        expect(errSpy).toHaveBeenCalledTimes(1);
        // The loud refusal names the refused source — per-source attribution.
        expect(String(errSpy.mock.calls[0][0])).toContain(key);
    });

    it("folds the commander's die from its OWN label system under a typeless context while the context-type sibling refuses", () => {
        store.commanderStrikeBonus = 7;
        store.commanderStrikeSource = "Commander's Strike (Bandit)";
        store.lungingAttackDieValue = 2;

        const result = apply({ context: undefined });

        expect(result.formula).toBe("1d8+5 + 7 [Commander's Strike (Bandit)]");
        expect(result.total).toBe(16);
        expect(result.rolls).toEqual([4, 5, 7]);
        // Exactly the bonus + its two reset keys were cleared — the refusing
        // sibling wrote nothing (MN-003 read-before-clear is pinned by the label).
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(store.lungingAttackDieValue).toBe(2);
        expect(errSpy).toHaveBeenCalledTimes(1);
    });
});
