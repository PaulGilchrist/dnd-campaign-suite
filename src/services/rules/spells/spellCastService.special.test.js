// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import { executeSpellCast } from './spellCastService.js'
import spells5e from '../../../../public/data/spells.json'
import spells2024 from '../../../../public/data/2024/spells.json'

/* ------------------------------------------------------------------ */
/*  SPECIAL LANE — the hypnotic-pattern REAL-producer face.            */
/*                                                                     */
/*  AUDIT 2026-12-12 (improve-and-trim): this file's earlier faces were */
/*  each audited against the maintained sibling owners and FOLDED OUT — */
/*  every one is now pinned equal-or-stronger elsewhere, so keeping them */
/*  here would be duplicate coverage (see the orchestrator cross-file    */
/*  report). Removed faces and where their coverage now lives:          */
/*   - Otto/Sphere edition-rename dual-name routing  ->                 */
/*       execution/spellCastService.featureTriggers.test.js (Sphere both */
/*       names, exact leaf tuple, SERVICE_HANDLED guard),               */
/*       .noformula-services.test.js roster (Otto 2024 leaf tuple),     */
/*       execution/earlyReturns-noDamage.arm-reachability.census.test.js */
/*       (Otto both names reach the handler, zero generic consumption). */
/*   - Tasha dual-name hub routing + wrapped forward ->                 */
/*       .noformula-utility.test.js roster (both rulesets, exact tuple, */
/*       { automationPopup } forward, riders-once, fetch, purity) and   */
/*       execution/triggerSpells.tasha.test.js (handler three-state).   */
/*   - Tasha case-arm / migration-twin / #1348 decline ->               */
/*       triggerSpells.tasha.test.js (canonical accept + non-canonical  */
/*       decline) and spells5eSrdAudit.test.js (bare 'Hideous Laughter' */
/*       row gone from disk).                                           */
/*   - disk index-format census -> a data-integrity pin, not service     */
/*       behavior; spells5eSrdAudit.test.js owns index shape.            */
/*   - Forcecage RAW-hijack-vs-span pair ->                             */
/*       arm-reachability.census.test.js (RAW Forcecage consumed at the  */
/*       generic gate, dedicated arm silent, automation bytes verbatim), */
/*       execution/earlyReturns-generic.test.js (arity-5 executeHandler  */
/*       tuple + { automationPopup } wrap + null-consume),               */
/*       .noformula-utility.test.js (automation-free span forward).      */
/*                                                                     */
/*  What stays HERE is the ONE face no sibling pins: the hypnotic-      */
/*  pattern early modal from the REAL producer handleHypnoticPattern-  */
/*  Early (execution/modalSpells.js:132). The siblings reach it only     */
/*  mocked or by name:                                                 */
/*   - execution/earlyReturns-modal.test.js MOCKS the producer and pins  */
/*     only the hub dispatch envelope + consumption;                    */
/*   - .noformula-services.test.js pins modalName + the dead twin only. */
/*                                                                     */
/*  Fixtures come solely from repo disk JSON (no fabricated envelopes). */
/*  No-clock: nothing here resolves on wall time; no game-state timers. */
/*  Campaign 'test-campaign' (the only campaign any test may touch).    */
/*                                                                     */
/*  RE-MAINTAIN 2026-12-25: split the single mega-test into two        */
/*  focused faces (payload+wiring / innate-sorcery DC discriminator),  */
/*  removing the brittle mid-test vi.clearAllMocks(); fixed stale      */
/*  line refs (modalSpells.js:99->:132, index.js:1008->:1363).        */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — external edges of the executeSpellCast import graph,         */
/*  real-Promise-shaped. The core edges (runtime store, dice, automation */
/*  barrel, log, range, buffs, silence, hostile-cast side effects) and    */
/*  the feature leaves the hypnotic path actually DISPATCHES are mocked  */
/*  so the lane stays hermetic; the rest of triggerSpells.js's feature    */
/*  graph is never reached on this lane and is left real. The hypnotic    */
/*  producer handleHypnoticPatternEarly is imported REAL (its bytes are   */
/*  the assertion); only its dead span twin is mocked. logService stub:   */
/*  the real addEntry POSTs /api/log. fetch is URL-aware, serving the     */
/*  REAL disk tables; unknown URLs reject loudly.                          */
/* ------------------------------------------------------------------ */

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => undefined),
}))

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => (formula ? { total: 10, rolls: [1, 2, 3, 4], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null)),
}))

