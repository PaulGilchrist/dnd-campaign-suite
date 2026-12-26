// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: Undying Sentinel (Paladin feature) zero-HP interception through applyDamageToTarget —
// the DISPATCH-REGISTRATION seam. This file's unique contract: checkUndyingSentinel is
// registered in ZERO_HP_INTERCEPTORS (applyDamage.js :720-726), receives the playerComputed
// built from options.characters (level 15 → heal 1 + 3x15 = 46 proves the threading), and
// its return bytes ride out of applyDamageToTarget verbatim under the registration's
// feature name (:741). Removing or renaming the registration entry breaks no other test
// in the suite — only this lane catches it. The intercept early-returns the damage flow
// (:1202-1204), so on this path the rescue's merged batch write runs under the caller's
// campaignName, the death-save prompt is short-circuited, NO duplicate damage hp_change
// row is logged (persistAndLogDamageOutcome is skipped), and the service's
// combat-summary-updated dispatch is the UI notification.
// The dispatch gate itself (wasAlive && isNowUnconscious, :966) is pinned by the second
// test: a Sentinel-holder's NON-lethal hit must not fire the interceptors or burn the latch.
//
// Owners cited, NOT re-driven here:
// - functional bytes (1+3xlevel heal capped at the store max HP, exact six-key merged batch
//   shape + zero per-key legs + network census, verbatim hp_change rescue row, case-insensitive
//   unconscious strip, latch persistence, feature-absent / malformed-allFeatures silence,
//   missing-maxHp loud throw) → features/undyingSentinelService.merged-intercept-write.test.js
//   (stronger: real store + network census)
// - dispatcher death-path takeover when the chain declines (featureless player → death prompt)
//   → applyDamage.test.js :441; non-lethal damage shape → :226
// - dispatcher throw propagation through applyDamageToTarget + null-allFeatures tolerance
//   → applyDamage.relentlessEndurance.test.js (shared ZERO_HP_INTERCEPTORS loop — Sentinel is
//   checked FIRST, so those rows transitively drive Sentinel's own guards)
// - long-rest recharge of the latch → restRules-longRest.boonOfRecoveryFT015.test.js
// - Manual-activation handler lane: DEAD-DELETED 2026-11-29 (undyingSentinelHandler.js +
//   suite — no disk row or programmatic producer ever declared type 'undying_sentinel');
//   the two files above are the sole behavior homes.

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

const SENTINEL = [{ name: 'Undying Sentinel' }, { name: 'Divine Sense' }];

// Runtime-store stub keyed by `${name}.${key}` — never positional-once-chains.
function store(overrides = {}) {
  const values = { ...overrides };
  const defaults = {
    activeConditions: () => [],
    activeBuffs: () => [],
    targetEffects: () => [],
    tempHp: () => 0,
  };
  return (name, key) => {
    const k = `${name}.${key}`;
    if (k in values) return values[k];
    const def = defaults[key];
    return def ? def() : undefined;
  };
}

// Player entry in the characters list — the interceptor's playerComputed comes from
// here (options.characters), NOT from the combat-summary creature's own fields.
function makeCharacter(name) {
  return {
    name,
    computedStats: {
      name,
      level: 15,
      hitPoints: { max: 150 },
      class: { name: 'Paladin', class_levels: [{ level: 15 }] },
      allFeatures: SENTINEL,
      equipment: [],
    },
  };
}

function makeCreature(name, currentHp) {
  return {
    name,
    type: 'player',
    maxHp: 150,
    currentHp,
    resistances: [],
    immunities: [],
    conditions: [],
    concentration: null,
    saveBonuses: {},
  };
}

function apply(cs, name, damage) {
  return applyDamageToTarget(cs, name, damage, ['Slashing'], {
    campaignName,
    characters: [makeCharacter(name)],
  });
}

describe('applyDamageToTarget — Undying Sentinel dispatch registration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lethal drop-to-0 is intercepted through the damage flow under the registered feature name', async () => {
    getRuntimeValue.mockImplementation(store({
      'GloryPaladin.currentHitPoints': 10,
      'GloryPaladin.hitPoints': 150,
    }));
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const cs = { round: 1, creatures: [makeCreature('GloryPaladin', 10)] };
    const result = await apply(cs, 'GloryPaladin', 10);

    // Registration seam: the dispatcher finds Undying Sentinel in ZERO_HP_INTERCEPTORS,
    // feeds it the playerComputed from options.characters (level 15 → heal 1 + 3x15 = 46
    // proves the threading), and returns its bytes verbatim under the registration's
    // name — damage fully annulled (oldHp retained, 10 rolled off).
    expect(result).toMatchObject({
      intercepted: true,
      interceptedFeature: 'Undying Sentinel',
      finalDamage: 0,
      damageDealt: 10,
      oldHp: 10,
      newHp: 46,
    });

    // The rescue's merged write ran inside the damage flow under the caller's
    // campaignName. Exact six-key shape + verbatim hp_change row are owned by
    // undyingSentinelService.merged-intercept-write.test.js — not re-driven here.
    expect(setRuntimeBatch).toHaveBeenCalledWith('GloryPaladin', expect.objectContaining({
      currentHitPoints: 46,
      undyingSentinelUsed: true,
    }), campaignName);

    // The intercept early-return short-circuits death handling and the flow's own
    // damage log: exactly ONE row (the service's rescue line — no duplicate damage
    // row from the dispatcher), and the revival notifies the UI.
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'combat-summary-updated' }));
    dispatchSpy.mockRestore();
  });

  it('stays silent above 0 — a non-lethal hit on a Sentinel-holder does not fire the interceptors or burn the latch', async () => {
    getRuntimeValue.mockImplementation(store({
      'GloryPaladin.currentHitPoints': 5,
      'GloryPaladin.hitPoints': 150,
    }));

    const cs = { round: 1, creatures: [makeCreature('GloryPaladin', 5)] };
    const result = await apply(cs, 'GloryPaladin', 3);

    // The wasAlive && isNowUnconscious gate holds: normal damage shape, no interception.
    expect(result).toMatchObject({ oldHp: 5, newHp: 2, finalDamage: 3 });
    expect(result.intercepted).toBeUndefined();
    expect(result.interceptedFeature).toBeUndefined();

    // No rescue write, no latch burn, no rescue log row.
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ sourceName: 'Undying Sentinel' }));
  });
});