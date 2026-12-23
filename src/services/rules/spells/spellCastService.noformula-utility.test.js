// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import { executeSpellCast } from './spellCastService.js'
import spells5e from '../../../../public/data/spells.json'
import spells2024 from '../../../../public/data/2024/spells.json'

/* ------------------------------------------------------------------ */
/*  NO-FORMULA UTILITY LANE — the remainder roster of the no-damage  */
/*  chain (#1457 three-roster split). .noformula-services (:17/:67/   */
/*  :91-92) and .noformula-modals (:32-34) delegate the               */
/*  heroism/longstrider/resistance routing, the heal-rider face and   */
/*  this remainder roster HERE.                                      */
/*                                                                    */
/*  Span citations (:306-:360 era) are HISTORICAL #1457/#1458 hub     */
/*  line numbers — the chain has since moved (runNoDamagePath now    */
/*  lives at index.js ~:335-483); the spell NAMES are the stable     */
/*  identity. Row roster (ROWS below): the ray/compelled-duel/globe/ */
/*  forcecage/stinking-cloud/sleet-storm/faerie-fire/tasha/imprison- */
/*  ment/holy-aura service spans, remove-curse with its inline dispel */
/*  fallback, the executeHandler-routed heroism/longstrider/spare-the- */
/*  dying/enhance-ability rows, and the standalone dispel-magic       */
/*  fallback (S3). The protection-from-energy/poison execute rows were */
/*  DELETED with their dead-twin legs (fixpass#1278, #1273 F6 family) — */
/*  their disk fates stay audited in S1/S2 via AUDIT_NAMES.            */
/*                                                                    */
/*  HEAL FOLD (#1458): the mass-heal trigger rows and Healing Word    */
/*  are owned by .heal (#1455). This lane keeps the CONSUMED pin:     */
/*  every handled utility row runs the post-cast rider pair + surge   */
/*  exactly once (runPostCastTriggersMerged), and the fire-and-forget  */
/*  healing-word rider fires on the unhandled fallthrough (dispel      */
/*  lane, S3/S4). The folded heal names stay disk-audited in S1/S2.   */
/*                                                                    */
/*  DISK HONESTY (#1365): every fixture is a REAL disk clone. Rows    */
/*  whose disk bytes carry unprotected automation.type are consumed    */
/*  EARLIER by handleGenericAutomation — those fixtures strip the      */
/*  automation key (the documented discriminator; lightweight :163    */
/*  free-cast payloads legitimately arrive automation-free) and the    */
/*  S2 census pins the hijack verdict for EVERY strip name, both      */
/*  rulesets. PROTECTED names (SERVICE_HANDLED_SPELLS: ray, tasha)    */
/*  import REAL and never strip; the membership census itself is       */
/*  owned by triggerSpells.test.js (:261/:287). The generic lane's    */
/*  arity-5 tuple and three-state wrap are owned by triggerSpells.    */
/*  test.js (:156/:183) + index.generic-metaCtx.test.js (:299) — S2   */
/*  pins only THIS lane's dead-twin verdict, never the tuple.         */
/*                                                                    */
/*  CONSUME-VS-DISCARD per row: swallow rows resolve EXACTLY          */
/*  undefined (silent-null #1441); forward rows wrap {automationPopup} */
/*  (fix#358 retired the last unwrapped 'raw' face). The case-gate    */
/*  quirk (span gates lowercase the name while lookupFullSpell is     */
/*  exact-case and console.errors a miss) is owned by                 */
/*  .noformula-services (:589 'HOLD MONSTER') — not re-pinned here.   */
/*                                                                    */
/*  Coverage map: per-row routing table (exact tuples, arity vs real  */
/*  call sites, consume-vs-discard sentinel, riders-once, fetch-bytes, */
/*  input purity, cross-route bleed) · S1 disk-classification drift    */
/*  sentinel · S2 RAW-disk dead-twin census (fix#121(a)/(b) rider     */
/*  merge/defer face) · S3 dispel-magic consuming fallback (exact      */
/*  'spell-result' event + ordered logs) · S4 null-target backstop     */
/*  (the guarded twin of the services lane's golden unguarded deref)   */
/*  · S5 forwarded-payload-over-surge precedence (the swallow-side    */
/*  surge win is owned by execution-post-cast-lanes.cla389 :336).     */
/*                                                                    */
/*  NO-CLOCK: nothing on this hop resolves/expires on wall time;       */
/*  Date.now() lives only inside mocked addEntry payloads. Campaign    */
/*  lockdown: 'test-campaign' only. fetch is URL-aware: real disk      */
/*  tables served, unknown URLs reject. logService mocked (no /api     */
/*  noise). Mock-realness: triggerSpells + helpers + blockChecks run   */
/*  REAL (the routing unit); mocked units are complete factories on    */
/*  the live import graph only.                                        */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — live import graph only, complete factories (#1440).         */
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

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => (formula ? { total: 10, rolls: [10], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null)),
  applyHealingRerollOnes: vi.fn((rolls) => ({ displayRolls: rolls, originalRolls: rolls })),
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
  triggerFriends: vi.fn(async () => {}),
}))

