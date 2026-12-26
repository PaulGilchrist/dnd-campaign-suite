// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// CLEANUP lane — concentration family map:
//  - concentrationRules.test.js ....................... pure dice rules (save total, dragon clamp, disadvantage, DC)
//  - concentrationService.test.js ..................... roll/save orchestration, breakConcentration, addConcentration,
//                                                       popup, removeTargetEffectsByEffect FACTORY machinery,
//                                                       SPELL_RUNTIME_CLEANERS dispatch-table WIRING (payload bytes
//                                                       belong to #990/#993)
//  - concentrationService.cla107-hex-purge.test.js .... hex disadvantage te purge + purge log
//  - concentrationService.sp128-er-purge.test.js ...... Expeditious Retreat Dash-grant purge (SPELL_RUNTIME_CLEANERS)
//  - calmEmotionsHandler-effects.test.js .............. calm_emotions producer/latch contract (the restore-on-break
//                                                       CONSUMER is delegated to this lane)
//  - THIS FILE ........................................ clearAllConcentrations (rest seam) + cleanupConcentrationEffects
//                                                       cleanup FILTER semantics: generic caster te sweep, beacon caster
//                                                       channel (SP-014), invisibility flags, calm_emotions restore,
//                                                       condition-gone-removal (generic + tasha manual-add legs),
//                                                       pendingExpirations drain, aura/buff sweeps, per-spell
//                                                       cleaners, flesh-to-stone state (NBb-3 petrified-survives
//                                                       ruling), break-log emitter (SP-011)
//  Break canon (#833-#835) owns the *moment* concentration is set null; this file owns only what is deleted
//  afterwards. Expiry semantics live in the expirations lanes (#951) — here only the break-seam drain hands off.
//
// Cleanup filter canon (#948 exemplar): unmocked faithful store pre-seeded with falsifiers (same-effect-diff-source,
// same-source-diff-duration, foreign-caster te), survivors pinned byte-identical, one write per lane (#825),
// campaign pinned on every write (#934), zero-cleanup legs pinned honestly (#934), drained te buckets evict via
// the targetEffectsBucket.js drain-to-evict law, turn-based seams only — no wall-clock (#app).
// Historical #990 filter-audit fix notes (a)-(d) live at each fix site in concentrationService.js. Roster-wide
// spell cleaners (Protection from Energy / Circle of Power / INITIATIVE_CLEARED_EFFECT_KEYS) live in
// useInitiativeEffects.js — different lane; ER's source-less Dash-buff over-purge is pinned honestly in the
// sp128 lane (#993).
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Faithful two-tier runtime store: every read sees the result of prior writes,
// so lane ordering (generic sweep before effect-key lanes) is real, not mocked replay.
const h = vi.hoisted(() => {
    const stores = new Map()
    const doc = (storeKey) => {
        if (!stores.has(storeKey)) stores.set(storeKey, {})
        return stores.get(storeKey)
    }
    return {
        stores,
        doc,
        cs: null,
    }
})

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((storeKey, key) => {
        const d = h.doc(storeKey)
        return key === '' ? { ...d } : (d[key] ?? null)
    }),
    setRuntimeValue: vi.fn((storeKey, key, value) => {
        if (key === '') h.stores.set(storeKey, { ...value })
        else h.doc(storeKey)[key] = value
    }),
    deleteRuntimeKey: vi.fn((storeKey, key) => {
        const d = h.doc(storeKey)
        if (!(key in d)) return
        delete d[key]
    }),
    getAllStoreKeys: vi.fn(() => Object.keys(h.doc('campaign'))),
}))

vi.mock('./concentrationRules.js', () => ({
    rollConcentrationSave: vi.fn(() => ({ roll: 10, success: true })),
    breakConcentration: vi.fn(() => null),
    computeConcentrationDc: vi.fn(),
}))

vi.mock('../auras/auraOfProtection.js', () => ({
    computeAuraBonus: vi.fn(),
}))

vi.mock('../conditions/conditionSaveService.js', () => ({
    getCreatureSaveBonus: vi.fn(),
}))

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => h.cs),
}))

vi.mock('../../encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}))

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve({})),
}))

vi.mock('../../ui/storage.js', () => ({
    default: {
        set: vi.fn(),
    },
}))

vi.mock('../../rules/effects/expirations.js', () => ({
    clearExpirationEffects: vi.fn(),
}))

vi.mock('../../rules/features/heroismService.js', () => ({
    removeHeroismBuff: vi.fn(),
}))

vi.mock('../summons/summonedCreatureService.js', () => ({
    removeSummonedCreatures: vi.fn(),
}))

