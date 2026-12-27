// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:21:30
// Healer-feat tend latch re-arm — the SP-091 Prayer-of-Healing twin
// (restRules-longRest.sp091-prayer-latch.test.js), but the 5e feats.json
// benefit-2 disk text names BOTH rest seams ("The creature can't regain hit
// points from this feat again until it finishes a short or long rest"), so
// this file owns BOTH directions for the tended creature's own-store latch
// (healingHandler.js HEALER_KIT_TENDED_KEY 'healerKitTended'; the writer/gate
// side is owned by healingHandler.healerKit.test.js — no round trip
// duplicated here):
//   - SHORT rest: SHORT_REST_NULL_FLAG_KEYS (restRules-shortRest.js) nulls the
//     key in the resting creature's atomic batch.
//   - LONG rest: the resetFlags batch (restRules-longRest.js, beside
//     prayerOfHealingAffected) nulls it with one skipSync write.
// The consumer gate reads the latch truthily (healingHandler.js
// healerKitLatchRefusal), so a delete would silently clear it — the delete
// lane is pinned empty too.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyLongRest, applyShortRest } from './restRules.js';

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

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
}));

import { setRuntimeValue, setRuntimeBatch, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const NAME = 'TendedAlly';
const TEND_KEY = 'healerKitTended';

function makePlayerStats(overrides = {}) {
  return {
    name: NAME,
    level: 5,
    hitPoints: 40,
    proficiency: 3,
    abilities: [{ name: 'Constitution', bonus: 2 }],
    automation: {
      actions: [], bonusActions: [], reactions: [], specialActions: [], passives: [],
    },
    ...overrides,
  };
}

// Arity-safe filter over every store write for the tend latch key.
const tendWrites = () =>
  setRuntimeValue.mock.calls.filter(([, key]) => key === TEND_KEY);

describe('Healer-feat tend latch lifecycle (healerKitTended)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('long rest re-arms the latch: one byte-exact null+skipSync write, never a truthy stamp', async () => {
    await applyLongRest(makePlayerStats(), CAMPAIGN);

    // Full-set equality over all latch-key writes on the resting creature's
    // store: catches a dropped reset, duplicate re-arm, truthy stamp, or a
    // lost skipSync flag (SSE-echo contract — server already holds the state).
    expect(tendWrites()).toEqual([
      [NAME, TEND_KEY, null, CAMPAIGN, true],
    ]);
  });

  it('short rest re-arms the latch in the atomic batch (the disk text names both seams)', async () => {
    await applyShortRest(makePlayerStats(), CAMPAIGN);

    // Non-vacuous bait: the short-rest batch lane ran and actively resets the
    // adjacent boonOfFateUsed latch — the tend row rides the same batch.
    // Merged over EVERY NAME batch call, so a future batch split cannot
    // smuggle the key past the check.
    const updates = Object.assign(
      {},
      ...setRuntimeBatch.mock.calls
        .filter(([name]) => name === NAME)
        .map(([, batch]) => batch)
    );
    expect(updates.boonOfFateUsed).toBe(false);
    expect(updates[TEND_KEY]).toBe(null);
    // The consumer gate reads the latch truthily — pin the delete lane empty too.
    expect(
      deleteRuntimeKey.mock.calls.filter(([, key]) => key === TEND_KEY),
      `${TEND_KEY} must not be deleted outside the rest batches`
    ).toHaveLength(0);
  });
});