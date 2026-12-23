// @maintained-by-ai 2026-10-17
// CharSheet sheet-side feature-rider wiring lane: spend flags, resource
// decrements, log shapes, and tracker updates produced by CharSheet.handlers
// invocations.
//
// Trimmed 2026-10-16 (20 → 13 tests). Lane ownership after the trim:
//   - handleReroll Indomitable consumption, level tiers, and Fanatical
//     Focus / Disciplined Survivor log names → CharSheet.handlers.indomitable.test.jsx
//     (only the raging-lane fanaticalFocusUsed store write stays here).
//   - Puncture, Savage Attacker choice math, Tactical Mind refusal tiers,
//     Psi-Bolstered Knack eligibility → CharSheet.handlers4.test.jsx (its
//     versions assert the same paths with stricter popup/damage shape).
//   - BI feature injection (UI) → CharSheet.bardicInspiration.test.jsx.
// Consolidated here: the five Bardic-Inspiration spend tests fold into one
// it.each exact-shape matrix (numeric args, string args, missing checkName —
// same execution path) plus the abort-without-spend guard.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY,
  boonOfCombatProwessLocked,
} from '../../services/rules/features/boonOfCombatProwess.js';
import {
  handleReroll,
  handleStrokeOfLuck,
  handleBardicInspiration,
  handleBiDefenseCombatSummary,
  handleBardicInspirationOffense,
  handleEmpoweredSpell,
  handleDarkOnesLuck,
  handleSuperiorityManeuver,
} from './CharSheet.handlers';

import {
  createMockStore,
  createMockPlayerStats,
} from './CharSheet.test-utils';

// ---------------------------------------------------------------------------
// Mocks — services
// ---------------------------------------------------------------------------

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn().mockResolvedValue({ creatures: [] }),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  // fixpass#630: async shape — the engine is async (applyDamage.js:1286).
  applyDamageToTarget: vi.fn().mockResolvedValue({ damageApplied: true }),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
  executeEmpoweredReroll: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getManeuversForRules: vi.fn().mockResolvedValue([]),
}));

// Q12 manual-popup parity: the executor routes its die machinery through the
// canonical utils via a DYNAMIC import inside handleSuperiorityManeuver (the
// #788 graph-drag precedent). Mocked here so the lane pins the DELEGATION
// (gate → roll → expend), not the canonical internals (pinned in
// combatSuperiorityUtils.test.js). buildNoDiceRemainingPopup mirrors the
// canonical refusal shape — the lane asserts the pass-through, the copy itself
// is pinned on the utils side.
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

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    getProperty: vi.fn().mockResolvedValue(null),
    setProperty: vi.fn().mockResolvedValue(undefined),
  },
}));

// ---------------------------------------------------------------------------
// Mocks — hooks
// ---------------------------------------------------------------------------

const mockStore = createMockStore();

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop, _camp) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn((_key, _prop, _val, _camp) => mockStore.set(`${_key}:${_prop}`, _val)),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const createPlayerStats = (overrides = {}) => createMockPlayerStats({ name: 'Test Character', ...overrides });

const campaignName = 'test-campaign';

// ---------------------------------------------------------------------------
// Tests — handleReroll (Fanatical Focus lane only; Indomitable consumption
// and Disciplined Survivor focus spend live in CharSheet.handlers.indomitable.test.jsx)
// ---------------------------------------------------------------------------

