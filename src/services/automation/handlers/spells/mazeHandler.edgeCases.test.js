// @maintained-by-ai 2026-10-17
/**
 * mazeHandler edge-case lane — FIRST of the maze TRIO (spells/):
 *
 *   #  mazeHandler.test.js — MAIN: core handle() validation + activation
 *      telemetry, removeMazeEffect + isMazeBlocked truth tables (the dead
 *      isCreatureTrappedInMaze export + its pins retired before this file was
 *      trimmed — W7=A sweep 2026-11-30).
 *   ✔ THIS FILE — handle() edge-case guards: addEntry rejection resilience
 *      (the .catch guards on the cast-lane logService calls), the vision-gate
 *      ALLOW branches (truesight/blindsight) and object-shaped invisible
 *      conditions, null casterCreature (concentration guard).
 *
 * Q6 TRIM (owner ruling 2026-11-29): the dead action-chip escape twin
 * handleEscape (maze_escape dispatch key purged by fix#38) is DELETED; this
 * lane's three handleEscape describes (addEntry-rejection escape, the trio's
 * deterministic state-clearing pin, missing-shape/DC-default guards) retired
 * with it. The escape state-clearing and log-rejection LAWS migrated FIRST to
 * the sole live escape seam — see "Q6 escape-law migration legs" in
 * createRollConditionSaveHandler.test.jsx. The sp080 suite that pinned the
 * caster-concentration release retired in the same change; its canon lives in
 * that migration block too (SP-080: escape ENDS the spell — release, not
 * retention).
 *
 * Cross-file notes (verified 2026-11-29):
 *   - storeSpellLastAttack/addExpiration/addConcentration run real against the
 *     mocked runtime store (same posture as main).
 *   - Maze is a no-save automatic trap. Owner ruling W10 (2026-11-30): on its
 *     turn the creature uses its action to Study (DC 20 INT Investigation); the
 *     engine's badge reroll at the initiative seam is the opportunistic
 *     modeling of that choice, NOT the only ender — caster concentration loss
 *     and the 10-minute duration also end the maze. No game timers.
 *   - isCreatureTrappedInMaze was a dead export (no production callers ever:
 *     automation/index.js registers maze→handle only; isMazeBlocked is consumed
 *     by attackBlockers/blockChecks/attackRollHousekeeping; removeMazeEffect by
 *     createRollConditionSaveHandler). Confirmed dead twin of the
 *     banishment/forcecage/imprisonment trapped predicates — DELETED
 *     2026-11-30 under the owner ruling W7=A that closed the sign-off queue.
 *     Not covered in this lane.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './mazeHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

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

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', conditions: [], abilities: { INT: { bonus: 0 }, WIS: { bonus: 0 } }, proficiency: 0 },
    { name: 'Orc', type: 'monster', conditions: [], abilities: { INT: { bonus: 1 }, WIS: { bonus: 0 } }, proficiency: 0 },
    { name: 'TestCaster', type: 'player', conditions: [], abilities: { INT: { bonus: 4 }, CON: { bonus: 2 } }, proficiency: 6 },
  ],
  players: [{ name: 'TestCaster' }],
  placedItems: [],
};

describe('mazeHandler.handle - addEntry error handling', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('handles addEntry rejection gracefully during activation', async () => {
    let currentTargetEffects = [];
    let currentConditions = {};
    let currentConditionMeta = {};

    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(17);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    runtimeState.getRuntimeValue.mockImplementation((creatureName, key, _campaign) => {
      if (key === 'targetEffects') return currentTargetEffects;
      if (key === 'activeConditions') return currentConditions[creatureName] || [];
      if (key === 'activeConditionMeta') return currentConditionMeta[creatureName] || {};
      return null;
    });
    runtimeState.setRuntimeValue.mockImplementation((creatureName, key, value, _campaign) => {
      if (key === 'targetEffects') currentTargetEffects = value;
      if (key === 'activeConditions') currentConditions[creatureName] = value;
      if (key === 'activeConditionMeta') currentConditionMeta[creatureName] = value;
    });
    logService.addEntry.mockRejectedValue(new Error('Log service error'));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain('banished to a labyrinthine demiplane');
    expect(currentTargetEffects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20, concentration: true }),
      ]),
    );
    expect(currentConditions['Goblin']).toContain('incapacitated');
  });
});

describe('mazeHandler.handle - truesight/blindsight', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  for (const sense of ['Truesight', 'Blindsight']) {
    it(`allows maze when target is invisible but caster has ${sense.toLowerCase()}`, async () => {
      let currentTargetEffects = [];
      let currentConditions = {};
      let currentConditionMeta = {};

      const combatContext = {
        creatures: [
          { name: 'Goblin', type: 'monster', conditions: ['invisible'], abilities: { INT: { bonus: 0 } }, proficiency: 0 },
          { name: 'TestCaster', type: 'player', conditions: [], abilities: { INT: { bonus: 4 }, CON: { bonus: 2 } }, senses: [{ name: sense }], proficiency: 6 },
        ],
        players: [{ name: 'TestCaster' }],
      };
      damageUtils.getCombatContext.mockResolvedValue(combatContext);
      targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
      savePrompt.buildSaveDc.mockReturnValue(17);
      runtimeState.getRuntimeValue.mockImplementation((creatureName, key, _campaign) => {
        if (key === 'targetEffects') return currentTargetEffects;
        if (key === 'activeConditions') return currentConditions[creatureName] || [];
        if (key === 'activeConditionMeta') return currentConditionMeta[creatureName] || {};
        return null;
      });
      runtimeState.setRuntimeValue.mockImplementation((creatureName, key, value, _campaign) => {
        if (key === 'targetEffects') currentTargetEffects = value;
        if (key === 'activeConditions') currentConditions[creatureName] = value;
        if (key === 'activeConditionMeta') currentConditionMeta[creatureName] = value;
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('banished to a labyrinthine demiplane');
      expect(currentConditions['Goblin']).toContain('incapacitated');
    });
  }

  // Object-shaped condition entries: isTargetInvisibleButUnseen parses
  // `typeof c === 'object' ? String(c.key || c)` — main covers string form.
  it('refuses maze when target invisible condition is an object with key property', async () => {
    const combatContext = {
      creatures: [
        { name: 'Goblin', type: 'monster', conditions: [{ key: 'invisible', duration: '1 turn' }], abilities: { INT: { bonus: 0 } }, proficiency: 0 },
        { name: 'TestCaster', type: 'player', conditions: [], abilities: { INT: { bonus: 4 }, CON: { bonus: 2 } }, senses: [], proficiency: 6 },
      ],
      players: [{ name: 'TestCaster' }],
    };
    damageUtils.getCombatContext.mockResolvedValue(combatContext);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    savePrompt.buildSaveDc.mockReturnValue(17);
    runtimeState.getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('can\'t see the target');
  });

  // casterCreature absent from combat → `if (casterCreature)` guard must skip
  // addConcentration without throwing; banishment itself still applies.
  it('returns popup when casterCreature is null (no concentration logged)', async () => {
    let currentTargetEffects = [];
    let currentConditions = {};

    const combatContext = {
      creatures: [
        { name: 'Goblin', type: 'monster', conditions: [], abilities: { INT: { bonus: 0 } }, proficiency: 0 },
      ],
      players: [{ name: 'TestCaster' }],
    };
    damageUtils.getCombatContext.mockResolvedValue(combatContext);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    savePrompt.buildSaveDc.mockReturnValue(17);
    runtimeState.getRuntimeValue.mockImplementation((creatureName, key, _campaign) => {
      if (key === 'targetEffects') return currentTargetEffects;
      if (key === 'activeConditions') return currentConditions[creatureName] || [];
      return null;
    });
    runtimeState.setRuntimeValue.mockImplementation((creatureName, key, value, _campaign) => {
      if (key === 'targetEffects') currentTargetEffects = value;
      if (key === 'activeConditions') currentConditions[creatureName] = value;
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('banished to a labyrinthine demiplane');
    expect(currentTargetEffects).toHaveLength(1);
  });
});
