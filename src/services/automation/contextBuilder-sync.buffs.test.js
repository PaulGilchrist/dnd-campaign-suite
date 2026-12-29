// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:22:17
// contextBuilder-sync activeBuffs lane — canonical owner of the buff-scan
// advantage paths (advantage_attacks_advantage_against / advantage_attacks_and_saves
// / create_illusion), vow-of-enmity positive, rage stance-damage accumulation,
// Ram flag, Dodge disadvantage, sacred weapon, blessed warrior, clairvoyant
// combatant, avenging angel single-source behaviour, and Defensive Duelist
// guarded-acBonus consumption (owner ruling 2026-12-29 — the DEFENDER's
// stored acBonus folds into the target's effective AC; the attacker's never does).
// The forced-mode PRIORITY chain (who wins) lives in
// contextBuilder-sync.advantage-priority.test.js — do not re-add ordering tests here.
// saveDc/saveType passthrough canonical home: contextBuilder-sync.test.js.
// Deterministic: all externals mocked → stable contract, flag kept.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildAttackContextSync } from './contextBuilder.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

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
const { isActive: isAvengingAngelActive, isAuraTarget } = await import('./handlers/class-cleric-paladin/avengingAngelHandler.js');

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

// Every adv/dis source OFF — each test switches on exactly the sources it needs.
function neutralSources() {
  buildBaseAttackContext.mockResolvedValue({
    target: { name: 'Orc' },
    targetName: 'Orc',
    resistanceNotice: null,
  });
  getRuntimeValue.mockReturnValue(undefined);
  getWolfAdvantageAgainst.mockReturnValue({ advantage: false });
  getDuplicityAdvantageAgainst.mockReturnValue({ advantage: false });
  getLionDisadvantageAgainst.mockReturnValue({ disadvantage: false });
  getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
  getInnateSorceryBonus.mockReturnValue({ spellAdvantage: false, saveDcBonus: 0 });
  isAvengingAngelActive.mockReturnValue(false);
  isAuraTarget.mockReturnValue(false);
}

beforeEach(() => {
  vi.clearAllMocks();
  neutralSources();
});

describe('contextBuilder-sync: innate sorcery bonus', () => {
  it('sets forcedMode to advantage and adds saveDcBonus when innate sorcery is active', async () => {
    getInnateSorceryBonus.mockReturnValue({ spellAdvantage: true, saveDcBonus: 2 });
    const attack = { ...mockAttack, saveDc: 13 };

    const result = await buildAttackContextSync(attack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('advantage');
    expect(result.saveDc).toBe(15);
  });
});

describe('contextBuilder-sync: activeBuffs — stance damage (rage)', () => {
  it('accumulates stance damage from multiple rage buffs and uses class_levels rage_damage value', async () => {
    // fixpass#1259 twin shape (#18 family) paired pin: the retired index read
    // found this row POSITIONALLY (index 3 = level 4, padded with undefined
    // holes); the fleet .find idiom discovers the level-matching row BY LEVEL —
    // the fixture is now the canonical level-carrying row shape.
    const stats = {
      ...mockStats,
      level: 4,
      class: {
        class_levels: [{ level: 4, rage_damage: 5 }],
      },
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'activeBuffs') return [
          { damageBonusExpression: 'rage_damage' },
          { damageBonusExpression: 'rage_damage' },
        ];
        return undefined;
      });

      const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

      expect(result.autoDamageFormula).toBe('1d8+4 plus 10');
      // The authored row resolves — no missing-authorship refusal may fire.
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('refuses LOUDLY with no bonus when no class_levels row matches — never a fabricated +2', async () => {
    // fixpass#1259 twin shape (#18 family) paired pin — INVERTED 2026-12-27:
    // this was 'defaults to 2 for rage_damage when class_levels entry is
    // undefined', pinning the retired `?? 2` fabrication. Absent authorship is
    // a corrupt row, not a grant: loud console.error + NO bonus applied.
    const stats = {
      ...mockStats,
      class: {
        class_levels: [],
      },
      level: 4,
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'activeBuffs') return [{ damageBonusExpression: 'rage_damage' }];
        return undefined;
      });

      const result = await buildAttackContextSync(mockAttack, stats, 'camp', 'normal');

      expect(result.autoDamageFormula).toBe('1d8+4');
      expect(errSpy).toHaveBeenCalledWith(
        '[contextBuilder-sync] Refusing rage damage bonus — class row authors no rage damage:',
        'Fighter1', 4,
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it('ignores non-rage_damage damageBonusExpression', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ damageBonusExpression: 'some_other_expression' }];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.autoDamageFormula).toBe('1d8+4');
  });
});

describe('contextBuilder-sync: activeBuffs — advantage buffs (reckless attack, advantage_attacks_and_saves, create_illusion)', () => {
  it.each(['advantage_attacks_advantage_against', 'advantage_attacks_and_saves', 'create_illusion'])(
    'sets forcedMode to advantage when %s buff is active', async (effect) => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'activeBuffs') return [{ effect }];
        return undefined;
      });

      const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

      expect(result.forcedMode).toBe('advantage');
    }
  );
});

describe('contextBuilder-sync: activeBuffs — Ram', () => {
  it('sets ramActive true when Ram buff is present', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ optionName: 'Ram' }];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.ramActive).toBe(true);
  });
});