vi.mock('../../automation/handlers/spells/truePolymorphService.js', () => ({
    revertTruePolymorph: vi.fn(),
}))

vi.mock('../conditions/savePromptService.js', () => ({
    clearFleshToStonePrompt: vi.fn(),
}))

import storage from '../../ui/storage.js'
import { setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js'
import { logConditionEvent } from '../../encounters/combatLoggingService.js'
import { addEntry } from '../../ui/logService.js'
import { clearExpirationEffects } from '../../rules/effects/expirations.js'
import { removeHeroismBuff } from '../../rules/features/heroismService.js'
import { removeSummonedCreatures } from '../summons/summonedCreatureService.js'
import { revertTruePolymorph } from '../../automation/handlers/spells/truePolymorphService.js'
import { clearFleshToStonePrompt } from '../conditions/savePromptService.js'
import {
    clearAllConcentrations,
    cleanupConcentrationEffects,
} from './concentrationService.js'

const CAMPAIGN = 'test-campaign'

function seedCampaign(teOrDoc, extras = {}) {
    const doc = Array.isArray(teOrDoc) ? { targetEffects: teOrDoc } : teOrDoc
    h.stores.set('campaign', { ...extras, ...doc })
}

function seed(storeKey, values) {
    h.stores.set(storeKey, { ...values })
}

function setCs(creatures) {
    h.cs = creatures === null ? null : { round: 1, creatures }
}

function te() {
    return h.doc('campaign').targetEffects || []
}

function teWrites() {
    return vi.mocked(setRuntimeValue).mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'targetEffects')
}

function teDeletes() {
    return vi.mocked(deleteRuntimeKey).mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'targetEffects')
}

function callsFor(storeKey, key) {
    return vi.mocked(setRuntimeValue).mock.calls.filter(c => c[0] === storeKey && c[1] === key)
}

function expectAllWritesCampaignPinned() {
    const writes = vi.mocked(setRuntimeValue).mock.calls
    expect(writes.every(w => w[3] === CAMPAIGN)).toBe(true)
}

describe('clearAllConcentrations — rest seam', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.stores.clear()
        h.cs = null
    })

    it('rest clears only the resting creature, saves the summary, and sweeps exactly its concentration tes once', () => {
        const cs = {
            round: 1,
            creatures: [
                { name: 'Alice', concentration: { spell: 'Bless', dc: 10 } },
                { name: 'Bob', concentration: { spell: 'Haste', dc: 13 } },
            ],
        }
        setCs(cs.creatures)
        const OWN = { source: 'Alice', effect: 'bless_bonus', target: 'Bob', duration: 'concentration' }
        const F_SRC = { source: 'Charlie', effect: 'bless_bonus', target: 'Dave', duration: 'concentration' }
        const F_TIME = { source: 'Alice', effect: 'aid', target: 'Bob', duration: '1 hour' }
        seedCampaign([OWN, F_SRC, F_TIME])

        clearAllConcentrations(CAMPAIGN, 'Alice')

        expect(cs.creatures[0].concentration).toBeNull()
        expect(cs.creatures[1].concentration).toEqual({ spell: 'Haste', dc: 13 })
        expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN)
        // Exactly one te write, exact survivors: the cleanup lane already drained the store,
        // so clearAllConcentrations' own sweep is byte-inert (#825 write-once, #948 falsifiers).
        expect(teWrites()).toEqual([['campaign', 'targetEffects', [F_SRC, F_TIME], CAMPAIGN, true]])
        // Cleanup lane dispatched for the resting creature only, and the break log names
        // the actually-concentrated spell (SP-011) — never hardcoded Flesh to Stone.
        expect(removeSummonedCreatures).toHaveBeenCalledWith('Alice', CAMPAIGN)
        expect(removeHeroismBuff).toHaveBeenCalledWith('Alice', CAMPAIGN)
        expect(removeSummonedCreatures).toHaveBeenCalledTimes(1)
        expect(addEntry).toHaveBeenCalledTimes(1)
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'ability_use',
            characterName: 'Alice',
            abilityName: 'Bless',
            description: 'Concentration broken; Bless ends.',
        })
        expectAllWritesCampaignPinned()
    })

    it('resting with no concentration and no matching tes changes no byte anywhere', () => {
        const cs = {
            round: 1,
            creatures: [
                { name: 'Alice' },
                { name: 'Bob', concentration: { spell: 'Haste', dc: 13 } },
            ],
        }
        setCs(cs.creatures)
        const F_CON = { source: 'Charlie', effect: 'haste', target: 'Dave', duration: 'concentration' }
        const F_TIME = { source: 'Alice', effect: 'aid', target: 'Bob', duration: '1 hour' }
        seedCampaign([F_CON, F_TIME])

        clearAllConcentrations(CAMPAIGN, 'Alice')

        expect(cs.creatures[0]).toEqual({ name: 'Alice' })
        expect(cs.creatures[1].concentration).toEqual({ spell: 'Haste', dc: 13 })
        expect(te()).toEqual([F_CON, F_TIME])
        expect(setRuntimeValue).not.toHaveBeenCalled()
        expect(storage.set).not.toHaveBeenCalled()
        expect(removeSummonedCreatures).not.toHaveBeenCalled()
        expect(addEntry).not.toHaveBeenCalled()
    })

    it('still sweeps the resting creature tes when the combat summary is absent', () => {
        // The te sweep is deliberately independent of the combat summary (source guard) —
        // stale caster tes must not outlive the rest even when no summary exists to clear.
        setCs(null)
        const OWN = { source: 'Alice', effect: 'bless_bonus', target: 'Bob', duration: 'concentration' }
        const F_CON = { source: 'Charlie', effect: 'haste', target: 'Dave', duration: 'concentration' }
        seedCampaign([OWN, F_CON])

        clearAllConcentrations(CAMPAIGN, 'Alice')

        expect(teWrites()).toEqual([['campaign', 'targetEffects', [F_CON], CAMPAIGN, true]])
        expect(storage.set).not.toHaveBeenCalled()
        expect(setRuntimeValue).toHaveBeenCalledTimes(1)
        expect(addEntry).not.toHaveBeenCalled()
    })
})

