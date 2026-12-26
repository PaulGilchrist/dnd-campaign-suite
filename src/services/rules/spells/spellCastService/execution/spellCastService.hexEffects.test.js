// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  spellCastService.hexEffects — hub-routed Hex cast lane census.    */
/*                                                                     */
/*  Lane span: runMarkedTargetSpell (index.js :1233-1240) dispatches  */
/*  Hex to castHex (:1086-1096), which calls the REAL helpers.js      */
/*  applyHexEffects (:21-88). What executeSpellCast('Hex') STORES +   */
/*  ARMS end-to-end is what only this lane can see.                    */
/*  Owner split (verified against siblings 2026-12-25):               */
/*   - helpers.test.js H1/H2 owns applyHexEffects DIRECT unit bytes   */
/*     (both Eldritch arms' exact store stamps, the exact merged      */
/*     expiry object incl. rounds:600 + until:'rest', seed purity)    */
/*     and the full guard table (name gate + null/empty legs).        */
/*   - execution-early-resolutions owns the hub call-tuple + Hex log  */
/*     shape (helper MOCKED there; picker-targetName leg; base vs     */
/*     Eldritch effectsApplied bytes). cla389 owns the :1108-1110  */
/*     post-cast double-write skip. hexDamage.test.js owns HIT-time  */
/*     +1d6 necrotic; eldritchStrikes owns strike consumption. NOT here. */
/*   - targetEffectDefinitions.test.js :71/:75 owns the hex te keys + */
/*     'ability' field registry rows; dataLoader.test.js owns the     */
/*     '/data/2024/spells.json' transport byte (both folded out of    */
/*     this file — asserted nowhere else here).                        */
/*   - CLA-107 console byte + the honest-null target leg: pinned      */
/*     NOWHERE else (grep-verified) — THIS lane.                       */
/*  Disk provenance: public/data/2024/spells.json Hex row (5e         */
/*  spells.json has NO Hex row — ruleset divergence). Campaign        */
/*  lockdown: test-campaign.                                           */
/*                                                                     */
/*  Old->new map: 2026-12-12 pass: 3 tests -> 3 (T1 two-arm table ->   */
/*  single Eldritch arm riding the UNPINNED getTargetInfo fallback leg; */
/*  registry/fetch/expiry-identity folded out to their owners; T3       */
/*  REBUILT to carry a valid ability so it pins castHex's honest-null   */
/*  leg instead of passing with EITHER guard removed). 2026-12-25       */
/*  pass: 3 -> 3, ALL KEEP — re-verified unique: the getTargetInfo     */
/*  fallback leg (:1088), the CLA-107 console byte (:1089-1091) and    */
/*  the honest-null hub leg are pinned NOWHERE else (grep-verified;    */
/*  early-resolutions mocks the helper and always supplies picker      */
/*  targetName; helpers.test.js H1/H2 are direct unit bytes/guards).   */
/*  No assertion changes needed — each test is mutation-resistant      */
/*  (full-set write equality, exact console byte, lane-execution log   */
/*  census). Line citations refreshed to current source.               */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cloneDeep } from 'lodash'
import spells2024 from '../../../../../../public/data/2024/spells.json'

/* Fixture provenance: the REAL 2024 disk row, existence-censused at  */
/* load (drift guard).                                                 */
const HEX_DISK = spells2024.find(s => s.name === 'Hex')
if (!HEX_DISK) throw new Error('disk census: Hex row missing from public/data/2024/spells.json')

/* ------------------------------------------------------------------ */
/*  Mocks — dependencies of execution/index.js + helpers.js reachable */
/*  from the Hex cast lane. fearService/heroismService mocks PURGED: */
/*  dead-module hunt — nothing in the live graph imports them (the    */
/*  only consumers, automation/index.js barrel and concentration       */
/*  Service, are fully replaced / unreachable from spellCastService). */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}))

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}))

vi.mock('../../../../rules/spells/postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(async () => null),
  triggerSpellThief: vi.fn(async () => null),
  triggerBewitchingMagic: vi.fn(async () => null),
  triggerSculptSpells: vi.fn(async () => null),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('../../../../rules/spells/postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(async () => {}),
  triggerPostCastAllyHeals: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/silenceService.js', () => ({
  getSilenceSource: vi.fn(() => null),
  isCreatureInSilenceZone: vi.fn(() => false),
}))

vi.mock('../../../../rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}))

vi.mock('../../../../rules/features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
}))

