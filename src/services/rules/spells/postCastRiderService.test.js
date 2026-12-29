// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:27:56
// SERVICE lane (CLA-037 family): rules/spells/postCastRiderService.js — saves/spreads
// and school/casting-time gates, NOT heals (postCastHeal twin owns heals, #1452).
// Split vs automation/handlers/combat/postCastRiderService.test.js (declared in its
// header): that twin owns uses-boundary(0/neg), `?? 1` default, usesKey splice,
// throw-on-missing-array, null-result filtering, rider error rethrow, null metaCtx,
// undefined spell — deliberately NOT re-pinned here. This file owns: selectors
// (full-set identity), rider envelope shapes BOTH formats (inline unique producer —
// save creation delegates to generic savePrompt lane via post_cast_rider →
// handlePostCastRider, automation/index.js:363; this service stamps NO te.repeatSave),
// soulstitch→sculpt (B1-1 rename 2026-12-20)/bewitching gates + envelopes + modal bridges, CLA-325 inertness, and the
// multi_target_spread selector — nested passive_rule disk shape ONLY (fix#356(c);
// the flat type clause was retired 2026-11-29 with its last builder producer,
// fix#17 — full history lives in the service header).
// Disk provenance (2024/classes.json): riderSave producer = Bard "Beguiling Magic"
// (riderSave byte-faithful below); bewitching = Warlock automation[0]; sculpt_spells_allies_auto_save /
// empowered_evocation = Wizard (the sculpt row migrated off the retired soulstitch_spells
// misnomer key with the B1-1 rename — nested passive_rule shape, count_expression-carrying);
// spell_thief = Rogue automation (INT save — never
// reached here, inert CLA-325); multi_target_spread = Bard "Words of Creation"
// (nested under passive_rule; top-level type has ZERO disk rows). No clock stored
// by this service: duration bytes ('1_minute', '1_round') pass through verbatim to
// the handler lane.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { executeHandler } from '../../automation/index.js'
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import {
  getPostCastRiderSaves,
  getMultiTargetSpreads,
  getMultiTargetSpreadForSpell,
  triggerPostCastRiderSaves,
  getSculptSpellsFeatures,
  triggerSculptSpells,
  getEmpoweredEvocationFeatures,
  getEmpoweredEvocationIntModifier,
  triggerSpellThief,
  getBewitchingMagicFeatures,
  triggerBewitchingMagic,
  confirmSoulstitchSelection,
} from './postCastRiderService.js'

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 1),
}))