// Feature services reachable through the REAL triggerSpells import graph —
// inert no-op isolation; this lane pins the call tuples, internals live in
// features/ lanes.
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
vi.mock('../features/removeCurseService.js', () => ({ triggerRemoveCurse: vi.fn(async () => {}) }))
// Mass-heal trigger services: folded out of this lane's ROUTER roster per
// #1458 ("heals were .heal #1455") — mocked only because REAL triggerSpells
// imports them (live graph); the S1/S2 disk audits pin their disk rows.
vi.mock('../features/massCureWoundsService.js', () => ({ triggerMassCureWounds: vi.fn(async () => {}) }))
vi.mock('../features/massHealingWordService.js', () => ({ triggerMassHealingWord: vi.fn(async () => {}) }))
vi.mock('../features/prayerOfHealingService.js', () => ({ triggerPrayerOfHealing: vi.fn(async () => {}) }))
vi.mock('../features/falseLifeService.js', () => ({ triggerFalseLife: vi.fn(async () => {}) }))
vi.mock('../features/healingWordService.js', () => ({ triggerHealingWord: vi.fn(async () => {}) }))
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

// Post-cast riders (every handled utility row reaches these via
// runPostCastTriggersMerged index.js:720/:771 — the "healing riders" face).
vi.mock('./postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(async () => {}),
  triggerPostCastAllyHeals: vi.fn(async () => null),
}))

vi.mock('./postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(async () => null),
  triggerSpellThief: vi.fn(async () => null),
  triggerBewitchingMagic: vi.fn(async () => null),
  triggerSculptSpells: vi.fn(async () => null),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('../features/wildMagicSurgeService.js', () => ({ triggerWildMagicSurge: vi.fn(async () => undefined) }))
vi.mock('../features/smiteOfProtectionService.js', () => ({ triggerSmiteOfProtection: vi.fn(async () => {}) }))
vi.mock('../features/inspiringSmiteService.js', () => ({ triggerInspiringSmite: vi.fn(async () => {}) }))
vi.mock('../features/primalCompanionSpellShareService.js', () => ({ triggerPrimalCompanionSpellShare: vi.fn(async () => {}) }))

/* ------------------------------------------------------------------ */
/*  Real module refs                                                   */
/* ------------------------------------------------------------------ */

import * as runtime from '../../../hooks/runtime/useRuntimeState.js'
import * as automation from '../../automation/index.js'
import * as dice from '../../dice/diceRoller.js'
import * as log from '../../ui/logService.js'
import * as wms from '../features/wildMagicSurgeService.js'
import * as healRider from './postCastHealService.js'
import { SERVICE_HANDLED_SPELLS } from './spellCastService/execution/triggerSpells.js'
import {
  triggerRayOfEnfeeblement,
} from '../features/rayOfEnfeeblementService.js'
import { triggerCompelledDuel } from '../features/compelledDuelService.js'
import { triggerGlobeOfInvulnerability } from '../features/globeOfInvulnerabilityService.js'
import { triggerForcecage } from '../features/forcecageService.js'
import { triggerStinkingCloud } from '../features/stinkingCloudService.js'
import { triggerSleetStorm } from '../features/sleetStormService.js'
import { triggerFaerieFire } from '../features/faerieFireService.js'
import { triggerTashasHideousLaughter } from '../features/tashasHideousLaughterService.js'
import { triggerImprisonment } from '../features/imprisonmentService.js'
import { triggerHolyAura } from '../features/holyAuraService.js'
import { triggerRemoveCurse } from '../features/removeCurseService.js'

/* ------------------------------------------------------------------ */
/*  Constants + disk-faithful factories                                */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign' // lockdown #1456/57/58 — never 'testCampaign'
const MAP = 'testMap'
const CASTER = 'TestWizard'
const SAVE_DC = 17 // computeSpellStats reads spellAbilities.saveDc (index.js:199)

function diskRow(ruleset, name) {
  const all = ruleset === '2024' ? spells2024 : spells5e
  const row = all.find((s) => s.name === name)
  return row ? cloneDeep(row) : null
}

function makePlayerStats(ruleset) {
  return {
    name: CASTER,
    rules: ruleset,
    level: 5,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: SAVE_DC, modifier: 5 },
    automation: { passives: [] },
    hitPoints: 100,
  }
}

// Hub hijack predicate, verbatim mirror of triggerSpells.js:455 — used ONLY
// to decide honest stripping and the census, never to fabricate envelopes.
function wouldGenericHijack(envelope) {
  return !!(envelope.automation?.type) &&
    !(envelope.automation?.effects?.fail) &&
    !(envelope.automation?.effects?.success) &&
    !SERVICE_HANDLED_SPELLS.has((envelope.name || '').toLowerCase())
}

// Disk-byte classification shared by fixtures, audit and census (no dup).
function classify(ruleset, name) {
  const row = diskRow(ruleset, name)
  if (!row) return 'absent'
  if (row.automation?.type && (row.automation?.effects?.fail || row.automation?.effects?.success)) return 'guarded'
  if (wouldGenericHijack(row)) return SERVICE_HANDLED_SPELLS.has(name.toLowerCase()) ? 'protected' : 'strip'
  return 'clean'
}