describe('contextBuilder-sync: Dodge action', () => {
  it('sets forcedMode to disadvantage when target has Dodge active', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs' && name === 'Orc') return [{ name: 'Dodge', effect: 'dodge', duration: 'until_start_of_next_turn' }];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('disadvantage');
  });

  it('cancels dodge disadvantage with reckless attack advantage', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [{ effect: 'reckless_attack', target: 'Orc' }];
      if (key === 'activeBuffs' && name === 'Orc') return [{ name: 'Dodge', effect: 'dodge' }];
      if (key === 'activeBuffs') return [{ effect: 'advantage_attacks_advantage_against' }];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('advantage');
  });
});

describe('contextBuilder-sync: activeBuffs — sacred weapon', () => {
  it('adds Charisma bonus to sacredWeaponBonus and hitBonus for melee and unarmed attacks', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'sacred_weapon' }];
      return undefined;
    });

    let result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');
    expect(result.sacredWeaponBonus).toBe(2);
    expect(result.hitBonus).toBe(9);

    const unarmedAttack = { ...mockAttack, weaponType: 'unarmed' };
    result = await buildAttackContextSync(unarmedAttack, mockStats, 'camp', 'normal');
    expect(result.sacredWeaponBonus).toBe(2);
  });

  it('caps sacred weapon Charisma bonus at minimum 1 for both negative and missing stats', async () => {
    const negativeStats = {
      ...mockStats,
      abilities: [
        { name: 'Charisma', bonus: -1 },
        { name: 'Strength', bonus: 4 },
      ],
    };
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'sacred_weapon' }];
      return undefined;
    });

    let result = await buildAttackContextSync(mockAttack, negativeStats, 'camp', 'normal');
    expect(result.sacredWeaponBonus).toBe(1);

    const missingChaStats = {
      ...mockStats,
      abilities: [
        { name: 'Strength', bonus: 4 },
      ],
    };
    result = await buildAttackContextSync(mockAttack, missingChaStats, 'camp', 'normal');
    expect(result.sacredWeaponBonus).toBe(1);
  });
});

describe('contextBuilder-sync: activeBuffs — vow of enmity', () => {
  it('sets advantage when vow_of_enmity is on target activeBuffs', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'vow_of_enmity' }];
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('advantage');
  });
});

describe('contextBuilder-sync: activeBuffs — clairvoyant combatant', () => {
  it('sets advantage when clairvoyant_combatant is active and target matches', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'clairvoyant_combatant' }];
      if (key === 'clairvoyantCombatantTarget') return 'Orc';
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('advantage');
  });

  it('does not set advantage when the bonded target does not match the attack target', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'clairvoyant_combatant' }];
      if (key === 'clairvoyantCombatantTarget') return 'Troll';
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBeUndefined();
  });
});

describe('contextBuilder-sync: activeBuffs — avenging angel', () => {
  it('sets advantage when avenging angel active and target is in aura', async () => {
    isAvengingAngelActive.mockReturnValue(true);
    isAuraTarget.mockReturnValue(true);

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.forcedMode).toBe('advantage');
  });
});

describe('contextBuilder-sync: activeBuffs — blessed warrior', () => {
  it('adds +2 to hitBonus and hitBonusFormula for melee and unarmed attacks', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'blessed_warrior' }];
      return undefined;
    });

    let result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');
    expect(result.hitBonus).toBe(9);
    expect(result.hitBonusFormula).toBe('To Hit = 4 + 2 + 1 + Blessed Warrior (2)');

    const unarmedAttack = { ...mockAttack, weaponType: 'unarmed' };
    result = await buildAttackContextSync(unarmedAttack, mockStats, 'camp', 'normal');
    expect(result.hitBonus).toBe(9);
  });
});

describe('contextBuilder-sync: activeBuffs — Defensive Duelist AC bonus', () => {
  // Owner ruling 2026-12-29 (test-maintain-bugs.md item 1): Defensive
  // Duelist is the DEFENDER's reaction — the builder reads the TARGET's DD
  // buff and CONSUMES the reaction lane's guarded acBonus (the defender's
  // validated PB, stamped at reactionBonusHandler.js:528-555). It must never
  // re-derive from the attacker's playerStats.proficiency (this builder
  // carries only the ATTACKER's stats), and the ATTACKER's own DD buff must
  // never fold into the target's AC (the retired routing bug read the
  // attacker's activeBuffs).
  it('folds the DEFENDER\'s guarded acBonus — never the attacker\'s buff or a PB recompute', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') {
        if (name === 'Fighter1') return [{ effect: 'defensive_duelist', acBonus: 6 }];
        if (name === 'Orc') return [{ effect: 'defensive_duelist', acBonus: 4 }];
      }
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    // 4 = the defender's (Orc) stored acBonus — not 6 (the attacker's buff),
    // not 2 (a playerStats.proficiency recompute; mockStats.proficiency = 2).
    expect(result.defensiveDuelistBonus).toBe(4);
  });

  it.each([
    ['a corrupt DD buff with no acBonus', [{ effect: 'defensive_duelist' }]],
    ['no DD buff at all', undefined],
  ])('yields bonus 0 for %s — the rules-true absent face, never a fabrication', async (_label, orcBuffs) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs' && name === 'Orc') return orcBuffs;
      return undefined;
    });

    const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

    expect(result.defensiveDuelistBonus).toBe(0);
  });
});
