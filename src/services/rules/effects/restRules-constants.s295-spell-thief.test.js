// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:53:50
// S295 (shared-key rest-re-arm integrity census): the 2024 Rogue > Arcane
// Trickster lv17 'Spell Thief' row is a LONG-REST-ONLY face — disk authors
// automation.oncePerLongRest:true + "Once per Long Rest" (2024 PHB
// p.132-133, book-verified), spellThiefHandler refuses with "Recharges after
// a Long Rest" (pool default 1), and the Long Rest lane re-arms it via the
// dedicated resetSpellThiefTracking (=1) plus the LONG_REST_RESOURCES batch
// null. The key was WRONGLY registered in SHORT_REST_RESOURCES — the
// unconditional fan-out re-armed the spent use at a Short Rest the
// disk/book deny (CLA-048 law: a long-rest-only key must NOT ride that
// array). Edition-EXCLUSIVE key (2024-only — no 5e 'Spell Thief' row, no 5e
// lane writes it), so plain removal — not a ruleset gate (the S294 shape) —
// is the fix. These pins prove both directions: the spent use SURVIVES a
// Short Rest with ZERO writes; the Long Rest batch re-arms it (null -> the
// handler's default-1 gate: `storedUses != null ? Number(storedUses) : 1`).
// Sibling ownership (do NOT re-pin here): the =1 dedicated-reset override for
// reaction-holders is restRules-longRest.test.js ('Spell Thief'); the
// cross-store caster-block prune is restRules-longRest-special.test.js; the
// handler's spend/refusal gates are spellThiefHandler.test.js. The canon row
// pin below is the ONLY disk pin of the 2024 classes.json Spell Thief row.
// Mock surface mirrors the cla048/cla096/cla099/cla130/cla140 constants-lane pattern.
import { describe, it, expect, vi, beforeEach } from 'vitest';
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
const CHARACTER = 'ArcaneTricksterRogue';
const LATCH = 'spellThiefUses';
// The spent shape spellThiefHandler writes on the steal (currentCount - 1 = 0).
const SPENT_LATCHES = { [LATCH]: 0 };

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
    hitPoints: 133,
    level: 17,
    proficiency: 6,
    class: { name: 'Rogue', major: { name: 'Arcane Trickster' } },
    abilities: [{ name: 'Dexterity', bonus: 4 }, { name: 'Intelligence', bonus: 3 }],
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

describe('S295 Spell Thief rest-latch behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(undefined);
  });

  it('canon: 2024 classes.json authors Spell Thief as once-per-LONG-rest only', () => {
    const feature = findFeature(classes2024, 'Spell Thief');
    expect(feature?.automation?.oncePerLongRest).toBe(true);
    expect(feature?.description).toContain('Once per Long Rest');
  });

  it('spent latch survives a Short Rest with ZERO writes — re-arm stays closed', async () => {
    stubSpentLatches();

    await applyShortRest(makeStats(), CAMPAIGN);

    const updates = batchFor(CHARACTER);
    expect(updates, `${LATCH} must not re-arm on a Short Rest`).not.toHaveProperty(LATCH);
    // Value-agnostic direct-write guard: a dedicated-helper regression would
    // write the re-arm value (null), which expect.anything() would miss.
    const directWrites = vi.mocked(setRuntimeValue).mock.calls
      .filter(c => c[0] === CHARACTER && c[1] === LATCH);
    expect(directWrites, 'no direct setRuntimeValue write may touch the latch at a Short Rest').toHaveLength(0);
  });

  it('applyLongRest re-arms the spent latch in the atomic batch (null = re-armed for the handler default-1 gate)', async () => {
    stubSpentLatches();

    await applyLongRest(makeStats(), CAMPAIGN);

    const updates = batchFor(CHARACTER);
    expect(updates[LATCH], 'spent spellThiefUses must be re-armed at Long Rest').toBeNull();
  });
});