describe('handleReroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('raging reroll consumes Fanatical Focus without collateral writes to focusPoints or indomitableUses', () => {
    handleReroll(createPlayerStats(), campaignName, { autoRerollCondition: 'raging' });

    expect(mockStore.get('Test Character:fanaticalFocusUsed')).toBe(true);
    expect(mockStore.get('Test Character:focusPoints')).toBeUndefined();
    expect(mockStore.get('Test Character:indomitableUses')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Tests — handleStrokeOfLuck
// ---------------------------------------------------------------------------

describe('handleStrokeOfLuck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('CLA-339: stroke of luck use stamps strokeOfLuckUsed only, no boon round-latch collateral, and logs ability_use', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const stats = createPlayerStats();

    handleStrokeOfLuck(stats, campaignName, { name: 'Shortsword', rolls: [6], bonus: 8, hit: false }, 'strokeOfLuck');

    expect(mockStore.get('Test Character:strokeOfLuckUsed')).toBe(true);
    expect(mockStore.get(`Test Character:${BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY}`)).toBeUndefined();
    expect(addEntry).toHaveBeenCalled();
    const entry = addEntry.mock.calls.at(-1)[1];
    expect(entry.type).toBe('ability_use');
    expect(entry.abilityName).toBe('Stroke of Luck');
    expect(entry.description).toContain('d20 6 → 20');
    expect(entry.description).toContain('total 14 → 28');
  });

  it('FT-007: boon of combat prowess use latches the current round (locked until it advances), never strokeOfLuckUsed, and logs the conversion', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const stats = createPlayerStats();

    await handleStrokeOfLuck(stats, campaignName, { name: 'Shortsword', rolls: [4], bonus: 8, hit: false, targetName: 'Knight 1' }, 'boonOfCombatProwess');

    // getCurrentCombatRound is mocked to round 1 — the latch must stamp exactly that
    // round (W11(a) canonical { round, activeCreature } record), and the real lock
    // helper must consult it to refuse a second spend this round.
    expect(mockStore.get(`Test Character:${BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY}`)).toEqual({ round: 1, activeCreature: 'Test Character' });
    expect(boonOfCombatProwessLocked('Test Character', campaignName)).toBe(true);
    expect(mockStore.get('Test Character:strokeOfLuckUsed')).toBeUndefined();
    expect(addEntry).toHaveBeenCalled();
    const entry = addEntry.mock.calls.at(-1)[1];
    expect(entry.type).toBe('ability_use');
    expect(entry.abilityName).toBe('Boon of Combat Prowess');
    expect(entry.description).toContain('vs Knight 1');
    expect(entry.description).toContain('Miss converted to Hit');
  });
});

// ---------------------------------------------------------------------------
// Tests — handleBardicInspiration
// ---------------------------------------------------------------------------

