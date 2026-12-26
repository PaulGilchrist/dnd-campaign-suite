// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SEARING VENGEANCE HEAL SEAM (quad file 1/4). Canonical home of:
// - getRealMaxHp runtime-truth: combatSummary player entries are 1/1 placeholders,
//   runtime hitPoints is max-HP truth; healAmount = floor(maxHp/2); targetMaxHp payload pin,
//   plus confirm-time re-derivation of that math when the payload omits both fields.
// - confirm-time heal through the REAL applyHealingToTarget chokepoint (both sibling
//   suites mock it): modifyHitPoints runtime write, canonical 0→positive revive folded
//   into ONE merged setRuntimeBatch (HP + deathSaves/deathFailures/isDead, CLA-092),
//   hp_change heal log.
// - burst gate centered on the healed target, not the caster (source-keyed isWithinRange
//   mock — the Handler lane's old 'filters creatures by ally range and attack range'
//   test is gone; its current range pins are strict (source, target) pairs on the
//   modal-payload leg, so this lane's centering pin stands on its own seam).
// The burst-damage full-args pin was ADOPTED by the ConfirmPath lane
// ('handles multiple targets by applying damage to each', quad-canonical) and is
// dropped here — damage fanout is not this seam's claim.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(async () => {}),
  setRuntimeBatch: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../../dice/diceRoller.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, rollExpression: vi.fn() }
});

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(async () => {}),
}));

import { handle, confirmSearingVengeance } from './searingVengeanceHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

