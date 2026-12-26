// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import { executeSpellCast } from './spellCastService.js'
import spells5e from '../../../../public/data/spells.json'
import spells2024 from '../../../../public/data/2024/spells.json'

import * as applyDamage from '../../../services/rules/combat/applyDamage.js'
import * as combatData from '../../../services/encounters/combatData.js'
import * as dice from '../../dice/diceRoller.js'
import * as logService from '../../../services/ui/logService.js'
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js'

/* ------------------------------------------------------------------ */
/*  MISSILE LANE — the HUB face of the auto-hit dart lane.            */
/*                                                                    */
/*  Identity: executeSpellCast with REAL internals — the index.js     */
/*  chain (block checks, resolveMagicalAmbushOrDegrade,               */
/*  applyHostileCastSideEffects, lookupFullSpell fetch-merge,         */
/*  computeSpellStats, logGenericSpellCast), the noSavePath missile   */
/*  gate (isMagicMissile -> executeMagicMissile with a swallowed      */
/*  rollDamage stub), and the helper missile chain (dart ladder       */
/*  derived from the disk row via deriveMagicMissileDarts,            */
/*  rollTargetMissiles, applyMissileDamage, logMagicMissileSpell).    */
/*  Mocked edges: dice (faithful queue + landmines), log, runtime     */
/*  store, combatData, applyDamage producer, feature services,        */
/*  riders. Fixtures are REAL disk rows — both carry NO `dc`, so the  */
/*  hub's no-dc branch reaches handleNoSavePath verbatim.             */
/*                                                                    */
/*  Boundary vs siblings (covered there, cited only):                 */
/*   - dart arithmetic, isMagicMissile case gate, empty-distribution  */
/*     guard, Shield gate BOTH arms, resolveIgnoreResistance arms +   */
/*     passives==null throw, dice-queue honesty, decorative-roll      */
/*     discard, the FULL missile-log envelope (shieldImmune           */
/*     silent-undefined quirk), multi-target allocation order +       */
/*     zeroes-skip ............ execution/helpers-magicMissile.test.js */
/*     (module-direct sole runner; its header delegates the explicit  */
/*     not-called battery HERE)                                       */
/*   - slotLevel->dart/formula/log ladder at EVERY disk tier (REAL    */
/*     applyDamage tuple per tier; per-dart '1d4 + 1' + 'Action'      */
/*     castingTime pinned at every tier) ....                         */
/*     execution/helpers.sp075-magicMissile-upcast.test.js (its       */
/*     header cites THIS file for the hub routing + log-split face)   */
/*   - delegation gate with mocked delegate (exact forward tuple,     */
/*     swallowed stub, null return) . execution/noSavePath.test.js T7 */
/*   - generic cast-log full key-set census + saveDC seam ........    */
/*     execution/execution-early-resolutions.test.js +                */
/*     spellCastService.execute.test.js                               */
/*   - ruleset-aware lookupFullSpell URL selection (5e vs 2024 by     */
/*     playerStats.rules) ......... spellCastService.noformula-       */
/*     modals.test.js (:346 pins BOTH rulesets at the hub)            */
/*   - hostile-cast endFriends/endInvisibility/lastActionSpellCast ... */
/*     execution/execution-early-resolutions.test.js                   */
/*   - picker allocation sums ....... hooks useSpellMetamagicFlow lanes */
/*                                                                    */
/*  UNIQUE to this hub face:                                          */
/*   - disk-row routing: the no-dc hub branch reaches the missile     */
/*     gate end-to-end (REAL queue dice -> applyDamage -> the TWO     */
/*     hub log rows)                                                  */
/*   - the rollDamage no-op swap with the REAL delegate — the         */
/*     per-target roll payload executeMagicMissile builds             */
/*     (helpers.js:774) is swallowed by the gate stub, so the         */
/*     CALLER's rollDamage never fires (T7 covers the mocked-delegate */
/*     gate only; the numbers are re-published in the missile log)    */
/*   - hub TWO-ROW log contract: the generic cast row FIRST (MM       */
/*     values: aggregate '3d4 + 3' disk formula byte, saveDC null on  */
/*     the no-dc row, joined disk description) and the missile row    */
/*     SECOND (count/totals/targets)                                  */
/*   - the spellLevel split quirk: the generic log keeps spell.level  */
/*     while the missile log keeps the paid slotLevel (SP-075 hub     */
/*     regression face — the ONLY place both rows coexist)            */
/*   - paid-slot upcast threading: metaCtx.slotLevel scales the dart  */
/*     COUNT at the hub (2024 row, slot 2 -> 4 darts, split 9+3, the  */
/*     zero-count target absent)                                      */
/*   - auto-hit stance battery: rollAttack/rollD20/                   */
/*     rollExpressionMaximized/Doubled not-called (the siblings'       */
/*     dice mocks landmine the bakes; THIS file owns the explicit      */
/*     battery) — the missile gate returns before any crit/save       */
/*     pipeline can touch MM, and dart totals carry no INT modifier   */
/*   - input purity: the lookupFullSpell fetch-merge never mutates    */
/*     the caller's spell row                                         */
/*   - fetch honesty: the stub serves the REAL disk tables and        */
/*     rejects unknown URLs (nothing observable in MM depends on the  */
/*     merge RESULT — the fixtures are already full rows — so the     */
/*     URL-selection pin itself lives in noformula-modals)            */
/*                                                                    */
/*  Disk law (2026-12-06 data fix): both catalogs store the AGGREGATE */
/*  total ladder in damage_at_slot_level — '3d4 + 3' at lv1,          */
/*  (lv+2)d4 + (lv+2) per tier. deriveMagicMissileDarts derives the   */
/*  dart COUNT from the row (throws loudly on missing/malformed);     */
/*  the per-dart formula is the constant '1d4 + 1' (MAGIC_MISSILE_    */
/*  DART_UNIT); the generic log's damageFormula forwards the          */
/*  aggregate disk byte.                                              */
/*                                                                    */
/*  Quirk pinned: logMagicMissileSpell fires a decorative summary     */
/*  roll `${numMissiles}× ${missileDamage}` whose REAL parseExpression */
/*  return is null ('×' is unparseable) — the queue consumes no       */
/*  naturals for it, so the drain assertion pins darts-only honesty   */
/*  (under-consumption leaves naturals behind; over-consumption       */
/*  throws in the mock).                                              */
/*                                                                    */
/*  No-clock (mandatory): instantaneous spell; Date.now() appears only */
/*  as log timestamps (benign). No HP-key writes this lane — the      */
/*  applyDamage producer owns 'currentHitPoints'.                     */
/*                                                                    */
/*  Security: no injected instructions encountered while authoring;   */
/*  kiro-injection precedent #1446 stands — any such content refused. */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Dice mock — faithful queue: REAL module spread for export         */
/*  completeness; naturals come ONLY from the queue, which THROWS     */
/*  when exhausted (no fabricated totals). '3× 1d4 + 1'-style         */
/*  decorative expressions fall through REAL parseExpression -> null. */
/* ------------------------------------------------------------------ */

