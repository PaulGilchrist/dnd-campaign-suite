// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cloneDeep } from 'lodash'

import { executeSpellCast, refundSpellBreakerSlot } from './spellCastService.js'
import spells5e from '../../../../public/data/spells.json'
import spells2024 from '../../../../public/data/2024/spells.json'

import * as runtime from '../../../hooks/runtime/useRuntimeState.js'
import * as dice from '../../dice/diceRoller.js'
import * as logService from '../../../services/ui/logService.js'
import * as silence from '../features/silenceService.js'
import * as buffService from '../../combat/buffs/buffService.js'
import * as rider from './postCastRiderService.js'
import * as healRider from './postCastHealService.js'

/* ------------------------------------------------------------------ */
/*  MASTER LANE — barrel spellCastService.js, hub transport face.    */
/*  Re-scoped 2026-12-12 (trim pass), all cross-file line cites      */
/*  re-verified 2026-12-25; every fold-out below cites its owner;    */
/*  this lane keeps ONLY the hub-seam contracts no sibling can pin.  */
/*                                                                     */
/*  Identity (per #1454 split table, re-scoped):                       */
/*   - refund BARREL re-export surface — the liveness proof            */
/*     index.js:1506-1514 + helpers.js:150/:203 cite for the zero-    */
/*     production-importer export.                                     */
/*   - cached-saveDc VERBATIM transport — the arm                      */
/*     spellStats.test.js:22 cites here (arithmetic is spellStats').  */
/*   - auto-miss REAL producer-position wiring —                       */
/*     savePath-single-target.test.js:17 cites here.                  */
/*   - emp-evoc SAVE-lane bake — master bytes cla120:10-11 cite here */
/*     (the .execute lane :355 owns the no-save lane bake).           */
/*   - overchannel hub arming: 2→3 consume-before-damage order +      */
/*     context bytes through opts.                                     */
/*   - corrupt-conditions LOUD-DEGRADE fold byte (fix#126 #1495) —    */
/*     metamagicHeighten:false through REAL savePath (featureTriggers */
/*     mocks savePath, so only this lane can observe the byte).       */
/*  ALL through the REAL hub chain (index.js gates/stamps,            */
/*  damageCalculation.js, savePath.js single-target branch,           */
/*  triggerSpells.js name gates, helpers.js, rangeValidation.js,      */
/*  castingTimeUtils.js, blockChecks.js run real; damageUtils.js      */
/*  runs real — these rows never reach getCombatContext, and          */
/*  fetchCalls [] on the refund row proves it). Mocked edges mirror   */
/*  the .execute lane canon (#1454): runtime, dice (faithful null     */
/*  guard, diceRoller.js:123), log, feature services, riders.          */
/*                                                                     */
/*  FOLDED OUT (owners cited, report-strengthened here):               */
/*   - old refund rows (0→1@lv5, 7→8@lv9, null, -1; dispel-gated 2→3 twin) .. execution/helpers-spellBreaker.test.js:117-163 + helpers-dispelMagic.test.js */
/*   - SP-002 null-activeConditions CONTINUE execution-early-resolutions.test.js:427 */
/*   - computeSpellStats arithmetic: 8+prof fallback + the            */
/*     proficiency-abort guard (#1500) .... execution/spellStats.test.js:365/:406 */
/*   - savePath single-target full ctx key-set execution/savePath-single-target.test.js */
/*   - CLA-134 finalFormula/featsOfChaos transport ... .execute lane #1454 */
/*   - disk Fireball AoE popup / modal payloads ............ savePath-aoe-* lanes + .noformula-modals */
/*   - heal slot-null double-null guard (bytes + full census)         */
/*     ... spellCastService.healingEdgeCases.test.js:409              */
/*   - corrupt-activeConditions riders/writes/log census              */
/*     ... spellCastService.featureTriggers.test.js:400               */
/*   - overchannel roller formula, plain-roll denial, hub 0→1 write . */
/*     aoeHealingSpecial.test.js:682/:689 (hub) + damageCalculation.test.js:362 (unit) */
/*   - hostile endFriends/endInvisibility transport + CLA-399 stamp   */
/*     arm table .......... execution-early-resolutions.test.js (:547 + :520) */
/*                                                                     */
/*  FIXTURE TRUTH: rows run REAL disk rows (Blight, Hellish Rebuke)   */
/*  served by a URL-aware fetch stub (#1454-60 pattern); Hellish      */
/*  Rebuke is the ONLY disk evocation single-target save spell (dc    */
/*  DEX, 2d10) so emp-evoc/overchannel reach the single-target        */
/*  rollDamage lane. Positions use the REAL producer shape            */
/*  {gridX, gridY} (useSpellPositionResolver.js:21-47) — the old {x, y}  */
/*  keys made getDistanceFeet return NaN and the auto-miss pass by    */
/*  coincidence (rangeValidation.js:17-20).                           */
/*                                                                     */
/*  No-clock policy: NO game timers in this lane; addEntry/log        */
/*  timestamps live behind the log mock. Campaign is 'test-campaign'  */
/*  on every row (#1456-61 lockdown sweep applied here).               */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign'
const MAP = 'testMap'

