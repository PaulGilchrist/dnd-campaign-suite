// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:46:35
// SHORT-REST BASE LANE (mirror of restRules-longRest.test.js): the generic
// null-everything batch — every SHORT_REST_RESOURCES key -> null in the ONE atomic
// setRuntimeBatch, alongside the HP byte and buff/condition clears — is this file's
// SINGLE registration-membership proof. All claNN echo-less SR lanes rest on it
// (cla140/cla096/cla099/cla130/cla048 single-key twins add nothing to the batch
// byte itself). Gate semantics are owned here: the skipAutoRecovery gate at
// restRules-shortRest.js (applyShortRest options destructure) wraps ONLY Arcane
// Recovery — one gate-discipline face
// with bait inside (slots stay spent) and outside (Font of Inspiration still writes).
// The crown also pins the unconditional per-rest seams the feature lanes never
// see: the combat-scoped clock sweep (per-creature seam law — ONLY the resting
// creature's clocks), the S316 Psychic Veil keyed ender, and the Boon of Fate
// latch reset.
// The three ruleset-gated re-arm latches (Dark One's Own Luck / Breath Weapon /
// War Priest) carry ONE consolidated CLA-130 contract — all three stay registered
// in LONG_REST_RESOURCES (a latch missing from every reset list dies permanently).
// Their SR-EXCLUSION side (no ride on the unconditional SHORT_REST_RESOURCES
// fan-out, which would re-arm the LR-only 2024 rows) is pinned BEHAVIORALLY by
// the gated 2024/non-owner arms in their describes — a leak fails those loudly,
// so no standalone static falsifiers remain. The War Priest TRIGGER disk-canon
// pin (S303) was removed from here — the bonus-action lane
// (bonusActionAttackHandler.test.js) owns that gate; reported for re-home.
// CLA-226 memorizeSpellUsedSinceRest and FT-046 inspiringLeaderUsedSinceRest are
// registered-generic null-flag twins folded INTO the full-set pattern's sibling lanes
// (restRules-shortRest.cla226-memorize-spell.test.js /
// restRules-shortRest.ft046-inspiring-leader.test.js — cited, not re-run). FS-010
// fighter numeric-overwrite of superiorityDice (addFighterResourceUpdates) vs
// the generic getShortRestResources null pre-set is
// owned by restRules-shortRest.superiorityFs010.test.js — not re-run here. The
// plain (non-modal) lane Font of Inspiration restore cited by
// restRules-shortRest.cla145-font-of-inspiration.test.js:14-15 lives in the crown
// it.each below (modal lane + honest-flag faces live there). Tireless SR exhaustion
// step-down is restRules-owned (exhaustionRules.test.js is the producer lane;
// tirelessHandler.test.js owns uses, not the rest seam).
// vitest-4 clearAllMocks RETAINS implementations — beforeEach re-seeds every store.
// No timers: applyShortRest advances state only when called.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyShortRest } from './restRules.js'
import { getShortRestResources, LONG_REST_RESOURCES } from './restRules-constants.js'
import { sweepRestClocks } from './zoneDurationClock.js'

// Mock dependencies
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeBatch: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}))

vi.mock('./expirations.js', () => ({
  clearAllExpirationEffects: vi.fn(),
}))

vi.mock('../../combat/conditions/exhaustionRules.js', () => ({
  getLevelAfterLongRest: vi.fn((level) => Math.max(0, level - 1)),
}))

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}))

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
}))

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  clearAllConcentrations: vi.fn(),
}))

vi.mock('../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js', () => ({
  grantCelestialResilience: vi.fn(() => null),
  // automation/index.js imports handle + confirm/skip statically — mock full surface
  handle: vi.fn(() => null),
  confirmCelestialResilience: vi.fn(() => null),
  skipCelestialResilience: vi.fn(() => null),
}))

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibility: vi.fn(),
  endGreaterInvisibility: vi.fn(),
}))

vi.mock('./zoneDurationClock.js', () => ({
  // restRules-shortRest.js + the restRules.js barrel's restRules-longRest.js
  // both import ONLY sweepRestClocks — the full surface of this seam.
  sweepRestClocks: vi.fn(() => Promise.resolve()),
}))

vi.mock('../features/psychicVeilService.js', () => ({
  endPsychicVeil: vi.fn(),
}))

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}))

