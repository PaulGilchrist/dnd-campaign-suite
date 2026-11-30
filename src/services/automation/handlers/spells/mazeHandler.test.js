// @maintained-by-ai 2026-10-17
/**
 * mazeHandler MAIN lane — THIRD of the maze TRIO (spells/), closes the family:
 *
 *   #  mazeHandler.edgeCases.test.js — FIRST (maintained): error/shape guards,
 *      addEntry rejection on the cast lane, vision-gate ALLOW branches
 *      (truesight/blindsight), object-shaped invisible conditions, null
 *      casterCreature.
 *   ✔ THIS FILE — core handle() refusals (no context/no creatures/no target/
 *      target absent/invisible-denied) + full activation telemetry (exact
 *      popup string, strict targetEffects table, mazeData/condition-meta
 *      writes, live storeSpellLastAttack stamp, addExpiration shape,
 *      concentration DC math, full-string cast logs), removeMazeEffect +
 *      isMazeBlocked truth tables.
 *
 * Q6 TRIM (owner ruling 2026-11-29): the dead action-chip escape twin
 * handleEscape (its maze_escape dispatch key was purged by fix#38) is DELETED;
 * this lane's three handleEscape describes (refusals / deterministic success /
 * escape failure) were retired with it. The escape LAWS they pinned migrated
 * FIRST to the sole live escape seam — createRollConditionSaveHandler — see the
 * "Q6 escape-law migration legs" block in createRollConditionSaveHandler.test.jsx,
 * which also absorbed the sp080 lane's SP-080 full-string release telemetry
 * (that suite retired in the same change). removeMazeEffect stays LIVE (its sole
 * production consumer is createRollConditionSaveHandler — the old index.js
 * remove_maze wiring is gone too) and keeps its full source-matching contract
 * here.
 *
 * Production liveness (re-verified 2026-11-29 by grep incl. dynamic dispatch
 * and automation/index.js registration):
 *   - handle → index.js maze; removeMazeEffect → createRollConditionSaveHandler.
 *   - isMazeBlocked: LIVE gate — attackBlockers.js L9, blockChecks.js L127,
 *     attackRollHousekeeping.js L11 (mirrors isBanishmentBlocked/isImprisonment
 *     Blocked gate siblings) — full contract kept.
 *   - isCreatureTrappedInMaze: DEAD export — REMOVED 2026-11-30 per owner
 *     ruling W7=A (trapped-check retirement sweep). It had zero non-test
 *     callers repo-wide and was unused inside its own module (handle inlines
 *     its filter). Fourth of the trapped-twin dead set
 *     (banishment/forcecage/imprisonment/maze): describes removed at the
 *     #1916/#1927-era flags; the export followed in this sweep.
 *
 * Turn-based: the live escape CHECK is the badge reroll at the initiative seam,
 * which the engine runs as the opportunistic modeling of the creature's on-turn
 * Study action (owner ruling W10 2026-11-30) — the maze ALSO ends on caster
 * concentration loss or the 10-minute duration, so copy must not call the
 * reroll the only path. No saves here, no game timers. storeSpellLastAttack runs
 * live against the mocked runtime store (main posture).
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

  it('returns popup when no combat context exists', async () => {
    damageUtils.getCombatContext.mockResolvedValue(null);
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('No creatures in combat. Maze has no effect.');
  });

  it('returns popup when combat context has no creatures', async () => {
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(result.payload.description).toBe('No creatures in combat. Maze has no effect.');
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

    // concentrationDc = 8 + proficiency(6) + CON bonus(0 — abilities is an
    // array on playerStats here, so the CON lookup misses) = 14.
    expect(concentrationService.addConcentration).toHaveBeenCalledWith(baseCombatContext, 'TestCaster', 'Maze', 14);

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

  it('replaces an existing maze effect from the same caster and preserves unrelated effects', async () => {
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(17);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    const store = setupActivationStore([
      { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20, concentration: true },
      { effect: 'faerie_fire', target: 'Orc', source: 'TestCaster' },
    ]);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(store.targetEffects.filter(te => te.effect === 'maze')).toHaveLength(1);
    expect(store.targetEffects).toEqual([
      { effect: 'faerie_fire', target: 'Orc', source: 'TestCaster' },
      expect.objectContaining({ effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 }),
    ]);
  });

  it('keeps other casters\' maze effects on the same target intact', async () => {
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(17);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    const store = setupActivationStore([
      { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
    ]);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(store.targetEffects.filter(te => te.effect === 'maze')).toHaveLength(2);
    expect(store.targetEffects.map(te => te.source)).toEqual(['Wizard', 'TestCaster']);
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

  it('does not remove maze effect from different target', () => {
    const effects = [
      { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 },
      { effect: 'maze', target: 'Orc', source: 'TestCaster', dc: 20 },
    ];
    let storedEffects = [...effects];
    runtimeState.getRuntimeValue.mockReturnValue(storedEffects);
    runtimeState.setRuntimeValue.mockImplementation((scope, key, value) => {
      if (key === 'targetEffects') storedEffects = value;
    });

    removeMazeEffect('Goblin', 'TestCaster', campaignName);

    expect(storedEffects).toHaveLength(1);
    expect(storedEffects[0].target).toBe('Orc');
  });

  it('does not remove maze effect from different source', () => {
    const effects = [
      { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'OtherCaster', dc: 20 },
    ];
    let storedEffects = [...effects];
    runtimeState.getRuntimeValue.mockReturnValue(storedEffects);
    runtimeState.setRuntimeValue.mockImplementation((scope, key, value) => {
      if (key === 'targetEffects') storedEffects = value;
    });

    removeMazeEffect('Goblin', 'TestCaster', campaignName);

    expect(storedEffects).toHaveLength(1);
    expect(storedEffects[0].source).toBe('OtherCaster');
  });
});

// isCreatureTrappedInMaze: DEAD export — REMOVED 2026-11-30 (owner ruling
// W7=A, trapped-check retirement sweep; this comment replaces the
// #1916/#1927-era deletion flag). Zero non-test callers repo-wide at
// deletion (grep incl. dynamic dispatch and automation/index.js registration,
// which wires only maze→handle now: the maze_escape→handleEscape and
// remove_maze→removeMazeEffect rows were retired — fix#38 purged the dispatch
// keys, Q6 deleted handleEscape, and removeMazeEffect's sole consumer is
// createRollConditionSaveHandler's direct import). Unused inside its own module
// too: handle() inlines its own filter. Fourth confirmed-dead twin of the
// trapped predicates (banishment #1875 / forcecage #1916 / imprisonment #1927
// eras): tests were removed at flag time, the export is gone with this sweep.

describe('mazeHandler.isMazeBlocked (live gate — attackBlockers L9, blockChecks L127, attackRollHousekeeping L11)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    [null, 'Goblin', 'null attacker'],
    [undefined, 'Goblin', 'undefined attacker'],
    ['', 'Goblin', 'empty attacker'],
    ['TestCaster', null, 'null target'],
    ['TestCaster', undefined, 'undefined target'],
    ['TestCaster', '', 'empty target'],
  ])('returns false for %s vs %s (%s) without reading the store', (attacker, target, _label) => {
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

  it('returns true when attacker is trapped but target is not', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(true);
  });

  it('returns true when target is trapped but attacker is not', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(true);
  });

  it('returns false when both are trapped by the same source', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(false);
  });

  it('returns true when both are trapped by different sources', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'Sorcerer', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(true);
  });

  it('returns false when both share at least one common maze source', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
      { effect: 'maze', target: 'TestCaster', source: 'Sorcerer', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'Wizard', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(false);
  });

  it('returns true when both trapped but no common source', () => {
    runtimeState.getRuntimeValue.mockReturnValue([
      { effect: 'maze', target: 'TestCaster', source: 'Wizard', dc: 20 },
      { effect: 'maze', target: 'TestCaster', source: 'Druid', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'Sorcerer', dc: 20 },
      { effect: 'maze', target: 'Goblin', source: 'Cleric', dc: 20 },
    ]);
    expect(isMazeBlocked('TestCaster', 'Goblin', campaignName)).toBe(true);
  });
});
