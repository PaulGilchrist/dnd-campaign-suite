// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import { executeSpellCast } from './spellCastService.js'
import spells5e from '../../../../public/data/spells.json'
import spells2024 from '../../../../public/data/2024/spells.json'

/* ------------------------------------------------------------------ */
/*  NO-FORMULA SERVICES LANE — the hub-routing face of the no-damage  */
/*  chain's service-routed (span) arms: REAL executeSpellCast hub +    */
/*  REAL triggerSpells.js handlers, leaf feature services mocked.      */
/*                                                                    */
/*  Owned HERE (unique; not re-owned by any sibling):                 */
/*   - Per-row handler->service contract: the exact 5-tuple each       */
/*     triggerSpells handler passes to its feature service — raw /     */
/*     spellSaveDc-injected / targetName-injected metaCtx shapes,      */
/*     playerStats identity passthrough, fresh stamped metaCtx,        */
/*     campaign + map bytes.                                           */
/*   - Wrapper consume law per row: SWALLOW arms DISCARD the service   */
/*     return (cast resolves exactly undefined); FORWARD arms wrap a   */
/*     truthy return as { automationPopup }. (The falsy-return         */
/*     collapse pattern is pinned by triggerSpells.removeCurse /       */
/*     .tasha lanes — not re-owned here.)                              */
/*   - Command's builtin commandChoice modal envelope (no service).    */
/*   - Dominate-family duel-expiry side-route ordering (expiry fires   */
/*     exactly once, before the trigger service).                      */
/*   - Routing divergence: span gates lowercase the name while the     */
/*     disk lookup is EXACT-case — a case-variant cast or a name       */
/*     ABSENT from the ruleset disk still routes by name; the lookup   */
/*     miss is logged loudly and is never fatal.                       */
/*   - Falsy-name guard census across all 22 span handlers.            */
/*   - Caller contract: a caller omitting services.getTargetInfo       */
/*     crashes with an untouched TypeError before any span routing.    */
/*                                                                    */
/*  NOT owned here (siblings — do not regrow): hub->handler chain      */
/*  wiring, envelope law and chain positions = execution/             */
/*  earlyReturns-noDamage; disk automation consumption at the generic  */
/*  leg (exact consumed/declined lists, BOTH rulesets) =               */
/*  execution/earlyReturns-generic + arm-reachability census;          */
/*  early-chain intercepts (confusion / hypnotic pattern / mass        */
/*  suggestion — their no-damage twins were deleted, fix#296) =        */
/*  execution/earlyReturns-modal; utility rows = .noformula-utility;   */
/*  modal rows = .noformula-modals (header cites this lane for the     */
/*  swallow face — honored by the roster below); CLA-389 post-cast     */
/*  merge = execution/execution-post-cast-lanes.cla389; service        */
/*  internals = features/ lanes.                                       */
/*                                                                    */
/*  Fixtures: REAL disk bytes only (#1362/#1455 fabrication ban).      */
/*  Rows whose disk automation would be consumed EARLIER by the        */
/*  generic leg are stripped in the fixture (wouldGenericHijack, the   */
/*  hub's own predicate) so the span arm is honestly reached; the      */
/*  PRODUCTION routing of those names is owned by the generic census.  */
/*                                                                    */
/*  NO-CLOCK declaration: pure dispatch pins — no game timers on this  */
/*  hop; adjudication prompts wait indefinitely per repo mandate.      */
/*  Standards: exact-arg tuples vs real signatures, identity + fresh-  */
/*  object pins, input purity, no fabricated envelopes, no             */
/*  expect.any/object-Containing, campaign 'test-campaign' lockdown,   */
/*  URL-aware fetch stub so jsdom network noise is zero; logService    */
/*  mocked (unstubbed POST /api noise removed).                        */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — complete-factory isolation of triggerSpells.js's import   */
/*  graph (#1440: every named import mocked, real-Promise-shaped).    */
/*  triggerSpells.js runs REAL (the routing unit); every feature      */
/*  service it can reach is an inert no-op — this lane pins the call  */
/*  args, internals live in the features/ lanes.                      */
/* ------------------------------------------------------------------ */

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => []),
}))

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../automation/index.js', () => ({
  executeHandler: vi.fn(),
  checkCompelledDuelAttackExpiry: vi.fn(),
}))

