// @maintained-by-ai 2026-12-19
// Q13 signed-fold lane for applyPotentSpellcasting (spellSectionUtils.js:127) — the
// char-sheet cantrip-formula DISPLAY fold consumed by CharActions/CharBonusActions/
// CharReactions getSpell*DamageDisplay (those lanes mock this module; this file owns
// the real bytes). Owner ruling 2026-12-19 (#798 residual): "add your Wisdom modifier"
// is RAW-SIGNED — no "minimum of 0" clause in the book; the zero-floor is REMOVED and
// the gate is NONZERO (never `> 0`), so a negative WIS renders ' - N' — the canonical
// signed term (damageCalculation.js appendBonusTerm is the LIVE twin; the
// directSpellDamageSteps.js signedModifierTerm twin was DELETED in
// fixpass#1149/S72; diceRoller.js:87 parses [+-]\d+ segments only).
// Gate law cited, not regrown: the feature/option selection gates (:128-135) are the
// same Blessed-Strikes selection damageCalculation.test.js pins for the rolled lane.
// NO-CLOCK: pure string fold + one runtime read, zero timers.
// Campaign lockdown: the getRuntimeValue read is asserted to target 'test-campaign'.
import { describe, it, expect, vi } from 'vitest';

const grv = vi.fn(() => 'Potent Spellcasting');
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  // Exact-of-1 census: spellSectionUtils.js imports only getRuntimeValue (:1) —
  // the stored option choice for the multi-option Blessed Strikes feature.
  getRuntimeValue: (...args) => grv(...args),
}));

import { applyPotentSpellcasting } from './spellSectionUtils.js';

const CAMPAIGN = 'test-campaign';

// Collector-flattened shape twin of damageCalculation.test.js BS_ACTION (disk:
// 2024 classes.json Cleric lv7 'Blessed Strikes' — two options, spellcasting half wins).
const POTENT = { name: 'Blessed Strikes', type: 'damage_bonus', options: ['Potent Spellcasting', 'Divine Strike'] };

const caster = (wisBonus, actions = [POTENT]) => ({
  name: 'TestCleric',
  abilities: wisBonus === undefined ? [] : [{ name: 'Wisdom', bonus: wisBonus }],
  automation: { actions },
});

describe('spellSectionUtils — applyPotentSpellcasting Q13 signed fold (display lane)', () => {
  it('folds the SIGNED WIS mod: positive " + N", negative " - N", zero/absent byte-inert', () => {
    // Positive control — the pre-existing fold, now in the canonical spaced term.
    expect(applyPotentSpellcasting('1d8', caster(5), CAMPAIGN)).toBe('1d8 + 5');
    // Q13 signed fold: pre-fix the Math.max(0,…) floor CLAMPED this to '1d8' (adder
    // silently forfeited); a negative WIS now renders as subtraction, never clamps.
    expect(applyPotentSpellcasting('1d8', caster(-2), CAMPAIGN)).toBe('1d8 - 2');
    // NONZERO gate falsifiers — mod 0 and an absent Wisdom ability stay byte-inert.
    expect(applyPotentSpellcasting('1d8', caster(0), CAMPAIGN)).toBe('1d8');
    expect(applyPotentSpellcasting('1d8', caster(undefined), CAMPAIGN)).toBe('1d8');
    // The choice read is keyed to this campaign (option storage law).
    expect(grv).toHaveBeenLastCalledWith('TestCleric', '_Blessed_Strikes_option', CAMPAIGN);
  });

  it('denies the fold outside the Potent Spellcasting choice (feature/option gates unchanged)', () => {
    // No damage_bonus spellcasting feature at all.
    expect(applyPotentSpellcasting('1d8', caster(5, []), CAMPAIGN)).toBe('1d8');
    // Upgraded feature rows are excluded (!a.upgrades guard — the lv14 twin never matches).
    const upgraded = { ...POTENT, name: 'Improved Blessed Strikes', upgrades: 'Blessed Strikes' };
    expect(applyPotentSpellcasting('1d8', caster(5, [upgraded]), CAMPAIGN)).toBe('1d8');
    // Multi-option feature with no stored choice yet skips.
    grv.mockReturnValue(null);
    expect(applyPotentSpellcasting('1d8', caster(5), CAMPAIGN)).toBe('1d8');
    // The other option (Divine Strike) chosen skips.
    grv.mockReturnValue('Divine Strike');
    expect(applyPotentSpellcasting('1d8', caster(5), CAMPAIGN)).toBe('1d8');
    // A single-option feature auto-applies with no stored choice.
    grv.mockReturnValue(undefined);
    const single = { ...POTENT, options: ['Potent Spellcasting'] };
    expect(applyPotentSpellcasting('1d8', caster(5, [single]), CAMPAIGN)).toBe('1d8 + 5');
  });
});