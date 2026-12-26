// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11 — handler contract: deps mocked, static inputs, exact payloads
// pinned. The backstop clock ({rounds:600, until:'rest'}) runs through the REAL
// clauseDurationClock parser — only buffToggle/expirations/runtime-state/combat-context are mocked.
import { handle, isPassWithoutTraceActive } from './passWithoutTraceHandler.js'
import { toggleBuff } from '../../common/buffToggle.js'
import { addExpiration } from '../../../rules/effects/expirations.js'
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js'
import { getCombatContext } from '../../../rules/combat/damageUtils.js'

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(),
}))

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}))

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}))

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}))

const CAMPAIGN = 'test-campaign'

function makeAction(overrides = {}) {
    return {
        name: 'Pass Without Trace',
        automation: {
            type: 'pass_without_trace',
            duration: 'Concentration, up to 1 hour',
            ...overrides,
        },
    }
}

describe('passWithoutTraceHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    describe('handle', () => {
        it.each([
            ['defaults auraRange to 30', {}, 30],
            ['propagates a custom auraRange', { auraRange: 60 }, 60],
        ])('activates buff, registers the backstop clock, and returns the target popup: %s', async (_label, overrides, expectedRange) => {
            toggleBuff.mockReturnValue({ wasActive: false })
            getCombatContext.mockResolvedValue({
                creatures: [{ name: 'Rogue' }, { name: 'Barbarian' }, { name: 'Wizard' }],
            })

            const action = makeAction(overrides)
            const result = await handle(action, { name: 'Rogue' }, CAMPAIGN, null)

            expect(toggleBuff).toHaveBeenCalledWith(
                'Rogue',
                'Pass Without Trace',
                {
                    ...action.automation,
                    effect: 'pass_without_trace',
                    auraRange: expectedRange,
                },
                CAMPAIGN
            )
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Rogue',
                targetName: 'Rogue',
                effects: [{ type: 'remove_active_buff', buffName: 'Pass Without Trace' }],
                campaignName: CAMPAIGN,
                // Owner duration law (D1=B): authored 'Up to 1 hour' ⇒ {600,'rest'} backstop clock.
                rounds: 600,
                until: 'rest',
            })
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'pass_without_trace_target_selection',
                    name: 'Pass Without Trace',
                    creatureTargets: ['Rogue', 'Barbarian', 'Wizard'],
                    auraRange: expectedRange,
                    automation: action.automation,
                },
            })
        })

        it('returns info popup when no combat context', async () => {
            toggleBuff.mockReturnValue({ wasActive: false })
            getCombatContext.mockResolvedValue(null)

            const result = await handle(makeAction(), { name: 'Rogue' }, CAMPAIGN, null)

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Pass Without Trace',
                    description: 'No combat context found. Cannot apply Pass Without Trace.',
                },
            })
        })

        it('does not register a second expiration when the buff is already active', async () => {
            toggleBuff.mockReturnValue({ wasActive: true })
            getCombatContext.mockResolvedValue({
                creatures: [{ name: 'Rogue' }],
            })

            const result = await handle(makeAction(), { name: 'Rogue' }, CAMPAIGN, null)

            expect(addExpiration).not.toHaveBeenCalled()
            expect(result.payload.type).toBe('pass_without_trace_target_selection')
        })
    })

    describe('isPassWithoutTraceActive', () => {
        it('returns true when the Pass Without Trace buff is active', () => {
            getRuntimeValue.mockReturnValue([
                { name: 'Pass Without Trace', effect: 'pass_without_trace' },
            ])

            expect(isPassWithoutTraceActive('Rogue', CAMPAIGN)).toBe(true)
        })

        it('returns false when buffs are missing or no entry matches both name and effect', () => {
            getRuntimeValue.mockReturnValue(null)
            expect(isPassWithoutTraceActive('Rogue', CAMPAIGN)).toBe(false)

            getRuntimeValue.mockReturnValue(undefined)
            expect(isPassWithoutTraceActive('Rogue', CAMPAIGN)).toBe(false)

            getRuntimeValue.mockReturnValue([])
            expect(isPassWithoutTraceActive('Rogue', CAMPAIGN)).toBe(false)

            getRuntimeValue.mockReturnValue([
                { name: 'Pass Without Trace', effect: 'something_else' },
            ])
            expect(isPassWithoutTraceActive('Rogue', CAMPAIGN)).toBe(false)
        })
    })
})