// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  CAST-SEAM FEATURE SUBSCRIBER LANE — execution/index.js +          */
/*  execution/helpers.js + execution/triggerSpells.js run REAL behind */
/*  executeSpellCast. This file answers: WHICH feature subscribers    */
/*  fire at WHICH seam, with WHAT tuple, gated on WHAT collector-    */
/*  exact passive row.                                                */
/*                                                                    */
/*  Lane split (owners cited — not re-pinned here):                   */
/*   - runPostCastTriggers rider census + rejecting-rider self-catch  */
/*     (helpers.js MOCKED there): execution-post-cast.test.js; the    */
/*     canonical rider fan-out ORDER (surge awaited, ward/expert      */
/*     divination last): execution-post-cast-lanes.cla389.test.js.    */
/*   - triggerExpertDivination DIRECT internals + gate table:         */
/*     helpers-expertDivination.test.js; collector side:              */
/*     automationCollector.expertDivination.test.js. THIS file is the */
/*     seam-side consumer cited by automationCollector.               */
/*     expertDivination.test.js:5 — the real gate runs BEHIND         */
/*     executeSpellCast with REAL disk passives.                      */
/*   - triggerResilientSphere caller dispatch:                        */
/*     spellCastService.noformula-services.test.js (5e row: exact     */
/*     tuple, swallow, SERVICE_HANDLED guard, no-bleed census) +      */
/*     earlyReturns-noDamage.test.js (2024 row: chain intercept +     */
/*     full census). Complementary per resilientSphereService.        */
/*     test.js:41 — NOT re-pinned here.                               */
/*   - fix#126 magical-ambush DEGRADE family: the passives-missing    */
/*     guard + hub catch is pinned seam-side by                       */
/*     execution-early-resolutions.test.js; the overchannel guard by  */
/*     damageCalculation.test.js; the ward-twin guard by              */
/*     helpers.test.js; the block-level rider .catch by               */
/*     execution-post-cast.test.js. This file keeps ONLY the          */
/*     corrupt-activeConditions branch (index.js — unique here).      */
/*   - dispel magic internals: helpers-dispelMagic.test.js.           */
/*   - save/no-save/modal lanes: savePath-*.test.js,                  */
/*     noSavePath.test.js — savePath.js/noSavePath.js MOCKED here     */
/*     (they own RNG + overlay fetch); blockChecks/damage-            */
/*     Calculation/modalSpells stay REAL (inert on these casts).      */
/*                                                                    */
/*  Fixture law (#1478/#1494): spell rows are VERBATIM disk from      */
/*  public/data/spells.json + public/data/2024/spells.json; passive   */
/*  rows are VERBATIM automationCollector output over disk feature    */
/*  rows (collector runs REAL). diskRow/diskFeature THROW at load if  */
/*  any named disk row/feature disappears — that load-time throw IS   */
/*  the existence census. arcane_ward is disk-granted on BOTH         */
/*  rulesets (the ward tests loop both, #1365); expert_divination is  */
/*  2024-only. Carriers: laneless casts use Glyph of Warding (2024    */
/*  Abjuration, generic tail → null golden byte); a GZ-modeled        */
/*  consumed cast resolves undefined instead (house swallow doctrine, */
/*  execution.laneGz.test.js owns that lane — no carrier here needs   */
/*  it).                                                              */
/*                                                                    */
/*  NO-CLOCK POLICY: zero setTimeout/setInterval/Date.now in this     */
/*  file. All subscription gates are latch/consume-at-cast            */
/*  (school+slot+passive-row).                                        */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cloneDeep } from 'lodash'

import spells5e from '../../../../../../public/data/spells.json'
import spells2024 from '../../../../../../public/data/2024/spells.json'
import classes5e from '../../../../../../public/data/classes.json'
import classes2024 from '../../../../../../public/data/2024/classes.json'
import { collectAutomationFromFeatures } from '../../../../combat/automation/automationCollector.js'

