// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { executeSpellCast } from './spellCastService.js'
import spells5e from '../../../../public/data/spells.json'

import * as runtime from '../../../hooks/runtime/useRuntimeState.js'
import * as dice from '../../dice/diceRoller.js'
import * as logService from '../../ui/logService.js'
import * as silence from '../features/silenceService.js'
import * as buffService from '../../combat/buffs/buffService.js'
import * as rider from './postCastRiderService.js'
import * as healRider from './postCastHealService.js'

/* ------------------------------------------------------------------ */
/*  EXECUTION LANE (#1449 split family — trimmed 2026-12-12)          */
/*                                                                   */
/*  Identity: caller-boundary integration through the facade barrel  */
/*  (spellCastService.js, imported live by useSpellCastExecutor,     */
/*  useActionSpellMetamagic, useCharActionsAutomation) with the REAL  */
/*  execution chain — blockChecks.js, damageCalculation.js,           */
/*  savePath.js, noSavePath.js, triggerSpells.js, helpers.js,        */
/*  castingTimeUtils.js, spellDamageUtils.js, modalSpells.js and     */
/*  encounters/combatData.js all run real. Only external-edge        */
/*  services (runtime store, dice, log, feature services, riders)    */
/*  are mocked.                                                      */
/*                                                                   */
/*  THIS FILE OWNS (cited by siblings — never fold these out):       */
/*   - lookupFullSpell MERGE face -> full saveAttackAoe envelope     */
/*     (aoeSpells.test.js:12 delegates the envelope here; that lane  */
/*     runs the lookup-BYPASS face with area_of_effect supplied      */
/*     directly, aoeHealingSpecial owns the URL/failure face).       */
/*   - hub-side bake-vs-roll level-source convergence fix#121(e)     */
/*     (damageCalculation-cla120.test.js delegates the level-source  */
/*     pair here as its upstream owner; noSavePath.test.js owns only */
/*     the module internals, which every hub lane mocks wholesale).  */
/*                                                                   */
/*  FOLDED OUT 2026-12-12 (owners cited, never re-grown here):       */
/*   - buff-gate refusal bytes .......... execution/blockChecks.test.js */
/*     (CLA-391) + blockChecks.beast-spells.test.js (Wild Shape).    */
/*   - hub gate ORDER / zero-trace ...... execution/execution-block-checks.test.js */
/*     (mocked gates, invocationCallOrder, identity bubbling).       */
/*   - silence refuse popup/log bytes .. spellCastService.noformula-modals.test.js */
/*     (SP-106); silence-before-side-effects ordering ->             */
/*     execution/execution-early-resolutions.test.js (fix#126 census). */
/*   - 2024 URL routing + zero-damage .. execution/spellStats.test.js */
/*     fallback envelope ............... (plain-cast Friends arm) +   */
/*     execution/index.magicalAmbushTransport.test.js (CLA-219        */
/*     Telekinesis fold arm); URL routing also pinned at              */
/*     aoeHealingSpecial.test.js + noformula-modals.test.js.          */
/*                                                                   */
/*  No-clock policy: this lane stores no expiry - the hub stamps     */
/*  Date.now() only as log timestamps (benign, never a game clock).  */
/*                                                                   */
/*  2026-12-25 audit pass: 2 tests re-verified — keep both, add      */
/*  nothing. Both remain the SOLE hub-side owners their siblings     */
/*  cite (aoeSpells.test.js:12 delegates the saveAttackAoe envelope  */
/*  here; noSavePath.test.js:4-7 + damageCalculation-cla120.test.js  */
/*  :14 delegate the fix#121(e) bake-vs-roll convergence here;       */
/*  spellStats.test.js:17-19 delegates the stale-sentinel TRANSPORT  */
/*  proof here). Non-vacuity re-checked against disk: the Fireball   */
/*  row carries index:"fireball" + dc_type "DEX" vs the payload's    */
/*  "dex", so the index-strip and dc-precedence assertions are real; */
/*  the toHit 99 sentinel is stale-vs-computed 9 in production.      */
/*  Log bytes stay out (logGenericSpellCast saveDC seam owned by     */
/*  spellStats.test.js, casing table by execution-early-             */
/*  resolutions.test.js); slot payment is the caller lane, so the    */
/*  CLA-389 observable here is only the post-cast block firing.      */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — external edges only (#1449). The diceRoller mock mirrors */
/*  the real null guard (diceRoller.js parseExpression `if (!formula) */
/*  return null`) so a mock never lies about the real module contract. */
/* ------------------------------------------------------------------ */

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => []),
}))

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => (formula ? { total: 10, rolls: [1, 2, 3, 4], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null)),
  applyHealingRerollOnes: vi.fn(),
}))

