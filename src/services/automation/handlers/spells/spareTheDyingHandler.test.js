// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
//
// SP-110 spareTheDyingHandler EXECUTION lane — automation/index.js registry
// `spare_the_dying` (handle → automation_info picker; applySpareTheDying is
// re-exported as applySpareTheDyingEffect for the useSimpleSpellHandlers
// confirm flow — the old dead `spare_the_dying_apply` key was purged
// 2026-11-29). Rules checked against spells.json (5e + 2024): "You touch a
// living creature that has 0 hit points... has no effect on undead or
// constructs." Stabilization model: target STAYS at 0 HP and gains 3
// successful death saves — it is never healed to 1 HP. Canonical HP truth:
// PCs via the runtime store, monsters via combatSummary currentHp only
// (pitfall 29). The isSpareTheDyingTarget predicate matrix is canonically
// pinned in spellGates.spareTheDying.test.js (gate lane); this lane runs the
// REAL predicate through the handler and OWNS the write semantics,
// campaign-log entries, and popup-envelope/target-shape composition.

import { handle, applySpareTheDying } from './spareTheDyingHandler.js'

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => undefined),
    setRuntimeValue: vi.fn(),
}))

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}))

// rangeValidation pulls the map/runtime chain via rangeCheck — isolate it.
vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(() => 15),
}))

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js')
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js')
const { addEntry } = await import('../../../ui/logService.js')

const campaignName = 'TestCampaign'
const playerStats = { name: 'Cleric' }

// Canonical HP truth (SP-110): PCs runtime, monsters cs.currentHp only.
function runtimeHp(map) {
    return (name, key) => {
        if (map[name] && key in map[name]) return map[name][key]
        return undefined
    }
}

