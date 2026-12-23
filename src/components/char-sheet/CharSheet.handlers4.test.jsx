// @maintained-by-ai 2026-11-27
// Sheet-side handler lane for CharSheet.handlers: puncture damage/flag flow
// (incl. the fix#345 signed-delta arms and the settleRerollDelta damageTypes
// fallback legs), Savage Attacker click + choice math (incl. FT-069 rider
// delta and the choice-side damageTypes legs #1933 handed off here), Tactical
// Mind CLA-352 spend/refusal tiers (success-flag AND natural-20 gates),
// Dark One's Luck zero-uses W13 refusal (Q14 #732 flip from the old silent
// return), superiority maneuver guard + popup copy,
// and Psi-Bolstered Knack eligibility.
//
// Swept 2026-11-27 (26 → 27 it-blocks, 28 → 32 cases: −1 block from the
// higher-arm fold, +2 it.each blocks closing the named handoff legs):
//   - Puncture "higher-arm" folded into the main lane test (same >0 branch;
//     it now additionally pins applyHealingToTarget untouched).
//   - #1933 handoff legs, re-aimed 2026-12-17 (run2#1971): the consumer legs
//     now length-check (`damageTypes?.length ? damageTypes : [popupHtml's
//     damageType]` — the `|| 'Piercing'`/`|| 'Slashing'` lane defaults are
//     RETIRED, Class A #1098: an unresolvable pair refuses loudly), so BOTH
//     the absent shape and the
//     builder's `[]` no-type shape (DiceRollResult.handlers.js `damageType ?
//     [damageType] : []`) fire the fallback — the old `||` never did ([] is
//     truthy) and dispatched [] into applyDamageToTarget, which throws
//     'damageTypes is required' on an empty array. One it.each per consumer
//     branch (settleRerollDelta via puncture, handleSavageAttackerChoice),
//     plus the Class A corrupt-face refusal pin per branch.
//   - ADDED the natural-20 refusal arm of Tactical Mind's fail-gate
//     (handlers.js:450 `success === true || d20 === 20` — second leg was
//     unexercised; refusal tier is this lane's ownership per featureRiders).
//   - Log/popup pins upgraded from toContain fragments to byte-exact
//     full-shape toEqual (#1966); combatSummary pins upgraded from
//     expect.anything() to reference identity (#1890) proving the
//     getCombatContext result flows to apply*/heal uncloned.
//   Earlier history: Dark One's Luck positive path + superiority die-spend/
//   log/initiative-tracker lanes live in CharSheet.featureRiders.test.jsx
//   (Q12 parity: canonical delegation pins — expendSuperiorityDie spend,
//   tracker rewrite, persistence, initiative-rolled event); only the guards,
//   popup copy, and refusal tiers stay here.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  handlePuncture,
  handleSavageAttacker,
  handleSavageAttackerChoice,
  handleTacticalMind,
  handleDarkOnesLuck,
  handleSuperiorityManeuver,
  handlePsiBolsteredKnack,
} from './CharSheet.handlers';

// ---------------------------------------------------------------------------
// Mocks — services (shared across all handler tests). Every key below is a
// module-level import of CharSheet.handlers.js itself, EXCEPT the
// combatSuperiorityUtils mock — the Q12 parity executor reaches it through a
// DYNAMIC import inside handleSuperiorityManeuver (the #788 graph-drag
// precedent). The real psiBolsteredKnack.js + boonOfCombatProwess.js ride
// unmocked (pure logic).
// ---------------------------------------------------------------------------

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn().mockReturnValue(null),
}));

// fix#345: LOWER-reroll refunds route through the canonical heal choke point
// (applyHealing.js:8, synchronous, resolves { actualHeal, oldHp, newHp, maxHp }).
vi.mock('../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn().mockReturnValue({ actualHeal: 0, oldHp: 10, newHp: 10, maxHp: 20 }),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
  executeEmpoweredReroll: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getManeuversForRules: vi.fn().mockResolvedValue([]),
}));

// Q12 manual-popup parity: the executor routes its die machinery through the
// canonical utils via a DYNAMIC import (the #788 graph-drag precedent) —
// mocked so this lane pins the guards/popup copy, not the canonical internals
// (pinned in combatSuperiorityUtils.test.js + CharSheet.featureRiders.test.jsx).
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js', () => ({
  checkSuperiorityDice: vi.fn(),
  rollManeuverDie: vi.fn(),
  expendSuperiorityDie: vi.fn().mockResolvedValue(undefined),
  buildNoDiceRemainingPopup: vi.fn((maneuverName) => ({
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: maneuverName,
      description: `${maneuverName}: No Superiority Dice remaining. Recharges on a Short or Long Rest.`,
    },
  })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    getProperty: vi.fn().mockResolvedValue(null),
    setProperty: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const mockPlayerStats = {
  name: 'Test Character',
  level: 5,
  hitPoints: { current: 40, max: 40 },
  abilities: [
    { name: 'Strength', bonus: 2, save: 4, skills: [] },
    { name: 'Charisma', bonus: 3, save: 4, skills: [] },
  ],
  class: { name: 'Fighter', class_levels: { 4: { second_wind: 2 } } },
  rules: '5e',
};

const mockCampaignName = 'test-campaign';

const punctureOptions = (characters) => ({
  campaignName: mockCampaignName,
  characters,
  ignoreResistance: false,
  attackerName: 'Test Character',
});

// ---------------------------------------------------------------------------
// Tests — handlePuncture
// ---------------------------------------------------------------------------

