// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-388 lane: the ONLY tripwire pinning `_Wild_Companion_freeCast` REGISTRATION.
// The grant is stamped by WildCompanionModal.jsx (:43/:60, paid-but-unspent Find
// Familiar array after expending a slot or a Wild Shape use) and re-armed to null by
// the generic LONG_REST_RESOURCES batch (restRules-constants.js:282) — "the familiar
// disappears when you finish a Long Rest" (2024 classes.json Druid lv2).
// Why this lane is NOT subsumed by the base full-set proof (#1312): the base loop
// (restRules-longRest.test.js:174) iterates getLongRestResources() itself, so
// DE-REGISTERING the key makes it pass vacuously; and the cla130 disk scanner skips
// this row (no uses/recharge — restRules-constants.cla130-faithful-steed.test.js:102-103)
// while the key lacks the `_freeCastCount` suffix its filter uses (:104). The disk
// row's exact bytes + latch-key derivation are drift-pinned stronger (load-time throw)
// in spellPreparationService.wildCompanion.test.js:112-127 — NOT re-asserted here.
// The base lane cites this file as CLA-388 owner (restRules-longRest.test.js:16-17).
// Consume-side (badge prep / clear on cast) is owned by
// spellPreparationService.wildCompanion.test.js and WildCompanionModal.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getLongRestResources } from './restRules-constants.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeBatch: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
}));

vi.mock('./expirations.js', () => ({
  clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../combat/conditions/exhaustionRules.js', () => ({
  getLevelAfterLongRest: vi.fn((level) => Math.max(0, level - 1)),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
  clearAllConcentrations: vi.fn(),
}));

vi.mock('../../automation/handlers/class-warlock/celestialResilienceHandler.js', () => ({
  grantCelestialResilience: vi.fn(() => null),
  // automation/index.js imports handle + confirm/skip statically — mock full surface
  handle: vi.fn(() => null),
  confirmCelestialResilience: vi.fn(() => null),
  skipCelestialResilience: vi.fn(() => null),
}));

vi.mock('../../automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn((name, amount) => amount),
}));

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibility: vi.fn(),
  endGreaterInvisibility: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

import { applyShortRest, applyLongRest } from './restRules.js';
import { getRuntimeValue, setRuntimeBatch, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const GRANT_KEY = '_Wild_Companion_freeCast';
const PAID_GRANT = ['Find Familiar'];

function makeDruid() {
  return {
    name: 'Wild_Sage_Druid',
    hitPoints: 90,
    level: 20,
    proficiency: 6,
    class: { name: 'Druid', hit_point_die: 'd8', class_levels: [{ level: 2, wild_shape: 2 }] },
    abilities: [{ name: 'Wisdom', bonus: 5 }],
  };
}

function batchFor(name) {
  const call = setRuntimeBatch.mock.calls.find(c => c[0] === name);
  expect(call, `${name} rest lane must fire one atomic batch`).toBeTruthy();
  return call[1];
}

// Arity-safe writer-set: every standalone setRuntimeValue write of `key`.
function writeKeys(key) {
  return setRuntimeValue.mock.calls.filter(c => c[1] === key);
}

describe('CLA-388 Wild Companion Long Rest reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // vitest-4: clearAllMocks RETAINS mockImplementation — re-seed the empty store.
    vi.mocked(getRuntimeValue).mockReturnValue(undefined);
  });

  it('canon: the paid Wild Companion grant is a registered LONG_REST_RESOURCES key', () => {
    // Membership tripwire — this lane's sole reason to exist. De-registering the
    // key silently strands every paid familiar past its Long Rest (RAW violation):
    // the base batch loops whatever remains, the cla130 disk scan never derives
    // this latch, and no other test names the key.
    expect(getLongRestResources()).toContain(GRANT_KEY);
  });

  it('a paid-but-unspent grant survives a Short Rest untouched and is null-re-armed by the Long Rest batch', async () => {
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      key === GRANT_KEY ? [...PAID_GRANT] : undefined);

    // RAW: the familiar disappears only at the END of a Long Rest — SR must not
    // re-arm the grant nor spend it away.
    await applyShortRest(makeDruid(), CAMPAIGN);
    const sr = batchFor('Wild_Sage_Druid');
    expect(Object.keys(sr).length, 'SR lane must still fire its own batch').toBeGreaterThan(0);
    expect(sr).not.toHaveProperty(GRANT_KEY);
    expect(writeKeys(GRANT_KEY)).toHaveLength(0);

    vi.clearAllMocks();
    // clearAllMocks keeps implementations — re-seed the stored grant explicitly.
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      key === GRANT_KEY ? [...PAID_GRANT] : undefined);

    await applyLongRest(makeDruid(), CAMPAIGN);
    // Exact null byte in the atomic batch — null re-arm clears the familiar grant.
    expect(batchFor('Wild_Sage_Druid')).toHaveProperty(GRANT_KEY, null);
    // Reset flows ONLY through the batch — no surplus standalone write here, and
    // bait: the unregistered numeric-latch spelling must never be written (the
    // modal stamps an array grant, not a _freeCastCount latch).
    expect(writeKeys(GRANT_KEY)).toHaveLength(0);
    expect(writeKeys('_Wild_Companion_freeCastCount')).toHaveLength(0);
    expect(batchFor('Wild_Sage_Druid')).not.toHaveProperty('_Wild_Companion_freeCastCount');
  });
});
