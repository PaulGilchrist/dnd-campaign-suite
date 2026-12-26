// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// CLA-315 applyDamage consumer-seam lane: trigger passthrough onto campaign
// lastAttack — applyDamageToTarget(options.trigger) → stampLastAttack
// (applyDamage.js:1069, call site :1156) → buildLastAttackUpdate (:200-223):
// the explicit trigger:null default (:205) beats the existingAttack spread
// (:204) and the guarded re-stamp (:221) restores the hit's own trigger.
// Owns: the fall hit stamps trigger:'falling'; the next un-triggered hit
// writes explicit trigger:null so the spread can never leak 'falling' into
// the next hit and fail-open every matchesTrigger consumer.
//
// Owners cited, NOT re-driven here:
// - Producer (trigger:'falling' origin + chain-header seed): fallDamage.js:33-48
//   → fallDamage.test.js:47-59 ladder, :61-84 seam bytes (header pin :65-68).
//   fallDamage is the ONLY production caller that passes trigger, and it always
//   seeds the header first — the seeded shape below is the real flow.
// - Reaction consumers pressing against the stamped lastAttack:
//   damageReductionHandler.js:71-77 (matchesTrigger falling leg) → slow-fall
//   lane; featherFallHandler.js:34 → featherFallHandler.test.js.
// - Entry guards (null summary / unusable rawDamage / missing target) →
//   applyDamage.test.js:149-156.
// - B/P/S + floor resistance math → applyDamage.helpers.test.js
//   (computeDamageAfterResistances, applyDamage.js:50+) CANON.
//
// old→new map (2026-12-11 pass):
// - two tests → one consolidated narrative: seeded fall stamp exact bytes →
//   un-triggered hit null-overwrite exact bytes → HP/actualDamage accumulation
//   across both hits. The dropped leg (unseeded fall + trigger anchor) re-ran
//   the same primary-stamp branch in a shape no production caller produces,
//   without an exact-bytes pin; the passthrough falsifier lives equally in the
//   seeded shape (drop the :221 re-stamp and trigger goes null despite the
//   seeded header). The seeded secondary stamp now pins rollType:'fall'
//   spread-through — only trigger is reset, the rest of the standing record
//   carries, which is the seam's full observable contract.
// - dropped redundancy: JSON 'falling' substring check (the exact-bytes toEqual
//   already fails on any leaked key or value), rangeValidation mock
//   (applyDamage.js never imports it; the warding-bond leg early-returns on
//   the empty activeBuffs fixture), global.fetch.mockReset (the never-resolving
//   implementation survives vi.clearAllMocks).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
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
vi.mock('../../rules/features/silenceService.js', () => ({
  isCreatureInSilenceZone: vi.fn(() => false),
}));
vi.mock('../../combat/automation/automationPassives.js', () => ({
  getDamageReductionDetails: vi.fn(() => ({ total: null, sources: [] })),
  getDamageResistances: vi.fn(() => []),
}));

// addEntry → POST /log is fire-and-forget inside applyDamage; a never-resolving
// promise keeps real network calls and unhandled rejections out of the lane.
global.fetch = vi.fn(() => new Promise(() => {}));

// Store-faithful keyed runtime stub: JSON snapshots per target:key, so every
// captured lastAttack write is the point-in-time disk shape and reads between
// writes see the latest stamp (no hand-fed staleness).
let store;
let writes;

function seedStore() {
  store = new Map([
    ['Monk:currentHitPoints', 50],
    ['Monk:activeBuffs', []],
    ['Monk:activeConditions', []],
    ['Monk:tempHp', 0],
    ['Monk:arcaneWardActive', false],
    ['Monk:arcaneWardHp', 0],
  ]);
  writes = [];
}

