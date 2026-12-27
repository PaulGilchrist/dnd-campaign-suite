// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:53:07
//
// The 5e Healer feat's kit-stabilize automation lane: registry type
// `kit_stabilize` → this handler. Rules text (owner-quoted verbatim,
// gated-ruling-package item 7): "Stabilize and heal: When you use a healer's
// kit to stabilize a dying creature, that creature also regains 1 hit point."
//
// This lane runs the REAL predicates through the handler (isSpareTheDyingTarget
// — the SP-110 '0 HP, not dead, living' gate; healTargetIsDead — the app's
// canonical dead-to-healing verdict; evaluateAutoExpression — the house
// resolver) and OWNS: the Spare-the-Dying-verbatim stabilize stamp
// (deathSaves [true,true,true] + preserved deathFailures, SP-110), the +1 HP
// heal idiom (applyHealingDirectly — the tend-lane bucket choke; mocked here
// exactly as healingHandler.healerKit mocks it, with the exact call args
// pinned), the campaign-log rows (every-automation-logs: ability_use act row +
// hp_change audit via logHealingToSSE; W13=A logFeatureRefusal rows on every
// player-facing refusal), and the popup envelopes.
//
// Lane boundaries: the isSpareTheDyingTarget predicate FACES (healthy /
// isDead / already-Stable) are owned by the SP-110 predicate lane
// (src/hooks/combat/spellGates.spareTheDying.test.js) — this file pins only
// the handler wiring on one refusal face. The disk-row census + registry-
// dispatch + click-payload joint live in the sibling
// kitStabilizeHandler.diskRows.test.js.
//
// SURFACING STATUS: the 5e display lane dedupes feat rows by name, so this
// row's press surface is pending an owner ruling (dispatch STOP-REPORT) — the
// handler semantics are pinned here regardless.

import { handle } from './kitStabilizeHandler.js'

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

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}))

// The kit-possession gate is ONE law with one definition — the handler reuses
// healingHandler's hasHealersKit (exported for this lane). Mocked so each face
// seeds its own possession verdict; the real inventory scan is the 2024 Battle
// Medic lane's pinned contract (healingHandler.battleMedic.test.js).
vi.mock('../healing/healingHandler.js', () => ({
    hasHealersKit: vi.fn(() => true),
}))

vi.mock('../../common/healingRoll.js', () => ({
    applyHealingDirectly: vi.fn(),
    logHealingToSSE: vi.fn(),
}))

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js')
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js')
const { addEntry } = await import('../../../ui/logService.js')
const { resolveTarget } = await import('../../common/targetResolver.js')
const { hasHealersKit } = await import('../healing/healingHandler.js')
const { applyHealingDirectly, logHealingToSSE } = await import('../../common/healingRoll.js')

const campaignName = 'TestCampaign'
const playerStats = {
    name: 'War_Cleric',
    level: 5,
    proficiency: 3,
    inventory: { equipped: ["Healer's Kit"], backpack: [] },
}

// The disk row's shape (public/data/feats.json Healer automation[1] — the
// byte-exact census lives in the sibling diskRows lane).
const STABILIZE_ROW = {
    type: 'kit_stabilize',
    healExpression: '1',
    requiresHealersKit: true,
    action: 'action',
    casting_time: '1 action',
}

function makeHealerAction(auto = STABILIZE_ROW) {
    return { name: 'Healer', description: 'Healer feat', automation: auto }
}

// Canonical HP truth (SP-110): PCs runtime, monsters cs.currentHp only.
function runtimeHp(map) {
    return (name, key) => {
        if (map[name] && key in map[name]) return map[name][key]
        return undefined
    }
}

// The dying PC face: Ally1 at 0 HP with a NON-default deathFailures track so
// the preserve-and-rewrite path is discriminated (spareTheDying test idiom).
const dyingCs = {
    creatures: [
        { name: 'War_Cleric', type: 'player' },
        { name: 'Ally1', type: 'player' },
    ],
}

function seedDyingAlly(overrides = {}) {
    getRuntimeValue.mockImplementation(runtimeHp({
        War_Cleric: { currentHitPoints: 12, hitPoints: 14 },
        Ally1: { currentHitPoints: 0, hitPoints: 11, deathFailures: [false, false, true], ...overrides },
    }))
}