vi.mock('../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => [])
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
  triggerFriends: vi.fn(async () => {}),
}))

vi.mock('../features/falseLifeService.js', () => ({ triggerFalseLife: vi.fn(async () => {}) }))
vi.mock('../features/seeInvisibilityService.js', () => ({ triggerSeeInvisibility: vi.fn(async () => {}) }))
vi.mock('../features/fleshToStoneService.js', () => ({ triggerFleshToStone: vi.fn(async () => {}) }))
vi.mock('../features/holdMonsterService.js', () => ({ triggerHoldMonster: vi.fn(async () => {}) }))
vi.mock('../features/banishmentService.js', () => ({ triggerBanishment: vi.fn(async () => {}) }))
vi.mock('../features/confusionService.js', () => ({ triggerConfusion: vi.fn(async () => {}) }))
vi.mock('../features/mazeService.js', () => ({ triggerMaze: vi.fn(async () => {}) }))
vi.mock('../features/powerWordStunService.js', () => ({ triggerPowerWordStun: vi.fn(async () => {}) }))
vi.mock('../features/hypnoticPatternService.js', () => ({ triggerHypnoticPattern: vi.fn(async () => {}) }))
vi.mock('../features/slowService.js', () => ({ triggerSlow: vi.fn(async () => {}) }))
vi.mock('../features/baneService.js', () => ({ triggerBaneSpell: vi.fn(async () => {}) }))
vi.mock('../features/blessService.js', () => ({ triggerBlessSpell: vi.fn(async () => {}) }))
vi.mock('../features/beaconOfHopeService.js', () => ({ triggerBeaconOfHope: vi.fn(async () => {}) }))
vi.mock('../features/massSuggestionService.js', () => ({ triggerMassSuggestion: vi.fn(async () => {}) }))
vi.mock('../features/suggestionService.js', () => ({ triggerSuggestion: vi.fn(async () => {}) }))
vi.mock('../features/ottoDanceService.js', () => ({ triggerOttoDance: vi.fn(async () => {}) }))
vi.mock('../features/resilientSphereService.js', () => ({ triggerResilientSphere: vi.fn(async () => {}) }))
vi.mock('../features/blurService.js', () => ({ triggerBlur: vi.fn(async () => {}) }))
vi.mock('../features/expeditiousRetreatService.js', () => ({ triggerExpeditiousRetreat: vi.fn(async () => {}) }))
vi.mock('../features/crownOfMadnessService.js', () => ({ triggerCrownOfMadness: vi.fn(async () => {}) }))
vi.mock('../features/animalFriendshipService.js', () => ({ triggerAnimalFriendship: vi.fn(async () => {}) }))
vi.mock('../features/dominateBeastService.js', () => ({ triggerDominateBeast: vi.fn(async () => {}) }))
vi.mock('../features/dominateMonsterService.js', () => ({ triggerDominateMonster: vi.fn(async () => {}) }))
vi.mock('../features/dominatePersonService.js', () => ({ triggerDominatePerson: vi.fn(async () => {}) }))
vi.mock('../features/rayOfEnfeeblementService.js', () => ({ triggerRayOfEnfeeblement: vi.fn(async () => {}) }))
vi.mock('../features/compelledDuelService.js', () => ({ triggerCompelledDuel: vi.fn(async () => {}) }))
vi.mock('../features/globeOfInvulnerabilityService.js', () => ({ triggerGlobeOfInvulnerability: vi.fn(async () => {}) }))
vi.mock('../features/forcecageService.js', () => ({ triggerForcecage: vi.fn(async () => {}) }))
vi.mock('../features/stinkingCloudService.js', () => ({ triggerStinkingCloud: vi.fn(async () => {}) }))
vi.mock('../features/sleetStormService.js', () => ({ triggerSleetStorm: vi.fn(async () => {}) }))
vi.mock('../features/faerieFireService.js', () => ({ triggerFaerieFire: vi.fn(async () => {}) }))
vi.mock('../features/tashasHideousLaughterService.js', () => ({ triggerTashasHideousLaughter: vi.fn(async () => {}) }))
vi.mock('../features/imprisonmentService.js', () => ({ triggerImprisonment: vi.fn(async () => {}) }))
vi.mock('../features/holyAuraService.js', () => ({ triggerHolyAura: vi.fn(async () => {}) }))
vi.mock('../features/massCureWoundsService.js', () => ({ triggerMassCureWounds: vi.fn(async () => {}) }))
vi.mock('../features/massHealingWordService.js', () => ({ triggerMassHealingWord: vi.fn(async () => {}) }))
vi.mock('../features/prayerOfHealingService.js', () => ({ triggerPrayerOfHealing: vi.fn(async () => {}) }))
vi.mock('../features/removeCurseService.js', () => ({ triggerRemoveCurse: vi.fn(async () => {}) }))