describe('handlePuncture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies damage delta, stamps piercerPunctureUsedThisTurn, logs byte-exact, rewrites the popup, and never touches the heal lane', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { applyHealingToTarget } = await import('../../services/rules/combat/applyHealing.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    getRuntimeValue.mockReturnValue(null);
    const cs = { creatures: [] };
    getCombatContext.mockResolvedValue(cs);
    applyDamageToTarget.mockReturnValue({});

    const setPopupHtml = vi.fn();
    const punctureData = {
      rawDamage: 10,
      targetName: 'Zombie 1',
      damageTypes: ['Piercing'],
      originalRolls: [5, 5, 1],
      newRolls: [5, 5, 5],
      rerolledIndex: 2,
      originalValue: 1,
      newValue: 5,
    };

    const result = await handlePuncture({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: -1, damageType: 'Piercing' },
      setPopupHtml,
      punctureData
    });

    // Delta = newRolls 15 + modifier -1 − rawDamage 10 = +4. combatSummary
    // pinned by REFERENCE (#1890): the getCombatContext object flows through
    // settleRerollDelta to the damage lane uncloned.
    expect(applyDamageToTarget).toHaveBeenCalledWith(cs, 'Zombie 1', 4, ['Piercing'], punctureOptions([]));
    expect(applyHealingToTarget).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'piercerPunctureUsedThisTurn', true, mockCampaignName);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Piercer - Puncture',
      description: 'Test Character used Piercer - Puncture: rerolled die 3 from 1 → 5 (5, 5, 1 → 5, 5, 5).',
      timestamp: expect.any(Number),
    });
    expect(setPopupHtml).toHaveBeenCalledWith({
      modifier: -1,
      damageType: 'Piercing',
      total: 14,
      adjustedTotal: 14,
      rolls: [5, 5, 5],
      finalDamage: 14,
    });
    expect(result.newDice).toEqual([5, 5, 5]);
  });

  it('fix#345 LOWER-reroll arm: a negative delta refunds |delta| through the HEAL lane, never the damage lane (which loud-refuses negatives, applyDamage.js:985 fix#143)', async () => {
    const { getRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { applyHealingToTarget } = await import('../../services/rules/combat/applyHealing.js');

    getRuntimeValue.mockReturnValue(null);
    const cs = { creatures: [{ name: 'Zombie 1' }] };
    getCombatContext.mockResolvedValue(cs);
    applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 12, newHp: 15, maxHp: 20 });

    // newRolls 9 + modifier 0 − rawDamage 12 = -3 (reroll LOWERED the total).
    const punctureData = {
      rawDamage: 12,
      targetName: 'Zombie 1',
      damageTypes: ['Piercing'],
      originalRolls: [6, 6],
      newRolls: [4, 5],
      rerolledIndex: 0,
      originalValue: 6,
      newValue: 4,
    };

    await handlePuncture({ playerStats: mockPlayerStats, campaignName: mockCampaignName, characters: [], popupHtml: { modifier: 0, damageType: 'Piercing' }, setPopupHtml: vi.fn(), punctureData });

    // pre-fix dispatched -3 here — must never see a negative:
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    // refund lands once, positive, through the canonical heal choke point,
    // combatSummary by reference identity (#1890):
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Zombie 1', 3, mockCampaignName);
  });

  it('fix#345 zero-arm: an equal-totals reroll is a verbatim no-op on BOTH lanes (fix#143 zero-preserved contract)', async () => {
    const { getRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { applyHealingToTarget } = await import('../../services/rules/combat/applyHealing.js');

    getRuntimeValue.mockReturnValue(null);
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Zombie 1' }] });

    // newRolls 12 + modifier 0 − rawDamage 12 = 0 (reroll swapped equal dice).
    const punctureData = {
      rawDamage: 12,
      targetName: 'Zombie 1',
      damageTypes: ['Piercing'],
      originalRolls: [6, 6],
      newRolls: [6, 6],
      rerolledIndex: 0,
      originalValue: 6,
      newValue: 6,
    };

    await handlePuncture({ playerStats: mockPlayerStats, campaignName: mockCampaignName, characters: [], popupHtml: { modifier: 0, damageType: 'Piercing' }, setPopupHtml: vi.fn(), punctureData });

    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
  });

  // #1933 handoff, re-aimed (run2#1971): the upstream payload builder emits
  // `damageTypes: damageType ? [damageType] : []`, so the consumer's length
  // check `damageTypes?.length ? damageTypes : [popupHtml?.damageType ||
  // 'Piercing']` (settleRerollDelta) sees either a non-empty array (pinned
  // above), an ABSENT value, or the builder's [] no-type shape — BOTH empty
  // faces fire the fallback and read popupHtml.damageType (contradicted
  // fixture 'Cold' vs the baked 'Piercing' default, so the pin proves the
  // popup leg, not the default). The old `||` never fell back on [] (truthy)
  // and dispatched it verbatim into applyDamageToTarget, which throws on an
  // empty array ('damageTypes is required').
  it.each([
    { label: 'omitted damageTypes fall back to popupHtml.damageType', damageTypes: undefined, expected: ['Cold'] },
    { label: 'empty damageTypes array fires the fallback (builder no-type shape)', damageTypes: [], expected: ['Cold'] },
  ])('settleRerollDelta damageTypes leg: $label', async ({ damageTypes, expected }) => {
    const { getRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');

    getRuntimeValue.mockReturnValue(null);
    const cs = { creatures: [{ name: 'Zombie 1' }] };
    getCombatContext.mockResolvedValue(cs);
    applyDamageToTarget.mockReturnValue({});

    // newRolls 13 + modifier 0 − rawDamage 10 = +3 (positive delta reaches
    // the damage dispatch where the types argument is chosen).
    await handlePuncture({ playerStats: mockPlayerStats, campaignName: mockCampaignName, characters: [], popupHtml: { modifier: 0, damageType: 'Cold' }, setPopupHtml: vi.fn(), punctureData: {
      rawDamage: 10,
      targetName: 'Zombie 1',
      damageTypes,
      originalRolls: [4, 6],
      newRolls: [7, 6],
      rerolledIndex: 0,
      originalValue: 4,
      newValue: 7,
    } });

    expect(applyDamageToTarget).toHaveBeenCalledWith(cs, 'Zombie 1', 3, expected, punctureOptions([]));
  });

  // Class A corrupt-face refusal pin (#1098 attack-lane family — the
  // settleRerollDelta twin of the keep-reroll refusal pin below): neither the
  // puncture payload's damageTypes NOR the popup carries a damage type —
  // corrupt-only (the puncture builder stamps damageTypes from the popup's
  // own type — DiceRollResult.handlers.js; the popup type derives from the
  // attack row — equipment.json census: zero typeless). The retired
  // `|| 'Piercing'` lane default would have fabricated a type into the
  // delta's resistance resolution; the guard refuses LOUDLY with this file's
  // refusal idiom (logFeatureRefusal row + popup), ZERO fabricated writes
  // (no delta damage, no use-flag stamp, no "Piercer - Puncture" claim row,
  // no popup rewrite).
  it.each([
    { label: 'omitted damageTypes', damageTypes: undefined },
    { label: 'empty damageTypes array (builder no-type shape)', damageTypes: [] },
  ])('settleRerollDelta with an unresolvable damage type refuses loudly ($label) — no delta damage, no flag, refusal row + popup', async ({ damageTypes }) => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { applyHealingToTarget } = await import('../../services/rules/combat/applyHealing.js');
    const { addEntry } = await import('../../services/ui/logService.js');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    getRuntimeValue.mockReturnValue(null);
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Zombie 1' }] });

    const setPopupHtml = vi.fn();
    // newRolls 13 + modifier 0 − rawDamage 10 = +3 (positive delta reaches
    // the damage dispatch where the types argument is chosen).
    const result = await handlePuncture({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 0 },
      setPopupHtml,
      punctureData: {
        rawDamage: 10,
        targetName: 'Zombie 1',
        damageTypes,
        originalRolls: [4, 6],
        newRolls: [7, 6],
        rerolledIndex: 0,
        originalValue: 4,
        newValue: 7,
      },
    });

    expect(result).toBeNull();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
    // Zero fabricated writes: no use-flag stamp, no claim row.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    const claimEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use');
    expect(claimEntry).toBeFalsy();
    const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'piercer_puncture_refused');
    expect(refusal).toBeTruthy();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Piercer - Puncture',
      description: '<b>Piercer - Puncture</b><br/>The reroll delta against Zombie 1 could not be applied — the damage type could not be resolved. Nothing applied.',
    });
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('damage type');
    errSpy.mockRestore();
  });

  it('gates a second same-turn puncture after the flag is written', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    getRuntimeValue.mockReturnValue(null);
    getCombatContext.mockResolvedValue({ creatures: [] });
    applyDamageToTarget.mockReturnValue({});

    const punctureData = {
      rawDamage: 10,
      targetName: 'Zombie 1',
      damageTypes: ['Piercing'],
      originalRolls: [5, 5, 1],
      newRolls: [5, 5, 5],
      rerolledIndex: 2,
      originalValue: 1,
      newValue: 5,
    };

    await handlePuncture({ playerStats: mockPlayerStats, campaignName: mockCampaignName, characters: [], popupHtml: { modifier: -1 }, setPopupHtml: vi.fn(), punctureData });

    getRuntimeValue.mockReturnValue(true);
    applyDamageToTarget.mockClear();
    addEntry.mockClear();

    const second = await handlePuncture({ playerStats: mockPlayerStats, campaignName: mockCampaignName, characters: [], popupHtml: { modifier: -1 }, setPopupHtml: vi.fn(), punctureData });
    expect(second).toBeNull();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    // Flag write stays at exactly one (the first use) — the gated call re-stamps nothing.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
  });

  it('consumes no use and applies no damage when combat context is missing', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    getRuntimeValue.mockReturnValue(null);
    getCombatContext.mockResolvedValue(null);

    const result = await handlePuncture({ playerStats: mockPlayerStats, campaignName: mockCampaignName, characters: [], popupHtml: null, setPopupHtml: vi.fn(), punctureData: {
      rawDamage: 10,
      targetName: 'Goblin',
      damageTypes: ['Piercing'],
      originalRolls: [7, 3],
      newRolls: [6, 4],
      rerolledIndex: 0,
      originalValue: 7,
      newValue: 6,
    } });

    expect(result).toBeNull();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Tests — handleSavageAttacker (click) + handleSavageAttackerChoice
// ---------------------------------------------------------------------------

describe('handleSavageAttacker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reroll click stamps used flag, logs byte-exact, and defers damage to the player choice', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    getRuntimeValue.mockReturnValue(null);

    const savageData = {
      rawDamage: 10,
      targetName: 'Orc',
      damageTypes: ['Slashing'],
      originalRolls: [4, 6],
      newRolls: [6, 6],
    };

    const result = await handleSavageAttacker({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      savageData
    });

    // The click alone never moves damage — the sheet waits for the keep choice.
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', '_Savage_Attacker_usedRound', true, mockCampaignName);

    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Savage Attacker',
      description: 'Test Character used Savage Attacker against Orc: rolled 4, 6 (10) then rerolled 6, 6 (12). Awaiting choice of which total to keep.',
      timestamp: expect.any(Number),
    });

    // bare toDefined cut (#245 sharpen): full-shape result pins the real
    // outcome — a dropped or miscounted field throws here.
    expect(result).toEqual({
      original: '4, 6',
      rerolled: '6, 6',
      originalTotal: 10,
      newTotal: 12,
      better: true,
      awaitingChoice: true,
    });
  });

  it('an equal-totals reroll still consumes the feature but resolves without awaiting a choice', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    getRuntimeValue.mockReturnValue(null);

    const result = await handleSavageAttacker({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      savageData: {
        rawDamage: 10,
        targetName: 'Orc',
        damageTypes: ['Slashing'],
        originalRolls: [4, 6],
        newRolls: [4, 6],
      }
    });

    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', '_Savage_Attacker_usedRound', true, mockCampaignName);
    // equal totals: newTotal > originalTotal is false → better AND awaitingChoice false.
    expect(result).toEqual({
      original: '4, 6',
      rerolled: '4, 6',
      originalTotal: 10,
      newTotal: 10,
      better: false,
      awaitingChoice: false,
    });
    expect(addEntry.mock.calls[0][1].description).toBe(
      'Test Character used Savage Attacker against Orc: rolled 4, 6 (10) then rerolled 4, 6 (10) — kept original total 10.'
    );
  });

  it('gates a second same-turn savage attacker after the flag is written', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    getRuntimeValue.mockReturnValue(true);

    const result = await handleSavageAttacker({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      savageData: {
        rawDamage: 10,
        targetName: 'Orc',
        damageTypes: ['Slashing'],
        originalRolls: [4, 6],
        newRolls: [6, 6],
      }
    });

    expect(result).toBeNull();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('keep-reroll choice applies only a positive damage difference', async () => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    const cs = { creatures: [] };
    getCombatContext.mockResolvedValue(cs);
    applyDamageToTarget.mockReturnValue({});

    const setPopupHtml = vi.fn();
    const result = await handleSavageAttackerChoice({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 0, damageType: 'Slashing', finalDamage: 10, targetCurrentHp: 22 },
      setPopupHtml,
      choiceData: {
        keep: 'reroll',
        originalRolls: [4, 6],
        newRolls: [6, 6],
        rawDamage: 10,
        modifier: 0,
        targetName: 'Orc',
        damageTypes: ['Slashing'],
      }
    });

    // cs by reference identity (#1890): the getCombatContext result flows uncloned.
    expect(applyDamageToTarget).toHaveBeenCalledWith(cs, 'Orc', 2, ['Slashing'], punctureOptions([]));
    expect(setPopupHtml).toHaveBeenCalledWith({
      modifier: 0,
      damageType: 'Slashing',
      finalDamage: 12,
      targetCurrentHp: 20,
      total: 12,
      adjustedTotal: 12,
      rolls: [6, 6],
    });
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Savage Attacker',
      description: 'Test Character kept Savage Attacker reroll total 12 over original 10 (+2 damage to Orc).',
      timestamp: expect.any(Number),
    });
    expect(result).toEqual({ kept: 'reroll', damageDifference: 2 });
  });

  // #1933 handoff (re-aimed again, run2#1971): the once-per-turn CLICK handler
  // destructures only targetName/originalRolls/newRolls and ignores
  // damageTypes entirely — a fixture variant on the click tests would pin
  // nothing. The damageTypes branch lives in the CHOICE dispatch, mirrored
  // here from the puncture it.each: absent AND the builder's `[]` no-type
  // shape both fire the length-check fallback and read popupHtml.damageType
  // (contradicted 'Piercing' vs the baked 'Slashing' default). The old `||`
  // never fell back on [] (truthy) — it dispatched [] verbatim into the
  // damage lane, which throws on an empty array.
  it.each([
    { label: 'omitted damageTypes fall back to popupHtml.damageType', damageTypes: undefined, expected: ['Piercing'] },
    { label: 'empty damageTypes array fires the fallback (builder no-type shape)', damageTypes: [], expected: ['Piercing'] },
  ])('keep-reroll damageTypes leg: $label', async ({ damageTypes, expected }) => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');

    const cs = { creatures: [{ name: 'Orc' }] };
    getCombatContext.mockResolvedValue(cs);
    applyDamageToTarget.mockReturnValue({});

    await handleSavageAttackerChoice({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 0, damageType: 'Piercing', finalDamage: 10, targetCurrentHp: 22 },
      setPopupHtml: vi.fn(),
      choiceData: {
        keep: 'reroll',
        originalRolls: [4, 6],
        newRolls: [6, 6],
        rawDamage: 10,
        modifier: 0,
        targetName: 'Orc',
        damageTypes,
      }
    });

    expect(applyDamageToTarget).toHaveBeenCalledWith(cs, 'Orc', 2, expected, punctureOptions([]));
  });

  // Class A corrupt-face refusal pin (#1098 attack-lane family): neither the
  // choice payload's damageTypes NOR the popup carries a damage type — a
  // corrupt-only face (the builder stamps damageTypes from the popup's own
  // type; the popup type derives from the attack row — equipment.json census:
  // zero typeless). The retired `|| 'Slashing'` lane default would have
  // fabricated a type into the delta's resistance resolution; the guard
  // refuses LOUDLY with this file's refusal idiom (logFeatureRefusal row +
  // popup), ZERO fabricated writes (no delta damage, no "kept reroll" claim,
  // no popup rewrite).
  it('keep-reroll with an unresolvable damage type refuses loudly — no delta damage, refusal row + popup', async () => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { addEntry } = await import('../../services/ui/logService.js');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const cs = { creatures: [{ name: 'Orc' }] };
    getCombatContext.mockResolvedValue(cs);
    const setPopupHtml = vi.fn();

    const result = await handleSavageAttackerChoice({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 0, finalDamage: 10, targetCurrentHp: 22 },
      setPopupHtml,
      choiceData: {
        keep: 'reroll',
        originalRolls: [4, 6],
        newRolls: [6, 6],
        rawDamage: 10,
        modifier: 0,
        targetName: 'Orc',
      }
    });

    expect(result).toBeNull();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    const keptRerollEntry = addEntry.mock.calls.map(c => c[1]).find(e => e.description?.includes('kept Savage Attacker reroll'));
    expect(keptRerollEntry).toBeFalsy();
    const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'savage_attacker_refused');
    expect(refusal).toBeTruthy();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Savage Attacker',
      description: '<b>Savage Attacker</b><br/>The reroll delta against Orc could not be applied — the damage type could not be resolved. Nothing applied.',
    });
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('damage type');
    errSpy.mockRestore();
  });

  // FT-069: rawDamage carries the rider-inflated adjustedTotal (d10 2 +
  // flat mod 2 + Heavy Weapon Mastery 6 = 10, already applied as -10).
  // Keeping reroll 8 must pay the dice-vs-dice delta of +6 — a mutation to
  // `newTotal + modifier - rawDamage` (= 0 here) fails every pin below.
  it('keep-reroll pays dice-vs-dice delta when rawDamage includes mastery riders', async () => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    const cs = { creatures: [] };
    getCombatContext.mockResolvedValue(cs);
    applyDamageToTarget.mockReturnValue({});

    const setPopupHtml = vi.fn();
    const result = await handleSavageAttackerChoice({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 2, damageType: 'Slashing', finalDamage: 10, targetCurrentHp: 15 },
      setPopupHtml,
      choiceData: {
        keep: 'reroll',
        originalRolls: [2],
        newRolls: [8],
        rawDamage: 10,
        modifier: 2,
        targetName: 'Bandit 1',
        damageTypes: ['Slashing'],
      }
    });

    expect(applyDamageToTarget).toHaveBeenCalledWith(cs, 'Bandit 1', 6, ['Slashing'], punctureOptions([]));
    expect(setPopupHtml).toHaveBeenCalledWith({
      modifier: 2,
      damageType: 'Slashing',
      finalDamage: 16,
      targetCurrentHp: 9,
      total: 16,
      adjustedTotal: 16,
      rolls: [8],
    });
    expect(addEntry.mock.calls[0][1].description).toBe(
      'Test Character kept Savage Attacker reroll total 8 over original 2 (+6 damage to Bandit 1).'
    );
    expect(result).toEqual({ kept: 'reroll', damageDifference: 6 });
  });

  it('keep-original choice never touches target hp, damage, combat context, or the popup', async () => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { getCombatContext } = await import('../../services/rules/combat/damageUtils.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    const setPopupHtml = vi.fn();
    const result = await handleSavageAttackerChoice({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 0 },
      setPopupHtml,
      choiceData: {
        keep: 'original',
        originalRolls: [4, 6],
        newRolls: [1, 2],
        rawDamage: 10,
        modifier: 0,
        targetName: 'Orc',
        damageTypes: ['Slashing'],
      }
    });

    // Zero-silence: the refusing branch short-circuits before even loading
    // the combat summary.
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Savage Attacker',
      description: 'Test Character kept original Savage Attacker total 10 (reroll was 3). No damage change.',
      timestamp: expect.any(Number),
    });
    expect(result).toEqual({ kept: 'original', damageDifference: 0 });
  });

  it('a lower-reroll keep-reroll request can never heal (negative diff refused)', async () => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    const setPopupHtml = vi.fn();
    const result = await handleSavageAttackerChoice({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      characters: [],
      popupHtml: { modifier: 0 },
      setPopupHtml,
      choiceData: {
        keep: 'reroll',
        originalRolls: [6],
        newRolls: [2],
        rawDamage: 6,
        modifier: 0,
        targetName: 'Orc',
        damageTypes: ['Slashing'],
      }
    });

    // keep === 'reroll' but newTotal !> originalTotal → whole reroll branch
    // skipped: no damage, no popup rewrite, original-kept result + copy.
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(result).toEqual({ kept: 'original', damageDifference: 0 });
    expect(addEntry.mock.calls[0][1].description).toBe(
      'Test Character kept original Savage Attacker total 6 (reroll was 2). No damage change.'
    );
  });
});