/* ------------------------------------------------------------------ */
/*  Mock census — every entry maps to a live importer in the loaded    */
/*  real graph (index.js / helpers.js / triggerSpells.js /             */
/*  damageCalculation.js / blockChecks.js / buffService.js). The       */
/*  triggerSpells leaf mocks keep the chain's ~40 service modules      */
/*  hermetic; only the leaves this file ASSERTS are imported below.    */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}))

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

// Barrel: index.js:3 executeHandler + triggerSpells.js:40 checkCompelledDuelAttackExpiry.
vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(async () => null),
  checkCompelledDuelAttackExpiry: vi.fn(),
}))
// DIRECT path (index.js:6) mocked too — barrel-only was the #1475 hole in this family.
vi.mock('../../../../automation/handlers/spells/compelledDuelHandler.js', () => ({
  checkCompelledDuelAttackExpiry: vi.fn(),
}))
vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(async () => null),
}))
vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(async () => null),
}))

// runPostCastTriggers fire-and-forget riders (index.js:8-13).
vi.mock('../../postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(),
  triggerPostCastAllyHeals: vi.fn(),
}))
vi.mock('../../postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(),
  triggerSpellThief: vi.fn(),
  triggerBewitchingMagic: vi.fn(),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))
vi.mock('../../../features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(),
}))
vi.mock('../../../features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(),
}))
vi.mock('../../../features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(),
}))
vi.mock('../../../features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(),
}))
vi.mock('../../../features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(),
}))

// Every triggerSpells.js leaf (triggerSpells.js:1-40) — gated by spell name at
// the chain thunks; all leaves must be mock-observable for hermetic load.
vi.mock('../../../features/falseLifeService.js', () => ({ triggerFalseLife: vi.fn(async () => null) }))
vi.mock('../../../features/seeInvisibilityService.js', () => ({ triggerSeeInvisibility: vi.fn(async () => null) }))
vi.mock('../../../features/fleshToStoneService.js', () => ({ triggerFleshToStone: vi.fn(async () => null) }))
vi.mock('../../../features/holdMonsterService.js', () => ({ triggerHoldMonster: vi.fn(async () => null) }))
vi.mock('../../../features/banishmentService.js', () => ({ triggerBanishment: vi.fn(async () => null) }))
vi.mock('../../../features/confusionService.js', () => ({ triggerConfusion: vi.fn(async () => null) }))
vi.mock('../../../features/mazeService.js', () => ({ triggerMaze: vi.fn(async () => null) }))
vi.mock('../../../features/powerWordStunService.js', () => ({ triggerPowerWordStun: vi.fn(async () => null) }))
vi.mock('../../../features/hypnoticPatternService.js', () => ({ triggerHypnoticPattern: vi.fn(async () => null) }))
vi.mock('../../../features/slowService.js', () => ({ triggerSlow: vi.fn(async () => null) }))
vi.mock('../../../features/baneService.js', () => ({ triggerBaneSpell: vi.fn(async () => null) }))
vi.mock('../../../features/blessService.js', () => ({ triggerBlessSpell: vi.fn(async () => null) }))
vi.mock('../../../features/beaconOfHopeService.js', () => ({ triggerBeaconOfHope: vi.fn(async () => null) }))
vi.mock('../../../features/massSuggestionService.js', () => ({ triggerMassSuggestion: vi.fn(async () => null) }))
vi.mock('../../../features/suggestionService.js', () => ({ triggerSuggestion: vi.fn(async () => null) }))
vi.mock('../../../features/ottoDanceService.js', () => ({ triggerOttoDance: vi.fn(async () => null) }))
vi.mock('../../../features/resilientSphereService.js', () => ({ triggerResilientSphere: vi.fn(async () => null) }))
vi.mock('../../../features/blurService.js', () => ({ triggerBlur: vi.fn(async () => null) }))
vi.mock('../../../features/expeditiousRetreatService.js', () => ({ triggerExpeditiousRetreat: vi.fn(async () => null) }))
vi.mock('../../../features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
  triggerFriends: vi.fn(async () => null),
}))
vi.mock('../../../features/crownOfMadnessService.js', () => ({ triggerCrownOfMadness: vi.fn(async () => null) }))
vi.mock('../../../features/animalFriendshipService.js', () => ({ triggerAnimalFriendship: vi.fn(async () => null) }))
vi.mock('../../../features/dominateBeastService.js', () => ({ triggerDominateBeast: vi.fn(async () => null) }))
vi.mock('../../../features/dominateMonsterService.js', () => ({ triggerDominateMonster: vi.fn(async () => null) }))
vi.mock('../../../features/dominatePersonService.js', () => ({ triggerDominatePerson: vi.fn(async () => null) }))
vi.mock('../../../features/rayOfEnfeeblementService.js', () => ({ triggerRayOfEnfeeblement: vi.fn(async () => null) }))
vi.mock('../../../features/compelledDuelService.js', () => ({ triggerCompelledDuel: vi.fn(async () => null) }))
vi.mock('../../../features/globeOfInvulnerabilityService.js', () => ({ triggerGlobeOfInvulnerability: vi.fn(async () => null) }))
vi.mock('../../../features/forcecageService.js', () => ({ triggerForcecage: vi.fn(async () => null) }))
vi.mock('../../../features/stinkingCloudService.js', () => ({ triggerStinkingCloud: vi.fn(async () => null) }))
vi.mock('../../../features/sleetStormService.js', () => ({ triggerSleetStorm: vi.fn(async () => null) }))
vi.mock('../../../features/faerieFireService.js', () => ({ triggerFaerieFire: vi.fn(async () => null) }))
vi.mock('../../../features/tashasHideousLaughterService.js', () => ({ triggerTashasHideousLaughter: vi.fn(async () => null) }))
vi.mock('../../../features/imprisonmentService.js', () => ({ triggerImprisonment: vi.fn(async () => null) }))
vi.mock('../../../features/holyAuraService.js', () => ({ triggerHolyAura: vi.fn(async () => null) }))
vi.mock('../../../features/massCureWoundsService.js', () => ({ triggerMassCureWounds: vi.fn(async () => null) }))
vi.mock('../../../features/massHealingWordService.js', () => ({ triggerMassHealingWord: vi.fn(async () => null) }))
vi.mock('../../../features/prayerOfHealingService.js', () => ({ triggerPrayerOfHealing: vi.fn(async () => null) }))
vi.mock('../../../features/removeCurseService.js', () => ({ triggerRemoveCurse: vi.fn(async () => null) }))