function envelopeFor(ruleset, name) {
  const row = diskRow(ruleset, name)
  if (!row) throw new Error(`disk row missing: ${ruleset} ${name}`)
  if (wouldGenericHijack(row)) delete row.automation // documented discriminator — RAW counterpart pinned in S2 census
  return row
}

// lookupFullSpell needsLookup mirror, verbatim index.js:172.
function expectedFetchFor(ruleset, envelope) {
  const needsLookup = !envelope.area_of_effect || (envelope.automation?.type && !envelope.automation?.effects)
  return needsLookup ? [ruleset === '2024' ? '/data/2024/spells.json' : '/data/spells.json'] : []
}

function stamped(callerMetaCtx) {
  return { ...callerMetaCtx, metamagicHeighten: false } // CLA-219, index.js:680
}

/* ------------------------------------------------------------------ */
/*  Roster — the remainder spans of the no-damage chain, chain order. */
/*  shape: raw | saveDc | target (per triggerSpells.js wrappers).     */
/*  consume: swallow (discard, silent-null #1441) | forward           */
/*  ({ automationPopup } wrap). The retired 'raw' unwrapped face died */
/*  with fix#358 (tasha host wrap + remove-curse hub forward).        */
/*  route: service (feature trigger) | execute (executeHandler).      */
/*  arity: REAL executeHandler call-site arity (triggerSpells.js).   */
/* ------------------------------------------------------------------ */

const ROWS = [
  { spell: 'Ray of Enfeeblement', span: ':306', rulesets: ['5e', '2024'], route: 'service', trigger: triggerRayOfEnfeeblement, shape: 'target', consume: 'swallow', duel: true },
  { spell: 'Compelled Duel', span: ':307', rulesets: ['5e', '2024'], route: 'service', trigger: triggerCompelledDuel, shape: 'target', consume: 'forward' },
  { spell: 'Globe of Invulnerability', span: ':308', rulesets: ['5e', '2024'], route: 'service', trigger: triggerGlobeOfInvulnerability, shape: 'raw', consume: 'forward' },
  { spell: 'Forcecage', span: ':309', rulesets: ['5e', '2024'], route: 'service', trigger: triggerForcecage, shape: 'raw', consume: 'forward' },
  { spell: 'Stinking Cloud', span: ':311', rulesets: ['5e', '2024'], route: 'service', trigger: triggerStinkingCloud, shape: 'saveDc', consume: 'swallow', chars: true }, // cast-immunity gate: characters roster carried INSIDE metaCtx (charmPerson transport precedent)
  { spell: 'Sleet Storm', span: ':312', rulesets: ['5e', '2024'], route: 'service', trigger: triggerSleetStorm, shape: 'saveDc', consume: 'swallow', chars: true }, // cast-immunity gate: characters roster carried INSIDE metaCtx (handleStinkingCloud transport precedent — #34(iii) service-lane threading feeds sleetStormHandler.handle's 5th arg)
  { spell: 'Faerie Fire', span: ':313', rulesets: ['5e', '2024'], route: 'service', trigger: triggerFaerieFire, shape: 'saveDc', consume: 'forward' },
  { spell: "Tasha's Hideous Laughter", span: ':314', rulesets: ['5e', '2024'], route: 'service', trigger: triggerTashasHideousLaughter, shape: 'saveDc', consume: 'forward', chars: true }, // fix#358: raw-forward quirk retired — host wraps { automationPopup } per faerie template; 5e row migrated to the canonical name (5e spell-data completeness pass), both rulesets route; #35: characters roster carried INSIDE metaCtx into the service for the modal's inline ruling-5.7 condition-immunity gate (Stinking Cloud transport precedent)
  { spell: 'Imprisonment', span: ':315', rulesets: ['5e', '2024'], route: 'service', trigger: triggerImprisonment, shape: 'saveDc', consume: 'forward' },
  { spell: 'Heroism', span: ':316', rulesets: ['5e', '2024'], route: 'execute', arity: 5, action: (e) => ({ name: 'Heroism', spell: e, automation: { type: 'heroism' } }), consume: 'forward' },
  { spell: 'Holy Aura', span: ':317', rulesets: ['5e', '2024'], route: 'service', trigger: triggerHolyAura, shape: 'raw', consume: 'swallow' },
  { spell: 'Longstrider', span: ':318', rulesets: ['5e', '2024'], route: 'execute', arity: 4, action: (e) => ({ name: 'Longstrider', spell: e, automation: { type: 'longstrider' } }), consume: 'forward' },
  { spell: 'Spare the Dying', span: ':319', rulesets: ['5e', '2024'], route: 'execute', arity: 5, action: (e) => ({ name: 'Spare the Dying', spell: e, automation: { type: 'spare_the_dying' } }), consume: 'forward' },
  { spell: 'Enhance Ability', span: ':320', rulesets: ['5e', '2024'], route: 'execute', arity: 5, action: (e, m) => ({ name: e.name, spell: e, automation: { type: 'enhance_ability' }, metaCtx: m }), consume: 'forward' }, // Class A #1115 (S43 X3): the synth's fabricated `range: 'Touch'` tail is DELETED (guarded absence) — BOTH legs ride the BARE synth (the 5e row carries no automation; envelopeFor strips the 2024 row's automation via wouldGenericHijack, so the synth fires on both)
  { spell: 'Remove Curse', span: ':351', rulesets: ['5e', '2024'], route: 'service', trigger: triggerRemoveCurse, shape: 'raw', consume: 'forward', dispelGate: true }, // fix#358: #1404 :447 DOUBLE-DISCARD completed — host wraps (fix#353), hub now forwards value
]

