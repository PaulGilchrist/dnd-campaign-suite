// @maintained-by-ai 2026-12-12
// passWithoutTraceService — applyPassWithoutTraceEffect producer lane. Live cast:
// gatePassWithoutTrace (spellGates.js) -> pass_without_trace_target_selection popup
// (CreatureTargetPopups.jsx) -> handlePassWithoutTraceConfirm (useCustomHandlers.js)
// -> this service (re-exported via automation/index.js). The sibling
// useCustomHandlers.passWithoutTrace.test.js delegates "+10 bonus build,
// dedupe/rollback" here — the fan-out tests below own those numbers.
// triggerPassWithoutTraceSpell is a DEAD EXPORT (zero production callers anywhere in
// src/server/public; the live lane never routes through it); its drift-pin tests were
// removed in the 2026-12-12 audit — delete the export with them (reported upstream).
// Owns: te fan-out exact bytes (dedupe target+effect+source, in-place refresh,
// copy-on-write, no clock keys), spell+automation log entries, popup envelope,
// log-failure isolation, empty/non-array store recovery, casting_time guard
// (#1156 — corrupt-only honest absence) + the #1067 bare slot guard (a
// level-less row refuses loudly, zero side effects).
// Covered elsewhere: confirm lane (slot payment, concentration, five-positional
// contract) -> useCustomHandlers.passWithoutTrace.test.js; te consumer read
// (+10 Dexterity (Stealth)) -> conditionEffectsCompute.test.js; rest sweeps ->
// restRules-shortRest/longRest tests; buff activation + backstop clock ->
// passWithoutTraceHandler.test.js; free-cast grants/consumption -> shadow-arts tests.
// NO-CLOCK: te stores duration:'concentration' only — no backstop clock at cast
// (hour-scale 'rest' rung of the elapsed-time ladder; GW-a parked). Clear owners:
// the caster's own concentration break + both rest sweeps.
import { readFileSync } from 'fs'
import { applyPassWithoutTraceEffect } from './passWithoutTraceService.js'
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../ui/logService.js'

// Load-shaving only: the service statically imports executeHandler for the dead
// trigger forwarder; the apply lane never calls it. Mocked so the ~200-handler
// automation graph stays out of this test's module load.
vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}))

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}))

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}))

const CAMPAIGN = 'test-campaign'

// Disk canon for both rulesets — the apply lane reads spell.level + spell.casting_time.
const findSpell = file => JSON.parse(readFileSync(file, 'utf8')).find(s => s.name === 'Pass Without Trace')
const SPELL_5E = findSpell('public/data/spells.json')
const SPELL_2024 = findSpell('public/data/2024/spells.json')

// Argument-keyed STATEFUL store fake, faithful to the production signatures
// (useRuntimeState.js: getRuntimeValue(owner, key) 2-arg,
// setRuntimeValue(owner, key, value, campaign)). Refuses any access outside the
// campaign/targetEffects lane; records op order for read-before-write /
// log-after-store auditing.
function makeStoreFake() {
    const data = new Map()
    const ops = []
    return {
        ops,
        seed(key, value) { data.set(key, value) },
        get(characterKey, propertyName) {
            if (characterKey !== 'campaign' || propertyName !== 'targetEffects') {
                throw new Error(`passWithoutTraceService must only read campaign/targetEffects, got ${characterKey}/${propertyName}`)
            }
            ops.push('read')
            return data.has(propertyName) ? data.get(propertyName) : null
        },
        set(characterKey, propertyName, value, campaignName) {
            if (characterKey !== 'campaign' || propertyName !== 'targetEffects' || campaignName !== CAMPAIGN) {
                throw new Error(`unexpected runtime write: ${characterKey}/${propertyName}/${campaignName}`)
            }
            ops.push('write')
            data.set(propertyName, value)
        },
    }
}

let store
let order
let failSpec // { type: 'spell' | 'automation', err } — per-test log-failure injection

