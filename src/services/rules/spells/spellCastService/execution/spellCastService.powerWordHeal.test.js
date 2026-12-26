// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  Power Word Heal — executeSpellCast hub end-to-end lane.            */
/*                                                                    */
/*  Owns the two hub faces of a PWH cast through the REAL modalSpells */
/*  spread gate and the REAL helpers chain:                           */
/*   1. multiTarget EQUALS the resolved first target — the gate       */
/*      dedupes to ONE full-apply leg end-to-end: heal forward,       */
/*      five-condition strip (prone survives), stand-permission,      */
/*      popup, exact write/log censuses, generic automation skipped.  */
/*   2. NULL first target on the rules:'2024' transport — the spell   */
/*      is 2024-disk-only (absence census throws below), the chooser  */
/*      multiTarget still heals, and the spell-log targetName folds   */
/*      null honestly.                                                */
/*                                                                    */
/*  Boundaries (cited, never re-grown here):                          */
/*   - spread-gate branch bytes incl. Row-E dedupe times(1) and the   */
/*     null-first gate fold          -> modalSpells.powerWordSpread   */
/*   - helper chain bytes: strip/permission/popup, validate-before-   */
/*     mutate, heal-before-write order ledger, delta-0 skip, abort    */
/*     guards                   -> helpers-powerWordHeal.test.js      */
/*   - hub traversal first+DISTINCT multiTarget, runtime-HP-beats-    */
/*     snapshot, rider merge      -> spellCastService.heal.test.js    */
/*   - :702 arm consumption envelope            -> earlyReturns-modal */
/*   - lookup-miss console tuple + miss-does-not-abort-cast ->        */
/*     spellCastService.healingEdgeCases.test.js (+ noformula         */
/*     siblings). The former 5e-transport-asymmetry row was removed   */
/*     as redundant against those three.                              */
/*                                                                    */
/*  Fixtures: REAL 2024 disk row (load-time drift throws below); Thug */
/*  maxHp 32 = monsters.json REAL; currentHp 12 = documented synthetic*/
/*  in-combat probe — gap 20 keeps a dedupe mutant's second apply     */
/*  observable in the census (a full-HP snapshot would mask it via    */
/*  the helper's delta-0 silent skip). Campaign locked                */
/*  'test-campaign'. NO-CLOCK: heal instantaneous; Date.now fixed     */
/*  only for log-census determinism.                                  */
/*                                                                    */
/*  2026-12-25 re-maintain pass: both tests re-verified as the sole   */
/*  owners of their faces — (1) hub+gate+helpers INTEGRATION dedupe   */
/*  census (gate unit dedupe, helper strip bytes, transport routing,  */
/*  and the generic-lane null targetName fold are each owned by the   */
/*  siblings cited above), (2) the MODAL-lane null-fold cast row +    */
/*  NULL-first + multiTarget heal integration (index.castRow-         */
/*  TargetName.test.js pins the null fold only on the generic lane).  */
/*  No additions: every leg already covered elsewhere would be a      */
/*  duplicate. Mock roster updated for the triggerSculptSpells rename */
/*  (post-marker commit) — verified against postCastRiderService.     */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import spells5e from '../../../../../../public/data/spells.json'
import spells2024 from '../../../../../../public/data/2024/spells.json'

/* Load-time disk provenance (drift throws, not silent fixtures):
   Power Word Heal is 2024-only on disk; its automation block carries
   exactly the five lowercase strip candidates. */
const PWH_ROW = spells2024.find(s => s.name === 'Power Word Heal')
if (!PWH_ROW) throw new Error('Power Word Heal missing from 2024 disk — fixtures must be REAL rows')
if (spells5e.some(s => s.name === 'Power Word Heal')) throw new Error('Power Word Heal unexpectedly present on 5e disk — 2024-only transport story drifted')
if (JSON.stringify(PWH_ROW.automation.conditions) !== JSON.stringify(['charmed', 'frightened', 'paralyzed', 'poisoned', 'stunned'])) throw new Error('PWH automation.conditions bytes drifted from the five strip candidates')

const CAMPAIGN = 'test-campaign'
const CASTER = 'HeroesFeastBard' /* REAL test-campaign character */
const THUG = 'Thug 1' /* instance name = test-campaign maps/test-map.json */
const TS = 1700000000000
const GAP = 20 /* maxHp 32 (monsters.json Thug REAL) - currentHp 12 (documented synthetic in-combat probe) */

