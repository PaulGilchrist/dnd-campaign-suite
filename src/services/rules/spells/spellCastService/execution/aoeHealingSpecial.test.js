// @maintained-by-ai 2026-12-12
// AoE-heal special lane: hub (execution/index.js) with REAL triggerSpells.js
// name guards behind the executeSpellCast facade; the four heal FEATURE
// services are mocked (producer sides owned by their own service tests:
// massCureWoundsService / falseLifeService / massHealingWordService /
// prayerOfHealingService).
//
// WHY THIS FILE EXISTS: sibling hub tests (earlyReturns-noDamage-healing.test.js,
// index.genericHealFortified.test.js) mock ./triggerSpells.js WHOLESALE, so the
// real-guard forwarder contract — disk row -> correct service with the exact
// tuple, chain short-circuit, swallow-undefined, CLA-389 rider order — is owned
// ONLY here.
//
// Current hub shape (post fix#121(c) #1463): the mass-heal chain is index.js
// :424-441 with exactly TWO arms — :428 Mass Cure Wounds (healRidersRun 'self')
// and :440 False Life (swallow). The former Mass Healing Word / Prayer of
// Healing legs were structurally dead (their disk rows carry automation.type
// without effects, consumed first by the :985 handleGenericAutomation arm) and
// were DELETED; the source-level dead-leg census is owned by
// earlyReturns-noDamage.arm-reachability.census.test.js:598.
//
// Owned here:
//  1. Real-guard forwarder contract (triggerSpells.js:433-439 / :457-463),
//     including the lowercase name gate; swallowed lanes resolve undefined
//     (:1017 merge) and still pay post-cast riders AFTER the forward (CLA-389).
//  2. #710-era hijack census — disk Mass Healing Word / Prayer of Healing rows
//     consumed at :985 with the {spell, automation} envelope; delegated from
//     earlyReturns-noDamage-healing.test.js:522-523.
//  3. Special-vs-hub boundary — Cure Wounds misses both guards and the hub IS
//     the producer at the :445 gate (rolls the MOD-folded formula once, reads
//     both HP keys; the forwarders read neither — HP census #1367).
//  4. lookupFullSpell (:213-232) — skip-on-area_of_effect (:215), URL by
//     playerStats.rules (:218), reject degrades to a loud log + verbatim forward.
//  5. Damage-rider hub seams (:1032-:1033 Blessed Strikes / Radiant Soul,
//     :1039 Overchannel) — pure computes owned by damageCalculation.test.js;
//     the hub 2->3 write census + save-path context bytes owned by
//     spellCastService.test.js 'overchannel (via hub)', which cites this file
//     for the roller formula, the 0->1 write and the plain-roll denial.
//  6. Psychic Spells component reduction (:202-210, applied :939) —
//     spellCastService.psychic-optin.test.js owns the damage-type opt-in
//     (CLA-268), NOT the component strip.
//
// NO-CLOCK: heals are instantaneous; no timers here (duration clocks live
// inside the producer services).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { executeSpellCast } from '../../spellCastService.js'
import * as applyHealing from '../../../combat/applyHealing.js'
import * as damageUtils from '../../../combat/damageUtils.js'
import * as runtime from '../../../../../hooks/runtime/useRuntimeState.js'

/* ------------------------------------------------------------------ */
/*  Mocks — internal collaborators; triggerSpells.js name guards and  */
/*  damageCalculation.js riders stay REAL (they are the pinned bytes) */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn((_char, key) => {
    if (key === 'activeConditions' || key === 'targetEffects') return []
    if (key === 'hitPoints') return 100
    if (key === 'currentHitPoints') return 30
    return undefined
  }),
}))

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 10, rolls: [1, 2, 3, 4], modifier: 0 })),
  rollExpressionMaximized: vi.fn(() => ({ total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true })), applyHealingRerollOnes: vi.fn((rolls) => ({ displayRolls: rolls, originalRolls: rolls })),
}))

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
  getLog: vi.fn(),
}))

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}))

vi.mock('../../../effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}))

vi.mock('../../../combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal' })),
  computeEffectiveSpellRange: vi.fn(() => 60),
  getDistanceFeet: vi.fn(() => 30),
  rangeToFeet: vi.fn((r) => typeof r === 'number' ? r : 60),
}))

vi.mock('../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
}))

vi.mock('../../../features/silenceService.js', () => ({
  getSilenceSource: vi.fn(() => null),
  isCreatureInSilenceZone: vi.fn(() => false),
}))

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}))

vi.mock('../../../features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
  triggerFriends: vi.fn(),
}))

