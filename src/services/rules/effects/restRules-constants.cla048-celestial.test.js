// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// CLA-048: 2024 races.json Celestial Revelation is recharge:'long_rest' only —
// a spent `_celestialRevelationUses` counter (0) must SURVIVE a Short Rest
// (Short Rest re-armed the latch live) and be nulled by the Long Rest atomic
// batch (null = re-armed: the handler gate reads `stored ?? auto.usesMax`,
// gate contract owned by celestialRevelationHandler.test.js).
// Heavenly Wings (BUG fix 2026-12-03) stamps the CLA-096 once-per-Long-Rest
// flag 'heavenlyWingsUsed' directly at commit time; the CLA-130 rule — a
// stamped latch missing from the LONG_REST reset list dies permanently — is
// pinned here behaviorally (survives SR / nulled at LR), so the array
// membership assertions the lane used to carry are redundant.
// Full-set fan-out mechanics (every registered key nulled in one batch) are
// owned by restRules-longRest/shortRest.test.js; these single-key tests are
// the registration membership proofs for the two latches above.
// Mock surface mirrors the cla096/cla099/cla130/cla140 constants-lane pattern.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import races2024 from '../../../../public/data/2024/races.json' with { type: 'json' };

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

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  clearAllConcentrations: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js', () => ({
  grantCelestialResilience: vi.fn(() => null),
  // automation/index.js imports handle + confirm/skip statically — mock full surface
  handle: vi.fn(() => null),
  confirmCelestialResilience: vi.fn(() => null),
  skipCelestialResilience: vi.fn(() => null),
}));

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibility: vi.fn(),
  endGreaterInvisibility: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

import { applyShortRest, applyLongRest } from './restRules.js';
import { getRuntimeValue, setRuntimeBatch, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const CHARACTER = 'AasimarSorc';
// The two long-rest-only latches this race owns, in their SPENT shapes: the
// uses counter celestialRevelationHandler spends to 0, and the Heavenly Wings
// once-per-rest flag stamped true at commit.
const SPENT_LATCHES = {
  _celestialRevelationUses: 0,
  heavenlyWingsUsed: true,
};

function findFeature(node, name) {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findFeature(item, name);
      if (found) return found;
    }
    return null;
  }
  if (node && typeof node === 'object') {
    if (node.name === name && node.automation) return node;
    for (const value of Object.values(node)) {
      const found = findFeature(value, name);
      if (found) return found;
    }
  }
  return null;
}

function makeStats(overrides = {}) {
  return {
    name: CHARACTER,
    hitPoints: 24,
    level: 3,
    proficiency: 2,
    class: { name: 'Sorcerer' },
    abilities: [{ name: 'Charisma', bonus: 4 }],
    ...overrides,
  };
}

function batchFor(name) {
  const call = vi.mocked(setRuntimeBatch).mock.calls.find(c => c[0] === name);
  expect(call, 'rest lane must fire one atomic batch for the character').toBeTruthy();
  return call[1];
}

function stubSpentLatches() {
  vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
    Object.hasOwn(SPENT_LATCHES, key) ? SPENT_LATCHES[key] : undefined);
}

describe('CLA-048 Celestial Revelation rest-latch behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(undefined);
  });

  it('canon: 2024 races.json recharges Celestial Revelation on a Long Rest only', () => {
    const feature = findFeature(races2024, 'Celestial Revelation');
    expect(feature?.automation?.recharge).toBe('long_rest');
  });

  it('spent latches survive a Short Rest with ZERO writes — re-arm stays closed', async () => {
    stubSpentLatches();

    await applyShortRest(makeStats(), CAMPAIGN);

    const updates = batchFor(CHARACTER);
    for (const key of Object.keys(SPENT_LATCHES)) {
      expect(updates, `${key} must not re-arm on a Short Rest`).not.toHaveProperty(key);
      expect(setRuntimeValue).not.toHaveBeenCalledWith(CHARACTER, key, expect.anything(), CAMPAIGN);
    }
  });

  it('applyLongRest nulls both spent latches in the atomic batch (null = re-armed for the gate)', async () => {
    stubSpentLatches();

    await applyLongRest(makeStats(), CAMPAIGN);

    const updates = batchFor(CHARACTER);
    for (const [key, spent] of Object.entries(SPENT_LATCHES)) {
      expect(updates[key], `spent ${key} (${spent}) must be nulled at Long Rest`).toBeNull();
    }
  });
});
