// @maintained-by-ai 2026-12-19
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2) seam of
// aoeService.processAoeNpcs: the AoE NPC branch rolls the d20 itself, so the
// lane consults consumeArmedRestoreBalance exactly like the two #777 save lanes
// (useLoggedDiceRollSaves.restore-balance.test.js — the twin shape). All-or-
// nothing: BOTH mode flags clear on consumption (no partial effects); a consume
// miss leaves the computed mode standing (the reaction stays armed); a normal
// save is never consulted. rollSaveForCreature keeps the LOWER die when both
// flags are set, so EITHER flag means the roll IS affected. The PLAYER branch
// (sendAoePlayerSaves) routes through the extended SavePromptModal / quick-roll
// lane and is NOT owned here (#777 covers it). Owned ELSEWHERE: the consume's
// campaign-log row + arming/range/blinded internals (restoreBalanceState.test.js)
// — the consume owns the row, this lane stamps no second one; the fixpass#812
// saveResult row unification (aoeService.test.js goldens — the consume rides
// ALONGSIDE it, pinned once here on a consumed roll).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../models/SpellOverlay.js', () => ({
  hitTestOverlay: vi.fn(),
}));

vi.mock('./applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
  computeDamageAfterEvasion: vi.fn(),
  applyDamageToTarget: vi.fn(),
  hasEvasionForSave: vi.fn(),
  normalizeSaveType: vi.fn(),
}));

vi.mock('../../combat/conditions/savePromptService.js', () => ({ sendSavePrompt: vi.fn() }));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: vi.fn() }
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

// Corona sync lane runs REAL (getCoronaSaveDisadvantageSync); its participant
// fallback hits this combat-summary cache — kept cold by default.
vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCombatContext: vi.fn(),
}));

vi.mock('../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

import { processAoeNpcs } from './aoeService.js';
import { rollSaveForCreature, computeDamageAfterEvasion, applyDamageToTarget, hasEvasionForSave, normalizeSaveType } from './applyDamage.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { consumeArmedRestoreBalance } from '../../combat/restoreBalanceState.js';

function makeCombatSummary(creatures) {
  return { round: 1, creatures };
}

function createNpcCreature(name, gridX = 1, gridY = 1) {
  return { name, type: 'npc', currentHp: 20, maxHp: 20, conditions: [], gridX, gridY };
}

// Standard processAoeNpcs args (aoeService.test.js fixture shape).
function npcArgs(creature, overrides = {}) {
  return {
    combatSummary: makeCombatSummary([creature]),
    affected: [{ creature }],
    rawDamage: 6,
    damageType: 'Fire',
    saveDc: 15,
    saveType: 'dexterity',
    dcSuccess: 'half',
    campaignName: 'TestCampaign',
    attackerName: 'TestHero',
    characters: [],
    ...overrides,
  };
}

describe('Restore Balance seam in processAoeNpcs (CLA-295, BATCH-2)', () => {
  // The save-honest consult argument shape: campaign, live combat summary, the
  // ROLLER (the save target), rollName null (the AoE cast's spell name is not
  // threaded to processAoeNpcs — the consume's own copy renders the nameless
  // face), rollType 'save' — the #777 vocabulary for a saving throw.
  const EXPECTED_CONSUME_ARGS = (combatSummary) => ['TestCampaign', combatSummary, 'Goblin', null, 'save'];

  beforeEach(() => {
    vi.resetAllMocks();
    normalizeSaveType.mockImplementation((t) => t);
    getRuntimeValue.mockReturnValue(null);
    getCombatSummary.mockReturnValue(null);
    hasEvasionForSave.mockReturnValue(false);
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14, damageReduced: false });
    // resetAllMocks clears implementations — pin the no-holder default.
    consumeArmedRestoreBalance.mockResolvedValue(null);
  });

  // S270 migration: the disadvantage source moves heightenTarget → the rider te
  // — heightenTarget was DELETED from this lane (B7-A #30 family; no production
  // producer ever stamped it into the AoE dice context). The seam under test
  // (Restore Balance forcing a computed-disadvantage roll to normal) is unchanged.
  it('rider-disadvantaged NPC save + armed holder ⇒ the WHOLE roll forces to normal', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects')
        ? [{ target: 'Goblin', effect: 'disadvantage_on_next_save' }]
        : null);
    const goblin = createNpcCreature('Goblin');
    const args = npcArgs(goblin);

    await processAoeNpcs(args);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(args.combatSummary));
    // All-or-nothing: both flags false — the standing computed mode is never
    // what the roll receives (net-mode face: a plain d20).
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, false);
  });

  it('circle_of_power advantage + armed holder ⇒ the WHOLE roll forces to normal', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects')
        ? [{ target: 'Goblin', effect: 'circle_of_power' }]
        : null);
    const goblin = createNpcCreature('Goblin');
    const args = npcArgs(goblin);

    await processAoeNpcs(args);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(args.combatSummary));
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, false);
  });

  it('both flags + armed holder ⇒ BOTH clear — no partial effects', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    // S270: the disadvantage flag now rides the rider te (heightenTarget deleted
    // from this lane — B7-A #30 family); circle_of_power stays the advantage.
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects')
        ? [{ target: 'Goblin', effect: 'circle_of_power' }, { target: 'Goblin', effect: 'disadvantage_on_next_save' }]
        : null);
    const goblin = createNpcCreature('Goblin');

    await processAoeNpcs(npcArgs(goblin));

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, false);
  });

  it('disadvantaged save + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    // S270: rider-te disadvantage (heightenTarget deleted — B7-A #30 family).
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects')
        ? [{ target: 'Goblin', effect: 'disadvantage_on_next_save' }]
        : null);
    const goblin = createNpcCreature('Goblin');
    const args = npcArgs(goblin);

    await processAoeNpcs(args);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(args.combatSummary));
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, true, false);
  });

  it('never consults Restore Balance for a normal save — the reaction stays armed', async () => {
    const goblin = createNpcCreature('Goblin');

    await processAoeNpcs(npcArgs(goblin));

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, false);
  });

  // Serialization guard (fixpass#812): the saveResult-unification row rides
  // ALONGSIDE the consume — the canonical string face survives a consumed roll.
  it('fixpass#812 row shape rides alongside the consume (consumed roll keeps the canonical saveResult string)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    rollSaveForCreature.mockReturnValue({ success: true, roll: 18, bonus: 3 });
    computeDamageAfterEvasion.mockReturnValue(3);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 3, newHp: 17, damageReduced: false });
    const orc = createNpcCreature('Orc');
    // S270: rider-te disadvantage (heightenTarget deleted — B7-A #30 family);
    // the row-shape contract under test is unchanged.
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects')
        ? [{ target: 'Orc', effect: 'disadvantage_on_next_save' }]
        : null);
    const args = npcArgs(orc);

    const result = await processAoeNpcs(args);

    expect(result).toEqual([{
      creatureName: 'Orc',
      saveResult: 'success',
      saveRoll: 18,
      saveBonus: 3,
      finalDamage: 3,
      newHp: 17,
      damageReduced: false,
      soulstitchProtected: false,
    }]);
    expect(result[0]).not.toHaveProperty('saveSuccess');
    expect(rollSaveForCreature).toHaveBeenCalledWith(orc, 'dexterity', 15, false, false);
  });
});