// ---------------------------------------------------------------------------
// Tests — handleTacticalMind
// ---------------------------------------------------------------------------

describe('handleTacticalMind', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('CLA-352: spends exactly one secondWindUses when the boosted check is declared succeeded', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(2);

    await handleTacticalMind(
      mockPlayerStats,
      mockCampaignName,
      { name: 'Athletics Check', rolls: [15], bonus: 3, tacticalMindDie: 7, tacticalSuccess: true },
      vi.fn()
    );

    const { addEntry } = await import('../../services/ui/logService.js');
    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'secondWindUses', 1, mockCampaignName);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Tactical Mind',
      description: 'Test Character used Tactical Mind: +7 to Athletics Check (d20 15 + 3 = 18 → 25). Check succeeded — Second Wind use expended.',
      d10Roll: 7,
      timestamp: expect.any(Number),
    });
  });

  it('CLA-352: does not spend secondWindUses when the boosted check still fails', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(2);

    await handleTacticalMind(
      mockPlayerStats,
      mockCampaignName,
      { name: 'Athletics Check', rolls: [5], bonus: 3, tacticalMindDie: 4, tacticalSuccess: false },
      vi.fn()
    );

    const { addEntry } = await import('../../services/ui/logService.js');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Tactical Mind',
      description: 'Test Character used Tactical Mind: +4 to Athletics Check (d20 5 + 3 = 8 → 12). Check still failed — Second Wind use not expended.',
      d10Roll: 4,
      timestamp: expect.any(Number),
    });
  });

  // CLA-352 seeded-exhausted face (UNCHANGED by the S285 convergence): a
  // STORED zero is never a phantom refill.
  it('CLA-352: refuses at stored-zero secondWindUses without any write', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(0);
    const setPopupHtml = vi.fn();

    await handleTacticalMind(
      mockPlayerStats,
      mockCampaignName,
      { name: 'Athletics Check', rolls: [15], bonus: 3, tacticalMindDie: 7, tacticalSuccess: true },
      setPopupHtml
    );

    const { addEntry } = await import('../../services/ui/logService.js');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Tactical Mind',
      description: '<b>Tactical Mind</b><br/>No Second Wind uses remaining.',
    });
    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled 'attempted … — refused:' ability_use row is GONE — the
    // fleet tactical_mind_refused row replaces it (twin pin:
    // tacticalMindHandler.test.js expectRefusal). Popup bytes unchanged.
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'automation',
      automationType: 'tactical_mind_refused',
      reason: 'no_uses_remaining',
      characterName: 'Test Character',
      abilityName: 'Tactical Mind',
      description: 'Tactical Mind refused: no Second Wind uses remaining (recharges on a Short or Long Rest). Nothing spent.',
      timestamp: expect.any(Number),
    });
  });

  // S285 convergence (darkOnesLuck twin — handleDarkOnesLuck reads
  // `storedUses ?? maxUses`): an UNSEEDED bucket is a legitimate mid-session-add
  // state (#1317), NOT zero uses — the engine absorbs the BOOK-GRANTED pool
  // (computeSecondWindMax: mockPlayerStats is a 5e Fighter → 1 use) instead of
  // the book-untrue 'No Second Wind uses remaining' refusal, and spends from it.
  it('S285: spends from the book-granted pool on an unseeded bucket — mid-session-add Fighter', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(null);

    await handleTacticalMind(
      mockPlayerStats,
      mockCampaignName,
      { name: 'Athletics Check', rolls: [15], bonus: 3, tacticalMindDie: 7, tacticalSuccess: true },
      vi.fn()
    );

    const { addEntry } = await import('../../services/ui/logService.js');
    // Pool 1 (5e Fighter canon) → the declared-success spend expends the one
    // book-granted use: the write is pool − 1 = 0.
    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'secondWindUses', 0, mockCampaignName);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Tactical Mind',
      description: 'Test Character used Tactical Mind: +7 to Athletics Check (d20 15 + 3 = 18 → 25). Check succeeded — Second Wind use expended.',
      d10Roll: 7,
      timestamp: expect.any(Number),
    });
  });

  // The fail-gate (CharSheet.handlers.js:502) has TWO legs: an explicit
  // success flag OR a natural 20. Uses stay available (3) in both arms so a
  // refusal here proves the gate fires BEFORE the uses check.
  it.each([
    { label: 'the popup records success', popupHtml: { name: 'Athletics Check', rolls: [19], bonus: 3, success: true, tacticalMindDie: 7, tacticalSuccess: true } },
    { label: 'the d20 came up a natural 20', popupHtml: { name: 'Athletics Check', rolls: [20], bonus: 3, tacticalMindDie: 7 } },
  ])('CLA-352: refuses when $label', async ({ popupHtml }) => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(3);
    const setPopupHtml = vi.fn();

    await handleTacticalMind(mockPlayerStats, mockCampaignName, popupHtml, setPopupHtml);

    const { addEntry } = await import('../../services/ui/logService.js');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Tactical Mind',
      description: '<b>Tactical Mind</b><br/>Tactical Mind can only be used when the ability check fails.',
    });
    // W13=A conversion (same batch): the merged fail-gate carries the honest
    // 'check_already_succeeded' token — natural_20_no_bonus would NOT cover
    // the success===true arm (a 19 can succeed with a big bonus).
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'automation',
      automationType: 'tactical_mind_refused',
      reason: 'check_already_succeeded',
      characterName: 'Test Character',
      abilityName: 'Tactical Mind',
      description: 'Tactical Mind refused: the ability check already succeeded — this feature can only be used when the check fails. Nothing spent.',
      timestamp: expect.any(Number),
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — handleTacticalMind B6-7 (#827 template): the mode-selected face
// ---------------------------------------------------------------------------

describe('handleTacticalMind — B6-7 mode-selected face', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      label: "advantage takes the HIGHER die for the arithmetic",
      popup: { name: 'Athletics Check', rolls: [4, 16], bonus: 3, tacticalMindDie: 7, tacticalSuccess: true, forcedMode: 'advantage' },
      expectArithmetic: 'd20 16 + 3 = 19 → 26',
      rejectArithmetic: 'd20 4 + 3',
    },
    {
      label: "disadvantage takes the LOWER die for the arithmetic",
      popup: { name: 'Athletics Check', rolls: [16, 4], bonus: 3, tacticalMindDie: 7, tacticalSuccess: false, forcedMode: 'disadvantage' },
      expectArithmetic: 'd20 4 + 3 = 7 → 14',
      rejectArithmetic: 'd20 16 + 3',
    },
  ])('logs the mode-selected d20 — $label', async ({ popup, expectArithmetic, rejectArithmetic }) => {
    const { getRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(2);

    await handleTacticalMind(mockPlayerStats, mockCampaignName, popup, vi.fn());

    const { addEntry } = await import('../../services/ui/logService.js');
    const description = addEntry.mock.calls[0][1].description;
    expect(description).toContain(expectArithmetic);
    expect(description).not.toContain(rejectArithmetic);
  });

  it('the natural-20 fail-gate keys on the MODE-SELECTED face — disadvantage [20, 5] proceeds, advantage [20, 5] refuses', async () => {
    const { getRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(2);
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // Disadvantage: the selected face is 5 — the check did NOT come up a
      // natural 20, the boost proceeds (the discarded 20 never gates).
      await handleTacticalMind(mockPlayerStats, mockCampaignName, { name: 'Athletics Check', rolls: [20, 5], bonus: 3, tacticalMindDie: 7, tacticalSuccess: false, forcedMode: 'disadvantage' }, vi.fn());
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry.mock.calls[0][1].abilityName).toBe('Tactical Mind');

      // Advantage: the selected face IS 20 — the check already succeeded,
      // the fail-gate refuses (the fleet refusal row, not an ability_use row).
      await handleTacticalMind(mockPlayerStats, mockCampaignName, { name: 'Athletics Check', rolls: [20, 5], bonus: 3, tacticalMindDie: 7, forcedMode: 'advantage' }, vi.fn());
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(addEntry.mock.calls[1][1].automationType).toBe('tactical_mind_refused');
      expect(addEntry.mock.calls[1][1].reason).toBe('check_already_succeeded');
    } finally {
      consoleError.mockRestore();
    }
  });

  it('a dice-less popup omits the arithmetic (the spend still follows the GM declaration) — never a fabricated "(d20 0 + 3)"', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(2);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await handleTacticalMind(mockPlayerStats, mockCampaignName, { name: 'Athletics Check', tacticalMindDie: 7, tacticalSuccess: true }, vi.fn());

      // The declared-success spend stands independent of the popup dice.
      expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'secondWindUses', 1, mockCampaignName);
      const { addEntry } = await import('../../services/ui/logService.js');
      expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
        type: 'ability_use',
        characterName: 'Test Character',
        abilityName: 'Tactical Mind',
        description: 'Test Character used Tactical Mind: +7 to Athletics Check. Check succeeded — Second Wind use expended.',
        d10Roll: 7,
        timestamp: expect.any(Number),
      });
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
    } finally {
      consoleError.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — handleDarkOnesLuck (positive spend lane lives in featureRiders)
// ---------------------------------------------------------------------------

describe('handleDarkOnesLuck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Q14 (#732 family) flip: the zero-uses leg used to `return` SILENTLY (this
  // pin asserted no write, no log). It now mirrors darkOnesLuckHandler's W13
  // refusal+popup face — exactly one fleet-shaped refusal row + the infoPopup
  // return contract, still ZERO game-state writes. Per-ruleset rest-name copy
  // (the #586 conditional idiom — the DOOL rows carry NO `recharge` metadata).
  it.each([
    ['5e', 'a Short or Long Rest'],
    ['2024', 'a Long Rest'],
  ])('refuses loudly with zero writes at zero uses (%s rest economy)', async (rules, restName) => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(0);

    const result = await handleDarkOnesLuck(
      { ...mockPlayerStats, rules },
      mockCampaignName,
      { name: 'Persuasion Check', rolls: [15], bonus: 3, darkOnesLuckValue: 7 }
    );

    expect(setRuntimeValue).not.toHaveBeenCalled();
    // The handler's popup face, verbatim
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe("Dark One's Own Luck");
    expect(result.payload.description).toBe(`Dark One's Own Luck has no uses remaining. Recharges on ${restName}.`);
    // Exactly one W13 refusal row — the real logFeatureRefusal rides unmocked
    // over the mocked addEntry (the #788 dynamic-import precedent).
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'dark_ones_own_luck_refused',
      reason: 'no_uses_remaining',
      characterName: 'Test Character',
      description: `Dark One's Own Luck refused: no uses remaining (recharges on ${restName}). Nothing spent.`,
    }));
  });

  // NaN-GATE family corrupt-face pin (fixpass#18 idiom, #361 pattern) — the
  // validate-first guard in handleDarkOnesLuck: pre-fix, a corrupt bucket coerced
  // to NaN, `NaN <= 0` was FALSE, and the spend leg wrote NaN−1 into the bucket.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses loudly with zero writes when darkOnesLuckUses is %s', async (_label, corrupt) => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(corrupt);
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await handleDarkOnesLuck(
        mockPlayerStats,
        mockCampaignName,
        { name: 'Persuasion Check', rolls: [15], bonus: 3, darkOnesLuckValue: 7 }
      );

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[CharSheet] Refusing uses spend — stored darkOnesLuckUses bucket is not a finite number:',
        'Test Character', corrupt,
      );
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // A corrupt store is NOT a W13 refusal row — no log row.
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite numeric-string face rides the historical spend path untouched', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue('2');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await handleDarkOnesLuck(
        mockPlayerStats,
        mockCampaignName,
        { name: 'Persuasion Check', rolls: [15], bonus: 3, darkOnesLuckValue: 7 }
      );

      expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'darkOnesLuckUses', 1, 'test-campaign');
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — handleSuperiorityManeuver guards + popup content
// (die spend, log, and initiative-tracker lanes live in featureRiders)
// ---------------------------------------------------------------------------

