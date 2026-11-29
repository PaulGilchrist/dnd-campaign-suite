// @maintained-by-ai 2026-10-17
/**
 * SOLE lane for powerWordStunHandler.js (verified: no sibling *.test files).
 * Live: automation/index.js `power_word_stun` → automationRouter → triggerSpells
 * → powerWordStunService.triggerPowerWordStun.
 * Prod-bug audit (abilities-ARRAY class, holdMonster #1924 / polymorphService #1937):
 * CLEAN at this source — handler reads only playerStats.name; DC arrives numeric
 * via buildSaveDc (mocked here), so no abilities-shape coupling; fixture trimmed
 * to consumed shape.
 * 2024 RAW pinned (NOT a house rule — 2024 spells.json Power Word Stun verbatim:
 * "If the target has 150 Hit Points or fewer, it has the Stunned condition.
 * Otherwise, its Speed is 0 until the start of your next turn"): >150 HP →
 * speed_zero (expireOnCreatureName=caster turn seam, rounds: undefined),
 * unified across BOTH rulesets (5e's "no effect" text is not implemented).
 * ≤150 → stunned, no save, with
 * activeConditionMeta { dc, ability:'con' } for recurring CON saves.
 * Trimmed: duplicate save_result-rejection test (identical global-reject setup
 * to the stunned-path rejection test; handler uses the same .catch on both entries).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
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

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

import { handle } from './powerWordStunHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

const campaignName = 'test-campaign';
const casterName = 'TestCaster';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Power Word Stun',
    automation: { type: 'power_word_stun', saveDc: 15, ...automation },
  };
}

const lowHpCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

const highHpCombatContext = {
  creatures: [
    { name: 'Dragon', type: 'monster', currentHp: 300, maxHp: 500 },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

// hp selects the context (its creature HP is baked in: Goblin 5 / Dragon 300);
// targetName must match the creature in the chosen context for the HP band to apply.
function setupMocks(targetName, hp, existingConditions = []) {
  const combatContext = hp !== null && hp <= 150 ? lowHpCombatContext : highHpCombatContext;
  getCombatContext.mockResolvedValue(combatContext);
  buildSaveDc.mockReturnValue(15);
  resolveTarget.mockResolvedValue({ target: { name: targetName } });
  getRuntimeValue.mockImplementation((_entity, key, _camp) => {
    if (key === 'activeConditions') return existingConditions;
    return null;
  });
}

describe('powerWordStunHandler.handle - early returns', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return popup when combat context is invalid or has no creatures', async () => {
    const scenarios = [
      { context: null },
      { context: {} },
      { context: { creatures: [] } },
    ];

    for (const { context } of scenarios) {
      getCombatContext.mockResolvedValue(context);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
    }
  });

  it('should return popup when resolveTarget returns no valid target', async () => {
    const scenarios = [
      { result: null },
      { result: {} },
      { result: { target: {} } },
    ];

    for (const { result } of scenarios) {
      getCombatContext.mockResolvedValue(lowHpCombatContext);
      buildSaveDc.mockReturnValue(15);
      resolveTarget.mockResolvedValue(result);

      const handlerResult = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(handlerResult.type).toBe('popup');
      expect(handlerResult.payload.description).toContain('No target selected');
    }
  });
});

describe('powerWordStunHandler.handle - target with 150 HP or fewer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should apply Stunned condition and update description', async () => {
    setupMocks('Goblin', 5);
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      casterName,
      spellName: 'Power Word Stun',
      saveType: 'CON',
      saveDc: 15,
      attackScope: 'single',
    }));
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      saveResult: 'failure',
      conditions: ['stunned'],
      appliedDamage: 0,
    }));
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Goblin',
      'activeConditions',
      expect.arrayContaining(['stunned']),
      campaignName,
    );
    expect(result.payload.description).toContain('Stunned');
    expect(result.payload.description).toContain('5 HP');
    expect(result.payload.description).toContain('150 or fewer');
  });

  it('should call addEntry with save_result', async () => {
    setupMocks('Goblin', 5);
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'save_result',
        rollType: 'save-power-word-stun',
        targetName: 'Goblin',
        saveDc: 15,
        saveType: 'CON',
        success: false,
      }),
    );
  });

  it('should filter existing stunned condition before reapplying to avoid duplicates', async () => {
    setupMocks('Goblin', 5, ['stunned', 'Frightened']);
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const condCall = setRuntimeValue.mock.calls.find(
      call => call[0] === 'Goblin' && call[1] === 'activeConditions'
    );
    expect(condCall[2]).toContain('stunned');
    expect(condCall[2]).toContain('Frightened');
    expect(condCall[2].length).toBe(2);
  });

  it('should handle non-array activeConditions gracefully', async () => {
    getCombatContext.mockResolvedValue(lowHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return null;      return null;
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const condCall = setRuntimeValue.mock.calls.find(
      call => call[0] === 'Goblin' && call[1] === 'activeConditions'
    );
    expect(condCall[2]).toEqual(['stunned']);
  });

});

describe('powerWordStunHandler.handle - target with more than 150 HP', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should apply speed_zero instead of Stunned and update description', async () => {
    setupMocks('Dragon', 300);
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Dragon',
      'activeConditions',
      expect.arrayContaining(['speed_zero']),
      campaignName,
    );
    expect(result.payload.description).toContain('Speed is 0');
    expect(result.payload.description).toContain('more than 150');
    expect(result.payload.description).toContain('300 HP');
  });

  it('should call addExpiration for speed_zero', async () => {
    setupMocks('Dragon', 300);
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Dragon',
      saveResult: 'failure',
      conditions: ['speed_zero'],
    }));
    expect(addExpiration).toHaveBeenCalledWith({ attackerName: casterName, targetName: 'Dragon', effects: expect.arrayContaining([
        expect.objectContaining({ type: 'speed_zero', condition: 'speed_zero' }),
      ]), campaignName, rounds: undefined, expireOnCreatureName: casterName });
  });

  it('should log the Speed 0 condition application', async () => {
    setupMocks('Dragon', 300);
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'condition',
        action: 'applied',
        characterName: 'Dragon',
        condition: 'Speed 0',
      }),
    );
  });

  it('should append speed_zero to existing conditions', async () => {
    getCombatContext.mockResolvedValue(highHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Dragon' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return ['frightened'];      return null;
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const condCall = setRuntimeValue.mock.calls.find(
      call => call[0] === 'Dragon' && call[1] === 'activeConditions'
    );
    expect(condCall[2]).toContain('speed_zero');
    expect(condCall[2]).toContain('frightened');
  });
});

describe('powerWordStunHandler.handle - target with unknown HP', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should apply speed_zero when target has no currentHp or hit_points.current', async () => {
    const unknownHpCombat = {
      creatures: [
        { name: 'Mystery', type: 'monster' },
        { name: casterName, gridX: 5, gridY: 10 },
      ],
      players: [{ name: casterName, gridX: 5, gridY: 10 }],
      placedItems: [],
    };
    getCombatContext.mockResolvedValue(unknownHpCombat);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Mystery' } });
    getRuntimeValue.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('unknown HP');
    expect(result.payload.description).toContain('Speed is 0');
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Mystery',
      'activeConditions',
      expect.arrayContaining(['speed_zero']),
      campaignName,
    );
  });

  it('should use hit_points.current as fallback for HP', async () => {
    const hitPointsCombat = {
      creatures: [
        { name: 'Blob', type: 'monster', hit_points: { current: 100 } },
        { name: casterName, gridX: 5, gridY: 10 },
      ],
      players: [{ name: casterName, gridX: 5, gridY: 10 }],
      placedItems: [],
    };
    getCombatContext.mockResolvedValue(hitPointsCombat);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Blob' } });
    getRuntimeValue.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('100 HP');
    expect(result.payload.description).toContain('150 or fewer');
    expect(result.payload.description).toContain('Stunned');
  });

  it('should use hit_points.current when target has more than 150 HP', async () => {
    const hitPointsCombat = {
      creatures: [
        { name: 'Titan', type: 'monster', hit_points: { current: 400 } },
        { name: casterName, gridX: 5, gridY: 10 },
      ],
      players: [{ name: casterName, gridX: 5, gridY: 10 }],
      placedItems: [],
    };
    getCombatContext.mockResolvedValue(hitPointsCombat);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Titan' } });
    getRuntimeValue.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('400 HP');
    expect(result.payload.description).toContain('Speed is 0');
  });
});

describe('powerWordStunHandler.handle - condition metadata storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should store condition metadata for stunned when HP <= 150', async () => {
    getCombatContext.mockResolvedValue(lowHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return [];
      if (key === 'activeConditionMeta') return {};
      return null;
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const metaCall = setRuntimeValue.mock.calls.find(
      call => call[0] === 'Goblin' && call[1] === 'activeConditionMeta'
    );
    expect(metaCall).toBeDefined();
    expect(metaCall[2].stunned).toEqual({ dc: 15, ability: 'con' });
  });

  it('should not store condition metadata when HP > 150', async () => {
    getCombatContext.mockResolvedValue(highHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Dragon' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return [];
      return null;
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const metaCall = setRuntimeValue.mock.calls.find(
      call => call[1] === 'activeConditionMeta'
    );
    expect(metaCall).toBeUndefined();
  });
});

describe('powerWordStunHandler.handle - addEntry error handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should handle addEntry rejection in stunned path', async () => {
    getCombatContext.mockResolvedValue(lowHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return [];
      if (key === 'activeConditionMeta') return {};
      return null;
    });
    addEntry.mockImplementation(() => Promise.reject(new Error('log error')));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('Stunned');
  });

  it('should handle addEntry rejection in speed_zero path', async () => {
    getCombatContext.mockResolvedValue(highHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Dragon' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return [];
      return null;
    });
    addEntry.mockImplementation(() => Promise.reject(new Error('log error')));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('Speed is 0');
  });
});

describe('powerWordStunHandler.handle - edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should handle action without automation property', async () => {
    getCombatContext.mockResolvedValue(lowHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return [];
      if (key === 'activeConditionMeta') return {};
      return null;
    });

    const action = { name: 'Power Word Stun' };
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result.payload.description).toContain('Stunned');
  });

  it('should handle non-array activeConditions truthy value (Array.isArray false branch)', async () => {
    getCombatContext.mockResolvedValue(lowHpCombatContext);
    buildSaveDc.mockReturnValue(15);
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    getRuntimeValue.mockImplementation((_entity, key, _camp) => {
      if (key === 'activeConditions') return 'stunned';
      if (key === 'activeConditionMeta') return {};
      return null;
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const condCall = setRuntimeValue.mock.calls.find(
      call => call[0] === 'Goblin' && call[1] === 'activeConditions'
    );
    expect(condCall[2]).toContain('stunned');
  });
});