describe('kitStabilizeHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    describe('stabilize face — 0-HP not-dead living target', () => {
        it('stamps the app\'s Stable model, preserves deathFailures, never writes HP directly, heals exactly 1 through the bucket choke, logs the act row + SSE audit, and returns the popup', async () => {
            getCombatContext.mockResolvedValue(dyingCs)
            seedDyingAlly()
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })
            applyHealingDirectly.mockReturnValue({ maxHp: 11, newHp: 1, actualHeal: 1 })

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            // The stabilize half — Spare the Dying verbatim (SP-110): exactly
            // two writes, both death-track; NO currentHitPoints write exists
            // on the handler itself (the +1 HP rides applyHealingDirectly).
            expect(setRuntimeValue).toHaveBeenCalledTimes(2)
            expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'deathSaves', [true, true, true], campaignName)
            expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'deathFailures', [false, false, true], campaignName)

            // The +1 HP half — the tend lane's bucket choke with the TARGET's
            // max (resolveLiveTargetHp bucket-first = 11), amount = the
            // disk healExpression resolved through the REAL house resolver.
            expect(applyHealingDirectly.mock.calls).toEqual([
                [playerStats, 'Ally1', 1, campaignName, 11],
            ])
            expect(logHealingToSSE.mock.calls).toEqual([[campaignName, {
                targetName: 'Ally1',
                sourceName: 'Healer',
                actualHeal: 1,
                newHp: 1,
                maxHp: 11,
                rollInfo: '1',
                maximize: false,
                healingName: 'Healer',
                bonusDetails: [],
            }]])

            // Every-automation-logs: the act row (the family's addEntry idiom).
            expect(addEntry).toHaveBeenCalledTimes(1)
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: 'War_Cleric',
                abilityName: 'Healer',
                description: 'War_Cleric used Healer on Ally1: Ally1 is stabilized and becomes Stable, regaining 1 Hit Point.',
                targetName: 'Ally1',
                timestamp: expect.any(Number),
            })

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Healer',
                    description: 'Ally1 becomes Stable and regains 1 Hit Point.',
                    automation: STABILIZE_ROW,
                },
            })
        })

        it('defaults missing deathFailures to the empty track (Spare the Dying monster-face law)', async () => {
            // A bucket-less target: deathFailures falls back to [false,false,false].
            getCombatContext.mockResolvedValue(dyingCs)
            getRuntimeValue.mockImplementation(runtimeHp({
                War_Cleric: { currentHitPoints: 12 },
                Ally1: { currentHitPoints: 0 },
            }))
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })
            applyHealingDirectly.mockReturnValue({ maxHp: 10, newHp: 1, actualHeal: 1 })

            await handle(makeHealerAction(), playerStats, campaignName, null)

            expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'deathFailures', [false, false, false], campaignName)
        })
    })

    describe('refusal faces — loud, zero writes', () => {
        it('refuses WITHOUT a healer\'s kit: W13=A refusal row + popup, zero stamp/heal writes', async () => {
            // Once — a persistent mockReturnValue(false) would leak past
            // clearAllMocks (which preserves implementations) into later faces.
            hasHealersKit.mockReturnValueOnce(false)
            getCombatContext.mockResolvedValue(dyingCs)
            seedDyingAlly()
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(applyHealingDirectly).not.toHaveBeenCalled()
            expect(addEntry).toHaveBeenCalledTimes(1)
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                automationType: 'healer_refused',
                reason: 'no_healers_kit',
                characterName: 'War_Cleric',
                abilityName: 'Healer',
                description: "Healer refused: requires a Healer's Kit. Nothing spent.",
                timestamp: expect.any(Number),
            })
            expect(result.payload.description).toBe("Healer requires a Healer's Kit.")
        })

        it('refuses an invalid target (a healthy PC at 45 HP): W13=A refusal row + console.error, zero writes', async () => {
            // The predicate FACES (healthy / isDead / already-Stable) are owned
            // by the SP-110 predicate lane — spellGates.spareTheDying.test.js
            // runs the REAL isSpareTheDyingTarget over all of them. This lane
            // pins only the handler WIRING on one refusal face: loud refusal
            // row + console.error + popup, before ANY write.
            getCombatContext.mockResolvedValue(dyingCs)
            seedDyingAlly({ currentHitPoints: 45 })
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(applyHealingDirectly).not.toHaveBeenCalled()
            expect(addEntry).toHaveBeenCalledTimes(1)
            expect(addEntry.mock.calls[0][1]).toMatchObject({
                type: 'automation',
                automationType: 'healer_refused',
                reason: 'invalid_target',
            })
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Ally1'))
            expect(result.payload.description).toContain('not a valid target')
            errSpy.mockRestore()
        })

        it('refuses the self-default face (no armed target — a conscious healer is not dying)', async () => {
            getCombatContext.mockResolvedValue(dyingCs)
            seedDyingAlly()
            resolveTarget.mockResolvedValue(null)
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            // Self (War_Cleric at 12 HP) fails the 0-HP predicate — the
            // self-default never becomes a silent self-stabilize.
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('War_Cleric'))
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(result.payload.description).toContain('War_Cleric is not a valid target')
            errSpy.mockRestore()
        })

        it('surfaces the no-combat-context infra face with no refusal row and zero writes', async () => {
            getCombatContext.mockResolvedValue(null)
            seedDyingAlly()
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            expect(result.payload.description).toBe('No combat context found. Cannot apply Healer.')
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
        })

        it('refuses an unresolvable healExpression LOUDLY with zero writes BEFORE the stamp (the data-error face never half-commits)', async () => {
            getCombatContext.mockResolvedValue(dyingCs)
            seedDyingAlly()
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

            const result = await handle(makeHealerAction({ ...STABILIZE_ROW, healExpression: 'abc' }), playerStats, campaignName, null)

            expect(result).toBeNull()
            expect(setRuntimeValue).not.toHaveBeenCalled()
            expect(addEntry).not.toHaveBeenCalled()
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('abc'))
            errSpy.mockRestore()
        })
    })

    describe('monster face — the #109 follow-up 3 asymmetry (test-only, reported not built)', () => {
        it('a dying-modelled monster: the stabilize stamp lands (Spare the Dying monster face) and the +1 HP rider refuses LOUDLY at the dead-to-healing seam — never the bogus bucket write', async () => {
            // No production lane writes deathSaves onto a monster cs row
            // (#109 follow-up 3) — this face is predicate-defensive/test-only.
            getCombatContext.mockResolvedValue({
                creatures: [{ name: 'Thug 3', type: 'npc', monsterType: 'humanoid', currentHp: 0, deathSaves: [false, false, false] }],
            })
            getRuntimeValue.mockImplementation(() => undefined)
            resolveTarget.mockResolvedValue({ target: { name: 'Thug 3' } })
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            // The stabilize half lands — the Spare the Dying verbatim stamp.
            expect(setRuntimeValue).toHaveBeenCalledTimes(2)
            expect(setRuntimeValue).toHaveBeenCalledWith('Thug 3', 'deathSaves', [true, true, true], campaignName)
            expect(setRuntimeValue).toHaveBeenCalledWith('Thug 3', 'deathFailures', [false, false, false], campaignName)
            // The heal seam never runs: a bucket-less 0-HP monster row would
            // make applyHealingDirectly fall back to currentHp = maxHp and
            // write a bogus alive-at-max bucket over a terminal board row.
            expect(applyHealingDirectly).not.toHaveBeenCalled()
            expect(logHealingToSSE).not.toHaveBeenCalled()
            // Loud: the act row (stabilize landed) + the W13=A rider refusal
            // (order-independent — both rows must exist, exactly two total).
            expect(addEntry).toHaveBeenCalledTimes(2)
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('is stabilized and becomes Stable; the +1 Hit Point rider was refused'),
            }))
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'healer_refused',
                reason: 'dead_to_healing',
                characterName: 'War_Cleric',
            }))
            expect(result.payload.description).toBe('Thug 3 becomes Stable. The +1 Hit Point was not regained — Thug 3 is dead to healing at 0 Hit Points.')
            errSpy.mockRestore()
        })
    })

    describe('heal-seam refusal honesty — a no_healing-blocked target', () => {
        it('the stabilize lands and the popup/act row state the honest 0 (the seam logs its own refusal row)', async () => {
            getCombatContext.mockResolvedValue(dyingCs)
            seedDyingAlly()
            resolveTarget.mockResolvedValue({ target: { name: 'Ally1' } })
            // MA-0016 no_healing: the bucket choke credits nothing.
            applyHealingDirectly.mockReturnValue({ maxHp: 11, newHp: 0, actualHeal: 0 })

            const result = await handle(makeHealerAction(), playerStats, campaignName, null)

            expect(setRuntimeValue).toHaveBeenCalledTimes(2)
            expect(result.payload.description).toBe('Ally1 becomes Stable and regains 0 Hit Point.')
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                description: 'War_Cleric used Healer on Ally1: Ally1 is stabilized and becomes Stable, regaining 0 Hit Point.',
            }))
            expect(logHealingToSSE).toHaveBeenCalledWith(campaignName, expect.objectContaining({ actualHeal: 0 }))
        })
    })
})