describe('handleSuperiorityManeuver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('spends no die and shows no popup when the maneuver is not found', async () => {
    const { setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Pushing Attack' }]);

    const setPopupHtml = vi.fn();

    await handleSuperiorityManeuver({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      setPopupHtml,
      popupHtml: { name: 'Athletics Check', rolls: [15], bonus: 3 },
      maneuverName: 'Nonexistent Maneuver',
    });

    // Guard fires before the dice check: not-found returns before any
    // resource lookup, write, popup, or log.
    expect(checkSuperiorityDice).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('shows an automation_info popup with the canonical die description and adjusted total', async () => {
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Pushing Attack' }]);
    checkSuperiorityDice.mockReturnValue({ superiorityDice: 3, hasDiceRemaining: true });
    // Q12: the die face + description come from the canonical roll (the
    // level-table die-size resolution lives inside rollManeuverDie — pinned in
    // combatSuperiorityUtils.test.js). dieValue 8 + (d20 15 + bonus 3) = 18 → 26.
    rollManeuverDie.mockReturnValue({ dieValue: 8, dieDescription: 'Rolled d8 for 8.', expendedDie: true, superiorityDieSize: 8 });

    const setPopupHtml = vi.fn();

    await handleSuperiorityManeuver({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      setPopupHtml,
      popupHtml: { name: 'Athletics Check', rolls: [15], bonus: 3 },
      maneuverName: 'Pushing Attack',
    });

    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Pushing Attack',
      description: '<b>Pushing Attack</b><br/>Rolled d8 for 8.<br/>Athletics Check: 18 → <b>26</b> (+8)',
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — handleSuperiorityManeuver B6-7 (#827 template): the mode-selected
// adjusted-total base (the adjudication's "Precision Attack CHECK face" cite,
// content-located to the rolls[0] base read)
// ---------------------------------------------------------------------------

describe('handleSuperiorityManeuver — B6-7 mode-selected base', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      label: "advantage adjusts on the HIGHER die — 15 + 3 = 18 → 26, never the discarded 3 → 6 → 14",
      popupHtml: { name: 'Athletics Check', rolls: [3, 15], bonus: 3, forcedMode: 'advantage' },
      expectTotal: '18 → 26',
      rejectTotal: '6 → 14',
      expectedNewTotal: 26,
    },
    {
      label: "disadvantage adjusts on the LOWER die — 3 + 3 = 6 → 14, never the discarded 15 → 18 → 26",
      popupHtml: { name: 'Athletics Check', rolls: [15, 3], bonus: 3, forcedMode: 'disadvantage' },
      expectTotal: '6 → 14',
      rejectTotal: '18 → 26',
      expectedNewTotal: 14,
    },
  ])('the adjusted total reads the mode-selected die — $label', async ({ popupHtml, expectTotal, rejectTotal, expectedNewTotal }) => {
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Pushing Attack' }]);
    checkSuperiorityDice.mockReturnValue({ superiorityDice: 3, hasDiceRemaining: true });
    rollManeuverDie.mockReturnValue({ dieValue: 8, dieDescription: 'Rolled d8 for 8.', expendedDie: true, superiorityDieSize: 8 });

    const result = await handleSuperiorityManeuver({
      playerStats: mockPlayerStats,
      campaignName: mockCampaignName,
      setPopupHtml: vi.fn(),
      popupHtml,
      maneuverName: 'Pushing Attack',
    });

    const { addEntry } = await import('../../services/ui/logService.js');
    const description = addEntry.mock.calls[0][1].description;
    expect(description).toContain(expectTotal);
    expect(description).not.toContain(rejectTotal);
    expect(result.newTotal).toBe(expectedNewTotal);
  });

  it('refuses with zero writes on a dice-less popup — no roll (Relentless latch untouched), no spend, no log, null result', async () => {
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie, expendSuperiorityDie } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    const { setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Pushing Attack' }]);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handleSuperiorityManeuver({
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        setPopupHtml: vi.fn(),
        popupHtml: { name: 'Athletics Check' },
        maneuverName: 'Pushing Attack',
      });

      // The PP102/#33b refusal ending: null IS the lane's refusal signal —
      // nothing fabricated reaches the popup, the ledger, or the spend.
      expect(result).toBeNull();
      expect(checkSuperiorityDice).not.toHaveBeenCalled();
      expect(rollManeuverDie).not.toHaveBeenCalled();
      expect(expendSuperiorityDie).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      const { addEntry } = await import('../../services/ui/logService.js');
      expect(addEntry).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
    } finally {
      consoleError.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — handlePsiBolsteredKnack
// ---------------------------------------------------------------------------

describe('handlePsiBolsteredKnack', () => {
  const soulknifeStats = {
    ...mockPlayerStats,
    level: 14,
    class: { name: 'Rogue', major: { name: 'Soulknife' }, subclass: { name: 'Soulknife' }, class_levels: {} },
    skillProficiencies: ['Athletics'],
    toolProficiencies: ["Thieves' Tools"],
  };
  const failedSkillPopup = { name: 'Athletics', rollType: 'skill', rolls: [5], bonus: 3 };
  const ineligiblePopupDescription = '<b>Psi-Bolstered Knack</b><br/>Psi-Bolstered Knack only applies when you fail a proficient skill or tool check.';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('decrements psionicEnergy when success is true and energy > 0', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(3);

    await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml: failedSkillPopup,
        dieValue: 5,
        dieSize: 8,
        success: true
      });

    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'psionicEnergy', 2, mockCampaignName);
    const { addEntry } = await import('../../services/ui/logService.js');
    // #1348: energy>0 success keeps the 'expended' wording intact.
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Psi-Bolstered Knack',
      description: '<b>Psi-Bolstered Knack</b><br/>Rolled d8 for 5.<br/>Athletics: 8 → <b>13</b> (+5) — Succeeded, energy expended',
      timestamp: expect.any(Number),
    });
  });

  it('does not expend energy when success is false', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(3);

    await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml: failedSkillPopup,
        dieValue: 5,
        dieSize: 8,
        success: false
      });

    expect(setRuntimeValue).not.toHaveBeenCalled();
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry.mock.calls[0][1].description).toBe(
      '<b>Psi-Bolstered Knack</b><br/>Rolled d8 for 5.<br/>Athletics: 8 → <b>13</b> (+5) — Still failed, energy not expended'
    );
  });

  it('does not decrement at zero energy and logs honest zero-energy wording (fix#537: never claims expenditure that did not happen)', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(0);

    await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml: failedSkillPopup,
        dieValue: 5,
        dieSize: 8,
        success: true
      });

    expect(setRuntimeValue).not.toHaveBeenCalled();
    const { addEntry } = await import('../../services/ui/logService.js');
    const desc = addEntry.mock.calls[0][1].description;
    expect(desc).toBe(
      '<b>Psi-Bolstered Knack</b><br/>Rolled d8 for 5.<br/>Athletics: 8 → <b>13</b> (+5) — Succeeded, no Psionic Energy remaining to expend'
    );
    expect(desc).not.toContain('expended');
  });

  // S279 census pin (the A3 canonical resolver shape — the hitResolution
  // Homing Strikes twin): an ABSENT bucket is the legitimate unseeded state
  // (#1317 mid-session add), so the spend defaults to the book-granted pool —
  // never the `?? 0` floor that turned a mid-session Soulknife's success into
  // a free, unexpended roll with false "no Psionic Energy remaining" copy.
  it('spends from the book-granted pool when the bucket is ABSENT (S279 mid-session-add face)', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(null);

    await handlePsiBolsteredKnack({
        playerStats: { ...soulknifeStats, _trackedResources: { psionicEnergy: { current: 4, max: 4 } } },
        campaignName: mockCampaignName,
        popupHtml: failedSkillPopup,
        dieValue: 5,
        dieSize: 8,
        success: true
      });

    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'psionicEnergy', 3, mockCampaignName);
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry.mock.calls[0][1].description).toBe(
      '<b>Psi-Bolstered Knack</b><br/>Rolled d8 for 5.<br/>Athletics: 8 → <b>13</b> (+5) — Succeeded, energy expended'
    );
  });

  it('allows a proficient tool check and spends on success', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(4);

    await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml: { name: "Thieves' Tools", rollType: 'check', rolls: [2], bonus: 5 },
        dieValue: 6,
        dieSize: 10,
        success: true
      });

    expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'psionicEnergy', 3, mockCampaignName);
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry.mock.calls[0][1].description).toBe(
      "<b>Psi-Bolstered Knack</b><br/>Rolled d10 for 6.<br/>Thieves' Tools: 7 → <b>13</b> (+6) — Succeeded, energy expended"
    );
  });

  it.each([
    { label: 'a non-proficient skill check', popupName: 'Arcana', popupHtml: { name: 'Arcana', rollType: 'skill', rolls: [3], bonus: 0 } },
    { label: 'a raw ability check', popupName: 'Intelligence', popupHtml: { name: 'Intelligence', rollType: 'check', rolls: [8], bonus: -1 } },
  ])('refuses $label without spending energy', async ({ popupName, popupHtml }) => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(5);
    const setPopupHtml = vi.fn();

    await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml,
        dieValue: 4,
        dieSize: 10,
        success: false,
        setPopupHtml
      });

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Psi-Bolstered Knack',
      description: ineligiblePopupDescription,
    });
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, {
      type: 'ability_use',
      characterName: 'Test Character',
      abilityName: 'Psi-Bolstered Knack',
      description: `Test Character attempted Psi-Bolstered Knack on ${popupName} — refused: Psi-Bolstered Knack only applies when you fail a proficient skill or tool check.`,
      timestamp: expect.any(Number),
    });
  });

  it('refuses when the popup records an explicit success', async () => {
    const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    getRuntimeValue.mockReturnValue(5);
    const setPopupHtml = vi.fn();

    await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml: { name: 'Athletics', rollType: 'skill', rolls: [15], bonus: 3, success: true },
        dieValue: 4,
        dieSize: 10,
        success: true,
        setPopupHtml
      });

    // Proficient skill + success:true → the success leg of the eligibility
    // gate (handlers.js:604), distinct from the proficiency leg above.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Psi-Bolstered Knack',
      description: ineligiblePopupDescription,
    });
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry.mock.calls[0][1].description).toBe(
      'Test Character attempted Psi-Bolstered Knack on Athletics — refused: Psi-Bolstered Knack only applies when you fail a proficient skill or tool check.'
    );
  });

  // B6-8 (#791/Q12 template): the ROLL leg — the popup dispatches with no die
  // value and the executor rolls the canonical psionic_energy_die, returning
  // the honest roll (zero spend, zero log — the outcome is undetermined until
  // the GM declares). The shared soulknifeStats fixture carries `class_levels:
  // {}` (a resolver-hostile quirk the declare-leg tests never touch — they
  // pass dieValue and never reach the resolver), so the roll leg gives it a
  // real class-level entry and the canonical resolver runs for real; Math.random
  // is pinned (d10 × 0.5 → 6).
  it('stage 1 (no die value) rolls the canonical psionic energy die and returns the honest roll — zero spend, zero log', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const result = await handlePsiBolsteredKnack({
        playerStats: {
          ...soulknifeStats,
          class: { ...soulknifeStats.class, class_levels: [{ level: 14, energy: { energy_die_type: 10 } }] },
        },
        campaignName: mockCampaignName,
        popupHtml: failedSkillPopup,
      });

      // d10 × 0.5 → 6; Athletics 5 + 3 = 8 base → 8 + 6 = 14.
      expect(result).toEqual({ dieValue: 6, dieSize: 10, newTotal: 14 });
      const { setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      const { addEntry } = await import('../../services/ui/logService.js');
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('stage 1 refuses an ineligible check BEFORE rolling — refusal logged, nothing returned', async () => {
    const setPopupHtml = vi.fn();
    const result = await handlePsiBolsteredKnack({
      playerStats: soulknifeStats,
      campaignName: mockCampaignName,
      popupHtml: { name: 'Arcana', rollType: 'skill', rolls: [3], bonus: 0 },
      setPopupHtml,
    });

    expect(result).toBeUndefined();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Psi-Bolstered Knack',
      description: ineligiblePopupDescription,
    });
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry.mock.calls[0][1].description).toBe(
      'Test Character attempted Psi-Bolstered Knack on Arcana — refused: Psi-Bolstered Knack only applies when you fail a proficient skill or tool check.'
    );
  });

  // B6-7 (#827 template): the base-total read (psiKnackBaseTotal — the ONE
  // shared helper covering both legs) is the MODE-SELECTED face; a dice-less
  // popup never fabricates a 0 base.
  describe('B6-7 mode-selected base', () => {
    it('the declare leg reads the MODE-SELECTED base — advantage [3, 15] logs 18 → 23, never the discarded 3 → 6 → 11', async () => {
      const { getRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
      getRuntimeValue.mockReturnValue(3);

      await handlePsiBolsteredKnack({
        playerStats: soulknifeStats,
        campaignName: mockCampaignName,
        popupHtml: { name: 'Athletics', rollType: 'skill', rolls: [3, 15], bonus: 3, forcedMode: 'advantage' },
        dieValue: 5,
        dieSize: 8,
        success: true,
      });

      const { addEntry } = await import('../../services/ui/logService.js');
      const description = addEntry.mock.calls[0][1].description;
      expect(description).toContain('Athletics: 18 → <b>23</b> (+5)');
      expect(description).not.toContain('6 → <b>11</b>');
    });

    it('stage 1 refuses on a dice-less popup BEFORE rolling — Math.random never called, nothing returned, nothing spent', async () => {
      const { setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handlePsiBolsteredKnack({
          playerStats: {
            ...soulknifeStats,
            class: { ...soulknifeStats.class, class_levels: [{ level: 14, energy: { energy_die_type: 10 } }] },
          },
          campaignName: mockCampaignName,
          popupHtml: { name: 'Athletics', rollType: 'skill', rolls: [] },
        });

        // The falsy return is the lane's refusal contract (B6-8): no row,
        // nothing expended, offer stays — and the canonical roll never ran.
        expect(result).toBeUndefined();
        expect(randomSpy).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        const { addEntry } = await import('../../services/ui/logService.js');
        expect(addEntry).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
      } finally {
        randomSpy.mockRestore();
        consoleError.mockRestore();
      }
    });

    it('the declare leg omits the total clause on a dice-less popup (unreachable in production — stage 1 refuses first) — the rolled die + outcome stand', async () => {
      const { getRuntimeValue, setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
      getRuntimeValue.mockReturnValue(3);
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await handlePsiBolsteredKnack({
          playerStats: soulknifeStats,
          campaignName: mockCampaignName,
          popupHtml: { name: 'Athletics', rollType: 'skill', rolls: [] },
          dieValue: 5,
          dieSize: 8,
          success: true,
        });

        // The GM-declared spend stands independent of the popup dice.
        expect(setRuntimeValue).toHaveBeenCalledWith('Test Character', 'psionicEnergy', 2, mockCampaignName);
        const { addEntry } = await import('../../services/ui/logService.js');
        expect(addEntry.mock.calls[0][1].description).toBe(
          '<b>Psi-Bolstered Knack</b><br/>Rolled d8 for 5.<br/>Athletics — Succeeded, energy expended'
        );
        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
      } finally {
        consoleError.mockRestore();
      }
    });
  });
});
