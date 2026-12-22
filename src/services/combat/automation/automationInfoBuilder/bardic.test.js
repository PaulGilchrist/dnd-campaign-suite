// @maintained-by-ai 2026-10-16
// bardic builder envelopes (lane #2095): pins what the BUILDER emits — exact
// toEqual envelopes, hardcoded-field probes (#2094 pattern), discriminating
// level fixtures. Die-ladder-from-disk and runtime readers are canonical in
// bardicInspirationState.test.js (#2073); expression tokens in
// automationExpressions.test.js (#2090); execution payloads in
// services/automation/handlers/class-bard/*. All fixtures here are synthetic.
import { describe, it, expect, vi } from 'vitest'
import { bardicHandlers } from './bardic.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

describe('bardicHandlers.bardic_inspiration – envelope', () => {
    it('emits the exact default envelope and hardcodes fields a feature cannot override', () => {
        // Feature tries to override hardcoded/ignored fields: type,
        // hasAutomation, usesMax (builder derives usesMax only from
        // uses_expression — explicit uses fields must not leak through).
        // Owner ruling 1.5 migration (2026-12-21): BASE_STATS carries NO
        // class data, so the builder's validate-first die refusal fires —
        // the envelope carries dieSize: null (the fabricated 6 is DELETED)
        // + one loud console.error (a character whose features carry the
        // bardic_inspiration automation but whose class data lost the die
        // is a data defect).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
            const feature = makeFeature({
                type: 'custom_override',
                hasAutomation: false,
                usesMax: 99,
                uses: 42,
            })
            expect(bardicHandlers.bardic_inspiration(feature, BASE_STATS)).toEqual({
                type: 'bardic_inspiration',
                name: 'Test Feature',
                range: '60_ft',
                action: 'bonus_action',
                usesMax: 0,
                usesRecharge: 'long_rest',
                dieSize: null,
                hasAutomation: true,
            })
            expect(errSpy).toHaveBeenCalledTimes(1)
        } finally {
            errSpy.mockRestore()
        }
    })

    it('honours explicit automation fields for range/action/recharge', () => {
        const feature = makeFeature({
            type: 'bardic_inspiration',
            range: '30_ft',
            action: 'action',
            recharge: 'short_rest',
        })
        // Valid level-matching die keeps this routing pin pure (the die
        // refusal lane is pinned below — owner ruling 1.5).
        const stats = { ...BASE_STATS, class: { class_levels: [{ level: 5, bardic_die: 6 }] } }
        const result = bardicHandlers.bardic_inspiration(feature, stats)

        expect(result.range).toBe('30_ft')
        expect(result.action).toBe('action')
        expect(result.usesRecharge).toBe('short_rest')
    })

    it.each([
        ['proficiency_bonus', 3],
        ['proficiency_bonus * 2', 6],
    ])('derives usesMax through evaluateAutoExpression(%s) as a number', (expr, expected) => {
        // BASE_STATS.proficiency = 3; token semantics canonical in #2090 —
        // this lane pins only that the envelope carries a resolved NUMBER.
        // Valid level-matching die keeps the uses pin pure (the die refusal
        // lane is pinned below — owner ruling 1.5).
        const feature = makeFeature({ type: 'bardic_inspiration', uses_expression: expr })
        const stats = { ...BASE_STATS, class: { class_levels: [{ level: 5, bardic_die: 6 }] } }
        const result = bardicHandlers.bardic_inspiration(feature, stats)
        expect(result.usesMax).toBe(expected)
    })

    // Builder's own selection preference (synthetic fixtures — disk ladder
    // truth is pinned from disk in bardicInspirationState.test.js, #2073):
    // exact-level match, then the ruleset-correct key (owner ruling 1.5:
    // 2024 flat bardic_die first; 5e class_specific.bardic_inspiration_die).
    it.each([
        ['level-matching entry wins', [{ level: 5, bardic_die: 8 }], 8],
        ['5e class_specific key resolves when the flat key is absent', [{ level: 5, class_specific: { bardic_inspiration_die: 10 } }], 10],
        ['bardic_die preferred over class_specific', [{ level: 5, bardic_die: 8, class_specific: { bardic_inspiration_die: 10 } }], 8],
    ])('dieSize: %s', (_label, classLevels, expected) => {
        const stats = { ...BASE_STATS, class: { ...BASE_STATS.class, class_levels: classLevels } }
        const feature = makeFeature({ type: 'bardic_inspiration' })
        expect(bardicHandlers.bardic_inspiration(feature, stats).dieSize).toBe(expected)
    })

    // Owner ruling 1.5 (2026-12-21 — FLIPPED): the `|| 6` tail is DELETED.
    // Every no-die / corrupt-die face → dieSize: null + one loud
    // console.error (never a fabricated d6; an authored 0 is corrupt and
    // NEVER falls through to the other ruleset's key). (Was: "non-matching
    // level entries are ignored → 6", "zero bardic_die falls through to
    // class_specific → 10", "entry without die keys defaults → 6" — bare
    // behavioral pins of the deleted fallback, migrated per the no-legacy
    // policy.)
    it.each([
        ['non-matching level entries are ignored', [{ level: 3, bardic_die: 8 }, { level: 10, bardic_die: 12 }]],
        ['zero bardic_die is corrupt — no fall-through to class_specific', [{ level: 5, bardic_die: 0, class_specific: { bardic_inspiration_die: 10 } }]],
        ['entry without die keys', [{ level: 5 }]],
        // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
        // FRACTIONAL die (1.5 → '1d1.5' junk) is corrupt too — isInteger subsumes
        // isFinite (the finite-and-positive contract admitted it before).
        ['a FRACTIONAL bardic_die (1.5) is corrupt', [{ level: 5, bardic_die: 1.5 }]],
    ])('dieSize refuses loudly: %s', (_label, classLevels) => {
        const stats = { ...BASE_STATS, class: { ...BASE_STATS.class, class_levels: classLevels } }
        const feature = makeFeature({ type: 'bardic_inspiration' })
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
            expect(bardicHandlers.bardic_inspiration(feature, stats).dieSize).toBeNull()
            expect(errSpy).toHaveBeenCalledTimes(1)
        } finally {
            errSpy.mockRestore()
        }
    })

    it('dieSize refuses loudly when class data is empty or missing', () => {
        const feature = makeFeature({ type: 'bardic_inspiration' })
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
            expect(bardicHandlers.bardic_inspiration(
                feature, { ...BASE_STATS, class: { class_levels: [] } }).dieSize).toBeNull()
            expect(bardicHandlers.bardic_inspiration(
                feature, { ...BASE_STATS, class: undefined }).dieSize).toBeNull()
            expect(errSpy).toHaveBeenCalledTimes(2)
        } finally {
            errSpy.mockRestore()
        }
    })
})

describe('bardicHandlers – reaction envelopes', () => {
    it.each(['bardic_inspiration_defense', 'bardic_inspiration_offense'])(
        '%s emits the exact fixed envelope: hardcoded casting_time, no inspiration fields leaked, ignores automation and stats',
        (type) => {
            // Reaction builders ignore both auto fields and playerStats:
            // casting_time must stay hardcoded and dieSize/usesMax must NOT
            // appear even when the stats carry a die and the feature requests one.
            const feature = makeFeature({
                type,
                casting_time: '3 actions',
                range: '5_ft',
                uses_expression: 'proficiency_bonus',
            })
            const stats = {
                ...BASE_STATS,
                class: { class_levels: [{ level: 5, bardic_die: 12 }] },
            }
            expect(bardicHandlers[type](feature, stats)).toEqual({
                type,
                name: 'Test Feature',
                hasAutomation: true,
                casting_time: '1 reaction',
            })
        }
    )
})
