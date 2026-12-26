// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: Boon of Recovery (Last Stand) zero-HP interception through applyDamageToTarget —
// the DISPATCH-REGISTRATION seam. This file's unique contract: checkBoonOfRecoveryLastStand
// is registered in ZERO_HP_INTERCEPTORS, receives the playerComputed built from
// options.characters, and its return bytes ride out of applyDamageToTarget verbatim under
// the registration's feature name. Removing or renaming the registration entry breaks no
// other test in the suite — only this lane catches it.
//
// Owners cited, NOT re-driven here:
// - functional bytes (heal 1+floor(maxHp/2), six-key merged batch shape, verbatim hp_change
//   row, unconscious strip, latch persistence, feature-absent silence, missing-maxHp throw)
//   → features/boonOfRecoveryService.merged-intercept-write.test.js (stronger: real store
//   + network census)
// - silent-interceptor dispatcher mechanics (death-save prompt takeover, combat-summary
//   mirror, combat-summary-updated dispatch) → applyDamage.relentlessEndurance.test.js
// - long-rest recharge of the latch → restRules-longRest.boonOfRecoveryFT015.test.js
// - secondary-leg consumption of an intercept → handlePlainDamage.secondaryDamage.test.js

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { addEntry } from '../../ui/logService.js';
import { sendDeathSavePrompt } from '../../combat/conditions/savePromptService.js';
import { getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'TestCampaign';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

// Prevent unhandled fetch rejections in tests
globalThis.fetch = vi.fn(() => new Promise(() => {}));

function makeCreature(name) {
  return {
    name,
    type: 'player',
    maxHp: 30,
    currentHp: 30,
    resistances: [],
    immunities: [],
    conditions: [],
    concentration: null,
    saveBonuses: {},
  };
}

// Player entry in the characters list — the interceptor's playerComputed comes from
// here (options.characters), NOT from the combat-summary creature's own fields.
function makeCharacter(name, features) {
  return {
    name,
    computedStats: {
      name,
      level: 20,
      hitPoints: { max: 180 },
      class: { name: 'Paladin', class_levels: [{ level: 20 }] },
      allFeatures: features,
      equipment: [],
    },
  };
}

// Runtime-store stub keyed by `${name}.${key}` — never positional-once-chains.
function store(overrides = {}) {
  const defaults = {
    activeConditions: () => [],
    activeBuffs: () => [],
    targetEffects: () => [],
    tempHp: () => 0,
  };
  return (name, key) => {
    const k = `${name}.${key}`;
    if (k in overrides) return overrides[k];
    const def = defaults[key];
    return def ? def() : undefined;
  };
}

describe('applyDamageToTarget — Boon of Recovery (Last Stand) dispatch registration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lethal drop-to-0 is intercepted through the damage flow under the registered feature name', async () => {
    getRuntimeValue.mockImplementation(store({
      'BoonChar.currentHitPoints': 10,
      'BoonChar.hitPoints': 180,
    }));

    const cs = { round: 1, creatures: [makeCreature('BoonChar')] };
    const result = await applyDamageToTarget(cs, 'BoonChar', 10, ['Slashing'], {
      campaignName,
      characters: [makeCharacter('BoonChar', [{ name: 'Last Stand' }])],
    });

    // Registration seam: the dispatcher finds Boon of Recovery in ZERO_HP_INTERCEPTORS,
    // feeds it the playerComputed from options.characters, and returns its bytes
    // verbatim under the registration's name — damage fully annulled (oldHp retained,
    // 10 rolled off).
    expect(result).toMatchObject({
      intercepted: true,
      interceptedFeature: 'Boon of Recovery',
      finalDamage: 0,
      damageDealt: 10,
      oldHp: 10,
      newHp: 91, // 1 + floor(180/2)
    });

    // The rescue's merged write ran inside the damage flow under the caller's
    // campaignName. Exact six-key shape + verbatim hp_change row are owned by
    // boonOfRecoveryService.merged-intercept-write.test.js — not re-driven here.
    expect(setRuntimeBatch).toHaveBeenCalledWith('BoonChar', expect.objectContaining({
      currentHitPoints: 91,
      boonOfRecoveryLastStandUsed: true,
    }), campaignName);

    // Rescue short-circuits death handling and logs exactly one row (the
    // service's rescue line — no duplicate damage row from the dispatcher).
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
  });
});