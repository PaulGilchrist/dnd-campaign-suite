// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// rules.getPlayerStats TRUNK-ORCHESTRATION lane: owns the call-ORDER and
// integration seams of rules.js getPlayerStats as observable bytes. The two
// full-output goldens (T1 5e / T2 2024) pin every trunk writer, so deleting or
// reordering a trunk step flips a byte; ruleset-distinguishing mock values
// (DEX 3 vs 4, HP 45 vs 78, module markers) kill dispatch swaps, and no golden
// contains a pre-baked key the trunk computes.
//
// Segment internals are owned by siblings (cite, never re-run):
//   CLA-229 usesMax re-resolve → rules.cla229-usesMax.test.js · CLA-396
//   saveProficiencies → rules.cla396-saveProficiencies.test.js · FT-047 ASI
//   reconcile → rules.ft047-keenMind.test.js · CLA-181 bonusSource →
//   rules-proficiencies.implementsOfMercy.test.js · proficiency tiers + HP/CC
//   passthrough → core/rules-playerStats-basics.test.js · expertSkills merge →
//   core/rules-playerStats-{featBuffs,fightingStyles-feats}.test.js ·
//   initiative → rules-initiative.test.js · AC → rules-armorClass lanes ·
//   speed/senses → core/rules-playerStats-senses-speed.test.js · racial traits
//   + input isolation (cloneDeep) → core/rules-playerStats-advanced.test.js ·
//   carryingCapacity raw law → core/rules-core.test.js · facade dispatch →
//   rules.test.js · factory seam → rulesFactory*.test.js · maneuvers →
//   core/maneuvers.test.js · Hunter's Prey → rules-hunterPrey.test.js.
//
// Uniquely owned HERE: CLA-209 Powerful Build grapple-escape push surviving the
// final saveModifiers re-collection (T3; cited by rules-playerStats-advanced) ·
// runtime Fey/Shadow seeds → MI→FT→ST free-cast writers (T4; cited by
// spellPreparationService.shadowTouched) · class.expertise-before-expertSkills
// order (T5) · retired top-level fightingStyles no-lift pin (T6 — the factory
// sibling stubs the trunk, so only this file pins the REAL trunk) · legacy "N
// from: X" placeholder filter (T7) · B1-7 magic-item saving_throw_bonus fold
// (T8 — the save-side twin of the ungated AC lane; disk-read magic-items.json
// rows; the fold semantics' pure twin lives in rules-magicItems.js).
//
// MOCK GRAPH DISCIPLINE: each vi.mock factory enumerates the COMPLETE export set
// of its live-graph importer (a missing export turns a future thunk-invoke into
// a silent skip — getCachedBackgroundData was such a gap); collectors return
// FRESH rows per call so the trunk's in-place pushes (CLA-209, free-cast) can't
// leak bytes across tests. Pure synchronous compute through the mock graph —
// zero timers/Date.now.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import rules from './rules.js'
import MAGIC_ITEMS from '../../../public/data/magic-items.json'

const { runtimeStore } = vi.hoisted(() => ({ runtimeStore: new Map() }))

vi.mock('../ui/utils.js', () => ({
  default: {
    getAbilityLongName: vi.fn((short) => ({
      STR: 'Strength',
      DEX: 'Dexterity',
      CON: 'Constitution',
      INT: 'Intelligence',
      WIS: 'Wisdom',
      CHA: 'Charisma',
    }[short] || short.toUpperCase())),
  },
}))

vi.mock('./core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn((name) => ({ baseName: name, magicBonus: 0 })),
  // Marker row distinguishes the 5e attackCalc module in the golden census.
  getAttacks: vi.fn(() => [{ name: 'Longsword' }]),
}))

vi.mock('./core/abilityCalc.js', () => ({
  getAbilities: vi.fn(() => [
    { name: 'Strength', bonus: 2, totalScore: 14 },
    { name: 'Dexterity', bonus: 3, totalScore: 16 },
    { name: 'Constitution', bonus: 2, totalScore: 14 },
    { name: 'Intelligence', bonus: 1, totalScore: 12 },
    { name: 'Wisdom', bonus: 0, totalScore: 10 },
    { name: 'Charisma', bonus: 0, totalScore: 10 },
  ]),
  getHitPoints: vi.fn(() => 45),
  // Live trunk collaborator via the extended getSubModules bundle (rules-core.js).
  getCarryingCapacity: vi.fn(() => 150),
}))

vi.mock('./core/abilityCalc2024.js', () => ({
  // Mutually-distinguishable from the 5e twin (DEX +4, HP 78): any ruleset
  // dispatch swap flips golden bytes.
  getAbilities: vi.fn(() => [
    { name: 'Strength', bonus: 1, totalScore: 12 },
    { name: 'Dexterity', bonus: 4, totalScore: 18 },
    { name: 'Constitution', bonus: 3, totalScore: 16 },
    { name: 'Intelligence', bonus: 0, totalScore: 10 },
    { name: 'Wisdom', bonus: 2, totalScore: 14 },
    { name: 'Charisma', bonus: 0, totalScore: 10 },
  ]),
  getHitPoints: vi.fn(() => 78),
  getCarryingCapacity: vi.fn(() => 999),
}))

