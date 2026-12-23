// @maintained-by-ai 2026-10-14: 2026-10-14
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applySuperiorityDamageBonuses } from './handleSuperiorityBonuses.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// Fake runtime store: getRuntimeValue reads, setRuntimeValue writes — so the
// MN-003 "read the source stamp BEFORE it is cleared" ordering fails if swapped.
let store;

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

    it('coerces numeric strings and ignores zero or non-numeric bonuses without clearing them', () => {
        store.attackRiderDieValue = '6';

        const result = apply();
        expect(result.formula).toBe('1d8+5 + 6 [slashing]');
        expect(result.total).toBe(15);

        vi.clearAllMocks();
        store = { feintingAttackDieValue: 0, lungingAttackDieValue: 'abc' };

        const untouched = apply();
        expect(untouched.formula).toBe('1d8+5');
        expect(untouched.total).toBe(9);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('passes the roll through byte-identical when nothing is armed', () => {
        const result = apply();

        expect(result).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // fixpass#1154 (S86): the fabrication-blessing pin FLIPPED strongest-form —
    // the old face labeled the folded die '[same_as_weapon]' whenever context
    // was missing; the token is now REFUSED (no fabrication). MUTANT: revert the
    // resolver to `|| 'same_as_weapon'` → this row reddens (the formula gains
    // ' + 2 [same_as_weapon]' AND setRuntimeValue fires — the sticky is
    // consumed on a face that should have refused).
    it('refuses to fold a typeless context — no fabricated [same_as_weapon], zero writes, sticky untouched', () => {
        store.lungingAttackDieValue = 2;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = apply({ context: undefined });

        expect(result).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(store.lungingAttackDieValue).toBe(2);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
        errSpy.mockRestore();
    });

    it('refuses a declared same_as_weapon token — no authored legs on this lane, zero writes, sticky untouched', () => {
        store.feintingAttackDieValue = 4;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = apply({ context: { damageType: 'same_as_weapon' } });

        expect(result).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(store.feintingAttackDieValue).toBe(4);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
        errSpy.mockRestore();
    });

    it("refuses the builder's empty-string absence idiom — an unrelated context field is never scavenged as a type", () => {
        store.attackRiderDieValue = 5;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = apply({ context: { damageType: '', attackName: 'Longsword' } });

        expect(result).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(store.attackRiderDieValue).toBe(5);
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it('refuses a non-string damageType (corrupt context) — loud, zero writes', () => {
        store.lungingAttackDieValue = 2;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = apply({ context: { damageType: 5 } });

        expect(result).toEqual({ formula: '1d8+5', total: 9, rolls: [4, 5] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });

    it("folds the commander's die from its OWN label system under a typeless context while the context-type sibling refuses", () => {
        store.commanderStrikeBonus = 7;
        store.commanderStrikeSource = "Commander's Strike (Bandit)";
        store.lungingAttackDieValue = 2;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = apply({ context: undefined });

        expect(result.formula).toBe("1d8+5 + 7 [Commander's Strike (Bandit)]");
        expect(result.total).toBe(16);
        expect(result.rolls).toEqual([4, 5, 7]);
        // bonus + the two commanderStrike reset keys (MN-003 read-before-clear)
        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(store.lungingAttackDieValue).toBe(2);
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });
});
