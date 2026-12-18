// @maintained-by-ai 2026-12-18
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
/*  gate (isMagicMissile -> executeMagicMissile with a swallowed     */
/*  rollDamage stub), and the helpers missile chain (dart ladder      */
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
/*     discard ................ execution/helpers-magicMissile.test.js */
/*     (module-direct sole runner)                                    */
/*   - slotLevel->dart/formula/log ladder at EVERY disk tier (REAL    */
/*     applyDamage tuple per tier; the REAL rollDamage payload pinned */
/*     at the lv1 face) ...... execution/helpers.sp075-magicMissile- */
/*     upcast.test.js                                                 */
/*   - delegation gate with mocked delegate (exact forward tuple,     */
/*     swallowed stub, null return) . execution/noSavePath.test.js T7 */
/*   - hostile-cast endFriends/endInvisibility/lastActionSpellCast ... */
/*     execution/execution-early-resolutions.test.js                   */
/*   - picker allocation sums ....... hooks useSpellMetamagicFlow lanes */
/*   - zero-count skip: family-closed by THIS file's upcast test      */
/*     (zero-count target absent) + helpers-magicMissile (zeroes skip */
/*     cleanly); the old healingEdgeCases MM row was DELETED per its  */
/*     disposition header.                                            */
/*                                                                    */
/*  UNIQUE to this hub face:                                          */
/*   - disk-row routing: the no-dc hub branch reaches the missile gate */
/*   - the rollDamage no-op swap with the REAL delegate — the per-    */
/*     target roll payload executeMagicMissile builds is swallowed by */
/*     design; the spell re-publishes its numbers in its own          */
/*     structured log (noSavePath gate comment, fix#300 census)       */
/*   - hub-owned log envelopes: logGenericSpellCast (generic cast row) */
/*     AND logMagicMissileSpell (missile row), exact key sets         */
/*   - the spellLevel split quirk: the generic log keeps spell.level  */
/*     while the missile log keeps the paid slotLevel (SP-075 hub     */
/*     regression face)                                               */
/*   - ruleset-aware lookupFullSpell fetch (5e vs 2024 URL by         */
/*     playerStats.rules) + input purity                              */
/*   - paid-slot upcast threading: metaCtx.slotLevel scales the dart  */
/*     COUNT at the hub (2024 row, slot 2 -> 4 darts)                 */
/*   - auto-hit stance vs hub bakes: rollAttack/rollD20/             */
/*     rollExpressionMaximized/Doubled are landmines — the missile    */
/*     gate returns before any crit/save pipeline can touch MM, and   */
/*     every rollExpression call is the exact per-dart '1d4 + 1'      */
/*     constant with no INT modifier in the totals                    */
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
/*  naturals for it.                                                  */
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
  triggerSoulstitchSpells: vi.fn(async () => {}),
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

let fetchCalls

function jsonResponse(data) {
  return { ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve(data) }
}