const SPAN_TRIGGERS = [...new Set(ROWS.filter((r) => r.route === 'service').map((r) => r.trigger))]

// Every name owned or folded by this lane, for the disk audits (#1365 both
// rulesets, programmatic).
const AUDIT_NAMES = [
  ...ROWS.map((r) => r.spell),
  // folded heal names (#1458 → .heal #1455 / producers #1384/#1385/#1393/
  // #1371/#1452): audited here so their disk fate stays visible even
  // though their routing rows are folded out:
  'Mass Cure Wounds', 'Mass Healing Word', 'Prayer of Healing', 'False Life', 'Healing Word',
  // disk-honesty extras consumed by the S2 census:
  'Dispel Magic',
  // #1273 (S235 Class E): the Resistance ROUTING row was DELETED — the
  // name-chain leg was a dead twin (every production Resistance shape
  // carries automation, consumed EARLIER by handleGenericAutomation). The
  // disk row's fate stays audited here (strip-class, RAW-hijacked) exactly
  // like the folded heal names above:
  'Resistance',
  // #1278 (S250 Class C, #1273 F6 family): the Protection From Energy /
  // Protection from Poison ROUTING rows were DELETED with their legs —
  // identical dead twins (all four disk rows, both Protections × both
  // rulesets, carry automation.type with no effects and are consumed
  // EARLIER by handleGenericAutomation; the buffs never reach the
  // lightweight producer). The disk rows' fates stay audited here exactly
  // like Resistance above (5e PFE classifies 'absent' — the 5e disk name
  // is byte-exact "Protection From Energy", capital F):
  'Protection from Energy', 'Protection from Poison',
]

let dispelEvents
let dispelListener
let fetchCalls

function makeServices(overrides = {}) {
  return {
    playerStats: makePlayerStats('5e'),
    getTargetInfo: async () => ({ name: 'Target' }),
    campaignName: CAMPAIGN,
    mapName: MAP,
    characters: [],
    ...overrides,
    // rollAttack/rollDamage/attackerPos/targetPos intentionally absent:
    // every utility row must terminate in the no-damage chain or the
    // dispel fallback; a regression onto the damage lane fails LOUD.
  }
}

/* ------------------------------------------------------------------ */
/*  Suite                                                             */
/* ------------------------------------------------------------------ */

