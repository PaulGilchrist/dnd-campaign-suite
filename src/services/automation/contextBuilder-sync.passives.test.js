// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic passive-flag contract tests for buildAttackContextSync:
// hunter lore notice, critical range, glorious defense (retroactive — absent by design),
// reroll availability flags (stroke of luck / boon of fate / boon of combat prowess), and Graze mastery.
// Context fields are a stable output contract; vi.mock boilerplate is frozen (see cluster).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildAttackContextSync } from './contextBuilder.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY } from '../rules/features/boonOfCombatProwess.js';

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

vi.mock('./handlers/spells/sanctuaryHandler.js', () => ({
  endSanctuary: vi.fn(),
  handle: vi.fn(),
}));

vi.mock('../automation/handlers/buffs/protectionFromEvilAndGoodHandler.js', () => ({
  isProtectionFromEvilAndGoodActive: vi.fn().mockReturnValue(false),
  isCreatureWarded: vi.fn().mockReturnValue(false),
  handle: vi.fn(),
}));

vi.mock('../combat/automation/automationService.js', () => ({
  collectWeaponMastery: vi.fn(),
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
const { collectWeaponMastery } = await import('../combat/automation/automationService.js');

const mockStats = {
  name: 'Fighter1',
  level: 5,
  proficiency: 2,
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
  collectWeaponMastery.mockReturnValue({ baseMastery: null, extraMasteries: [] });
}

beforeEach(() => {
  vi.clearAllMocks();
  defaultBaseAttackContext();
  getRuntimeValue.mockReturnValue(undefined);
  defaultAuraMocks();
});

describe('contextBuilder-sync: hunter lore', () => {
  const hunterLoreStats = {
    ...mockStats,
    automation: { passives: [{ type: 'passive_rule', effect: 'hunter_lore' }] },
  };

  it.each([
    {
      name: 'all IRV categories are present',
      target: { vulnerabilities: ['fire'], resistances: ['cold'], immunities: ['poison'] },
      expected: 'Vulnerabilities: fire\nResistances: cold\nImmunities: poison',
    },
    {
      name: 'only the present IRV categories are listed',
      target: { vulnerabilities: ['fire'], resistances: [], immunities: [] },
      expected: 'Vulnerabilities: fire',
    },
  ])('builds hunterLoreNotice when $name', async ({ target, expected }) => {
    buildBaseAttackContext.mockResolvedValue({ target, targetName: 'Orc', resistanceNotice: null });

    const result = await buildAttackContextSync(mockAttack, hunterLoreStats, 'camp', 'normal');

    expect(result.hunterLoreNotice).toBe(expected);
  });

  it.each([
    { name: 'the target has no IRV data', target: { name: 'Orc' }, stats: hunterLoreStats },
    { name: 'the target is null', target: null, stats: hunterLoreStats },
    { name: 'the passive does not exist', target: { name: 'Orc' }, stats: mockStats },
    {
      name: 'the passive is not a passive_rule',
      target: { name: 'Orc' },
      stats: { ...mockStats, automation: { passives: [{ type: 'feature', effect: 'hunter_lore' }] } },
    },
  ])('returns null hunterLoreNotice when $name', async ({ target, stats }) => {
    buildBaseAttackContext.mockResolvedValue({
      target,
      targetName: target ? 'Orc' : null,
      resistanceNotice: null,
    });

    const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

    expect(result.hunterLoreNotice).toBeNull();
  });
});

describe('contextBuilder-sync: critical range', () => {
  it('includes criticalRange from the critical_range passive', async () => {
    const stats = {
      ...mockStats,
      automation: {
        passives: [{ type: 'passive_rule', effect: 'critical_range', criticalRange: '19-20' }],
      },
    };

    const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

    expect(result.criticalRange).toBe('19-20');
  });

  it.each([
    { name: 'no critical_range passive exists', stats: mockStats },
    {
      name: 'the passive exists but lacks a criticalRange value',
      stats: { ...mockStats, automation: { passives: [{ type: 'passive_rule', effect: 'critical_range' }] } },
    },
  ])('returns empty criticalRange when $name', async ({ stats }) => {
    const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

    expect(result.criticalRange).toBe('');
  });
});

describe('contextBuilder-sync: glorious defense', () => {
  it('does not include gloriousDefenseBonus in context (handled retroactively by handler)', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'gloriousDefenseActive') return true;
      if (key === 'gloriousDefenseBonus') return 2;
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.gloriousDefenseBonus).toBeUndefined();
  });
});

