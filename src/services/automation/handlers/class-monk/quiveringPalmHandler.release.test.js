// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Owns the applyRelease() release-flow cleanup contract: the filter predicate
// and `|| []` guard inside cleanupQuiveringPalmEffect. Popup happy path is
// pinned in quiveringPalmHandler.test.js; the L285 addEntry log-catch is
// pinned in quiveringPalmHandler.catchCoverage.test.js — do not re-pin here.
// writeTargetEffectsBucket is deliberately NOT mocked: the handler → bucket →
// runtime-key wiring runs against the real writer. The drain-to-evict law
// itself is unit-owned in services/combat/conditions/targetEffectsBucket.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────
// useRuntimeState + logService are the lanes applyRelease actually uses. The
// remaining five stubs (damageUtils, combatData, savePrompt, diceRoller,
// applyDamage) are module-graph stubs only — applyRelease never calls them,
// but quiveringPalmHandler.js imports them at load time (cluster convention).

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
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

import { applyRelease } from './quiveringPalmHandler.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';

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

function targetEffectsWrite() {
  const call = setRuntimeValue.mock.calls.find(
    call => call[0] === 'campaign' && call[1] === 'targetEffects'
  );
  expect(call, 'applyRelease must persist targetEffects cleanup').toBeDefined();
  return call;
}

// ── Tests: applyRelease() targetEffects cleanup ────────────────

describe('quiveringPalmHandler.applyRelease — targetEffects cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('removes only the target\'s quivering_palm entries, preserving all others', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    getRuntimeValue.mockImplementation((_a, b, _c) => {
      if (b === 'targetEffects') return [
        { target: 'Goblin', effect: 'quivering_palm', source: 'Quivering Palm' },
        { target: 'Goblin', effect: 'blinded', source: 'Blindness' },
        { target: 'Ogre', effect: 'quivering_palm', source: 'Quivering Palm' },
      ];
      return undefined;
    });

    await applyRelease(action, ps, campaignName, 'Goblin');

    // Exact-table pin: match (Goblin+quivering_palm) removed; different effect
    // on same target and same effect on other target both survive.
    expect(targetEffectsWrite()[2]).toEqual([
      { target: 'Goblin', effect: 'blinded', source: 'Blindness' },
      { target: 'Ogre', effect: 'quivering_palm', source: 'Quivering Palm' },
    ]);
  });

  it('evicts the targetEffects bucket when stored effects are undefined', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    getRuntimeValue.mockReturnValue(undefined);

    await applyRelease(action, ps, campaignName, 'Goblin');

    // Handler-level guard pin: a campaign that never stored a targetEffects
    // bucket must not crash the release (dropping `|| []` makes
    // storedEffects.filter throw a TypeError here). The drained bucket EVICTs
    // the key (drain-to-evict, bucket writer's law) — never persist `[]`.
    expect(setRuntimeValue.mock.calls.some(
      call => call[0] === 'campaign' && call[1] === 'targetEffects'
    )).toBe(false);
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
  });
});