vi.mock('../../../../rules/features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/falseLifeService.js', () => ({
  triggerFalseLife: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/fleshToStoneService.js', () => ({
  triggerFleshToStone: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/holdMonsterService.js', () => ({
  triggerHoldMonster: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/hypnoticPatternService.js', () => ({
  triggerHypnoticPattern: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/massSuggestionService.js', () => ({
  triggerMassSuggestion: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/suggestionService.js', () => ({
  triggerSuggestion: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/ottoDanceService.js', () => ({
  triggerOttoDance: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/resilientSphereService.js', () => ({
  triggerResilientSphere: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/foresightService.js', () => ({
  triggerForesight: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/rayOfEnfeeblementService.js', () => ({
  triggerRayOfEnfeeblement: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/globeOfInvulnerabilityService.js', () => ({
  triggerGlobeOfInvulnerability: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/forcecageService.js', () => ({
  triggerForcecage: vi.fn(async () => {}),
}))

vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(async () => null),
}))

vi.mock('../../../../rules/features/holyAuraService.js', () => ({
  triggerHolyAura: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/powerWordStunService.js', () => ({
  triggerPowerWordStun: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/seeInvisibilityService.js', () => ({
  triggerSeeInvisibility: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/sleepService.js', () => ({
  triggerSleep: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/stinkingCloudService.js', () => ({
  triggerStinkingCloud: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/tashasHideousLaughterService.js', () => ({
  triggerTashasHideousLaughter: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/removeCurseService.js', () => ({
  triggerRemoveCurse: vi.fn(async () => {}),
}))

vi.mock('../../../../rules/features/slowService.js', () => ({
  triggerSlow: vi.fn(async () => {}),
}))

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
}))

vi.mock('../../../../rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal' })),
  computeEffectiveSpellRange: vi.fn(() => 60),
  getDistanceFeet: vi.fn(() => 30),
  rangeToFeet: vi.fn((r) => typeof r === 'number' ? r : 60),
}))

vi.mock('../../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}))

vi.mock('../../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}))

vi.mock('../../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}))

vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(),
}))

import { executeSpellCast } from './index.js'
import * as runtimeState from '../../../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../../ui/logService.js'
import { addExpiration } from '../../../../rules/effects/expirations.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'TestWarlock'
const CAST_HEX_ABILITY_ERR =
  '[spellCast] castHex: hexAbility is missing from metaCtx — chooser selection was dropped; applying zero hex effects'

/* lookupFullSpell transport stub: serve the same REAL disk dataset the */
/* fixture was cut from (the 2024 path byte itself is owned by          */
/* dataLoader.test.js — not re-asserted here).                           */
const fetchMock = vi.fn(async (_url) => ({
  ok: true,
  json: async () => spells2024,
}))
vi.stubGlobal('fetch', fetchMock)

function makePlayerStats(passives = []) {
  return {
    name: CASTER,
    rules: '2024',
    abilities: [{ name: 'Charisma', bonus: 5 }],
    proficiency: 4,
    spellAbilities: {
      spellCastingAbility: 'Charisma', toHit: 9, saveDc: 17, modifier: 5,
    },
    automation: { passives },
  }
}

function makeServices(overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: makePlayerStats(),
    getTargetInfo: vi.fn(async () => undefined),
    attackerPos: null, targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: 'testMap',
    characters: [],
    ...overrides,
  }
}

function hexWrites() {
  return runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects')
}

async function castHex(services, metaCtx = { slotLevel: 1 }) {
  // Fresh clone per cast: the hub may decorate the spell
  // (applyPsychicComponentReduction) — disk row must stay pristine.
  return executeSpellCast(cloneDeep(HEX_DISK), metaCtx, services)
}

