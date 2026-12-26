// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  HUB lane ownership (executeSpellCast end-to-end, REAL disk rows):  */
/*                                                                     */
/*   2026-12-25 PASS: audit confirmed all 4 tests uniquely owned       */
/*   (sibling deferral cites re-verified) — kept the 2-row             */
/*   parameterized routing face + the 2 generic-heal branch tests;     */
/*   strengthened Goodberry fetch to a count assertion; refreshed      */
/*   stale index.js line refs to symbols.                              */
/*                                                                     */
/*   1) AoE picker ROUTING on the lookup-BYPASS face — a spell row that */
/*      SUPPLIES area_of_effect skips lookupFullSpell (index.js        */
/*      needsLookup gate) and must land on the right picker modal:     */
/*        - 5e Fireball (damage path)            -> saveAttackAoe      */
/*        - 2024 Grease (no formula -> the       */
/*          runNoDamagePath chain declines -> save path) -> aoeCondition*/
/*      Full payload SCHEMAS are NOT re-pinned here — they live in:    */
/*        - saveAttackAoe envelope -> spellCastService.execute.test.js */
/*          (merge face, full envelope) + savePath-aoe-damage/-meta;   */
/*        - aoeCondition schema    -> savePath-aoe-condition.test.js   */
/*          (full strict popup incl. effects-half pick, duration,      */
/*          includeCaster, CON-default saveType);                      */
/*      lookup-bypass fetch face -> aoeHealingSpecial.test.js (the      */
/*      lookup-SKIP face cites this file back);                          */
/*      lastActionSpellCast casing table -> execution-early-resolutions */
/*      .test.js; post-cast rider tuples -> execution-post-cast*.      */
/*                                                                     */
/*   2) Generic-heal branches no sibling pins:                         */
/*        - applyMaxHeal ('max' expression, index.js applyMaxHeal fn) — */
/*          2024 Resurrection {7:'max'}; index.genericHealFortified.    */
/*          test.js defers the max branch HERE;                         */
/*        - resolveHealExpression highestBelow ladder ABOVE the max    */
/*          key (index.js resolveHealExpression) — 2024 Goodberry       */
/*          {1:'1'} cast at slot 2 (RAW-upcast real producer);          */
/*          healingEdgeCases.test.js defers this face HERE (its own     */
/*          probe covers below-minimum + synthetic gap ladders).         */
/*                                                                     */
/*  Fixture honesty: every row is a REAL disk row; both rulesets ride  */
/*  programmatically via the playerStats.rules URL choice. NO-CLOCK:   */
/*  heals are instantaneous; Grease duration rides the payload         */
/*  (SP-024) for the modal-side lifecycle — no timer stored here.      */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import { executeSpellCast } from '../../spellCastService.js'
import spells5e from '../../../../../../public/data/spells.json'
import spells2024 from '../../../../../../public/data/2024/spells.json'

import * as applyHealing from '../../../combat/applyHealing.js'
import * as damageUtils from '../../../combat/damageUtils.js'
import * as dice from '../../../../dice/diceRoller.js'
import * as logService from '../../../../ui/logService.js'
import * as runtime from '../../../../../hooks/runtime/useRuntimeState.js'

const CAMPAIGN = 'test-campaign'

const disk = (name, rules) => cloneDeep((rules === '2024' ? spells2024 : spells5e).find(s => s.name === name))

/* ------------------------------------------------------------------ */
/*  Mocks — load-safety for the hub's transitive import graph; every   */
/*  test below drives the REAL executeSpellCast chain (no delegate      */
/*  mocking). Collaborator behavior owned by sibling lanes is cited    */
/*  in the header, never re-asserted here.                             */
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
  // Faithful stub: null/empty guard mirrors diceRoller.js:78;
  // bare numeric formulas resolve to their literal total (Goodberry '1' pin).
  rollExpression: vi.fn((formula) => {
    if (!formula) return null
    if (/^\d+$/.test(formula.trim())) return { total: Number(formula.trim()), rolls: [], modifier: 0 }
    return { total: 15, rolls: [6, 5, 4], modifier: 0 }
  }),
  rollExpressionMaximized: vi.fn((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null)),
  // Export completeness: consumed by index.js's diceRoller import; never
  // fires (real hasRerollHealingOnes is false on zero passives).
  applyHealingRerollOnes: vi.fn((rolls) => ({ displayRolls: rolls, originalRolls: null })),
}))

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
  getLog: vi.fn(),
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
  // Faithful regex mirrors real rangeToFeet (savePath-aoe-damage pattern):
  // '150 feet' -> 150, '60 feet' -> 60, junk/absent -> null.
  rangeToFeet: vi.fn((r) => {
    if (!r || typeof r !== 'string') return null
    const match = String(r).match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/i)
    return match ? parseFloat(match[1]) : null
  }),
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