// Cast-side services invoked on every cast (index.js:17-19) or via REAL helpers.
vi.mock('../../../features/silenceService.js', () => ({
  getSilenceSource: vi.fn(() => null),
  isCreatureInSilenceZone: vi.fn(() => false),
}))
vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}))
vi.mock('../../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
}))
vi.mock('../../../combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal' })),
  computeEffectiveSpellRange: vi.fn(() => 60),
  getDistanceFeet: vi.fn(() => 30),
  rangeToFeet: vi.fn((r) => typeof r === 'number' ? r : 60),
}))
vi.mock('../../../combat/applyHealing.js', () => ({ applyHealingToTarget: vi.fn() }))
vi.mock('../../../combat/damageUtils.js', () => ({ getCombatContext: vi.fn(() => null) }))
vi.mock('../../../effects/expirations.js', () => ({ addExpiration: vi.fn() }))

// RNG + overlay-fetch lanes: owner savePath-*.test.js / noSavePath.test.js.
vi.mock('./savePath.js', () => ({ handleSavePath: vi.fn(async () => null) }))
vi.mock('./noSavePath.js', () => ({ handleNoSavePath: vi.fn(async () => null) }))

import { executeSpellCast } from './index.js'
import * as runtimeState from '../../../../../hooks/runtime/useRuntimeState.js'
import * as arcWardHandler from '../../../../automation/handlers/class-wizard/arcaneWardHandler.js'
import * as postCastRider from '../../postCastRiderService.js'
import * as postCastHeal from '../../postCastHealService.js'
import * as healingWord from '../../../features/healingWordService.js'
import * as smiteProt from '../../../features/smiteOfProtectionService.js'
import * as inspiringSmite from '../../../features/inspiringSmiteService.js'
import * as primalShare from '../../../features/primalCompanionSpellShareService.js'
import * as wildSurge from '../../../features/wildMagicSurgeService.js'
import * as automationBarrel from '../../../../automation/index.js'
import { addEntry } from '../../../../ui/logService.js'