vi.mock('../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}))

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../features/silenceService.js', () => ({
  getSilenceSource: vi.fn(() => null),
  isCreatureInSilenceZone: vi.fn(() => false),
}))

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}))

vi.mock('../features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
  triggerFriends: vi.fn(),
}))

vi.mock('../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
}))

vi.mock('./postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerSpellThief: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
  triggerSculptSpells: vi.fn(() => Promise.resolve([])),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('./postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve()),
  triggerPostCastAllyHeals: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(() => Promise.resolve()),
}))

vi.mock('../features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(() => Promise.resolve()),
}))

vi.mock('../features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(() => Promise.resolve()),
}))

vi.mock('../features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(() => Promise.resolve(null)),
}))

/* ------------------------------------------------------------------ */
/*  Test-data factories (real disk spell tables imported verbatim)   */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign'
const MAP = 'testMap'

function fireballDisk() {
  return spells5e.find((s) => s.name === 'Fireball')
}

// UI-producer cast payload: minimal fields, NO area_of_effect — full data
// arrives only via lookupFullSpell's fetch merge.
function makeFireballPayload(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    school: 'Evocation',
    casting_time: '1 action',
    components: ['V', 'S'],
    range: '150 feet',
    damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '8d6' } },
    dc: { dc_type: 'dex', dc_success: 'half' },
    ...overrides,
  }
}

function makeFireBoltPayload() {
  return {
    name: 'Fire Bolt',
    level: 0,
    school: 'Evocation',
    casting_time: '1 action',
    components: ['V', 'S'],
    range: '120 feet',
    attack_type: 'ranged',
    damage: {
      damage_type: 'Fire',
      damage_at_character_level: { 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' },
    },
  }
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    // Sentinels: spellAbilities.toHit/saveDc are the STALE cached values;
    // computeSpellStats recomputes 5+4=9 / 8+5+4=17 (arithmetic owned by
    // execution/spellStats.test.js). Reaching the seams with 9/17 proves
    // the transport here.
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 99, saveDc: 13, modifier: 5 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  }
}

function makeServices(overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: makePlayerStats(),
    getTargetInfo: vi.fn(() => Promise.resolve({ name: 'Goblin1' })),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: MAP,
    characters: [],
    ...overrides,
  }
}

/* ------------------------------------------------------------------ */
/*  fetch stub — URL-aware, real-Promise-shaped (#1449). Serves the  */
/*  REAL 5e disk spell table; unknown URLs reject loudly (no silent   */
/*  network). change-data satisfies damageUtils.getCombatContext.     */
/* ------------------------------------------------------------------ */

let fetchCalls

function jsonResponse(data) {
  return { ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve(data) }
}

function installFetchStub() {
  fetchCalls = []
  vi.stubGlobal('fetch', vi.fn((url) => {
    fetchCalls.push(url)
    if (url === '/data/spells.json') return Promise.resolve(jsonResponse(spells5e))
    if (url === `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/change-data`) {
      return Promise.resolve(jsonResponse({ combatSummary: null, activeCreatureName: null }))
    }
    return Promise.reject(new Error(`unexpected fetch in execute lane: ${url}`))
  }))
}

/* ------------------------------------------------------------------ */
/*  Suite                                                             */
/* ------------------------------------------------------------------ */