/* ------------------------------------------------------------------ */
/*  Test-data factories — REAL disk rows only                          */
/* ------------------------------------------------------------------ */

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
    getTargetInfo: async () => ({ name: 'Target' }),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: 'testMap',
    ...overrides,
  }
}

/** CAMPAIGN addEntry calls of one type, volatile timestamp stripped. */
function entriesOfType(type) {
  return vi.mocked(logService.addEntry).mock.calls
    .filter(([campaign]) => campaign === CAMPAIGN)
    .map(([, entry]) => entry)
    .filter(e => e.type === type)
    .map((entry) => {
      const rest = { ...entry }
      delete rest.timestamp
      return rest
    })
}

/* ------------------------------------------------------------------ */
/*  Suite — hub AoE picker routing & generic-heal branches             */
/* ------------------------------------------------------------------ */

describe('executeSpellCast — hub AoE picker routing & generic-heal branches (disk rows)', () => {
  let consoleError

  beforeEach(() => {
    vi.clearAllMocks()
    // URL-aware fetch stub: lookupFullSpell resolves both catalog tiers;
    // no unmocked-fetch noise, no live-server risk.
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })))
    vi.mocked(damageUtils.getCombatContext).mockResolvedValue(null)
    vi.mocked(applyHealing.applyHealingToTarget).mockReturnValue(null)
    vi.mocked(runtime.getRuntimeValue).mockImplementation((_char, key) => {
      if (key === 'activeConditions' || key === 'targetEffects') return []
      if (key === 'hitPoints') return 100
      if (key === 'currentHitPoints') return 30
      return undefined
    })
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    consoleError.mockRestore()
  })

  // ------------------------------------------------------------------
  // AoE picker ROUTING (lookup-bypass face): the two hub branches that
  // reach a picker modal — the damage path (formula present) and the
  // no-formula fall-through (runNoDamagePath chain declines, then the
  // dc branch routes to the save path). Adjudication-critical payload
  // bytes only; full schemas owned by execute.test.js (merge face) and
  // savePath-aoe-condition.test.js (see header).
  // ------------------------------------------------------------------
  const aoeRoutingRows = [
    {
      name: 'Fireball', rules: '5e', slotLevel: 3, modalName: 'saveAttackAoe',
      payload: { shape: 'sphere', range: 150, damage: '8d6', damageType: 'Fire', dcSuccess: 'half' },
      // Bypass lane hands the picker the CALLER's own row (fullSpell ===
      // spell); the merged-object face is execute.test.js's.
      identity: (payload, spell) => expect(payload.action.spell).toBe(spell),
    },
    {
      name: 'Grease', rules: '2024', slotLevel: 1, modalName: 'aoeCondition',
      payload: { shape: 'square', range: 60, duration: '1 minute', conditionLabel: 'prone', includeCaster: true },
      identity: (payload, spell) => expect(payload.action.automation).toBe(spell.automation),
    },
  ]

  for (const row of aoeRoutingRows) {
    it(`routes the REAL ${row.rules} disk ${row.name} into the ${row.modalName} picker — lookup bypassed, identity forwarded, adjudication bytes resolved from disk, zero hub dice`, async () => {
      const spell = disk(row.name, row.rules)
      const services = makeServices()

      const result = await executeSpellCast(spell, { slotLevel: row.slotLevel }, services)

      // area_of_effect supplied -> lookupFullSpell bypass: no catalog fetch.
      expect(fetch).not.toHaveBeenCalled()

      const popup = result.automationPopup
      expect(popup.modalName).toBe(row.modalName)
      expect(popup.payload).toMatchObject(row.payload)
      expect(popup.payload.playerStats).toBe(services.playerStats)
      row.identity(popup.payload, spell)

      // The picker defers adjudication: the hub rolls NO dice at cast time.
      expect(services.rollAttack.mock.calls).toEqual([])
      expect(services.rollDamage.mock.calls).toEqual([])
      expect(consoleError).not.toHaveBeenCalled()
    })
  }

  // ------------------------------------------------------------------
  // Generic heal branch 1 — applyMaxHeal ('max' expression). Owned here:
  // index.genericHealFortified.test.js defers the max branch to this
  // file. Dice/combat-context-null/target-undefined faces are folded into
  // spellCastService.heal.test.js; compute-vs-forward boundary into
  // aoeHealingSpecial.test.js.
  // ------------------------------------------------------------------
  it('computes the max-heal branch from the REAL 2024 disk Resurrection ({7:"max"}), forwards the exact clamped tuple, returns the applyMaxHeal envelope (no rolls keys), and logs hp_change without a forward-side formula', async () => {
    const spell = disk('Resurrection', '2024')
    const summary = { creatures: [{ name: 'Target', maxHp: 100, currentHp: 30 }] }
    vi.mocked(damageUtils.getCombatContext).mockResolvedValue(summary)
    const services = makeServices({
      playerStats: makePlayerStats({ rules: '2024' }),
      characters: [{ name: 'Target', type: 'player' }],
    })

    const result = await executeSpellCast(spell, { slotLevel: 7 }, services)

    // Ruleset-split URL: the 2024 catalog was fetched, exactly once.
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/data/2024/spells.json')

    // Max branch rolls NOTHING — full-HP clamp is arithmetic, not dice.
    expect(dice.rollExpression.mock.calls).toEqual([])
    expect(dice.rollExpressionMaximized.mock.calls).toEqual([])

    // Forward tuple: producer receives the hub-computed clamp (100-30);
    // its return value is ignored on this path.
    expect(vi.mocked(applyHealing.applyHealingToTarget).mock.calls).toEqual([[summary, 'Target', 70, CAMPAIGN]])

    // applyMaxHeal envelope: 7 keys — the rolled branch adds the two
    // healingReroll keys; shape IS the branch proof.
    expect(result).toStrictEqual({
      targetName: 'Target', healAmount: 70, formula: 'max', rolls: [], rawTotal: 70,
      bonusHeal: 0, bonusDetails: [],
    })

    expect(entriesOfType('hp_change')).toEqual([{
      type: 'hp_change', targetName: 'Target', delta: 70, currentHp: 100, maxHp: 100,
      isHealing: true, sourceName: 'TestWizard', note: 'Resurrection',
    }])
    expect(entriesOfType('spell')).toEqual([{
      type: 'spell', characterName: 'TestWizard', targetName: 'Target', spellName: 'Resurrection',
      spellLevel: 7, castingTime: '1 hour', damageType: null, damageFormula: null,
      saveDC: null, concentration: false, description: spell.description.join(' '),
    }])
    // '1 hour' casting time never arms the Battle Magic flag. PP169/#398
    // Wave 19: the cast-event record (executeSpellCast's campaign
    // lastSpellCast stamp) is the ONLY write on this lane now.
    expect(runtime.setRuntimeValue.mock.calls).toEqual([
      ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: 'TestWizard', spellName: 'Resurrection', round: 1 }), CAMPAIGN],
    ])
    expect(consoleError).not.toHaveBeenCalled()
  })

  // ------------------------------------------------------------------
  // Generic heal branch 2 — resolveHealExpression highestBelow ladder
  // ABOVE the max key (owned here per healingEdgeCases.test.js OWNERSHIP).
  // ------------------------------------------------------------------
  it('resolves the highestBelow heal-ladder fallback casting the REAL 2024 disk Goodberry ({1:"1"}) at slot 2, rolls the literal once, and returns the rolled-branch envelope with reroll keys', async () => {
    const spell = disk('Goodberry', '2024') // ladder {1:'1'} — cast at slot 2 misses the key, falls back to level 1 ('1')
    const summary = { creatures: [{ name: 'TestWizard', maxHp: 100, currentHp: 30 }] }
    vi.mocked(damageUtils.getCombatContext).mockResolvedValue(summary)
    const services = makeServices({
      playerStats: makePlayerStats({ rules: '2024' }),
      getTargetInfo: async () => ({ name: 'TestWizard' }), // range 'Self' — RAW self-cast
      characters: [{ name: 'TestWizard', type: 'player' }],
    })

    const result = await executeSpellCast(spell, { slotLevel: 2 }, services)

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/data/2024/spells.json')
    // MOD-fold of the fallback expression ('1' carries no MOD) — rolled once, exact arg.
    expect(dice.rollExpression.mock.calls).toEqual([['1']])
    expect(dice.rollExpressionMaximized.mock.calls).toEqual([])
    // Clamp min(1, 100-30) = 1 — the fallback HEALED the ladder level it resolved.
    expect(vi.mocked(applyHealing.applyHealingToTarget).mock.calls).toEqual([[summary, 'TestWizard', 1, CAMPAIGN]])

    // Rolled-branch envelope: exactly the two reroll keys beyond the
    // max-branch shape — proves branch AND resolved formula.
    expect(result).toStrictEqual({
      targetName: 'TestWizard', healAmount: 1, formula: '1', rolls: [], rawTotal: 1,
      bonusHeal: 0, bonusDetails: [], healingRerollOriginalRolls: null, healingRerollDisplayRolls: [],
    })

    expect(entriesOfType('hp_change')).toEqual([{
      type: 'hp_change', targetName: 'TestWizard', delta: 1, currentHp: 31, maxHp: 100,
      isHealing: true, sourceName: 'TestWizard', note: 'Goodberry', formula: '1',
    }])
    expect(consoleError).not.toHaveBeenCalled()
  })
})