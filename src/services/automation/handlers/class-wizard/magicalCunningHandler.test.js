// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic contract tests for the Magical Cunning Pact Magic slot-restoration
// handler: rest-usage gate, slot-availability and no-expended gates, the corrupt-bucket
// refusal (Class A no-fallback), half-max/round-up regain math from the spell-slot ladder
// (incl. Eldritch Master full regain and the S267 phantom-resources falsifier), and
// Celestial Resilience delegation (popup text append / modal passthrough / omission).
// Pure handler behaviour behind mocked runtime/log/celestial deps — stable, no churn
// expected as the app evolves.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { handle } from './magicalCunningHandler.js'

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}))

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../class-warlock/celestialResilienceHandler.js', () => ({
    handle: vi.fn(),
}))

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../ui/logService.js'
import { handle as handleCelestialResilience } from '../class-warlock/celestialResilienceHandler.js'

const campaignName = 'test-campaign'

const defaultAction = { name: 'Magical Cunning', automation: { type: 'magical_cunning' } }

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestWarlock',
        level: 5,
        abilities: [{ name: 'Charisma', bonus: 2 }],
        class: { name: 'Warlock', major: {} },
        spellAbilities: { spell_slots_level_1: 2 },
        ...overrides,
    }
}

function setupMocks() {
    vi.clearAllMocks()
    handleCelestialResilience.mockResolvedValue(null)
    getRuntimeValue.mockReturnValue(null)
    setRuntimeValue.mockResolvedValue(undefined)
}

