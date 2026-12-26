// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Results-face RECORD contract (improve-condition-aoe-results-face, 2026-11-24):
// this file pins ONLY the `aoe_condition_results` records —
//   · adjudicated saves → one equation-ready record per target carrying the
//     save-prompt detail's exact roll/total/saveBonus (the SAME numbers the
//     save_result log rows carry — the face's saveEquationText copy must be
//     reconcilable against the ledger), in roster order;
//   · cast-time immunity skips (6b045026a gate) → an honest
//     { immune: true, roll: null } record with NO fabricated roll (the
//     creature is never prompted).
// Owned elsewhere: the full popup envelope, description law, refusal faces and
// the zero-default records (save detail without roll data) —
// stinkingCloudHandler.test.js; the immunity GATE behavior (no prompt, no
// writes, immune log row) — stinkingCloudHandler.cast-immunity.test.js; the
// turn-start sweep / turn-end shed — stinkingCloudHandler.areaSave.test.js.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: { set: vi.fn() },
}));

import { handle } from './stinkingCloudHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const campaignName = 'test-campaign';

const playerStats = { name: 'TestWizard', level: 10 };

const action = {
  name: 'Stinking Cloud',
  // Class A #1089: the disk-authored duration rides the spell leg (both
  // production lanes thread it); a row without one refuses at the handler's
  // validate-first guard (pinned in stinkingCloudHandler.test.js).
  spell: { duration: 'Concentration, up to 1 minute' },
  automation: { type: 'stinking_cloud', saveDc: 15, saveType: 'CON' },
  metaCtx: {},
};

const twoTargetCombat = {
  creatures: [{ name: 'EnemyGoblin' }, { name: 'EnemyOrc' }],
};

describe('stinkingCloudHandler — aoe_condition_results record contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buildSaveDc.mockReturnValue(15);
    getCombatSummary.mockReturnValue(null);
    getRuntimeValue.mockReturnValue([]);
  });

  it('carries one equation-ready record per adjudicated target, in roster order (saved + failed)', async () => {
    getCombatContext.mockResolvedValue(twoTargetCombat);
    let call = 0;
    createSaveListener.mockImplementation(() => {
      call += 1;
      return call === 1
        ? { promptId: 'p1', promise: Promise.resolve({ success: true, roll: 12, saveBonus: 3, total: 15 }) }
        : { promptId: 'p2', promise: Promise.resolve({ success: false, roll: 4, saveBonus: -1, total: 3 }) };
    });

    const result = await handle(action, playerStats, campaignName, null);

    expect(result.payload.type).toBe('aoe_condition_results');
    expect(result.payload.conditionLabel).toBe('Poisoned');
    expect(result.payload.saveDc).toBe(15);
    // Non-zero, asymmetric numbers (incl. a negative saveBonus) — a dropped or
    // fabricated field in buildSaveResultRecord fails this exact-array pin.
    expect(result.payload.results).toEqual([
      { targetName: 'EnemyGoblin', success: true, roll: 12, total: 15, saveBonus: 3, conditionApplied: false },
      { targetName: 'EnemyOrc', success: false, roll: 4, total: 3, saveBonus: -1, conditionApplied: true },
    ]);
    // The summary copy law is untouched — the face changed, the ledger text did not.
    expect(result.payload.description).toContain('Stinking Cloud affects 1 creature(s).');
  });

  it('records an immune skip as { immune: true, roll: null } — no fabricated roll — and never prompts it', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'EnemyGoblin', weaknessesAndResistivities: { immunities: ['poison'] } },
        { name: 'EnemyOrc' },
      ],
    });
    createSaveListener.mockReturnValue({
      promptId: 'p2',
      promise: Promise.resolve({ success: false, roll: 2, saveBonus: 0, total: 2 }),
    });

    const result = await handle(action, playerStats, campaignName, null);

    // The immune creature is skipped outright; only the non-immune target saves.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(result.payload.results).toEqual([
      { targetName: 'EnemyGoblin', success: true, immune: true, roll: null, total: 0, saveBonus: 0, conditionApplied: false },
      { targetName: 'EnemyOrc', success: false, roll: 2, total: 2, saveBonus: 0, conditionApplied: true },
    ]);
  });
});
