// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Catch-branch coverage for quiveringPalmHandler: pins that each addEntry(...).catch()
// call site swallows log rejections AND logs '[quiveringPalmHandler:log-error]'.
// This file owns 3 of the 4 sites: the existingTarget modal log (L68), the
// refusal() helper log (L148 — all refusal branches share this one .catch, so one
// representative covers them all), and the applyRelease log (L285). Seam map for
// the cluster: handle() success-path set log (L127) → successCatch.test.js;
// applyShockwave() '[quiveringPalm] Error:' catches → errorPaths.test.js; refusal
// branch MESSAGES without rejection injection → handle.test.js and
// quiveringPalmHandler.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyRelease } from './quiveringPalmHandler.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    level: 17,
    proficiencyBonus: 6,
    proficiency: 6,
    abilities: [
      { name: 'Strength', bonus: 2 },
      { name: 'Wisdom', bonus: 3 },
      { name: 'Dexterity', bonus: 2 },
    ],
    class: {
      class_levels: [{ level: 17, focus_points: 4 }],
    },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Quivering Palm',
    automation: {
      type: 'quivering_palm',
      casting_time: 'passive',
      cost: { amount: 3, resource: 'kiPoints' },
      trigger: 'action',
      damageExpression: '10d10',
      damageType: 'Necrotic',
      ...automation,
    },
  };
}

// ── Tests: every owned catch site swallows the rejection, reports it,
//    and still returns the automation's real result ─────────────

describe('quiveringPalmHandler — addEntry rejection is swallowed and reported', () => {
  let consoleSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue(undefined);
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  it('handle(): modal path (vibrations already active) still returns the modal', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    addEntry.mockRejectedValueOnce(new Error('log error'));

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation((_a, b, _c) => {
      if (_a === 'campaign' && b === 'quivering_palm') return 'Ogre';
      return undefined;
    });

    // The .catch() swallows the rejection — handle() must not throw.
    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('quiveringPalm');
    expect(result.payload.targetName).toBe('Ogre');
    // (If the modal log were never attempted, the rejection never fires and
    // this waitFor fails — the pin is not vacuous.)
    await vi.waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith('[quiveringPalmHandler:log-error]', expect.any(Error));
    }, { timeout: 5000 });
  });

  it('handle(): refusal path still returns the popup — log keeps the player name, popup says "you"', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    addEntry.mockRejectedValueOnce(new Error('log error'));

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation((_a, b, _c) => {
      if (_a === 'campaign' && b === 'quivering_palm') return null;
      if (_a === 'campaign' && b === 'lastAttack') return { attackerName: 'Goblin', attackName: 'Longsword' };
      return undefined;
    });

    const result = await handle(action, ps, campaignName, null);

    // Refusal popup still returned despite the failed log.
    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Quivering Palm — Last attack was not made by you.');
    // Completes the popup-vs-log divergence pin owned by refusal(): the LOG
    // side names the player, the POPUP side says "you" — both exact. Branch
    // messages for the other refusal reasons live in handle.test.js /
    // quiveringPalmHandler.test.js.
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      description: 'Quivering Palm — Last attack was not made by TestMonk.',
    }));
    await vi.waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith('[quiveringPalmHandler:log-error]', expect.any(Error));
    }, { timeout: 5000 });
  });

  it('applyRelease(): still returns the release popup when the log rejects', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    getRuntimeValue.mockImplementation((_a, b, _c) => {
      if (b === 'targetEffects') return [
        { target: 'Goblin', effect: 'quivering_palm', source: 'Quivering Palm' },
      ];
      return undefined;
    });

    addEntry.mockRejectedValueOnce(new Error('log error'));

    // The .catch() swallows the rejection — applyRelease() must not throw.
    const result = await applyRelease(action, ps, campaignName, 'Goblin');

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Vibrations released harmlessly against Goblin.');
    expect(result.payload.isRelease).toBe(true);
    await vi.waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith('[quiveringPalmHandler:log-error]', expect.any(Error));
    }, { timeout: 5000 });
  });
});