/* ---------------- Mocks — live dependency roster of the hub import graph ---------------- */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  getRuntimeValue: vi.fn(() => undefined),
}))

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}))

vi.mock('../../../../rules/spells/postCastRiderService.js', () => ({
  /* Hub consumes .catch() on the early PWH/PWK lane's post-cast riders. */
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerSpellThief: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
  triggerSculptSpells: vi.fn(() => Promise.resolve(null)),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('../../../../rules/spells/postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve(null)),
  triggerPostCastAllyHeals: vi.fn(() => Promise.resolve(null)),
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
  triggerFriends: vi.fn(),
}))

vi.mock('../../../../rules/features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../../rules/features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../../rules/features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../../rules/features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(() => Promise.resolve(null)),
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

vi.mock('../../../combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal' })),
  computeEffectiveSpellRange: vi.fn(() => 60),
  getDistanceFeet: vi.fn(() => 30),
  rangeToFeet: vi.fn((r) => typeof r === 'number' ? r : 60),
}))

vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}))

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}))

vi.mock('../../../effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}))

vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(),
}))

import { executeSpellCast } from './index.js'
import * as runtimeState from '../../../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../../ui/logService.js'
import { executeHandler } from '../../../../automation/index.js'
import { applyHealingToTarget } from '../../../../rules/combat/applyHealing.js'
import { getCombatContext } from '../../../../rules/combat/damageUtils.js'

/* ---------------- Fixtures & helpers ---------------- */

/* Snapshot authority: monster row (type absent -> the helper takes
   maxHp/currentHp from the snapshot, no runtime HP override). */
const SUMMARY = { creatures: [{ name: THUG, maxHp: 32, currentHp: 12 }] }

const ALL_FIVE = PWH_ROW.automation.conditions /* REAL lowercase disk bytes */

function makeCaster(rules) {
  return {
    name: CASTER,
    rules,
    abilities: [{ name: 'Charisma', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Charisma', toHit: 9, saveDc: 17, modifier: 5 },
    automation: { passives: [] },
  }
}

function makeServices(playerStats, getTargetInfo) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo,
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: 'test-map',
    characters: [{ name: THUG }],
  }
}

const spellLogEntry = (targetName) => ({
  type: 'spell',
  characterName: CASTER,
  targetName,
  spellName: PWH_ROW.name,
  spellLevel: 9,
  castingTime: 'Action',
  damageType: null,
  damageFormula: null,
  saveDC: null,
  concentration: false, /* REAL disk byte: PWH is instantaneous, non-concentration */
  description: PWH_ROW.description.join(' '),
  timestamp: TS,
})

const hpEntry = {
  type: 'hp_change',
  targetName: THUG,
  delta: GAP,
  currentHp: 32,
  maxHp: 32,
  isHealing: true,
  sourceName: CASTER,
  note: 'Power Word Heal',
  timestamp: TS,
}

const condTuple = (Name) => [CAMPAIGN, {
  type: 'condition',
  action: 'removed',
  characterName: THUG,
  condition: Name,
  reason: 'Power Word Heal',
  timestamp: TS,
}]

const popupDetail = (name) => ({
  targetName: name,
  sourceName: CASTER,
  healingName: 'Power Word Heal',
  rollInfo: '',
  maximizeHealingDice: false,
  popupText: `Power Word Heal on ${name}: Regained ${GAP} HP`,
})

let consoleError
let popups
const onPopup = (e) => popups.push(e.detail)