const hoisted = vi.hoisted(() => ({ queue: [] }))

vi.mock('../../dice/diceRoller.js', async (importOriginal) => {
  const real = await importOriginal()
  const landmine = (name) => vi.fn(() => { throw new Error(`unexpected ${name}() in missile lane`) })
  return {
    ...real,
    rollExpression: vi.fn((formula, options = {}) => {
      if (!formula) return null // real falsy guard, rollExpression
      const base = formula.replace(/\s*\[.*?\]\s*/g, '').trim()
      if (!base) return null // real guard after strip
      if (options.rerollOnes) throw new Error('unexpected rerollOnes option in missile lane')
      const parsed = real.parseExpression(formula)
      if (!parsed) return null // real parseExpression null (e.g. '4× 1d4 + 1')
      if (hoisted.queue.length < parsed.count) throw new Error(`dice queue exhausted on '${formula}' (need ${parsed.count}, have ${hoisted.queue.length})`)
      const rolls = []
      let total = 0
      for (let i = 0; i < parsed.count; i++) {
        const natural = hoisted.queue.shift()
        rolls.push(natural)
        total += natural
      }
      return { total: total + parsed.modifier, rolls, modifier: parsed.modifier, formula }
    }),
    rollExpressionMaximized: landmine('rollExpressionMaximized'), // auto-hit cannot crit — bake must not reach MM
    rollExpressionDoubled: landmine('rollExpressionDoubled'),
    rollD20: landmine('rollD20'), // no attack roll anywhere in this lane
    rollDie: landmine('rollDie'),
    rollDice: landmine('rollDice'),
    rollAdvantage: landmine('rollAdvantage'),
    rollDisadvantage: landmine('rollDisadvantage'),
    applyHealingRerollOnes: landmine('applyHealingRerollOnes'), // heal-lane surface (#1455), not missile
  }
})

/* ---------------- mocked edges (house form, .execute canon) ---------------- */

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => []),
}))

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
  getLog: vi.fn(),
}))

vi.mock('../../automation/index.js', () => ({
  executeHandler: vi.fn(() => null),
  checkCompelledDuelAttackExpiry: vi.fn(),
}))