vi.mock('../../automation/index.js', () => ({
  executeHandler: vi.fn(),
  checkCompelledDuelAttackExpiry: vi.fn(),
}))

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal' })),
  computeEffectiveSpellRange: vi.fn(() => 60),
  getDistanceFeet: vi.fn(() => 30),
  rangeToFeet: vi.fn((r) => typeof r === 'number' ? r : 60),
}))

vi.mock('../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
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

// Feature leaves the hypnotic-pattern path ACTUALLY reaches — inert no-op
// isolation. The early chain fires handleHypnoticPatternEarly and returns
// before the no-damage path (index.js:1363), so only the post-cast riders
// below plus the pre-cast forcecage teleport gate are dispatched; the rest
// of the triggerSpells.js feature-import graph is never reached and is left
// real (they are pure function definitions, never invoked on this lane).
vi.mock('../features/smiteOfProtectionService.js', () => ({ triggerSmiteOfProtection: vi.fn(async () => {}) }))
vi.mock('../features/inspiringSmiteService.js', () => ({ triggerInspiringSmite: vi.fn(async () => {}) }))
vi.mock('../features/primalCompanionSpellShareService.js', () => ({ triggerPrimalCompanionSpellShare: vi.fn(async () => {}) }))
vi.mock('../features/wildMagicSurgeService.js', () => ({ triggerWildMagicSurge: vi.fn(async () => {}) }))
vi.mock('../features/hypnoticPatternService.js', () => ({ triggerHypnoticPattern: vi.fn(async () => {}) }))
vi.mock('../../automation/handlers/spells/forcecageHandler.js', () => ({ isForcecageBlocked: vi.fn(() => false), gateForcecageTeleportAttempt: vi.fn(async () => null) }))

vi.mock('./postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(async () => null),
  triggerSpellThief: vi.fn(async () => null),
  triggerBewitchingMagic: vi.fn(async () => null),
  triggerSculptSpells: vi.fn(async () => null),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('./postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(async () => {}),
  triggerPostCastAllyHeals: vi.fn(async () => null),
}))

import * as runtime from '../../../hooks/runtime/useRuntimeState.js'
import * as automation from '../../automation/index.js'
import * as buff from '../../combat/buffs/buffService.js'
import * as rider from './postCastRiderService.js'
import { triggerHypnoticPattern } from '../features/hypnoticPatternService.js'

/* ------------------------------------------------------------------ */
/*  Fixtures — REAL disk rows only (fabricated envelopes banned).       */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign'
const MAP = 'testMap'
const CASTER = 'TestWizard'
const SAVE_DC = 17 // 8 + Int 5 + prof 4 — matches makePlayerStats below

function diskRow(name, ruleset = '5e') {
  const table = ruleset === '2024' ? spells2024 : spells5e
  const row = table.find((s) => s.name === name)
  if (!row) throw new Error(`disk fixture missing: ${ruleset} ${name}`)
  return cloneDeep(row)
}

function makePlayerStats(overrides = {}) {
  return {
    name: CASTER,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: SAVE_DC, modifier: 5 },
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
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin1' })),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: MAP,
    characters: [],
    ...overrides,
  }
}

let fetchCalls
let errSpy
function jsonResponse(data) {
  return { ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve(data) }
}

/* ------------------------------------------------------------------ */
/*  Suite                                                              */
/* ------------------------------------------------------------------ */

