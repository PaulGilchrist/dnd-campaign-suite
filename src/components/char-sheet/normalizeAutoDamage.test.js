// @maintained-by-ai 2026-11-28
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { normalizeAutoDamage } from './useAttackDamageResolution.js';

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

import * as postCastRiderService from '../../services/rules/spells/postCastRiderService.js';

const EMPOWERED_EVOCATION = [{ name: 'Empowered Evocation' }];

// normalizeAutoDamage reads only playerStats?.attacks (registry lookup) and
// passes playerStats to the two mocked selector seams — nothing else.
const makePlayerStats = (overrides = {}) => ({
  attacks: [],
  ...overrides,
});

describe('normalizeAutoDamage', () => {
  beforeEach(() => {
    postCastRiderService.getEmpoweredEvocationFeatures.mockReturnValue([]);
    postCastRiderService.getEmpoweredEvocationIntModifier.mockReturnValue(0);
  });

  it('maps a fully-populated auto-damage popup to the exact pipeline attack + ctx', () => {
    const autoDamage = {
      name: 'Fire Bolt',
      formula: '1d10+4',
      damageType: 'Fire',
      targetName: 'Goblin',
      attackerName: 'TestWizard',
      autoDamageSchool: 'evocation',
      saveDc: 15,
      saveType: 'Dexterity',
      dcSuccess: 'half',
      isAutoCrit: false,
      overchannelActive: true,
      overchannelUseCount: 2,
      overchannelSpellLevel: 3,
      sneakAttackDice: 4,
      secondaryFormula: '1d6+2',
      secondaryName: 'Burn Hands Rider',
      secondaryDamageType: 'Fire',
      isCantrip: true,
      metamagicHeighten: true,
      metamagicTwinTarget: 'Orc',
      d20Roll: 18,
      isOpportunityAttack: true,
      attackType: 'spell',
    };

    const { attack, ctx } = normalizeAutoDamage(autoDamage, false, makePlayerStats());

    expect(attack).toEqual({
      name: 'Fire Bolt',
      damage: '1d10+4',
      damageType: 'Fire',
      weaponType: 'weapon',
      attackType: 'spell',
      school: 'evocation',
      properties: [],
      type: 'spell',
      isHordeBreaker: false,
    });
    expect(ctx).toEqual({
      attackName: 'Fire Bolt',
      hit: true,
      isCrit: false,
      isAutoCrit: false,
      isNatural20: false,
      targetName: 'Goblin',
      isBonusActionAttack: false,
      overchannelActive: true,
      overchannelUseCount: 2,
      overchannelSpellLevel: 3,
      sneakDice: 4,
      saveDc: 15,
      saveType: 'Dexterity',
      dcSuccess: 'half',
      autoDamageSource: true,
      empoweredEvocationModifier: 0,
      autoDamageSecondaryFormula: '1d6+2',
      autoDamageSecondaryName: 'Burn Hands Rider',
      autoDamageSecondaryDamageType: 'Fire',
      attackerName: 'TestWizard',
      isCantrip: true,
      metamagicHeighten: true,
      metamagicTwinTarget: 'Orc',
      autoDamageSchool: 'evocation',
      d20Roll: 18,
      isOpportunityAttack: true,
    });
  });

  // fix#202 zero-input floor: payload {} transports every token as undefined
  // (toEqual drops undefined keys) yet every || default still lands and nothing
  // throws (autoDamageSchool '' vs undefined-name is the discriminating byte).
  // Together with the full-populated test above this brackets the whole
  // mapping/defaults contract — intermediate payloads are the union of both.
  it('empty payload {} lands the full default shape with every token undefined', () => {
    const { attack, ctx } = normalizeAutoDamage({}, false, makePlayerStats());

    expect(attack).toEqual({ weaponType: 'weapon', properties: [], isHordeBreaker: false });
    expect(ctx).toEqual({
      hit: true,
      isCrit: false,
      isAutoCrit: false,
      isNatural20: false,
      targetName: null,
      isBonusActionAttack: false,
      overchannelActive: false,
      overchannelUseCount: 0,
      overchannelSpellLevel: 1,
      sneakDice: 0,
      autoDamageSource: true,
      empoweredEvocationModifier: 0,
      isCantrip: false,
      metamagicHeighten: false,
      metamagicTwinTarget: null,
      autoDamageSchool: '',
      isOpportunityAttack: false,
    });
  });

  it.each([
    // Unarmed weaponType is NAME-derived (before any registry lookup), so the
    // token survives both an empty registry and null playerStats (the optional
    // chain on playerStats?.attacks must not throw).
    { label: 'empty registry', stats: () => makePlayerStats({ attacks: [] }) },
    { label: 'null playerStats', stats: () => null },
  ])('unarmed weaponType is name-derived — survives $label', ({ stats }) => {
    const autoDamage = { name: 'Unarmed Strike', formula: '1d4', damageType: 'bludgeoning' };

    expect(normalizeAutoDamage(autoDamage, false, stats()).attack.weaponType).toBe('unarmed');
  });

  // fixpass#300 (#22 warMagic trio — ruling A): the dynamic-heal token
  // passthrough. The popup payload's token (produced by noSavePath, transported
  // by buildAutoDamage) must reach the pipeline ctx verbatim — the
  // post-damage chokepoint (handlePlainDamage) reads it off this ctx. Bare
  // passthrough: absent token stays undefined (the two exact-shape pins above
  // drop undefined keys and stay byte-identical).
  it('forwards a dynamicHealToken payload into the pipeline ctx verbatim', () => {
    const autoDamage = { name: 'Vampiric Touch', formula: '3d6', damageType: 'Necrotic', dynamicHealToken: 'half_damage' };

    const { ctx } = normalizeAutoDamage(autoDamage, false, makePlayerStats());

    expect(ctx.dynamicHealToken).toBe('half_damage');
  });

  it('leaves dynamicHealToken undefined on a payload without one (byte-inert)', () => {
    const { ctx } = normalizeAutoDamage({ name: 'Fire Bolt', formula: '1d10' }, false, makePlayerStats());

    expect(ctx.dynamicHealToken).toBeUndefined();
  });

  it.each([
    { isCrit: false, isAutoCrit: false, critFlags: { isCrit: false, isAutoCrit: false, isNatural20: false } },
    // isNatural20 tracks the raw isCrit arg ONLY — isAutoCrit alone must not
    // promote it, and isCrit must not leak into isNatural20's twin-failure.
    { isCrit: true, isAutoCrit: false, critFlags: { isCrit: true, isAutoCrit: true, isNatural20: true } },
    { isCrit: false, isAutoCrit: true, critFlags: { isCrit: true, isAutoCrit: true, isNatural20: false } },
    { isCrit: true, isAutoCrit: true, critFlags: { isCrit: true, isAutoCrit: true, isNatural20: true } },
  ])('crit resolution: isCrit=$isCrit isAutoCrit=$isAutoCrit', ({ isCrit, isAutoCrit, critFlags }) => {
    const { ctx } = normalizeAutoDamage(
      { name: 'Fire Bolt', formula: '1d10+4', damageType: 'Fire', isAutoCrit },
      isCrit,
      makePlayerStats(),
    );

    expect({ isCrit: ctx.isCrit, isAutoCrit: ctx.isAutoCrit, isNatural20: ctx.isNatural20 }).toEqual(critFlags);
  });

  it.each([
    {
      label: 'registry attack carries type/properties/isHordeBreaker; ctx.isBonusActionAttack stays false',
      auto: { name: 'Horde Breaker', formula: '1d6-1', damageType: 'Piercing', targetName: 'Zombie 2' },
      attacks: [{ name: 'Horde Breaker', weaponType: 'melee', properties: [], type: 'Bonus Action', isHordeBreaker: true }],
      expected: { name: 'Horde Breaker', damage: '1d6-1', damageType: 'Piercing', weaponType: 'melee', properties: [], type: 'Bonus Action', isHordeBreaker: true },
      ctxIsBonusActionAttack: false,
    },
    {
      label: '"Unarmed Strike" name wins over registry weaponType',
      auto: { name: 'Unarmed Strike', formula: '1d4+2', damageType: 'Bludgeoning' },
      attacks: [{ name: 'Unarmed Strike', weaponType: 'melee', properties: ['Light'], type: 'Action' }],
      expected: { name: 'Unarmed Strike', damage: '1d4+2', damageType: 'Bludgeoning', weaponType: 'unarmed', properties: ['Light'], type: 'Action', isHordeBreaker: false },
      ctxIsBonusActionAttack: false,
    },
    {
      label: 'SP-112: attackType/school tokens from popup; weaponType stays registry-authoritative',
      auto: { name: 'Spiritual Weapon', formula: '1d8+4', damageType: 'Force', autoDamageSchool: 'evocation', attackType: 'spell' },
      attacks: [{ name: 'Spiritual Weapon', weaponType: 'spell', attackType: 'spell', properties: [] }],
      expected: { name: 'Spiritual Weapon', damage: '1d8+4', damageType: 'Force', weaponType: 'spell', attackType: 'spell', school: 'evocation', properties: [], type: 'spell', isHordeBreaker: false },
      ctxIsBonusActionAttack: false,
    },
    {
      label: 'SP-112: school and attackType fall back to the registry entry when popup omits them',
      auto: { name: 'Spiritual Weapon', formula: '1d8+4', damageType: 'Force' },
      attacks: [{ name: 'Spiritual Weapon', weaponType: 'spell', attackType: 'spell', school: 'evocation', properties: [], type: 'Action' }],
      expected: { name: 'Spiritual Weapon', damage: '1d8+4', damageType: 'Force', weaponType: 'spell', attackType: 'spell', school: 'evocation', properties: [], type: 'Action', isHordeBreaker: false },
      ctxIsBonusActionAttack: false,
    },
    {
      label: 'SP-112: variant name misses the registry — default weaponType, tokens still ride',
      auto: { name: 'Spiritual Weapon: Move & Attack', formula: '1d8+4', damageType: 'Force', autoDamageSchool: 'evocation', attackType: 'spell' },
      attacks: [{ name: 'Spiritual Weapon', weaponType: 'spell', attackType: 'spell', school: 'evocation', properties: [] }],
      expected: { name: 'Spiritual Weapon: Move & Attack', damage: '1d8+4', damageType: 'Force', weaponType: 'weapon', attackType: 'spell', school: 'evocation', properties: [], type: 'spell', isHordeBreaker: false },
      ctxIsBonusActionAttack: false,
    },
    // fix#202: popup school is an INDEPENDENT SP-112 token — it rides onto the
    // attack even when attackType is absent, so attack.attackType/attack.type
    // stay undefined (both ||-fallbacks hit nothing on either side).
    {
      label: 'SP-112: popup school rides without attackType — type stays absent',
      auto: { name: 'Longsword', formula: '1d8+3', damageType: 'slashing', autoDamageSchool: 'evocation' },
      attacks: [{ name: 'Longsword', weaponType: 'weapon', properties: [] }],
      expected: { name: 'Longsword', damage: '1d8+3', damageType: 'slashing', weaponType: 'weapon', school: 'evocation', properties: [], isHordeBreaker: false },
      ctxIsBonusActionAttack: false,
    },
  ])('attack lookup: $label', ({ auto, attacks, expected, ctxIsBonusActionAttack }) => {
    const { attack, ctx } = normalizeAutoDamage(auto, false, makePlayerStats({ attacks }));

    expect(attack).toEqual(expected);
    expect(ctx.isBonusActionAttack).toBe(ctxIsBonusActionAttack);
  });

  // fix#121 signed law (2024/classes.json:13502 "add your Intelligence
  // modifier"): the modifier is ADDED signed — negatives apply. The old
  // `empEvocIntMod > 0` gate floored them to +0, inflating weak-caster damage.
  // `toBe` is Object.is-based, so expected: 0 also catches a '-0' clamp drift.
  it.each([
    { label: 'no features → 0', features: [], intMod: 3, school: 'evocation', stats: undefined, expected: 0 },
    { label: 'non-evocation school → 0', features: EMPOWERED_EVOCATION, intMod: 3, school: 'transmutation', stats: undefined, expected: 0 },
    { label: 'evocation + INT 3 → 3', features: EMPOWERED_EVOCATION, intMod: 3, school: 'evocation', stats: undefined, expected: 3 },
    { label: 'school match is case-insensitive', features: EMPOWERED_EVOCATION, intMod: 3, school: 'Evocation', stats: undefined, expected: 3 },
    { label: 'zero INT modifier → inert +0 (never -0)', features: EMPOWERED_EVOCATION, intMod: 0, school: 'evocation', stats: undefined, expected: 0 },
    { label: 'evocation + INT -1 → -1 (signed subtract, not floored)', features: EMPOWERED_EVOCATION, intMod: -1, school: 'evocation', stats: undefined, expected: -1 },
    // Null playerStats must short-circuit BOTH selector seams: with the mocks
    // primed to return a feature + INT 3, any unguarded call would yield 3.
    { label: 'null playerStats → 0 without consulting selectors', features: EMPOWERED_EVOCATION, intMod: 3, school: 'evocation', stats: null, expected: 0 },
  ])('empowered evocation: $label', ({ features, intMod, school, stats, expected }) => {
    postCastRiderService.getEmpoweredEvocationFeatures.mockReturnValue(features);
    postCastRiderService.getEmpoweredEvocationIntModifier.mockReturnValue(intMod);

    const { ctx } = normalizeAutoDamage(
      { name: 'Fire Bolt', formula: '1d10+4', damageType: 'Fire', autoDamageSchool: school },
      false,
      stats === undefined ? makePlayerStats() : stats,
    );

    expect(ctx.empoweredEvocationModifier).toBe(expected);
  });
});
