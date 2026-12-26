// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * mazeHandler EDGE lane — half of the maze pair (spells/):
 *
 *   #  mazeHandler.test.js — MAIN: handle() refusals (incl. string-form
 *      invisible DENY), full activation telemetry, removeMazeEffect +
 *      isMazeBlocked truth tables.
 *   ✔ THIS FILE — the edge guards main does not:
 *      - addEntry rejection: the two cast-lane log calls carry .catch
 *        guards — a failing log write must not break the banishment.
 *      - vision-gate ALLOW (truesight / blindsight) + the object-shaped
 *        invisible-condition parse ({ key: 'invisible' }).
 *      - caster absent from the combat context: banishment still applies,
 *        no concentration is logged (the `if (casterCreature)` guard).
 *
 * Posture mirrors main: fake in-memory runtime store; expirations and
 * concentrationService are mocked (the mock is what lets this lane assert the
 * concentration-skip); storeSpellLastAttack and clauseDurationClock run real.
 * Escape-lane law — the DC 20 Study reroll at the initiative seam is
 * opportunistic modelling of the on-turn Study action, NOT the only ender
 * (concentration loss and the 10-minute duration also end the maze; owner
 * rulings W10/Q6 2026-11-29/30) — is pinned in
 * createRollConditionSaveHandler.test.jsx; the dead handleEscape and
 * isCreatureTrappedInMaze twins were retired in that sweep. No game timers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './mazeHandler.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 15,
    proficiency: 6,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
    spellAbilities: { saveDc: 17 },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Maze',
    automation: { type: 'maze', saveDc: 'ability', ...automation },
  };
}

// Fake campaign store behind the mocked runtime store: maze rows land via
// writeTargetEffectsBucket → setRuntimeValue('campaign', 'targetEffects', …);
// per-creature conditions/meta land via their setRuntimeValue keys.
function setupStore() {
  const store = { targetEffects: [], conditions: {}, conditionMeta: {} };
  runtimeState.getRuntimeValue.mockImplementation((creatureName, key, _campaign) => {
    if (key === 'targetEffects') return store.targetEffects;
    if (key === 'activeConditions') return store.conditions[creatureName] || [];
    if (key === 'activeConditionMeta') return store.conditionMeta[creatureName] || {};
    return null;
  });
  runtimeState.setRuntimeValue.mockImplementation((creatureName, key, value, _campaign) => {
    if (key === 'targetEffects') store.targetEffects = value;
    if (key === 'activeConditions') store.conditions[creatureName] = value;
    if (key === 'activeConditionMeta') store.conditionMeta[creatureName] = value;
  });
  return store;
}

function mockCastableGoblinTarget(goblinOverrides = {}, casterOverrides = {}) {
  damageUtils.getCombatContext.mockResolvedValue({
    creatures: [
      { name: 'Goblin', type: 'monster', conditions: [], abilities: { INT: { bonus: 0 } }, proficiency: 0, ...goblinOverrides },
      { name: 'TestCaster', type: 'player', conditions: [], abilities: { INT: { bonus: 4 }, CON: { bonus: 2 } }, proficiency: 6, ...casterOverrides },
    ],
    players: [{ name: 'TestCaster' }],
  });
  targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
}

describe('mazeHandler.handle - addEntry rejection resilience', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('still banishes when the cast-lane log writes reject', async () => {
    mockCastableGoblinTarget();
    const store = setupStore();
    logService.addEntry.mockRejectedValue(new Error('log service down'));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // The .catch guards on both cast-lane log calls absorb the rejection —
    // the banishment itself still completes in the store. (B2-3: two calls —
    // the fabricated save_result row is retired; a no-save spell logs no save.)
    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('banished to a labyrinthine demiplane');
    expect(store.targetEffects).toEqual([
      expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 }),
    ]);
    expect(store.conditions['Goblin']).toContain('incapacitated');
    // Both cast-lane log calls were still ATTEMPTED (and their rejections
    // absorbed by .catch) — guards the test can't pass by logging nothing.
    expect(logService.addEntry).toHaveBeenCalledTimes(2);
  });
});

describe('mazeHandler.handle - vision gate', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  // Each sense unlocks the gate through its own hasSense leg — removing the
  // blindsight check alone would still pass a truesight-only test, so both
  // are pinned independently. (DENY with neither sense is in main.)
  it.each(['Truesight', 'Blindsight'])('banishes an invisible target when the caster has %s', async (sense) => {
    mockCastableGoblinTarget(
      { conditions: ['invisible'] },
      { senses: [{ name: sense }] },
    );
    const store = setupStore();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('banished to a labyrinthine demiplane');
    expect(store.targetEffects).toEqual([
      expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster' }),
    ]);
    expect(store.conditions['Goblin']).toContain('incapacitated');
  });

  // Object-shaped condition entries parse via `typeof c === 'object' ?
  // String(c.key || c)` — main covers the string-form DENY.
  it('refuses an invisible target whose condition is an object with a key property', async () => {
    mockCastableGoblinTarget({ conditions: [{ key: 'invisible', duration: '1 turn' }] }, { senses: [] });
    const store = setupStore();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe("Goblin is invisible. You can't see the target. Maze has no effect.");
    expect(store.targetEffects).toEqual([]);
    expect(store.conditions['Goblin']).toBeUndefined();
  });
});

describe('mazeHandler.handle - caster absent from combat context', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('still banishes and applies incapacitated, but logs no concentration', async () => {
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Goblin', type: 'monster', conditions: [], abilities: { INT: { bonus: 0 } }, proficiency: 0 },
      ],
      players: [{ name: 'TestCaster' }],
    });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    const store = setupStore();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('banished to a labyrinthine demiplane');
    expect(store.targetEffects).toEqual([
      expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster' }),
    ]);
    expect(store.conditions['Goblin']).toContain('incapacitated');
    // The `if (casterCreature)` guard: a caster the combat context does not
    // know gets no concentration entry.
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
  });
});