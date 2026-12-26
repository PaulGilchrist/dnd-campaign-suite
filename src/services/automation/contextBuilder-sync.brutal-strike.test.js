// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// CLA-044 regression — SHEET-ATTACK lane (automation/contextBuilder-sync.js
// applyBrutalStrikeEffects via buildAttackContextSync): chosen Brutal Strike
// options grant registered targetEffects with NUMERIC feet (2024 classes.json:
// Forceful Blow = push_15ft; Hamstring Blow = speed_reduction, "only one at a
// time — the most recent"), anchor ONE expiration clock per hit, log the
// granted distance, consume the _brutalStrike sticky, and no-op when the
// sticky is absent. The pipeline lane's twin (combat/steps/
// attackRollBonuses-brutalStrike.test.js) owns dice-rolling + te-shape pins;
// this file owns the LANE wiring: replace filter, clock anchoring, formula
// join, sticky consume, inactive guard. Option names follow the disk-data
// mapping (Forceful Blow = push, Hamstring Blow = speed reduction).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildAttackContextSync } from './contextBuilder.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('./common/damageRoll.js', () => ({
  buildBaseAttackContext: vi.fn(),
}));
vi.mock('../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));
vi.mock('../maps/mapsService.js', () => ({ loadMapData: vi.fn() }));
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
vi.mock('../rules/combat/coverService.js', () => ({ computeCover: vi.fn() }));
vi.mock('../npcs/npcsService.js', () => ({ loadNPCs: vi.fn() }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  deleteRuntimeKey: vi.fn(),
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../combat/buffs/buffService.js', () => ({ getInnateSorceryBonus: vi.fn() }));
vi.mock('../combat/auras/wolfAuraUtils.js', () => ({ getWolfAdvantageAgainst: vi.fn() }));
vi.mock('../combat/auras/duplicityAuraUtils.js', () => ({ getDuplicityAdvantageAgainst: vi.fn() }));
vi.mock('../combat/auras/lionAuraUtils.js', () => ({ getLionDisadvantageAgainst: vi.fn() }));
vi.mock('../combat/auras/coronaAuraUtils.js', () => ({ getCoronaSaveDisadvantage: vi.fn() }));
vi.mock('./handlers/class-cleric-paladin/avengingAngelHandler.js', () => ({ isActive: vi.fn(), isAuraTarget: vi.fn(), handle: vi.fn() }));
vi.mock('./handlers/spells/sanctuaryHandler.js', () => ({ endSanctuary: vi.fn(), handle: vi.fn() }));
vi.mock('../automation/handlers/buffs/protectionFromEvilAndGoodHandler.js', () => ({
  isProtectionFromEvilAndGoodActive: vi.fn().mockReturnValue(false),
  isCreatureWarded: vi.fn().mockReturnValue(false),
  handle: vi.fn(),
}));
vi.mock('../automation/handlers/buffs/deathWardHandler.js', () => ({ isDeathWardActive: vi.fn().mockReturnValue(false) }));
vi.mock('../combat/automation/automationService.js', () => ({
  collectWeaponMastery: vi.fn().mockReturnValue({ baseMastery: null, extraMasteries: [] }),
}));
vi.mock('../combat/brutalStrikeSelection.js', () => ({ selectBrutalStrikeRiders: vi.fn() }));
vi.mock('../combat/automation/automationExpressions.js', () => ({ resolveDiceExpression: vi.fn() }));
vi.mock('../combat/automation/automationPassives.js', () => ({ isResilientSphereActive: vi.fn().mockReturnValue(false) }));
vi.mock('../encounters/combatData.js', () => ({ getCurrentCombatRound: vi.fn().mockReturnValue(1) }));
vi.mock('../rules/effects/expirationQueue.js', () => ({ addExpiration: vi.fn() }));
vi.mock('../ui/logService.js', () => ({ addEntry: vi.fn().mockResolvedValue({}) }));

const { buildBaseAttackContext } = await import('./common/damageRoll.js');
const { selectBrutalStrikeRiders } = await import('../combat/brutalStrikeSelection.js');
const { addExpiration } = await import('../rules/effects/expirationQueue.js');
const logService = await import('../ui/logService.js');
const { getWolfAdvantageAgainst } = await import('../combat/auras/wolfAuraUtils.js');
const { getDuplicityAdvantageAgainst } = await import('../combat/auras/duplicityAuraUtils.js');
const { getLionDisadvantageAgainst } = await import('../combat/auras/lionAuraUtils.js');
const { getCoronaSaveDisadvantage } = await import('../combat/auras/coronaAuraUtils.js');
const { getInnateSorceryBonus } = await import('../combat/buffs/buffService.js');

// 2024 classes.json mapping: Forceful Blow pushes 15 ft; Hamstring Blow
// reduces Speed by 15 ft until the start of the next turn.
const LV9_RIDER = {
  name: 'Brutal Strike',
  damageExpression: '1d10',
  options: [
    { name: 'Forceful Blow', effect: 'push_15ft' },
    { name: 'Hamstring Blow', effect: 'speed_reduction', value: '15_ft_until_start_of_next_turn' },
  ],
};

const stats = {
  name: 'Korgath',
  level: 20,
  proficiency: 6,
  class: { class_levels: [] },
  abilities: [{ name: 'Strength', bonus: 5 }],
  automation: { passives: [], actions: [] },
};

const attack = {
  name: 'Greataxe',
  damage: '1d12+5',
  damageType: 'Slashing',
  hitBonus: 11,
  hitBonusFormula: 'To Hit = 5 + 6',
  weaponType: 'melee',
};

function runtime({ stored = [], choices = null, active = true } = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (name === 'Korgath' && key === '_brutalStrikeActive') return active;
    if (name === 'Korgath' && key === '_brutalStrikeEffects') return choices;
    if (name === 'campaign' && key === 'targetEffects') return stored;
    return undefined;
  });
}

function storedWrites() {
  return setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'targetEffects').map(c => c[2]);
}

