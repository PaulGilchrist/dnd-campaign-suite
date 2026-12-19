// @maintained-by-ai 2026-10-21
// Lane owner: rules.getPlayerStats speed passthrough (applyElfisLineageSpeed +
// applySpeedIncreasePassives, cited by #1254/#1255) and the computeSenses -> senseUtils
// chain (Third Eye / Umbral / Truesight / Blindsight) for both rulesets.
// canMoveThroughCreatureSpace -> rules-playerStats-advanced.test.js:164; initiative ->
// rules-playerStats-initiative.test.js; immunities/resistances -> rules.getPlayerStats.test.js:290;
// carryingCapacity DEFECT pin -> rules-carryingCapacity.test.js (moved out of rules-core).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../ui/dataLoader.js', () => ({
  loadSkills: vi.fn(),
  loadFeatData: vi.fn().mockResolvedValue([]),
  loadBackgroundData: vi.fn(() => null),
  loadWildMagicSurgeTable: vi.fn(async () => []),
  loadManeuvers: vi.fn(() => []),
}));

vi.mock('../../character/classRules.js', () => ({
  default: {
    getClass: vi.fn(),
    getFeatures: vi.fn(),
    getHighestSubclassLevel: vi.fn(),
    getRangerFeatures: vi.fn(() => ({ extraAttacks: 0 })),
  },
}));

vi.mock('../../character/classRules2024.js', () => ({
  default: { getClass: vi.fn(), getFeatures: vi.fn(), getHighestSubclassLevel: vi.fn() },
}));

vi.mock('../../character/race-rules/index.js', () => ({
  rules5e: {
    getRace: vi.fn(), getRacialBonus: vi.fn(), getImmunities: vi.fn(),
    getResistances: vi.fn(), getSenses: vi.fn(), getTraits: vi.fn(),
  },
  rules2024: { getRace: vi.fn(), getSenses: vi.fn(), getTraits: vi.fn() },
}));

vi.mock('./abilityCalc.js', () => ({
  getAbilities: vi.fn(), getHitPoints: vi.fn(), getCarryingCapacity: vi.fn(),
}));

vi.mock('./abilityCalc2024.js', () => ({
  getAbilities: vi.fn(), getHitPoints: vi.fn(), getCarryingCapacity: vi.fn(),
}));

vi.mock('./attackCalc.js', () => ({
  getAttacks: vi.fn(() => []),
  parseMagicItemName: vi.fn((name) => ({ baseName: name, magicBonus: 0 })),
}));

vi.mock('./attackCalc2024.js', () => ({ getAttacks: vi.fn() }));
vi.mock('./spellCalc.js', () => ({ getSpellAbilities: vi.fn(() => null) }));
vi.mock('./spellCalc2024.js', () => ({ getSpellAbilities: vi.fn(() => null) }));

vi.mock('../../character/proficiencyUtils.js', () => ({
  getProficiencyChoiceCount: vi.fn(() => 0),
  getProficiencies: vi.fn(() => [5, []]),
}));

vi.mock('../../character/proficiencyUtils2024.js', () => ({
  getProficiencyChoiceCount: vi.fn(() => 0),
  getProficiencies: vi.fn(() => [5, []]),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
getRuntimeValue: vi.fn(() => undefined) }));

vi.mock('../../combat/automation/automationService.js', () => ({
  collectAutomationFromFeatures: vi.fn(() => ({ passives: [], actions: [], specialActions: [] })),
  collectSaveModifiers: vi.fn(() => ({})),
  collectTurnStartEffects: vi.fn(() => []),
  getConditionImmunities: vi.fn(() => []),
  getConditionalImmunities: vi.fn(() => []),
  getEvasionEffects: vi.fn(() => []),
  getAllSaveProficiencies: vi.fn(() => []),
  evaluateAutoExpression: vi.fn(() => 0),
  buildAttackInfo: vi.fn(() => null),
}));

vi.mock('../../automation/handlers/class-other/elfishLineageHandler.js', () => ({
  getElfisLineageSelection: vi.fn(() => null),
  elfishLineageSpeedBonus: vi.fn(() => 0),
}));

vi.mock('../../character/featBuffService.js', () => ({
  computeAllFeatBuffs: vi.fn(() => ({
    abilityScoreIncreases: [],
    proficiencies: [],
    features: [],
  })),
}));