vi.mock('./core/spellCalc.js', () => ({
  getSpellAbilities: vi.fn(() => ({})),
}))

vi.mock('./core/spellCalc2024.js', () => ({
  getSpellAbilities: vi.fn(() => ({ spellcastingAbility: 'WIS' })),
}))

vi.mock('./core/attackCalc2024.js', () => ({
  getAttacks: vi.fn(() => [{ name: 'Quarterstaff' }]),
}))

vi.mock('../character/classRules.js', () => ({
  default: {
    getClass: vi.fn((_allClasses, playerSummary) => ({
      name: playerSummary.class?.name || 'Fighter',
      subclass: playerSummary.class?.subclass || null,
      languages: [],
      class_levels: [],
      expertise: playerSummary.class?.expertise || [],
      // Mirrors the REAL 5e merge (classRules.js lodash merge preserves
      // file-carried keys like fightingStyles).
      ...(playerSummary.class?.fightingStyles ? { fightingStyles: playerSummary.class.fightingStyles } : {}),
    })),
    getFeatures: vi.fn(() => ({
      actions: [{ name: 'Action Surge' }],
      bonusActions: [],
      reactions: [],
      specialActions: [],
      characterAdvancement: [],
    })),
    getRangerFeatures: vi.fn(() => ({ extraAttacks: 0 })),
  },
}))

vi.mock('../character/classRules2024.js', () => ({
  default: {
    getClass: vi.fn((_allClasses, playerSummary) => ({
      name: playerSummary.class?.name || 'Monk',
      major: playerSummary.class?.major || null,
      languages: [],
      class_levels: [],
      // Mirrors the REAL 2024 Object.assign (preserves file-carried keys).
      ...(playerSummary.class?.fightingStyles ? { fightingStyles: playerSummary.class.fightingStyles } : {}),
    })),
    getFeatures: vi.fn(() => ({
      actions: [{ name: 'Extra Attack' }],
      bonusActions: [],
      reactions: [],
      specialActions: [],
      characterAdvancement: [],
    })),
  },
}))

vi.mock('../character/race-rules/index.js', () => ({
  rules5e: {
    getRace: vi.fn((_allRaces, playerSummary) => ({
      ...playerSummary.race,
      traits: playerSummary.race?.traits || [],
      languages: playerSummary.race?.languages || [],
    })),
    getTraits: vi.fn(() => ({
      actions: [],
      bonusActions: [],
      reactions: [],
      specialActions: [],
      characterAdvancement: [],
    })),
    // Distinguishable markers: immunities/resistances ownership transferred to
    // THIS file by rules-playerStats-senses-speed.test.js; a getImmunities/
    // getResistances swap at rules-senses.js flips golden bytes.
    getImmunities: vi.fn(() => ['Lightning']),
    getResistances: vi.fn(() => ['Cold']),
    getSenses: vi.fn(() => []),
  },
  rules2024: {
    getRace: vi.fn((_allRaces, playerSummary) => ({
      ...playerSummary.race,
      traits: playerSummary.race?.traits || [],
      languages: playerSummary.race?.languages || [],
    })),
    getTraits: vi.fn(() => ({
      actions: [],
      bonusActions: [],
      reactions: [],
      specialActions: [],
      characterAdvancement: [],
    })),
    getImmunities: vi.fn(() => ['Fire']),
    getResistances: vi.fn(() => ['Poison']),
    // Marker proves the FINAL senses write (computeSenses — the only senses
    // writer) AND pins the rules2024 module (vs rules5e) in the dispatch census.
    getSenses: vi.fn(() => [{ name: 'Darkvision', value: '120 ft.' }]),
  },
}))

vi.mock('../character/proficiencyUtils.js', () => ({
  // Arg-sensitive markers: skill vs non-skill lane swap flips golden bytes;
  // internals owned by the proficiencyUtils lanes.
  getProficiencies: vi.fn((_playerStats, skill) => (skill ? [2, ['Athletics']] : [4, ['Bagpipes']])),
  getProficiencyChoiceCount: vi.fn(() => 0),
}))

vi.mock('../character/proficiencyUtils2024.js', () => ({
  getProficiencies: vi.fn((_playerStats, skill) => (skill ? [3, ['Medicine']] : [5, ['Herbalism Kit']])),
  getProficiencyChoiceCount: vi.fn(() => 0),
}))

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((_name, key) => runtimeStore.get(key)),
}))

vi.mock('../shared/spell-utils.js', () => ({
  getSpellMaxLevel: vi.fn(() => 9),
}))