describe('executeSpellCast - special lane (hypnotic-pattern REAL early-modal producer bytes)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    runtime.getRuntimeValue.mockImplementation((_k, key2) =>
      key2 === 'activeConditions' || key2 === 'targetEffects' ? [] : undefined)
    buff.isInnateSorceryActive.mockReturnValue(false)
    rider.triggerPostCastRiderSaves.mockResolvedValue(null)
    triggerHypnoticPattern.mockResolvedValue(undefined)
    fetchCalls = []
    vi.stubGlobal('fetch', vi.fn((url) => {
      fetchCalls.push(url)
      if (url === '/data/spells.json') return Promise.resolve(jsonResponse(spells5e))
      if (url === '/data/2024/spells.json') return Promise.resolve(jsonResponse(spells2024))
      return Promise.reject(new Error(`unexpected fetch in special lane: ${url}`))
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    errSpy.mockRestore()
  })

  // ------------------------------------------------------------------
  // Hypnotic Pattern — the ONLY lane running the REAL producer
  // handleHypnoticPatternEarly (execution/modalSpells.js:132, dispatched
  // from the early chain at execution/index.js:1363). Two focused faces,
  // each deterministic on a fresh beforeEach (no mid-test mock resets):
  //   1. the exact modal payload bytes + wiring — #35 roster transport
  //      (payload.characters rides the hub roster BY REFERENCE, the
  //      modal's inline condition-immunity gate input, ruling 5.7),
  //      playerStats by reference, CLA-219 metamagicHeighten:false
  //      coercion, saveDc 17, zero rolls, dead span twin silent
  //      (triggerHypnoticPattern never fires — the early chain intercepts
  //      before both the no-damage twin and the generic-automation
  //      hijack), and the fix#121(a) post-cast merge (riders run once).
  //   2. the innate-sorcery +1 DC discriminator (17→18), read from
  //      (caster, campaign).
  // Folded owners: execution/earlyReturns-modal.test.js (mocks the
  // producer, pins only the hub dispatch envelope); .noformula-services
  // (modalName + dead twin only).
  // ------------------------------------------------------------------
  it('hypnotic pattern opens the exact early-modal from the real disk row — saveDc 17, roster/playerStats ride by reference, zero rolls, dead span twin silent, no generic hijack, post-cast riders run once via the fix#121(a) merge', async () => {
    const envelope = diskRow('Hypnotic Pattern', '5e')
    // #35 roster transport: a supplied roster rides the early-modal payload BY
    // REFERENCE — the modal's inline condition-immunity gate input.
    const roster = [{ name: 'RosterEscort', rules: '2024', immunities: ['charmed'] }]
    const services = makeServices({ characters: roster })

    const res = await executeSpellCast(envelope, { slotLevel: 3 }, services)

    expect(res).toStrictEqual({
      automationPopup: {
        type: 'modal',
        modalName: 'hypnoticPattern',
        payload: {
          action: { name: 'Hypnotic Pattern', automation: { type: 'hypnotic_pattern' } },
          playerStats: services.playerStats,
          campaignName: CAMPAIGN,
          saveType: 'WIS',
          saveDc: SAVE_DC,
          characters: roster, // #35 roster transport — the hub's roster, same reference
          activeOverlay: null,
          metamagicCareful: false,
          metamagicHeighten: false, // CLA-219 coercion at the choke point
        },
      },
    })
    expect(res.automationPopup.payload.playerStats).toBe(services.playerStats)
    expect(res.automationPopup.payload.characters).toBe(roster) // same-reference roster transport (the immunity-gate input)
    expect(triggerHypnoticPattern).not.toHaveBeenCalled() // dead span twin
    expect(automation.executeHandler).not.toHaveBeenCalled() // early producer precedes the generic hijack despite raw automation.type
    expect(rider.triggerPostCastRiderSaves).toHaveBeenCalledTimes(1) // fix#121(a): the merge runs the post-cast block once
    expect(services.rollDamage).not.toHaveBeenCalled()
    expect(services.rollAttack).not.toHaveBeenCalled()
    expect(fetchCalls).toStrictEqual(['/data/spells.json']) // automation+no-effects envelope forces the merge lookup
    expect(errSpy).not.toHaveBeenCalled()
  })

  it('hypnotic pattern modal DC takes the innate-sorcery +1 (17→18), read from (caster, campaign)', async () => {
    buff.isInnateSorceryActive.mockReturnValue(true)
    const envelope = diskRow('Hypnotic Pattern', '5e')
    const services = makeServices()

    const res = await executeSpellCast(envelope, { slotLevel: 3 }, services)

    expect(res.automationPopup.payload.saveDc).toBe(SAVE_DC + 1)
    expect(buff.isInnateSorceryActive).toHaveBeenCalledWith(CASTER, CAMPAIGN)
    expect(errSpy).not.toHaveBeenCalled()
  })
})