describe('passWithoutTraceService (apply producer lane)', () => {
    beforeEach(() => {
        vi.resetAllMocks()
        store = makeStoreFake()
        order = store.ops // single ledger: store.ops IS order (op order audited)
        failSpec = null
        getRuntimeValue.mockImplementation((...args) => store.get(...args))
        setRuntimeValue.mockImplementation((...args) => store.set(...args))
        addEntry.mockImplementation((campaign, entry) => {
            order.push('log')
            if (failSpec && failSpec.type === entry.type) return Promise.reject(failSpec.err)
            return Promise.resolve(entry)
        })
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('returns null for invalid targetNames with zero store/log side effects', async () => {
        // one value per guard clause: falsy, non-array, empty array
        for (const bad of [null, 'Druid', {}, []]) {
            const result = await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, bad)
            expect(result).toBeNull()
        }
        expect(order).toEqual([])
    })

    it('fans out exact te rows: order-preserving, dedupes per target+effect+source, refreshes stale rows in place, leaves unrelated rows by identity, copy-on-write', async () => {
        const staleSameKey = { target: 'Druid', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 1, duration: 'concentration', bonusExpression: '+10', stale: true }
        const unrelatedOtherEffect = { target: 'Rogue', effect: 'beacon_of_hope', source: 'Cleric' }
        const sameEffectOtherSource = { target: 'Druid', effect: 'pass_without_trace_bonus', source: 'Cleric', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' }
        const seedArray = [staleSameKey, unrelatedOtherEffect, sameEffectOtherSource]
        store.seed('targetEffects', seedArray)

        await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Druid', 'Barbarian', 'Druid'])

        const expectedDruid = { target: 'Druid', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' }
        const expectedBarbarian = { target: 'Barbarian', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' }

        // ONE whole-bucket write on the campaign/targetEffects lane
        expect(setRuntimeValue).toHaveBeenCalledTimes(1)
        const [wOwner, wKey, written, wCampaign] = setRuntimeValue.mock.calls[0]
        expect([wOwner, wKey, wCampaign]).toEqual(['campaign', 'targetEffects', CAMPAIGN])
        // stale same-key row replaced IN PLACE (index 0), duplicate target collapsed,
        // unrelated rows preserved BY IDENTITY — same effect from a DIFFERENT source
        // is NOT collapsed (dedupe key is target+effect+source)
        expect(written).toHaveLength(4)
        expect(written[0]).toEqual(expectedDruid)
        expect(Object.keys(written[0])).toEqual(['target', 'effect', 'source', 'slotLevel', 'duration', 'bonusExpression']) // no clock/timestamp keys, stale keys gone
        expect(written[1]).toBe(unrelatedOtherEffect)
        expect(written[2]).toBe(sameEffectOtherSource)
        expect(written[3]).toEqual(expectedBarbarian)
        // input stored array not mutated (copy-on-write)
        expect(seedArray).toHaveLength(3)
        expect(seedArray[0]).toBe(staleSameKey)
        // read-before-write, logs after store
        expect(order).toEqual(['read', 'write', 'log', 'log'])
    })

    it('re-cast through the stateful store refreshes slotLevel without duplicating targets', async () => {
        await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Druid', 'Barbarian'])
        const upcast = { ...SPELL_2024, level: 3 }
        await applyPassWithoutTraceEffect(upcast, { name: 'Druid' }, CAMPAIGN, null, ['Druid'])

        const second = setRuntimeValue.mock.calls[1][2]
        expect(second).toHaveLength(2)
        expect(second[0]).toEqual({ target: 'Druid', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 3, duration: 'concentration', bonusExpression: '+10' })
        expect(second[1]).toEqual({ target: 'Barbarian', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' })
        expect(setRuntimeValue).toHaveBeenCalledTimes(2)
    })

    it('logs full-set spell + automation entries (both rulesets) and returns the exact popup envelope', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(1760000000000)
        const TS = Date.now()

        const result = await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Druid', 'Barbarian'])

        expect(addEntry).toHaveBeenCalledTimes(2)
        expect(addEntry.mock.calls[0]).toEqual([CAMPAIGN, {
            type: 'spell',
            characterName: 'Druid',
            targetName: 'Druid',
            targets: ['Druid', 'Barbarian'],
            spellName: 'Pass Without Trace',
            spellLevel: 2,
            castingTime: '1 action',
            description: 'Druid casts Pass Without Trace on Druid, Barbarian.',
            timestamp: TS,
        }])
        expect(addEntry.mock.calls[1]).toEqual([CAMPAIGN, {
            type: 'automation',
            characterName: 'Druid',
            automationType: 'pass_without_trace',
            name: 'Pass Without Trace',
            description: 'Pass Without Trace cast: 2 creature(s) affected — Druid, Barbarian. Each has +10 to Dexterity (Stealth) checks and leaves no tracks.',
            timestamp: TS,
        }])
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Pass Without Trace',
                description: 'Pass Without Trace cast: 2 creature(s) affected — Druid, Barbarian. Each has +10 to Dexterity (Stealth) checks and leaves no tracks.',
            },
        })

        // 2024 disk row: castingTime byte is read from the passed spell ('Action'), not hardcoded
        addEntry.mockClear()
        await applyPassWithoutTraceEffect(SPELL_2024, { name: 'Druid' }, CAMPAIGN, null, ['Druid'])
        expect(addEntry.mock.calls[0][1].castingTime).toBe('Action')
    })

    it('isolates each log rejection so the store write and popup survive', async () => {
        const consoleSpy = vi.spyOn(console, 'error')

        // invocation 1: SPELL log rejects -> only cast-catch fires; automation log still attempted.
        const errCast = new Error('DB error')
        failSpec = { type: 'spell', err: errCast }
        const r1 = await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Druid'])
        await new Promise(resolve => setTimeout(resolve, 0)) // flush rejection microtasks
        expect(consoleSpy).toHaveBeenCalledTimes(1)
        expect(consoleSpy).toHaveBeenCalledWith('[passWithoutTrace] Error logging cast:', errCast)
        expect(order).toEqual(['read', 'write', 'log', 'log'])

        // invocation 2: AUTOMATION log rejects -> only automation-catch fires.
        order.length = 0
        consoleSpy.mockClear()
        const errAuto = new Error('DB error 2')
        failSpec = { type: 'automation', err: errAuto }
        const r2 = await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Druid'])
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(consoleSpy).toHaveBeenCalledTimes(1)
        expect(consoleSpy).toHaveBeenCalledWith('[passWithoutTrace] Error logging automation:', errAuto)
        expect(order).toEqual(['read', 'write', 'log', 'log'])

        // cast outcome intact; store writes unaffected by log failures
        expect(r1.type).toBe('popup')
        expect(r2.type).toBe('popup')
        expect(setRuntimeValue).toHaveBeenCalledTimes(2)
        consoleSpy.mockRestore()
    })

    it('replaces empty/non-array stored effects, and applies with no spell-name gate (corrupt casting_time gets honest absence + loud guard — #1156; spell level required — #1067 guard)', async () => {
        // empty store (fake reads null) -> fresh array written back
        await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Druid'])
        expect(setRuntimeValue.mock.calls[0][2]).toEqual([
            { target: 'Druid', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' },
        ])

        // non-array stored value is silently discarded and replaced
        store.seed('targetEffects', 'not-an-array')
        await applyPassWithoutTraceEffect(SPELL_5E, { name: 'Druid' }, CAMPAIGN, null, ['Barbarian'])
        expect(setRuntimeValue.mock.calls[1][2]).toEqual([
            { target: 'Barbarian', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' },
        ])

        // hand-built spell (no casting_time): HONEST ABSENCE + the loud guard
        // (#1156 — the retired `|| '1 action'` tail fabricated a claim on the
        // corrupt-only face; disk census: BOTH rulesets author casting_time on
        // the PWT row — 5e '1 action' / 2024 'Action'); slotLevel flows from
        // the real level (the retired `|| 1` tail fabricated slotLevel 1 for a
        // level-less row — #1067 refuses instead); no name gate — dispatch is
        // by automation type from the confirm lane only, so a differently-named
        // spell object still produces the PWT row and the log spells the
        // hardcoded 'Pass Without Trace', never spell.name.
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        await applyPassWithoutTraceEffect({ name: 'Sanctuary', level: 2 }, { name: 'Druid' }, CAMPAIGN, null, ['Druid'])
        expect(consoleSpy).toHaveBeenCalledWith('[passWithoutTrace] applyPassWithoutTraceEffect: spell row carries no casting_time — cast log row omits castingTime (honest absence; no fabricated "1 action").')
        consoleSpy.mockRestore()
        expect(setRuntimeValue.mock.calls[2][2]).toEqual([
            { target: 'Barbarian', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' },
            { target: 'Druid', effect: 'pass_without_trace_bonus', source: 'Druid', slotLevel: 2, duration: 'concentration', bonusExpression: '+10' },
        ])
        expect(addEntry.mock.calls.at(-2)[1]).toMatchObject({
            spellName: 'Pass Without Trace',
            spellLevel: 2,
        })
        expect(addEntry.mock.calls.at(-2)[1].castingTime).toBeUndefined()
    })

    // Class A B5-13 bare slot guard (#1067): spell.level nullish -> LOUD refusal,
    // zero store/log side effects (the guard precedes every read/write).
    it('refuses a level-less spell loudly with zero store/log side effects', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        await expect(applyPassWithoutTraceEffect({ name: 'Pass Without Trace' }, { name: 'Druid' }, CAMPAIGN, null, ['Druid']))
            .rejects.toThrow('spell level is required for pass without trace')
        expect(consoleSpy).toHaveBeenCalledWith('[passWithoutTrace] applyPassWithoutTraceEffect: spell level is missing')
        expect(order).toEqual([])
        expect(setRuntimeValue).not.toHaveBeenCalled()
        expect(addEntry).not.toHaveBeenCalled()
        consoleSpy.mockRestore()
    })
})