vi.mock('../../character/featureCategories.js', () => ({
  getCategories: vi.fn(() => ({
    actions: [],
    bonusActions: [],
    reactions: [],
    specialActions: [],
    characterAdvancement: [],
  })),
}));

import rules from '../rules.js';
import classRules from '../../character/classRules.js';
import classRules2024 from '../../character/classRules2024.js';
import { rules5e as raceRules, rules2024 as raceRules2024 } from '../../character/race-rules/index.js';
import * as abilityCalc from './abilityCalc.js';
import * as abilityCalc2024 from './abilityCalc2024.js';
import * as attackCalc from './attackCalc.js';
import * as automationService from '../../combat/automation/automationService.js';
import * as dataLoader from '../../ui/dataLoader.js';
import * as elfishLineageHandler from '../../automation/handlers/class-other/elfishLineageHandler.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';

const defaultSkills = [
  { name: 'Athletics', ability: 'Strength' },
  { name: 'Stealth', ability: 'Dexterity' },
  { name: 'Acrobatics', ability: 'Dexterity' },
  { name: 'Arcana', ability: 'Intelligence' },
  { name: 'History', ability: 'Intelligence' },
  { name: 'Perception', ability: 'Wisdom' },
  { name: 'Insight', ability: 'Wisdom' },
  { name: 'Persuasion', ability: 'Charisma' },
  { name: 'Deception', ability: 'Charisma' },
];

const defaultAbilities = [
  { name: 'Strength', totalScore: 15, bonus: 2, skills: [] },
  { name: 'Dexterity', totalScore: 14, bonus: 2, skills: [] },
  { name: 'Constitution', totalScore: 13, bonus: 1, skills: [] },
  { name: 'Intelligence', totalScore: 12, bonus: 1, skills: [] },
  { name: 'Wisdom', totalScore: 10, bonus: 0, skills: [] },
  { name: 'Charisma', totalScore: 8, bonus: -1, skills: [] },
];

