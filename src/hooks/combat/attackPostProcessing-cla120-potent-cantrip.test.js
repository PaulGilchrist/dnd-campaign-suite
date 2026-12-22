// @maintained-by-ai 2026-12-14
// CLA-120 lane (unit seam, processPotentCantrip): the potent-cantrip miss-half
// formula rides the pre-baked autoDamageFormula — buildPotentMissFormula appends
// the INT term ONLY when '[Empowered Evocation]' is absent (CLA-279 idempotency
// shape). This lane owns idempotency — falsified by a double-fold rolled as
// '4d10 + 5 [EE] + 5 [EE]' (the CLA-120 defect) — and the two NON-fold gates:
// non-evocation school, zero INT modifier (the third/fourth conjuncts of
// shouldApplyEmpoweredEvoc in attackPostProcessing.js).
// fix#1468(a) signed-fold face (2026-12-14, #67/#68 census follow-on): a
// NEGATIVE INT modifier folds ' - N' (the old `> 0` gate clamped it away).
// The guard face is deliberately NOT pinned here: the lane's own entry gate
// hasPotentCantrip (loggedDiceRollUtils.js:43-47, armed via the :433 call in
// processPotentCantrip) requires automation.passives to be a non-null array
// containing the potent_cantrip row BEFORE buildPotentMissFormula can run —
// the selector's throw branch is unreachable from this lane (adjudication
// recorded at attackPostProcessing.js:455-459).
// fixpass#1033 (ledger #8) scope gate: processPotentCantrip ALSO requires
// context.isCantrip (BOOK: cantrips-only, both editions — see the gate comment
// in attackPostProcessing.js). The fixture stamps it because Fire Bolt IS a
// cantrip; the leveled-spell / unstamped-weapon exclusion legs are pinned in
// the ledger-#8 describe at the bottom of this file.
// fixpass#1114 (S9 F1) BOOK edition gate: processPotentCantrip ALSO requires
// playerStats.rules === '2024' (the attack-roll-miss half is a 2024 ADDITION;
// 2014 grants SAVE-only). The default fixture carries rules: '2024'; the 2014
// refusal leg is pinned in the S9-F1 describe at the bottom of this file.
// Family map: generic potent dispatch (flag false / hit / no formula / auto-miss
// without saveDc gates, stored-vs-fresh half totals, popup reach) AND the
// positive fold of an UNMARKED formula all run the REAL processPotentCantrip
// through the full lane in useLoggedDiceRollAttack.potent-cantrip.test.js
// (folded formula pinned through roll + log + popup bytes) — never re-litigated
// here. Pipeline-side CLA-120 dedupe copies are owned by the services/*cla120*
// lanes.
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
    // fixpass#1114 (S9 F1): the BOOK edition gate requires rules '2024' for the
    // miss half (2024 ADDITION; 2014 = SAVE-only) — the default fixture is the
    // 2024 holder; the 2014 refusal leg is pinned in the S9-F1 describe below.
    playerStats: { name: 'DivinationWizard', rules: '2024', abilities: [{ name: 'Intelligence', bonus: 5 }] },
    autoDamageFormula: FOLDED,
    autoDamageRollResult: { total: 29, rolls: [8, 6, 6, 4], modifier: 5 },
    autoDamageSchool: 'Evocation',
    damageType: 'Fire',
    saveDc: null,
    // fixpass#1033 (ledger #8): the cast lane stamps cantrips (noSavePath.js:69) —
    // Fire Bolt IS a cantrip, so the fixture carries the stamp the BOOK scope gate
    // (processPotentCantrip) requires.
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