/* ---------------- external-edge mocks (#1440 mock-complete) -------- */

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => []),
}))

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => (formula ? { total: 10, rolls: [1, 2, 3, 4], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null)),
  applyHealingRerollOnes: vi.fn(),
}))

// Graph hygiene: the automation barrel pulls the full handler graph. No disk
// row run by this lane carries automation.type (disk Blight/HR verified
// automation-free), so handleGenericAutomation (triggerSpells.js:468) never
// fires and executeHandler is pinned un-called on every damage row.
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
/*  fetch stub — URL-aware, real-Promise-shaped (#1454-60 canon).    */
/*  Unknown URLs reject loudly; no silent network.                     */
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
    return Promise.reject(new Error(`unexpected fetch in master lane: ${url}`))
  }))
}

/* ---------------- fixtures — REAL disk rows ----------------------- */

function blightDisk() {
  return cloneDeep(spells5e.find((s) => s.name === 'Blight'))
}

function hellishRebukeDisk() {
  return cloneDeep(spells5e.find((s) => s.name === 'Hellish Rebuke'))
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    proficiency: 4,
    // Producer truth: spellAbilities rows carry cached builder values; no
    // spellCastingAbility key so computeSpellStats takes its cached-saveDc
    // branch (index.js:484-492 — arithmetic owned by spellStats.test.js).
    spellAbilities: { toHit: 9, saveDc: 13, modifier: 5 },
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    hitPoints: 100,
    automation: { passives: [] },
    ...overrides,
  }
}

function makeCtx(overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: makePlayerStats(),
    getTargetInfo: vi.fn(() => ({ name: 'Goblin1' })),
    campaignName: CAMPAIGN,
    mapName: MAP,
    ...overrides,
  }
}

/* ------------------------------------------------------------------ */
/*  Suite                                                              */
/* ------------------------------------------------------------------ */