vi.mock('../../postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(async () => null),
  triggerSpellThief: vi.fn(async () => null),
  triggerBewitchingMagic: vi.fn(async () => null),
  triggerSculptSpells: vi.fn(async () => null),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('../../postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(async () => {}),
  triggerPostCastAllyHeals: vi.fn(async () => {}),
}))

vi.mock('../../../features/smiteOfProtectionService.js', () => ({ triggerSmiteOfProtection: vi.fn(async () => {}) }))
vi.mock('../../../features/inspiringSmiteService.js', () => ({ triggerInspiringSmite: vi.fn(async () => {}) }))
vi.mock('../../../features/primalCompanionSpellShareService.js', () => ({ triggerPrimalCompanionSpellShare: vi.fn(async () => {}) }))
vi.mock('../../../features/wildMagicSurgeService.js', () => ({ triggerWildMagicSurge: vi.fn(async () => {}) }))
vi.mock('../../../features/healingWordService.js', () => ({ triggerHealingWord: vi.fn(async () => {}) }))
vi.mock('../../../features/fleshToStoneService.js', () => ({ triggerFleshToStone: vi.fn(async () => {}) }))
vi.mock('../../../features/holdMonsterService.js', () => ({ triggerHoldMonster: vi.fn(async () => {}) }))
vi.mock('../../../features/hypnoticPatternService.js', () => ({ triggerHypnoticPattern: vi.fn(async () => {}) }))
vi.mock('../../../features/massSuggestionService.js', () => ({ triggerMassSuggestion: vi.fn(async () => {}) }))
vi.mock('../../../features/suggestionService.js', () => ({ triggerSuggestion: vi.fn(async () => {}) }))
vi.mock('../../../features/ottoDanceService.js', () => ({ triggerOttoDance: vi.fn(async () => {}) }))
vi.mock('../../../features/resilientSphereService.js', () => ({ triggerResilientSphere: vi.fn(async () => {}) }))
vi.mock('../../../features/rayOfEnfeeblementService.js', () => ({ triggerRayOfEnfeeblement: vi.fn(async () => {}) }))
vi.mock('../../../features/compelledDuelService.js', () => ({ triggerCompelledDuel: vi.fn(async () => {}) }))
vi.mock('../../../features/globeOfInvulnerabilityService.js', () => ({ triggerGlobeOfInvulnerability: vi.fn(async () => {}) }))
vi.mock('../../../features/forcecageService.js', () => ({ triggerForcecage: vi.fn(async () => {}) }))
vi.mock('../../../features/blurService.js', () => ({ triggerBlur: vi.fn(async () => {}) }))
vi.mock('../../../features/expeditiousRetreatService.js', () => ({ triggerExpeditiousRetreat: vi.fn(async () => {}) }))
vi.mock('../../../features/crownOfMadnessService.js', () => ({ triggerCrownOfMadness: vi.fn(async () => {}) }))
vi.mock('../../../features/animalFriendshipService.js', () => ({ triggerAnimalFriendship: vi.fn(async () => {}) }))
vi.mock('../../../features/dominateBeastService.js', () => ({ triggerDominateBeast: vi.fn(async () => {}) }))
vi.mock('../../../features/dominateMonsterService.js', () => ({ triggerDominateMonster: vi.fn(async () => {}) }))
vi.mock('../../../features/dominatePersonService.js', () => ({ triggerDominatePerson: vi.fn(async () => {}) }))
vi.mock('../../../features/holyAuraService.js', () => ({ triggerHolyAura: vi.fn(async () => {}) }))
vi.mock('../../../features/powerWordStunService.js', () => ({ triggerPowerWordStun: vi.fn(async () => {}) }))
vi.mock('../../../features/seeInvisibilityService.js', () => ({ triggerSeeInvisibility: vi.fn(async () => {}) }))
vi.mock('../../../features/stinkingCloudService.js', () => ({ triggerStinkingCloud: vi.fn(async () => {}) }))
vi.mock('../../../features/sleetStormService.js', () => ({ triggerSleetStorm: vi.fn(async () => {}) }))
vi.mock('../../../features/faerieFireService.js', () => ({ triggerFaerieFire: vi.fn(async () => {}) }))
vi.mock('../../../features/viciousMockeryService.js', () => ({
  triggerViciousMockeryForGeneric: vi.fn(async () => {}),
}))
vi.mock('../../../features/imprisonmentService.js', () => ({ triggerImprisonment: vi.fn(async () => {}) }))
vi.mock('../../../features/removeCurseService.js', () => ({ triggerRemoveCurse: vi.fn(async () => {}) }))
vi.mock('../../../features/slowService.js', () => ({ triggerSlow: vi.fn(async () => {}) }))
vi.mock('../../../features/baneService.js', () => ({ triggerBaneSpell: vi.fn(async () => {}) }))
vi.mock('../../../features/blessService.js', () => ({ triggerBlessSpell: vi.fn(async () => {}) }))
vi.mock('../../../features/beaconOfHopeService.js', () => ({ triggerBeaconOfHope: vi.fn(async () => {}) }))
vi.mock('../../../features/massCureWoundsService.js', () => ({ triggerMassCureWounds: vi.fn(async () => {}) }))
vi.mock('../../../features/massHealingWordService.js', () => ({ triggerMassHealingWord: vi.fn(async () => {}) }))
vi.mock('../../../features/prayerOfHealingService.js', () => ({ triggerPrayerOfHealing: vi.fn(async () => {}) }))
vi.mock('../../../features/confusionService.js', () => ({ triggerConfusion: vi.fn(async () => {}) }))
vi.mock('../../../features/mazeService.js', () => ({ triggerMaze: vi.fn(async () => {}) }))
vi.mock('../../../features/falseLifeService.js', () => ({ triggerFalseLife: vi.fn(async () => {}) }))
vi.mock('../../../features/heroismService.js', () => ({ handle: vi.fn(), applyHeroism: vi.fn(), isHeroismActive: vi.fn() }))