// Import mocked functions for per-test customization
import { getRuntimeValue, setRuntimeBatch, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js'
import { clearAllExpirationEffects } from './expirations.js'
import { addEntry } from '../../../services/ui/logService.js'
import { getCombatSummary, setCombatSummaryCache } from '../../../services/encounters/combatData.js'
import { clearAllConcentrations } from '../../../services/combat/concentration/concentrationService.js'
import { grantCelestialResilience } from '../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js'
import { endInvisibility, endGreaterInvisibility } from '../features/invisibilityService.js'
import { endPsychicVeil } from '../features/psychicVeilService.js'
import * as storageService from '../../../services/ui/storage.js'

const CAMPAIGN = 'test-campaign'

function makeStats(overrides = {}) {
  return {
    name: 'Test Hero',
    hitPoints: 50,
    level: 5,
    proficiency: 3,
    class: { name: 'Fighter', hit_point_die: 'd10', class_levels: [{ level: 5, second_wind: 1 }] },
    abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Charisma', bonus: 2 }],
    ...overrides,
  }
}

function stubRuntime(map) {
  vi.mocked(getRuntimeValue).mockImplementation((_name, key) => (key in map ? map[key] : undefined))
}

// The batch of the (single) atomic write for the rest that just ran.
function batchUpdates() {
  const call = vi.mocked(setRuntimeBatch).mock.calls.at(-1)
  expect(call, 'applyShortRest must fire one atomic setRuntimeBatch').toBeTruthy()
  return call[1]
}

// Batch-byte assertion: the exact value, or honest ABSENCE when `want` is
// undefined — a fabricated undefined row would ride the SSE echo as a ghost key.
function expectBatchByte(updates, key, want) {
  if (want === undefined) {
    expect(updates, `${key} must stay absent — no fabricated row`).not.toHaveProperty(key)
  } else {
    expect(updates[key], `${key} batch byte`).toBe(want)
  }
}

function arcaneLogs() {
  return vi.mocked(addEntry).mock.calls
    .map(c => c[1])
    .filter(e => e && /^arcane_recovery_/.test(e.automationType || ''))
}

// A Wizard holding BOTH gated Arcane Recovery and the UNGATED CLA-145 special —
// the gate-discipline bait fixture for the crown test.
function arcaneBard(overrides = {}) {
  return makeStats({
    class: { name: 'Wizard' },
    level: 4,
    spellAbilities: { spell_slots_level_1: 4 },
    abilities: [{ name: 'Charisma', bonus: 3 }],
    automation: {
      passives: [
        { type: 'font_of_inspiration' },
        { type: 'resource_restoration', resourceKey: 'arcaneRecoveryLevels' },
      ],
    },
    ...overrides,
  })
}

function celestialStats(overrides = {}) {
  return makeStats({
    class: { name: 'Warlock', subclass: { name: 'Celestial Patron' }, major: { name: 'Celestial Patron' } },
    level: 6,
    abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Charisma', bonus: 4 }],
    specialActions: [{ name: 'Celestial Resilience' }],
    ...overrides,
  })
}

// Mirrors SHORT_REST_TARGET_EFFECT_CLEAR_KEYS (restRules-shortRest.js) —
// membership proof: every registered key must be swept, each in its own
// skipSync=true read/filter/write cycle after the batch. GX1=A (lane GY
// 2026-11-30): the foresight multi-key row joined — Foresight authors
// '8 hours' concentration FALSE, hour-scale rung 'rest' ⇒ a SHORT rest
// clears the set exactly like the long-rest lane (whichever rest first).
// GX5 (lane G12a): starry_form moved out of the summon-row filter into
// the CLEAR_KEYS idiom on both rest lanes — it rides this mirror too.
const SR_TARGET_EFFECT_KEYS = [
  'clairvoyant_combatant', 'pass_without_trace_bonus', 'blur', 'regenerate',
  'beacon_of_hope', 'resistance_damage_reduction', 'resistance_save_bonus',
  'barkskin', 'enhance_ability',
  'circle_of_power',
  'foresight', 'advantage_attacks', 'advantage_saves', 'advantage_abilities',
  'starry_form',
]

describe('applyShortRest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // vitest-4 re-seed: clearAllMocks retains implementations — restore the
    // undefined/empty baseline every lane relies on.
    stubRuntime({})
    vi.mocked(getCombatSummary).mockReturnValue(null)
    vi.mocked(getAllStoreKeys).mockReturnValue([])
    vi.mocked(addEntry).mockReturnValue(Promise.resolve({}))
    vi.mocked(grantCelestialResilience).mockReturnValue(null)
  })

  describe('atomic batch + skipAutoRecovery gate discipline', () => {
    it.each([
      ['plain lane: gate open — Arcane Recovery recovers and consumes budget; stored HP survives unhealed', undefined, 30, 2, 0, 1],
      // storedHp unset here: the modal lane carries the max-HP default through.
      ['modal lane (skipAutoRecovery:true): Arcane Recovery stays behind the gate; ungated Font of Inspiration still writes', { skipAutoRecovery: true }, null, undefined, undefined, 0],
    ])('%s', async (_desc, options, storedHp, wantSlot, wantBudget, wantArcaneLogs) => {
      stubRuntime({
        bardicInspirationUses: 0,
        spell_slots_level_1: 0,
        ...(storedHp != null ? { currentHitPoints: storedHp } : {}),
      })
      const result = await applyShortRest(arcaneBard(), CAMPAIGN, options)

      // ONE atomic write for the whole rest — a second batch would SSE-echo.
      expect(setRuntimeBatch).toHaveBeenCalledTimes(1)
      const updates = batchUpdates()
      // No free HP at a short rest: stored HP is carried through; unset defaults to max.
      expect(updates.currentHitPoints).toBe(storedHp ?? 50)

      // Registration-membership proof: every SHORT_REST_RESOURCES key null-re-armed
      // in this batch (all claNN echo-less SR lanes rest on this loop).
      for (const key of getShortRestResources()) {
        expect(updates, `${key} must be null-re-armed in the batch`).toHaveProperty(key, null)
      }
      // Buffs/conditions cleared in the SAME atomic write (SSE echo correctness).
      expect(updates.activeBuffs).toEqual([])
      expect(updates.activeConditions).toEqual([])
      expect(updates.activeConditionMeta).toEqual({})
      // Boon of Fate recharges on a short rest (boonOfFateHandler's refusal
      // text: "recharges on Initiative or a Short or Long Rest") — the latch
      // resets in the batch (the LR lane pins the same latch at long rest).
      expect(updates.boonOfFateUsed).toBe(false)

      // Bait OUTSIDE the gate (CLA-145): CHA max restore rides every lane, and
      // the honest label reports the actual below-max write.
      expect(updates.bardicInspirationUses).toBe(3)
      expect(result.fontOfInspirationRestored).toBe(true)

      // Bait INSIDE the gate (CLA-011): slots/budget/logs only move when gate open.
      expectBatchByte(updates, 'spell_slots_level_1', wantSlot)
      expectBatchByte(updates, 'arcaneRecoveryLevels', wantBudget)
      expect(arcaneLogs()).toHaveLength(wantArcaneLogs)

      // Combat-scoped clock seam (owner ruling 2026-11-10 per-creature seam
      // law): a rest sweeps ONLY the resting creature's clocks, pre-batch.
      expect(sweepRestClocks).toHaveBeenCalledWith(CAMPAIGN, 'short', 'Test Hero')
      // S316: Psychic Veil's rest-end rides its own keyed ender — the same
      // not-expiration-managed family as the invisibility legs below.
      expect(endPsychicVeil).toHaveBeenCalledWith('Test Hero', CAMPAIGN, 'target finished a rest')

      // Standalone post-batch housekeeping.
      expect(setRuntimeValue).toHaveBeenCalledWith('Test Hero', 'resistanceUsedThisTurn', null, CAMPAIGN)
      expect(clearAllExpirationEffects).toHaveBeenCalledWith('Test Hero', CAMPAIGN, 'shortRest')
      expect(clearAllConcentrations).toHaveBeenCalledWith(CAMPAIGN, 'Test Hero')
      expect(endInvisibility).not.toHaveBeenCalled()
      expect(endGreaterInvisibility).not.toHaveBeenCalled()
      expect(result.celestialResilienceAllies).toBeNull()
    })
  })

  describe('class numeric pool recharge (Fighter Second Wind / Barbarian 2024 Rage)', () => {
    function barbarian(rules) {
      return makeStats({
        class: { name: 'Barbarian', class_levels: [{ level: 5, rages: 2 }] },
        ...(rules ? { rules } : {}),
      })
    }

    it.each([
      ['Second Wind spent recharges exactly one use', makeStats(), 'secondWindUses', 0, 'secondWindUses', 1],
      ['Second Wind at max writes nothing', makeStats(), 'secondWindUses', 1, 'secondWindUses', undefined],
      // fix bug-5e-fighter-extra-attacks-second-wind-zeroed: the 5e max comes
      // from the shared resolver's 5e canon (one use at every level), not from
      // a table column the 5e table never had — a missing row no longer means
      // no recharge.
      ['no class_levels table still recharges the 5e single use', makeStats({ class: { name: 'Fighter' } }), 'secondWindUses', 0, 'secondWindUses', 1],
      ['Barbarian 2024 Rage recharges one use on a short rest', barbarian('2024'), 'ragePoints', 1, 'ragePoints', 2],
      ['Barbarian 2024 Rage at max writes nothing', barbarian('2024'), 'ragePoints', 2, 'ragePoints', undefined],
      ['5e Barbarian has no short-rest rage recharge', barbarian('5e'), 'ragePoints', 1, 'ragePoints', undefined],
    ])('%s', async (_desc, stats, stubKey, stubVal, byteKey, want) => {
      stubRuntime({ [stubKey]: stubVal })
      await applyShortRest(stats, CAMPAIGN)
      expectBatchByte(batchUpdates(), byteKey, want)
    })
  })

  // Owner ruling (gated addendum 6 → SESSION 25 wave 5): the 5e Dark One's
  // Own Luck row ("...until you finish a short or long rest") gains a
  // short-rest re-arm — the ruleset-gated owned-only helper
  // (addDarkOnesLuckShortRestReArm), NOT SHORT_REST_RESOURCES (that fans out
  // unconditionally; the 2024 row is LR-only "Regain on Long Rest"). The 2024
  // arm below is the strongest-form proof: if the key ever leaks into the
  // unconditional array, that arm fails.
  //
  // CLA-130 registration contract for ALL THREE gated re-arm latches below
  // (Dark One's Own Luck / Breath Weapon / War Priest): the LONG_REST_RESOURCES
  // superset must own each one — a latch missing from every reset list dies
  // permanently. This replaces the three per-block static membership
  // falsifiers: the SR-exclusion side is pinned behaviorally by the gated
  // 2024/non-owner arms (a SHORT_REST_RESOURCES leak fails them loudly).
  it('CLA-130: all three gated re-arm latches stay registered in LONG_REST_RESOURCES', () => {
    expect(LONG_REST_RESOURCES).toContain('darkOnesLuckUses')
    expect(LONG_REST_RESOURCES).toContain('breathWeaponUses')
    expect(LONG_REST_RESOURCES).toContain('warPriestUses')
  })

  describe('Dark One\'s Own Luck 5e short-rest re-arm', () => {
    function fiendWarlock(overrides = {}) {
      return makeStats({
        rules: '5e',
        class: { name: 'Warlock', major: { name: 'Fiend' }, subclass: {} },
        level: 6,
        _trackedResources: { darkOnesLuckUses: { current: 0, max: 1 } },
        ...overrides,
      })
    }

    it.each([
      ['5e Fiend owner: spent uses null-re-arm in the atomic batch', fiendWarlock(), null],
      ['2024 Fiend owner: no short-rest re-arm (LR-only row)', fiendWarlock({ rules: '2024' }), undefined],
      ['5e non-Fiend warlock: no ghost row (owned-only GATED gate)', fiendWarlock({ _trackedResources: {} }), undefined],
      ['5e warlock with no load-baked mirror: no ghost row', fiendWarlock({ _trackedResources: undefined }), undefined],
    ])('%s', async (_desc, stats, want) => {
      stubRuntime({ darkOnesLuckUses: 0 })
      await applyShortRest(stats, CAMPAIGN)
      expectBatchByte(batchUpdates(), 'darkOnesLuckUses', want)
    })
  })

  // S294: the 5e Dragonborn Breath Weapon row authors recharge:'short_rest'
  // ("...you cannot use it again until you complete a short or long rest") but
  // its latch was LONG_REST_RESOURCES-only, so a short rest left it spent.
  // The fix is the ruleset-gated owned-only helper (addBreathWeaponShortRest-
  // ReArm), NOT SHORT_REST_RESOURCES: both rulesets derive the SAME key
  // ('breathWeaponUses' — pinned by the saveAttackHandler writer lane) and
  // that array fans out unconditionally, which would re-arm the 2024 LR-only
  // row too. Same shape + same falsifier as the Dark One's Own Luck block
  // above (2024 arm + the consolidated CLA-130 contract).
  describe('S294 Dragonborn Breath Weapon 5e short-rest re-arm', () => {
    const LATCH = 'breathWeaponUses'

    function dragonborn(rules, recharge) {
      return makeStats({
        rules,
        race: { name: 'Dragonborn', traits: [{ name: 'Breath Weapon', automation: { uses: 1, recharge } }] },
      })
    }

    it('disk canon: the 5e races.json row authors short_rest and the 2024 row long_rest — the divergence the gate reads', () => {
      const read = (file, raceName) => {
        const races = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'))
        const list = Array.isArray(races) ? races : races.races || []
        const race = list.find(r => r?.name === raceName)
        return race.traits.find(t => t?.name === 'Breath Weapon')?.automation
      }

      // The rest clause on disk is what makes the SR re-arm correct — if either
      // row's recharge narrows/widens, this pin forces the helper to be
      // re-adjudicated rather than silently drifting from the book.
      expect(read('public/data/races.json', 'Dragonborn').recharge).toBe('short_rest')
      expect(read('public/data/2024/races.json', 'Dragonborn').recharge).toBe('long_rest')
    })

    it.each([
      ['5e Dragonborn: spent breath null-re-arms in the atomic batch', dragonborn('5e', 'short_rest'), null],
      ['2024 Dragonborn: NO short-rest re-arm (LR-only row)', dragonborn('2024', 'long_rest'), undefined],
      ['5e Dragonborn with no Breath Weapon trait: no ghost row', makeStats({ race: { name: 'Dragonborn', traits: [] } }), undefined],
      ['non-Dragonborn: no ghost row', makeStats({ race: { name: 'Human', traits: [] } }), undefined],
    ])('%s', async (_desc, stats, want) => {
      stubRuntime({ [LATCH]: 0 })
      await applyShortRest(stats, CAMPAIGN)
      expectBatchByte(batchUpdates(), LATCH, want)
    })
  })

  // S300 re-audit (owner doctrine 2026-12-23 — "never defer a book-true
  // deviation"): the two 2024 short-rest recovery pools.
  //
  // (1) "Regain ONE expended use on a Short Rest" — 2024 Channel Divinity
  // (Cleric/Paladin) + Wild Shape (Druid). Book across mirrors (dnd2024.wikidot
  // / Roll20 Compendium / dnd-wiki / PocketDM / the FoundryVTT official 2024
  // SRD pack, which encodes recovery [lr→recoverAll, sr→formula '1']): "You
  // regain one of its expended uses when you finish a Short Rest, and you
  // regain all expended uses when you finish a Long Rest." The 2014 rows are
  // FULL-regain at a short rest (Cleric CD: "When you finish a short or long
  // rest, you regain your expended uses"; Wild Shape: "You regain expended
  // uses when you finish a short or long rest" — wikidot-verified), so the
  // unconditional null stays correct for 5e; the 2024 face overwrites with the
  // book's +1 capped at max (add2024OneUseShortRestRecharge).
  //
  // (2) War Priest's short-rest recharge is 2024-ONLY — the key LEFT
  // SHORT_REST_RESOURCES (unconditional fan-out, CLA-048 law) and rides
  // addWarPriestShortRestReArm instead. 2014 PHB p.63: "You regain all
  // expended uses when you finish a long rest" (LR-only).
  describe('S300 2024 one-use-on-SR pools + War Priest gated recharge', () => {
    const CD = 'channelDivinityCharges'
    const WS = 'wildShapeUses'

    // Recursive feature finder — the disk-canon pins tie to the RIGHT feature
    // row (class objects nest class_levels / subclasses / majors).
    function findFeature(node, name) {
      if (Array.isArray(node)) {
        for (const item of node) {
          const hit = findFeature(item, name)
          if (hit) return hit
        }
        return null
      }
      if (node && typeof node === 'object') {
        if (node.name === name && (node.description || node.automation)) return node
        for (const value of Object.values(node)) {
          const hit = findFeature(value, name)
          if (hit) return hit
        }
      }
      return null
    }

    const classOf = (file, name) => {
      const data = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'))
      const list = Array.isArray(data) ? data : data.classes || []
      return list.find(c => c?.name === name)
    }

    it('disk canon: the 2024 rows carry the one-use-on-SR clause and the 2014 rows the full-regain clause — the divergence the gate reads', () => {
      // If either edition's clause narrows/widens, this pin forces the helper
      // to be re-adjudicated rather than silently drifting from the book.
      expect(findFeature(classOf('public/data/2024/classes.json', 'Cleric'), 'Channel Divinity').description)
        .toContain('You regain one of its expended uses when you finish a Short Rest')
      expect(findFeature(classOf('public/data/2024/classes.json', 'Druid'), 'Wild Shape').description)
        .toContain('You regain one expended use when you finish a Short Rest')
      expect(findFeature(classOf('public/data/classes.json', 'Cleric'), 'Channel Divinity').description)
        .toContain('When you finish a short or long rest, you regain your expended uses')
      expect(findFeature(classOf('public/data/classes.json', 'Druid'), 'Wild Shape').description)
        .toContain('You regain expended uses when you finish a short or long rest')
    })

    it('disk canon: War Priest recharge — 2024 short-or-long, 2014 long-rest-only, and the 5e row declares the uses economy on the seeded key', () => {
      const wp2024 = findFeature(classOf('public/data/2024/classes.json', 'Cleric'), 'War Priest')
      const wp5e = findFeature(classOf('public/data/classes.json', 'Cleric'), 'War Priest')
      expect(wp2024.automation.recharge).toBe('short_or_long_rest')
      expect(wp5e.automation.recharge).toBe('long_rest')
      // The 5e row (S300 build) declares the same uses economy the 2024 row
      // rides: WIS-mod floor-1 expression on the trackedResources-seeded key.
      expect(wp5e.automation.resourceKey).toBe('warPriestUses')
      expect(wp5e.automation.uses_expression).toBe('WIS modifier_min_1')
    })

    // (The S303 War Priest TRIGGER disk-canon pin — 2014 row declares
    // after_attack_action, 2024 row none — was removed from this file: the
    // trigger is the bonus-action lane's gate, owned by
    // bonusActionAttackHandler.test.js, not the rest seam.)

    function clericWithCD(overrides = {}) {
      return makeStats({
        class: { name: 'Cleric', major: { name: 'Life Domain' } },
        level: 6,
        _trackedResources: { [CD]: { current: 1, max: 2 } },
        ...overrides,
      })
    }

    it.each([
      ['2024 Cleric CD 1/2 → the book\'s +1 capped at max', clericWithCD({ rules: '2024' }), { [CD]: 1 }, 2],
      ['2024 Cleric CD 0/2 → regains exactly ONE', clericWithCD({ rules: '2024' }), { [CD]: 0 }, 1],
      ['2024 Cleric CD at max → the null fan-out stands (nothing to regain)', clericWithCD({ rules: '2024' }), { [CD]: 2 }, null],
      ['5e Cleric CD 0/2 → the null fan-out stands (2014: FULL regain at a short rest)', clericWithCD({ rules: '5e' }), { [CD]: 0 }, null],
      ['2024 non-owner → the null fan-out stands (owned-only gate, no overwrite)', clericWithCD({ rules: '2024', _trackedResources: {} }), { [CD]: 0 }, null],
    ])('%s', async (_desc, stats, stub, want) => {
      stubRuntime(stub)
      await applyShortRest(stats, CAMPAIGN)
      expectBatchByte(batchUpdates(), CD, want)
    })

    it('2024 Druid Wild Shape 0/2 → regains exactly ONE on a short rest', async () => {
      stubRuntime({ [WS]: 0 })
      await applyShortRest(makeStats({
        rules: '2024',
        class: { name: 'Druid', major: { name: 'Moon' } },
        level: 5,
        _trackedResources: { [WS]: { current: 0, max: 2 } },
      }), CAMPAIGN)
      expect(batchUpdates()[WS]).toBe(1)
    })

    function warCleric(overrides = {}) {
      return makeStats({
        class: { name: 'Cleric', major: { name: 'War' } },
        level: 1,
        _trackedResources: { warPriestUses: { current: 0, max: 3 } },
        ...overrides,
      })
    }

    it.each([
      ['2024 Cleric owner: spent War Priest uses null-re-arm in the atomic batch', warCleric({ rules: '2024' }), null],
      ['5e Cleric owner: NO short-rest re-arm (2014 book: "when you finish a long rest")', warCleric({ rules: '5e' }), undefined],
      ['2024 non-Cleric: no ghost row (owned-only gate)', warCleric({ rules: '2024', _trackedResources: {} }), undefined],
    ])('%s', async (_desc, stats, want) => {
      stubRuntime({ warPriestUses: 0 })
      await applyShortRest(stats, CAMPAIGN)
      expectBatchByte(batchUpdates(), 'warPriestUses', want)
    })
  })

  describe('CLA-011 Arcane Recovery budget model', () => {
    // lv4 wizard: full budget = ceil(4/2) = spell-slot LEVELS, not slot count.
    const wizard = (spellAbilities) => arcaneBard({ automation: { passives: [{ type: 'resource_restoration', resourceKey: 'arcaneRecoveryLevels' }] }, spellAbilities })

    it.each([
      ['fresh budget spends on consumed lv1 slots (2x lv1, budget -> 0, applied log)', { spell_slots_level_1: 0 }, { spell_slots_level_1: 4 }, 2, 0, 'arcane_recovery_applied'],
      ['manual partial budget (1) caps recovery at one lv1 slot', { spell_slots_level_1: 0, arcaneRecoveryLevels: 1 }, { spell_slots_level_1: 4 }, 1, 0, 'arcane_recovery_applied'],
      ['consumed budget (0) refuses — zero slot writes + refusal log', { spell_slots_level_1: 0, arcaneRecoveryLevels: 0 }, { spell_slots_level_1: 4 }, undefined, undefined, 'arcane_recovery_refused'],
      ['level cost, not slot count: 1 consumed lv2 slot spends the whole 2-level budget', { spell_slots_level_2: 1 }, { spell_slots_level_2: 3 }, 2, 0, 'arcane_recovery_applied'],
      ['all slots full — nothing recovered, budget NOT consumed, no logs', { spell_slots_level_1: 4 }, { spell_slots_level_1: 4 }, undefined, undefined, null],
    ])('%s', async (_desc, stored, spellAbilities, wantLv1or2, wantBudget, wantLogType) => {
      stubRuntime(stored)
      await applyShortRest(wizard(spellAbilities), CAMPAIGN)

      const updates = batchUpdates()
      const slotKey = stored.spell_slots_level_2 != null ? 'spell_slots_level_2' : 'spell_slots_level_1'
      expectBatchByte(updates, slotKey, wantLv1or2)
      expectBatchByte(updates, 'arcaneRecoveryLevels', wantBudget)
      const logs = arcaneLogs()
      expect(logs).toHaveLength(wantLogType ? 1 : 0)
      if (wantLogType) {
        expect(logs[0].automationType).toBe(wantLogType)
        if (wantLogType === 'arcane_recovery_applied') {
          expect(logs[0].description).toContain(`level ${stored.spell_slots_level_2 != null ? 2 : 1}`)
        }
      }
    })
  })

  describe('Warlock Pact Magic', () => {
    it.each([
      ['restores every spell slot level to max when all spent', { spell_slots_level_1: 0, spell_slots_level_2: 0 }, 2, 3],
      ['refreshes only the spent level — full levels stay untouched', { spell_slots_level_1: 2, spell_slots_level_2: 0 }, undefined, 3],
      ['branch bait: non-Warlock spends slots but Pact Magic never writes', { spell_slots_level_1: 0 }, undefined, undefined],
    ])('%s', async (_desc, stored, wantLv1, wantLv2) => {
      stubRuntime(stored)
      const isWarlock = wantLv1 !== undefined || wantLv2 !== undefined
      const stats = makeStats({
        class: { name: isWarlock ? 'Warlock' : 'Fighter' },
        level: 5,
        spellAbilities: { spell_slots_level_1: 2, spell_slots_level_2: 3 },
      })
      await applyShortRest(stats, CAMPAIGN)

      const updates = batchUpdates()
      expectBatchByte(updates, 'spell_slots_level_1', wantLv1)
      expectBatchByte(updates, 'spell_slots_level_2', wantLv2)
    })
  })

  describe('per-feature tracking reset', () => {
    it('nulls Signature Spell / Savant per-spell used flags and Improved Warding Flare uses', async () => {
      stubRuntime({
        SignatureSpells_selection: ['Fireball', 'Counterspell'],
        _Evocation_Savant_selection: ['Fireball'],
        _Illusion_Savant_selection: ['Major Image'],
      })
      await applyShortRest(makeStats({
        // Improved Warding Flare is read from TOP-level specialActions (:442).
        specialActions: [{ name: 'Improved Warding Flare' }],
        automation: {
          specialActions: [{ type: 'signature_spells' }],
          passives: [
            { type: 'passive_rule', effect: 'evocation_savant' },
            { type: 'passive_rule', effect: 'illusion_savant' },
          ],
        },
      }), CAMPAIGN)

      const updates = batchUpdates()
      expect(updates.SignatureSpells_Fireball_used).toBeNull()
      expect(updates.SignatureSpells_Counterspell_used).toBeNull()
      expect(updates._Evocation_Savant_Fireball_used).toBeNull()
      expect(updates._Illusion_Savant_Major_Image_used).toBeNull()
      expect(updates.wardingFlareUses).toBeNull()

      // Branch bait: holder WITHOUT a stored selection fabricates no used-flag bytes.
      stubRuntime({})
      await applyShortRest(makeStats({
        automation: {
          specialActions: [{ type: 'signature_spells' }],
          passives: [{ type: 'passive_rule', effect: 'evocation_savant' }],
        },
      }), CAMPAIGN)
      const emptyUpdates = batchUpdates()
      expect(Object.keys(emptyUpdates).filter(k => k.includes('SignatureSpells') || k.includes('Savant'))).toEqual([])
    })
  })

  describe('buff/condition handling', () => {
    it('preserves Mage Armor and Wild Shape (CLA-391: SR re-arms uses, does not end the form), clears the rest', async () => {
      const mageArmor = { name: 'Mage Armor' }
      const wildShape = { name: 'Wild Shape', effect: 'shape_shift' }
      stubRuntime({ activeBuffs: [mageArmor, wildShape, { name: 'Shield' }] })
      await applyShortRest(makeStats({ class: { name: 'Druid' } }), CAMPAIGN)

      expect(batchUpdates().activeBuffs).toEqual([mageArmor, wildShape])
    })

    it('clears Vow of Enmity state and strips the vow buff from its target only when a target exists', async () => {
      stubRuntime({
        vowOfEnmityTarget: 'Enemy1',
        activeBuffs: [{ effect: 'vow_of_enmity' }, { effect: 'haste' }],
      })
      await applyShortRest(makeStats(), CAMPAIGN)

      // Target-side write is arity-4 (no skipSync) and keeps the other buffs.
      // fix#354(b) site 1/4 valid-arm: validate-first keeps filter+write VERBATIM.
      expect(setRuntimeValue).toHaveBeenCalledWith('Enemy1', 'activeBuffs', [{ effect: 'haste' }], CAMPAIGN)
      // Self-side latches null in the batch.
      const updates = batchUpdates()
      expect(updates.vowOfEnmityTarget).toBeNull()
      expect(updates.vowOfEnmityCostPaid).toBeNull()

      // Branch bait: no vow target — latches still null, no NEW target writes.
      const enemyWritesBefore = vi.mocked(setRuntimeValue).mock.calls.filter(c => c[0] === 'Enemy1').length
      stubRuntime({})
      await applyShortRest(makeStats(), CAMPAIGN)
      expect(vi.mocked(setRuntimeValue).mock.calls.filter(c => c[0] === 'Enemy1')).toHaveLength(enemyWritesBefore)
      expect(batchUpdates().vowOfEnmityTarget).toBeNull()
    })

    // fix#354(b) site 1/4 non-array-store arms (unguarded-filtered-activeBuffs-
    // rewrite class, fix#337S stamp ledger :1817): invalid store -> LOUD
    // console.error + ZERO activeBuffs writes to the target; the self-side
    // batch latches stay nulled (unrelated key, unchanged behavior). Pre-fix
    // `|| []` wrote [] over a missing store and TypeError'd mid-rewrite on
    // non-array truthy.
    it.each([
      ['missing (undefined) store', undefined],
      ['non-array truthy store', { nope: true }],
    ])('vow target with %s: LOUD console.error + ZERO Enemy1 writes, self latches still null', async (_desc, stored) => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(getRuntimeValue).mockImplementation((n, key) => {
        if (key === 'vowOfEnmityTarget') return 'Enemy1'
        if (key === 'activeBuffs') return n === 'Enemy1' ? stored : []
        return undefined
      })
      await applyShortRest(makeStats(), CAMPAIGN)
      expect(consoleSpy).toHaveBeenCalledWith(
        '[restRules] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:',
        'Enemy1', stored,
      )
      expect(vi.mocked(setRuntimeValue).mock.calls.filter(c => c[0] === 'Enemy1')).toHaveLength(0)
      const updates = batchUpdates()
      expect(updates.vowOfEnmityTarget).toBeNull()
      expect(updates.vowOfEnmityCostPaid).toBeNull()
      consoleSpy.mockRestore()
    })
  })

  describe('campaign targetEffects clearing', () => {
    it('runs both clear lanes: the summon-field lane (no skipSync) and the per-key lane (skipSync=true), sparing survivors', async () => {
      const globe = { effect: 'globe_barrier', target: 'Test Hero', source: 'Test Hero' }
      const clairvoyant = { effect: 'clairvoyant_combatant', target: 'Test Hero', source: 'Test Hero' }
      const haste = { effect: 'haste', target: 'Test Hero', source: 'Test Hero' }
      const foreignGlobe = { effect: 'globe_barrier', target: 'Other', source: 'Other' }
      stubRuntime({ targetEffects: [globe, clairvoyant, haste, foreignGlobe] })
      await applyShortRest(makeStats(), CAMPAIGN)

      // Summon-field lane (:334) filters the resting creature's globe_barrier
      // out and writes WITHOUT skipSync. Per-creature seam law (owner ruling
      // 2026-11-10): a globe another creature maintains survives this rest.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign', 'targetEffects', [clairvoyant, haste, foreignGlobe], CAMPAIGN,
      )
      // Per-key lane (:378) clears the resting creature's clairvoyant_combatant
      // WITH skipSync=true — re-posting the SSE-echoed row would loop.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign', 'targetEffects', [globe, haste, foreignGlobe], CAMPAIGN, true,
      )
    })

    it.each(SR_TARGET_EFFECT_KEYS)('clears registered key %s involving the resting creature, keeps survivors', async (effectKey) => {
      const mine = { effect: effectKey, target: 'Test Hero', source: 'Test Hero' }
      const foreign = { effect: effectKey, target: 'Other', source: 'Other' }
      const haste = { effect: 'haste', target: 'Test Hero', source: 'Test Hero' }
      stubRuntime({ targetEffects: [mine, foreign, haste] })
      await applyShortRest(makeStats(), CAMPAIGN)

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign', 'targetEffects', [foreign, haste], CAMPAIGN, true,
      )
    })

    it('stateful drain: the blur row AND the foresight multi-key row clear sequentially against live state; foreign rows byte-untouched, same-caster unrelated row survives', async () => {
      // Mirror of the long-rest lane's stateful proof (restRules-longRest-
      // special.test.js residue proof). TWO matching rows in ONE rest (blur,
      // then the foresight multi-key row carrying 'foresight' + the three
      // advantage_* carriers) prove the loop re-reads the bucket EVERY cycle:
      // a hoisted/stale read would let the second write resurrect the first
      // row's drained rows — no single-matching-row fixture can catch that.
      // Rows on OTHER creatures survive (per-creature seam law), as does the
      // same-caster unrelated row.
      const owned = (effect) => ({ effect, target: 'Test Hero', source: 'Wizard' })
      const foreignSet = (effect) => ({ effect, target: 'Other', source: 'Wizard' })
      const unrelated = { effect: 'bless', target: 'Test Hero', source: 'Cleric' }
      let tes = [
        owned('blur'),
        owned('foresight'), owned('advantage_attacks'), owned('advantage_saves'), owned('advantage_abilities'),
        foreignSet('foresight'), foreignSet('advantage_attacks'), foreignSet('advantage_saves'), foreignSet('advantage_abilities'),
        unrelated,
      ]
      vi.mocked(getRuntimeValue).mockImplementation((_name, key) => (key === 'targetEffects' ? tes : undefined))
      vi.mocked(setRuntimeValue).mockImplementation((name, key, value) => {
        if (name === 'campaign' && key === 'targetEffects') tes = value
      })
      await applyShortRest(makeStats(), CAMPAIGN)
      expect(tes).toEqual([
        foreignSet('foresight'), foreignSet('advantage_attacks'), foreignSet('advantage_saves'), foreignSet('advantage_abilities'),
        unrelated,
      ])
    })
  })

  describe('regenerateActive clearing', () => {
    it('clears regenerateActive and restores full HP for the RESTING creature only (per-creature seam law)', async () => {
      vi.mocked(getRuntimeValue).mockImplementation((name, key) => {
        if (key === 'regenerateActive') return name === 'Test Hero'
        if (key === 'hitPoints') return name === 'Test Hero' ? 50 : 77
        return undefined
      })
      await applyShortRest(makeStats(), CAMPAIGN)

      expect(setRuntimeValue).toHaveBeenCalledWith('Test Hero', 'regenerateActive', false, CAMPAIGN)
      expect(setRuntimeValue).toHaveBeenCalledWith('Test Hero', 'currentHitPoints', 50, CAMPAIGN)
      // Another regenerator is untouched — their rest is their own seam.
      expect(vi.mocked(setRuntimeValue).mock.calls.filter(c => c[1] === 'regenerateActive')).toEqual([
        ['Test Hero', 'regenerateActive', false, CAMPAIGN],
      ])
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Char2', 'currentHitPoints', 77, CAMPAIGN)
    })
  })

  describe('invisibility clearing', () => {
    it.each([
      ['Invisibility', '_activeInvisibility_Test Hero', endInvisibility, endGreaterInvisibility],
      ['Greater Invisibility', '_activeGreaterInvisibility_Test Hero', endGreaterInvisibility, endInvisibility],
    ])('ends %s on the resting target and clears the campaign caster key', async (_desc, key, endFn, otherEndFn) => {
      stubRuntime({ [key]: 'Caster1' })
      await applyShortRest(makeStats(), CAMPAIGN)

      expect(endFn).toHaveBeenCalledWith('Test Hero', CAMPAIGN, 'target finished a rest')
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', key, null, CAMPAIGN)
      expect(otherEndFn).not.toHaveBeenCalled()
    })
  })

  describe('Celestial Resilience', () => {
    it('grants self temp HP (level + CHA) as batch byte with a temp_hp row log, and a failed log never aborts the rest', async () => {
      stubRuntime({ tempHp: 5 })
      const result = await applyShortRest(celestialStats(), CAMPAIGN)

      // 6 + 4 = 10; replace-if-larger lives in tempHpService, this pins the rest byte.
      expect(batchUpdates().tempHp).toBe(10)
      // #7 (owner ruling 2026-12-20 W-LOGFAMILY): the temp-HP grant rides the
      // dedicated temp_hp row class — canonical stamps targetName/amount/
      // sourceName (temp HP is neither the heal hp_change family nor a bare
      // ability_use).
      expect(addEntry).toHaveBeenCalledWith(
        CAMPAIGN,
        expect.objectContaining({
          type: 'temp_hp',
          targetName: 'Test Hero',
          amount: 10,
          sourceName: 'Celestial Resilience',
          description: expect.stringContaining('10 temporary hit points'),
        }),
      )
      expect(result.celestialResilienceAllies).toBeNull()
      // No combat summary (:295 early return) — the ally grant handler never runs.
      expect(grantCelestialResilience).not.toHaveBeenCalled()

      // Log rejection is swallowed by the .catch — the rest must still complete.
      vi.mocked(addEntry).mockRejectedValue(new Error('Log failed'))
      const resilient = await applyShortRest(celestialStats(), CAMPAIGN)
      expect(batchUpdates().tempHp).toBe(10)
      expect(clearAllExpirationEffects).toHaveBeenCalledWith('Test Hero', CAMPAIGN, 'shortRest')
      expect(resilient.celestialResilienceAllies).toBeNull()
    })

    it.each([
      ['allies granted: payload reshaped to modal contract (maxAllies -> maxTargets)',
        { allyTempHp: 5, allies: [{ name: 'Ally1', type: 'player' }], selfTempHp: 10, maxAllies: 5 },
        { creatureTargets: [{ name: 'Ally1', type: 'player' }], allyTempHp: 5, selfTempHp: 10, maxTargets: 5 }],
      ['no allies: null payload, self batch byte still lands',
        null, null],
    ])('%s', async (_desc, grantReturn, wantAllies) => {
      stubRuntime({ tempHp: 5 })
      vi.mocked(getCombatSummary).mockReturnValue({ creatures: [] })
      vi.mocked(grantCelestialResilience).mockResolvedValue(grantReturn)
      const stats = celestialStats()
      const result = await applyShortRest(stats, CAMPAIGN)

      expect(grantCelestialResilience).toHaveBeenCalledWith(stats, CAMPAIGN, 'short_rest')
      expect(result.celestialResilienceAllies).toEqual(wantAllies)
      expect(batchUpdates().tempHp).toBe(10)
    })

    it('throws before any write when level is missing, and aborts without a partial batch', async () => {
      await expect(applyShortRest(celestialStats({ level: null }), CAMPAIGN))
        .rejects.toThrow('playerStats.level is required')
      await expect(applyShortRest(arcaneBard({ level: null }), CAMPAIGN))
        .rejects.toThrow('playerStats.level is required')

      // Both throws precede setRuntimeBatch (:453/:476 vs :487) — no partial state.
      expect(setRuntimeBatch).not.toHaveBeenCalled()
    })

    // Class A (modifier-laundering family) regression: the retired `?.bonus || 0` tail
    // laundered a corrupt/missing Charisma row into a fabricated 0 CHA term — the
    // short-rest temp-HP grant would write level + 0. The lane's own idiom (the level
    // guard) refuses LOUDLY BEFORE any write — no partial batch. Rules-true 0/negative
    // CHA is finite and folds unchanged (the grant tests above own the healthy face).
    it.each([
      ['missing Charisma row', [{ name: 'Strength', bonus: 3 }]],
      ['non-numeric Charisma bonus', [{ name: 'Charisma', bonus: 'abc' }]],
    ])('throws before any write when the Charisma row is %s', async (_label, abilities) => {
      await expect(applyShortRest(celestialStats({ abilities }), CAMPAIGN))
        .rejects.toThrow('a finite Charisma modifier is required')
      expect(setRuntimeBatch).not.toHaveBeenCalled()
    })
  })

  describe('polymorph/transform cleanup', () => {
    it('removes the RESTING creature\'s True Polymorph summons and reverts THEIR object transforms in the stored combat summary', async () => {
      // Lane 1: the resting creature's summons drop out of the summary;
      // another caster's True Polymorph summon survives (per-creature seam
      // law, owner ruling 2026-11-10).
      const cs = {
        creatures: [
          { name: 'Summon1', summonSource: 'true_polymorph', summonedBy: 'Test Hero', currentHp: 10, maxHp: 20 },
          { name: 'ForeignSummon', summonSource: 'true_polymorph', summonedBy: 'Other', currentHp: 5, maxHp: 9 },
          { name: 'Normal1', currentHp: 15, maxHp: 30 },
        ],
      }
      vi.mocked(getCombatSummary).mockReturnValue(cs)
      await applyShortRest(makeStats(), CAMPAIGN)
      expect(cs.creatures.map(c => c.name)).toEqual(['ForeignSummon', 'Normal1'])
      expect(storageService.default.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN)
      expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, CAMPAIGN)

      // Lane 2: the resting caster's object transforms revert to their original
      // block, and the object-only incapacitated condition is stripped from the
      // creature. A foreign transform (polymorphSource != resting creature)
      // is left byte-intact.
      stubRuntime({ activeConditions: ['incapacitated', 'blinded'] })
      const cs2 = {
        creatures: [{
          name: 'Transformed1',
          maxHp: 10,
          ac: 15,
          speed: 30,
          polymorphObject: { maxHp: 10, ac: 15, speed: 30 },
          polymorphOriginal: { maxHp: 50, ac: 13, speed: 30 },
          polymorphSource: 'Test Hero',
        }, {
          name: 'ForeignTransform',
          maxHp: 8,
          ac: 12,
          polymorphObject: { maxHp: 8, ac: 12 },
          polymorphOriginal: { maxHp: 40, ac: 11 },
          polymorphSource: 'Other',
        }],
      }
      vi.mocked(getCombatSummary).mockReturnValue(cs2)
      await applyShortRest(makeStats(), CAMPAIGN)

      const transformed = cs2.creatures[0]
      expect(transformed.maxHp).toBe(50)
      expect(transformed.ac).toBe(13)
      expect(transformed).not.toHaveProperty('polymorphObject')
      expect(cs2.creatures[1]).toHaveProperty('polymorphObject')
      expect(storageService.default.set).toHaveBeenCalledWith('combatSummary', cs2, CAMPAIGN)
      expect(setRuntimeValue).toHaveBeenCalledWith('Transformed1', 'activeConditions', ['blinded'], CAMPAIGN)
    })
  })

  describe('Chef Replenishing Meal', () => {
    const mealPassive = (name) => ({ automation: { passives: [{ type: 'passive_rule', effect: 'bonus_healing', name }] } })

    it.each([
      ['holder resets meals to 4 + proficiency (skipSync)', 'Replenishing Meal', 7],
      ['bonus_healing under a different feature name is not the Chef meal', 'Sizzling Surprise', undefined],
    ])('%s', async (_desc, passiveName, want) => {
      // The no-automation shape is exercised by every makeStats() row in this
      // file (class pools, exhaustion) — no dedicated bait needed here.
      await applyShortRest(makeStats(mealPassive(passiveName)), CAMPAIGN)
      if (want === undefined) {
        expect(vi.mocked(setRuntimeValue).mock.calls.filter(c => c[1] === 'replenishingMeals')).toHaveLength(0)
      } else {
        expect(setRuntimeValue).toHaveBeenCalledWith('Test Hero', 'replenishingMeals', want, CAMPAIGN, true)
      }
    })

    // fix#354(a) REFUTED-VERIFIED preservation arm (fix#337S stamp ledger :1813
    // adjudicated by disk law): public/data/2024/feats.json:832 — "As part of a
    // Short Rest, you can cook special food ... 4 plus your Proficiency Bonus."
    // The refill rides EVERY short rest; skipAutoRecovery (:453) gates ONLY the
    // automatic pool recovery (Arcane Recovery). Gating the :447-era call would
    // violate the disk text — this pin fails if the call is ever moved behind
    // the gate, while the same rest keeps its gated slots spent.
    it('modal lane (skipAutoRecovery:true) STILL replenishes meals — disk ties the refill to the REST, not auto-recovery (fix#354(a) refute-preservation)', async () => {
      const chefWizard = arcaneBard({
        automation: {
          passives: [
            { type: 'font_of_inspiration' },
            { type: 'resource_restoration', resourceKey: 'arcaneRecoveryLevels' },
            { type: 'passive_rule', effect: 'bonus_healing', name: 'Replenishing Meal' },
          ],
        },
      })
      stubRuntime({ spell_slots_level_1: 0, replenishingMeals: 0 })
      await applyShortRest(chefWizard, CAMPAIGN, { skipAutoRecovery: true })
      // Ungated meal pool re-armed: 4 + proficiency 3 = 7, fresh post-rest batch
      // for the modal sole spender (fix#165).
      expect(setRuntimeValue).toHaveBeenCalledWith('Test Hero', 'replenishingMeals', 7, CAMPAIGN, true)
      // Gate discipline intact on the SAME rest: gated auto-recovery stays spent.
      expect(batchUpdates()).not.toHaveProperty('spell_slots_level_1')
      expect(arcaneLogs()).toHaveLength(0)
    })
  })

  describe('Tireless Ranger exhaustion', () => {
    function ranger(level) {
      return makeStats({ class: { name: 'Ranger' }, level })
    }

    it.each([
      ['lv10 Ranger steps exhaustion 3 down to exactly 1-less', ranger(10), 3, 2],
      ['lv10 Ranger at exhaustion 0 writes nothing', ranger(10), 0, undefined],
      ['lv9 Ranger is below the feature gate', ranger(9), 3, undefined],
      ['non-Ranger never steps down at a short rest', makeStats({ level: 10 }), 3, undefined],
    ])('%s', async (_desc, stats, stored, want) => {
      stubRuntime({ exhaustionLevel: stored })
      await applyShortRest(stats, CAMPAIGN)
      expectBatchByte(batchUpdates(), 'exhaustionLevel', want)
    })
  })
})