// COMPLETE export set for every live-graph importer (header mock-discipline
// note): getCachedBackgroundData was a past gap — consumers inside try/catch
// would turn a missing export into a silent skip.
vi.mock('../ui/dataLoader.js', () => ({
  loadFeatData: vi.fn(async () => ({ abilityScoreIncreases: [], proficiencies: [], features: [] })),
  loadSkills: vi.fn(async () => []),
  loadBackgroundData: vi.fn(() => null),
  getCachedBackgroundData: vi.fn(() => null),
  loadWildMagicSurgeTable: vi.fn(async () => []),
  loadManeuvers: vi.fn(async () => []),
}))

vi.mock('../character/featBuffService.js', () => ({
  computeAllFeatBuffs: vi.fn(() => ({
    abilityScoreIncreases: [],
    proficiencies: [],
    features: [],
  })),
}))

// Fresh automation object per call: the CLA-209 push and the free-cast writers
// mutate automation.specialActions in-place; a shared literal would leak rows
// across tests and fake-kill reorder mutants.
vi.mock('../combat/automation/automationService.js', () => ({
  collectAutomationFromFeatures: vi.fn(() => ({
    passives: [],
    actions: [],
    bonusActions: [],
    reactions: [],
    specialActions: [],
  })),
  collectSaveModifiers: vi.fn(() => []),
  collectTurnStartEffects: vi.fn(() => []),
  getConditionImmunities: vi.fn(() => []),
  getConditionalImmunities: vi.fn(() => []),
  getEvasionEffects: vi.fn(() => []),
  getAllSaveProficiencies: vi.fn(() => []),
  evaluateAutoExpression: vi.fn(() => 0),
  buildAttackInfo: vi.fn(() => null),
}))

vi.mock('../automation/handlers/class-other/elfishLineageHandler.js', () => ({
  getElfisLineageSelection: vi.fn(() => null),
  elfishLineageSpeedBonus: vi.fn(() => 0),
  handle: vi.fn(),
}))

// Fresh top-level summary per call (fresh-object discipline).
const makeSummary = (overrides = {}) => ({
  name: 'Trunk Fighter',
  rules: '5e',
  level: 5,
  race: { name: 'Human', languages: ['Common'] },
  class: { name: 'Fighter', subclass: { name: 'Champion' } },
  background: 'Soldier',
  abilities: [],
  inventory: { magicItems: [], equipped: [] },
  speed: 30,
  feats: [],
  ...overrides,
})

const getStats = (playerSummary, { allMagicItems = [] } = {}) => rules.getPlayerStats({
  allClasses: [],
  allEquipment: [],
  allMagicItems,
  allRaces: [],
  allSpells: [],
  playerSummary,
})