vi.mock('../../../../automation/handlers/spells/sanctuaryHandler.js', () => ({
  endSanctuary: vi.fn(async () => {}),
}))

vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}))

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}))

vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(),
}))

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(async () => null),
  loadCombatSummary: vi.fn(),
}))

/* ------------------------------------------------------------------ */
/*  Asserted seams — mocked modules imported after the vi.mock block  */
/* ------------------------------------------------------------------ */

const { triggerMassCureWounds: mockMassCureWounds } = await import('../../../features/massCureWoundsService.js')
const { triggerFalseLife: mockFalseLife } = await import('../../../features/falseLifeService.js')
const { triggerMassHealingWord: mockMassHealingWord } = await import('../../../features/massHealingWordService.js')
const { triggerPrayerOfHealing: mockPrayerOfHealing } = await import('../../../features/prayerOfHealingService.js')
const { triggerWildMagicSurge: mockWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js')
const { triggerPostCastRiderSaves: mockPostCastRiderSaves } = await import('../../postCastRiderService.js')
const { executeHandler: mockExecuteHandler } = await import('../../../../automation/index.js')
const dice = await import('../../../../dice/diceRoller.js')

/* ------------------------------------------------------------------ */
/*  Fixtures — disk-faithful 5e rows from public/data/spells.json    */
/* ------------------------------------------------------------------ */

const MASS_CURE_WOUNDS = {
  index: 'mass-cure-wounds',
  name: 'Mass Cure Wounds',
  description: [
    'A wave of healing energy washes out from a point of your choice within range. Choose up to six creatures in a 30-foot-radius sphere centered on that point. Each target regains hit points equal to 3d8 + your spellcasting ability modifier. This spell has no effect on undead or constructs.',
  ],
  higher_level: [
    'When you cast this spell using a spell slot of 6th level or higher, the healing increases by 1d8 for each slot level above 5th.',
  ],
  range: '60 feet',
  components: ['V', 'S'],
  ritual: false,
  duration: 'Instantaneous',
  concentration: false,
  casting_time: '1 action',
  level: 5,
  // attack_type SYNCED TO DISK at #1014: the disk row LOST the stamp at #1010
  // (markers-only delete — the 5e field-absent convention); the stale inline
  // 'ranged' fixture never pinned behavior (the pure-heal forwarder arm
  // consumes the row before any stamp reader — #1010 proved the disk shape
  // flows green through the hub tests).
  heal_at_slot_level: { 5: '3d8 + MOD', 6: '4d8 + MOD', 7: '5d8 + MOD', 8: '6d8 + MOD', 9: '7d8 + MOD' },
  area_of_effect: { type: 'sphere', size: 30 },
  school: 'Conjuration',
  classes: ['Bard', 'Cleric', 'Druid'],
  subclasses: ['Life'],
}

const MASS_HEALING_WORD = {
  index: 'mass-healing-word',
  name: 'Mass Healing Word',
  description: [
    'As you call out words of restoration, up to six creatures of your choice that you can see within range regain hit points equal to 1d4 + your spellcasting ability modifier. This spell has no effect on undead or constructs.',
  ],
  higher_level: [
    'When you cast this spell using a spell slot of 4th level or higher, the healing increases by 1d4 for each slot level above 3rd.',
  ],
  range: '60 feet',
  components: ['V'],
  ritual: false,
  duration: 'Instantaneous',
  concentration: false,
  casting_time: '1 bonus action',
  level: 3,
  heal_at_slot_level: { 3: '1d4 + MOD', 4: '2d4 + MOD', 5: '3d4 + MOD', 6: '4d4 + MOD', 7: '5d4 + MOD', 8: '6d4 + MOD', 9: '7d4 + MOD' },
  school: 'Evocation',
  classes: ['Cleric'],
  subclasses: ['Lore'],
  automation: { type: 'mass_healing_word', action: 'bonus_action', casting_time: '1 bonus action', maxTargets: 6 },
}

const PRAYER_OF_HEALING = {
  index: 'prayer-of-healing',
  name: 'Prayer of Healing',
  description: [
    'Up to six creatures of your choice that you can see within range each regain hit points equal to 2d8 + your spellcasting ability modifier. This spell has no effect on undead or constructs.',
  ],
  higher_level: [
    'When you cast this spell using a spell slot of 3rd level or higher, the healing increases by 1d8 for each slot level above 2nd.',
  ],
  range: '30 feet',
  components: ['V'],
  ritual: false,
  duration: 'Instantaneous',
  concentration: false,
  casting_time: '10 minutes',
  level: 2,
  heal_at_slot_level: { 2: '2d8 + MOD', 3: '3d8 + MOD', 4: '4d8 + MOD', 5: '5d8 + MOD', 6: '6d8 + MOD', 7: '7d8 + MOD', 8: '8d8 + MOD', 9: '9d8 + MOD' },
  school: 'Evocation',
  classes: ['Cleric'],
  subclasses: ['Lore'],
  automation: { type: 'prayer_of_healing' },
}

const FALSE_LIFE = {
  index: 'false-life',
  name: 'False Life',
  description: [
    'Bolstering yourself with a necromantic facsimile of life, you gain 1d4 + 4 temporary hit points for the duration.',
  ],
  higher_level: [
    'When you cast this spell using a spell slot of 2nd level or higher, you gain 5 additional temporary hit points for each slot level above 1st.',
  ],
  range: 'Self',
  components: ['V', 'S', 'M'],
  material: 'A small amount of alcohol or distilled spirits.',
  ritual: false,
  duration: '1 hour',
  concentration: false,
  casting_time: '1 action',
  level: 1,
  heal_at_slot_level: { 1: '1d4 + 4', 2: '1d4 + 9', 3: '1d4 + 14', 4: '1d4 + 19', 5: '1d4 + 24', 6: '1d4 + 29', 7: '1d4 + 34', 8: '1d4 + 39', 9: '1d4 + 44' },
  school: 'Necromancy',
  classes: ['Sorcerer', 'Wizard'],
  subclasses: ['Lore'],
}

const CURE_WOUNDS = {
  index: 'cure-wounds',
  name: 'Cure Wounds',
  description: [
    'A creature you touch regains a number of hit points equal to 1d8 + your spellcasting ability modifier. This spell has no effect on undead or constructs.',
  ],
  higher_level: [
    'When you cast this spell using a spell slot of 2nd level or higher, the healing increases by 1d8 for each slot level above 1st.',
  ],
  range: 'Touch',
  components: ['V', 'S'],
  ritual: false,
  duration: 'Instantaneous',
  concentration: false,
  casting_time: '1 action',
  level: 1,
  heal_at_slot_level: { 1: '1d8 + MOD', 2: '2d8 + MOD', 3: '3d8 + MOD', 4: '4d8 + MOD', 5: '5d8 + MOD', 6: '6d8 + MOD', 7: '6d8 + MOD', 8: '8d8 + MOD', 9: '9d8 + MOD' },
  school: 'Evocation',
  classes: ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger'],
  subclasses: ['Lore', 'Life'],
}

const SACRED_FLAME = {
  index: 'sacred-flame',
  name: 'Sacred Flame',
  description: [
    "Flame-like radiance descends on a creature that you can see within range. The target must succeed on a dexterity saving throw or take 1d8 radiant damage. The target gains no benefit from cover for this saving throw.",
  ],
  higher_level: [
    "The spell's damage increases by 1d8 when you reach 5th level (2d8), 11th level (3d8), and 17th level (4d8).",
  ],
  range: '60 feet',
  components: ['V', 'S'],
  ritual: false,
  duration: 'Instantaneous',
  concentration: false,
  casting_time: '1 action',
  level: 0,
  attack_type: null,
  damage: { damage_type: 'Radiant', damage_at_character_level: { 1: '1d8', 5: '2d8', 11: '3d8', 17: '4d8' } },
  dc: { dc_type: 'DEX', dc_success: 'none' },
  school: 'Evocation',
  classes: ['Cleric'],
  subclasses: ['Lore'],
}

const HEAT_METAL = {
  index: 'heat-metal',
  name: 'Heat Metal',
  description: [
    'Choose a manufactured metal object, such as a metal weapon or a suit of heavy or medium metal armor, that you can see within range. You cause the object to glow red-hot. Any creature in physical contact with the object takes 2d8 fire damage when you cast the spell. Until the spell ends, you can use a bonus action on each of your subsequent turns to cause this damage again.<br/><br/>If a creature is holding or wearing the object and takes the damage from it, the creature must succeed on a constitution saving throw or drop the object if it can. If it does not drop the object, it has disadvantage on attack rolls and ability checks until the start of your next turn.',
  ],
  higher_level: [
    'When you cast this spell using a spell slot of 3rd level or higher, the damage increases by 1d8 for each slot level above 2nd.',
  ],
  range: '60 feet',
  components: ['V', 'S', 'M'],
  material: 'A piece of iron and a flame.',
  ritual: false,
  duration: 'Up to 1 minute',
  concentration: true,
  casting_time: '1 action',
  level: 2,
  damage: { damage_type: 'Fire', damage_at_slot_level: { 2: '2d8', 3: '3d8', 4: '4d8', 5: '5d8', 6: '6d8', 7: '7d8', 8: '8d8', 9: '9d8' } },
  dc: { dc_type: 'CON', dc_success: 'other', description: 'Can choose to not drop the object' },
  school: 'Transmutation',
  classes: ['Bard', 'Druid'],
  subclasses: ['Lore'],
}

const DISK_5E_SPELLS = [MASS_CURE_WOUNDS, MASS_HEALING_WORD, PRAYER_OF_HEALING, FALSE_LIFE, CURE_WOUNDS, SACRED_FLAME, HEAT_METAL]

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: {
      spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5,
    },
    automation: { passives: [] },
    hitPoints: 100,
    ...overrides,
  }
}

