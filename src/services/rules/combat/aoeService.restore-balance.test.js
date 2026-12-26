// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2) seam of
// aoeService.processAoeNpcs: the AoE NPC branch rolls the d20 itself, so the
// lane consults consumeArmedRestoreBalance exactly like the two #777 save lanes
// (useLoggedDiceRollSaves.restore-balance.test.js — the twin shape). The seam's
// whole behavior matrix is maybeCancelSaveForcedMode (aoeService.js): EITHER
// forced-mode flag (rider te disadvantage_on_next_save / circle_of_power
// advantage — S270: heightenTarget deleted from this lane, B7-A #30 family)
// triggers ONE consume per roll; a HIT clears BOTH (all-or-nothing, no partial
// effects); a MISS passes the computed mode through standing (the reaction
// stays armed); a normal save is never consulted. rollName stays null: the AoE
// cast's spell name is not threaded to processAoeNpcs (the consume's own copy
// renders the nameless face). The PLAYER branch (sendAoePlayerSaves) routes
// through the extended SavePromptModal / quick-roll lane and is NOT owned here
// (#777 covers it). Owned ELSEWHERE: the consume's campaign-log row +
// arming/range/blinded internals (restoreBalanceState.test.js — the consume
// owns the row, this lane stamps no second one); the saveResult row golden
// shape + roll/compute/apply wiring (aoeService.test.js #1160 — the consumed
// roll's row integration is smoke-pinned per armed case here, the fixpass#812
// serialization guard).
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

// deleteRuntimeKey: real import of targetEffectsBucket (the drain-to-evict
// lane) — kept defined so an emptied-bucket path can never TypeError the mock.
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

// aoeService.js is the ONLY restoreBalanceState importer in this graph
// (applyDamage.js also imports it, but is mocked wholesale above) — and it
// consumes; nothing here arms or reads.
vi.mock('../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(),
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

  // The full maybeCancelSaveForcedMode input matrix: each forced-mode flag on
  // its own, then both together. missMode is the (disadvantage, advantage) pair
  // the roll must receive when the consume misses — the computed mode stands.
  const MODE_CASES = [
    {
      label: 'rider disadvantage',
      effects: [{ target: 'Goblin', effect: 'disadvantage_on_next_save' }],
      missMode: [true, false],
    },
    {
      label: 'circle_of_power advantage',
      effects: [{ target: 'Goblin', effect: 'circle_of_power' }],
      missMode: [false, true],
    },
    {
      label: 'both flags',
      effects: [
        { target: 'Goblin', effect: 'circle_of_power' },
        { target: 'Goblin', effect: 'disadvantage_on_next_save' },
      ],
      missMode: [true, true],
    },
  ];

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

  const seedEffects = (effects) => {
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects') ? [...effects] : null);
  };

  it.each(MODE_CASES)('armed holder ⇒ $label: ONE consume, the WHOLE roll forces to normal — no partial effects', async ({ effects }) => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    seedEffects(effects);
    const goblin = createNpcCreature('Goblin');
    const args = npcArgs(goblin);

    const result = await processAoeNpcs(args);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(args.combatSummary));
    // The standing computed mode is never what the roll receives: net-mode
    // face (a plain d20) for every flag combination.
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, false);
    // fixpass#812 serialization guard: the canonical saveResult row rides
    // ALONGSIDE the consume — a consumed roll still completes the pipeline with
    // one row, boolean saveSuccess surviving nowhere (full golden shape owned
    // by aoeService.test.js #1160).
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ creatureName: 'Goblin', saveResult: 'failure' });
    expect(result[0]).not.toHaveProperty('saveSuccess');
  });

  it.each(MODE_CASES)('consume miss ⇒ $label: the computed mode stands (reaction stays armed)', async ({ effects, missMode }) => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    seedEffects(effects);
    const goblin = createNpcCreature('Goblin');

    await processAoeNpcs(npcArgs(goblin));

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, ...missMode);
  });

  it('never consults Restore Balance for a normal save — the reaction stays armed', async () => {
    const goblin = createNpcCreature('Goblin');

    await processAoeNpcs(npcArgs(goblin));

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, false);
  });
});