// Post-cast triggers (runPostCastTriggersMerged reaches every handled row)
vi.mock('../features/wildMagicSurgeService.js', () => ({ triggerWildMagicSurge: vi.fn(async () => {}) }))
vi.mock('../features/smiteOfProtectionService.js', () => ({ triggerSmiteOfProtection: vi.fn(async () => {}) }))
vi.mock('../features/inspiringSmiteService.js', () => ({ triggerInspiringSmite: vi.fn(async () => {}) }))
vi.mock('../features/primalCompanionSpellShareService.js', () => ({ triggerPrimalCompanionSpellShare: vi.fn(async () => {}) }))
vi.mock('../features/healingWordService.js', () => ({ triggerHealingWord: vi.fn(async () => {}) }))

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
  triggerPostCastAllyHeals: vi.fn(async () => {}),
}))

/* ------------------------------------------------------------------ */
/*  Real module refs (mocked above by hoisting)                        */
/* ------------------------------------------------------------------ */

import * as runtime from '../../../hooks/runtime/useRuntimeState.js'
import * as automation from '../../automation/index.js'
import * as ts from './spellCastService/execution/triggerSpells.js' // REAL routing unit
import { SERVICE_HANDLED_SPELLS } from './spellCastService/execution/triggerSpells.js'
import {
  triggerSeeInvisibility,
} from '../features/seeInvisibilityService.js'
import { triggerFleshToStone } from '../features/fleshToStoneService.js'
import { triggerHoldMonster } from '../features/holdMonsterService.js'
import { triggerBanishment } from '../features/banishmentService.js'
import { triggerMaze } from '../features/mazeService.js'
import { triggerPowerWordStun } from '../features/powerWordStunService.js'
import { triggerSlow } from '../features/slowService.js'
import { triggerBaneSpell } from '../features/baneService.js'
import { triggerBlessSpell } from '../features/blessService.js'
import { triggerBeaconOfHope } from '../features/beaconOfHopeService.js'
import { triggerSuggestion } from '../features/suggestionService.js'
import { triggerOttoDance } from '../features/ottoDanceService.js'
import { triggerResilientSphere } from '../features/resilientSphereService.js'
import { triggerBlur } from '../features/blurService.js'
import { triggerExpeditiousRetreat } from '../features/expeditiousRetreatService.js'
import { triggerFriends } from '../features/friendsService.js'
import { triggerCrownOfMadness } from '../features/crownOfMadnessService.js'
import { triggerAnimalFriendship } from '../features/animalFriendshipService.js'
import { triggerDominateBeast } from '../features/dominateBeastService.js'
import { triggerDominateMonster } from '../features/dominateMonsterService.js'
import { triggerDominatePerson } from '../features/dominatePersonService.js'

/* ------------------------------------------------------------------ */
/*  Test-data factories — REAL disk bytes only (#1362 ban on           */
/*  fabricated spell shapes).                                          */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign' // lockdown: never 'testCampaign'
const MAP = 'testMap'
const CASTER = 'TestWizard'
const SAVE_DC = 17 // spellAbilities.saveDc via computeSpellStats

function diskRow(ruleset, name) {
  const all = ruleset === '2024' ? spells2024 : spells5e
  const row = all.find((s) => s.name === name)
  return row ? cloneDeep(row) : null
}