function makeServices(overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: makePlayerStats(),
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
    attackerPos: null, targetPos: null,
    featEffects: {},
    campaignName: 'test-campaign',
    mapName: 'test-map',
    ...overrides,
  }
}

/* ------------------------------------------------------------------ */
/*  Suite — AoE-heal special chain + carried riders                    */
/* ------------------------------------------------------------------ */

describe('executeSpellCast — AoE-heal special chain (index.js :424-441, post-#1463) and riders', () => {
  let fetchStub

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(damageUtils.getCombatContext).mockResolvedValue(null)
    vi.mocked(applyHealing.applyHealingToTarget).mockReturnValue(null)
    vi.mocked(runtime.getRuntimeValue).mockImplementation((_char, key) => {
      if (key === 'activeConditions' || key === 'targetEffects') return []
      if (key === 'hitPoints') return 100
      if (key === 'currentHitPoints') return 30
      return undefined
    })
    // URL-aware fetch: serve the disk rows on BOTH tiers — the lookup tests
    // pin the URL CHOICE by ruleset, not the tier contents (a 2024 miss would
    // console.error 'Spell not found' and muddy the output).
    fetchStub = vi.fn(async (url) => {
      if (url === '/data/spells.json' || url === '/data/2024/spells.json') {
        return { ok: true, status: 200, json: async () => DISK_5E_SPELLS }
      }
      throw new Error(`unexpected fetch url: ${url}`)
    })
    vi.stubGlobal('fetch', fetchStub)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const hpReads = () => runtime.getRuntimeValue.mock.calls.filter(c => c[1] === 'hitPoints' || c[1] === 'currentHitPoints')

  // ------------------------------------------------------------------
  // Real-guard forwarder contract — the hub forwards, never produces.
  // triggerSpells.js runs REAL here (siblings mock it wholesale), so these
  // pins own the disk-row -> service tuple contract end to end.
  // ------------------------------------------------------------------
  describe('mass-heal chain forwarders — real triggerSpells guards (:433-439 / :457-463)', () => {
    it('routes disk Mass Cure Wounds (:428 arm) to triggerMassCureWounds with the exact tuple, short-circuits the chain, rolls nothing, resolves undefined, and the name gate is case-insensitive (#1384 producer owns the dice)', async () => {
      const services = makeServices()
      const input = { ...MASS_CURE_WOUNDS }

      const result = await executeSpellCast(input, { slotLevel: 5 }, services)

      expect(mockMassCureWounds).toHaveBeenCalledTimes(1)
      const [spellArg, ctxArg, statsArg, campaignArg, mapArg] = mockMassCureWounds.mock.calls[0]
      expect(spellArg).toBe(input)
      expect(ctxArg).toEqual({ slotLevel: 5, metamagicHeighten: false })
      expect(statsArg).toBe(services.playerStats)
      expect(campaignArg).toBe('test-campaign')
      expect(mapArg).toBe('test-map')
      // Chain short-circuits: the sibling False Life arm stays untouched.
      expect(mockFalseLife).not.toHaveBeenCalled()
      // Forwarder-vs-producer (#1335/#1455): the hub never rolls, never heals
      // directly, and never reads HP keys even though the disk row carries
      // heal_at_slot_level.
      expect(dice.rollExpression).not.toHaveBeenCalled()
      expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled()
      expect(hpReads()).toEqual([])
      // Swallow contract: the consumed lane resolves undefined (:1017 merge).
      expect(result).toBeUndefined()
      // CLA-389 (:1017): the swallowed lane still pays post-cast triggers, after the forward.
      expect(mockPostCastRiderSaves).toHaveBeenCalledTimes(1)
      expect(mockWildMagicSurge).toHaveBeenCalledTimes(1)
      expect(mockMassCureWounds.mock.invocationCallOrder[0])
        .toBeLessThan(mockWildMagicSurge.mock.invocationCallOrder[0])

      // The name gate is case-insensitive: an all-caps cast still routes
      // through the same arm and forwards the ORIGINAL object.
      const upper = { ...MASS_CURE_WOUNDS, name: 'MASS CURE WOUNDS' }
      const upperResult = await executeSpellCast(upper, { slotLevel: 5 }, services)
      expect(mockMassCureWounds).toHaveBeenCalledTimes(2)
      expect(mockMassCureWounds.mock.calls[1][0]).toBe(upper)
      expect(upperResult).toBeUndefined()
    })

    it('routes disk False Life (:440 arm) to triggerFalseLife only — the temp-HP ladder is never rolled at the hub (#1361 forwarder)', async () => {
      const services = makeServices()
      const input = { ...FALSE_LIFE }

      const result = await executeSpellCast(input, { slotLevel: 1 }, services)

      expect(mockFalseLife).toHaveBeenCalledTimes(1)
      const [spellArg, ctxArg, statsArg, campaignArg, mapArg] = mockFalseLife.mock.calls[0]
      expect(spellArg).toBe(input)
      expect(ctxArg).toEqual({ slotLevel: 1, metamagicHeighten: false })
      expect(statsArg).toBe(services.playerStats)
      expect(campaignArg).toBe('test-campaign')
      expect(mapArg).toBe('test-map')
      expect(mockMassCureWounds).not.toHaveBeenCalled()
      expect(dice.rollExpression).not.toHaveBeenCalled()
      expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
      expect(hpReads()).toEqual([])
      expect(result).toBeUndefined()
      // CLA-389: the swallowed lane still pays post-cast triggers, after the forward.
      expect(mockPostCastRiderSaves).toHaveBeenCalledTimes(1)
      expect(mockWildMagicSurge).toHaveBeenCalledTimes(1)
      expect(mockFalseLife.mock.invocationCallOrder[0])
        .toBeLessThan(mockWildMagicSurge.mock.invocationCallOrder[0])
    })

    it('#710-era hijack census: disk Mass Healing Word / Prayer of Healing rows carry automation.type WITHOUT effects and are consumed by the handleGenericAutomation arm (index.js:985) BEFORE the mass-heal chain — the heal feature triggers never run, the hub rolls no dice, and the consumed lane resolves undefined', async () => {
      for (const [row, slotLevel, featureTrigger] of [
        [MASS_HEALING_WORD, 3, mockMassHealingWord],
        [PRAYER_OF_HEALING, 2, mockPrayerOfHealing],
      ]) {
        const services = makeServices()
        const input = { ...row }

        const result = await executeSpellCast(input, { slotLevel }, services)

        expect(mockExecuteHandler).toHaveBeenCalledTimes(1)
        const envelope = mockExecuteHandler.mock.calls[0][0]
        expect(envelope.spell).toBe(input)
        expect(envelope.automation).toBe(input.automation)
        expect(featureTrigger).not.toHaveBeenCalled()
        expect(dice.rollExpression).not.toHaveBeenCalled()
        expect(result).toBeUndefined()

        vi.clearAllMocks()
        vi.mocked(damageUtils.getCombatContext).mockResolvedValue(null)
      }
    })
  })

  // ------------------------------------------------------------------
  // Special-vs-hub boundary: a generic heal row misses every guard
  // ------------------------------------------------------------------
  describe('boundary — generic heal rows reach runGenericHealPath (:445)', () => {
    it('Cure Wounds misses both heal-chain guards and the hub PRODUCES the heal: rolls the MOD-folded expression once, reads both HP keys, and returns the full generic result (#1335/#1455 compute-vs-forward)', async () => {
      const services = makeServices()

      const result = await executeSpellCast({ ...CURE_WOUNDS }, { slotLevel: 1 }, services)

      // Both remaining heal-chain guards decline the generic row.
      expect(mockMassCureWounds).not.toHaveBeenCalled()
      expect(mockFalseLife).not.toHaveBeenCalled()

      // '1d8 + MOD' folds the caster's +5 INT modifier at the generic lane.
      expect(dice.rollExpression).toHaveBeenCalledTimes(1)
      expect(dice.rollExpression.mock.calls[0][0]).toBe('1d8 + 5')

      // HP census #1367: the generic producer lane reads BOTH HP keys
      // (maxHp 100, currentHp 30 -> actualHeal = min(10, 70) = 10);
      // the forwarders above read neither.
      expect(new Set(hpReads().map(c => c[1]))).toEqual(new Set(['hitPoints', 'currentHitPoints']))

      // Combat-summary forwarding lives downstream of the hub roll.
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled()

      expect(result).toEqual({
        targetName: 'Goblin',
        healAmount: 10,
        formula: '1d8 + 5',
        rolls: [1, 2, 3, 4],
        rawTotal: 10,
        bonusHeal: 0,
        bonusDetails: [],
        healingRerollOriginalRolls: null,
        healingRerollDisplayRolls: [1, 2, 3, 4],
      })
    })
  })

  // ------------------------------------------------------------------
  // lookupFullSpell (:213-232) — URL-aware, skip-on-AoE, graceful on reject
  // ------------------------------------------------------------------
  describe('spell lookup (:213-232)', () => {
    it('skips lookup for rows carrying area_of_effect and picks the URL by ruleset (:215/:218)', async () => {
      // Mass Cure Wounds disk row has area_of_effect -> no fetch at all.
      await executeSpellCast({ ...MASS_CURE_WOUNDS }, { slotLevel: 5 }, makeServices())
      expect(fetchStub).not.toHaveBeenCalled()

      // False Life has no area_of_effect -> 5e URL exactly once.
      await executeSpellCast({ ...FALSE_LIFE }, { slotLevel: 1 }, makeServices())
      expect(fetchStub.mock.calls.map(c => c[0])).toEqual(['/data/spells.json'])

      // Same spell, 2024 caster -> 2024 URL.
      const caster2024 = makeServices({ playerStats: makePlayerStats({ rules: '2024' }) })
      await executeSpellCast({ ...FALSE_LIFE }, { slotLevel: 1 }, caster2024)
      expect(fetchStub.mock.calls.map(c => c[0])).toEqual(['/data/spells.json', '/data/2024/spells.json'])
    })

    it('logs the exact lookup-failure line and still forwards the cast when fetch rejects', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const boom = new Error('network down')
      fetchStub.mockRejectedValue(boom)

      const services = makeServices()
      await executeSpellCast({ ...FALSE_LIFE }, { slotLevel: 1 }, services)

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[spellCast] Failed to look up full spell data for:',
        'False Life',
        boom,
      )
      expect(mockFalseLife).toHaveBeenCalledTimes(1)
      expect(mockFalseLife.mock.calls[0][0].name).toBe('False Life')
    })
  })

  // ------------------------------------------------------------------
  // Damage-rider hub seams (index.js :1032-:1033) — lane-residual wiring
  // ------------------------------------------------------------------
  describe('damage-rider hub seams (:1032-:1033) — lane-residual wiring', () => {
    // The pure computes are owned by damageCalculation.test.js (Blessed
    // Strikes :210-260, Radiant Soul :279-304); the hub's 2->3 overchannel
    // write census + save-path context bytes are owned by
    // spellCastService.test.js 'overchannel (via hub)'. This table pins that
    // the hub seams actually CALL the computers on the executeSpellCast lane
    // and that the folded formula reaches the roller AND rollDamage.

    const riderRows = [
      {
        label: 'Blessed Strikes folds the WIS modifier onto the save-cantrip formula exactly once',
        makeStats: () => makePlayerStats({
          automation: {
            passives: [],
            actions: [{ type: 'damage_bonus', name: 'Blessed Strikes', options: ['Spellcasting'] }],
          },
          abilities: [{ name: 'Intelligence', bonus: 5 }, { name: 'Wisdom', bonus: 3 }],
        }),
        formula: '1d8 + 3 [Blessed Strikes]',
      },
      {
        label: 'Radiant Soul folds the CHA modifier onto a Radiant save spell exactly once',
        makeStats: () => makePlayerStats({
          automation: {
            passives: [{ type: 'radiant_soul', hasAutomation: true, damageTypes: ['Radiant'] }],
          },
          abilities: [{ name: 'Intelligence', bonus: 5 }, { name: 'Charisma', bonus: 4 }],
        }),
        formula: '1d8 + 4 [Radiant Soul]',
      },
    ]

    for (const row of riderRows) {
      it(row.label, async () => {
        const services = makeServices({ playerStats: row.makeStats() })

        await executeSpellCast({ ...SACRED_FLAME }, { slotLevel: 0 }, services)

        expect(dice.rollExpression).toHaveBeenCalledTimes(1)
        expect(dice.rollExpression.mock.calls[0][0]).toBe(row.formula)
        expect(services.rollDamage.mock.calls[0][0].formula).toBe(row.formula)
      })
    }
  })

  // ------------------------------------------------------------------
  // Overchannel hub seam (index.js :1039) — armed vs above-slot-5 deny
  // ------------------------------------------------------------------
  describe('Overchannel hub seam (:1039) — armed vs above-slot-5 deny', () => {
    // Roller arithmetic + deny table: damageCalculation.test.js:355-380. The
    // hub 2->3 write census + context bytes: spellCastService.test.js
    // 'overchannel (via hub)', which cites this seam for the roller formula,
    // the 0->1 write and the plain-roll denial pinned below. Production
    // callers stamp level=slotLevel on the cast (useActionSpellMetamagic.js),
    // so the rows stamp it too — resolveCastDamage reads spell.level, NOT
    // metaCtx.slotLevel (index.js:69); the overchannel gate itself reads
    // metaCtx.slotLevel (damageCalculation.js:172).

    const overchannelRows = [
      {
        label: 'slot 2 — maximizes the formula, plain roll inert, stamps the 0->1 use-count exactly once',
        spell: { ...HEAT_METAL, level: 2 },
        metaCtx: { slotLevel: 2, overchannel: true },
        maximized: true,
        formula: '2d8 [Overchannel Maximize]',
      },
      {
        label: 'slot 7 — stays inactive: plain roll at the slot-tier formula, no maximize, no use-count write',
        spell: { ...HEAT_METAL, level: 7 },
        metaCtx: { slotLevel: 7, overchannel: true },
        maximized: false,
        formula: '7d8',
      },
    ]

    for (const row of overchannelRows) {
      it(row.label, async () => {
        const services = makeServices({
          playerStats: makePlayerStats({ automation: { passives: [{ type: 'overchannel' }] } }),
        })

        await executeSpellCast({ ...row.spell }, row.metaCtx, services)

        const useCountWrites = runtime.setRuntimeValue.mock.calls.filter(c => c[1] === 'Overchannel_useCount')
        expect(services.rollDamage.mock.calls[0][0].formula).toBe(row.formula)
        if (row.maximized) {
          expect(dice.rollExpressionMaximized).toHaveBeenCalledTimes(1)
          expect(dice.rollExpressionMaximized.mock.calls[0][0]).toBe(row.formula)
          expect(dice.rollExpression).not.toHaveBeenCalled()
          expect(useCountWrites).toEqual([['TestWizard', 'Overchannel_useCount', 1, 'test-campaign']])
          expect(services.rollDamage.mock.calls[0][0].total).toBe(24)
        } else {
          expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
          expect(dice.rollExpression).toHaveBeenCalledTimes(1)
          expect(dice.rollExpression.mock.calls[0][0]).toBe(row.formula)
          expect(useCountWrites).toEqual([])
        }
      })
    }
  })

  // ------------------------------------------------------------------
  // Psychic Spells component reduction (index.js :202-210, applied :939)
  // ------------------------------------------------------------------
  describe('Psychic Spells component reduction (:202-210, applied :939)', () => {
    it('strips reduced components from matching schools only — Enchantment emptied, Evocation control untouched', async () => {
      const psychicPassive = {
        name: 'Psychic Spells',
        type: 'psychic_spells',
        spellSchools: ['enchantment', 'illusion'],
        componentReduction: ['V', 'S'],
      }
      const services = makeServices({
        playerStats: makePlayerStats({ automation: { passives: [psychicPassive] } }),
      })

      const enchant = { ...SACRED_FLAME, name: 'Charm Person', index: 'charm-person', school: 'Enchantment', components: ['V', 'S'], damage: undefined, dc: undefined, level: 1 }
      await executeSpellCast(enchant, { slotLevel: 1 }, services)
      expect(enchant.components).toEqual([])

      const control = { ...CURE_WOUNDS, components: ['V', 'S'] }
      await executeSpellCast(control, { slotLevel: 1 }, services)
      expect(control.components).toEqual(['V', 'S'])
    })
  })
})