describe('executeSpellCast - noformula utility lane: no-damage-chain remainder spans index.js:306-360 (executeHandler-routed heroism/longstrider/spare-the-dying/enhance-ability; ray/globe/forcecage/stinking/sleet/faerie/tasha/imprisonment/holy-aura spans; remove-curse + dispel-magic fallbacks)', () => {
  let errSpy

  beforeEach(() => {
    vi.clearAllMocks() // calls/results only — implementations persist
    runtime.getRuntimeValue.mockImplementation(() => [])
    for (const t of SPAN_TRIGGERS) t.mockResolvedValue(undefined)
    wms.triggerWildMagicSurge.mockResolvedValue(undefined)
    automation.executeHandler.mockResolvedValue(undefined)
    errSpy = vi.spyOn(console, 'error')
    dispelEvents = []
    dispelListener = (e) => dispelEvents.push(e.detail)
    window.addEventListener('spell-result', dispelListener)
    fetchCalls = []
    // URL-aware fetch stub (#1454-58): real disk bytes only, noise rejects.
    vi.stubGlobal('fetch', vi.fn((url) => {
      fetchCalls.push(url)
      if (url === '/data/spells.json') return Promise.resolve({ ok: true, json: async () => spells5e })
      if (url === '/data/2024/spells.json') return Promise.resolve({ ok: true, json: async () => spells2024 })
      return Promise.reject(new Error(`unexpected fetch in noformula-utility lane: ${url}`))
    }))
  })

  afterEach(() => {
    window.removeEventListener('spell-result', dispelListener)
    vi.unstubAllGlobals()
    errSpy.mockRestore()
  })

  // ------------------------------------------------------------------
  // Per-row routing table — exact tuple, arity, consume-vs-discard
  // sentinel, riders-once (:720 merge), fetch-bytes, purity, bleed.
  // ------------------------------------------------------------------
  describe('remainder span rows (index.js:306-320, :346-359)', () => {
    for (const row of ROWS) {
      const verb = row.consume === 'swallow'
        ? 'swallows the payload (handled:true discards, index.js:75/#1441 silent-null)'
        : 'forwards { automationPopup } (index.js:74)'
      it(`${row.spell} routes ${row.span} via ${row.route === 'execute' ? 'executeHandler' : 'feature service'} and ${verb} [${row.rulesets.join('+')}]`, async () => {
        for (const ruleset of row.rulesets) {
          vi.clearAllMocks()
          dispelEvents = []
          fetchCalls = []
          runtime.getRuntimeValue.mockImplementation(() => [])

          const envelope = envelopeFor(ruleset, row.spell)
          const before = cloneDeep(envelope)
          const playerStats = makePlayerStats(ruleset)
          const services = makeServices({ playerStats })
          const callerMetaCtx = { slotLevel: envelope.level || 0 }
          const stamp = stamped(callerMetaCtx)
          const metaCtx = row.shape === 'raw' ? stamp : row.shape === 'saveDc' ? { ...stamp, spellSaveDc: SAVE_DC } : { ...stamp, spellSaveDc: SAVE_DC, targetName: 'Target' }

          // Sentinel makes consume-vs-discard observable per row (#1458).
          const sentinel = { type: 'popup', payload: { type: 'automation_info', name: row.spell, description: 'utility-row-owned' } }
          if (row.route === 'service') row.trigger.mockResolvedValue(sentinel)
          else automation.executeHandler.mockResolvedValue(sentinel)

          const res = await executeSpellCast(envelope, callerMetaCtx, services)

          if (row.route === 'service') {
            expect(row.trigger).toHaveBeenCalledTimes(1)
            // Stinking Cloud / Sleet Storm / Tasha's Hideous Laughter
            // additionally carry the roster INSIDE metaCtx (charmPerson
            // transport precedent) for the cast-time / modal-inline immunity
            // gates.
            const expectedMetaCtx = row.chars ? { ...metaCtx, characters: services.characters } : metaCtx
            expect(row.trigger).toHaveBeenCalledWith(envelope, expectedMetaCtx, playerStats, CAMPAIGN, MAP)
            expect(row.trigger.mock.calls[0][0]).toBe(envelope) // envelope identity
            expect(row.trigger.mock.calls[0][1]).not.toBe(callerMetaCtx) // fresh CLA-219-stamped ctx
          } else {
            const args = row.arity === 4
              ? [row.action(envelope, stamp), playerStats, CAMPAIGN, MAP]
              : [row.action(envelope, stamp), playerStats, CAMPAIGN, MAP, services.characters]
            expect(automation.executeHandler).toHaveBeenCalledTimes(1)
            expect(automation.executeHandler).toHaveBeenCalledWith(...args)
            expect(automation.executeHandler.mock.calls[0][0].spell).toBe(envelope) // identity
            expect(automation.executeHandler.mock.calls[0][1]).toBe(playerStats)
            expect(automation.executeHandler.mock.calls[0].length).toBe(row.arity) // arity vs REAL
          }

          // Consume contract (#1404/#1441): swallow -> exactly undefined;
          // forward -> wrapped. The retired 'raw' (unwrapped identity) branch
          // died with fix#358 (tasha host guard + hub remove-curse forward).
          if (row.consume === 'swallow') expect(res).toBeUndefined()
          else expect(res).toStrictEqual({ automationPopup: sentinel })

          // Zero console noise on EVERY route (service rows included).
          expect(errSpy).not.toHaveBeenCalled()

          // Duel side-route (triggerSpells.js:318) only on ray; silent on
          // every other row (duel-expiry census, invocationCallOrder form).
          if (row.duel) {
            expect(automation.checkCompelledDuelAttackExpiry).toHaveBeenCalledTimes(1)
            expect(automation.checkCompelledDuelAttackExpiry).toHaveBeenCalledWith(CASTER, 'Target', CAMPAIGN)
            expect(automation.checkCompelledDuelAttackExpiry.mock.invocationCallOrder[0]).toBeLessThan(row.trigger.mock.invocationCallOrder[0])
          } else {
            expect(automation.checkCompelledDuelAttackExpiry).not.toHaveBeenCalled()
          }

          // Cross-route bleed: services never call executeHandler here
          // (auto is stripped/clean — the RAW hijack census is S2);
          // execute rows fire zero span services; no cross-row bleed.
          if (row.route === 'service') expect(automation.executeHandler).not.toHaveBeenCalled()
          for (const other of SPAN_TRIGGERS) {
            if (other !== row.trigger) expect(other).not.toHaveBeenCalled()
          }

          // Healing riders CONSUMED once on every handled utility row
          // (#1457 "healing riders", CLA-389 :720 merge):
          expect(healRider.triggerPostCastSelfHeals).toHaveBeenCalledTimes(1)
          expect(healRider.triggerPostCastSelfHeals).toHaveBeenCalledWith(envelope, { ...stamp, targetNames: ['Target'] }, playerStats, CAMPAIGN, MAP)
          expect(healRider.triggerPostCastAllyHeals).toHaveBeenCalledTimes(1)
          expect(healRider.triggerPostCastAllyHeals).toHaveBeenCalledWith(envelope, stamp, playerStats, CAMPAIGN, MAP)
          expect(wms.triggerWildMagicSurge).toHaveBeenCalledTimes(1)

          // Remove Curse additionally runs the dispel fallback (:353) but
          // the name gate (:267) keeps it silent — zero events (:351 lane).
          if (row.dispelGate) expect(dispelEvents).toStrictEqual([])

          // Fetch honesty: needsLookup computed from the cast bytes (:172).
          expect(fetchCalls).toStrictEqual(expectedFetchFor(ruleset, envelope))

          // Purity: cast inputs byte-identical after.
          expect(envelope).toStrictEqual(before)
          expect(callerMetaCtx).toStrictEqual({ slotLevel: envelope.level || 0 })
        }
      })
    }
  })

  // ------------------------------------------------------------------
  // S1 — disk-byte audit, BOTH rulesets programmatically (#1365).
  // Classification drives fixtures + census; drift flips red.
  // ------------------------------------------------------------------
  it('disk bytes classify every utility + folded-heal name: absent | clean | guarded | protected | strip-required [both rulesets]', () => {
    const expected = {
      '5e': {
        'Ray of Enfeeblement': 'clean', 'Compelled Duel': 'clean', 'Globe of Invulnerability': 'strip',
        Forcecage: 'strip', 'Stinking Cloud': 'clean', 'Sleet Storm': 'clean', 'Faerie Fire': 'clean',
        "Tasha's Hideous Laughter": 'clean', Imprisonment: 'clean', Heroism: 'strip', 'Holy Aura': 'strip',
        Longstrider: 'clean', 'Spare the Dying': 'clean', 'Enhance Ability': 'clean',
        'Protection from Energy': 'absent', 'Protection from Poison': 'strip', 'Remove Curse': 'strip',
        Resistance: 'strip', 'Mass Cure Wounds': 'clean', 'Mass Healing Word': 'strip',
        'Prayer of Healing': 'strip', 'False Life': 'clean', 'Healing Word': 'clean', 'Dispel Magic': 'clean',
      },
      '2024': {
        'Ray of Enfeeblement': 'clean', 'Compelled Duel': 'clean', 'Globe of Invulnerability': 'strip',
        Forcecage: 'strip', 'Stinking Cloud': 'clean', 'Sleet Storm': 'clean', 'Faerie Fire': 'clean',
        "Tasha's Hideous Laughter": 'clean', Imprisonment: 'strip', Heroism: 'strip', 'Holy Aura': 'strip',
        Longstrider: 'clean', 'Spare the Dying': 'strip', 'Enhance Ability': 'strip',
        'Protection from Energy': 'strip', 'Protection from Poison': 'strip', 'Remove Curse': 'strip',
        Resistance: 'strip', 'Mass Cure Wounds': 'strip', 'Mass Healing Word': 'strip',
        'Prayer of Healing': 'strip', 'False Life': 'clean', 'Healing Word': 'clean', 'Dispel Magic': 'clean',
      },
    }
    const actual = { '5e': {}, '2024': {} }
    for (const ruleset of ['5e', '2024']) {
      for (const name of AUDIT_NAMES) actual[ruleset][name] = classify(ruleset, name)
    }
    expect(actual).toStrictEqual(expected)
    // SERVICE_HANDLED_SPELLS membership itself is owned by triggerSpells.test.js
    // (:261/:287 REAL-import census); wouldGenericHijack above imports the same
    // set, so protected names can never drift into a fixture strip silently.
    // Sleet storm 2024 quirk: automation key PRESENT but .type absent ->
    // generic gate (:455) skips it; live span row without any strip:
    expect(diskRow('2024', 'Sleet Storm').automation).toBeTruthy()
    expect(diskRow('2024', 'Sleet Storm').automation.type).toBeUndefined()
  })

  // ------------------------------------------------------------------
  // #56 disk-token pin (owner ruling — data-micros wave-85): the 5e
  // Resistance row's automation type. The 2014 book mechanic is a SAVE
  // BONUS ("the target can roll a d4 and add the number rolled to one
  // saving throw of its choice ... then the spell ends" — web-verified
  // 8+ sources 2026-12-20; matches the row description byte-for-byte),
  // NOT the 2024 damage reduction. The row mirrors B1-3's inline-
  // synthesis token ({ type: 'resistance_save_bonus' } — the
  // useTwoStageHandlers save_bonus lane + the resistance_save_bonus
  // registry key); the 2024 damage_reduction block stays on the 2024
  // row only. The degenerate no-target face (the :710 generic hijack →
  // HANDLER_MAP) dispatches on this token — the pre-fix 2024 shape fired
  // the damage-reduction handler on a 2014 save-bonus spell.
  // ------------------------------------------------------------------
  it('5e Resistance row dispatches the 2014 save-bonus token; the damage-reduction block stays 2024-only (#56)', () => {
    const row5e = diskRow('5e', 'Resistance')
    expect(row5e.automation.type).toBe('resistance_save_bonus')
    expect(row5e.automation.casting_time).toBe('1 action')
    // The 2024 damage-reduction fields must NOT ride the 5e row.
    expect(row5e.automation.reductionExpression).toBeUndefined()
    expect(row5e.automation.trigger).toBeUndefined()
    expect(row5e.automation.damageTypes).toBeUndefined()
    // Contrast: the 2024 row keeps its (book-correct) damage-reduction block.
    const row2024 = diskRow('2024', 'Resistance')
    expect(row2024.automation.type).toBe('damage_reduction')
    expect(row2024.automation.trigger).toBe('damage_taken_of_chosen_resistance_type')
  })

  // ------------------------------------------------------------------
  // S2 — RAW-disk hijack census (dead-twin scan, programmatic). Every
  // 'strip' name is intercepted EARLIER (:710) on raw disk bytes.
  // fix#121(a): the :712 return MERGES the post-cast block — surge +
  // riders run exactly once on consumed casts (fix#121(b): the mass-heal
  // automation types defer the SELF rider to their confirmFn — the
  // MASS_HEAL_CONFIRM_AUTOMATION_TYPES mirror below, index.js:98). Span
  // services stay silent — the span rows are disk-dead twins unless an
  // automation-free payload legitimately arrives.
  // ------------------------------------------------------------------
  it('RAW disk rows for every strip-class name are hijacked EARLIER by handleGenericAutomation (:710), span services stay silent, and the :712 merge runs post-cast riders exactly once (fix#121(a)/(b))', async () => {
    const hijacked = []
    for (const ruleset of ['5e', '2024']) {
      for (const name of AUDIT_NAMES) {
        if (classify(ruleset, name) !== 'strip') continue
        hijacked.push(`${ruleset}:${name}`)
        vi.clearAllMocks()
        runtime.getRuntimeValue.mockImplementation(() => [])
        const envelope = diskRow(ruleset, name) // RAW bytes — unstripped
        const before = cloneDeep(envelope)
        const playerStats = makePlayerStats(ruleset)
        const services = makeServices({ playerStats })
        const callerMetaCtx = { slotLevel: envelope.level || 0 }
        const sentinel = { type: 'popup', payload: { type: 'automation_info', name: `${name}-generic`, description: 'generic lane' } }
        automation.executeHandler.mockResolvedValue(sentinel)

        await executeSpellCast(envelope, callerMetaCtx, services)

        // (The generic arity-5 tuple + three-state wrap are owned by
        // triggerSpells.test.js :156/:183 and index.generic-metaCtx.test.js
        // :299 — S2 pins only THIS lane's dead-twin verdict, not the tuple.)
        expect(automation.executeHandler).toHaveBeenCalledTimes(1)
        // Span service + duel stay unreachable on this lane; fix#121(a):
        // the merged post-cast block DOES run — surge once, ally rider
        // once; the SELF rider is deferred exactly for the massHealUtils
        // automation types whose confirmFn owns it (fix#121(b)).
        for (const t of SPAN_TRIGGERS) expect(t).not.toHaveBeenCalled()
        expect(automation.checkCompelledDuelAttackExpiry).not.toHaveBeenCalled()
        const isMassHealType = ['mass_healing_word', 'prayer_of_healing', 'mass_cure_wounds'].includes(String(envelope.automation?.type || '').toLowerCase())
        expect(healRider.triggerPostCastSelfHeals).toHaveBeenCalledTimes(isMassHealType ? 0 : 1) // 'self' defer on massHealUtils routes
        expect(healRider.triggerPostCastAllyHeals).toHaveBeenCalledTimes(1)
        expect(wms.triggerWildMagicSurge).toHaveBeenCalledTimes(1)
        expect(envelope).toStrictEqual(before)
      }
    }
    // Census must actually cover the dead-twin roster (non-vacuous):
    for (const key of ['5e:Heroism', '2024:Heroism', '5e:Resistance', '2024:Resistance', '5e:Remove Curse', '2024:Mass Healing Word', '2024:Prayer of Healing']) {
      expect(hijacked).toContain(key) // dead twins declared in header; folded-heal disk fate stays visible
    }
    // (No length sentinel here: the S1 expected table above is the canonical
    // disk-drift sentinel for the same strip set — a second count would only
    // double the maintenance surface.)
  })

  // ------------------------------------------------------------------
  // S3 — Dispel Magic fallback: the CONSUMING face — consumed through
  // the real helpers.js ability check via the window 'spell-result'
  // side-channel (vs the popup-discard remove-curse face pinned
  // per-row above). The case-gate quirk (lowercased gate vs exact-case
  // lookup console.error) is owned by .noformula-services (:589 'HOLD
  // MONSTER', same hop).
  // ------------------------------------------------------------------
  it('Dispel Magic routes through the runDispelMagicFallback consuming lane: one exact spell-result check event, ordered cast+check logs, and the unhandled fallthrough resolves null', async () => {
    const envelope = envelopeFor('5e', 'Dispel Magic') // disk-clean, no strip needed
    const playerStats = makePlayerStats('5e')
    const services = makeServices({ playerStats })
    const callerMetaCtx = { slotLevel: 3 }

    const res = await executeSpellCast(envelope, callerMetaCtx, services)

    // Deleted-leg landmine: the structurally dead Healing-Word execution
    // leg never fires, even on the utility-roster fall-through face.
    const { triggerHealingWord } = await import('../features/healingWordService.js')
    expect(triggerHealingWord).toHaveBeenCalledTimes(0)
    // Consuming fallback: exactly one check event, exact detail bytes
    // (d20 fixed by the dice factory; DC = 10 + slot).
    expect(dispelEvents).toHaveLength(1)
    expect(dispelEvents[0]).toStrictEqual({
      spellName: 'Dispel Magic', casterName: CASTER, targetName: 'Target',
      checkBonus: 5, targetDC: 13, d20: 10, total: 15, checkFailed: false, isDispelMagic: true,
    })
    expect(dice.rollExpression).toHaveBeenCalledTimes(1)
    expect(dice.rollExpression).toHaveBeenCalledWith('1d20')
    // Two logs, ordered: cast log first, ability_use check log second.
    expect(log.addEntry).toHaveBeenCalledTimes(2)
    expect(log.addEntry.mock.invocationCallOrder[1]).toBeGreaterThan(log.addEntry.mock.invocationCallOrder[0])
    const castLog = { ...log.addEntry.mock.calls[0][1], timestamp: undefined }
    expect(castLog).toStrictEqual({
      type: 'spell', characterName: CASTER, targetName: 'Target', spellName: 'Dispel Magic',
      spellLevel: 3, castingTime: '1 action', damageType: null, damageFormula: null,
      saveDC: null, concentration: false, description: diskRow('5e', 'Dispel Magic').description.join(' '), timestamp: undefined,
    })
    const checkLog = { ...log.addEntry.mock.calls[1][1], timestamp: undefined }
    expect(checkLog).toStrictEqual({
      type: 'ability_use', characterName: CASTER, abilityName: 'Dispel Magic',
      description: 'Dispel Magic ability check on Target: d20 (10) + 5 = 15 vs DC 13 — succeeded.', timestamp: undefined,
    })
    expect(typeof log.addEntry.mock.calls[1][1].timestamp).toBe('number')
    // The fallback never handles the cast (:360-362): unhandled -> no
    // damage lane (positions null, no dc/attack/damage) -> post-cast
    // triggers only -> null. executeHandler untouched (disk is clean).
    expect(automation.executeHandler).not.toHaveBeenCalled()
    expect(res).toBeNull()
    expect(errSpy).not.toHaveBeenCalled()
  })

  // ------------------------------------------------------------------
  // S4 — getTargetInfo null BACKSTOP: the guarded counterpart
  // of the services lane's golden unguarded deref (:234, re-owned there,
  // #1360/#1458). Null target -> ZERO dispel events/checks; the cast
  // still pays post-cast triggers and falls through to null.
  // ------------------------------------------------------------------
  it('a null getTargetInfo trips the runDispelMagicFallback backstop (:270): zero check events, zero dispel log, and the cast resolves null', async () => {
    const envelope = envelopeFor('5e', 'Dispel Magic')
    const services = makeServices({ getTargetInfo: async () => null })

    const res = await executeSpellCast(envelope, { slotLevel: 3 }, services)

    expect(dispelEvents).toStrictEqual([])
    expect(dice.rollExpression).not.toHaveBeenCalled()
    expect(log.addEntry).toHaveBeenCalledTimes(1) // cast log only, no check log
    expect(log.addEntry.mock.calls[0][1].type).toBe('spell')
    expect(log.addEntry.mock.calls[0][1].targetName).toBeNull()
    const { triggerHealingWord } = await import('../features/healingWordService.js')
    expect(triggerHealingWord).toHaveBeenCalledTimes(0) // deleted-leg landmine
    expect(automation.executeHandler).not.toHaveBeenCalled()
    expect(res).toBeNull()
    expect(errSpy).not.toHaveBeenCalled()
  })

  // ------------------------------------------------------------------
  // S5 — CLA-389 rider merge precedence on utility rows: a FORWARDED
  // row keeps its own { automationPopup } precedence over the surge
  // (hasVisibleCastPayload true branch). The swallow-side surge win
  // (laneValue undefined -> surge surfaces) is owned by
  // execution-post-cast-lanes.cla389.test.js (:336) — not re-pinned.
  // ------------------------------------------------------------------
  it('CLA-389 merge: a forwarded no-damage row keeps its { automationPopup } precedence over the Wild Magic Surge popup while the merged rider block still runs', async () => {
    const surge = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Wild Magic Surge', description: 'surge' } } }
    const heroism = envelopeFor('5e', 'Heroism') // stripped fixture — raw hijack is S2
    const hStat = makePlayerStats('5e')
    const popup = { type: 'popup', payload: { type: 'automation_info', name: 'Heroism', description: 'temp hp' } }
    automation.executeHandler.mockResolvedValue(popup)
    wms.triggerWildMagicSurge.mockResolvedValue(surge)

    const res = await executeSpellCast(heroism, { slotLevel: 1 }, makeServices({ playerStats: hStat }))

    expect(res).toStrictEqual({ automationPopup: popup }) // lane value visible -> wins over surge
    expect(wms.triggerWildMagicSurge).toHaveBeenCalledTimes(1) // riders ran anyway
  })
})