describe('handleBardicInspiration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it.each([
    {
      label: 'numeric popup args',
      popupHtml: { name: 'Insight', rolls: [10], bonus: 9, modifier: 0 },
      dieValue: 2,
      dieSize: 12,
      expectedDescription: 'Test Character used Bardic Inspiration (1d12): +21 to Insight (d20 10 + 9 = 19 → 21). Inspiration granted by Bard.',
    },
    {
      label: 'missing popupHtml.name defaults to "Ability Check"',
      popupHtml: { rolls: [10], bonus: 9, modifier: 0 },
      dieValue: 2,
      dieSize: 12,
      expectedDescription: 'Test Character used Bardic Inspiration (1d12): +21 to Ability Check (d20 10 + 9 = 19 → 21). Inspiration granted by Bard.',
    },
  ])('spends the BI die with the exact log shape — $label', async ({ popupHtml, dieValue, dieSize, expectedDescription }) => {
    const { addEntry } = await import('../../services/ui/logService.js');
    mockStore.set('Test Character:bardicInspirationDie', '12');
    mockStore.set('Test Character:bardicInspirationGrantedBy', 'Bard');

    await handleBardicInspiration(createPlayerStats(), campaignName, popupHtml, dieValue, dieSize);

    const entry = addEntry.mock.calls[0][1];
    expect(entry.type).toBe('ability_use');
    expect(entry.abilityName).toBe('Bardic Inspiration');
    expect(entry.description).toBe(expectedDescription);
    expect(entry.dieValue).toBe(2);
    expect(typeof entry.dieValue).toBe('number');
    expect(entry.dieSize).toBe('d12');
    // The spend clears the grant so the offer cannot be reused.
    expect(mockStore.get('Test Character:bardicInspirationDie')).toBe(null);
    expect(mockStore.get('Test Character:bardicInspirationGrantedBy')).toBe(null);
  });

  it('aborts without logging or clearing the grant when the popup passes no rolled die value', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    mockStore.set('Test Character:bardicInspirationDie', '12');

    await handleBardicInspiration(createPlayerStats(), campaignName, { name: 'Insight', rolls: [10], bonus: 9 });

    expect(addEntry).not.toHaveBeenCalled();
    expect(mockStore.get('Test Character:bardicInspirationDie')).toBe('12');
  });

  // B6-7 honest-pin FLIP (strongest form): the string-die popup used to sum
  // numerically ('10' + '9' = 19, the anti-'1912' fix). Under the #827
  // template the strict RAW finiteness gate REFUSES string dice instead —
  // computeFinalRoll passes raw values through, so a laundered '10' would
  // concatenate ('10' + 9 = '109'). The never-concatenate guarantee is now
  // structural (refusal, not laundering): the dice-less honest-omission face
  // logs the validated die fact without the check-total arithmetic.
  it('a string-die popup omits the arithmetic — the strict raw gate refuses to launder (never concatenate)', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockStore.set('Test Character:bardicInspirationDie', '12');
    mockStore.set('Test Character:bardicInspirationGrantedBy', 'Bard');
    try {
      await handleBardicInspiration(createPlayerStats(), campaignName, { name: 'Insight', rolls: ['10'], bonus: '9', modifier: '0' }, '2', '12');

      const entry = addEntry.mock.calls[0][1];
      expect(entry.description).toBe('Test Character used Bardic Inspiration (1d12, rolled 2) on Insight. Inspiration granted by Bard.');
      expect(entry.description).not.toContain('d20');
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
      // The action stands — the grant clears exactly as on the honest face.
      expect(mockStore.get('Test Character:bardicInspirationDie')).toBe(null);
      expect(mockStore.get('Test Character:bardicInspirationGrantedBy')).toBe(null);
    } finally {
      consoleError.mockRestore();
    }
  });

  // B6-7 (#827 template): the log's d20 is the MODE-SELECTED die — under
  // advantage/disadvantage the producer stamps BOTH raw dice and rolls[0] can
  // be the discarded one.
  it.each([
    {
      label: "advantage logs the HIGHER die when rolls[0] is the discarded lower die",
      popupHtml: { name: 'Insight', rolls: [4, 16], bonus: 9, modifier: 0, forcedMode: 'advantage' },
      expectedDescription: 'Test Character used Bardic Inspiration (1d12): +27 to Insight (d20 16 + 9 = 25 → 27). Inspiration granted by Bard.',
    },
    {
      label: "disadvantage logs the LOWER die when rolls[0] is the discarded higher die",
      popupHtml: { name: 'Insight', rolls: [16, 4], bonus: 9, modifier: 0, forcedMode: 'disadvantage' },
      expectedDescription: 'Test Character used Bardic Inspiration (1d12): +15 to Insight (d20 4 + 9 = 13 → 15). Inspiration granted by Bard.',
    },
  ])('B6-7 mode-selected check die — $label', async ({ popupHtml, expectedDescription }) => {
    const { addEntry } = await import('../../services/ui/logService.js');
    mockStore.set('Test Character:bardicInspirationDie', '12');
    mockStore.set('Test Character:bardicInspirationGrantedBy', 'Bard');

    await handleBardicInspiration(createPlayerStats(), campaignName, popupHtml, 2, 12);

    const entry = addEntry.mock.calls[0][1];
    expect(entry.description).toBe(expectedDescription);
  });

  it('B6-7: a dice-less popup omits the check arithmetic (never a fabricated "(0 + 9 = 9)") — the grant still clears', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockStore.set('Test Character:bardicInspirationDie', '12');
    mockStore.set('Test Character:bardicInspirationGrantedBy', 'Bard');
    try {
      await handleBardicInspiration(createPlayerStats(), campaignName, { name: 'Insight', rolls: [], bonus: 9 }, 2, 12);

      const entry = addEntry.mock.calls[0][1];
      expect(entry.description).toBe('Test Character used Bardic Inspiration (1d12, rolled 2) on Insight. Inspiration granted by Bard.');
      expect(entry.description).not.toContain('(0');
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
      expect(mockStore.get('Test Character:bardicInspirationDie')).toBe(null);
      expect(mockStore.get('Test Character:bardicInspirationGrantedBy')).toBe(null);
    } finally {
      consoleError.mockRestore();
    }
  });

  // B5-13 no-fallback law (the CharSheet.handlers sibling of the DRL :93
  // guard): the `|| 6` die-fabrication is GONE — a d6 default is not
  // rule-defined. Validate-first: loud refusal, zero writes, grant stays armed.
  // Exact two-argument pin (the fleet idiom — the DOL NaN-gate pin at
  // handlers4 asserts the same way): the message names the defect, the detail
  // object names both operands as resolved.
  it.each([
    { label: 'missing everywhere', dieSize: undefined, stored: null, expectedBiDieSize: 0 },
    { label: 'corrupt (non-numeric string)', dieSize: 'd8', stored: 'abc', expectedBiDieSize: NaN },
    { label: 'zero', dieSize: 0, stored: 0, expectedBiDieSize: 0 },
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a FRACTIONAL
    // die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes isFinite (the
    // finite-and-positive contract admitted it before).
    { label: 'a FRACTIONAL 1.5', dieSize: 1.5, stored: 1.5, expectedBiDieSize: 1.5 },
  ])('B5-13: refuses loudly with zero writes when the BI die size is $label — the || 6 fabrication is gone', async ({ dieSize, stored, expectedBiDieSize }) => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockStore.set('Test Character:bardicInspirationDie', stored);
    try {
      await handleBardicInspiration(createPlayerStats(), campaignName, { name: 'Insight', rolls: [10], bonus: 9, modifier: 0 }, 2, dieSize);

      expect(consoleError).toHaveBeenCalledWith(
        '[CharSheet] handleBardicInspiration: no valid BI die size (call arg or stored grant) — refusing to fabricate a die:',
        { dieSize, biDieSize: expectedBiDieSize },
      );
      expect(addEntry).not.toHaveBeenCalled();
      // Zero writes — the grant stays armed (nothing cleared, nothing spent).
      expect(mockStore.get('Test Character:bardicInspirationDie')).toBe(stored);
    } finally {
      consoleError.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — handleBiDefenseCombatSummary
// ---------------------------------------------------------------------------

describe('handleBiDefenseCombatSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('rewrites lastAttack with the defense uplift and persists the summary; with no lastAttack it changes nothing', async () => {
    const { loadCombatSummary } = await import('../../services/encounters/combatData.js');
    const storage = await import('../../services/ui/storage.js');
    const cs = { creatures: [] };
    loadCombatSummary.mockResolvedValue(cs);
    mockStore.set('campaign:lastAttack', { hit: true, targetName: 'Enemy' });

    await handleBiDefenseCombatSummary(createPlayerStats(), campaignName, { dieValue: 4, newAc: 18, willMiss: true });

    const lastAttack = mockStore.get('campaign:lastAttack');
    expect(lastAttack.effectiveAc).toBe(18);
    expect(lastAttack.bardicInspirationDefense).toEqual({ used: true, biRoll: 4, newEffectiveAc: 18 });
    expect(lastAttack.hit).toBe(false);
    expect(lastAttack.isAutoMiss).toBe(true);
    expect(storage.default.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);

    // No recorded last attack → nothing to uplift, nothing persisted.
    storage.default.set.mockClear();
    mockStore.set('campaign:lastAttack', null);
    await handleBiDefenseCombatSummary(createPlayerStats(), campaignName, { dieValue: 4, newAc: 18, willMiss: true });
    expect(storage.default.set).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Tests — handleBardicInspirationOffense
// ---------------------------------------------------------------------------

describe('handleBardicInspirationOffense', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('applies the rolled bonus damage to lastAttack\'s target, decrements uses, clears the grant, and logs', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const storage = await import('../../services/ui/storage.js');
    mockStore.set('campaign:lastAttack', { targetName: 'Goblin', damageType: 'Slashing' });
    mockStore.set('Test Character:bardicInspirationUses', { current: 3 });

    await handleBardicInspirationOffense(createPlayerStats(), campaignName, [], 4, 'd6');

    expect(applyDamageToTarget).toHaveBeenCalledWith(
      expect.anything(), 'Goblin', 4, ['Slashing'],
      { campaignName, characters: [], ignoreResistance: false, attackerName: 'Test Character' },
    );
    expect(storage.default.set).toHaveBeenCalledWith('combatSummary', expect.anything(), campaignName);
    expect(mockStore.get('Test Character:bardicInspirationUses')).toBe(2);
    expect(mockStore.get('Test Character:bardicInspirationDie')).toBe(null);
    expect(mockStore.get('Test Character:bardicInspirationCombatOptions')).toBe(null);
    const entry = addEntry.mock.calls[0][1];
    expect(entry.abilityName).toBe('Combat Inspiration - Offense');
    expect(entry.biDieRoll).toBe(4);
  });

  // fixpass#630 (census :1163 regression): the awaited engine result gates the
  // combatSummary persist. Under the un-awaited shape the gate saw a truthy
  // Promise and persisted even on refusal — the null leg below is the mutant
  // discriminator (no-await ⇒ the persist fires ⇒ the pin fails).
  it('skips the combatSummary persist when the damage application is refused (null)', async () => {
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const storage = await import('../../services/ui/storage.js');
    mockStore.set('campaign:lastAttack', { targetName: 'Goblin', damageType: 'Slashing' });
    mockStore.set('Test Character:bardicInspirationUses', { current: 3 });

    applyDamageToTarget.mockResolvedValueOnce(null);

    await handleBardicInspirationOffense(createPlayerStats(), campaignName, [], 4, 'd6');

    expect(applyDamageToTarget).toHaveBeenCalled();
    expect(storage.default.set).not.toHaveBeenCalledWith('combatSummary', expect.anything(), campaignName);
  });

  // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #3
  // sibling face): a lastAttack record with a target but NO damageType is a
  // corrupt/honest-null record the retired `|| 'Bludgeoning'` face laundered
  // into a resistance-reprofiled damage application. Validate-first LOUD
  // refusal — ZERO writes: die unspent, grant armed, no damage, no persist.
  it('Class A #1055: lastAttack with a target but no damageType refuses — no damage applied, die unspent, grant intact (never fabricated Bludgeoning)', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const { applyDamageToTarget } = await import('../../services/rules/combat/applyDamage.js');
    const storage = await import('../../services/ui/storage.js');
    mockStore.set('campaign:lastAttack', { targetName: 'Goblin' }); // damageType face absent
    mockStore.set('Test Character:bardicInspirationUses', { current: 3 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await handleBardicInspirationOffense(createPlayerStats(), campaignName, [], 4, 'd6');

      expect(errSpy).toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(storage.default.set).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      // ZERO writes: the uses bucket is untouched and the grant keys stay
      // un-cleared (the decrement and the clearing writes never run).
      expect(mockStore.get('Test Character:bardicInspirationUses')).toEqual({ current: 3 });
      expect(mockStore.get('Test Character:bardicInspirationDie')).toBeUndefined();
      expect(mockStore.get('Test Character:bardicInspirationGrantedBy')).toBeUndefined();
    } finally {
      errSpy.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — handleEmpoweredSpell
// ---------------------------------------------------------------------------

describe('handleEmpoweredSpell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('unwraps executeEmpoweredReroll\'s popup result, forwarding the Cha mod, and returns null when there is no result', async () => {
    const { executeEmpoweredReroll } = await import('../../services/rules/spells/empoweredSpellService.js');
    executeEmpoweredReroll.mockResolvedValue({ popupState: { result: { rerolledValue: 18 } } });

    const stats = createPlayerStats();
    const result = await handleEmpoweredSpell(stats, campaignName, [], { empoweredSpellChaMod: 3 }, {});

    expect(executeEmpoweredReroll).toHaveBeenCalledWith(expect.objectContaining({
      campaignName,
      playerStats: stats,
      chaMod: 3,
    }));
    expect(result).toEqual({ rerolledValue: 18 });

    executeEmpoweredReroll.mockResolvedValueOnce(null);
    await expect(handleEmpoweredSpell(stats, campaignName, [], { empoweredSpellChaMod: 3 }, {})).resolves.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — handleSuperiorityManeuver
// ---------------------------------------------------------------------------

describe('handleSuperiorityManeuver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('routes through the canonical die lane — checkSuperiorityDice gate, rollManeuverDie roll, expendSuperiorityDie spend — logs the canonical dice row, and shows the adjusted-total popup', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const { setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie, expendSuperiorityDie } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Tripping Attack' }]);
    checkSuperiorityDice.mockReturnValue({ superiorityDice: 3, hasDiceRemaining: true });
    rollManeuverDie.mockReturnValue({ dieValue: 8, dieDescription: 'Rolled d8 for 8.', expendedDie: true, superiorityDieSize: 8 });

    const stats = createPlayerStats({ rules: '2024' });
    const setPopupHtml = vi.fn();
    const result = await handleSuperiorityManeuver({
      playerStats: stats,
      campaignName,
      setPopupHtml,
      popupHtml: { name: 'Athletics Check', rolls: [15], bonus: 3 },
      maneuverName: 'Tripping Attack',
    });

    // Q12: canonical delegation — the executor never decrements the pool itself
    // (the direct-decrement face is retired; expendSuperiorityDie owns the write).
    expect(checkSuperiorityDice).toHaveBeenCalledWith(stats, campaignName);
    expect(rollManeuverDie).toHaveBeenCalledWith({ name: 'Tripping Attack' }, stats, campaignName);
    expect(expendSuperiorityDie).toHaveBeenCalledWith(stats, campaignName, true, 3);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(mockStore.get('Test Character:superiorityDice')).toBeUndefined();

    // The dice-log row lands like the automated lane's: the canonical
    // dieDescription inside the ability_use description.
    const entry = addEntry.mock.calls[0][1];
    expect(entry.abilityName).toBe('Tripping Attack');
    expect(entry.description).toContain('Rolled d8 for 8.');
    expect(entry.description).toContain('18 → 26');

    // The honest roll returns so the popup lane's result row lands from it.
    expect(result).toEqual({ maneuverName: 'Tripping Attack', dieValue: 8, superiorityDieSize: 8, newTotal: 26 });
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'automation_info',
      name: 'Tripping Attack',
    }));
  });

  it('CLA-286 Relentless: the canonical roll returns expendedDie=false and the executor passes the flag through — the spend gate decides, the pool is untouched', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie, expendSuperiorityDie } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Commanding Presence' }]);
    checkSuperiorityDice.mockReturnValue({ superiorityDice: 0, hasDiceRemaining: true });
    rollManeuverDie.mockReturnValue({ dieValue: 8, dieDescription: 'Rolled d8 for 8 (Relentless).', expendedDie: false, superiorityDieSize: 8 });

    await handleSuperiorityManeuver({
      playerStats: createPlayerStats({ rules: '2024' }),
      campaignName,
      setPopupHtml: vi.fn(),
      popupHtml: { name: 'Athletics Check', rolls: [15], bonus: 3 },
      maneuverName: 'Commanding Presence',
    });

    expect(expendSuperiorityDie).toHaveBeenCalledWith(expect.anything(), campaignName, false, 0);
    const entry = addEntry.mock.calls[0][1];
    expect(entry.description).toContain('Rolled d8 for 8 (Relentless).');
  });

  it('refuses with the canonical no-dice face when checkSuperiorityDice reports no dice — no roll, no spend, W13=A refusal row, null result (maneuver stays offered)', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const { setRuntimeValue } = await import('../../hooks/runtime/useRuntimeState.js');
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie, expendSuperiorityDie, buildNoDiceRemainingPopup } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    getManeuversForRules.mockResolvedValue([{ name: 'Pushing Attack' }]);
    checkSuperiorityDice.mockReturnValue({ superiorityDice: 0, hasDiceRemaining: false });

    const setPopupHtml = vi.fn();
    const result = await handleSuperiorityManeuver({
      playerStats: createPlayerStats({ rules: '2024' }),
      campaignName,
      setPopupHtml,
      popupHtml: { name: 'Athletics Check', rolls: [15], bonus: 3 },
      maneuverName: 'Pushing Attack',
    });

    expect(buildNoDiceRemainingPopup).toHaveBeenCalledWith('Pushing Attack');
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Pushing Attack',
      description: 'Pushing Attack: No Superiority Dice remaining. Recharges on a Short or Long Rest.',
    });
    expect(rollManeuverDie).not.toHaveBeenCalled();
    expect(expendSuperiorityDie).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // S262 (refusal-row family closure): the genuine dice-exhaustion gate now
    // carries the fleet W13=A row (token 'no_dice_remaining' REUSED) before the
    // popup. Flip the old not-called pin to the exact row; the null return still
    // keeps the maneuver offered.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'automation',
      automationType: 'pushing_attack_refused',
      reason: 'no_dice_remaining',
      characterName: 'Test Character',
      abilityName: 'Pushing Attack',
      description: 'Pushing Attack refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
      timestamp: expect.any(Number),
    });
    expect(result).toBeNull();
  });

  it('on an initiative roll, rewrites the tracker initiative, persists the summary, and broadcasts initiative-rolled', async () => {
    const { loadCombatSummary } = await import('../../services/encounters/combatData.js');
    const storage = await import('../../services/ui/storage.js');
    const { getManeuversForRules } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');
    const { checkSuperiorityDice, rollManeuverDie } = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js');
    const cs = { creatures: [{ type: 'player', name: 'Test Character', initiative: '10' }] };
    loadCombatSummary.mockResolvedValue(cs);
    getManeuversForRules.mockResolvedValue([{ name: 'Tripping Attack' }]);
    checkSuperiorityDice.mockReturnValue({ superiorityDice: 3, hasDiceRemaining: true });
    rollManeuverDie.mockReturnValue({ dieValue: 8, dieDescription: 'Rolled d8 for 8.', expendedDie: true, superiorityDieSize: 8 });

    const initiativeEvent = vi.fn();
    window.addEventListener('initiative-rolled', initiativeEvent);
    try {
      await handleSuperiorityManeuver({
        playerStats: createPlayerStats({ rules: '2024' }),
        campaignName,
        setPopupHtml: vi.fn(),
        popupHtml: { name: 'Initiative', rolls: [15], bonus: 3 },
        maneuverName: 'Tripping Attack',
      });
    } finally {
      window.removeEventListener('initiative-rolled', initiativeEvent);
    }

    expect(cs.creatures.find((c) => c.name === 'Test Character').initiative).toBe('26');
    expect(storage.default.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
    expect(initiativeEvent).toHaveBeenCalledWith(expect.objectContaining({
      detail: { characterName: 'Test Character', roll: 26 },
    }));
  });
});