/* ------------------------------------------------------------------ */
/*  Fixtures — REAL disk bytes, existence-censused at load (#1494)    */
/* ------------------------------------------------------------------ */

function diskRow(db, name) {
  const row = db.find(s => s.name === name)
  if (!row) throw new Error('disk fixture missing: ' + name)
  return row
}

function diskFeature(majorName, featureName) {
  const wizard = classes2024.find(c => c.name === 'Wizard')
  const major = (wizard?.majors || []).find(m => m.name === majorName)
  const feature = (major?.features || []).find(f => f.name === featureName)
  if (!feature) throw new Error('disk feature missing: 2024 ' + majorName + '/' + featureName)
  return feature
}

function diskFeature5e(featureName) {
  const wizard = classes5e.find(c => c.name === 'Wizard')
  const feature = (wizard?.subclasses || []).flatMap(sc => (sc.class_levels || []).flatMap(cl => cl.features || []))
    .find(f => f.name === featureName)
  if (!feature) throw new Error('disk feature missing: 5e Wizard/' + featureName)
  return feature
}

// Collector-normalized passive rows, produced LIVE from disk (collector runs REAL).
const arcaneWardPassive = collectAutomationFromFeatures([diskFeature('Abjurer', 'Arcane Ward')], {}).passives
const arcaneWardPassive5e = collectAutomationFromFeatures([diskFeature5e('Arcane Ward')], {}).passives
const expertDivPassive = collectAutomationFromFeatures([diskFeature('Diviner', 'Expert Divination')], {}).passives
const savantPassive = collectAutomationFromFeatures([diskFeature('Abjurer', 'Abjuration Savant')], {}).passives

// spell.js:76 fetch stub — byte-faithful disk server so REAL lookupFullSpell runs.
global.fetch = vi.fn(async (url) => {
  const db = url === '/data/2024/spells.json' ? spells2024
    : url === '/data/spells.json' ? spells5e
      : null
  if (!db) return { ok: false, status: 404, json: async () => null }
  return { ok: true, status: 200, json: async () => db }
})

function makePlayerStats(passives, rules = '2024') {
  return {
    name: 'Seher',
    rules,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5 },
    automation: { passives },
    hitPoints: 100,
  }
}

function makeServices(playerStats) {
  return {
    rollAttack: vi.fn(async () => ({ hit: true })),
    rollDamage: vi.fn(async () => ({ total: 0 })),
    playerStats,
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: 'test-campaign',
    mapName: 'testMap',
    characters: [],
  }
}

const CAMPAIGN = 'test-campaign'
const DEFAULT_STORE = (entity, key) => {
  if (key === 'activeConditions' || key === 'targetEffects') return []
  return undefined
}

let consoleError

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(runtimeState.getRuntimeValue).mockImplementation(DEFAULT_STORE)
  // Fire-and-forget riders MUST return Promises — index.js chains .catch on them.
  for (const fn of [
    postCastRider.triggerPostCastRiderSaves, postCastRider.triggerSpellThief,
    postCastRider.triggerBewitchingMagic, postCastHeal.triggerPostCastSelfHeals,
    postCastHeal.triggerPostCastAllyHeals, healingWord.triggerHealingWord,
    smiteProt.triggerSmiteOfProtection, inspiringSmite.triggerInspiringSmite,
    primalShare.triggerPrimalCompanionSpellShare, wildSurge.triggerWildMagicSurge,
  ]) fn.mockImplementation(async () => {})
  consoleError = vi.spyOn(console, 'error')
})

