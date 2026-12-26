// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Q13 signed-fold lane for applyPotentSpellcasting (spellSectionUtils.js:127) — the
// char-sheet cantrip-formula DISPLAY fold consumed by CharActions/CharBonusActions/
// CharReactions getSpell*DamageDisplay (those lanes mock this module; this file owns
// the real bytes). Owner ruling 2026-12-19 (#798 residual): "add your Wisdom modifier"
// is RAW-SIGNED — no "minimum of 0" clause in the book; the zero-floor is REMOVED and
// the gate is NONZERO (never `> 0`), so a negative WIS renders ' - N' — the canonical
// signed term (damageCalculation.js appendBonusTerm is the LIVE twin; the
// directSpellDamageSteps.js signedModifierTerm twin was DELETED in
// fixpass#1149/S72; diceRoller.js:87 parses [+-]\d+ segments only).
// Gate law cited, not regrown: the selection gates below are the same Blessed-Strikes
// selection the rolled lanes pin in damageCalculation.test.js / cantripBonuses.test.js;
// here EVERY conjunct of the find predicate (:128-130) carries a falsifier — dropping
// the type test, the !upgrades guard, or the spellcasting-option test fails a test.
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

// Collector-flattened shape twin of damageCalculation.test.js BS_ACTION — disk
// 2024 classes.json Cleric lv7 'Blessed Strikes', options order verbatim (the
// spellcasting half is the one that wins).
const POTENT = { name: 'Blessed Strikes', type: 'damage_bonus', options: ['Divine Strike', 'Potent Spellcasting'] };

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
    // The choice read is keyed to this campaign AND to the exact storage key the
    // option modal WRITES (CharActionModals.jsx:502 '_<Feature>_option') — a
    // divergent key would silently never see the player's stored choice.
    expect(grv).toHaveBeenLastCalledWith('TestCleric', '_Blessed_Strikes_option', CAMPAIGN);
  });

  it('denies the fold outside the Potent Spellcasting choice (every find-gate conjunct falsified)', () => {
    // No damage_bonus spellcasting feature at all.
    expect(applyPotentSpellcasting('1d8', caster(5, []), CAMPAIGN)).toBe('1d8');
    // Upgraded feature rows are excluded (!a.upgrades guard — the lv14 twin never matches).
    const upgraded = { ...POTENT, name: 'Improved Blessed Strikes', upgrades: 'Blessed Strikes' };
    expect(applyPotentSpellcasting('1d8', caster(5, [upgraded]), CAMPAIGN)).toBe('1d8');
    // Wrong-type row carrying the spellcasting option never folds (type conjunct).
    const wrongType = { type: 'heal', options: ['Potent Spellcasting'] };
    expect(applyPotentSpellcasting('1d8', caster(5, [wrongType]), CAMPAIGN)).toBe('1d8');
    // damage_bonus row WITHOUT the spellcasting half never folds (options.some
    // conjunct) — single-option so the length>1 gate below cannot mask the refusal:
    // if the find wrongly matched, this would fold to '1d8 + 5' and fail here.
    const weaponOnly = { type: 'damage_bonus', options: ['Primal Strike'] };
    expect(applyPotentSpellcasting('1d8', caster(5, [weaponOnly]), CAMPAIGN)).toBe('1d8');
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