getRuntimeValue.mockImplementation((target, key) => store.get(`${target}:${key}`));
setRuntimeValue.mockImplementation((target, key, value) => {
  // Separate clones: the journal entry stays an immutable point-in-time
  // snapshot even though source code mutates the value read back from the
  // store (recordActualDamageInLastAttack mutates existing, :602).
  writes.push({ target, key, value: JSON.parse(JSON.stringify(value ?? null)) });
  store.set(`${target}:${key}`, JSON.parse(JSON.stringify(value ?? null)));
  return Promise.resolve();
});

const cs = {
  round: 1,
  creatures: [{ name: 'Monk', type: 'player', maxHp: 50, currentHp: 50, resistances: [], immunities: [], conditions: [], template: [], concentration: null, saveBonuses: {} }],
};

const character = {
  name: 'Monk',
  computedStats: { resistances: [], immunities: [], class_levels: [], equipment: [], characterAdvancement: [], allFeatures: [], automation: { passives: [] } },
};

function lastAttackWrites() {
  return writes.filter(({ target, key }) => target === 'campaign' && key === 'lastAttack').map(w => w.value);
}

describe('applyDamageToTarget trigger passthrough (CLA-315)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedStore();
  });

  it('fall stamps trigger:falling onto lastAttack carrying the producer chain header; the next un-triggered hit writes explicit trigger:null — no spread leak', async () => {
    // Producer chain header verbatim (fallDamage.js:33-41, pinned by fallDamage.test.js:65-68)
    store.set('campaign:lastAttack', {
      attackerName: 'Falling', targetName: 'Monk', rollType: 'fall', trigger: 'falling',
      rawDamage: 0, damageApplied: false, timestamp: 1000,
    });

    // Hit 1 — the fall: the explicit-null default (:205) is restored by the
    // guarded re-stamp (:221), the header spreads through, damage lands 50 → 23.
    await applyDamageToTarget(cs, 'Monk', 27, ['bludgeoning'], { campaignName: 'test-campaign', characters: [character], attackerName: 'Falling', trigger: 'falling' });

    expect(lastAttackWrites()[0]).toEqual({
      attackerName: 'Falling', targetName: 'Monk', rollType: 'fall',
      trigger: 'falling',
      rawDamage: 27, primaryDamage: 27, primaryDamageType: 'bludgeoning',
      secondaryDamage: null, secondaryDamageType: null,
      damageTypes: ['bludgeoning'],
      weaponType: 'melee', isUnarmedStrike: false,
      damageApplied: true,
      timestamp: expect.any(Number),
    });
    expect(store.get('Monk:currentHitPoints')).toBe(23);

    // Hit 2 — an un-triggered slash ORGANICALLY consumes the fall stamp as
    // existingAttack: the explicit trigger:null must beat the spread, while the
    // fall's standing record (chain header, primary leg, actualDamage) carries.
    const writesAfterFall = writes.length;
    await applyDamageToTarget(cs, 'Monk', 5, ['slashing'], { campaignName: 'test-campaign', characters: [character], attackerName: 'Orc' });

    const stamp = writes.slice(writesAfterFall).filter(({ target, key }) => target === 'campaign' && key === 'lastAttack')[0].value;
    expect(stamp).toEqual({
      attackerName: 'Orc', targetName: 'Monk', rollType: 'fall',
      trigger: null,
      rawDamage: 5, primaryDamage: 27, primaryDamageType: 'bludgeoning',
      secondaryDamage: 5, secondaryDamageType: 'slashing',
      damageTypes: ['slashing'],
      weaponType: 'melee', isUnarmedStrike: false,
      damageApplied: true,
      actualDamage: 27, // carried via spread from the fall's standing record
      timestamp: expect.any(Number),
    });
    // Both hits landed: 50 → 23 → 18; the secondary leg accumulates
    // actualDamage 27+5, and the standing record reads trigger:null so every
    // matchesTrigger consumer fails CLOSED, not open.
    expect(store.get('Monk:currentHitPoints')).toBe(18);
    expect(store.get('campaign:lastAttack')).toMatchObject({ trigger: null, actualDamage: 32 });
  });
});