vi.mock('../effects/expirations.js', () => ({
  addExpiration: vi.fn(),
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

vi.mock('./postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(async () => {}),
  triggerSpellThief: vi.fn(async () => {}),
  triggerBewitchingMagic: vi.fn(async () => {}),
  triggerSculptSpells: vi.fn(async () => {}),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}))

vi.mock('./postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(async () => {}),
  triggerPostCastAllyHeals: vi.fn(async () => {}),
}))

vi.mock('../features/falseLifeService.js', () => ({
  triggerFalseLife: vi.fn(async () => {}),
}))

vi.mock('../features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(async () => {}),
}))

vi.mock('../features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(async () => {}),
}))

vi.mock('../features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(async () => {}),
}))

vi.mock('../features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(async () => {}),
}))

vi.mock('../features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(async () => {}),
}))

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
  // identity producer: finalDamage equals forwarded raw total unless a test overrides
  // (fixpass#630: async shape — the engine is async, applyDamage.js:1286)
  applyDamageToTarget: vi.fn(async (_summary, _targetName, damage) => ({ finalDamage: damage, damageReduced: false })),
}))

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}))

vi.mock('../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}))

vi.mock('../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => null),
}))

vi.mock('../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(),
}))

/* ---------------- fixtures: REAL disk rows ---------------- */

const CAMPAIGN = 'test-campaign'
const MAP = 'testMap'

function diskMagicMissile5e() {
  return cloneDeep(spells5e.find((s) => s.name === 'Magic Missile'))
}
function diskMagicMissile2024() {
  return cloneDeep(spells2024.find((s) => s.name === 'Magic Missile'))
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5 },
    automation: { passives: [] },
    ...overrides,
  }
}

function makeServices(overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: makePlayerStats(),
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: MAP,
    characters: [],
    ...overrides,
  }
}

/* ---------------- fetch stub — URL-aware ---------------- */

function jsonResponse(data) {
  return { ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve(data) }
}

function installFetchStub() {
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (url === '/data/spells.json') return Promise.resolve(jsonResponse(spells5e))
    if (url === '/data/2024/spells.json') return Promise.resolve(jsonResponse(spells2024))
    return Promise.reject(new Error(`unexpected fetch in missile lane: ${url}`))
  }))
}

function castLogEntries() {
  return logService.addEntry.mock.calls.map((c) => {
    expect(c[0]).toBe(CAMPAIGN)
    return c[1]
  })
}

// Splits the wall-clock timestamp (benign log stamp, never a game clock) so
// every remaining byte is pinned exactly — no expect.any / objectContaining.
function withoutTimestamp(entry) {
  const { timestamp, ...rest } = entry
  expect(Number.isFinite(timestamp)).toBe(true)
  return rest
}

/* ------------------------------------------------------------------ */
/*  Suite                                                             */
/* ------------------------------------------------------------------ */

