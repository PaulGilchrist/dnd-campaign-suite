// @maintained-by-ai 2026-12-11
// Lane: save-prompt emission config + saveResults processing (condition writes
// incl. dedupe, expiration write shape, mixed results) for resolveMassFear.
// Sibling lanes: massFearHandler.test.js owns handle() + target selection;
// massFearHandler.summary.test.js owns popup summary text + buildSaveDc/option
// defaults (its single-target test pins the defaulted listener config).
// The expiration DRAIN/maturity matrix is deliberately NOT re-tested here:
// the engine lanes own it (parkedSitesG3DrainMatrix.test.js sub-minute rung,
// expirationQueue.test.js 'class never affects count maturity'); this lane
// pins only the addExpiration write the handler emits.
// Fully mocked, deterministic, turn-based.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { resolveMassFear } from './massFearHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as logService from '../../../ui/logService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'INT', modifier: 4 },
      { name: 'WIS', modifier: 2 },
    ],
    ...overrides,
  };
}

function makeCombatSummary(creatures) {
  return { creatures, players: [], placedItems: [] };
}

function resolve(option) {
  return resolveMassFear({
    campaignName,
    casterName: 'TestCaster',
    primaryTargetName: 'Goblin',
    option: { saveDc: 14, range: '20_ft', ...option },
    playerStats: makePlayerStats(),
  });
}

function casterAndGoblin() {
  return makeCombatSummary([
    { name: 'TestCaster', type: 'player' },
    { name: 'Goblin', type: 'monster' },
  ]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('massFearHandler.resolveMassFear - save prompts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(14);
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: true }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  it('creates a save listener per in-range target with exact config', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);

    await resolve({ saveType: 'WIS' });

    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(1, campaignName, {
      targetName: 'Goblin', saveType: 'WIS', saveDc: 14, dcSuccess: 'none', condition: 'frightened',
    });
    expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(2, campaignName, {
      targetName: 'Orc', saveType: 'WIS', saveDc: 14, dcSuccess: 'none', condition: 'frightened',
    });
  });

  // Option → save-listener config passthrough. Defaulted config (WIS/frightened)
  // is pinned above and by the summary lane's single-target exact config pin.
  it.each([
    ['saveType', { saveType: 'CON' }, 'CON', 'frightened'],
    ['condition', { condition: 'charmed' }, 'WIS', 'charmed'],
  ])('passes custom %s through to save listener config', async (_field, override, saveType, condition) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve(override);

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin', saveType, saveDc: 14, dcSuccess: 'none', condition,
    });
  });

  it('logs ability_use for each target with promptId', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);

    await resolve({ saveType: 'WIS' });

    // 2 target log entries + 1 summary log entry = 3 total
    expect(logService.addEntry).toHaveBeenCalledTimes(3);
    expect(logService.addEntry).toHaveBeenNthCalledWith(1, campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: 'TestCaster uses Mass Fear! Goblin must make a WIS save (DC 14) or become Frightened.',
      promptId: 'mass-fear-prompt',
    });
    expect(logService.addEntry).toHaveBeenNthCalledWith(2, campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: 'TestCaster uses Mass Fear! Orc must make a WIS save (DC 14) or become Frightened.',
      promptId: 'mass-fear-prompt',
    });
  });
});

describe('massFearHandler.resolveMassFear - save results (failed saves)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(14);
    // Default: all saves fail
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: false }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  it.each([
    ['no stored conditions', undefined, ['frightened']],
    ['unrelated stored conditions', ['prone', 'blinded'], ['prone', 'blinded', 'frightened']],
    ['frightened already stored (dedupe, re-append last)', ['frightened', 'blinded'], ['blinded', 'frightened']],
  ])('writes frightened to activeConditions with %s', async (_label, stored, expected) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());
    runtimeState.getRuntimeValue.mockReturnValue(stored);

    await resolve({ saveType: 'WIS' });

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin', 'activeConditions', expected, campaignName,
    );
  });

  it('adds a frightened expiration with rounds: 2 (class-1, no sweep marker) on failed save', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve({ saveType: 'WIS' });

    // LANE G1 (owner ruling D4=A 2026-11-29): 2024/classes.json:8932 authors
    // "Frightened until start of next turn" — sub-minute class 1: plain
    // FINITE rounds: 2 (house next-turn idiom), NO sweep marker; the clock
    // itself is the clear identity (pre-fix this was a no-rounds ghost hold).
    // Drain/seam + maturity behavior of that shape is pinned engine-side
    // (parkedSitesG3DrainMatrix sub-minute rung; expirationQueue maturity law)
    // — this lane pins only the write the handler emits.
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestCaster',
      targetName: 'Goblin',
      effects: [{ type: 'condition', condition: 'frightened' }],
      campaignName,
      rounds: 2,
    });
  });

  it('handles mixed results using per-call mocks', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
      { name: 'Skeleton', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);

    let callIndex = 0;
    const results = [false, true, false]; // Goblin fails, Orc succeeds, Skeleton fails

    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      const idx = callIndex++;
      return {
        promptId: `prompt-${idx}`,
        promise: Promise.resolve({ success: results[idx] }),
      };
    });

    await resolve({ saveType: 'WIS' });

    // Goblin and Skeleton fail: frightened applied + expiration, exactly once each
    const conditionWrites = runtimeState.setRuntimeValue.mock.calls.filter(
      call => call[1] === 'activeConditions',
    );
    expect(conditionWrites.map(call => call[0])).toEqual(['Goblin', 'Skeleton']);
    expect(conditionWrites.every(call => call[2].join() === 'frightened')).toBe(true);

    // Orc saved: no condition write, no expiration
    expect(expirations.addExpiration.mock.calls.map(call => call[0].targetName)).toEqual(['Goblin', 'Skeleton']);
  });
});