vi.mock('../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}))

const CAMP = 'camp'
const MAP = 'map'
const defaultPopup = () => ({ type: 'popup', payload: { ok: true } })

// Real disk bytes: 2024 Bard "Beguiling Magic" automation row (riderSave producer).
const diskBardRiderPassive = () => ({
  type: 'passive_rule',
  name: 'Beguiling Magic',
  effect: 'always_prepared_spells',
  spells: ['Charm Person', 'Mirror Image'],
  riderSave: {
    type: 'WIS',
    condition: 'Charmed or Frightened',
    duration: '1_minute',
    after: 'enchantment_or_illusion_spell',
    range: '60 ft',
    recharge: 'long_rest',
  },
  casting_time: 'passive',
})

describe('postCastRiderService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getRuntimeValue.mockReturnValue(1)
    executeHandler.mockImplementation(async () => defaultPopup())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getPostCastRiderSaves selector', () => {
    it('accepts post_cast_rider and passive_rule-with-truthy-riderSave only, order-stable, by identity', () => {
      const custom = { type: 'post_cast_rider', name: 'Custom Rider' }
      const bard = diskBardRiderPassive()
      const plainRule = { type: 'passive_rule', name: 'Plain Rule' }
      const falseSave = { type: 'passive_rule', riderSave: false, name: 'False Save' }
      const noise = { type: 'empowered_evocation', name: 'Empowered' }
      const result = getPostCastRiderSaves({ automation: { passives: [noise, custom, plainRule, bard, falseSave] } })
      expect(result).toHaveLength(2)
      expect(result[0]).toBe(custom)
      expect(result[1]).toBe(bard)
    })
  })

  describe('flat-type passive selectors', () => {
    // Same one-line filter contract, two instances (disk-flat passive rows:
    // 2024/classes.json Warlock). Noise rejection is the unique arm —
    // the trigger gates/dispatch tests only ever see empty or exact fixtures.
    // (The soulstitch_spells flat instance was RETIRED with the B1-1 rename —
    // its selector now reads the nested passive_rule sculpt shape below.)
    it.each([
      ['empowered_evocation', getEmpoweredEvocationFeatures],
      ['bewitching_magic', getBewitchingMagicFeatures],
    ])('%s selects only its own type, by identity', (type, getter) => {
      const feature = { type, name: `Feature ${type}`, casting_time: 'passive' }
      const noise = { type: 'post_cast_rider', name: 'Noise' }
      const result = getter({ automation: { passives: [noise, feature] } })
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(feature)
    })
  })

  describe('getSculptSpellsFeatures — nested passive_rule sculpt selector', () => {
    // B1-1 rename: the selector reads the NESTED disk shape (the same family
    // as the multi_target_spread selector above) — type 'passive_rule' AND the
    // registered sculpt effect. The retired flat soulstitch_spells key and a
    // passive_rule row with a different effect must NOT be selected.
    it('selects only the passive_rule + sculpt-effect row, by identity', () => {
      const diskSculpt = { type: 'passive_rule', name: 'Sculpt Spells', effect: 'sculpt_spells_allies_auto_save', count_expression: '1 + spell_level', casting_time: 'passive' }
      const retiredFlatGhost = { type: 'soulstitch_spells', name: 'Retired Flat Ghost' }
      const otherRule = { type: 'passive_rule', name: 'Other Rule', effect: 'always_prepared_spells' }
      const noise = { type: 'post_cast_rider', name: 'Noise' }
      const result = getSculptSpellsFeatures({ automation: { passives: [noise, retiredFlatGhost, otherRule, diskSculpt] } })
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(diskSculpt)
    })
  })

  describe('multi_target_spread selection', () => {
    it('selects nested passive_rule rows only, first-match with fall-through, byte-exact misses', () => {
      // The nested passive_rule.multi_target_spread shape is the ONLY disk shape
      // (2024 Bard "Words of Creation", public/data/2024/classes.json — byte-
      // faithful below; flat type 'multi_target_spread' rows have ZERO producers
      // since the 2026-11-29 flat-clause retirement) — flatGhost and noise must
      // NOT be selected.
      const diskWoc = {
        type: 'passive_rule',
        name: 'Words of Creation',
        effect: 'always_prepared_spells',
        spells: ['Power Word Heal', 'Power Word Kill'],
        multi_target_spread: { spellFilter: ['Power Word Heal', 'Power Word Kill'], range: '10 ft' },
        casting_time: 'passive',
      }
      const spreadB = { type: 'passive_rule', name: 'Spread B', multi_target_spread: { spellFilter: ['Fireball'], range: '5 ft' } }
      const noise = { type: 'bewitching_magic', name: 'Bewitch' }
      const flatGhost = { type: 'multi_target_spread', name: 'Flat Ghost', spellFilter: ['Fireball'], range: '5 ft' }
      const stats = { automation: { passives: [noise, flatGhost, diskWoc, spreadB] } }
      expect(getMultiTargetSpreads(stats)).toEqual([diskWoc, spreadB])
      // First-match in row order: Power Word names hit WoC, Fireball falls
      // through to the next nested row.
      expect(getMultiTargetSpreadForSpell(stats, 'Power Word Heal')).toBe(diskWoc.multi_target_spread)
      expect(getMultiTargetSpreadForSpell(stats, 'Power Word Kill')).toBe(diskWoc.multi_target_spread)
      expect(getMultiTargetSpreadForSpell(stats, 'Fireball')).toBe(spreadB.multi_target_spread)
      // filter.includes is byte-exact — casing near-misses miss.
      expect(getMultiTargetSpreadForSpell(stats, 'fireball')).toBeNull()
      expect(getMultiTargetSpreadForSpell(stats, 'power word heal')).toBeNull()
    })

    it('throws and logs when a nested spread row lacks spellFilter', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const noFilter = { type: 'passive_rule', name: 'NoFilter', multi_target_spread: { range: '10 ft' } }
      expect(() => getMultiTargetSpreadForSpell({ automation: { passives: [noFilter] } }, 'Fireball')).toThrow('Expected array, got undefined')
      expect(spy).toHaveBeenCalledWith('[postCastRiderService] Missing array:', undefined)
    })
  })

  describe('triggerPostCastRiderSaves', () => {
    const stats = (passives) => ({ name: 'Player', automation: { passives } })

    it('gates out non-enchantment/illusion schools and missing school before touching uses or handler', async () => {
      const riders = stats([{ type: 'post_cast_rider', name: 'Rider' }])
      for (const spell of [{ name: 'Fireball', school: 'evocation' }, { name: 'Cure Wounds', school: 'necromancy' }, { name: 'Unknown' }]) {
        expect(await triggerPostCastRiderSaves(spell, { slotLevel: 1 }, riders, CAMP, MAP)).toBeNull()
      }
      expect(getRuntimeValue).not.toHaveBeenCalled()
      expect(executeHandler).not.toHaveBeenCalled()
    })

    it('gates out slot-less casts (slotLevel 0 AND spell.level 0) but fires for level>0 without slotLevel', async () => {
      const riders = stats([{ type: 'post_cast_rider', name: 'Rider' }])
      expect(await triggerPostCastRiderSaves({ name: 'Mind Sliver', school: 'enchantment', level: 0 }, { slotLevel: 0 }, riders, CAMP, MAP)).toBeNull()
      expect(executeHandler).not.toHaveBeenCalled()
      const result = await triggerPostCastRiderSaves({ name: 'Charm Person', school: 'enchantment', level: 1 }, {}, riders, CAMP, MAP)
      expect(result).toHaveLength(1)
      expect(executeHandler).toHaveBeenCalledTimes(1)
    })

    it('builds the full post_cast_rider action envelope (all fields copied) with (stats, camp, map) tuple', async () => {
      const rider = {
        type: 'post_cast_rider',
        name: 'Custom Rider',
        saveType: 'CON',
        saveDc: 15,
        saveAbility: 'CON',
        condition: 'stunned',
        duration: '1_round',
        range: '60 ft',
        spellSchools: ['enchantment'],
        recharge: 'long_rest',
      }
      const ps = stats([rider])
      const handlerResult = { type: 'save_prompt', promptId: 'p1' }
      executeHandler.mockImplementation(async () => handlerResult)
      const result = await triggerPostCastRiderSaves({ name: 'Charm Person', school: 'enchantment' }, { slotLevel: 1 }, ps, CAMP, MAP)
      expect(executeHandler).toHaveBeenCalledTimes(1)
      const [action, argStats, argCamp, argMap] = executeHandler.mock.calls[0]
      expect(executeHandler.mock.calls[0]).toHaveLength(4)
      expect(action).toStrictEqual({
        name: 'Custom Rider',
        automation: {
          type: 'post_cast_rider',
          saveType: 'CON',
          saveDc: 15,
          saveAbility: 'CON',
          condition: 'stunned',
          duration: '1_round',
          range: '60 ft',
          spellSchools: ['enchantment'],
          recharge: 'long_rest',
        },
      })
      expect(argStats).toBe(ps)
      expect(argCamp).toBe(CAMP)
      expect(argMap).toBe(MAP)
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(handlerResult)
    })

    it('riderSave branch hardcodes saveDc=ability/saveAbility=CHA, drops after/effect, copies disk bytes verbatim', async () => {
      const bard = diskBardRiderPassive()
      const ps = stats([bard])
      await triggerPostCastRiderSaves({ name: 'Charm Person', school: 'Enchantment' }, { slotLevel: 1 }, ps, CAMP, MAP)
      const [action] = executeHandler.mock.calls[0]
      expect(action).toStrictEqual({
        name: 'Beguiling Magic',
        automation: {
          type: 'post_cast_rider',
          saveType: 'WIS',
          saveDc: 'ability',
          saveAbility: 'CHA',
          condition: 'Charmed or Frightened',
          duration: '1_minute',
          range: '60 ft',
          recharge: 'long_rest',
        },
      })
    })

    it('dispatches every rider across both formats, collecting truthy results in order', async () => {
      // Uses boundary / all-null filtering live in the combat twin; this arm
      // owns multi-rider ORDER across mixed post_cast_rider/riderSave formats.
      const ps = stats([
        { type: 'post_cast_rider', name: 'Loud Rider' },
        { type: 'passive_rule', name: 'Beguiling Magic', riderSave: diskBardRiderPassive().riderSave },
        { type: 'post_cast_rider', name: 'Silent Rider' },
      ])
      executeHandler.mockImplementation(async (action) => (action.name === 'Silent Rider' ? null : { id: action.name }))
      const result = await triggerPostCastRiderSaves({ name: 'Charm Person', school: 'illusion' }, { slotLevel: 2 }, ps, CAMP, MAP)
      expect(executeHandler).toHaveBeenCalledTimes(3)
      expect(result).toEqual([{ id: 'Loud Rider' }, { id: 'Beguiling Magic' }])
    })
  })

  describe('sculpt spells lane (2024 Evoker)', () => {
    const evocationSpell = () => ({ name: 'Fireball', school: 'Evocation', level: 3, dc: { dc_type: 'CON' } })
    // The B1-1-renamed 2024 disk row's passive envelope — buildSculptSpellsEnvelope
    // copies the row's count_expression, so the ONE canonical count shape rides
    // the trigger action into handleSculptSpells' spell_level binding.
    const sculptStats = () => ({ automation: { passives: [{ type: 'passive_rule', name: 'Sculpt Spells', effect: 'sculpt_spells_allies_auto_save', count_expression: '1 + spell_level', casting_time: 'passive' }] } })

    it('gates out no-features, non-evocation, missing school, and save-less spells before dispatch', async () => {
      const cases = [
        [evocationSpell(), { automation: { passives: [] } }],
        [{ name: 'Charm Person', school: 'Enchantment', dc: { dc_type: 'WIS' } }, sculptStats()],
        [{ name: 'Mystery', level: 3, dc: { dc_type: 'CON' } }, sculptStats()],
        [{ name: 'Fireball', school: 'evocation', level: 3 }, sculptStats()],
      ]
      for (const [spell, ps] of cases) {
        expect(await triggerSculptSpells(spell, {}, ps, CAMP, MAP)).toBeNull()
      }
      expect(executeHandler).not.toHaveBeenCalled()
    })

    it('dispatches exact envelope with slot-level derivation (metaCtx wins, spell.level fallback, 0 default) and forwards non-modal results', async () => {
      const cases = [
        [{ slotLevel: 3 }, { ...evocationSpell(), level: 5 }, 3, 'evocation'],
        [{}, evocationSpell(), 3, 'Evocation'],
        [{ slotLevel: 0 }, { name: 'Fire Bolt', school: 'evocation', level: 0, dc: { dc_type: 'CON' } }, 0, 'evocation'],
      ]
      for (const [metaCtx, spell, expectedSlot, school] of cases) {
        executeHandler.mockClear()
        const ps = sculptStats()
        const sentSpell = { ...spell, school }
        const handlerResult = { type: 'popup', payload: { slot: expectedSlot } }
        executeHandler.mockImplementation(async () => handlerResult)
        const result = await triggerSculptSpells(sentSpell, metaCtx, ps, CAMP, MAP)
        expect(executeHandler).toHaveBeenCalledTimes(1)
        const [action, argStats, argCamp, argMap] = executeHandler.mock.calls[0]
        expect(executeHandler.mock.calls[0]).toHaveLength(4)
        expect(action).toStrictEqual({
          name: 'Sculpt Spells',
          automation: {
            type: 'passive_rule',
            effect: 'sculpt_spells_allies_auto_save',
            count_expression: '1 + spell_level',
            casting_time: 'passive',
          },
          spell: sentSpell,
          spellSlotLevel: expectedSlot,
        })
        // spell forwarded by reference, stats tuple exact.
        expect(action.spell).toBe(sentSpell)
        expect(argStats).toBe(ps)
        expect(argCamp).toBe(CAMP)
        expect(argMap).toBe(MAP)
        expect(result).toBe(handlerResult)
      }
      executeHandler.mockResolvedValue(null)
      expect(await triggerSculptSpells(evocationSpell(), {}, sculptStats(), CAMP, MAP)).toBeNull()
    })

    it('refuses a level-less row before executeHandler — Class A no-fallback guard (metaCtx.slotLevel AND spell.level both missing)', async () => {
      // The retired `|| 0` tail fabricated a cantrip level onto a corrupt cast
      // row; resolveSculptSpellsSlotLevel now validates first: loud log + throw,
      // zero handler calls, zero writes. (== null — a LEGAL level 0 cantrip cast
      // flows through; pinned in the dispatch test's slotLevel-0 case above.)
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const corrupt = { name: 'Fireball', school: 'evocation', dc: { dc_type: 'CON' } }
      await expect(triggerSculptSpells(corrupt, {}, sculptStats(), CAMP, MAP)).rejects.toThrow('slot level is required for Sculpt Spells')
      expect(executeHandler).not.toHaveBeenCalled()
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('triggerSculptSpells: refusing the Sculpt Spells trigger'))
    })

    it('modal result bridges to soulstitch-modal-show and resolves with selection, decline, or [] for non-array (CLA-321)', async () => {
      const outcomes = [
        [['A'], ['A']],
        [[], []],
        ['not-an-array', []],
      ]
      for (const [confirmValue, expected] of outcomes) {
        executeHandler.mockClear()
        const modalResult = { type: 'modal', payload: { options: ['A', 'B'] } }
        executeHandler.mockReturnValue(Promise.resolve(modalResult))
        const seen = []
        let releaseModal
        const modalShown = new Promise((resolve) => { releaseModal = resolve })
        const listener = (e) => { seen.push(e.detail); releaseModal() }
        window.addEventListener('soulstitch-modal-show', listener)
        const triggerPromise = triggerSculptSpells(evocationSpell(), {}, sculptStats(), CAMP, MAP)
        await modalShown
        // Event dispatched with the exact payload reference before the await seam.
        expect(seen[0]).toBe(modalResult.payload)
        confirmSoulstitchSelection(confirmValue)
        expect(await triggerPromise).toEqual(expected)
        window.removeEventListener('soulstitch-modal-show', listener)
      }
      // No pending resolver: second confirm is a harmless no-op.
      expect(() => confirmSoulstitchSelection(['ghost'])).not.toThrow()
    })
  })

  describe('getEmpoweredEvocationIntModifier', () => {
    it('returns the exact-name Intelligence bonus; a missing/corrupt row refuses LOUDLY (forfeit 0)', () => {
      // Healthy face — the signed bonus rides verbatim, console silent.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(getEmpoweredEvocationIntModifier({ abilities: [{ name: 'Intelligence', bonus: 3 }] })).toBe(3)
      expect(errSpy).not.toHaveBeenCalled()
      // Class A flip (modifier-laundering family): the retired `|| 0` tail laundered a
      // missing/corrupt Intelligence row into a SILENT 0. Each corrupt face now refuses
      // LOUDLY (console.error naming the defect) and forfeits to 0 — the EE bake gate
      // `!== 0` and savePath's carrier gate both skip the fold, the base formula rides
      // (fix#126 law). Rules-true 0/negative INT is finite and rides signed (the caller's
      // signed-fold lane owns that face).
      errSpy.mockClear()
      expect(getEmpoweredEvocationIntModifier({ abilities: [{ name: 'intelligence', bonus: 5 }] })).toBe(0)
      expect(errSpy).toHaveBeenCalledTimes(1)
      errSpy.mockClear()
      expect(getEmpoweredEvocationIntModifier({ abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Wisdom', bonus: 1 }] })).toBe(0)
      expect(errSpy).toHaveBeenCalledTimes(1)
      errSpy.mockClear()
      expect(getEmpoweredEvocationIntModifier({ abilities: [] })).toBe(0)
      expect(errSpy).toHaveBeenCalledTimes(1)
      errSpy.mockRestore()
    })
  })

  describe('spell_thief auto-lane (CLA-325)', () => {
    it('stays inert even when the caster owns the disk Rogue spell_thief reaction', async () => {
      const thiefReaction = { type: 'spell_thief', name: 'Spell Thief', saveType: 'INT', saveDc: 'ability', saveAbility: 'INT', trigger: 'spell_cast', oncePerLongRest: true, casting_time: '1 reaction' }
      for (const reactions of [[thiefReaction], []]) {
        expect(await triggerSpellThief({ name: 'Fireball' }, { slotLevel: 3 }, { name: 'Player', automation: { reactions } }, CAMP, MAP)).toBeNull()
      }
      expect(executeHandler).not.toHaveBeenCalled()
      expect(getRuntimeValue).not.toHaveBeenCalled()
    })
  })

  describe('bewitching lane (2024 Warlock, CLA-037)', () => {
    const baseSpell = { name: 'Charm Person', school: 'enchantment', level: 1, casting_time: '1 action' }
    const bewitchStats = () => ({ automation: { passives: [{ type: 'bewitching_magic', name: 'Bewitching Magic', casting_time: 'passive' }] } })

    it('gates out school, slot-less cast, casting-time rejects, and no-features before dispatch', async () => {
      const ps = bewitchStats()
      const cases = [
        [{ ...baseSpell, school: 'evocation' }, { slotLevel: 1 }, ps],
        [{ ...baseSpell, school: undefined }, { slotLevel: 1 }, ps],
        [{ ...baseSpell, level: 0 }, { slotLevel: 0 }, ps],
        [{ ...baseSpell, casting_time: '1 bonus action' }, { slotLevel: 1 }, ps],
        [{ ...baseSpell, casting_time: 'Bonus Action' }, { slotLevel: 1 }, ps],
        [{ ...baseSpell, casting_time: '1 reaction' }, { slotLevel: 1 }, ps],
        [{ ...baseSpell, casting_time: 'Reaction' }, { slotLevel: 1 }, ps],
        [{ ...baseSpell, casting_time: '' }, { slotLevel: 1 }, ps],
        [baseSpell, { slotLevel: 1 }, { automation: { passives: [] } }],
      ]
      for (const [spell, metaCtx, stats] of cases) {
        expect(await triggerBewitchingMagic(spell, metaCtx, stats, CAMP, MAP)).toBeNull()
      }
      expect(executeHandler).not.toHaveBeenCalled()
    })

    it('accepts every action-casting-time casing after trim+lowercase (5e "1 action" and 2024 "Action", CLA-037 regression pin)', async () => {
      const ps = bewitchStats()
      for (const castingTime of ['1 action', 'Action', '1 Action', 'ACTION', ' Action ']) {
        executeHandler.mockClear()
        const result = await triggerBewitchingMagic({ ...baseSpell, casting_time: castingTime }, { slotLevel: 1 }, ps, CAMP, MAP)
        expect(executeHandler).toHaveBeenCalledTimes(1)
        expect(result).toHaveLength(1)
      }
    })

    it('builds exact auto-lane envelope with autoTrigger and forwards raw school bytes; multiple features collect in order', async () => {
      const featureA = { type: 'bewitching_magic', name: 'Bewitch A', casting_time: 'passive' }
      const featureB = { type: 'bewitching_magic', name: 'Bewitch B', casting_time: 'passive' }
      const ps = { automation: { passives: [featureA, featureB] } }
      executeHandler.mockImplementation(async (action) => ({ id: action.name }))
      const result = await triggerBewitchingMagic({ ...baseSpell, school: 'Illusion' }, { slotLevel: 1 }, ps, CAMP, MAP)
      expect(executeHandler).toHaveBeenCalledTimes(2)
      expect(executeHandler.mock.calls[0]).toHaveLength(4)
      const [actionA, argStats, argCamp, argMap] = executeHandler.mock.calls[0]
      expect(actionA).toStrictEqual({
        name: 'Bewitch A',
        automation: { type: 'bewitching_magic', casting_time: 'passive' },
        school: 'Illusion',
        autoTrigger: true,
      })
      expect(argStats).toBe(ps)
      expect(argCamp).toBe(CAMP)
      expect(argMap).toBe(MAP)
      expect(executeHandler.mock.calls[1][0].name).toBe('Bewitch B')
      expect(result).toEqual([{ id: 'Bewitch A' }, { id: 'Bewitch B' }])
    })

    it('bridges a modal handler result to bewitching-modal-show with the payload reference and still collects the result', async () => {
      const modalResult = { type: 'modal', modalName: 'stepsOfTheFeyTaunt', payload: { mode: 'bewitchingMagic', unlimited: true } }
      executeHandler.mockImplementation(async () => modalResult)
      const ps = bewitchStats()
      const seen = []
      const listener = (e) => seen.push(e.detail)
      window.addEventListener('bewitching-modal-show', listener)
      const result = await triggerBewitchingMagic(baseSpell, { slotLevel: 1 }, ps, CAMP, MAP)
      window.removeEventListener('bewitching-modal-show', listener)
      expect(seen).toHaveLength(1)
      expect(seen[0]).toBe(modalResult.payload)
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(modalResult)
    })
  })

  describe('async error propagation (not swallowed by sculpt/bewitching lanes)', () => {
    it('rejects and logs when executeHandler rejects (rider-lane rethrow owned by combat twin)', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const boom = new Error('handler broke')
      executeHandler.mockRejectedValue(boom)
      // #1080 Class A: the fixture carries Fireball's REAL disk level (3) — the
      // retired `|| 0` tail previously masked the missing face; the guard refuses
      // a level-less row before executeHandler, so the fixture must be healthy for
      // THIS pin's intent (handler-error propagation).
      await expect(triggerSculptSpells({ name: 'Fireball', school: 'evocation', level: 3, dc: { dc_type: 'CON' } }, {}, { automation: { passives: [{ type: 'passive_rule', name: 'Sculpt Spells', effect: 'sculpt_spells_allies_auto_save', count_expression: '1 + spell_level', casting_time: 'passive' }] } }, CAMP, MAP)).rejects.toBe(boom)
      await expect(triggerBewitchingMagic({ name: 'Charm Person', school: 'enchantment', level: 1, casting_time: '1 action' }, { slotLevel: 1 }, { automation: { passives: [{ type: 'bewitching_magic', name: 'Bewitching Magic' }] } }, CAMP, MAP)).rejects.toBe(boom)
      expect(spy).toHaveBeenCalledWith('[sculptSpells] Failed to execute Sculpt Spells:', boom)
      expect(spy).toHaveBeenCalledWith('[bewitchingMagic] Failed to execute Bewitching Magic:', boom)
    })
  })
})