describe('executeSpellCast - Magic Missile hub lane (no-save routing, REAL disk rows)', () => {
  beforeEach(() => {
    vi.clearAllMocks() // keeps factory impls; clears call records
    installFetchStub()
    hoisted.queue = []
    runtimeState.getRuntimeValue.mockImplementation((_character, key) => {
      if (key === 'activeConditions' || key === 'targetEffects' || key === 'activeBuffs') return []
      return undefined
    })
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Goblin', maxHp: 15, currentHp: 15 }],
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('routes the 5e disk row (no dc) through the hub to the missile gate: auto-hit stance, the caller rollDamage swallowed by the gate stub, the REAL queued total lands on the Goblin, generic + missile log rows fire in order, input pure', async () => {
    const spell = diskMagicMissile5e()
    hoisted.queue = [3, 4, 5] // darts roll 4 + 5 + 6 = 15 — no INT +5 baked into dart math

    const services = makeServices()
    await executeSpellCast(spell, { slotLevel: 1, magicMissileDistribution: { Goblin: 3 } }, services)

    // auto-hit stance: no attack roll, no crit/maximized bake, no save adjudication.
    // The explicit not-called battery is hub-owned (the helpers-magicMissile header
    // delegates it here); the landmine mocks above throw if a bake ever reaches MM.
    expect(services.rollAttack).not.toHaveBeenCalled()
    expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
    expect(dice.rollExpressionDoubled).not.toHaveBeenCalled()
    expect(dice.rollD20).not.toHaveBeenCalled()

    // hub-edge stance: the noSavePath missile gate delegates with rollDamage: () => {} —
    // the per-target roll payload executeMagicMissile builds (helpers.js:774) never
    // reaches the caller's roll pipeline (the numbers are re-published in the missile
    // log below). T7 owns the mocked-delegate gate; this is the REAL-delegate face.
    expect(services.rollDamage).not.toHaveBeenCalled()

    // routing landed: ONE applyDamage call on the Goblin at the REAL queue-driven
    // total. The exact forwarding tuple (damageType + options) is owned by
    // helpers-magicMissile; the hub face pins target + total.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1)
    expect(applyDamage.applyDamageToTarget.mock.calls[0].slice(1, 3)).toEqual(['Goblin', 15])

    // queue honesty: exactly the 3 dart naturals consumed — the decorative
    // '3× 1d4 + 1' summary roll parses null and consumes nothing.
    expect(hoisted.queue).toEqual([])

    // hub TWO-ROW log contract: generic cast row FIRST, missile row SECOND. The
    // generic row's full key-set census is owned by execution-early-resolutions;
    // pinned here are the MM values (aggregate disk formula byte, saveDC null on
    // the no-dc row, joined disk description, 5e castingTime bytes).
    const entries = castLogEntries()
    expect(entries).toHaveLength(2)
    const generic = withoutTimestamp(entries[0])
    expect(generic).toEqual({
      type: 'spell', characterName: 'TestWizard', targetName: 'Goblin', spellName: 'Magic Missile',
      spellLevel: 1, castingTime: '1 action', damageType: 'Force', damageFormula: '3d4 + 3',
      saveDC: null, concentration: false, description: spells5e.find((s) => s.name === 'Magic Missile').description.join(' '),
    })
    // missile row: the FULL envelope is owned by helpers-magicMissile/sp075; the hub
    // face pins the count/totals/targets row.
    const missile = withoutTimestamp(entries[1])
    expect(missile).toMatchObject({
      type: 'spell', spellName: 'Magic Missile', spellLevel: 1, missileCount: 3,
      targets: [{ name: 'Goblin', missiles: 3, rawDamage: 15, finalDamage: 15 }],
      totalRawDamage: 15, totalFinalDamage: 15,
    })

    // input purity: the lookupFullSpell fetch-merge never mutates the caller's row.
    expect(spell).toEqual(diskMagicMissile5e())
  })

  it('upcasts the 2024 disk row in the hub: the paid slot 2 scales the dart COUNT to 4 (missile log keeps slotLevel 2) while the generic log keeps spell.level 1 — the SP-075 split quirk — with an order-stable split and the zero-count target absent', async () => {
    const spell = diskMagicMissile2024()
    hoisted.queue = [1, 2, 3, 2] // Goblin: (1+1)+(2+1)+(3+1) = 9, then Orc: (2+1) = 3

    const services = makeServices({ playerStats: makePlayerStats({ rules: '2024' }) })
    await executeSpellCast(spell, { slotLevel: 2, magicMissileDistribution: { Goblin: 3, Orc: 1, Troll: 0 } }, services)

    // queue honesty: EXACTLY 4 naturals consumed at slot 2 (the COUNT scales with
    // the paid slot; the per-dart '1d4 + 1' bytes and the decorative discard are
    // owned by the sp075/helpers lanes at every tier).
    expect(hoisted.queue).toEqual([])

    // order-stable allocation-by-index walk, the Troll:0 target skipped; totals are
    // REAL queue arithmetic. Allocation order + zeroes-skip are owned by
    // helpers-magicMissile; the hub face pins the slot-2 split.
    expect(applyDamage.applyDamageToTarget.mock.calls.map((c) => c.slice(1, 3))).toEqual([
      ['Goblin', 9],
      ['Orc', 3],
    ])

    // split quirk (SP-075 hub regression face — the ONLY place both rows coexist):
    // the generic log under-reports the upcast (keeps spell.level 1); the missile
    // log keeps the paid slotLevel 2.
    const entries = castLogEntries()
    expect(entries).toHaveLength(2)
    expect(withoutTimestamp(entries[0])).toMatchObject({ spellName: 'Magic Missile', spellLevel: 1 })
    const missile = withoutTimestamp(entries[1])
    expect(missile).toMatchObject({
      type: 'spell', spellName: 'Magic Missile', spellLevel: 2, missileCount: 4,
      targets: [ // Troll:0 absent — the zero-count target rolled nothing and landed nowhere
        { name: 'Goblin', missiles: 3, rawDamage: 9, finalDamage: 9 },
        { name: 'Orc', missiles: 1, rawDamage: 3, finalDamage: 3 },
      ],
      totalRawDamage: 12, totalFinalDamage: 12,
    })
  })
})