// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Unit seam for processPotentCantrip (attackPostProcessing.js) — the 2024
// Potent Cantrip MISS-half lane. Family map (siblings own these, NOT
// re-litigated here): the generic dispatch gates (passive absent / hit / no
// formula / auto-miss without saveDc), the stored-vs-fresh half totals through
// the full lane, popup reach and the positive fold of an UNMARKED formula all
// run the REAL lane in useLoggedDiceRollAttack.potent-cantrip.test.js; the S9
// F1 edition gate (rules '2024' — the attack-roll-miss half is a 2024
// ADDITION, 2014 grants SAVE-only) is pinned over the REAL disk collection in
// handleNpcSaveDamage.potentCantrip2014.test.js (plus the handleAutoMiss
// handler seam in useLoggedDiceRollDamage.last-attack.test.js); the
// pipeline-side CLA-120 dedupe lives in the services/*cla120* lanes.
// THIS lane uniquely owns three things:
//  1. the buildPotentMissFormula fold table (CLA-120/CLA-279): a PRE-MARKED
//     '[Empowered Evocation]' formula is never re-appended (the CLA-120
//     double-fold defect '4d10 + 5 [EE] + 5 [EE]'), the non-evocation-school
//     and zero-INT vetoes (the third/fourth conjuncts of
//     shouldApplyEmpoweredEvoc), and the fix#1468(a) SIGNED negative-INT fold
//     (' - N' — diceRoller.js parses [+-]\d+ modifier segments only, so
//     '+-1' never rolls; a legal holder: 2024 classes.json Evoker carries
//     Potent Cantrip lv3 AND Empowered Evocation lv10, INT 8 = mod -1).
//  2. the stored-miss leg: an ODD stored total halves DOWN (floor) and the log
//     row carries the STORED rolls/modifier — no phantom re-roll of the
//     pre-baked formula.
//  3. the ledger #8 BOOK scope gate: Potent Cantrip is cantrips-only in BOTH
//     editions (2024 PHB Evoker lv3 / 2014 PHB Evoker lv6) — a leveled-spell
//     or unstamped (weapon) miss takes NO half; the cast lane stamps the flag
//     (noSavePath.js:69), weapons carry none.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 22, rolls: [8, 5, 5, 4], modifier: 0 })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(() => Promise.resolve({ creatures: [] })),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasIgnoreResistance: vi.fn(() => false),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => Promise.resolve({ finalDamage: 11, newHp: 4 })),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
  hasPotentCantrip: vi.fn(() => true),
  applyMinDamageAdjustment: vi.fn((total) => total),
}));

// Consumer-exact stubs: buildPotentMissFormula reads feature presence and the
// INT modifier; gates false of these are owned by the attack-seam lane.
vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => [{ type: 'empowered_evocation' }]),
  getEmpoweredEvocationIntModifier: vi.fn(() => 5),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { rollExpression } from '../../services/dice/diceRoller.js';
import { applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { getEmpoweredEvocationIntModifier } from '../../services/rules/spells/postCastRiderService.js';
import { processPotentCantrip } from './attackPostProcessing.js';

const FOLDED = '4d10 + 5 [Empowered Evocation]';

function makeContext(overrides = {}) {
  return {
    name: 'Fire Bolt',
    // The edition gate (rules '2024') is pinned over the real collection in
    // handleNpcSaveDamage.potentCantrip2014.test.js — the fixture carries the
    // stamp so the fold/scope legs below run past it.
    playerStats: { name: 'DivinationWizard', rules: '2024', abilities: [{ name: 'Intelligence', bonus: 5 }] },
    autoDamageFormula: FOLDED,
    autoDamageRollResult: { total: 29, rolls: [8, 6, 6, 4], modifier: 5 },
    autoDamageSchool: 'Evocation',
    damageType: 'Fire',
    saveDc: null,
    // ledger #8: the cast lane stamps cantrips (noSavePath.js:69) — Fire Bolt
    // IS a cantrip, so the fixture carries the stamp the scope gate requires.
    isCantrip: true,
    ...overrides,
  };
}

function runMiss(overrides = {}) {
  const logEntry = vi.fn();
  const setPopupHtml = vi.fn();
  return processPotentCantrip({
    hit: false,
    isAutoMiss: false,
    targetName: 'NPC 1',
    characterName: 'DivinationWizard',
    campaignName: 'test-campaign',
    characters: [],
    logEntry,
    setPopupHtml,
    ...overrides,
    context: makeContext(overrides.context ?? {}),
  }).then(() => ({ logEntry, setPopupHtml }));
}

describe('processPotentCantrip — CLA-120 miss-half: fold table + stored-leg evidence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // The CLA-120 phantom roll: with a stored result the engine must NOT re-roll
  // the pre-baked formula (a re-roll of a double-fold doubled the INT term).
  // The ODD stored total (29) pins the round-DOWN half (floor → 14 — book
  // "half the cantrip's damage"; the sibling lane only exercises even totals),
  // and the log row must carry the STORED dice evidence (rolls [8,6,6,4],
  // modifier 5) — not fabricated zeros.
  it('stored miss halves an ODD total down — no phantom re-roll, log carries the stored rolls/modifier', async () => {
    const { logEntry } = await runMiss();

    expect(rollExpression).not.toHaveBeenCalled();

    // App logging mandate: the automation logs exact bytes via logEntry.
    expect(logEntry).toHaveBeenCalledTimes(1);
    expect(logEntry).toHaveBeenCalledWith({
      type: 'roll',
      characterName: 'DivinationWizard',
      rollType: 'cantrip-miss-half-damage',
      name: 'Fire Bolt',
      formula: FOLDED,
      rolls: [8, 6, 6, 4],
      total: 14, // floor(29 / 2)
      modifier: 5,
      damageType: 'Fire',
      targetName: 'NPC 1',
      isPotentCantrip: true,
    });

    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamageToTarget).toHaveBeenCalledWith(
      { creatures: [] },
      'NPC 1',
      14,
      ['Fire'],
      { campaignName: 'test-campaign', characters: [], ignoreResistance: false, attackerName: 'DivinationWizard' }
    );
  });

  // The fold contract of buildPotentMissFormula — one arm per face of
  // shouldApplyEmpoweredEvoc, on the auto-miss + saveDc branch. The fresh roll
  // of the formula IS the observable: a wrong fold decision changes the rolled
  // bytes (pre-fix CLA-120 rolled '4d10 + 5 [EE] + 5 [EE]' on a pre-baked
  // formula; the zero-INT arm is the leg migrated from the attack-seam lane
  // per REC #931, fix#364). The positive fold of an UNMARKED formula is owned
  // by the attack-seam lane.
  it.each([
    ['a pre-baked [Empowered Evocation] formula stays untouched (CLA-120 idempotency)', FOLDED, 'Evocation', undefined, FOLDED],
    ['a non-evocation school passes through unfolded (INT 5 live — school alone vetoes)', '4d12', 'Necromancy', undefined, '4d12'],
    ['a zero INT modifier passes through unfolded', '4d10', 'Evocation', 0, '4d10'],
    ['a negative INT modifier folds SIGNED, never clamped to +0 (fix#1468(a))', '4d10', 'Evocation', -1, '4d10 - 1 [Empowered Evocation]'],
  ])('auto miss: %s', async (_label, autoDamageFormula, autoDamageSchool, intMod, expectedFormula) => {
    if (intMod !== undefined) {
      vi.mocked(getEmpoweredEvocationIntModifier).mockReturnValueOnce(intMod);
    }
    await runMiss({
      isAutoMiss: true,
      context: { autoDamageFormula, autoDamageSchool, saveDc: 18 },
    });

    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith(expectedFormula);
  });
});

// ledger #8 (fixpass#1033): the BOOK scope gate — Potent Cantrip is
// cantrips-only in BOTH editions. A holder's leveled-spell miss or unstamped
// (weapon) miss takes NO half — the same gate shape the sibling lanes use
// (handleAutoMiss.js:104, handleNpcSaveDamage.js applyPotentCantripHalfDamage).
describe('processPotentCantrip — ledger #8 BOOK scope gate (cantrips-only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['a plain miss on a leveled spell', { isAutoMiss: false, context: { isCantrip: false } }],
    ['an auto miss with saveDc on a leveled spell', { isAutoMiss: true, context: { isCantrip: false, saveDc: 18 } }],
    ['an unstamped (weapon) miss — no cantrip stamp, no fabricated half', { isAutoMiss: false, context: { isCantrip: undefined } }],
  ])('takes no half on %s', async (_label, overrides) => {
    const { logEntry, setPopupHtml } = await runMiss(overrides);
    expect(logEntry).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });
});