describe('spellCastService.js barrel — hub transport lane', () => {
  let consoleErrorSpy

  beforeEach(() => {
    vi.resetAllMocks()
    installFetchStub()
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    runtime.getRuntimeValue.mockImplementation((_character, key) => {
      if (key === 'activeConditions' || key === 'targetEffects') return []
      return undefined
    })
    dice.rollExpression.mockImplementation((formula) => (formula ? { total: 10, rolls: [1, 2, 3, 4], modifier: 0 } : null))
    dice.rollExpressionMaximized.mockImplementation((formula) => (formula ? { total: 24, rolls: [6, 6, 6, 6], modifier: 0, maximized: true } : null))
    logService.addEntry.mockReturnValue(Promise.resolve())
    silence.getSilenceSource.mockReturnValue(null)
    silence.isCreatureInSilenceZone.mockReturnValue(false)
    buffService.isInnateSorceryActive.mockReturnValue(false)
    buffService.getActiveBuffs.mockReturnValue([])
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
    consoleErrorSpy.mockRestore()
    vi.unstubAllGlobals()
  })

  describe('refundSpellBreakerSlot (barrel surface + zero boundary)', () => {
    // Full gate table (0→1 zero boundary at lv5, 7→8@lv9 level kill,
    // null/undefined/negative guards; dispel-gated 2→3 twin in
    // helpers-dispelMagic.test.js) owned module-direct by
    // execution/helpers-spellBreaker.test.js:117-163. This row's unique job
    // is the BARREL re-export surface — the liveness proof index.js:1506-1514
    // and helpers.js:150/:203 cite — plus the 0→1 boundary at lv3 (sibling: lv5).
    it('refunds the stored 0 slots to exactly 1 through the barrel export', () => {
      runtime.getRuntimeValue.mockReturnValue(0)

      refundSpellBreakerSlot('TestWizard', 3, CAMPAIGN)

      expect(runtime.getRuntimeValue).toHaveBeenCalledWith('TestWizard', 'spell_slots_level_3')
      expect(runtime.setRuntimeValue.mock.calls).toEqual([
        ['TestWizard', 'spell_slots_level_3', 1, CAMPAIGN],
      ])
      expect(fetchCalls).toEqual([])
    })
  })

  describe('save-DC transport through the hub', () => {
    it('forwards the cached spellAbilities.saveDc verbatim to rollDamage and the cast log, and returns null', async () => {
      const spell = blightDisk()

      const ctx = makeCtx()
      const result = await executeSpellCast(spell, { slotLevel: 4, targetName: 'Goblin1' }, ctx)

      expect(result).toBeNull()
      expect(ctx.rollDamage).toHaveBeenCalledTimes(1)
      const { name, formula, total, rolls, modifier } = ctx.rollDamage.mock.calls[0][0]
      expect({ name, formula, total, rolls, modifier }).toEqual({
        name: 'Blight', formula: '8d8', total: 10, rolls: [1, 2, 3, 4], modifier: 0,
      })
      const { context } = ctx.rollDamage.mock.calls[0][0]
      expect(context.saveDc).toBe(13)
      expect(context.saveType).toBe('CON')
      expect(context.dcSuccess).toBe('half')
      expect(dice.rollExpression).toHaveBeenCalledTimes(1)
      expect(dice.rollExpression).toHaveBeenCalledWith('8d8')
      expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
      expect(logService.addEntry).toHaveBeenCalledTimes(1)
      const [logCampaign, logEntry] = logService.addEntry.mock.calls[0]
      expect(logCampaign).toBe(CAMPAIGN)
      expect({ spellName: logEntry.spellName, saveDC: logEntry.saveDC }).toEqual({
        spellName: 'Blight', saveDC: 13,
      })
      expect(fetchCalls).toEqual(['/data/spells.json'])
      // Hostile-side transport (endFriends/endInvisibility + the CLA-399
      // stamp census) is owned by execution-early-resolutions.test.js
      // (hostile census :547 + lastActionSpellCast arm table :520) —
      // not re-pinned here per the #1454 split table.
    })

    // 8+prof fallback arithmetic + the proficiency-abort guard (#1500) are
    // owned by execution/spellStats.test.js:365 / :406 — the cached
    // row above owns the TRANSPORT seam they both feed.
  })

  describe('range validation — auto-miss lane (master-owned, #1454 split)', () => {
    it('stamps isAutoMiss with the exact range-reason bytes on real gridX/gridY positions, fires ONLY the zero-damage roll — no save adjudication (out-of-range = no effect) — and returns null', async () => {
      const spell = blightDisk()
      const ctx = makeCtx({
        attackerPos: { gridX: 0, gridY: 0 },
        targetPos: { gridX: 40, gridY: 0 }, // 40 cells × 5 ft = 200 ft (useSpellPositionResolver.js:21-47)
      })

      const result = await executeSpellCast(spell, { slotLevel: 4, targetName: 'Goblin1' }, ctx)

      expect(result).toBeNull()
      // BOOK-TRUE (adjudication 2026-12-27 #23): an out-of-range spell has NO
      // effect — the auto-miss lane fires its zero-damage transport roll ONLY;
      // the save path NEVER runs (no CON save prompt, no 8d8 on a failed
      // save). The retired second save-adjudication roll (the old
      // "optionally run the save path" dispatch, index.js:1223-1229)
      // contradicted RAW and is gone.
      expect(ctx.rollDamage).toHaveBeenCalledTimes(1)
      const miss = ctx.rollDamage.mock.calls[0][0]
      const { name, formula, total, rolls, modifier } = miss
      expect({ name, formula, total, rolls, modifier }).toEqual({
        name: 'Blight', formula: '8d8', total: 0, rolls: [], modifier: 0,
      })
      expect(miss.context.isAutoMiss).toBe(true)
      // rangeValidation.js:113/:137-140 — 30 ft range, long-range 60 ft. (saveDc in
      // the miss context: cla389:468 owns that byte; cached arm: golden row.)
      expect(miss.context.rangeReason).toBe('Out of range (200 ft > 60 ft)')
      // The save lane never dispatched: zero damage rolls, zero save rolls.
      expect(dice.rollExpression).not.toHaveBeenCalled()
      expect(dice.rollExpressionMaximized).not.toHaveBeenCalled()
    })
  })

  describe('empowered evocation bake (via hub, evocation school gate)', () => {
    it('bakes "+ 3 [Empowered Evocation]" into the rollDamage formula without mutating the spell and pays only the cast-event record on a reaction cast', async () => {
      const spell = hellishRebukeDisk()
      const snapshot = cloneDeep(spell)
      rider.getEmpoweredEvocationFeatures.mockReturnValue([{ name: 'Empowered Evocation' }])
      rider.getEmpoweredEvocationIntModifier.mockReturnValue(3)
      const ctx = makeCtx({
        playerStats: makePlayerStats({ spellAbilities: { toHit: 9, saveDc: 13, modifier: 3 } }),
      })

      const result = await executeSpellCast(spell, { slotLevel: 1, targetName: 'Goblin1' }, ctx)

      expect(result).toBeNull()
      expect(dice.rollExpression).toHaveBeenCalledTimes(1)
      expect(dice.rollExpression).toHaveBeenCalledWith('2d10 + 3 [Empowered Evocation]')
      expect(ctx.rollDamage).toHaveBeenCalledTimes(1)
      const { name, formula, total, rolls, modifier } = ctx.rollDamage.mock.calls[0][0]
      expect({ name, formula, total, rolls, modifier }).toEqual({
        name: 'Hellish Rebuke', formula: '2d10 + 3 [Empowered Evocation]', total: 10, rolls: [1, 2, 3, 4], modifier: 0,
      })
      const { context } = ctx.rollDamage.mock.calls[0][0]
      expect(context.saveDc).toBe(13)
      expect(context.damageType).toBe('Fire')
      expect(context.saveType).toBe('DEX')
      // Purity: the bake builds new strings; the spell payload is untouched.
      expect(spell).toEqual(snapshot)
      // Hellish Rebuke is '1 reaction' on disk — CLA-399 never arms Battle Magic.
      // PP169/#398 Wave 19: the cast-event record (executeSpellCast's campaign
      // lastSpellCast stamp at the central cast seam) is the ONLY write on this
      // lane now — the CLA-399 lastActionSpellCast stamp still never arms on a
      // reaction cast.
      expect(runtime.setRuntimeValue.mock.calls).toEqual([
        ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: 'TestWizard', spellName: 'Hellish Rebuke', round: 1 }), CAMPAIGN],
      ])
    })
  })

  describe('overchannel (via hub)', () => {
    // Roller formula ('2d10 [Overchannel Maximize]' through the maximized
    // roller, plain-roll denial) + the hub 0→1 write census:
    // aoeHealingSpecial.test.js:682; compute arithmetic + deny table:
    // damageCalculation.test.js:362; consumer context key-set:
    // savePath-single-target.test.js:227. This row keeps ONLY the hub-seam
    // contract: stored 2→3 single write BEFORE the damage roll, and the
    // compute output riding into handleSavePath opts as context bytes.
    it('arms overchannel from the disk passive at the hub: stored 2→3 single write before the damage roll, context bytes ride to rollDamage', async () => {
      const spell = hellishRebukeDisk()
      const ctx = makeCtx({
        playerStats: makePlayerStats({
          automation: { passives: [{ name: 'Overchannel', type: 'overchannel' }] },
        }),
      })
      runtime.getRuntimeValue.mockImplementation((_character, key) => {
        if (key === 'activeConditions' || key === 'targetEffects') return []
        if (key === 'Overchannel_useCount') return 2
        return undefined
      })

      await executeSpellCast(spell, { overchannel: true, slotLevel: 1, targetName: 'Goblin1' }, ctx)

      // Exact arithmetic 2→3, single write (damageCalculation.js:221-231);
      // the count is consumed at compute time, BEFORE damage lands.
      // PP169/#398 Wave 19: the cast-event record stamp leads the census
      // (executeSpellCast stamps it at the central cast seam, pre-dispatch).
      expect(runtime.setRuntimeValue.mock.calls).toEqual([
        ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: 'TestWizard', spellName: 'Hellish Rebuke', round: 1 }), CAMPAIGN],
        ['TestWizard', 'Overchannel_useCount', 3, CAMPAIGN],
      ])
      expect(runtime.setRuntimeValue.mock.invocationCallOrder[0])
        .toBeLessThan(ctx.rollDamage.mock.invocationCallOrder[0])
      const { context } = ctx.rollDamage.mock.calls[0][0]
      expect(context.overchannelActive).toBe(true)
      expect(context.overchannelUseCount).toBe(3)
      expect(context.overchannelSpellLevel).toBe(1)
    })
  })

  // Heal slot-null double-null guard (throw bytes + console tuple + the full
  // pre-throw census incl. the generic cast log spellLevel:0 shape) is owned
  // by spellCastService.healingEdgeCases.test.js:409 — strictly stronger,
  // never re-pinned here per the #1454 split table.

  describe('corrupt caster state — fix#126 loud DEGRADE (#1495)', () => {
    // null-continue branch owned by execution-early-resolutions.test.js:427;
    // the riders-alive/zero-writes/log census owned by
    // spellCastService.featureTriggers.test.js:400 (its savePath is MOCKED, so
    // it structurally cannot observe the rollDamage fold byte). This row keeps
    // ONLY what needs the REAL save lane: the LOUD resolver+hub-catch pair and
    // the metamagicHeighten:false degrade fold through a completed cast.
    it('degrades a corrupt non-null activeConditions LOUDLY to metamagicHeighten:false — the cast still lands through the real save lane', async () => {
      const spell = blightDisk()
      // S287 migration (strongest form): the corrupt-conditions throw is the
      // 2024 leg's resolver contract — and the resolver now GATES its reads on
      // the magical_ambush passive (a caster without it has no conditions read
      // to corrupt), so the caster carries the real passive + rules '2024'.
      // The 2024 caster routes lookupFullSpell to the 2024 dataset — the local
      // re-stub serves it (the file-wide stub pins the 5e master lane for the
      // other tests' fetch censuses).
      vi.stubGlobal('fetch', vi.fn((url) => {
        fetchCalls.push(url)
        if (url === '/data/spells.json') return Promise.resolve(jsonResponse(spells5e))
        if (url === '/data/2024/spells.json') return Promise.resolve(jsonResponse(spells2024))
        return Promise.reject(new Error(`unexpected fetch in master lane: ${url}`))
      }))
      const ctx = makeCtx({
        playerStats: makePlayerStats({
          rules: '2024',
          automation: { passives: [{ type: 'passive_rule', effect: 'magical_ambush' }] },
        }),
      })
      runtime.getRuntimeValue.mockImplementation((_character, key) => {
        if (key === 'activeConditions') return 'not-an-array'
        return undefined
      })

      const result = await executeSpellCast(spell, { slotLevel: 4, targetName: 'Goblin1' }, ctx)

      // No rejection — the resolver's LOUD guard byte then the hub catch byte,
      // and the Blight save lane completed.
      expect(result).toBeNull()
      expect(consoleErrorSpy.mock.calls.map(c => c[0])).toEqual([
        '[spellCast] casterConditions: activeConditions is not an array',
        '[spellCast] Magical Ambush resolution failed:',
      ])
      expect(ctx.rollDamage).toHaveBeenCalledTimes(1)
      // degraded fold byte — explicit false, never absent, never true
      expect(ctx.rollDamage.mock.calls[0][0].context.metamagicHeighten).toBe(false)
    })
  })
})