describe('spareTheDyingHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    describe('handle — automation_info picker popup', () => {
        it('offers dying non-caster PCs with the full popup envelope and target shape, excluding the dying caster', async () => {
            getCombatContext.mockResolvedValue({
                creatures: [
                    { name: 'Cleric', type: 'player' },
                    { name: 'Ally1', type: 'player' },
                    { name: 'Ally2', type: 'player' },
                ],
            })
            // All three PCs are dying at 0 HP — the caster must still be
            // filtered out of targets even while himself at death's door.
            getRuntimeValue.mockImplementation(runtimeHp({
                Cleric: { currentHitPoints: 0, isDead: null },
                Ally1: { currentHitPoints: 0, isDead: null },
                Ally2: { currentHitPoints: 0, isDead: null },
            }))

            const result = await handle(
                { name: 'Spare the Dying', spell: { range: '15 feet', automation: { type: 'spare_the_dying' } }, playerStats },
                playerStats,
                campaignName,
                null
            )

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spare the Dying',
                    description: 'Select a creature with 0 HP to make stable.',
                    automation: { type: 'spare_the_dying' },
                    range: '15 feet',
                    rangeFt: 15,
                    targets: [
                        { name: 'Ally1', isValidTarget: true, hp: 0, isDead: false },
                        { name: 'Ally2', isValidTarget: true, hp: 0, isDead: false },
                    ],
                },
            })
        })

        it('offers dying-modelled monsters from cs.currentHp with cs type shaping', async () => {
            getCombatContext.mockResolvedValue({
                creatures: [
                    { name: 'Thug 1', type: 'npc', monsterType: 'humanoid', currentHp: 32 },
                    { name: 'Thug 3', type: 'npc', monsterType: 'humanoid', currentHp: 0, deathSaves: [false, false, false] },
                ],
            })
            getRuntimeValue.mockImplementation(() => undefined)

            const result = await handle(
                // Class A #1115 fixture migration (disk shape): the row
                // authors top-level range — '15 feet' (2024 row; the 5e row
                // authors 'Touch'). The retired `|| '15 feet'` tail is gone;
                // a rangeless row now refuses (corrupt pin below).
                { name: 'Spare the Dying', spell: { range: '15 feet' } },
                playerStats,
                campaignName,
                null
            )

            expect(result.payload.targets).toEqual([
                { name: 'Thug 3', isValidTarget: true, hp: 0, isDead: false, type: 'humanoid' },
            ])
        })

        it('reports the no-valid-targets popup when both HP source paths reject', async () => {
            // One creature per HP-source path (predicate matrix owner:
            // spellGates.spareTheDying.test.js) — the handler must reach the
            // empty-targets branch from either runtime HP or cs.currentHp.
            getCombatContext.mockResolvedValue({
                creatures: [
                    { name: 'HealthyAlly', type: 'player' },
                    { name: 'Thug 1', type: 'npc', monsterType: 'humanoid', currentHp: 32 },
                ],
            })
            getRuntimeValue.mockImplementation(runtimeHp({
                HealthyAlly: { currentHitPoints: 10 },
            }))

            const result = await handle(
                { name: 'Spare the Dying', spell: { range: '15 feet' } },
                playerStats,
                campaignName,
                null
            )

            expect(result.type).toBe('popup')
            expect(result.payload.description).toBe('No valid targets found. Target must have 0 HP, not be dead, and not be undead or a construct.')
            expect(result.payload.targets).toBeUndefined()
        })

        it('refuses with a popup when no combat context exists', async () => {
            getCombatContext.mockResolvedValue(null)

            const result = await handle(
                { name: 'Spare the Dying', spell: { range: '15 feet' } },
                playerStats,
                campaignName,
                null
            )

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spare the Dying',
                    description: 'No combat context found. Cannot apply Spare the Dying.',
                },
            })
        })

        // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2):
        // the retired `spell.range || '15 feet'` tail is DELETED — a
        // missing/blank range refuses LOUD with the refusal popup + loud
        // console.error (BOTH disk rows author top-level range — 'Touch' 5e /
        // '15 feet' 2024 — so this face only ever fired on corrupt rows; the
        // retired tail was even BOOK-WRONG on the 5e row, whose authored
        // range is 'Touch'). Class C W13-A alignment (owner ruling
        // 2026-12-29): developer data-hole guard — console-only, NO
        // spare_the_dying_refused row (the 'range_missing' machine token
        // retired with the row). Healthy control: the full-popup pin above
        // (disk row range '15 feet' → byte-identical payload).
        it.each([
            { label: 'range is missing', spell: { automation: { type: 'spare_the_dying' } } },
            { label: 'range is blank', spell: { range: '  ' } },
        ])('refuses with zero writes when the $label (Class A #1115 — the fabricated 15-feet tail is DELETED)', async ({ spell }) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

            const result = await handle(
                { name: 'Spare the Dying', spell },
                playerStats,
                campaignName,
                null
            )

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spare the Dying',
                    description: "Spare the Dying refused: the spell row's range could not be resolved. Nothing spent.",
                },
            })
            expect(errSpy).toHaveBeenCalledWith(
                '[spareTheDyingHandler] Spell row carries no range — refusing the picker with zero writes (never fabricate):',
                spell,
            )
            // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
            // refusal row — console-only, NO spare_the_dying_refused row
            // (owner ruling 2026-12-29; the 'range_missing' machine token
            // retired with the row).
            expect(addEntry).not.toHaveBeenCalled()
            // Zero writes: the picker never opens — no death-save stamps.
            expect(setRuntimeValue).not.toHaveBeenCalled()
            errSpy.mockRestore()
        })
    })

    describe('applySpareTheDying — stabilize writes and refusal guards', () => {
        const dyingCs = {
            creatures: [
                { name: 'Cleric', type: 'player' },
                { name: 'Ally1', type: 'player' },
            ],
        }

        it('stabilizes a dying PC WITHOUT healing: stamps death saves, preserves existing deathFailures, never writes currentHitPoints, logs both entries, returns the Stable popup', async () => {
            getCombatContext.mockResolvedValue(dyingCs)
            // deathFailures is deliberately NOT the [false,false,false]
            // fallback so the preserve-and-rewrite path is discriminated.
            getRuntimeValue.mockImplementation(runtimeHp({
                Ally1: { currentHitPoints: 0, deathFailures: [false, false, true] },
            }))

            const result = await applySpareTheDying(
                { name: 'Spare the Dying' },
                playerStats,
                campaignName,
                null,
                { targetName: 'Ally1' }
            )

            // Exactly two writes, both accounted for — no currentHitPoints
            // write exists (SP-110: stabilization never heals).
            expect(setRuntimeValue).toHaveBeenCalledTimes(2)
            expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'deathSaves', [true, true, true], campaignName)
            expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'deathFailures', [false, false, true], campaignName)

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spare the Dying',
                    automationType: 'spare_the_dying',
                    description: 'Ally1 becomes Stable and remains at 0 Hit Points.',
                },
            })

            expect(addEntry).toHaveBeenCalledTimes(2)
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: 'Cleric',
                abilityName: 'Spare the Dying',
                description: 'Cleric cast Spare the Dying on Ally1: Ally1 is stabilized and becomes Stable at 0 Hit Points.',
                targetName: 'Ally1',
                timestamp: expect.any(Number),
            })
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'spell_effect',
                characterName: 'Cleric',
                spellName: 'Spare the Dying',
                targetName: 'Ally1',
                effects: ['Target becomes Stable'],
                timestamp: expect.any(Number),
            })
        })

        it('refuses a re-validation rejection with no writes, no log entries, and console.error', async () => {
            // Healthy PC at 45 HP fails the re-validation gate (predicate
            // matrix owner: spellGates.spareTheDying.test.js).
            getCombatContext.mockResolvedValue(dyingCs)
            getRuntimeValue.mockImplementation(runtimeHp({
                Ally1: { currentHitPoints: 45 },
            }))
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

            const result = await applySpareTheDying(
                { name: 'Spare the Dying' },
                playerStats,
                campaignName,
                null,
                { targetName: 'Ally1' }
            )

            expect(result.payload.type).toBe('automation_info')
            expect(result.payload.description).toBe('Ally1 is no longer a valid target for Spare the Dying. Target must be a living creature at 0 Hit Points.')
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
            expect(errSpy).toHaveBeenCalledWith('[spareTheDying] Invalid target refused: Ally1')
            errSpy.mockRestore()
        })

        it('refuses with a popup and zero writes when the combat context is gone at apply time', async () => {
            // Picker→confirm race: the target existed when the picker opened
            // but combat has since closed — apply must refuse loudly, writing
            // nothing and logging nothing.
            getCombatContext.mockResolvedValue(null)

            const result = await applySpareTheDying(
                { name: 'Spare the Dying' },
                playerStats,
                campaignName,
                null,
                { targetName: 'Ally1' }
            )

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Spare the Dying',
                    description: 'No combat context found. Cannot apply Spare the Dying.',
                },
            })
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
        })

        it('stabilizes a dying-modelled monster via cs, healing nothing and defaulting missing deathFailures', async () => {
            getCombatContext.mockResolvedValue({
                creatures: [{ name: 'Thug 3', type: 'npc', monsterType: 'humanoid', currentHp: 0, deathSaves: [false, false, false] }],
            })
            // No runtime entry for the monster — deathFailures falls back to
            // the [false,false,false] default.
            getRuntimeValue.mockImplementation(() => undefined)

            const result = await applySpareTheDying(
                { name: 'Spare the Dying' },
                playerStats,
                campaignName,
                null,
                { targetName: 'Thug 3' }
            )

            expect(setRuntimeValue).toHaveBeenCalledTimes(2)
            expect(setRuntimeValue).toHaveBeenCalledWith('Thug 3', 'deathSaves', [true, true, true], campaignName)
            expect(setRuntimeValue).toHaveBeenCalledWith('Thug 3', 'deathFailures', [false, false, false], campaignName)
            expect(result.payload.description).toBe('Thug 3 becomes Stable and remains at 0 Hit Points.')
        })

        it('returns null when no target selected, writing nothing', async () => {
            const result = await applySpareTheDying(
                { name: 'Spare the Dying' },
                playerStats,
                campaignName,
                null,
                {}
            )

            expect(result).toBeNull()
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
        })
    })
})