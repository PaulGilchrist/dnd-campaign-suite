// @maintained-by-ai 2026-12-10
// Target-axis targetEffects → forcedMode contract for buildAttackContextSync:
// one-shot consumption (distracting strike), unconsumed adv/dis forced modes,
// sundering-blow inertness (applied downstream), and the #20(d) Death-Ward
// no-attack-disadvantage regression (owner ruling 2026-12-20).
// Fully mocked, deterministic — no churn needed when the app changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildAttackContextSync } from './contextBuilder.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('./common/damageRoll.js', () => ({
  buildBaseAttackContext: vi.fn(),
}));

vi.mock('../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(),
  computeMeleeProximityEffect: vi.fn(),
  getDistanceFeet: vi.fn(),
  isHostileNPC: vi.fn(),
  getNearestPlacedItem: vi.fn(),
  rangeToFeet: vi.fn(),
}));

vi.mock('../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../rules/combat/coverService.js', () => ({
  computeCover: vi.fn(),
}));

vi.mock('../npcs/npcsService.js', () => ({
  loadNPCs: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../combat/buffs/buffService.js', () => ({
  getInnateSorceryBonus: vi.fn(),
}));

vi.mock('../combat/auras/wolfAuraUtils.js', () => ({
  getWolfAdvantageAgainst: vi.fn(),
}));

vi.mock('../combat/auras/duplicityAuraUtils.js', () => ({
  getDuplicityAdvantageAgainst: vi.fn(),
}));

vi.mock('../combat/auras/lionAuraUtils.js', () => ({
  getLionDisadvantageAgainst: vi.fn(),
}));

vi.mock('../combat/auras/coronaAuraUtils.js', () => ({
  getCoronaSaveDisadvantage: vi.fn(),
}));

vi.mock('./handlers/class-cleric-paladin/avengingAngelHandler.js', () => ({
  isActive: vi.fn(),
  isAuraTarget: vi.fn(),
  handle: vi.fn(),
}));

vi.mock('../automation/handlers/buffs/protectionFromEvilAndGoodHandler.js', () => ({
  isProtectionFromEvilAndGoodActive: vi.fn().mockReturnValue(false),
  isCreatureWarded: vi.fn().mockReturnValue(false),
  handle: vi.fn(),
}));

vi.mock('../automation/handlers/buffs/deathWardHandler.js', () => ({
  isDeathWardActive: vi.fn().mockReturnValue(false),
  handle: vi.fn(),
}));

vi.mock('../combat/automation/automationService.js', () => ({
  collectWeaponMastery: vi.fn().mockReturnValue({ baseMastery: null, extraMasteries: [] }),
}));

vi.mock('../combat/automation/automationExpressions.js', () => ({
  resolveDiceExpression: vi.fn(),
}));

vi.mock('../combat/automation/automationPassives.js', () => ({
  isResilientSphereActive: vi.fn().mockReturnValue(false),
}));

vi.mock('../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn().mockReturnValue(1),
}));

const { buildBaseAttackContext } = await import('./common/damageRoll.js');
const { getInnateSorceryBonus } = await import('../combat/buffs/buffService.js');
const { getWolfAdvantageAgainst } = await import('../combat/auras/wolfAuraUtils.js');
const { getDuplicityAdvantageAgainst } = await import('../combat/auras/duplicityAuraUtils.js');
const { getLionDisadvantageAgainst } = await import('../combat/auras/lionAuraUtils.js');
const { getCoronaSaveDisadvantage } = await import('../combat/auras/coronaAuraUtils.js');
const { isDeathWardActive } = await import('../automation/handlers/buffs/deathWardHandler.js');

const mockStats = {
  name: 'Fighter1',
  level: 5,
  proficiency: 2,
  class: {
    class_levels: [{ rage_damage: 2 }],
  },
  abilities: [
    { name: 'Charisma', bonus: 2 },
    { name: 'Strength', bonus: 4 },
    { name: 'Dexterity', bonus: 3 },
  ],
  automation: {
    passives: [],
  },
};

const mockAttack = {
  name: 'Longsword',
  damage: '1d8+4',
  damageType: 'Slashing',
  hitBonus: 7,
  hitBonusFormula: 'To Hit = 4 + 2 + 1',
  weaponType: 'melee',
};

function defaultBaseAttackContext(targetName = 'Orc', target = null) {
  buildBaseAttackContext.mockResolvedValue({
    target: target ?? { name: targetName },
    targetName,
    resistanceNotice: null,
  });
}