describe('executeSpellCast - execution lane (real chain via facade)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    installFetchStub()

    runtime.getRuntimeValue.mockImplementation((_character, key) => {
      if (key === 'activeConditions' || key === 'targetEffects') return []
      return undefined
    })
    dice.rollExpression.mockImplementation((formula) => (formula ? { total: 10, rolls: [1, 2, 3, 4], modifier: 0 } : null))
    dice.rollExpressionMaximized.mockImplementation((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null))
    logService.addEntry.mockReturnValue(Promise.resolve())
    silence.getSilenceSource.mockReturnValue(null)
    silence.isCreatureInSilenceZone.mockReturnValue(false)
    buffService.getActiveBuffs.mockReturnValue([])
    buffService.isInnateSorceryActive.mockReturnValue(false)
    rider.getEmpoweredEvocationFeatures.mockReturnValue([])
    rider.getEmpoweredEvocationIntModifier.mockReturnValue(0)
    rider.triggerPostCastRiderSaves.mockReturnValue(Promise.resolve(null))
    rider.triggerSculptSpells.mockReturnValue(Promise.resolve([]))
    rider.triggerSpellThief.mockReturnValue(Promise.resolve(null))
    rider.triggerBewitchingMagic.mockReturnValue(Promise.resolve(null))
    healRider.triggerPostCastSelfHeals.mockReturnValue(Promise.resolve())
    healRider.triggerPostCastAllyHeals.mockReturnValue(Promise.resolve(null))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /* ---------------------------------------------------------------- */
  /*  lookupFullSpell MERGE -> AoE modal assembly (flagship)          */
  /*  The ONLY lane that runs the fetch-merge with a disk hit and     */
  /*  carries the merged fullSpell through real savePath.js into the  */
  /*  saveAttackAoe popup (payload assembly from REAL disk bytes,     */
  /*  real rangeToFeet, full dc precedence flip dex->DEX). Owned      */
  /*  HERE per aoeSpells.test.js:12 — that lane runs the lookup-      */
  /*  BYPASS face (area_of_effect supplied directly, no catalog       */
  /*  fetch). CLA-389 post-payment merge rides here too with the      */
  /*  hub-stamped metaCtx (CLA-134).                                  */
  /*  Kills: merge dropped, index-strip/name-preserve lost, stale-    */
  /*  fixture dc reaching the payload, post-cast riders skipped on    */
  /*  the modal lane, unstamped metaCtx.                              */
  /* ---------------------------------------------------------------- */

  it('merges the fetched 5e Fireball into fullSpell and hands the modal lane the real disk adjudication data, then runs post-cast riders against the stamped metaCtx', async () => {
    const disk = fireballDisk()
    const spell = makeFireballPayload()
    const services = makeServices()

    const result = await executeSpellCast(spell, { slotLevel: 3 }, services)

    expect(fetchCalls).toEqual(['/data/spells.json', `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/change-data`])
    // Merge law (index.js lookupFullSpell): disk wins, the SRD `index` key is
    // stripped, the CALLER's name survives — the merged object, not the raw
    // payload, is what the modal and the deepest rider receive.
    const expectedFullSpell = { ...spell, ...disk, index: undefined, name: 'Fireball' }
    const expectedMetaCtx = {
      slotLevel: 3,
      metamagicHeighten: false,
      finalFormula: '8d6',
      featsOfChaosArmedAtCast: false,
    }

    // Exact popup assembly from merged disk data (hub -> savePath.js).
    expect(result).toEqual({
      automationPopup: {
        type: 'modal',
        modalName: 'saveAttackAoe',
        payload: {
          action: { name: 'Fireball', automation: {}, spell: expectedFullSpell },
          playerStats: services.playerStats,
          campaignName: CAMPAIGN,
          shape: 'sphere',
          range: 150,
          damage: '8d6',
          damageType: 'Fire',
          radiantSoulChaMod: 0,
          empoweredEvocationIntMod: 0,
          saveType: 'DEX',
          saveDc: 17,
          dcSuccess: 'half',
          activeOverlay: null,
          metamagicCareful: false,
          metamagicHeighten: false,
          overchannelActive: false,
          overchannelUseCount: 0,
          overchannelSpellLevel: 3,
        },
      },
    })
    // Reference transport, not a clone.
    expect(result.automationPopup.payload.playerStats).toBe(services.playerStats)
    // The merged fullSpell (not the raw payload) reaches the deepest collaborator.
    expect(rider.triggerSculptSpells).toHaveBeenCalledWith(expectedFullSpell, expectedMetaCtx, services.playerStats, CAMPAIGN, MAP)
    // CLA-389: the modal lane paid the slot and still ran the post-cast block;
    // CLA-134: the cast-time metaCtx stamp (finalFormula + featsOfChaosArmedAtCast)
    // is the transport riders receive.
    expect(rider.triggerPostCastRiderSaves).toHaveBeenCalledWith(spell, expectedMetaCtx, services.playerStats, CAMPAIGN, MAP)
    // Damage adjudication belongs to the picker modal — the hub must not roll.
    expect(services.rollDamage).not.toHaveBeenCalled()
    expect(dice.rollExpression).not.toHaveBeenCalled()
  })

  /* ---------------------------------------------------------------- */
  /*  NO-SAVE routing with hub-stamped formula (CLA-200/CLA-134)     */
  /*  Unique bytes: computeSpellStats transport (toHit sentinel 99     */
  /*  vs computed 9), the empowered-evocation bake arriving at        */
  /*  noSavePath.js via metaCtx.finalFormula (single bake, CLA-120),  */
  /*  and the CLA-134 featsOfChaosArmedAtCast stamp crossing the      */
  /*  rollAttack seam. noSavePath.test.js owns the module internals.  */
  /*  fix#121(e) (#1454/#1462 FIXED): the hub resolves the cantrip    */
  /*  formula at CHARACTER level — resolveSpellDamageAtLevel mirrors   */
  /*  the noSavePath side, so for CL10 both sides bake AND roll        */
  /*  '2d10'; the retired spell.level || 1 baked the level-1 tier and  */
  /*  stood in RED mismatch with the roll. Upstream owner of this      */
  /*  convergence per damageCalculation-cla120.test.js header.        */
  /*  Kills: stamp dropped, double-bake, toHit transport failure,      */
  /*  bake/roll tier divergence.                                       */
  /* ---------------------------------------------------------------- */

  it('routes a no-DC Fire Bolt through real handleNoSavePath: rollAttack receives computed toHit, the single-baked empowered formula stamp at the caster-level tier, and the raw character-level roll formula — bake and roll agree (fix#121(e))', async () => {
    rider.getEmpoweredEvocationFeatures.mockReturnValue([{ name: 'Empowered Evocation', type: 'empowered_evocation' }])
    rider.getEmpoweredEvocationIntModifier.mockReturnValue(5)
    const spell = makeFireBoltPayload()
    const services = makeServices()

    const result = await executeSpellCast(spell, { slotLevel: 0 }, services)

    expect(fetchCalls).toEqual(['/data/spells.json'])
    const [attackName, attackBonus, attackCtx] = services.rollAttack.mock.calls[0]
    expect(services.rollAttack).toHaveBeenCalledTimes(1)
    expect(attackName).toBe('Fire Bolt')
    expect(attackBonus).toBe(9) // Int 5 + proficiency 4 — computed, not the stale 99 sentinel
    expect(attackCtx.playerStats).toBe(services.playerStats)
    const ctxRest = { ...attackCtx }
    delete ctxRest.playerStats
    expect(ctxRest).toEqual({
      attackName: 'Fire Bolt',
      targetName: 'Goblin1',
      attackerName: 'TestWizard',
      damageType: 'Fire',
      autoDamageFormula: '2d10 + 5 [Empowered Evocation]',
      autoDamageName: 'Fire Bolt',
      spellName: 'Fire Bolt',
      autoDamageSchool: 'Evocation',
      overchannelActive: false,
      overchannelUseCount: 0,
      overchannelSpellLevel: 0,
      autoDamageRollResult: { total: 10, rolls: [1, 2, 3, 4], modifier: 0 },
      dynamicHealToken: null, // fixpass#300 (#22): no heal ladder on Fire Bolt — byte-inert
      slotLevel: 0,
      metamagicHeighten: false,
      finalFormula: '2d10 + 5 [Empowered Evocation]',
      featsOfChaosArmedAtCast: false,
      isCantrip: true,
    })
    // The roll rides the caster-scaled raw formula and the bake now agrees with
    // its level source (fix#121(e)) — no double bake, no tier divergence.
    expect(dice.rollExpression).toHaveBeenCalledTimes(1)
    expect(dice.rollExpression).toHaveBeenCalledWith('2d10')
    expect(services.rollAttack.mock.calls[0][2].autoDamageFormula).toBe('2d10 + 5 [Empowered Evocation]') // bake == roll tier
    expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
    // No-save spells never reach the save DC adjudication — no rollDamage.
    expect(services.rollDamage).not.toHaveBeenCalled()
    expect(result).toBeNull()
  })
})