function makePlayerStats(ruleset) {
  return {
    name: CASTER,
    rules: ruleset,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: SAVE_DC, modifier: 5 },
    automation: { passives: [] },
    hitPoints: 100,
  }
}

// Exact hub-generic-automation hijack predicate (handleGenericAutomation
// gate) — used ONLY to strip unprotected disk automation so the span arm
// is honestly reached in fixtures; production routing of those names is
// owned by the earlyReturns-generic census, never pinned here.
function wouldGenericHijack(envelope) {
  return !!(envelope.automation?.type) &&
    !(envelope.automation?.effects?.fail) &&
    !(envelope.automation?.effects?.success) &&
    !SERVICE_HANDLED_SPELLS.has((envelope.name || '').toLowerCase())
}

function envelopeFor(ruleset, name) {
  const row = diskRow(ruleset, name)
  if (!row) throw new Error(`disk row missing: ${ruleset} ${name}`)
  if (wouldGenericHijack(row)) delete row.automation
  return row
}

/* ------------------------------------------------------------------ */
/*  Roster table — the service-routed span arms of runNoDamagePath,    */
/*  ordered exactly as the chain evaluates them. shape: 'raw' forwards */
/*  the CLA-219-stamped metaCtx untouched; 'saveDc' injects            */
/*  spellSaveDc; 'target' additionally injects targetName from         */
/*  getTargetInfo. consume: swallow = service return DISCARDED (cast   */
/*  resolves undefined); forward = truthy return wrapped as            */
/*  automationPopup. 'builtin' = triggerSpells builds the modal itself */
/*  (command has no service). duel = checkCompelledDuelAttackExpiry   */
/*  side-route inside the handler.                                     */
/* ------------------------------------------------------------------ */

