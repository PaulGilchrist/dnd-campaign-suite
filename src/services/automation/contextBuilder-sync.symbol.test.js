// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// THEME 3 (owner ruling 2026-12-21 — Symbol build) — the contextBuilder-sync
// glyph consumers. Canonical owner of:
//   symbol_discord  — the holder's attack rolls at Disadvantage (the exact
//                     pesky_swarm MA-0275 twin in accumulateStoredEffectCounts;
//                     BOTH Disadvantage legs are engine-enforced, each in its
//                     own home — the attack-roll face is contextBuilder-sync.js
//                     accumulateStoredEffectCounts, the ability-check face is
//                     conditionEffects.js
//                     EARLY_TARGET_EFFECT_HANDLERS.symbol_discord, F-991-1;
//                     the registry entry carries the full RAW clause).
//   symbol_hopelessness / symbol_insanity — the holder's attacks are BLOCKED
//                     outright ("can't attack or target any creature with
//                     harmful abilities, spells, or other magical effects" /
//                     "can't take actions") via resolveBlockedAttackContext —
//                     this file's existing denial shape (the Antimagic Field /
//                     Resilient Sphere twins).
// Harness twin: contextBuilder-sync.stunning-strike.test.js (same mock set —
// the remaining contextBuilder-sync edges load clean under the mocked
// runtime store).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildAttackContextSync } from './contextBuilder-sync.js';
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

const { isActive: isAvengingAngelActive, isAuraTarget } = await import('./handlers/class-cleric-paladin/avengingAngelHandler.js');
const { buildBaseAttackContext } = await import('./common/damageRoll.js');
const { getInnateSorceryBonus } = await import('../combat/buffs/buffService.js');
const { getWolfAdvantageAgainst } = await import('../combat/auras/wolfAuraUtils.js');
const { getDuplicityAdvantageAgainst } = await import('../combat/auras/duplicityAuraUtils.js');
const { getLionDisadvantageAgainst } = await import('../combat/auras/lionAuraUtils.js');
const { getCoronaSaveDisadvantage } = await import('../combat/auras/coronaAuraUtils.js');

const mockStats = {
  name: 'Fighter1',
  level: 5,
  proficiency: 2,
  abilities: [
    { name: 'Charisma', bonus: 2 },
    { name: 'Strength', bonus: 4 },
    { name: 'Dexterity', bonus: 3 },
  ],
  automation: { passives: [] },
};

const mockAttack = {
  name: 'Longsword',
  damage: '1d8+4',
  damageType: 'Slashing',
  hitBonus: 7,
  hitBonusFormula: 'To Hit = 4 + 2 + 1',
  weaponType: 'melee',
};

function defaultBaseAttackContext(targetName = 'Orc') {
  buildBaseAttackContext.mockResolvedValue({
    target: { name: targetName },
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
  isAvengingAngelActive.mockReturnValue(false);
  isAuraTarget.mockReturnValue(false);
}

function withTargetEffects(tes) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (name === 'campaign' && key === 'targetEffects') return tes;
    if (key === 'activeBuffs') return [];
    return undefined;
  });
}

describe('contextBuilder-sync: Symbol glyph consumers (THEME 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    defaultBaseAttackContext();
    defaultAuraMocks();
  });

  describe('symbol_discord — the holder attacks at Disadvantage (pesky_swarm twin)', () => {
    it('sets disadvantage when the Discord te targets the attacker', async () => {
      withTargetEffects([{ effect: 'symbol_discord', target: 'Fighter1', source: 'Wizard1' }]);

      const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

      expect(result.forcedMode).toBe('disadvantage');
    });

    it('does not fold when the Discord te targets a different creature', async () => {
      withTargetEffects([{ effect: 'symbol_discord', target: 'Orc', source: 'Wizard1' }]);

      const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

      expect(result.forcedMode).toBeUndefined();
      expect(result.isAutoMiss).toBeUndefined();
    });
  });

  describe('symbol_hopelessness / symbol_insanity — the holder is DENIED attacks (blocked-context face)', () => {
    it.each([
      ['symbol_hopelessness', 'Hopelessness'],
      ['symbol_insanity', 'Insanity'],
    ])('%s on the attacker blocks the attack with the glyph-named denial', async (effect, label) => {
      withTargetEffects([{ effect, target: 'Fighter1', source: 'Wizard1' }]);

      const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

      expect(result.isAutoMiss).toBe(true);
      expect(result.rangeReason).toBe(`Symbol (${label}) prevents the target from attacking`);
      expect(result.notice).toBe(`Attack refused — the Symbol (${label}) glyph denies Fighter1 attacks.`);
    });

    it('does not block when the denial te targets a different creature (holder-side only)', async () => {
      withTargetEffects([{ effect: 'symbol_insanity', target: 'Orc', source: 'Wizard1' }]);

      const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

      expect(result.isAutoMiss).toBeUndefined();
      expect(result.forcedMode).toBeUndefined();
    });

    it('no symbol te → the byte-identical generic face (negative control)', async () => {
      withTargetEffects([{ effect: 'pesky_swarm', target: 'Orc', source: 'LairActions' }]);

      const result = await buildAttackContextSync(mockAttack, mockStats, 'camp', 'normal');

      expect(result.isAutoMiss).toBeUndefined();
      expect(result.forcedMode).toBeUndefined();
    });
  });
});