describe('contextBuilder-sync: reroll availability flags', () => {
  it.each([
    { flag: 'strokeOfLuck', passive: { type: 'stroke_of_luck' }, usedKey: 'strokeOfLuckUsed', usedValue: false, expected: true },
    { flag: 'strokeOfLuck', passive: { type: 'stroke_of_luck' }, usedKey: 'strokeOfLuckUsed', usedValue: true, expected: false },
    { flag: 'strokeOfLuck', passive: null, usedKey: 'strokeOfLuckUsed', usedValue: false, expected: false },
    { flag: 'boonOfFate', passive: { type: 'modify_d20_roll' }, usedKey: 'boonOfFateUsed', usedValue: false, expected: true },
    { flag: 'boonOfFate', passive: { type: 'modify_d20_roll' }, usedKey: 'boonOfFateUsed', usedValue: true, expected: false },
    { flag: 'boonOfFate', passive: null, usedKey: 'boonOfFateUsed', usedValue: false, expected: false },
  ])('sets $flag to $expected from passive presence and the used-latch ($usedKey=$usedValue)', async ({ flag, passive, usedKey, usedValue, expected }) => {
    getRuntimeValue.mockImplementation((name, key) => (key === usedKey ? usedValue : undefined));
    const stats = passive
      ? { ...mockStats, automation: { passives: [passive] } }
      : mockStats;

    const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

    expect(result[flag]).toBe(expected);
  });

  const flatReroll = { type: 'auto_reroll', effect: 'convert_miss_to_hit' };
  const nestedReroll = { type: 'auto_reroll', automation: { effect: 'convert_miss_to_hit' } };

  it.each([
    { name: 'auto_reroll sits in actions', automation: { passives: [], actions: [flatReroll], reactions: [] }, expected: true },
    { name: 'auto_reroll sits in reactions (nested automation.effect shape)', automation: { passives: [], actions: [], reactions: [nestedReroll] }, expected: true },
    { name: 'auto_reroll sits in passives', automation: { passives: [flatReroll], actions: [], reactions: [] }, expected: true },
    { name: 'no auto_reroll automation exists', automation: { passives: [], actions: [], reactions: [] }, expected: false },
  ])('sets boonOfCombatProwess to $expected when $name', async ({ automation, expected }) => {
    const stats = { ...mockStats, automation };

    const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

    expect(result.boonOfCombatProwess).toBe(expected);
  });

  it('sets boonOfCombatProwess false when the round latch is spent', async () => {
    // The real boonOfCombatProwessLocked runs against the mocked runtime:
    // latch { round: 1 } + current round 1 = locked for the rest of the round
    // (the lock's own round-compare logic is covered in rules/features/boonOfCombatProwess.test.js).
    getRuntimeValue.mockImplementation((name, key) =>
      key === BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY ? { round: 1, activeCreature: 'Fighter1' } : undefined);
    const stats = { ...mockStats, automation: { passives: [], actions: [flatReroll], reactions: [] } };

    const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

    expect(result.boonOfCombatProwess).toBe(false);
  });
});

describe('contextBuilder-sync: graze damage', () => {
  it.each([
    {
      name: 'Graze is the baseMastery (default ability Strength)',
      mastery: { baseMastery: 'Graze', extraMasteries: [] },
      attack: mockAttack,
      expected: { grazeDamage: true, grazeAbilityName: 'Strength', grazeAbilityMod: 4 },
    },
    {
      name: 'Graze is in extraMasteries',
      mastery: { baseMastery: 'Cleave', extraMasteries: ['Graze'] },
      attack: mockAttack,
      expected: { grazeDamage: true, grazeAbilityName: 'Strength', grazeAbilityMod: 4 },
    },
    {
      name: 'attack.abilityName overrides the default ability',
      mastery: { baseMastery: 'Graze', extraMasteries: [] },
      attack: { ...mockAttack, abilityName: 'Dexterity' },
      expected: { grazeDamage: true, grazeAbilityName: 'Dexterity', grazeAbilityMod: 3 },
    },
    {
      name: 'no Graze mastery is present',
      mastery: { baseMastery: 'Cleave', extraMasteries: [] },
      attack: mockAttack,
      expected: { grazeDamage: false, grazeAbilityName: null, grazeAbilityMod: 0 },
    },
  ])('computes the graze fields when $name', async ({ mastery, attack, expected }) => {
    collectWeaponMastery.mockReturnValue(mastery);

    const result = await buildAttackContextSync(attack, mockStats, 'camp', 'normal');

    expect(result).toMatchObject(expected);
  });
});