describe('executeSpellCast — Power Word Heal hub end-to-end (REAL spread gate + REAL helpers chain)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    /* URL-aware fetch stub: REAL disk bytes on BOTH tiers so the hub's
       spell lookup resolves on 2024 and would honestly MISS on 5e —
       no canned outcome, no unmocked-fetch noise. */
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })))
    getCombatContext.mockResolvedValue(SUMMARY)
    /* PURE RECORDER boundary: return shape faithful to the REAL producer,
       computed FROM ARGS — never baked, never mutating the snapshot, so
       every apply leg leaves an exact census entry (a dedupe mutant's
       second apply is observable, not masked by a mutated HP read). */
    applyHealingToTarget.mockImplementation((summary, name, amount) =>
      ({ actualHeal: amount, oldHp: summary.creatures.find(c => c.name === name).currentHp, newHp: 32 }))
    vi.spyOn(Date, 'now').mockReturnValue(TS)
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    popups = []
    window.addEventListener('healing-popup', onPopup)
  })

  afterEach(() => {
    window.removeEventListener('healing-popup', onPopup)
    vi.unstubAllGlobals()
    consoleError.mockRestore()
    vi.restoreAllMocks()
  })

  it('multiTarget EQUALS the resolved first target: the hub dedupes to exactly ONE full-apply leg — heal forward, five-condition strip (prone survives), stand-permission, one popup; generic automation never runs', async () => {
    runtimeState.getRuntimeValue.mockImplementation((char, key) => {
      if (key === 'activeConditions') return char === THUG ? [...ALL_FIVE, 'prone'] : []
      if (key === 'targetEffects') return []
      return undefined
    })
    const services = makeServices(makeCaster('2024'), vi.fn(async () => ({ name: THUG })))

    const result = await executeSpellCast(cloneDeep(PWH_ROW), { slotLevel: 9, multiTarget: THUG }, services)

    expect(result).toBeUndefined() /* { handled: true } envelope carries no result */
    /* Dedupe census: EXACTLY one forward tuple — gap-to-max (32-12),
       the shared snapshot, the campaign. A dedupe mutant doubles this. */
    expect(applyHealingToTarget.mock.calls).toEqual([[SUMMARY, THUG, GAP, CAMPAIGN]])
    /* Writes, exact order: CLA-399 stamp first, the cast-event record
       (PP169/#398 Wave 19 — executeSpellCast's campaign lastSpellCast stamp
       at the central cast seam), survivor strip ['prone'], then
       stand-permission (prone was stored and not yet permitted). */
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'lastActionSpellCast', 1, CAMPAIGN],
      ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: CASTER, spellName: 'Power Word Heal', round: 1 }), CAMPAIGN],
      [THUG, 'activeConditions', ['prone'], CAMPAIGN],
      [THUG, 'powerWordHealStandPermission', true, CAMPAIGN],
    ])
    /* Logs: spell entry -> hp_change -> five condition removals (the REAL
       disk candidates, capitalized at the helper). */
    expect(addEntry.mock.calls).toEqual([
      [CAMPAIGN, spellLogEntry(THUG)],
      [CAMPAIGN, hpEntry],
      condTuple('Charmed'), condTuple('Frightened'), condTuple('Paralyzed'),
      condTuple('Poisoned'), condTuple('Stunned'),
    ])
    expect(popups).toEqual([popupDetail(THUG)])
    /* Consumed at the modal arm — the generic-automation lane never runs. */
    expect(executeHandler).toHaveBeenCalledTimes(0)
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('NULL first target on the rules:"2024" transport: the 2024-only disk tier resolves in one fetch, only the chooser multiTarget heals, spell-log targetName folds null, zero condition writes', async () => {
    runtimeState.getRuntimeValue.mockImplementation((_, key) => {
      if (key === 'activeConditions') return []
      if (key === 'targetEffects') return []
      return undefined
    })
    const services = makeServices(makeCaster('2024'), vi.fn(async () => undefined))

    const result = await executeSpellCast(cloneDeep(PWH_ROW), { slotLevel: 9, multiTarget: THUG }, services)

    expect(result).toBeUndefined()
    /* Transport: rules:'2024' routes the hub's spell lookup to the tier
       where this spell exists — the ONLY tier carrying it. */
    expect(globalThis.fetch.mock.calls).toEqual([['/data/2024/spells.json']])
    /* The multiTarget leg is the only apply when the first target folds null. */
    expect(applyHealingToTarget.mock.calls).toEqual([[SUMMARY, THUG, GAP, CAMPAIGN]])
    /* No conditions stored -> nothing to strip or permit: the CLA-399 stamp +
       the cast-event record (PP169/#398 Wave 19) only. */
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'lastActionSpellCast', 1, CAMPAIGN],
      ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: CASTER, spellName: 'Power Word Heal', round: 1 }), CAMPAIGN],
    ])
    /* The spell-log targetName folds null honestly; the heal leg logs real. */
    expect(addEntry.mock.calls).toEqual([
      [CAMPAIGN, spellLogEntry(null)],
      [CAMPAIGN, hpEntry],
    ])
    expect(popups).toEqual([popupDetail(THUG)])
    expect(consoleError).not.toHaveBeenCalled()
  })
})