function defaultAuraMocks() {
  getWolfAdvantageAgainst.mockReturnValue({ advantage: false });
  getDuplicityAdvantageAgainst.mockReturnValue({ advantage: false });
  getLionDisadvantageAgainst.mockReturnValue({ disadvantage: false });
  getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
  getInnateSorceryBonus.mockReturnValue({ spellAdvantage: false, saveDcBonus: 0 });
}

// One file-level beforeEach for every describe: clearAllMocks keeps mock
// implementations, so each test re-establishes the neutral defaults here.
beforeEach(() => {
  vi.clearAllMocks();
  defaultBaseAttackContext();
  getRuntimeValue.mockReturnValue(undefined);
  defaultAuraMocks();
});

describe('contextBuilder-sync: one-shot distracting_strike_advantage consumption', () => {
  // WM-008 vex (next_attack_advantage, attacker-held te with vexTarget) consumption
  // lives in contextBuilder-sync.wm008-vex-consume.test.js — target-axis only here.

  it('sets advantage and consumes the effect; emptied bucket evicts via DELETE', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'distracting_strike_advantage', target: 'Orc', source: 'Ally' },
      ];
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('advantage');
    // Producer law: a drained bucket is DELETEd outright, never POSTed as an [] ghost.
    expect(deleteRuntimeKey).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      'camp',
    );
  });

  it('preserves other effects when consuming; surviving rows go back via POST', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'distracting_strike_advantage', target: 'Orc', source: 'Ally' },
        { effect: 'graze', target: 'Orc' },
      ];
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [{ effect: 'graze', target: 'Orc' }],
      'camp',
    );
    // Non-empty bucket keeps the POST lane — no DELETE.
    expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', 'camp');
  });

  it('does not consume a distracting_strike te stamped by the attacker themselves', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'distracting_strike_advantage', target: 'Orc', source: 'Fighter1' },
      ];
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBeUndefined();
    expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'camp');
    expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', 'camp');
  });
});

describe('contextBuilder-sync: target effects that force attack mode (not consumed)', () => {
  it.each([
    { effect: 'reckless_attack', te: { effect: 'reckless_attack', target: 'Orc' }, expected: 'advantage' },
    { effect: 'crusher_enhanced_critical', te: { effect: 'crusher_enhanced_critical', target: 'Orc' }, expected: 'advantage' },
    // Protection rides the deferred resolver chain, not the stored-count scan.
    { effect: 'protection', te: { effect: 'protection', target: 'Orc', source: 'Paladin' }, expected: 'disadvantage' },
  ])('sets $expected when $effect effect is on target', async ({ te, expected }) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [te];
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe(expected);
    // Not consumed — the te survives the attack for later turns/twins (neither write lane fires).
    expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'camp');
    expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', 'camp');
  });

  it('does not set advantage/disadvantage when effect targets a different creature', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'reckless_attack', target: 'Goblin' },
      ];
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBeUndefined();
  });
});

describe('contextBuilder-sync: next_attack_bonus (Sundering Blow)', () => {
  // Contract (formula quirk, pinned deliberately): buildAttackContextSync computes
  // effectiveHitBonus BEFORE computeSunderingBonus runs, so the +5 never lands on
  // hitBonus here — the bonus is applied downstream in d20RollComputation.js, which
  // reads the te itself (covered in useLoggedDiceRollAttack.misc-effects.test.js).
  // This suite pins that the sync builder leaves the te intact and the bonus inert.
  it('leaves hitBonus and next_attack_bonus te untouched on target (applied downstream)', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'next_attack_bonus', target: 'Orc', value: 5 },
      ];
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.hitBonus).toBe(7);
    expect(result.hitBonusFormula).not.toContain('Sundering Blow');
    expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'camp');
    expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', 'camp');
  });
});

// Owner ruling #20(d) (2026-12-20): Death Ward grants NO attack-roll penalty
// to its attackers in either edition (its true lane is the 0-HP intercept) —
// the attacker-Disadvantage conflation is REMOVED. The witness mock arms
// Death Ward as active; the attack context must carry NO disadvantage from it
// (a re-added stamp would flip forcedMode back and fail the row).
describe('contextBuilder-sync: Death Ward grants NO disadvantage on attacks (#20d)', () => {
  it('leaves forcedMode unset even while the target carries Death Ward', async () => {
    isDeathWardActive.mockReturnValue(false);
    const withoutWard = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');
    expect(withoutWard.forcedMode).toBeUndefined();

    isDeathWardActive.mockReturnValue(true);
    const withWard = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');
    expect(withWard.forcedMode).toBeUndefined();
  });
});