describe('magicalCunningHandler', () => {
    beforeEach(setupMocks)

    it('returns info popup when already used this rest', async () => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'magicalCunningUsed') return true
            return null
        })

        const result = await handle(defaultAction, makePlayerStats(), campaignName, null)

        expect(result.type).toBe('popup')
        expect(result.payload.type).toBe('automation_info')
        expect(result.payload.name).toBe('Magical Cunning')
        expect(result.payload.description).toContain('already been used')
        expect(result.payload.description).toContain('Long Rest')
        expect(result.payload.automation).toEqual({ type: 'magical_cunning' })
        expect(setRuntimeValue).not.toHaveBeenCalled()
        expect(addEntry).not.toHaveBeenCalled()
    })

    it('returns info popup when no Pact Magic spell slots available (empty or undefined spellAbilities)', async () => {
        for (const spellAbilities of [{}, undefined]) {
            const result = await handle(
                defaultAction,
                makePlayerStats({ spellAbilities }),
                campaignName,
                null,
            )

            expect(result.type).toBe('popup')
            expect(result.payload.type).toBe('automation_info')
            expect(result.payload.description).toContain('requires Pact Magic spell slots')
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
        }
    })

    it('returns info popup when no slots have been expended (current slots full or runtime undefined)', async () => {
        for (const runtimeValue of [2, undefined]) {
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'spell_slots_level_1') return runtimeValue
                return null
            })

            const result = await handle(defaultAction, makePlayerStats(), campaignName, null)

            expect(result.type).toBe('popup')
            expect(result.payload.type).toBe('automation_info')
            expect(result.payload.description).toContain('No Pact Magic spell slots have been expended')
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
        }
    })

    it('refuses a corrupt stored slot bucket with the defect popup, console.error, and zero writes — no NaN slot regain (FENCE M lane 10)', async () => {
        // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 10: a corrupt
        // spell_slots_level_1 bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — both gates would PASS and the write would
        // land currentSlots + slotsToRegain = NaN into the key (a NaN
        // slot pool sails past every `<= 0` comparison forever = FREE
        // slot regain). The validate-first guard (the fontOfInspiration
        // slot-counter twin) refuses before both gates: loud
        // console.error + defect popup, ZERO writes (no slot restore, no
        // magicalCunningUsed stamp), no Celestial Resilience delegation,
        // no log row — a corrupt store is NOT a no-slots row.
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'spell_slots_level_1') return 'abc'
            return null
        })
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

        const result = await handle(defaultAction, makePlayerStats(), campaignName, null)

        expect(result.type).toBe('popup')
        expect(result.payload.type).toBe('automation_info')
        expect(result.payload.description).toBe(
            'Magical Cunning could not regain slots — its stored spell_slots_level_1 counter is invalid. Nothing was spent.',
        )
        expect(consoleSpy).toHaveBeenCalledTimes(1)
        expect(consoleSpy).toHaveBeenCalledWith(
            '[magicalCunningHandler] Refusing slot regain — stored spell_slots_level_1 is not a finite number:',
            'TestWarlock',
            'abc',
        )
        expect(setRuntimeValue).not.toHaveBeenCalled()
        expect(addEntry).not.toHaveBeenCalled()
        expect(handleCelestialResilience).not.toHaveBeenCalled()

        consoleSpy.mockRestore()
    })

    it.each([
        {
            label: 'fully expended, even max regains half',
            spellAbilities: { spell_slots_level_1: 2 },
            stored: 0,
            level: 1,
            regained: 1,
            newSlots: 1,
            description: 'Magical Cunning: Regained 1 1th-level Pact Magic spell slot. (1/2 slots available)',
        },
        {
            label: 'odd max rounds up',
            spellAbilities: { spell_slots_level_1: 3 },
            stored: 0,
            level: 1,
            regained: 2,
            newSlots: 2,
            description: 'Magical Cunning: Regained 2 1th-level Pact Magic spell slots. (2/3 slots available)',
        },
        {
            label: 'partially expended caps at half',
            spellAbilities: { spell_slots_level_1: 4 },
            stored: 1,
            level: 1,
            regained: 2,
            newSlots: 3,
            description: 'Magical Cunning: Regained 2 1th-level Pact Magic spell slots. (3/4 slots available)',
        },
        {
            label: 'highest slot level on the ladder wins',
            spellAbilities: { spell_slots_level_1: 2, spell_slots_level_2: 1, spell_slots_level_3: 2 },
            stored: 0,
            level: 3,
            regained: 1,
            newSlots: 1,
            description: 'Magical Cunning: Regained 1 3th-level Pact Magic spell slot. (1/2 slots available)',
        },
        {
            // S267 Class E falsifier: playerStats.resources is never assigned in src,
            // so a phantom resources.warlockPactMagic with a DISCRIMINATING max
            // (9 vs ladder 4 — the phantom would regain ceil(9/2)=5) must NOT steer
            // the math; a re-added dead read fails this row.
            label: 'ignores a stale resources.warlockPactMagic (S267 falsifier)',
            spellAbilities: { spell_slots_level_1: 4 },
            extraStats: { resources: { warlockPactMagic: { max: 9 } } },
            stored: 0,
            level: 1,
            regained: 2,
            newSlots: 2,
            description: 'Magical Cunning: Regained 2 1th-level Pact Magic spell slots. (2/4 slots available)',
        },
    ])('regains from the spell-slot ladder — $label', async ({ spellAbilities, extraStats, stored, level, regained, newSlots, description }) => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === `spell_slots_level_${level}`) return stored
            return null
        })

        const result = await handle(
            defaultAction,
            makePlayerStats({ spellAbilities, ...extraStats }),
            campaignName,
            null,
        )

        expect(result.type).toBe('popup')
        expect(result.payload.description).toBe(description)

        // Verify call order: slot restore first, then the rest-usage flag
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'TestWarlock', `spell_slots_level_${level}`, newSlots, campaignName)
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'TestWarlock', 'magicalCunningUsed', true, campaignName)
        expect(addEntry).toHaveBeenCalledWith(
            campaignName,
            expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestWarlock',
                abilityName: 'Magical Cunning',
                description: expect.stringContaining(`regaining ${regained} expended`),
                timestamp: expect.any(Number),
            }),
        )
    })

    it.each([
        {
            label: 'the automation flag',
            action: { ...defaultAction, automation: { type: 'magical_cunning', eldritchMaster: true } },
            overrides: {},
        },
        {
            label: 'the Eldritch Master specialAction',
            action: defaultAction,
            overrides: { specialActions: [{ name: 'Eldritch Master' }] },
        },
    ])('regains all expended slots for Eldritch Master via $label', async ({ action, overrides }) => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'spell_slots_level_1') return 0
            return null
        })

        const result = await handle(
            action,
            makePlayerStats({ spellAbilities: { spell_slots_level_1: 2 }, ...overrides }),
            campaignName,
            null,
        )

        expect(result.payload.description).toBe(
            'Magical Cunning (Eldritch Master): Regained 2 1th-level Pact Magic spell slots. (2/2 slots available)',
        )
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWarlock', 'spell_slots_level_1', 2, campaignName)
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWarlock', 'magicalCunningUsed', true, campaignName)
    })

    it('appends the Celestial Resilience popup text to the regain description', async () => {
        handleCelestialResilience.mockResolvedValue({
            type: 'popup',
            payload: {
                type: 'automation_info',
                description: 'You gain 3 temporary hit points.',
            },
        })

        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'spell_slots_level_1') return 0
            return null
        })

        const playerStats = makePlayerStats({
            class: { name: 'Warlock', major: { name: 'Celestial Patron' } },
            specialActions: [{ name: 'Celestial Resilience' }],
        })

        const result = await handle(defaultAction, playerStats, campaignName, null)

        expect(handleCelestialResilience).toHaveBeenCalledWith(defaultAction, playerStats, campaignName, null)
        expect(result.payload.description).toBe(
            'Magical Cunning: Regained 1 1th-level Pact Magic spell slot. (1/2 slots available)<br/>Celestial Resilience: You gain 3 temporary hit points.',
        )
    })

    it('passes the Celestial Resilience modal through while still restoring slots and stamping the flag', async () => {
        handleCelestialResilience.mockResolvedValue({
            type: 'modal',
            modalName: 'celestialResilienceModal',
            payload: {
                creatureTargets: [{ name: 'Ally1', type: 'player' }],
                allyTempHp: 4,
                selfTempHp: 3,
                maxTargets: 5,
            },
        })

        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'spell_slots_level_1') return 0
            return null
        })

        const playerStats = makePlayerStats({
            class: { name: 'Warlock', major: { name: 'Celestial Patron' } },
            specialActions: [{ name: 'Celestial Resilience' }],
        })

        const result = await handle(defaultAction, playerStats, campaignName, 'test-map')

        expect(handleCelestialResilience).toHaveBeenCalledWith(defaultAction, playerStats, campaignName, 'test-map')
        expect(result.type).toBe('modal')
        expect(result.modalName).toBe('celestialResilienceModal')
        expect(result.payload.creatureTargets).toHaveLength(1)
        // Slots are still restored (and flag set) even when a modal is returned
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'TestWarlock', 'spell_slots_level_1', 1, campaignName)
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'TestWarlock', 'magicalCunningUsed', true, campaignName)
    })

    it.each([
        ['null', null],
        ['a result without payload.description', { type: 'popup', payload: { type: 'automation_info', name: 'Something' } }],
    ])('omits Celestial Resilience text when the delegated handler returns %s', async (_label, celestialResult) => {
        handleCelestialResilience.mockResolvedValue(celestialResult)

        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'spell_slots_level_1') return 0
            return null
        })

        const result = await handle(
            defaultAction,
            makePlayerStats({
                class: { name: 'Warlock', major: { name: 'Celestial Patron' } },
                specialActions: [{ name: 'Celestial Resilience' }],
            }),
            campaignName,
            null,
        )

        expect(result.payload.description).toContain('Regained 1')
        expect(result.payload.description).not.toContain('Celestial Resilience')
    })
})
