// @maintained-by-ai 2026-12-11
/**
 * mazeHandler MAIN lane — of the maze pair (spells/):
 *
 *   ✔ THIS FILE — core handle() refusals (no context/no creatures/no target/
 *      target absent/string-form invisible DENY) + full activation telemetry
 *      (exact popup string, strict targetEffects table, same-caster maze
 *      replacement vs other casters' effects, mazeData/condition-meta writes,
 *      live storeSpellLastAttack stamp, addExpiration shape, concentration DC
 *      math, full-string cast logs), removeMazeEffect + isMazeBlocked truth
 *      tables (sole direct coverage — every other suite mocks these).
 *   #  mazeHandler.edgeCases.test.js — the edge guards: addEntry rejection,
 *      vision-gate ALLOW (truesight/blindsight), object-shaped invisible
 *      condition, caster absent from combat context.
 *
 * Escape-lane law — the DC 20 Study reroll at the initiative seam is
 * opportunistic modelling of the on-turn Study action, NOT the only ender
 * (concentration loss and the 10-minute duration also end the maze; owner
 * rulings W10/Q6 2026-11-29/30) — pinned in createRollConditionSaveHandler
 * .test.jsx. The dead handleEscape / isCreatureTrappedInMaze twins were
 * retired in that sweep (owner rulings Q6/W7=A); removeMazeEffect stays LIVE
 * (sole consumer: createRollConditionSaveHandler).
 *
 * Production liveness (verified 2026-11-29 by grep incl. dynamic dispatch and
 * automation/index.js registration):
 *   - handle → index.js maze; removeMazeEffect → createRollConditionSaveHandler.
 *   - isMazeBlocked: LIVE gate — attackBlockers.js, blockChecks.js,
 *     attackRollHousekeeping.js (mirrors isBanishmentBlocked/isImprisonment
 *     Blocked gate siblings) — full contract kept.
 *
 * Turn-based: no saves here, no game timers. storeSpellLastAttack and
 * clauseDurationClock run live against the mocked runtime store (main posture).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, removeMazeEffect, isMazeBlocked } from './mazeHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';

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

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// Post-Q6 the module imports addConcentration only — breakConcentration left
// with the retired releaseCasterMazeConcentration helper (escape release law is
// now pinned in createRollConditionSaveHandler.test.jsx).
vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 15,
    proficiency: 6,
    abilities: [{ name: 'Intelligence', totalScore: 18, bonus: 4 }, { name: 'Constitution', totalScore: 14, bonus: 2 }],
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

function mockGetRuntimeValue(targetEffects) {
  runtimeState.getRuntimeValue.mockImplementation((playerName, key, _campaign) => {
    if (key === 'targetEffects') return targetEffects;
    if (key === 'activeConditions') return [];
    if (key === 'activeConditionMeta') return {};
    return null;
  });
}

describe('mazeHandler.handle - refusals', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    ['no combat context', null],
    ['combat context with no creatures', { creatures: [] }],
  ])('returns popup when there is %s, without writing anything', async (_label, context) => {
    damageUtils.getCombatContext.mockResolvedValue(context);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('No creatures in combat. Maze has no effect.');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('returns popup when no target selected', async () => {
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    targetResolver.resolveTarget.mockResolvedValue(null);
    mockGetRuntimeValue([]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('No target selected. Maze has no effect.');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('returns popup when target not found in combat', async () => {
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ghost' } });
    mockGetRuntimeValue([]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Target "Ghost" not found in combat. Maze has no effect.');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('returns popup when target is invisible and caster lacks truesight/blindsight', async () => {
    const combatContext = {
      creatures: [
        { name: 'Goblin', type: 'monster', conditions: ['invisible'], abilities: { INT: { bonus: 0 } }, proficiency: 0 },
        { name: 'TestCaster', type: 'player', conditions: [], abilities: { INT: { bonus: 4 }, CON: { bonus: 2 } }, senses: [], proficiency: 6 },
      ],
    };
    damageUtils.getCombatContext.mockResolvedValue(combatContext);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    mockGetRuntimeValue([]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe("Goblin is invisible. You can't see the target. Maze has no effect.");
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('mazeHandler.handle - activation telemetry', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  function setupActivationStore(initialTargetEffects = []) {
    const store = {
      targetEffects: initialTargetEffects,
      conditions: {},
      conditionMeta: {},
      mazeData: {},
    };
    runtimeState.getRuntimeValue.mockImplementation((creatureName, key, _campaign) => {
      if (key === 'targetEffects') return store.targetEffects;
      if (key === 'activeConditions') return store.conditions[creatureName] || [];
      if (key === 'activeConditionMeta') return store.conditionMeta[creatureName] || {};
      if (key === 'mazeData') return store.mazeData[creatureName] || null;
      return null;
    });
    runtimeState.setRuntimeValue.mockImplementation((creatureName, key, value, _campaign) => {
      if (key === 'targetEffects') store.targetEffects = value;
      if (key === 'mazeData') store.mazeData[creatureName] = value;
      if (key === 'activeConditions') store.conditions[creatureName] = value;
      if (key === 'activeConditionMeta') store.conditionMeta[creatureName] = value;
    });
    return store;
  }

  it('banishes the target: exact popup, strict effect table, condition/meta/mazeData writes, concentration and expiration registration, full-string cast logs', async () => {
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(17);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    const store = setupActivationStore();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Maze');
    expect(result.payload.description).toBe(
      'Goblin is banished to a labyrinthine demiplane and is Incapacitated. On its turn, Goblin can use its action to Study — a DC 20 Intelligence (Investigation) check — to try to escape. The maze also ends when the caster\'s concentration ends or the 10-minute duration expires.',
    );

    // Fixed escape DC 20 on the effect (not the ability-derived save DC 17).
    expect(store.targetEffects).toEqual([
      {
        effect: 'maze',
        target: 'Goblin',
        source: 'TestCaster',
        dc: 20,
        duration: 'Concentration, up to 10 minutes',
        concentration: true,
      },
    ]);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin',
      'mazeData',
      expect.objectContaining({ casterName: 'TestCaster', dc: 20 }),
      campaignName,
    );
    expect(store.conditions['Goblin']).toEqual(['incapacitated']);
    expect(store.conditionMeta['Goblin'].incapacitated).toEqual({ dc: 20, ability: 'wis' });

    // Live storeSpellLastAttack stamp (rollback tracking, main posture).
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'lastAttack',
      expect.objectContaining({
        attackerName: 'TestCaster',
        attackName: 'Maze',
        rollType: 'spell-save',
        saveType: 'WIS',
        saveDc: 17,
        attackScope: 'single',
      }),
      campaignName,
    );

    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestCaster',
      targetName: 'Goblin',
      effects: [
        { type: 'condition', condition: 'incapacitated' },
        { type: 'remove_target_effect', effectKey: 'maze', target: 'Goblin', source: 'TestCaster' },
      ],
      campaignName,
      rounds: 100,
      until: 'combat',
    });

    // concentrationDc = 8 + proficiency(6) + CON bonus(2 — array-form CON on
    // playerStats counts via getAbilityModifier(abilities, 'CON'); fixed
    // 2026-12-15, Cat-1 family — the pre-fix object-read missed the ARRAY) = 16.
    expect(concentrationService.addConcentration).toHaveBeenCalledWith(baseCombatContext, 'TestCaster', 'Maze', 16);

    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Maze',
      description: 'TestCaster casts Maze on Goblin! Goblin is banished to a labyrinthine demiplane.',
    }));
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Incapacitated',
      reason: 'Maze',
      note: 'Goblin is Incapacitated by Maze (banished to a labyrinthine demiplane). On its turn, the target can use its action to Study — a DC 20 Intelligence (Investigation) check — to try to escape. The maze also ends when the caster\'s concentration ends or the 10-minute duration expires.',
    }));
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-maze',
      targetName: 'Goblin',
      saveDc: 17,
      saveType: 'WIS',
      success: false,
      description: 'Goblin is banished to a labyrinthine demiplane by Maze.',
    }));
  });

  it('replaces only this caster\'s maze on the target, preserving other casters\' mazes and unrelated effects', async () => {
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(17);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    const store = setupActivationStore([
      { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20, concentration: true },
      { effect: 'faerie_fire', target: 'Orc', source: 'TestCaster' },
      { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
    ]);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // The same-caster maze is replaced in place (no duplicate); the Wizard's
    // maze and the unrelated faerie fire survive untouched.
    expect(store.targetEffects).toEqual([
      { effect: 'faerie_fire', target: 'Orc', source: 'TestCaster' },
      { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
      expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 }),
    ]);
    expect(store.targetEffects.filter(te => te.effect === 'maze' && te.source === 'TestCaster')).toHaveLength(1);
  });
});

describe('mazeHandler.removeMazeEffect (live — createRollConditionSaveHandler)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns null and never writes when no maze effect exists (exact-key store read)', () => {
    runtimeState.getRuntimeValue.mockReturnValue([]);

    const result = removeMazeEffect('Goblin', 'TestCaster', campaignName);

    expect(result).toBeNull();
    expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('removes the maze effect and returns it', () => {
    const effects = [
      { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 },
      { effect: 'faerie_fire', target: 'Orc', source: 'TestCaster' },
    ];
    let storedEffects = [...effects];
    runtimeState.getRuntimeValue.mockReturnValue(storedEffects);
    runtimeState.setRuntimeValue.mockImplementation((scope, key, value) => {
      if (key === 'targetEffects') storedEffects = value;
    });

    const result = removeMazeEffect('Goblin', 'TestCaster', campaignName);

    expect(result).toEqual(expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster' }));
    expect(storedEffects).toHaveLength(1);
    expect(storedEffects[0].effect).toBe('faerie_fire');
  });

  it('matches on target AND source: mismatched rows survive', () => {
    const effects = [
      { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 },
      { effect: 'maze', target: 'Orc', source: 'TestCaster', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'OtherCaster', dc: 20 },
    ];
    let storedEffects = [...effects];
    runtimeState.getRuntimeValue.mockReturnValue(storedEffects);
    runtimeState.setRuntimeValue.mockImplementation((scope, key, value) => {
      if (key === 'targetEffects') storedEffects = value;
    });

    const result = removeMazeEffect('Goblin', 'TestCaster', campaignName);

    expect(result).toBe(effects[0]);
    expect(storedEffects).toEqual([effects[1], effects[2]]);
  });
});

describe('mazeHandler.isMazeBlocked (live gate — attackBlockers, blockChecks, attackRollHousekeeping)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    [null, 'Goblin', 'falsy attacker'],
    ['TestCaster', undefined, 'falsy target'],
  ])('returns false for %j vs %j (%s) without reading the store', (attacker, target, _label) => {
    expect(isMazeBlocked(attacker, target, campaignName)).toBe(false);
    expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
  });

  it('reads campaign:targetEffects by exact key and returns false when the store is empty', () => {
    runtimeState.getRuntimeValue.mockReturnValue([]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(false);
    expect(runtimeState.getRuntimeValue).toHaveBeenCalledTimes(1);
    expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
  });

  it('returns false when neither attacker nor target is trapped', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'Orc', source: 'TestCaster', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(false);
  });

  it.each([
    ['attacker is trapped', { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 }],
    ['target is trapped', { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 }],
  ])('returns true when %s but the other is not', (_label, mazeEffect) => {
    runtimeState.getRuntimeValue.mockReturnValue([mazeEffect]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(true);
  });

  it.each([
    [
      'share a single maze',
      [
        { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
        { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
      ],
      false,
    ],
    [
      'have different single mazes',
      [
        { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
        { effect: 'maze', target: 'Goblin', source: 'Sorcerer', dc: 20 },
      ],
      true,
    ],
    [
      'share at least one of several maze sources',
      [
        { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
        { effect: 'maze', target: 'TestCaster', source: 'Sorcerer', dc: 20 },
        { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
      ],
      false,
    ],
    [
      'have disjoint source sets',
      [
        { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
        { effect: 'maze', target: 'TestCaster', source: 'Druid', dc: 20 },
        { effect: 'maze', target: 'Goblin', source: 'Sorcerer', dc: 20 },
        { effect: 'maze', target: 'Goblin', source: 'Cleric', dc: 20 },
      ],
      true,
    ],
  ])('both trapped and they %s → blocked=%s', (_label, effects, blocked) => {
    runtimeState.getRuntimeValue.mockReturnValue(effects);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(blocked);
  });
});