const makePlayerSummary = (overrides = {}) => ({
  name: 'TestCharacter', level: 1, rules: '5e',
  class: { name: 'Fighter', saving_throws: [], languages: [], fightingStyles: [], proficiencies: [], class_levels: [{}], subclass: {}, major: {} },
  race: { name: 'Human', languages: ['Common'], traits: [] },
  languages: [],
  abilities: [
    { name: 'Strength', baseScore: 15, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
    { name: 'Dexterity', baseScore: 14, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
    { name: 'Constitution', baseScore: 13, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
    { name: 'Intelligence', baseScore: 12, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
    { name: 'Wisdom', baseScore: 10, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
    { name: 'Charisma', baseScore: 8, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
  ],
  inventory: { equipped: [], magicItems: [] },
  skillProficiencies: [], expertise: [], actions: [], bonusActions: [], reactions: [], specialActions: [], activeBuffs: [],
  ...overrides,
});

// useRuntimeState is NOT mocked by this file (the vi.mock path above resolves to a
// nonexistent module), so senseUtils/rules-helpers call the real getRuntimeValue.
// Third Eye tests spy it; the spy persists past vi.clearAllMocks, so setupDefaults
// restores it — without this, buffs leak into every later test in the file.
let runtimeSpy = null;
function restoreRuntimeSpy() {
  if (runtimeSpy) { runtimeSpy.mockRestore(); runtimeSpy = null; }
}
function mockRuntimeBuffs(value) {
  restoreRuntimeSpy();
  runtimeSpy = vi.spyOn(runtimeState, 'getRuntimeValue').mockReturnValue(value);
}

const setupDefaults = (overrides = {}) => {
  vi.mocked(dataLoader.loadSkills).mockResolvedValue(defaultSkills);
  classRules.getClass.mockReturnValue({ name: 'Fighter', hit_die: 10, saving_throws: [], proficiencies: [], class_levels: [{}], languages: [], subclass: {}, major: {}, ...overrides.class });
  raceRules.getRace.mockReturnValue({ name: 'Human', languages: ['Common'], traits: [], ...overrides.race });
  raceRules.getTraits.mockReturnValue({ actions: [], bonusActions: [], reactions: [], specialActions: [], characterAdvancement: [], ...overrides.traits });
  raceRules.getSenses.mockReturnValue(overrides.senses || []);
  raceRules.getImmunities.mockReturnValue(overrides.immunities || []);
  raceRules.getResistances.mockReturnValue(overrides.resistances || []);
  classRules.getFeatures.mockReturnValue({ actions: [], bonusActions: [], reactions: [], specialActions: [], characterAdvancement: [], ...overrides.features });
  automationService.collectAutomationFromFeatures.mockReturnValue(overrides.automation || { passives: [], actions: [], specialActions: [] });
  automationService.collectSaveModifiers.mockReturnValue({});
  automationService.collectTurnStartEffects.mockReturnValue([]);
  automationService.getConditionImmunities.mockReturnValue([]);
  automationService.getConditionalImmunities.mockReturnValue([]);
  automationService.getEvasionEffects.mockReturnValue([]);
  automationService.getAllSaveProficiencies.mockReturnValue([]);
  abilityCalc.getAbilities.mockResolvedValue(overrides.abilities || defaultAbilities);
  abilityCalc.getHitPoints.mockReturnValue(overrides.hitPoints ?? 12);
  restoreRuntimeSpy();
  attackCalc.getAttacks.mockReturnValue(overrides.attacks || []);
  elfishLineageHandler.getElfisLineageSelection.mockReturnValue(overrides.lineage ?? null);
  elfishLineageHandler.elfishLineageSpeedBonus.mockReturnValue(overrides.lineage === 'Wood Elf' ? 5 : 0);
};

const setup2024Defaults = (overrides = {}) => {
  vi.mocked(dataLoader.loadSkills).mockResolvedValue(defaultSkills);
  raceRules2024.getRace.mockReturnValue({ name: 'Human', languages: ['Common'], traits: [], ...overrides.race });
  raceRules2024.getSenses.mockReturnValue(overrides.senses || []);
  raceRules2024.getTraits.mockReturnValue({ actions: [], bonusActions: [], reactions: [], specialActions: [], characterAdvancement: [], ...overrides.traits });
  classRules2024.getClass.mockReturnValue({ name: 'Fighter', hit_die: 10, saving_throws: [], proficiencies: [], class_levels: [{}], languages: [], major: {}, ...overrides.class });
  classRules2024.getFeatures.mockReturnValue({ actions: [], bonusActions: [], reactions: [], specialActions: [], characterAdvancement: [], ...overrides.features });
  abilityCalc2024.getAbilities.mockResolvedValue(overrides.abilities || defaultAbilities);
  abilityCalc2024.getHitPoints.mockReturnValue(12);
  restoreRuntimeSpy();
  attackCalc.getAttacks.mockReturnValue(overrides.attacks || []);
  automationService.collectAutomationFromFeatures.mockReturnValue(overrides.automation || { passives: [], actions: [], specialActions: [] });
  automationService.collectSaveModifiers.mockReturnValue({});
  automationService.collectTurnStartEffects.mockReturnValue([]);
  automationService.getConditionImmunities.mockReturnValue([]);
  automationService.getConditionalImmunities.mockReturnValue([]);
  automationService.getEvasionEffects.mockReturnValue([]);
  automationService.getAllSaveProficiencies.mockReturnValue([]);
  elfishLineageHandler.getElfisLineageSelection.mockReturnValue(null);
  elfishLineageHandler.elfishLineageSpeedBonus.mockReturnValue(0);
};

const getPlayerStats = (playerSummary) =>
  rules.getPlayerStats({ allClasses: [], allEquipment: [], allMagicItems: [], allRaces: [], allSpells: [], playerSummary });

describe('rules.getPlayerStats - speed bonuses', () => {
  beforeEach(() => { vi.clearAllMocks(); setupDefaults(); });

  it('should add 5 ft speed for Wood Elf lineage', async () => {
    setupDefaults({ lineage: 'Wood Elf' });
    const playerSummary = makePlayerSummary({ speed: 30 });
    const result = await rules.getPlayerStats({ allClasses: [], allEquipment: [], allMagicItems: [], allRaces: [], allSpells: [], playerSummary });
    expect(result.speed).toBe(35);
  });

  it('should add speed_bonus when condition allows', async () => {
    setupDefaults({ automation: { passives: [{ type: 'passive_buff', effect: 'speed_bonus', bonusExpression: '15', condition: 'no_heavy_armor' }], actions: [], specialActions: [] } });
    const playerSummary = makePlayerSummary({ speed: 30 });
    const result = await rules.getPlayerStats({ allClasses: [], allEquipment: [], allMagicItems: [], allRaces: [], allSpells: [], playerSummary });
    expect(result.speed).toBe(45);
  });

  // Owner ruling 2026-12-18 (test-maintain-gated.md Wave 6 — the 5e catalog gap):
  // playerStats.equipment is now assigned for 5e too (the former 2024-only
  // assignment left the catalog empty for 5e and both Fast Movement armor gates
  // vacuously false). The catalog rides the production lane — App.jsx/CharSheet.jsx
  // pass the loaded equipment.json as allEquipment — NOT a summary-injected
  // equipment field (the pre-fix fixture shape).
  it('assigns the equipment catalog for 5e so the Fast Movement gates resolve against it', async () => {
    const allEquipment = [{ name: 'Plate Armor', equipment_category: 'Armor', armor_category: 'Heavy' }];
    const result = await rules.getPlayerStats({ allClasses: [], allEquipment, allMagicItems: [], allRaces: [], allSpells: [], playerSummary: makePlayerSummary() });
    expect(result.equipment).toEqual(allEquipment);
  });

  it('should not apply speed_bonus when wearing heavy armor with no_heavy_armor condition', async () => {
    setupDefaults({ automation: { passives: [{ type: 'passive_buff', effect: 'speed_bonus', bonusExpression: '10', condition: 'no_heavy_armor' }], actions: [], specialActions: [] } });
    const playerSummary = makePlayerSummary({
      speed: 30,
      inventory: { equipped: ['Plate Armor'], magicItems: [] },
    });
    // Enforcement (the ruling): the heavy-armor row rides allEquipment; the gate
    // resolves it and denies the +10. Under the former 2024-only assignment the
    // 5e catalog arrived empty through this lane, the gate was vacuously false,
    // and this pin would have returned 40. Disk-faithful row (equipment.json
    // :3395-3412) — armor_class is REQUIRED because allEquipment also feeds
    // getArmorClass in the same lane (the pre-fix fixture kept allEquipment
    // empty to dodge that read).
    const allEquipment = [{
      name: 'Plate Armor', equipment_category: 'Armor', armor_category: 'Heavy',
      armor_class: { base: 18, dex_bonus: false, max_bonus: null },
    }];
    const result = await rules.getPlayerStats({ allClasses: [], allEquipment, allMagicItems: [], allRaces: [], allSpells: [], playerSummary });
    expect(result.speed).toBe(30);
  });

  it('should not apply speed_bonus for a 5e shield-only character with no_armor_no_shield condition', async () => {
    setupDefaults({ automation: { passives: [{ type: 'passive_buff', effect: 'speed_bonus', bonusExpression: '10', condition: 'no_armor_no_shield' }], actions: [], specialActions: [] } });
    const playerSummary = makePlayerSummary({
      speed: 30,
      inventory: { equipped: ['Shield'], magicItems: [] },
    });
    // Disk-faithful corrected shield row (owner ruling 2026-12-18 — a shield is
    // not armor: equipment_category 'Shield', not 'Armor'). The gate denies via
    // the shield leg; the armor leg resolves false on the corrected row.
    const allEquipment = [{ name: 'Shield', equipment_category: 'Shield', armor_category: 'Shield' }];
    const result = await rules.getPlayerStats({ allClasses: [], allEquipment, allMagicItems: [], allRaces: [], allSpells: [], playerSummary });
    expect(result.speed).toBe(30);
  });
});

describe('rules.getPlayerStats - 5e senses', () => {
  beforeEach(() => { vi.clearAllMocks(); setupDefaults(); });

  // senseUtils.applyThirdEyeDarkvision branches via the 5e computeSenses lane:
  // upgrade below 120 ft, never downgrade, grant when absent. Exact-array
  // toEqual also pins that no Truesight/Blindsight appears without passives.
  it.each`
    label                            | raceSenses                                       | expectedSenses
    ${'upgrades 60 ft darkvision'}  | ${[{ name: 'Darkvision', value: '60 ft.' }]}  | ${[{ name: 'Darkvision', value: '120 ft.' }]}
    ${'never downgrades 120 ft'}    | ${[{ name: 'Darkvision', value: '120 ft.' }]} | ${[{ name: 'Darkvision', value: '120 ft.' }]}
    ${'grants missing darkvision'}  | ${[]}                                            | ${[{ name: 'Darkvision', value: '120 ft.' }]}
  `('Third Eye buff: $label', async ({ raceSenses, expectedSenses }) => {
    mockRuntimeBuffs([{ name: 'The Third Eye', effect: 'darkvision_120' }]);
    raceRules.getSenses.mockReturnValue(raceSenses);
    const result = await getPlayerStats(makePlayerSummary());
    expect(result.senses).toEqual(expectedSenses);
  });

  // senseUtils.applyTruesightSenses / applyBlindsightSenses branches in one pass:
  // missing range falls back to defaults, explicit range parses and normalizes
  // ("30 ft" -> "30 ft."), and existing entries are never stacked over.
  it.each`
    label                       | passives                                                                                                      | raceSenses                                                                        | expectedSenses
    ${'default ranges'}        | ${[{ type: 'passive_buff', effect: 'truesight' }, { type: 'passive_buff', effect: 'blindsight' }]}         | ${[{ name: 'Darkvision', value: '60 ft.' }]}                                     | ${[{ name: 'Darkvision', value: '60 ft.' }, { name: 'Truesight', value: '60 ft.' }, { name: 'Blindsight', value: '10 ft.' }]}
    ${'explicit ranges'}       | ${[{ type: 'passive_buff', effect: 'truesight', range: '120 ft.' }, { type: 'passive_buff', effect: 'blindsight', range: '30 ft' }]} | ${[]}                 | ${[{ name: 'Truesight', value: '120 ft.' }, { name: 'Blindsight', value: '30 ft.' }]}
    ${'existing entries kept'} | ${[{ type: 'passive_buff', effect: 'truesight', range: '120 ft.' }, { type: 'passive_buff', effect: 'blindsight', range: '60 ft' }]}  | ${[{ name: 'Truesight', value: '30 ft.' }, { name: 'Blindsight', value: '30 ft.' }]} | ${[{ name: 'Truesight', value: '30 ft.' }, { name: 'Blindsight', value: '30 ft.' }]}
  `('Truesight/Blindsight passives: $label', async ({ passives, raceSenses, expectedSenses }) => {
    setupDefaults({ automation: { passives, actions: [], specialActions: [] }, senses: raceSenses });
    const result = await getPlayerStats(makePlayerSummary());
    expect(result.senses).toEqual(expectedSenses);
  });
});

describe('rules.getPlayerStats - 2024 senses', () => {
  beforeEach(() => { vi.clearAllMocks(); setup2024Defaults(); });

  it('passes 2024 race senses through unchanged with no buffs or passives', async () => {
    setup2024Defaults({ senses: [{ name: 'Darkvision', value: '60 ft.' }] });
    const result = await getPlayerStats(makePlayerSummary({ rules: '2024' }));
    expect(result.senses).toEqual([{ name: 'Darkvision', value: '60 ft.' }]);
  });

  it('stacks Umbral Sight (+60), default Truesight and parsed Blindsight for a Gloom Stalker', async () => {
    setup2024Defaults({
      class: { name: 'Ranger', major: { name: 'Stalker' } },
      senses: [{ name: 'Darkvision', value: '120 ft.' }],
      automation: { passives: [{ type: 'passive_buff', effect: 'truesight' }, { type: 'passive_buff', effect: 'blindsight', range: '30 ft' }], actions: [], specialActions: [] },
    });
    const result = await getPlayerStats(makePlayerSummary({ rules: '2024' }));
    expect(result.senses).toEqual([
      { name: 'Darkvision', value: '180 ft.' },
      { name: 'Truesight', value: '60 ft.' },
      { name: 'Blindsight', value: '30 ft.' },
    ]);
  });

  it('applies Third Eye darkvision in 2024 mode', async () => {
    setup2024Defaults({ senses: [{ name: 'Darkvision', value: '60 ft.' }] });
    mockRuntimeBuffs([{ name: 'The Third Eye', effect: 'darkvision_120' }]);
    const result = await getPlayerStats(makePlayerSummary({ rules: '2024' }));
    expect(result.senses).toEqual([{ name: 'Darkvision', value: '120 ft.' }]);
  });
});
