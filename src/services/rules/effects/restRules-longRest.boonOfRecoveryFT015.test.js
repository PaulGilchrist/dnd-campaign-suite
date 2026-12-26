// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// FT-015 Boon of Recovery (Last Stand) long-rest recharge — the SEAM lane.
// Stateful runtime-store fake: pins the latch key CONTRACT across the write
// side (restRules-longRest.js resetFlags) and the read side
// (boonOfRecoveryService.checkBoonOfRecoveryLastStand). Both ends have
// stronger unit censuses elsewhere, so ONLY this round trip fails if either
// side renames the latch key or the long-rest reset is dropped.
//
// Owners cited, NOT re-driven here:
// - consumer functional bytes (1+floor(maxHp/2) heal, six-key merged batch
//   shape, spent-latch silence with zero writes/POSTs, missing-maxHp throw)
//   → features/boonOfRecoveryService.merged-intercept-write.test.js
// - prayerOfHealingAffected LR re-arm + short-rest absence
//   → restRules-longRest.sp091-prayer-latch.test.js
// - interceptor dispatch registration → combat/applyDamage.lastStand.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyLongRest } from './restRules.js';
import { checkBoonOfRecoveryLastStand } from '../features/boonOfRecoveryService.js';

const { store } = vi.hoisted(() => ({ store: new Map() }));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn((name, key) => store.get(`${name}.${key}`)),
  setRuntimeValue: vi.fn((name, key, value) => {
    store.set(`${name}.${key}`, value);
    return Promise.resolve();
  }),
  setRuntimeBatch: vi.fn((name, data) => {
    for (const [k, v] of Object.entries(data)) store.set(`${name}.${k}`, v);
  }),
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

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
}));

import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const NAME = 'Disciplined_Monk';
const CAMPAIGN = 'test-campaign';

function makePlayerStats() {
  return {
    name: NAME,
    level: 20,
    hitPoints: 100,
    proficiency: 6,
    abilities: [{ name: 'Charisma', bonus: 4 }],
    automation: {
      actions: [], bonusActions: [], reactions: [], specialActions: [], passives: [],
    },
  };
}

describe('FT-015 long rest recharges Boon of Recovery (Last Stand)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
  });

  it('a long rest re-arms a spent Last Stand: the consumer\'s next drop-to-0 intercept fires again', async () => {
    // RAW (FT-015 Boon of Recovery): "Once you use this benefit, you can't
    // use it again until you finish a Long Rest" — the long rest is the ONLY
    // recharge seam, and this is the one lane driving both ends of it.
    store.set(`${NAME}.boonOfRecoveryLastStandUsed`, true); // spent in combat
    store.set(`${NAME}.hitPoints`, 100);

    await applyLongRest(makePlayerStats(), CAMPAIGN);
    // The re-arm is only meaningful over a SPENT latch: the seed above is
    // true, so this fails if the reset drops or renames the key.
    expect(store.get(`${NAME}.boonOfRecoveryLastStandUsed`)).toBe(false);

    const result = checkBoonOfRecoveryLastStand(
      { name: NAME, type: 'player', currentHp: 0 },
      { allFeatures: [{ name: 'Last Stand' }] },
      CAMPAIGN
    );
    expect(result).toMatchObject({ intercepted: true, newHp: 51 }); // 1 + floor(100/2)
    expect(store.get(`${NAME}.currentHitPoints`)).toBe(51);
  });

  it('long rest re-arms each one-shot latch exactly once with byte-exact false+skipSync', async () => {
    await applyLongRest(makePlayerStats(), CAMPAIGN);

    // CLA-130 rule: a latch missing from the LR reset lists never re-arms.
    // Per-key full-set equality over the write log — catches a dropped reset,
    // a duplicate, a truthy stamp, or a lost skipSync flag (SSE-echo contract:
    // the server already holds the state). Order-independent: the reset order
    // of independent keys is not behavior.
    const latchKeys = ['undyingSentinelUsed', 'relentlessEnduranceUsed', 'boonOfFateUsed', 'boonOfRecoveryLastStandUsed'];
    for (const key of latchKeys) {
      const writes = setRuntimeValue.mock.calls.filter(([, k]) => k === key);
      expect(writes).toEqual([[NAME, key, false, CAMPAIGN, true]]);
    }
  });
});