describe('rules.getPlayerStats trunk orchestration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    runtimeStore.clear()
  })

  // T1 — golden census, 5e direction. Exact full output: every trunk writer
  // contributes a pinned byte; deleting/reordering any step flips at least one
  // key. Owns immunities/resistances at rules-root (transferred by
  // rules-playerStats-senses-speed.test.js). class.fightingStyles: ['Defense']
  // exercises the canonical persisted shape riding the cr.getClass merge (the
  // former top-level lift is DELETED per the no-legacy migration — survival
  // through the factory is pinned by rulesFactory.fightingStyles.test.js;
  // Defense itself adds NO AC without armor, so AC stays 10+DEX).
  it('5e golden: every trunk step contributes exact bytes in fixed order', async () => {
    const result = await getStats(makeSummary({
      class: { name: 'Fighter', subclass: { name: 'Champion' }, fightingStyles: ['Defense'] },
    }))

    expect(result).toStrictEqual({
      name: 'Trunk Fighter',
      rules: '5e',
      level: 5,
      background: 'Soldier',
      feats: [],
      proficiency: 3,
      class: {
        name: 'Fighter',
        subclass: { name: 'Champion' },
        languages: [],
        class_levels: [],
        expertise: [],
        fightingStyles: ['Defense'],
      },
      wildMagicSurgeTable: [],
      race: { name: 'Human', languages: ['Common'], traits: [] },
      inventory: { magicItems: null, equipped: [] },
      // Shared catalog assignment (owner ruling 2026-12-18, test-maintain-gated.md
      // Wave 6 — the 5e catalog gap): the 5e trunk now carries the equipment key
      // too; the former 2024-only assignment left it absent here and the Fast
      // Movement armor gates resolved vacuously.
      equipment: [],
      actions: [{ name: 'Action Surge' }],
      bonusActions: [],
      reactions: [],
      specialActions: [],
      characterAdvancement: [],
      expertise: [],
      automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
      saveModifiers: [],
      evasionEffects: [],
      automationConditionImmunities: [],
      automationConditionalImmunities: [],
      turnStartEffects: [],
      languagesAllowed: 3,
      languages: ['Common'],
      proficienciesAllowed: 4,
      proficiencies: ['Bagpipes'],
      skillProficienciesAllowed: 2,
      skillProficiencies: ['Athletics'],
      saveProficiencies: [],
      allFeatures: [{ name: 'Action Surge' }],
      abilities: [
        { name: 'Strength', bonus: 2, totalScore: 14 },
        { name: 'Dexterity', bonus: 3, totalScore: 16 },
        { name: 'Constitution', bonus: 2, totalScore: 14 },
        { name: 'Intelligence', bonus: 1, totalScore: 12 },
        { name: 'Wisdom', bonus: 0, totalScore: 10 },
        { name: 'Charisma', bonus: 0, totalScore: 10 },
      ],
      hitPoints: 45,
      // Facade dispatches abilityCalc.getCarryingCapacity — lane stub value;
      // rules-core.test.js owns the honest raw-law twin against the real module.
      carryingCapacity: 150,
      speed: 30,
      initiative: 3,
      // computeInitiative boolean flags — trunk bytes, internals owned by
      // rules-playerStats-initiative.test.js.
      initiativeAdvantage: false,
      noSurprise: false,
      unseenAttackerAdvantageNegate: false,
      armorClass: 13,
      armorClassFormula: 'Unarmored AC (10) + Dexterity Bonus (3)',
      spellAbilities: {},
      attacks: [{ name: 'Longsword' }],
      immunities: ['Lightning'],
      resistances: ['Cold'],
      senses: [],
    })
    // Case-gate byte-map: the 5e direction must request '5e' feat data exactly.
    const { loadFeatData } = await import('../ui/dataLoader.js')
    expect(loadFeatData).toHaveBeenCalledWith('5e')
  })

  // T2 — golden census, 2024 direction (distinct fixture: level 9 → PB 4,
  // DEX +4, marker modules). Kills every 2024-only trunk step: magicItems []
  // (vs 5e null), background-feature traversal (null data → allFeatures
  // unchanged), bonusSource=class.major eager deref, the final senses override
  // of the early seed, and the 5e-only ABSENCE of immunities/resistances keys.
  // Equipment passthrough LEFT this kill list per owner ruling 2026-12-18
  // (Wave 6) — the assignment is shared now; both goldens pin the key.
  it('2024 golden: ruleset-specific writers and module dispatch exact bytes', async () => {
    const result = await getStats(makeSummary({
      rules: '2024',
      level: 9,
      class: { name: 'Monk', major: { name: 'Warrior of Mercy' } },
    }))

    expect(result).toStrictEqual({
      name: 'Trunk Fighter',
      rules: '2024',
      level: 9,
      background: 'Soldier',
      feats: [],
      proficiency: 4,
      class: {
        name: 'Monk',
        major: { name: 'Warrior of Mercy' },
        languages: [],
        class_levels: [],
      },
      wildMagicSurgeTable: [],
      race: { name: 'Human', traits: [], languages: ['Common'] },
      inventory: { magicItems: [], equipped: [] },
      equipment: [],
      senses: [{ name: 'Darkvision', value: '120 ft.' }],
      actions: [{ name: 'Extra Attack' }],
      bonusActions: [],
      reactions: [],
      specialActions: [],
      characterAdvancement: [],
      expertise: [],
      automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
      saveModifiers: [],
      evasionEffects: [],
      automationConditionImmunities: [],
      automationConditionalImmunities: [],
      turnStartEffects: [],
      languagesAllowed: 3,
      languages: ['Common'],
      proficienciesAllowed: 5,
      proficiencies: ['Herbalism Kit'],
      skillProficienciesAllowed: 3,
      skillProficiencies: ['Medicine'],
      saveProficiencies: [],
      allFeatures: [{ name: 'Extra Attack' }],
      abilities: [
        { name: 'Strength', bonus: 1, totalScore: 12 },
        { name: 'Dexterity', bonus: 4, totalScore: 18 },
        { name: 'Constitution', bonus: 3, totalScore: 16 },
        { name: 'Intelligence', bonus: 0, totalScore: 10 },
        { name: 'Wisdom', bonus: 2, totalScore: 14 },
        { name: 'Charisma', bonus: 0, totalScore: 10 },
      ],
      hitPoints: 78,
      // 2024 branch dispatches getCarryingCapacity — lane mock stub value.
      carryingCapacity: 999,
      speed: 30,
      initiative: 4,
      initiativeAdvantage: false,
      noSurprise: false,
      unseenAttackerAdvantageNegate: false,
      armorClass: 16,
      // Ordering canary: AC consumes the previously computed abilities — Monk
      // WIS +2 is absent if abilities aren't computed yet.
      armorClassFormula: 'Monk Wisdom Bonus (2) + Unarmored AC (10) + Dexterity Bonus (4)',
      spellAbilities: { spellcastingAbility: 'WIS' },
      attacks: [{ name: 'Quarterstaff' }],
    })
    const { loadFeatData, loadBackgroundData } = await import('../ui/dataLoader.js')
    expect(loadFeatData).toHaveBeenCalledWith('2024')
    expect(loadBackgroundData).toHaveBeenCalledWith('2024')
  })

  // T3 — CLA-209 (owned here, cited by rules-playerStats-advanced): the
  // Powerful Build grapple-escape modifier pushed AFTER the final saveModifiers
  // re-collection must SURVIVE it. Exact one-element census: moving the push
  // above the re-collection yields [] (collector mock), duplicating it yields
  // length 2, deleting applyPowerfulBuild loses hasPowerfulBuild.
  it('CLA-209: Powerful Build grapple-escape modifier survives the final saveModifiers re-collection', async () => {
    const result = await getStats(makeSummary({
      name: 'Goliath Test',
      rules: '2024',
      level: 5,
      class: { name: 'Fighter', major: {} },
      race: {
        name: 'Goliath',
        traits: [{
          name: 'Powerful Build',
          automation: { type: 'conditional_advantage', target: 'ability_check', condition: 'grappled', effect: 'advantage', casting_time: 'passive' },
        }],
        languages: ['Common'],
      },
    }))

    expect(result.hasPowerfulBuild).toBe(true)
    expect(result.sizeMultiplier).toBe(2)
    expect(result.saveModifiers).toStrictEqual([{
      source: 'Powerful Build',
      target: 'ability_check',
      condition: 'powerful_build_grapple_escape',
      effect: 'advantage',
      abilities: ['STR'],
    }])
  })

  // T4 — free-cast writer seam (sole owner: no lane pins the trunk invocation
  // of addMagicInitiateFreeCasts/addFeyTouchedFreeCast/addShadowTouchedFreeCasts;
  // ft035/#1257 lanes own feature-collection internals). Fey/Shadow seeds must
  // flow from the runtime store to the writers, so the whole chain is pinned:
  // runtime → seed keys → exact specialActions rows (resort order) →
  // automation.specialActions push order MI→FT→ST.
  it('free-cast seam: runtime seeds flow to MI→FT→ST writers in pinned push order', async () => {
    runtimeStore.set('feyTouchedSpell', 'Faerie Fire')
    runtimeStore.set('shadowTouchedSpell', 'Blur')

    const result = await getStats(makeSummary({
      magicInitiateInstances: [{ class: 'Cleric', level1Spell: 'Toll the Dead' }],
    }))

    expect(result.feyTouchedSpell).toBe('Faerie Fire')
    expect(result.shadowTouchedSpell).toBe('Blur')
    expect(result.specialActions).toStrictEqual([
      {
        name: 'Fey Magic',
        description: 'Fey Touched: Cast Faerie Fire once for free. Recharges on long rest.',
        type: 'free_spell',
        automation: { type: 'free_spell', spell: 'Faerie Fire', name: 'Fey Magic', uses: 1, recharge: 'long_rest' },
      },
      {
        name: 'Level 1 Spell [Instance 1]',
        description: 'Magic Initiate (Cleric): Cast Toll the Dead once for free. Recharges on long rest.',
        type: 'free_spell',
        automation: { type: 'free_spell', spell: 'Toll the Dead', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' },
      },
      {
        name: 'Shadow Magic',
        description: 'Shadow Touched: Cast Blur or Invisibility once each for free. Recharges on long rest.',
        type: 'free_spell',
        automation: { type: 'free_spell', spell: ['Blur', 'Invisibility'], name: 'Shadow Magic', uses: 1, recharge: 'long_rest', perSpellTracking: true },
      },
    ])
    expect(result.automation.specialActions).toStrictEqual([
      { type: 'free_spell', spell: 'Toll the Dead', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' },
      { type: 'free_spell', spell: 'Faerie Fire', name: 'Fey Magic', uses: 1, recharge: 'long_rest' },
      { type: 'free_spell', spell: ['Blur', 'Invisibility'], name: 'Shadow Magic', uses: 1, recharge: 'long_rest', perSpellTracking: true },
    ])
  })

  // T5 — expertise assembly seam: class.expertise merges at initActionArrays
  // BEFORE expertSkills pushes at applyProficiencyFeatBuffs. Exact ordered
  // census kills both deletions AND the merge-order swap. expertSkills merge
  // semantics owned by rules-playerStats-featBuffs/-fightingStyles-feats
  // (they feed expertise via summary, not class.expertise — no cross-pin).
  it('expertise seam: class.expertise lands before expertSkills', async () => {
    const result = await getStats(makeSummary({
      class: { name: 'Rogue', subclass: { name: 'Thief' }, expertise: ['Stealth'] },
      expertSkills: ['Perception'],
    }))

    expect(result.expertise).toStrictEqual(['Stealth', 'Perception'])
  })

  // T6 — no-legacy pin (bug-rulesfactory-wipes-fightingstyles-mapping): the
  // top-level fightingStyles→class.fightingStyles lift step is DELETED. A
  // summary carrying ONLY the retired top-level shape must reach no consumer:
  // the clone keeps the inert byte, class gains no fightingStyles key.
  // Re-adding a lift at either seam flips this pin. (The factory sibling's
  // no-legacy test stubs the trunk, so only this file pins the REAL trunk.)
  it('retired top-level fightingStyles shape grants nothing to class', async () => {
    const result = await getStats(makeSummary({ fightingStyles: ['Defense'] }))

    expect(result.fightingStyles).toStrictEqual(['Defense'])
    expect(result.class).toStrictEqual({
      name: 'Fighter',
      subclass: { name: 'Champion' },
      languages: [],
      class_levels: [],
      expertise: [],
    })
  })

  // T7 — legacy placeholder filter: proficiencies persisted from older saves as
  // "N from: X" choice placeholders (the shape raceBuffService emits) are
  // stripped on load; real entries pass through and the skill lane is untouched
  // (the filter only cleans the tool/gear lane). The extra real entry makes the
  // pin non-vacuous: a dead override would yield ['Bagpipes'] alone, a deleted
  // filter would keep the placeholders. The mock override is restored in-test
  // so the graph stays pristine for any test appended after this one.
  it('strips legacy "N from: X" placeholder proficiencies on load', async () => {
    const { getProficiencies } = await import('../character/proficiencyUtils.js')
    getProficiencies.mockImplementation((_playerStats, skill) => (skill
      ? [2, ['Athletics']]
      : [4, ['Bagpipes', "Healer's Tools", '3 from: Musical Instruments', '1 from: Arcana, History']]))

    try {
      const result = await getStats(makeSummary())

      expect(result.proficiencies).toStrictEqual(['Bagpipes', "Healer's Tools"])
      expect(result.skillProficiencies).toStrictEqual(['Athletics'])
    } finally {
      // Restore the shared mock even if an assertion throws — the graph must
      // stay pristine for every test appended after this one.
      getProficiencies.mockImplementation((_playerStats, skill) => (skill ? [2, ['Athletics']] : [4, ['Bagpipes']]))
    }
  })

  // T8 — B1-7 (test-maintain-adjudications.md): the magic-item
  // saving_throw_bonus fold (rules-magicItems.js applyMagicItemSaveBonuses,
  // trunk call right after abilities). The save-side twin of the ungated AC
  // lane (applyProtectionItems, W2(a) ruling 2026-12-18): the catalog field
  // had ZERO consumers before this lane, silently dropping the Cloak/Ring +1
  // saving throw for both rulesets. These pins kill the deleted trunk call, a
  // pre-abilities placement (the fold mutates getAbilities' output rows), and
  // any ruleset gate (both directions pinned). Catalog rows are DISK-READ
  // (public/data/magic-items.json bonuses.saving_throw_bonus), never
  // transcribed. The abilityCalc lane stubs model the real twins' save
  // contract (rows carry save — the real getAbilities always sets it) via
  // mockImplementationOnce, consumed by the single trunk call per test, so
  // the shared default rows never leak into the T1/T2 goldens.
  describe('magic-item saving_throw_bonus fold (B1-7)', () => {
    const cloak = MAGIC_ITEMS.find((item) => item.name === 'Cloak of Protection')
    const ring = MAGIC_ITEMS.find((item) => item.name === 'Ring of Protection')
    const iounStone = MAGIC_ITEMS.find((item) => item.name === 'Ioun Stone of Protection')

    it('5e: Cloak + Ring fold +2 into every ability save (disk rows declare saving_throw_bonus: 1 each)', async () => {
      const { getAbilities } = await import('./core/abilityCalc.js')
      getAbilities.mockImplementationOnce(() => [
        { name: 'Strength', bonus: 2, totalScore: 14, save: 5 },
        { name: 'Dexterity', bonus: 3, totalScore: 16, save: 6 },
        { name: 'Constitution', bonus: 2, totalScore: 14, save: 5 },
        { name: 'Intelligence', bonus: 1, totalScore: 12, save: 4 },
        { name: 'Wisdom', bonus: 0, totalScore: 10, save: 3 },
        { name: 'Charisma', bonus: 0, totalScore: 10, save: 3 },
      ])

      const result = await getStats(makeSummary({
        inventory: { magicItems: [{ name: 'Cloak of Protection' }, { name: 'Ring of Protection' }], equipped: [] },
      }), { allMagicItems: [cloak, ring] })

      expect(result.abilities.map((ability) => ability.save)).toEqual([7, 8, 7, 6, 5, 5])
    })

    it('2024: Cloak alone folds +1 (shared catalog — magicItems2024 aliases the same rows)', async () => {
      const { getAbilities: getAbilities2024 } = await import('./core/abilityCalc2024.js')
      getAbilities2024.mockImplementationOnce(() => [
        { name: 'Strength', bonus: 1, totalScore: 12, save: 4 },
        { name: 'Dexterity', bonus: 4, totalScore: 18, save: 7 },
        { name: 'Constitution', bonus: 3, totalScore: 16, save: 6 },
        { name: 'Intelligence', bonus: 0, totalScore: 10, save: 3 },
        { name: 'Wisdom', bonus: 2, totalScore: 14, save: 5 },
        { name: 'Charisma', bonus: 0, totalScore: 10, save: 3 },
      ])

      const result = await getStats(makeSummary({
        rules: '2024',
        level: 9,
        class: { name: 'Monk', major: { name: 'Warrior of Mercy' } },
        inventory: { magicItems: [{ name: 'Cloak of Protection' }], equipped: [] },
      }), { allMagicItems: [cloak] })

      expect(result.abilities.map((ability) => ability.save)).toEqual([5, 8, 7, 4, 6, 4])
    })

    it('control: a catalog row WITHOUT saving_throw_bonus leaves every save untouched', async () => {
      const { getAbilities } = await import('./core/abilityCalc.js')
      getAbilities.mockImplementationOnce(() => [
        { name: 'Strength', bonus: 2, totalScore: 14, save: 5 },
        { name: 'Dexterity', bonus: 3, totalScore: 16, save: 6 },
        { name: 'Constitution', bonus: 2, totalScore: 14, save: 5 },
        { name: 'Intelligence', bonus: 1, totalScore: 12, save: 4 },
        { name: 'Wisdom', bonus: 0, totalScore: 10, save: 3 },
        { name: 'Charisma', bonus: 0, totalScore: 10, save: 3 },
      ])

      // Ioun Stone of Protection declares bonuses.ac_bonus only (disk-read) —
      // the fold must skip it SILENTLY (the undefined-declaration guard): the
      // no-fallback loud refusal is reserved for a row that DECLARES a
      // non-numeric bonus. Absence is the normal catalog shape, not an error.
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const result = await getStats(makeSummary({
          inventory: { magicItems: [{ name: 'Ioun Stone of Protection' }], equipped: [] },
        }), { allMagicItems: [iounStone] })

        expect(result.abilities.map((ability) => ability.save)).toEqual([5, 6, 5, 4, 3, 3])
        expect(errorSpy).not.toHaveBeenCalled()
      } finally {
        errorSpy.mockRestore()
      }
    })
  })

  // T9 — THEME 2 (owner rulings 2026-12-21, items 2.1–2.4): the magic-item
  // ability-score fold (rules-magicItems.js applyMagicItemAbilityScoreBonuses)
  // sits BETWEEN getAbilities and the B1-7 save-bonus fold. The trunk pins the
  // ORDER the ruling mandates: the score fold re-derives save from scratch, the
  // save-bonus fold stacks on the RE-DERIVED base (never the stale one), and
  // hit points flow through automatically (getHitPoints reads the post-fold CON
  // bonus). Pure fold semantics are owned by rules-magicItems.test.js; this
  // block owns ONLY the trunk call order. Catalog rows are DISK-READ
  // (public/data/magic-items.json), never transcribed.
  describe('magic-item ability-score fold trunk order (THEME 2)', () => {
    const amulet = MAGIC_ITEMS.find((item) => item.index === 'amulet_of_health')
    const cloak = MAGIC_ITEMS.find((item) => item.index === 'cloak_of_protection')

    it('HP flow-through: the Amulet CON set (17→19) lands before getHitPoints reads the bonus', async () => {
      const { getAbilities, getHitPoints } = await import('./core/abilityCalc.js')
      getAbilities.mockImplementationOnce(() => [
        { name: 'Strength', bonus: 0, totalScore: 10, save: 0 },
        { name: 'Dexterity', bonus: 2, totalScore: 14, save: 2 },
        { name: 'Constitution', bonus: 3, totalScore: 17, save: 3 },
        { name: 'Intelligence', bonus: 1, totalScore: 12, save: 1 },
        { name: 'Wisdom', bonus: 1, totalScore: 12, save: 1 },
        { name: 'Charisma', bonus: 0, totalScore: 10, save: 0 },
      ])
      // The HP mock reads the CON bonus AT HP TIME: 4 proves the fold
      // (17→19, bonus +3→+4) already ran; a post-HP placement would read the
      // pre-fold 3.
      getHitPoints.mockImplementationOnce((ps) => ps.abilities.find((a) => a.name === 'Constitution').bonus)

      const result = await getStats(makeSummary({
        inventory: { magicItems: [{ name: 'Amulet of Health' }], equipped: [] },
      }), { allMagicItems: [amulet] })

      expect(result.abilities.find((a) => a.name === 'Constitution').totalScore).toBe(19)
      expect(result.hitPoints).toBe(4)
    })

    it('save-bonus fold stacks on the RE-DERIVED save — Amulet + Cloak, CON save 8 (not the stale 2+1=3, not the clobbered 7)', async () => {
      const { getAbilities } = await import('./core/abilityCalc.js')
      // CON 17, proficient: the mock row deliberately carries a STALE save (2)
      // — the fold must re-derive from the new bonus (4 + proficiency 3 = 7),
      // THEN Cloak's +1 stacks (8). The stale base, a pre-abilities placement,
      // and the reversed-order clobber are each killed by the pin.
      getAbilities.mockImplementationOnce(() => [
        { name: 'Strength', bonus: 0, totalScore: 10, save: 0, proficient: false },
        { name: 'Dexterity', bonus: 2, totalScore: 14, save: 2, proficient: false },
        { name: 'Constitution', bonus: 3, totalScore: 17, save: 2, proficient: true },
        { name: 'Intelligence', bonus: 1, totalScore: 12, save: 1, proficient: false },
        { name: 'Wisdom', bonus: 1, totalScore: 12, save: 1, proficient: false },
        { name: 'Charisma', bonus: 0, totalScore: 10, save: 0, proficient: false },
      ])

      const result = await getStats(makeSummary({
        level: 5,
        inventory: { magicItems: [{ name: 'Amulet of Health' }, { name: 'Cloak of Protection' }], equipped: [] },
      }), { allMagicItems: [amulet, cloak] })

      const con = result.abilities.find((a) => a.name === 'Constitution')
      expect(con.totalScore).toBe(19)
      expect(con.bonus).toBe(4)
      expect(con.save).toBe(8) // re-derived 4+3=7, then Cloak +1 = 8
    })
  })

  // T10 — THEME 2.5 (owner ruling 2026-12-21, item 2.5): the proficiency-lane
  // unification fold. bonuses.proficiency_bonus (Ioun Stone of Mastery, +1) folds
  // into playerStats.proficiency at the trunk — right after the magic-item catalog
  // resolves — so EVERY proficiency consumer (getAbilities saves/skills,
  // getAttacks to-hits, getSpellAbilities/computeSpellStats DCs, the sheet roll
  // buttons) reads the one folded field. Until this fold the stone was a
  // zero-consumer RAW claim. Catalog row is DISK-READ (public/data/magic-items.json
  // bonuses.proficiency_bonus), never transcribed. The consumers reading
  // playerStats.proficiency is pinned in their own lanes; this block owns the
  // trunk fold itself + the no-fallback refusal leg.
  describe('magic-item proficiency_bonus fold (THEME 2.5)', () => {
    const iounStoneMastery = MAGIC_ITEMS.find((item) => item.index === 'ioun_stone_of_mastery')
    const iounStoneProtection = MAGIC_ITEMS.find((item) => item.index === 'ioun_stone_of_protection')

    it('Ioun Stone of Mastery folds +1 into playerStats.proficiency (level 5 base 3 → 4)', async () => {
      const result = await getStats(makeSummary({
        level: 5,
        inventory: { magicItems: [{ name: 'Ioun Stone of Mastery' }], equipped: [] },
      }), { allMagicItems: [iounStoneMastery] })

      expect(result.proficiency).toBe(4)
    })

    it('control: a catalog row WITHOUT proficiency_bonus leaves proficiency at the level base', async () => {
      // Ioun Stone of Protection declares bonuses.ac_bonus only (disk-read) —
      // the fold must skip it SILENTLY (the undefined-declaration guard): the
      // no-fallback loud refusal is reserved for a row that DECLARES a
      // non-numeric bonus. Absence is the normal catalog shape, not an error.
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const result = await getStats(makeSummary({
          level: 5,
          inventory: { magicItems: [{ name: 'Ioun Stone of Protection' }], equipped: [] },
        }), { allMagicItems: [iounStoneProtection] })

        expect(result.proficiency).toBe(3)
        expect(errorSpy).not.toHaveBeenCalled()
      } finally {
        errorSpy.mockRestore()
      }
    })

    it('no-fallback: a non-numeric proficiency_bonus is refused loudly with ZERO fold', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const corrupt = { index: 'corrupt_stone', name: 'Corrupt Stone', bonuses: { proficiency_bonus: 'one' } }
        const result = await getStats(makeSummary({
          level: 5,
          inventory: { magicItems: [{ name: 'Corrupt Stone' }], equipped: [] },
        }), { allMagicItems: [corrupt] })

        expect(result.proficiency).toBe(3) // zero fold — the refused row contributes nothing
        expect(errorSpy.mock.calls.map((c) => c[0])).toContain('rules: magic item declares a non-numeric proficiency_bonus —')
      } finally {
        errorSpy.mockRestore()
      }
    })
  })
})