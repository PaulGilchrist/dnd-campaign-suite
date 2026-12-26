// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// BUG CLA-130 rest-lane lock: 2024 Paladin lv5 Faithful Steed (classes.json
// free_spell uses:1 recharge:"long_rest") spends `_Faithful_Steed_freeCastCount`
// to 0 via spellPreparationService.adjustRechargeCounter. The spent 0 must
// SURVIVE a Short Rest with zero writes and be null-re-armed by the Long Rest
// atomic batch (null = available: featureFreeCastCount `stored ?? uses` fallback
// re-arms the Free Cast badge). Family rule (CLA-096/099/130): every feature-keyed
// `_<Feature>_freeCastCount` latch derived from disk class data must re-arm in the
// LR batch or the free use dies permanently — pinned here as the disk-scanned
// FAMILY proof (a latch missing from LONG_REST_RESOURCES is invisible to the
// registry loop in restRules-longRest.test.js, which only iterates registered
// keys; gated-owner skips and the setRuntimeValue writer lanes are owned there
// too). Badge-authorization semantics are owned by
// spellPreparationService.cla130-faithful-steed.test.js; the summon spawn lane by
// findSteedSummon.test.js (#1156 family). This file pins ONLY the rest-lane bytes.
// Mock surface mirrors sibling cla048/cla096/cla099/cla140 rest-lane tests verbatim.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import classes5e from '../../../../public/data/classes.json' with { type: 'json' };
import classes2024 from '../../../../public/data/2024/classes.json' with { type: 'json' };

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
const STEED_LATCH = '_Faithful_Steed_freeCastCount';

function makeStats() {
  return {
    name: 'ElderPaladin',
    hitPoints: 133,
    level: 20,
    proficiency: 6,
    class: { name: 'Paladin' },
    abilities: [{ name: 'Charisma', bonus: 4 }],
  };
}

function batchFor(name) {
  const call = setRuntimeBatch.mock.calls.find(c => c[0] === name);
  expect(call, `${name} rest lane must fire one atomic batch`).toBeTruthy();
  return call[1];
}

// Enumerate every feature-keyed `_<Feature>_freeCastCount` latch a free_spell +
// long-rest-recharge automation row in a class database can stamp at cast time.
function freeCastLatchKeys(classes) {
  const keys = new Set();
  const scan = (feature) => {
    const autos = Array.isArray(feature?.automation) ? feature.automation : [feature?.automation].filter(Boolean);
    for (const a of autos) {
      if (a?.type !== 'free_spell' || a?.perSpellTracking) continue;
      if (a.uses == null && a.uses_expression == null) continue;
      if (!String(a.recharge || '').includes('long_rest')) continue;
      keys.add(`_${String(feature.name).replace(/\s+/g, '_')}_freeCastCount`);
    }
  };
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node && typeof node === 'object') {
      if (node.name && node.automation) scan(node);
      Object.values(node).forEach(walk);
    }
  };
  walk(classes);
  return keys;
}

describe('CLA-130 Faithful Steed free-cast latch rest-lane contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(undefined);
  });

  it('canon: 2024 classes.json Faithful Steed is a once-per-Long-Rest free Find Steed', () => {
    let feature = null;
    const walk = (node) => {
      if (feature || !node || typeof node !== 'object') return;
      if (node.name === 'Faithful Steed' && node.automation?.type === 'free_spell') { feature = node; return; }
      (Array.isArray(node) ? node : Object.values(node)).forEach(walk);
    };
    walk(classes2024);
    // Data anchor: the disk row keeps the CLA-130 shape (a once-per-Long-Rest
    // free Find Steed). The latch-key derivation is pinned by the family scan
    // below, which derives keys from the same disk names.
    expect(feature, 'Faithful Steed free_spell row must exist in 2024 classes.json').toBeTruthy();
    expect(feature.automation.spell).toBe('Find Steed');
    expect(feature.automation.uses).toBe(1);
    expect(feature.automation.recharge).toBe('long_rest');
  });

  it('a spent latch (0) survives a Short Rest with ZERO writes — re-arm stays closed (RAW: Long Rest only)', async () => {
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      key === STEED_LATCH ? 0 : undefined);

    await applyShortRest(makeStats(), CAMPAIGN);

    const updates = batchFor('ElderPaladin');
    expect(Object.keys(updates).length, 'SR lane must still fire its own batch').toBeGreaterThan(0);
    expect(updates).not.toHaveProperty(STEED_LATCH);
    expect(setRuntimeValue.mock.calls.filter(c => c[1] === STEED_LATCH)).toHaveLength(0);
  });

  it('applyLongRest null-re-arms the whole disk-scanned _<Feature>_freeCastCount family in the atomic batch', async () => {
    await applyLongRest(makeStats(), CAMPAIGN);

    const diskKeys = [...freeCastLatchKeys(classes5e), ...freeCastLatchKeys(classes2024)];
    // Scanner health + family floor: the 5e/2024 Paladin-Warlock family (Faithful
    // Steed, Contact Patron, Misty Wanderer, Paladin's Smite, Favored Enemy) must
    // be visible to the scan so the coverage loop below cannot pass vacuously.
    expect(new Set(diskKeys).size, 'disk latch scan must see the CLA-130 family').toBeGreaterThanOrEqual(5);
    expect(diskKeys).toContain(STEED_LATCH);

    const updates = batchFor('ElderPaladin');
    for (const key of diskKeys) {
      expect(updates, `${key} must be null-re-armed or the free use dies permanently`).toHaveProperty(key, null);
    }
  });
});