// ---------------------------------------------------------------------------
// Tests — handleDarkOnesLuck
// ---------------------------------------------------------------------------

describe('handleDarkOnesLuck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('spends one use and logs the d10 boost with uses remaining against the 2024 Cha-derived max', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    mockStore.set('Test Character:darkOnesLuckUses', 3);

    const stats = createPlayerStats({ rules: '2024', abilities: [{ name: 'Charisma', bonus: 3 }] });
    await handleDarkOnesLuck(stats, campaignName, { name: 'Persuasion Check', rolls: [12], bonus: 3, darkOnesLuckValue: 7 });

    expect(mockStore.get('Test Character:darkOnesLuckUses')).toBe(2);
    const entry = addEntry.mock.calls[0][1];
    expect(entry.abilityName).toBe("Dark One's Own Luck");
    expect(entry.description).toContain('+1d10(7)');
    expect(entry.description).toContain('d20 12 + 3 = 15 → 22');
    expect(entry.description).toContain('Uses remaining: 2/3');
  });

  // fix#346 ruleset-split (Q14 convergence): the 5e row carries NO CHA pool —
  // an absent bucket defaults to the rules-true seed of 1, and the log
  // denominator is 1 even though the character's CHA is +3.
  it('defaults the 5e seed to 1 (no CHA pool) and logs the denominator against it', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');

    const stats = createPlayerStats({ abilities: [{ name: 'Charisma', bonus: 3 }] });
    await handleDarkOnesLuck(stats, campaignName, { name: 'Persuasion Check', rolls: [12], bonus: 3, darkOnesLuckValue: 7 });

    expect(mockStore.get('Test Character:darkOnesLuckUses')).toBe(0);
    const entry = addEntry.mock.calls[0][1];
    expect(entry.description).toContain('Uses remaining: 0/1');
  });

  // B6-7 (#827 template): the log's d20 is the MODE-SELECTED die — under
  // advantage/disadvantage the producer stamps BOTH raw dice and rolls[0] can
  // be the discarded one.
  it.each([
    {
      label: "advantage logs the HIGHER die when rolls[0] is the discarded lower die",
      popup: { name: 'Persuasion Check', rolls: [4, 16], bonus: 3, darkOnesLuckValue: 7, forcedMode: 'advantage' },
      expectArithmetic: 'd20 16 + 3 = 19 → 26',
      rejectArithmetic: 'd20 4 + 3',
    },
    {
      label: "disadvantage logs the LOWER die when rolls[0] is the discarded higher die",
      popup: { name: 'Persuasion Check', rolls: [16, 4], bonus: 3, darkOnesLuckValue: 7, forcedMode: 'disadvantage' },
      expectArithmetic: 'd20 4 + 3 = 7 → 14',
      rejectArithmetic: 'd20 16 + 3',
    },
  ])('B6-7 mode-selected check die — $label', async ({ popup, expectArithmetic, rejectArithmetic }) => {
    const { addEntry } = await import('../../services/ui/logService.js');
    mockStore.set('Test Character:darkOnesLuckUses', 3);

    await handleDarkOnesLuck(createPlayerStats({ rules: '2024', abilities: [{ name: 'Charisma', bonus: 3 }] }), campaignName, popup);

    const entry = addEntry.mock.calls[0][1];
    expect(entry.description).toContain(expectArithmetic);
    expect(entry.description).not.toContain(rejectArithmetic);
  });

  it('B6-7: a dice-less popup omits the check arithmetic (the wrapper-null shape) — the +1d10(N) clause and uses stand', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockStore.set('Test Character:darkOnesLuckUses', 3);
    try {
      await handleDarkOnesLuck(createPlayerStats({ rules: '2024', abilities: [{ name: 'Charisma', bonus: 3 }] }), campaignName, { darkOnesLuckValue: 7 });

      const entry = addEntry.mock.calls[0][1];
      expect(entry.description).toBe("Test Character used Dark One's Own Luck: +1d10(7) to Ability Check. Uses remaining: 2/3.");
      expect(entry.description).not.toContain('(d20');
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
      // The spend still landed — the use happened.
      expect(mockStore.get('Test Character:darkOnesLuckUses')).toBe(2);
    } finally {
      consoleError.mockRestore();
    }
  });
});