describe('executeSpellCast feature subscribers — REAL helpers.js/triggerSpells.js at the cast seam', () => {
  it('Arcane Ward subscriber: collector arcane_ward passive + Abjuration slot cast fires onAbjurationSpellCast once with the exact 5-tuple — both rulesets, inputs pristine', async () => {
    // Both carriers are laneless (Glyph of Warding 2024 / Alarm 5e) so the
    // generic tail's null golden byte is the assertion — a GZ-modeled cast
    // would resolve undefined instead (execution.laneGz.test.js owns that).
    const rows = [
      { rules: '2024', spell: diskRow(spells2024, 'Glyph of Warding'), passives: arcaneWardPassive },
      { rules: '5e', spell: diskRow(spells5e, 'Alarm'), passives: arcaneWardPassive5e },
    ]
    for (const { rules, spell, passives } of rows) {
      vi.clearAllMocks()
      const playerStats = makePlayerStats(passives, rules)
      const metaCtx = { slotLevel: 1 }
      const services = makeServices(playerStats)
      const snap = cloneDeep({ spell, metaCtx, playerStats })

      const res = await executeSpellCast(spell, metaCtx, services)

      expect(res, spell.name).toBeNull()
      expect(arcWardHandler.onAbjurationSpellCast, spell.name).toHaveBeenCalledTimes(1)
      expect(arcWardHandler.onAbjurationSpellCast.mock.calls[0], spell.name).toHaveLength(5)
      const [action, ps, spellName, slotLevel, campaign] = arcWardHandler.onAbjurationSpellCast.mock.calls[0]
      expect(action).toEqual({ name: 'Arcane Ward', automation: { type: 'arcane_ward' } })
      expect(ps).toBe(playerStats)
      expect(spellName).toBe(spell.name)
      expect(slotLevel).toBe(1)
      expect(campaign).toBe(CAMPAIGN)
      expect(consoleError, spell.name).not.toHaveBeenCalled()
      expect(cloneDeep({ spell, metaCtx, playerStats })).toEqual(snap)
    }
  })

  it('Arcane Ward gate near-misses fire zero: wrong school, slot-less cantrip (5e disk), non-ward passive_rule effect, not granted — each gate isolated', async () => {
    // r1 - school gate (2024 disk Evocation cast, ward granted):
    const fireball = diskRow(spells2024, 'Fireball')
    await executeSpellCast(fireball, { slotLevel: 3 }, makeServices(makePlayerStats(arcaneWardPassive)))
    expect(arcWardHandler.onAbjurationSpellCast).not.toHaveBeenCalled()

    // r2 - usesSpellSlot gate (5e disk Abjuration CANTRIP, slotLevel 0):
    vi.clearAllMocks()
    const cantrip = diskRow(spells5e, 'Resistance')
    await executeSpellCast(cantrip, { slotLevel: 0 }, makeServices(makePlayerStats(arcaneWardPassive5e, '5e')))
    expect(arcWardHandler.onAbjurationSpellCast).not.toHaveBeenCalled()

    // r3 - passive-arm mismatch, ISOLATED: an ABJURATION slot cast (school and
    // slot gates both pass) whose only passive is Abjuration Savant — a
    // passive_rule row with effect 'abjuration_savant', not arcane_ward on
    // either arm of the gate.
    vi.clearAllMocks()
    const glyph = diskRow(spells2024, 'Glyph of Warding')
    await executeSpellCast(glyph, { slotLevel: 1 }, makeServices(makePlayerStats(savantPassive)))
    expect(arcWardHandler.onAbjurationSpellCast).not.toHaveBeenCalled()

    // r4 - not granted: empty passives (2024 wizard without the Abjurer major):
    vi.clearAllMocks()
    await executeSpellCast(diskRow(spells2024, 'Armor of Agathys'), { slotLevel: 1 }, makeServices(makePlayerStats([])))
    expect(arcWardHandler.onAbjurationSpellCast).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('Expert Divination subscriber (seam-side consumer cited by automationCollector.expertDivination.test.js:5): divination lv3 slot fires executeHandler once with the exact envelope+4-tuple; school/depth/name gates fire zero', async () => {
    const playerStats = makePlayerStats(expertDivPassive)
    const spell = diskRow(spells2024, 'Clairvoyance')
    const metaCtx = { slotLevel: 3 }
    const services = makeServices(playerStats)
    const snap = cloneDeep({ spell, metaCtx, playerStats })

    const res = await executeSpellCast(spell, metaCtx, services)

    expect(res).toBeNull()
    expect(automationBarrel.executeHandler).toHaveBeenCalledTimes(1)
    expect(automationBarrel.executeHandler.mock.calls[0]).toHaveLength(4)
    const [action, ps, campaign, map] = automationBarrel.executeHandler.mock.calls[0]
    expect(action).toEqual({
      name: 'Expert Divination',
      automation: { type: 'expert_divination', casting_time: 'passive' },
      spell,
      spellSlotLevel: 3,
    })
    expect(action.spell).toBe(spell)
    expect(ps).toBe(playerStats)
    expect(campaign).toBe(CAMPAIGN)
    expect(map).toBe('testMap')

    // Gate table over REAL disk rows: wrong school / slot depth below 2 /
    // cross-feature collector bytes (the ABJURER ward row must not satisfy
    // the diviner name+type gate) all fire zero dispatches.
    vi.clearAllMocks()
    await executeSpellCast(diskRow(spells2024, 'Fireball'), { slotLevel: 3 }, makeServices(makePlayerStats(expertDivPassive)))
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled()
    await executeSpellCast(diskRow(spells2024, 'Detect Magic'), { slotLevel: 1 }, makeServices(makePlayerStats(expertDivPassive)))
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled()
    await executeSpellCast(spell, { slotLevel: 3 }, makeServices(makePlayerStats(arcaneWardPassive)))
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
    expect(cloneDeep({ spell, metaCtx, playerStats })).toEqual(snap)
  })

  it('fix#126 (#1495): corrupt caster activeConditions degrades the ambush bonus, never the cast — loud guard+hub-catch pair, paid cast lands with riders alive, zero writes', async () => {
    // Pre-fix capture (#1495): the resolver's corrupt-row throw rejected
    // executeSpellCast WHOLE — the paid slot plus EVERY post-cast rider dead.
    // Law: a failing NON-CRITICAL resolution costs its own bonus, never the
    // cast — the hub self-catches (resolveMagicalAmbushContextOrDegrade) and the
    // lane ships metamagicHeighten:false. The passives-missing sibling arm
    // is pinned seam-side by execution-early-resolutions.test.js; the
    // corrupt-activeConditions branch is unique here.
    // S287 migration (strongest form): the corrupt-conditions throw is the
    // 2024 leg's resolver contract — and the resolver now GATES its reads on
    // the magical_ambush passive (a caster without it has no conditions read
    // to corrupt), so the caster carries the real passive. makePlayerStats
    // defaults rules to '2024' (the Invisible-condition leg).
    const playerStats = makePlayerStats([{ type: 'passive_rule', effect: 'magical_ambush' }])
    runtimeState.getRuntimeValue.mockImplementation((entity, key) => {
      if (key === 'activeConditions') return 'not-an-array'
      if (key === 'targetEffects') return []
      return undefined
    })
    // Glyph of Warding: laneless damage-bearing 2024 Abjuration carrier —
    // the generic tail completes with the null golden byte.
    const spell = diskRow(spells2024, 'Glyph of Warding')

    const res = await executeSpellCast(spell, { slotLevel: 1 }, makeServices(playerStats))

    expect(res).toBeNull()
    // Exact console census, order-bearing: the resolver's LOUD guard byte
    // then the hub catch byte — nothing else (the magical_ambush passive arms
    // no overchannel/ward guard — they read their OWN passives).
    expect(consoleError.mock.calls.map(c => c[0])).toEqual([
      '[spellCast] casterConditions: activeConditions is not an array',
      '[spellCast] Magical Ambush resolution failed:',
    ])
    // Riders alive: the post-cast block ran — surge + rider saves once each.
    expect(wildSurge.triggerWildMagicSurge).toHaveBeenCalledTimes(1)
    expect(postCastRider.triggerPostCastRiderSaves).toHaveBeenCalledTimes(1)
    // The cast is real: cast log written; the degrade adds zero writes beyond
    // the cast-event record (PP169/#398 Wave 19 — executeSpellCast stamps the
    // campaign lastSpellCast at the central cast seam) — Glyph's '1 hour'
    // casting_time keeps the CLA-399 stamp gate shut.
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: 'Seher', spellName: 'Glyph of Warding', round: 1 }), CAMPAIGN],
    ])
  })
})