describe('processPotentCantrip — CLA-120 miss-half formula folds INT exactly once', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rolled miss reuses the stored damage result — no phantom re-roll, log + applied damage carry the single-term formula', async () => {
    const { logEntry, setPopupHtml } = await runMiss();

    // The CLA-120 phantom roll: with a stored result the engine must NOT
    // re-roll the formula (a re-roll of a double-fold doubled the INT term).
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

    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'save-damage',
      formula: FOLDED,
      total: 11,
      dcSuccess: 'half',
      isPotentCantrip: true,
    }));
  });

  it('auto miss with saveDc on the pre-baked formula rolls exactly ONE [Empowered Evocation] term', async () => {
    const { logEntry } = await runMiss({
      isAutoMiss: true,
      context: { saveDc: 18 },
    });

    // Pre-fix CLA-120, the pre-baked leg rolled '4d10 + 5 [EE] + 5 [EE]'.
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith(FOLDED);

    expect(logEntry).toHaveBeenCalledTimes(1);
    expect(logEntry).toHaveBeenCalledWith(expect.objectContaining({
      rollType: 'cantrip-miss-half-damage',
      formula: FOLDED,
      rolls: [8, 5, 5, 4],
      total: 11, // floor(fresh 22 / 2) — INT counted once in the half total
      isPotentCantrip: true,
    }));
  });

  it.each([
    // School-gate term: non-evocation never folds (intMod 5 present — school alone must veto).
    ['a non-evocation school', 'Necromancy', '4d12', undefined],
    // Zero-INT term: evocation school with empEvocIntMod === 0 never folds
    // (migrated from useLoggedDiceRollAttack.potent-cantrip.test.js per REC #931, fix#364).
    ['a zero INT modifier', 'Evocation', '4d10', 0],
  ])('auto miss in %s → formula passes through unfolded', async (_label, autoDamageSchool, autoDamageFormula, intMod) => {
    if (intMod !== undefined) {
      vi.mocked(getEmpoweredEvocationIntModifier).mockReturnValueOnce(intMod);
    }
    const { logEntry } = await runMiss({
      isAutoMiss: true,
      context: { autoDamageFormula, autoDamageSchool, saveDc: 18 },
    });

    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith(autoDamageFormula);
    expect(logEntry).toHaveBeenCalledTimes(1);
    expect(logEntry).toHaveBeenCalledWith(expect.objectContaining({ formula: autoDamageFormula, total: 11 }));
  });

  // fix#1468(a) signed-fold law (damageCalculation.js:44-50 twin; canonical gate
  // sibling useAttackDamageResolution.js:147 `!== 0`): a negative-INT Evoker's
  // potent miss-half folds ' - 1', never clamped to +0. The ' - N' rendering is
  // load-bearing — diceRoller.js:87 parses [+-]\d+ modifier segments only ('+-1'
  // never rolls; #67 SaveAttackAoeModal lesson). Disk value space: 2024
  // classes.json Wizard/Evoker carries Potent Cantrip (lv3) AND Empowered
  // Evocation (lv10) in the same subclass — INT 8 (mod -1) is a legal holder.
  it('fix#1468(a): negative INT modifier folds SIGNED onto the miss-half formula', async () => {
    vi.mocked(getEmpoweredEvocationIntModifier).mockReturnValueOnce(-1); // INT 8 -> mod -1
    const { logEntry } = await runMiss({
      isAutoMiss: true,
      context: { autoDamageFormula: '4d10', autoDamageSchool: 'Evocation', saveDc: 18 },
    });

    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('4d10 - 1 [Empowered Evocation]');
    expect(logEntry).toHaveBeenCalledWith(expect.objectContaining({
      rollType: 'cantrip-miss-half-damage',
      formula: '4d10 - 1 [Empowered Evocation]',
      isPotentCantrip: true,
    }));
  });
});

// fixpass#1033 (ledger #8): the BOOK scope gate — Potent Cantrip is cantrips-only
// in BOTH editions (2024 PHB Evoker lv3 / 2014 PHB Evoker lv6; web-verified). A
// holder's leveled-spell miss or unstamped (weapon) miss takes NO half — the same
// gate shape the sibling lanes use (handleAutoMiss.js:104,
// handleNpcSaveDamage.js applyPotentCantripHalfDamage:553).
describe('processPotentCantrip — ledger #8 BOOK scope gate (cantrips-only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['a plain miss on a leveled spell', { isAutoMiss: false, context: { isCantrip: false } }],
    ['an auto miss with saveDc on a leveled spell', { isAutoMiss: true, context: { isCantrip: false, saveDc: 18 } }],
  ])('takes no half on %s', async (_label, overrides) => {
    const { logEntry, setPopupHtml } = await runMiss(overrides);
    expect(logEntry).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });

  it('takes no half on an unstamped (weapon) miss — no cantrip stamp, no fabricated half', async () => {
    const context = makeContext();
    delete context.isCantrip;
    const logEntry = vi.fn();
    const setPopupHtml = vi.fn();
    await processPotentCantrip({
      hit: false,
      isAutoMiss: false,
      targetName: 'NPC 1',
      characterName: 'DivinationWizard',
      campaignName: 'test-campaign',
      characters: [],
      logEntry,
      setPopupHtml,
      context,
    });
    expect(logEntry).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });
});

// fixpass#1114 (S9 F1): the BOOK EDITION gate — the attack-roll-miss half is a
// 2024 ADDITION. 2014 PHB Evoker lv6 grants the SAVE-success half only (the
// edition-blind handleNpcSaveDamage save lane); a 2014 (rules '5e') holder of
// the passive takes NO miss half — book-true refusal, no fabricated benefit.
// The 2024 positive arm is the migrated default fixture above (rules: '2024').
describe('processPotentCantrip — S9 F1 BOOK edition gate (miss half is 2024-only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('takes no miss half for a 2014 (rules 5e) holder — the 2014 grant is SAVE-only', async () => {
    const logEntry = vi.fn();
    const setPopupHtml = vi.fn();
    await processPotentCantrip({
      hit: false,
      isAutoMiss: false,
      targetName: 'NPC 1',
      characterName: 'DivinationWizard',
      campaignName: 'test-campaign',
      characters: [],
      logEntry,
      setPopupHtml,
      context: makeContext({
        playerStats: { name: 'DivinationWizard', rules: '5e', abilities: [{ name: 'Intelligence', bonus: 5 }] },
      }),
    });
    expect(logEntry).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });
});