describe('CLA-044: Brutal Strike effect grants (sheet-attack lane)', () => {
  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    buildBaseAttackContext.mockResolvedValue({ target: { name: 'Bandit 1' }, targetName: 'Bandit 1', resistanceNotice: null });
    selectBrutalStrikeRiders.mockReturnValue([LV9_RIDER]);
    getWolfAdvantageAgainst.mockReturnValue({ advantage: false });
    getDuplicityAdvantageAgainst.mockReturnValue({ advantage: false });
    getLionDisadvantageAgainst.mockReturnValue({ disadvantage: false });
    getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
    getInnateSorceryBonus.mockReturnValue({ spellAdvantage: false, saveDcBonus: 0 });
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('Hamstring Blow replaces the stale speed_reduction te (most recent wins), keeps another attacker\'s row, anchors one clock, logs the distance, and consumes the sticky', async () => {
    const stale = { target: 'Bandit 1', source: 'Korgath', option: 'Hamstring Blow', effect: 'speed_reduction', value: 15, duration: 'until_start_of_next_turn' };
    const otherAttacker = { target: 'Ogre', source: 'Brone', option: 'Hamstring Blow', effect: 'speed_reduction', value: 15, duration: 'until_start_of_next_turn' };
    runtime({ stored: [stale, otherAttacker], choices: ['Hamstring Blow'] });

    await buildAttackContextSync(attack, stats, 'test-campaign', 'normal');

    // One whole-bucket write: the stale Korgath/Bandit row is replaced, Brone's
    // Ogre row survives, and the fresh grant carries NUMERIC feet (15, parsed
    // from the '15_ft_until_start_of_next_turn' token — never the raw string).
    const writes = storedWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual([
      otherAttacker,
      { target: 'Bandit 1', source: 'Korgath', option: 'Hamstring Blow', effect: 'speed_reduction', value: 15, duration: 'until_start_of_next_turn' },
    ]);
    // ONE anchored clock, fired at the attacker's next turn-start.
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
      attackerName: 'Korgath',
      targetName: 'Bandit 1',
      campaignName: 'test-campaign',
      expireOnCreatureName: 'Korgath',
      effects: [{ type: 'remove_target_effect', effectKey: 'speed_reduction', source: 'Korgath', option: 'Hamstring Blow', target: 'Bandit 1' }],
    }));
    // The log reports the granted distance from te.value.
    const grant = logService.addEntry.mock.calls.map(c => c[1]).find(e => e?.abilityName === 'Hamstring Blow');
    expect(grant).toBeDefined();
    expect(grant.description).toContain('speed reduced 15 ft');
    // The sticky is consumed: the next attack is not retroactively buffed.
    expect(setRuntimeValue).toHaveBeenCalledWith('Korgath', '_brutalStrikeActive', null, 'test-campaign');
    expect(setRuntimeValue).toHaveBeenCalledWith('Korgath', '_brutalStrikeEffects', null, 'test-campaign');
  });

  it('Forceful Blow grants the registered push te (15 ft, instant) and schedules no expiration clock', async () => {
    runtime({ choices: ['Forceful Blow'] });

    await buildAttackContextSync(attack, stats, 'test-campaign', 'normal');

    const writes = storedWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual([
      { target: 'Bandit 1', source: 'Korgath', option: 'Forceful Blow', effect: 'push', value: 15, duration: 'instant' },
    ]);
    expect(addExpiration).not.toHaveBeenCalled();
  });

  it('lv17 rider grants multiple chosen options and keeps the 2d10 dice clause in the damage formula', async () => {
    selectBrutalStrikeRiders.mockReturnValue([{
      name: 'Brutal Strike (Level 17)',
      damageExpression: '2d10',
      options: [
        { name: 'Forceful Blow', effect: 'push_15ft' },
        { name: 'Hamstring Blow', effect: 'speed_reduction', value: '15_ft_until_start_of_next_turn' },
        { name: 'Tiring Blow', effect: 'disadvantage_on_next_save' },
        { name: 'Sundering Blow', effect: 'next_attack_bonus', value: 5 },
      ],
    }]);
    runtime({ choices: ['Forceful Blow', 'Tiring Blow'] });

    const result = await buildAttackContextSync(attack, stats, 'test-campaign', 'normal');

    expect(result.autoDamageFormula).toBe('1d12+5 plus 2d10 [Brutal Strike]');
    const writes = storedWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual([
      { target: 'Bandit 1', source: 'Korgath', option: 'Forceful Blow', effect: 'push', value: 15, duration: 'instant' },
      { target: 'Bandit 1', source: 'Korgath', option: 'Tiring Blow', effect: 'disadvantage_on_next_save', value: null, noOpportunityAttacks: false, duration: 'until_start_of_next_turn' },
    ]);
    // Neither chosen option is a clocked effect — no expiration scheduled.
    expect(addExpiration).not.toHaveBeenCalled();
  });

  it('unknown option effect logs an error and grants nothing', async () => {
    selectBrutalStrikeRiders.mockReturnValue([{
      name: 'Brutal Strike',
      damageExpression: '1d10',
      options: [{ name: 'Mystery Blow', effect: 'not_registered' }],
    }]);
    runtime({ choices: ['Mystery Blow'] });

    await buildAttackContextSync(attack, stats, 'test-campaign', 'normal');

    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('not_registered'));
    expect(addExpiration).not.toHaveBeenCalled();
    expect(storedWrites()).toHaveLength(0);
  });

  it('does nothing when the sticky is not active (no dice, no grants, no consume)', async () => {
    runtime({ active: false, choices: ['Forceful Blow'] });

    const result = await buildAttackContextSync(attack, stats, 'test-campaign', 'normal');

    expect(result.autoDamageFormula || '').not.toContain('[Brutal Strike]');
    expect(addExpiration).not.toHaveBeenCalled();
    expect(storedWrites().some(list => list.some(te => te.option === 'Forceful Blow'))).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Korgath', '_brutalStrikeActive', null, 'test-campaign');
  });
});