function makeAction(automation = {}) {
  return {
    name: 'Searing Vengeance',
    automation: {
      healExpression: 'floor(target_max_hp / 2)',
      damageExpression: '2d8 + CHA modifier',
      damageType: 'Radiant',
      range: '30_ft',
      condition: 'blinded',
      conditionDuration: 'until_end_of_current_turn',
      uses: 1,
      usesMax: 1,
      recharge: 'long_rest',
      casting_time: '1 reaction',
      trigger: 'death_save_by_ally_or_self',
      allyRange: '60_ft',
      ...automation,
    },
  };
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'HexWarlock',
    level: 14,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

describe('searingVengeance CLA-304 heal math', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps factory implementations, but the burst-gate test
    // overwrites isWithinRange source-keyed — re-install the default so tests
    // stay order-independent.
    rangeCheck.isWithinRange.mockImplementation(async () => true);
  });

  it('computes the modal heal from runtime real maxHp — the combatSummary player 1/1 placeholder never feeds the math', async () => {
    useRuntimeState.getRuntimeValue.mockImplementation((subject, key) => {
      if (key === 'searingVengeanceUses') return 1;
      if (subject === 'LightfootHalfling' && key === 'currentHitPoints') return 0;
      if (subject === 'LightfootHalfling' && key === 'hitPoints') return 12;
      return null;
    });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'LightfootHalfling', type: 'player', currentHp: 1, maxHp: 1 },
        { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32 },
      ],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.payload.targetName).toBe('LightfootHalfling');
    expect(result.payload.targetMaxHp).toBe(12);
    expect(result.payload.healAmount).toBe(6);
  });

  it('burst range gate centers on the healed target, not the caster', async () => {
    useRuntimeState.getRuntimeValue.mockImplementation((subject, key) => {
      if (key === 'searingVengeanceUses') return 1;
      if (subject === 'LightfootHalfling' && key === 'currentHitPoints') return 0;
      if (subject === 'LightfootHalfling' && key === 'hitPoints') return 12;
      return null;
    });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'LightfootHalfling', type: 'player', currentHp: 1, maxHp: 1 },
        { name: 'NearThug', type: 'npc', currentHp: 32, maxHp: 32 },
        { name: 'FarThug', type: 'npc', currentHp: 32, maxHp: 32 },
      ],
    });
    // source-keyed mock: within-range is true only from the HEALED ally, never from the caster
    rangeCheck.isWithinRange.mockImplementation(async (source, target) => {
      if (source === 'HexWarlock') return true;
      if (source === 'LightfootHalfling') return target === 'NearThug';
      return false;
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.payload.targetName).toBe('LightfootHalfling');
    expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['NearThug']);
  });

  it('heal is applied at confirm time via canonical applyHealingToTarget (death saves reset)', async () => {
    const cs = {
      creatures: [
        { name: 'LightfootHalfling', type: 'player', currentHp: 1, maxHp: 1 },
        { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32 },
      ],
    };
    useRuntimeState.getRuntimeValue.mockImplementation((subject, key) => {
      if (key === 'searingVengeanceUses') return 1;
      if (subject === 'LightfootHalfling' && key === 'currentHitPoints') return 0;
      if (subject === 'LightfootHalfling' && key === 'hitPoints') return 12;
      return null;
    });
    damageUtils.getCombatContext.mockResolvedValue(cs);
    diceRoller.rollExpression.mockReturnValue({ total: 18, rolls: [7, 8] });

    const payload = {
      name: 'Searing Vengeance',
      targetName: 'LightfootHalfling',
      targetMaxHp: 12,
      healAmount: 6,
      selectedTargets: ['Thug 1'],
    };

    const result = await confirmSearingVengeance({
      automation: makeAction().automation,
      playerStats: makePlayerStats(),
      campaignName,
      mapName: null,
      characters: [],
      payload,
    });

    // CLA-092 revive fold (2026-11-15): the 0→positive transition commits HP +
    // death-state reset in ONE merged setRuntimeBatch (one POST / one SSE echo);
    // zero separate setRuntimeValue churn on this lane.
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'LightfootHalfling',
      {
        currentHitPoints: 6,
        deathSaves: [false, false, false],
        deathFailures: [false, false, false],
        isDead: 0,
      },
      campaignName
    );
    // No per-field revive churn: the only setRuntimeValue calls are the
    // handler's own lanes (uses consumption + condition clear), never the
    // four merged revive keys.
    for (const call of useRuntimeState.setRuntimeValue.mock.calls) {
      expect(['currentHitPoints', 'deathSaves', 'deathFailures', 'isDead']).not.toContain(call[1]);
    }
    expect(result.payload.description).toContain('regains 6 HP');
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'hp_change',
      targetName: 'LightfootHalfling',
      delta: 6,
      currentHp: 6,
      maxHp: 12,
      isHealing: true,
    }));
  });

  it('re-derives the heal at confirm from runtime max HP when the payload omits healAmount/targetMaxHp', async () => {
    // Odd 13 HP proves the floor: floor(13/2) = 6, sourced from runtime
    // hitPoints, never the 1/1 combatSummary placeholder.
    useRuntimeState.getRuntimeValue.mockImplementation((subject, key) => {
      if (key === 'searingVengeanceUses') return 1;
      if (subject === 'LightfootHalfling' && key === 'currentHitPoints') return 0;
      if (subject === 'LightfootHalfling' && key === 'hitPoints') return 13;
      return null;
    });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'LightfootHalfling', type: 'player', currentHp: 1, maxHp: 1 },
        { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32 },
      ],
    });
    diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [5, 5] });

    const result = await confirmSearingVengeance({
      automation: makeAction().automation,
      playerStats: makePlayerStats(),
      campaignName,
      mapName: null,
      characters: [],
      payload: { name: 'Searing Vengeance', targetName: 'LightfootHalfling', selectedTargets: ['Thug 1'] },
    });

    // The re-derived heal is committed exactly once. The merged-fold SHAPE is
    // the payload-present test's claim above (and applyHealing.test.js's at the
    // module) — not re-pinned here; what THIS face uniquely proves is the
    // derived amount: floor(13/2) = 6 healed, and the audit row carries the
    // runtime max-HP truth 13, never the 1/1 placeholder.
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(result.payload.description).toContain('regains 6 HP');
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'hp_change',
      targetName: 'LightfootHalfling',
      delta: 6,
      currentHp: 6,
      maxHp: 13,
      isHealing: true,
    }));
  });
});