describe('executeSpellCast - Hex hub lane (hub to REAL applyHexEffects)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    runtimeState.getRuntimeValue.mockImplementation(() => undefined)
  })

  /* End-to-end census: the hub threads the ARMED getTargetInfo target  */
  /* (the :724 fallback leg — the picker-targetName leg is owned by     */
  /* early-resolutions) plus the uppercase chooser ability into the     */
  /* REAL helper: exactly ONE targetEffects write for the whole cast,   */
  /* stale legs replaced in place, the bystander te preserved           */
  /* positionally, and ONE merged expiry armed. The helper's own bytes  */
  /* and guards are owned by helpers.test.js H1/H2 — this test is what  */
  /* proves the hub reaches them on a real cast, and that no OTHER lane */
  /* writes the bucket during a Hex cast.                               */
  it('threads the armed getTargetInfo target and the chooser ability through castHex into the store: exactly ONE targetEffects write with stale legs replaced in place and the bystander preserved positionally, ONE merged expiry armed', async () => {
    const bystander = { target: 'Other', effect: 'sanctuary', source: 'Cleric One' }
    runtimeState.getRuntimeValue.mockImplementation((_, key) => {
      if (key === 'targetEffects') return [
        { target: 'Goblin', effect: 'hex_ability_check_disadvantage', source: CASTER, ability: 'STR', duration: 'stale' },
        bystander,
        { target: 'Goblin', effect: 'hex_save_disadvantage', source: CASTER, ability: 'STR', duration: 'stale' },
      ]
      return undefined
    })

    const services = makeServices({
      playerStats: makePlayerStats([{ name: 'Eldritch Hex', type: 'conditional_disadvantage' }]),
      getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
    })

    // NO metaCtx.targetName: castHex :1088 must fall through to the armed
    // getTargetInfo name — the leg no mocked-helper lane pins for Hex.
    await castHex(services, { slotLevel: 1, hexAbility: 'DEX' })

    // Arity-pinned exact tuple, full-set equality: exactly ONE
    // targetEffects write; positional equality kills push-instead-of-
    // replace, reorder and double-write mutants.
    expect(hexWrites()).toEqual([
      ['campaign', 'targetEffects', [
        { target: 'Goblin', effect: 'hex_ability_check_disadvantage', source: CASTER, ability: 'DEX', duration: 'hex_duration' },
        bystander,
        { target: 'Goblin', effect: 'hex_save_disadvantage', source: CASTER, ability: 'DEX', duration: 'hex_duration' },
      ], CAMPAIGN],
    ])

    // ONE merged clock for the cast carrying both stamped legs (the
    // expiry object's identity fields + rounds:600/until bytes are
    // owned by helpers.test.js H1; the per-cast arm census lives here).
    expect(addExpiration.mock.calls.length).toBe(1)
    expect(addExpiration.mock.calls[0][0].effects.map(e => e.effectKey)).toEqual([
      'hex_ability_check_disadvantage',
      'hex_save_disadvantage',
    ])
  })

  // CLA-107: chooser selection dropped upstream (index.js:1089-1091) —
  // the exact console byte is castHex's own and pinned nowhere else.
  it('CLA-107: missing hexAbility console.errors the exact castHex byte, stores zero hex effects, and arms zero expiry clocks (the Eldritch passive does not resurrect a save leg)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      runtimeState.getRuntimeValue.mockImplementation((_, key) => {
        if (key === 'targetEffects') return []
        return undefined
      })

      const services = makeServices({
        playerStats: makePlayerStats([{ name: 'Eldritch Hex', type: 'conditional_disadvantage' }]),
        getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
      })

      await castHex(services)

      expect(errSpy).toHaveBeenCalledTimes(1)
      expect(errSpy).toHaveBeenCalledWith(CAST_HEX_ABILITY_ERR)
      expect(hexWrites()).toEqual([])
      expect(addExpiration.mock.calls).toEqual([])
      // The paid cast still logs its Hex entry (shape owned by
      // early-resolutions — only the dropped-ability byte is checked
      // here).
      expect(addEntry.mock.calls.length).toBe(1)
      expect(addEntry.mock.calls[0][1].hexAbility).toBeNull()
    } finally {
      errSpy.mockRestore()
    }
  })

  // castHex :1088 fallback chain with a VALID ability but no picker
  // targetName and no armed target: the honest-null leg. The pre-2026-12
  // version of this test also dropped hexAbility, so it passed with
  // EITHER applyHexEffects guard leg removed and could not tell 'guard
  // worked' from 'lane never ran'; the log census below proves castHex
  // executed (its Hex entry is the ONLY log — the generic log is
  // skipped at index.js:540).
  it('honest null target: valid ability, no picker target and no armed getTargetInfo — zero hex effects stored, zero expiry clocks, no CLA-107 noise, and the paid cast still logs its Hex entry without a fabricated targetName', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      runtimeState.getRuntimeValue.mockImplementation((_, key) => {
        if (key === 'targetEffects') return []
        return undefined
      })

      await castHex(makeServices(), { slotLevel: 1, hexAbility: 'DEX' })

      expect(hexWrites()).toEqual([])
      expect(addExpiration.mock.calls).toEqual([])
      // Ability present: the CLA-107 console byte must stay silent.
      expect(errSpy).not.toHaveBeenCalled()
      // Exactly ONE log — castHex's own Hex entry, honestly target-less.
      expect(addEntry.mock.calls.length).toBe(1)
      const [logCampaign, hexEntry] = addEntry.mock.calls[0]
      expect(logCampaign).toBe(CAMPAIGN)
      expect(hexEntry.spellName).toBe('Hex')
      expect(hexEntry.targetName).toBeUndefined()
    } finally {
      errSpy.mockRestore()
    }
  })
})