describe('cleanupConcentrationEffects — break cleanup filter semantics', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        h.stores.clear()
        h.cs = null
    })

    it('generic sweep drains every concentration te by caster — foreign source, non-concentration duration and the caster-channel beacon survive/drain exactly', async () => {
        const OWN = { source: 'Alice', effect: 'haste', target: 'Bob', duration: 'concentration' }
        const F_SRC = { source: 'Charlie', effect: 'haste', target: 'Dave', duration: 'concentration' }
        const F_TIME = { source: 'Alice', effect: 'aid', target: 'Bob', duration: '1 hour' }
        // SP-014: beaconOfHopeHandler stamps te.caster (no te.source) — survives the
        // generic source-keyed sweep and is drained by the beacon lane matching either channel.
        const BEACON = { target: 'Eve', effect: 'beacon_of_hope', caster: 'Alice', duration: 'concentration' }
        seedCampaign([OWN, BEACON, F_SRC, F_TIME])
        setCs([])

        // Spell name deliberately differs from the drained tes: cleanup keys on CASTER, not spell name.
        await cleanupConcentrationEffects('Alice', 'Invisibility', CAMPAIGN)

        expect(te()).toEqual([F_SRC, F_TIME])
        expect(revertTruePolymorph).not.toHaveBeenCalled()
        expectAllWritesCampaignPinned()
    })

    it('invisibility break clears both active-invisibility flags of this caster only, rewriting the campaign doc exactly', async () => {
        const ALICE_VIS = { source: 'Alice', duration: 'concentration', effect: 'invisibility', target: 'Bob' }
        const ALICE_GREAT = { source: 'Alice', duration: 'concentration', effect: 'greater_invisibility', target: 'Bob' }
        const CHARLIE_VIS = { source: 'Charlie', duration: 'concentration', effect: 'invisibility', target: 'Eve' }
        seedCampaign([ALICE_VIS, ALICE_GREAT, CHARLIE_VIS], {
            _activeInvisibility_Bob: 'Alice',
            _activeGreaterInvisibility_Bob: 'Alice',
            _activeInvisibility_Eve: 'Charlie',
        })

        await cleanupConcentrationEffects('Alice', 'Invisibility', CAMPAIGN)

        // Both prefixes cleared for the matching caster; the other caster's flag and te untouched, byte-identical.
        expect(h.doc('campaign')).toEqual({
            targetEffects: [CHARLIE_VIS],
            _activeInvisibility_Eve: 'Charlie',
        })
        expect(teWrites()).toEqual([['campaign', 'targetEffects', [CHARLIE_VIS], CAMPAIGN, true]])
    })

    it('calm_emotions immunity restores suppressed conditions — ONE merged write per target, exact final bytes, never duplicating', async () => {
        // Falsifier leg: Bob already has 'poisoned' — only the missing condition is appended, once, one write.
        const calmBob = { source: 'Alice', duration: 'concentration', effect: 'calm_emotions', mode: 'immunity', suppressedConditions: ['frightened', 'poisoned'], target: 'Bob' }
        // Multi-missing leg (former pinned defect #990-fix(a)): per-loop splices off a stale snapshot dropped
        // earlier restores; the canon shape (fix#27 §39, useInitiativeEffects.js:178-184) accumulates into ONE
        // merged write per target — final bytes ['frightened','paralyzed'], exactly one write.
        const calmCharlie = { source: 'Alice', duration: 'concentration', effect: 'calm_emotions', mode: 'immunity', suppressedConditions: ['frightened', 'paralyzed'], target: 'Charlie' }
        // No-change arm (#1512-restore-arms parity): Dave holds both suppressed conditions (one opposite-cased) —
        // case-insensitive skip-existing means restored === conditions, ZERO writes; falsifies an
        // unguarded always-write.
        const calmDave = { source: 'Alice', duration: 'concentration', effect: 'calm_emotions', mode: 'immunity', suppressedConditions: ['frightened', 'paralyzed'], target: 'Dave' }
        seedCampaign([calmBob, calmCharlie, calmDave])
        setCs([{ name: 'Bob' }, { name: 'Charlie' }])
        seed('Bob', { activeConditions: ['poisoned'] })
        seed('Dave', { activeConditions: ['Frightened', 'paralyzed'] })

        await cleanupConcentrationEffects('Alice', 'Calm Emotions', CAMPAIGN)

        expect(h.doc('Bob').activeConditions).toEqual(['poisoned', 'frightened'])
        expect(callsFor('Bob', 'activeConditions')).toEqual([['Bob', 'activeConditions', ['poisoned', 'frightened'], CAMPAIGN]])
        // Exact final bytes + exactly ONE merged write (te casing preserved).
        expect(callsFor('Charlie', 'activeConditions')).toEqual([['Charlie', 'activeConditions', ['frightened', 'paralyzed'], CAMPAIGN]])
        expect(h.doc('Charlie').activeConditions).toEqual(['frightened', 'paralyzed'])
        // No-change arm — zero writes, store byte-identical.
        expect(callsFor('Dave', 'activeConditions')).toHaveLength(0)
        expect(h.doc('Dave').activeConditions).toEqual(['Frightened', 'paralyzed'])
        expect(te()).toEqual([])
    })

    it('conditions granted by the broken caster are removed only when no other te still grants them, each removal logged', async () => {
        // tasha-shaped te (real producer stamps conditions[] + duration 'concentration', lowercase):
        // the generic sweep drains it and its conditions — the dedicated tasha lane is inert on a
        // faithful store, so exactly two condition removals must be logged (no duplicate removal).
        const hold = { source: 'Alice', duration: 'concentration', effect: 'hold_person', target: 'Bob', condition: 'paralyzed' }
        const tasha = { source: 'Alice', duration: 'concentration', effect: 'tashas_hideous_laughter', target: 'Bob', conditions: ['prone', 'incapacitated'] }
        const otherFreeze = { source: 'Charlie', duration: 'concentration', effect: 'freeze', target: 'Bob', condition: 'paralyzed' }
        seedCampaign([hold, tasha, otherFreeze])
        setCs([{ name: 'Bob' }])
        seed('Bob', { activeConditions: ['paralyzed', 'prone', 'incapacitated', 'poisoned'] })

        await cleanupConcentrationEffects('Alice', 'Hold Person', CAMPAIGN)

        // 'paralyzed' survives — Charlie's te still grants it; prone/incapacitated go, poisoned untouched.
        expect(h.doc('Bob').activeConditions).toEqual(['paralyzed', 'poisoned'])
        expect(te()).toEqual([otherFreeze])
        expect(logConditionEvent).toHaveBeenCalledTimes(2)
        expect(logConditionEvent).toHaveBeenNthCalledWith(1, {
            campaignName: CAMPAIGN, action: 'removed', creatureName: 'Bob',
            conditionLabel: 'prone', dc: 'Concentration lost by Alice',
        })
        expect(logConditionEvent).toHaveBeenNthCalledWith(2, {
            campaignName: CAMPAIGN, action: 'removed', creatureName: 'Bob',
            conditionLabel: 'incapacitated', dc: 'Concentration lost by Alice',
        })
    })

    it('a manual-add (no-duration) tasha te is drained by the dedicated lane on ANY caster break — prone+incapacitated stripped once with the combined log label', async () => {
        // Producer canon stamps duration 'concentration' (tashasLaughterHandler.js:106), so the
        // faithful-store leg is pinned above (generic sweep drains, dedicated lane inert). The
        // manual-add shape (buildEffectEntry — NO clock, B5-13) is invisible to the generic
        // sweep; only clearTashasHideousLaughter (cleanup dispatch :448) removes it — the same
        // sibling-cleaner shape S109 pinned for the aura te. The lane keys on caster+effect,
        // never the spell name: an unrelated break still drains it.
        const manualTasha = { target: 'Bob', effect: 'tashas_hideous_laughter', source: 'Alice', conditions: ['prone', 'incapacitated'] }
        seedCampaign([manualTasha])
        seed('Bob', { activeConditions: ['prone', 'incapacitated', 'poisoned'] })

        await cleanupConcentrationEffects('Alice', 'Fireball', CAMPAIGN)

        expect(h.doc('Bob').activeConditions).toEqual(['poisoned'])
        expect(h.doc('campaign').targetEffects).toBeUndefined()
        expect(teWrites()).toHaveLength(0)
        // Drained bucket evicts, never an [] POST (targetEffectsBucket drain-to-evict law).
        expect(teDeletes()).toEqual([['campaign', 'targetEffects', CAMPAIGN]])
        // The dedicated lane's combined label — distinct from the generic leg's per-condition rows.
        expect(logConditionEvent).toHaveBeenCalledTimes(1)
        expect(logConditionEvent).toHaveBeenCalledWith({
            campaignName: CAMPAIGN, action: 'removed', creatureName: 'Bob',
            conditionLabel: 'Prone, Incapacitated', dc: 'Concentration lost by Alice',
        })
    })

    it('break drains the caster pendingExpirations through the expiration lane once per entry and empties the list', async () => {
        const exp1 = { effects: ['exp1'], target: 'Bob' }
        const exp2 = { effects: ['exp2'], target: 'Eve' }
        seedCampaign([])
        seed('Alice', { pendingExpirations: [exp1, exp2] })

        await cleanupConcentrationEffects('Alice', 'Witch Bolt', CAMPAIGN)

        expect(clearExpirationEffects).toHaveBeenCalledTimes(2)
        expect(clearExpirationEffects).toHaveBeenNthCalledWith(1, ['exp1'], 'Bob', 'Alice', CAMPAIGN, exp1)
        expect(clearExpirationEffects).toHaveBeenNthCalledWith(2, ['exp2'], 'Eve', 'Alice', CAMPAIGN, exp2)
        expect(h.doc('Alice').pendingExpirations).toEqual([])
        expect(teWrites()).toHaveLength(0)
    })

    it('buff sweeps strip caster-attributed leftovers only — foreign caster\'s stamped buffs survive byte-intact', async () => {
        const AoL_A = { name: 'Aura of Life', sourceCharacter: 'Alice' }
        const PFP_A = { name: 'Protection from Poison', sourceCharacter: 'Alice' }
        const FF_A = { name: 'Faerie Fire', source: 'Alice' }
        const CE_A = { name: 'Calm Emotions', sourceCharacter: 'Alice' }
        const HASTE_B = { name: 'Haste' }
        const AoL_C = { name: 'Aura of Life', sourceCharacter: 'Charlie' }
        const FF_C = { name: 'Faerie Fire', source: 'Charlie' }
        const CE_C = { name: 'Calm Emotions', sourceCharacter: 'Charlie' }
        const HASTE_C = { name: 'Haste' }
        seedCampaign([
            { target: 'Bob', effect: 'faerie_fire', source: 'Alice', duration: 'concentration' },
            // No-duration holy te: misses the generic duration sweep, dies only to the holy lane.
            { target: 'Bob', effect: 'holy_aura', source: 'Alice' },
            { target: 'Dave', effect: 'haste', source: 'Charlie', duration: 'concentration' },
        ])
        setCs([{ name: 'Bob' }, { name: 'Charlie' }])
        seed('Bob', {
            activeBuffs: [AoL_A, PFP_A, FF_A, CE_A, HASTE_B],
            auraOfLifeHpMaxProtected: true,
            auraOfPuritySaveAdvantageConditions: ['frightened'],
        })
        seed('Charlie', { activeBuffs: [AoL_C, FF_C, CE_C, HASTE_C] })
        // Dirty arms (#990-fix(d)): Alice HOLDS holy-aura keys — the reset must fire (clean arm pinned
        // zero-write in the byte-inert test below).
        seed('Alice', { holyAuraTargets: ['Bob'], holyAuraSaveDc: 15 })

        await cleanupConcentrationEffects('Alice', 'Faerie Fire', CAMPAIGN)

        // Caster-match strips across every attribution channel: calm lane (sourceCharacter —
        // matches the calmEmotionsHandler.js:186 stamp), cleanupBuffsByName (name+attribution —
        // FF_A's producer stamps b.source, faerieFireHandler.js:56), aura/PFP/holy lanes.
        expect(h.doc('Bob').activeBuffs).toEqual([HASTE_B])
        // #990-fix(b)(c): Charlie's own buffs all survive byte-identical with ZERO writes to its
        // store — no cross-caster strip on any lane.
        expect(h.doc('Charlie').activeBuffs).toEqual([AoL_C, FF_C, CE_C, HASTE_C])
        expect(callsFor('Charlie', 'activeBuffs')).toHaveLength(0)
        expect(h.doc('Bob').auraOfLifeHpMaxProtected).toBe(false)
        // S172 (#1193): the purity conditions-key leg is LIVENESS-scoped — Bob carries NO
        // Aura of Purity buff, so the stored (enforcement-inert, badge-inert) list is cleared as
        // dead-record cleanup. A creature whose purity buff SURVIVES the break keeps its key
        // byte-intact — pinned by the S172/#1193 two-caster test below.
        expect(h.doc('Bob').auraOfPuritySaveAdvantageConditions).toEqual([])
        // Caster-owned auxiliary holy-aura keys reset (dirty leg, #990-fix(d)).
        expect(h.doc('Alice').holyAuraTargets).toEqual([])
        expect(h.doc('Alice').holyAuraSaveDc).toBe(null)
        expect(te()).toEqual([{ target: 'Dave', effect: 'haste', source: 'Charlie', duration: 'concentration' }])
        expect(logConditionEvent).not.toHaveBeenCalled()
        expectAllWritesCampaignPinned()
    })

    it('S109 (#1180): the aura te joins the sibling-cleaner lane — BOTH producer shapes of the breaking caster\'s aura te die at the seam (the no-duration manual-add shape only the aura lane can see), a foreign caster\'s aura te survives byte-intact', async () => {
        // Cast-lane shape (registerTargetEffect stamps source + duration
        // 'concentration'): the generic caster sweep drains it. Manual-add shape
        // (buildEffectEntry — NO duration: B5-13 never fabricates a clock): the
        // generic sweep CANNOT see it — only the aura lane's
        // removeTargetEffectsByEffect (the clearProtectionFromPoison /
        // clearFaerieFire sibling shape) removes it. Caster-scoped exactly like
        // the siblings: Charlie's aura te survives byte-intact.
        const AURA_CAST = { target: 'Bob', effect: 'aura_of_purity', source: 'Alice', duration: 'concentration' }
        const AURA_MANUAL = { target: 'Eve', effect: 'aura_of_purity', source: 'Alice' }
        const AURA_FOREIGN = { target: 'Zoe', effect: 'aura_of_purity', source: 'Charlie' }
        seedCampaign([AURA_CAST, AURA_MANUAL, AURA_FOREIGN])
        setCs([{ name: 'Bob' }, { name: 'Eve' }, { name: 'Zoe' }])

        await cleanupConcentrationEffects('Alice', 'Aura of Purity', CAMPAIGN)

        // Both aura legs drained in lane order (generic sweep first, then the
        // aura lane) — exact survivors, exact write bytes per lane, campaign-
        // pinned on every write.
        expect(te()).toEqual([AURA_FOREIGN])
        expect(teWrites()).toEqual([
            ['campaign', 'targetEffects', [AURA_MANUAL, AURA_FOREIGN], CAMPAIGN, true],
            ['campaign', 'targetEffects', [AURA_FOREIGN], CAMPAIGN, true],
        ])
        expectAllWritesCampaignPinned()
    })

    it('S172 (#1193): the purity conditions-key clear is liveness-scoped — the second caster\'s break leaves the owner\'s live-aura key byte-intact with ZERO key writes, and the owner\'s own break (last purity buff stripped) still clears it', async () => {
        // Faithful two-caster store (producer shapes): Alice casts purity — buff row
        // sourceCharacter 'Alice' + the flat key + the cast-lane te (auraOfPurityHandler).
        // Dan casts on the SAME target — the handler's name-only existingAura gate adds NO
        // second buff row; Dan's cast overwrites the flat key (which carries NO caster stamp)
        // and stamps his own te. Dan's concentration breaks: the te lane kills only Dan's te
        // (#1180), the buff filter finds no Dan row (Alice's survives), and the key must
        // survive too — the enforcement gate (conditionSaveService rollConditionSave:
        // isAuraOfPurityActive && key-includes) is still live for Alice's concentrating aura.
        // Pre-fix the key clear was UNCONDITIONAL: any non-purity caster's break wiped it,
        // killing Alice's save-advantage leg mid-aura.
        const SEVEN = ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'poisoned', 'stunned']
        const AURA_BUFF_ALICE = { name: 'Aura of Purity', effect: 'aura_of_purity', sourceCharacter: 'Alice', resistanceTypes: ['poison'] }
        const TE_ALICE = { target: 'Bob', effect: 'aura_of_purity', source: 'Alice', duration: 'concentration' }
        const TE_DAN = { target: 'Bob', effect: 'aura_of_purity', source: 'Dan', duration: 'concentration' }
        seedCampaign([TE_ALICE, TE_DAN])
        setCs([{ name: 'Bob' }])
        seed('Bob', { activeBuffs: [AURA_BUFF_ALICE], auraOfPuritySaveAdvantageConditions: [...SEVEN] })

        // Leg 1 — Dan's break: his te dies (generic sweep), Alice's aura faces ALL survive
        // byte-intact, and the key + buffs take ZERO writes (not even a rewrite).
        await cleanupConcentrationEffects('Dan', 'Aura of Purity', CAMPAIGN)

        expect(te()).toEqual([TE_ALICE])
        expect(teWrites()).toEqual([['campaign', 'targetEffects', [TE_ALICE], CAMPAIGN, true]])
        expect(h.doc('Bob').activeBuffs).toEqual([AURA_BUFF_ALICE])
        expect(h.doc('Bob').auraOfPuritySaveAdvantageConditions).toEqual(SEVEN)
        expect(callsFor('Bob', 'auraOfPuritySaveAdvantageConditions')).toHaveLength(0)
        expect(callsFor('Bob', 'activeBuffs')).toHaveLength(0)

        // Leg 2 — the OWNER's break (her broken spell IS 'Aura of Purity'): her buff row + te
        // die and the key clear fires — cleanupBuffsByName strips her row BEFORE the aura lane,
        // so no purity buff survives Bob and the aura is dead: the liveness gate clears the
        // dead record. The emptied te bucket drains-to-evict (producer law,
        // targetEffectsBucket.js).
        await cleanupConcentrationEffects('Alice', 'Aura of Purity', CAMPAIGN)

        expect(h.doc('campaign').targetEffects).toBeUndefined()
        expect(h.doc('Bob').activeBuffs).toEqual([])
        expect(h.doc('Bob').auraOfPuritySaveAdvantageConditions).toEqual([])
        expect(callsFor('Bob', 'auraOfPuritySaveAdvantageConditions')).toEqual([
            ['Bob', 'auraOfPuritySaveAdvantageConditions', [], CAMPAIGN],
        ])
        expectAllWritesCampaignPinned()
    })

    it('Resistance break nulls the chosen type AND the used-this-turn latch with exact writes, and never touches roster creatures that never chose', async () => {
        // Full-payload leg for Resistance (the latch + cross-creature zero-write guard are pinned ONLY here —
        // the dispatch-table test in concentrationService.test.js covers the routing of this and the
        // Energy/Stone-Skin spells at marker-byte level, so their null legs are dropped as duplicates).
        setCs([{ name: 'Bob' }, { name: 'Charlie' }])

        seed('Bob', { resistanceChosenDamageType: 'fire', resistanceUsedThisTurn: true })
        await cleanupConcentrationEffects('Alice', 'Resistance', CAMPAIGN)
        // Chosen type + used-this-turn latch both cleared, each with exactly one campaign-pinned write.
        expect(callsFor('Bob', 'resistanceChosenDamageType')).toEqual([['Bob', 'resistanceChosenDamageType', null, CAMPAIGN]])
        expect(callsFor('Bob', 'resistanceUsedThisTurn')).toEqual([['Bob', 'resistanceUsedThisTurn', false, CAMPAIGN]])
        // Cross-creature falsifier: Charlie never chose — the roster-wide loop must skip it silently.
        expect(callsFor('Charlie', 'resistanceChosenDamageType')).toHaveLength(0)
        expect(callsFor('Charlie', 'resistanceUsedThisTurn')).toHaveLength(0)
        expect(h.doc('Charlie').resistanceChosenDamageType).toBeUndefined()
    })

    it('break reverts object transforms once per transform te — string and array targets, foreign caster untouched', async () => {
        const tfString = { source: 'Alice', duration: 'concentration', effect: 'object_transform', target: 'Bob' }
        const tfArray = { source: 'Alice', duration: 'concentration', effect: 'object_transform', target: ['Eve', 'vase'] }
        const tfForeign = { source: 'Charlie', duration: 'concentration', effect: 'object_transform', target: 'Zoe' }
        seedCampaign([tfString, tfArray, tfForeign])

        await cleanupConcentrationEffects('Alice', 'True Polymorph', CAMPAIGN)

        expect(revertTruePolymorph.mock.calls).toEqual([['Bob', CAMPAIGN], ['Eve', CAMPAIGN]])
        expect(te()).toEqual([tfForeign])
    })

    it('flesh to stone break strips ONLY restrained — residual Petrified SURVIVES (NBb-3 ruling) — stamp nulled + prompt cleared; the dirty leg writes the te once, the clean leg (te already drained by the generic sweep) takes ZERO churn (#990-fix(d))', async () => {
        // NBb-3 CONFIRMATION (petrification ruling 2026-11-29): 5e + 2024 spells.json Flesh to Stone is
        // concentration "up to 1 minute"; after the ceiling (or any break) a petrified victim stays a
        // statue: the lane filters ONLY 'restrained', so residual 'petrified' survives byte-for-byte and
        // positionally — class 5, manual GM only, the lane never arms a clock for it.
        //
        // DIRTY leg: no-duration stone te misses the generic sweep — the lane's own removal write fires once.
        const stoneBob = { target: 'Bob', effect: 'flesh_to_stone', source: 'Alice' }
        const stoneZoe = { target: 'Zoe', effect: 'flesh_to_stone', source: 'Charlie' }
        seedCampaign([stoneBob, stoneZoe], {
            _fleshToStone_Bob: { casterName: 'Alice' },
            _fleshToStone_Zoe: { casterName: 'Charlie' },
        })
        seed('Bob', { activeConditions: ['restrained', 'petrified', 'poisoned'] })

        await cleanupConcentrationEffects('Alice', 'Flesh to Stone', CAMPAIGN)

        // Restrained-only filter, never a blanket purge: petrified PRESERVED positionally, poisoned untouched.
        expect(h.doc('Bob').activeConditions).toEqual(['petrified', 'poisoned'])
        expect(h.doc('campaign')._fleshToStone_Bob).toBe(null)
        expect(h.doc('campaign')._fleshToStone_Zoe).toEqual({ casterName: 'Charlie' })
        expect(teWrites()).toEqual([['campaign', 'targetEffects', [stoneZoe], CAMPAIGN]])
        expect(clearFleshToStonePrompt).toHaveBeenCalledTimes(1)
        expect(clearFleshToStonePrompt).toHaveBeenCalledWith(CAMPAIGN, 'Bob')
        expect(revertTruePolymorph).not.toHaveBeenCalled()

        // CLEAN leg: the duration-carrying stone te is drained by the generic sweep BEFORE the flesh
        // lane re-reads. Pre-#990-fix(d) the lane re-wrote the unchanged array (churn); now it
        // contributes ZERO te writes yet still strips the condition, nulls the stamp and clears the
        // prompt. seedCampaign replaces the campaign store wholesale — leg 1's rows are gone.
        const conStone = { target: 'Eve', effect: 'flesh_to_stone', source: 'Alice', duration: 'concentration' }
        seedCampaign([conStone], { _fleshToStone_Eve: { casterName: 'Alice' } })
        seed('Eve', { activeConditions: ['restrained', 'poisoned'] })

        await cleanupConcentrationEffects('Alice', 'Flesh to Stone', CAMPAIGN)

        // Still exactly leg 1's write — the clean leg added none; the drained bucket evicts instead
        // of a [] POST (targetEffectsBucket drain-to-evict law).
        expect(teWrites()).toEqual([['campaign', 'targetEffects', [stoneZoe], CAMPAIGN]])
        expect(teDeletes()).toEqual([['campaign', 'targetEffects', CAMPAIGN]])
        expect(h.doc('campaign').targetEffects).toBeUndefined()
        expect(h.doc('Eve').activeConditions).toEqual(['poisoned'])
        expect(h.doc('campaign')._fleshToStone_Eve).toBe(null)
        expect(clearFleshToStonePrompt).toHaveBeenCalledTimes(2)
        expect(clearFleshToStonePrompt).toHaveBeenNthCalledWith(2, CAMPAIGN, 'Eve')
    })

    it('break without a spell name is byte-inert — zero store writes, dispatch-only collaborators', async () => {
        // Honest zero-cleanup leg (#934): nothing matches, nothing is removed...
        const F_CON = { source: 'Charlie', effect: 'haste', target: 'Dave', duration: 'concentration' }
        seedCampaign([F_CON])

        await cleanupConcentrationEffects('Alice', undefined, CAMPAIGN)

        // ...and FULLY inert: the break log is skipped (no spell name), summons + heroism
        // are collaborator dispatches (no store writes), and the holy-aura caster keys are
        // dirty-guarded — Alice holds neither key, so the pre-#990-fix(d) two unconditional
        // reset writes are gone: ZERO setRuntimeValue calls. Dirty arm pinned in the buff-sweep
        // test above.
        expect(addEntry).not.toHaveBeenCalled()
        expect(removeSummonedCreatures).toHaveBeenCalledWith('Alice', CAMPAIGN)
        expect(removeHeroismBuff).toHaveBeenCalledWith('Alice', CAMPAIGN)
        expect(te()).toEqual([F_CON])
        expect(setRuntimeValue).not.toHaveBeenCalled()
    })
})