function installFetchStub() {
  fetchCalls = []
  vi.stubGlobal('fetch', vi.fn((url) => {
    fetchCalls.push(url)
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

  it('routes the 5e disk row through the hub to the missile branch and auto-hits: 3 darts at the byte-constant per-dart formula, one exact forwarding tuple, no attack roll, no crit bake, rollDamage swallowed by the noSavePath gate, both logs exact', async () => {
    const spell = diskMagicMissile5e()
    const summary = { creatures: [{ name: 'Goblin', maxHp: 15, currentHp: 15 }] }
    combatData.getCombatSummary.mockReturnValue(summary)
    hoisted.queue = [3, 4, 5]

    const services = makeServices()
    await executeSpellCast(spell, { slotLevel: 1, magicMissileDistribution: { Goblin: 3 } }, services)

    // exact dart sequence incl. the decorative summary roll logMagicMissileSpell
    // discards: the REAL parseExpression returns null for 'N× ...' — the queue
    // is drained by darts only
    expect(dice.rollExpression.mock.calls).toEqual([
      ['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1'], ['3× 1d4 + 1'],
    ])
    expect(hoisted.queue).toEqual([])

    // auto-hit stance: no attack roll, no crit/maximized bake, no save adjudication
    expect(services.rollAttack).not.toHaveBeenCalled()
    expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
    expect(dice.rollExpressionDoubled).not.toHaveBeenCalled()
    expect(dice.rollD20).not.toHaveBeenCalled()

    // hub-edge stance: the noSavePath missile gate delegates with rollDamage: () => {} —
    // the per-target roll payload executeMagicMissile builds never reaches the roll
    // pipeline (the numbers are re-published in the structured missile log below)
    expect(services.rollDamage).not.toHaveBeenCalled()

    // exact forwarding tuple: totals 4+5+6=15 — no INT +5 baked into dart math
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1)
    expect(applyDamage.applyDamageToTarget.mock.calls[0][0]).toBe(summary)
    expect(applyDamage.applyDamageToTarget.mock.calls[0].slice(1)).toEqual([
      'Goblin', 15, ['Force'],
      { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' },
    ])

    // both logs, exact key sets + values
    const entries = castLogEntries()
    expect(entries).toHaveLength(2)
    const generic = withoutTimestamp(entries[0])
    expect(Object.keys(entries[0])).toEqual(['type', 'characterName', 'targetName', 'spellName', 'spellLevel', 'castingTime', 'damageType', 'damageFormula', 'saveDC', 'concentration', 'description', 'timestamp'])
    expect(generic).toEqual({
      type: 'spell', characterName: 'TestWizard', targetName: 'Goblin', spellName: 'Magic Missile',
      spellLevel: 1, castingTime: '1 action', damageType: 'Force', damageFormula: '3d4 + 3',
      saveDC: null, concentration: false, description: spells5e.find((s) => s.name === 'Magic Missile').description.join(' '),
    })
    const missile = withoutTimestamp(entries[1])
    expect(Object.keys(entries[1])).toEqual(['type', 'characterName', 'spellName', 'spellLevel', 'castingTime', 'missileCount', 'missileDamage', 'damageType', 'targets', 'totalRawDamage', 'totalFinalDamage', 'timestamp'])
    expect(missile).toEqual({
      type: 'spell', characterName: 'TestWizard', spellName: 'Magic Missile', spellLevel: 1,
      castingTime: '1 action', missileCount: 3, missileDamage: '1d4 + 1', damageType: 'Force',
      targets: [{ name: 'Goblin', missiles: 3, rawDamage: 15, finalDamage: 15, shieldImmune: false }],
      totalRawDamage: 15, totalFinalDamage: 15,
    })

    // lookupFullSpell traversed once against the 5e disk, input pure
    expect(fetchCalls).toEqual(['/data/spells.json'])
    expect(spell).toEqual(diskMagicMissile5e())
  })

  it('2024 disk row upcast in the hub: darts scale with the paid slot (dice bytes constant), allocation is order-stable, the zero-count target is absent from the log, and the generic log keeps spell.level while the missile log keeps slotLevel', async () => {
    const spell = diskMagicMissile2024()
    const summary = { creatures: [] }
    combatData.getCombatSummary.mockReturnValue(summary)
    hoisted.queue = [1, 2, 3, 2]

    const services = makeServices({ playerStats: makePlayerStats({ rules: '2024' }) })
    await executeSpellCast(spell, { slotLevel: 2, magicMissileDistribution: { Goblin: 3, Orc: 1, Troll: 0 } }, services)

    // disk byte evidence: damage_at_slot_level is the AGGREGATE ladder ('3d4 + 3' at
    // lv1, '4d4 + 4' at lv2 — both disks, 2026-12-06 data fix) — lv2 scales the COUNT
    // (missileCount 4), the per-dart dice stay '1d4 + 1'; the Troll:0 target rolled nothing
    expect(dice.rollExpression.mock.calls).toEqual([
      ['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1'], ['4× 1d4 + 1'],
    ])
    expect(hoisted.queue).toEqual([])

    // order-stable allocation-by-index (executeMagicMissile's Object.entries walk):
    // Goblin (2+3+4=9) then Orc (2+1=3)
    expect(applyDamage.applyDamageToTarget.mock.calls.map((c) => c.slice(1))).toEqual([
      ['Goblin', 9, ['Force'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' }],
      ['Orc', 3, ['Force'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' }],
    ])
    expect(applyDamage.applyDamageToTarget.mock.calls[0][0]).toBe(summary)
    expect(applyDamage.applyDamageToTarget.mock.calls[1][0]).toBe(summary)

    const entries = castLogEntries()
    expect(entries).toHaveLength(2)
    // quirk pin (logMagicMissileSpell vs logGenericSpellCast): the generic log
    // under-reports the upcast level — it keeps spell.level (1), the missile log
    // keeps the paid slotLevel (2)
    const generic = withoutTimestamp(entries[0])
    expect(generic).toEqual({
      type: 'spell', characterName: 'TestWizard', targetName: 'Goblin', spellName: 'Magic Missile',
      spellLevel: 1, castingTime: 'Action', damageType: 'Force', damageFormula: '3d4 + 3',
      saveDC: null, concentration: false, description: spells2024.find((s) => s.name === 'Magic Missile').description.join(' '),
    })
    const missile = withoutTimestamp(entries[1])
    expect(missile).toEqual({
      type: 'spell', characterName: 'TestWizard', spellName: 'Magic Missile', spellLevel: 2,
      castingTime: 'Action', missileCount: 4, missileDamage: '1d4 + 1', damageType: 'Force',
      targets: [
        { name: 'Goblin', missiles: 3, rawDamage: 9, finalDamage: 9, shieldImmune: false },
        { name: 'Orc', missiles: 1, rawDamage: 3, finalDamage: 3, shieldImmune: false },
      ],
      totalRawDamage: 12, totalFinalDamage: 12,
    })

    // ruleset-aware disk lookup (lookupFullSpell picks the URL by playerStats.rules)
    // + input purity
    expect(fetchCalls).toEqual(['/data/2024/spells.json'])
    expect(spell).toEqual(diskMagicMissile2024())
  })
})