const ROSTER = [
  { spell: 'See Invisibility', ruleset: '5e', trigger: triggerSeeInvisibility, shape: 'raw', consume: 'swallow' },
  { spell: 'Flesh to Stone', ruleset: '5e', trigger: triggerFleshToStone, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Hold Monster', ruleset: '5e', trigger: triggerHoldMonster, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Hold Person', ruleset: '5e', trigger: triggerHoldMonster, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Banishment', ruleset: '5e', trigger: triggerBanishment, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Maze', ruleset: '5e', trigger: triggerMaze, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Power Word Stun', ruleset: '5e', trigger: triggerPowerWordStun, shape: 'saveDc', consume: 'forward' },
  { spell: 'Slow', ruleset: '5e', trigger: triggerSlow, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Bane', ruleset: '5e', trigger: triggerBaneSpell, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Bless', ruleset: '5e', trigger: triggerBlessSpell, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Beacon of Hope', ruleset: '5e', trigger: triggerBeaconOfHope, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Suggestion', ruleset: '5e', trigger: triggerSuggestion, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Command', ruleset: '5e', trigger: null, shape: 'saveDc', consume: 'builtin' },
  { spell: "Otto's Irresistible Dance", ruleset: '2024', trigger: triggerOttoDance, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Resilient Sphere', ruleset: '5e', trigger: triggerResilientSphere, shape: 'saveDc', consume: 'swallow' },
  { spell: 'Blur', ruleset: '5e', trigger: triggerBlur, shape: 'raw', consume: 'swallow' },
  { spell: 'Expeditious Retreat', ruleset: '5e', trigger: triggerExpeditiousRetreat, shape: 'raw', consume: 'swallow' },
  { spell: 'Friends', ruleset: '5e', trigger: triggerFriends, shape: 'target', consume: 'forward' },
  { spell: 'Crown of Madness', ruleset: '2024', trigger: triggerCrownOfMadness, shape: 'target', consume: 'forward' },
  // #1271 falsifier: the #1264-authored 5e row (REAL 5e disk bytes) routes through
  // the SAME span arm with the SAME contract; the 2024 row above is the control.
  { spell: 'Crown of Madness', ruleset: '5e', trigger: triggerCrownOfMadness, shape: 'target', consume: 'forward' },
  { spell: 'Animal Friendship', ruleset: '5e', trigger: triggerAnimalFriendship, shape: 'saveDc', consume: 'forward' },
  { spell: 'Dominate Beast', ruleset: '5e', trigger: triggerDominateBeast, shape: 'target', consume: 'forward' },
  { spell: 'Dominate Monster', ruleset: '5e', trigger: triggerDominateMonster, shape: 'target', consume: 'forward', duel: true },
  { spell: 'Dominate Person', ruleset: '5e', trigger: triggerDominatePerson, shape: 'target', consume: 'forward', duel: true },
]

const SPAN_TRIGGERS = [...new Set(ROSTER.map((r) => r.trigger).filter(Boolean))]

function expectedMetaCtx(row, callerMetaCtx) {
  const stamped = { ...callerMetaCtx, metamagicHeighten: false } // CLA-219 hub stamp
  if (row.shape === 'raw') return stamped
  if (row.shape === 'saveDc') return { ...stamped, spellSaveDc: SAVE_DC }
  return { ...stamped, spellSaveDc: SAVE_DC, targetName: 'Target' }
}

function castRow(row) {
  const envelope = envelopeFor(row.ruleset, row.spell)
  const playerStats = makePlayerStats(row.ruleset)
  const callerMetaCtx = { slotLevel: envelope.level }
  const services = {
    playerStats,
    getTargetInfo: async () => ({ name: 'Target' }),
    campaignName: CAMPAIGN,
    mapName: MAP,
    // rollAttack/rollDamage/attackerPos/targetPos/characters intentionally
    // omitted: every span row terminates in the no-damage chain. A
    // routing regression that spills onto the damage lane now fails LOUD
    // (TypeError) instead of silently consuming fabricated dice mocks.
  }
  return { envelope, playerStats, callerMetaCtx, services }
}

/* ------------------------------------------------------------------ */
/*  Suite                                                             */
/* ------------------------------------------------------------------ */

describe('executeSpellCast - no-formula services lane (no-damage chain swallow/forward rows, see invisibility -> dominate person)', () => {
  let fetchStub

  beforeEach(() => {
    vi.clearAllMocks() // clears calls/results but NOT implementations — re-anchor
    // every sentinel-capable mock to real Promise undefined here so no
    // mockResolvedValue from a previous test can leak into this one.
    runtime.getRuntimeValue.mockImplementation(() => [])
    for (const t of SPAN_TRIGGERS) t.mockResolvedValue(undefined)
    // URL-aware fetch stub: lookupFullSpell always fetches the ruleset
    // list for non-AoE envelopes; serve REAL disk bytes, reject anything
    // else so stray jsdom network noise is impossible.
    fetchStub = vi.fn(async (url) => {
      if (url === '/data/spells.json') return { ok: true, json: async () => spells5e }
      if (url === '/data/2024/spells.json') return { ok: true, json: async () => spells2024 }
      return Promise.reject(new Error(`unexpected fetch in noformula-services lane: ${url}`))
    })
    vi.stubGlobal('fetch', fetchStub)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // ------------------------------------------------------------------
  // Per-row routing: exact trigger args + consume/discard contract.
  // ------------------------------------------------------------------
  describe('span rows (service-routed arms of runNoDamagePath)', () => {
    for (const row of ROSTER) {
      it(`${row.spell} [${row.ruleset}] routes through its span arm and the hub ${row.consume === 'swallow' ? 'swallows (service return discarded)' : 'forwards'} the trigger return`, async () => {
        const { envelope, playerStats, callerMetaCtx, services } = castRow(row)
        const before = cloneDeep(envelope)
        const metaCtx = expectedMetaCtx(row, callerMetaCtx)

        // Sentinel popup from the service makes consume-vs-discard observable:
        // swallow rows must DROP it, forward rows wrap it.
        const sentinel = { type: 'popup', payload: { type: 'automation_info', name: row.spell, description: 'service-owned' } }
        if (row.trigger) row.trigger.mockResolvedValue(sentinel)

        const res = await executeSpellCast(envelope, callerMetaCtx, services)

        if (row.trigger) {
          expect(row.trigger).toHaveBeenCalledTimes(1)
          expect(row.trigger).toHaveBeenCalledWith(envelope, metaCtx, playerStats, CAMPAIGN, MAP)
          expect(row.trigger.mock.calls[0][2]).toBe(playerStats) // identity passthrough
          expect(row.trigger.mock.calls[0][1]).not.toBe(callerMetaCtx) // fresh stamped object
        } else {
          // Command: no service; handleCommand builds the modal itself.
          // #1002: the payload metaCtx now ALSO carries the hub's characters
          // transport key (handleCommand spread, handleStinkingCloud :371 idiom) —
          // this lane's services omit a roster (castRow above) → the key is
          // present with undefined; the roster BY REFERENCE face is pinned in
          // triggerSpells.transport.test.js (wrapper leg) + commandService.test.js
          // (service leg) + earlyReturns-noDamage.test.js (hub leg).
          expect(res).toStrictEqual({
            automationPopup: {
              type: 'modal',
              modalName: 'commandChoice',
              payload: { spell: envelope, metaCtx: { ...metaCtx, characters: undefined }, targetName: 'Target', playerStats, campaignName: CAMPAIGN, mapName: MAP },
            },
          })
        }

        // Consume/discard contract: swallow = undefined exactly (silent-null
        // face); forward = automationPopup wrapper around the sentinel.
        if (row.consume === 'swallow') {
          expect(res).toBeUndefined()
        } else if (row.consume === 'forward') {
          expect(res).toStrictEqual({ automationPopup: sentinel })
        }

        // Duel side-route ordering: expiry fires exactly once, before the
        // trigger service.
        if (row.duel) {
          expect(automation.checkCompelledDuelAttackExpiry).toHaveBeenCalledTimes(1)
          expect(automation.checkCompelledDuelAttackExpiry).toHaveBeenCalledWith(CASTER, 'Target', CAMPAIGN)
          const expiryAt = automation.checkCompelledDuelAttackExpiry.mock.invocationCallOrder[0]
          const triggerAt = row.trigger.mock.invocationCallOrder[0]
          expect(expiryAt).toBeLessThan(triggerAt)
        } else {
          expect(automation.checkCompelledDuelAttackExpiry).not.toHaveBeenCalled()
        }

        // Cross-row bleed kill matrix: no other span service fires, and the
        // generic-automation hijack lane never runs for span names.
        expect(automation.executeHandler).not.toHaveBeenCalled()
        for (const other of SPAN_TRIGGERS) {
          if (other !== row.trigger) expect(other).not.toHaveBeenCalled()
        }

        // Input purity: envelope and caller metaCtx byte-identical after.
        expect(envelope).toStrictEqual(before)
        expect(callerMetaCtx).toStrictEqual({ slotLevel: envelope.level })
      })
    }
  })

  // ------------------------------------------------------------------
  // Routing divergence: span gates toLowerCase() the name while the
  // disk lookup is EXACT-case — a case-variant cast or a name ABSENT
  // from the ruleset disk still routes by name; the lookup miss is
  // logged loudly (exact log bytes owned by earlyReturns-modal's Calm
  // Emotions pin) and is never fatal.
  // ------------------------------------------------------------------
  it.each([
    {
      label: "'HOLD MONSTER' case variant routes while the exact-case lookup misses",
      disk: ['5e', 'Hold Monster'],
      castName: 'HOLD MONSTER',
      service: triggerHoldMonster,
      sentinel: null, // swallow row: the cast resolves undefined
    },
    {
      // #1271 migration: CoM no longer exemplifies this face — #1264 authored
      // the 5e row, so a 5e cast's lookup HITS and the old CoM case went RED
      // (zero lookup-miss errors). "Otto's Irresistible Dance" is the ONLY
      // span-arm name ABSENT from the 5e disk by exact name (the 5e row is
      // 'Irresistible Dance' — the #1266 F5(d) name divergence), so it carries
      // the lookup-miss scenario. Swallow row (ROSTER): the cast resolves undefined.
      label: "\"Otto's Irresistible Dance\" (2024 name) is ABSENT from the 5e disk by exact name yet still routes by name",
      disk: ['2024', "Otto's Irresistible Dance"],
      castName: "Otto's Irresistible Dance",
      service: triggerOttoDance,
      sentinel: null, // swallow row: the cast resolves undefined
    },
  ])('$label', async ({ disk, castName, service, sentinel }) => {
    const errSpy = vi.spyOn(console, 'error')
    const envelope = envelopeFor(...disk)
    envelope.name = castName
    const playerStats = makePlayerStats('5e') // 5e rules -> the 5e disk fetch
    if (sentinel) service.mockResolvedValue(sentinel)

    const res = await executeSpellCast(envelope, { slotLevel: envelope.level }, {
      playerStats, getTargetInfo: async () => ({ name: 'Target' }), campaignName: CAMPAIGN, mapName: MAP,
    })

    // Routing succeeded by name despite the disk miss; the lane law holds.
    expect(service).toHaveBeenCalledTimes(1)
    if (sentinel) expect(res).toStrictEqual({ automationPopup: sentinel })
    else expect(res).toBeUndefined()
    // Same-hop evidence: the lookup missed, loudly — exactly one error,
    // naming the cast (full byte pin owned by earlyReturns-modal).
    expect(errSpy).toHaveBeenCalledTimes(1)
    expect(errSpy.mock.calls[0][1]).toBe(castName)
  })

  // ------------------------------------------------------------------
  // Falsy-name guards on the REAL triggerSpells handlers: every span
  // handler gates on `spell.name &&` — falsy names produce exactly
  // { handled: false } with zero service calls (no TypeError deref).
  // ------------------------------------------------------------------
  it('falsy spell.name leaves every span guard unhandled with zero service calls', async () => {
    const positional = (spell, metaCtx) => [spell, metaCtx, makePlayerStats('5e'), CAMPAIGN, MAP]
    const obj = (spell, metaCtx) => [{ spell, metaCtx, spellSaveDc: SAVE_DC, playerStats: makePlayerStats('5e'), campaignName: CAMPAIGN, mapName: MAP }]
    const guards = [
      [ts.handleSeeInvisibility, positional], [ts.handleFleshToStone, obj],
      [ts.handleHoldMonster, obj], [ts.handleBanishment, obj], [ts.handleMaze, obj],
      [ts.handlePowerWordStun, obj], [ts.handleSlow, obj], [ts.handleBane, obj],
      [ts.handleBless, obj], [ts.handleBeaconOfHope, obj], [ts.handleSuggestion, obj],
      [ts.handleCommand, obj], [ts.handleOttoDance, obj], [ts.handleResilientSphere, obj],
      [ts.handleBlur, positional], [ts.handleExpeditiousRetreat, positional],
      [ts.handleFriends, obj], [ts.handleCrownOfMadness, obj],
      [ts.handleAnimalFriendship, obj], [ts.handleDominateBeast, obj],
      [ts.handleDominateMonster, obj], [ts.handleDominatePerson, obj],
    ]
    for (const [fn, shape] of guards) {
      for (const bad of [{}, { name: null }]) {
        const out = await fn(...shape(bad, { slotLevel: 3, metamagicHeighten: false }))
        expect(out).toStrictEqual({ handled: false })
      }
    }
    for (const t of SPAN_TRIGGERS) expect(t).not.toHaveBeenCalled()
  })

  // ------------------------------------------------------------------
  // Caller contract at the boundary: logGenericSpellCast awaits
  // getTargetInfo() WITHOUT a guard — the TypeError must surface
  // untouched (never swallowed, never logged, never routed).
  // ------------------------------------------------------------------
  it('omitting services.getTargetInfo crashes with an untouched TypeError before any span routing', async () => {
    const errSpy = vi.spyOn(console, 'error')
    const envelope = envelopeFor('5e', 'See Invisibility')
    const playerStats = makePlayerStats('5e')
    await expect(executeSpellCast(envelope, { slotLevel: 2 }, {
      playerStats, campaignName: CAMPAIGN, mapName: MAP, // no getTargetInfo
    })).rejects.toThrow(TypeError)
    expect(triggerSeeInvisibility).not.toHaveBeenCalled()
    expect(automation.executeHandler).not.toHaveBeenCalled()
    expect(errSpy).not.toHaveBeenCalled() // crash passes through, not logged/swallowed
  })
})