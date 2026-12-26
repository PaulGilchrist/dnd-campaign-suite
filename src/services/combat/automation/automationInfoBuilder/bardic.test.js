// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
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
    it('emits the exact default envelope; fields a feature cannot override never leak', () => {
        // The feature's automation object carries junk the builder must NOT
        // read: type and hasAutomation are hardcoded in the envelope, and
        // usesMax is derived ONLY from uses_expression (absent here → 0) —
        // explicit uses/usesMax fields must not leak through. A valid
        // level-matching die keeps this envelope pin pure (the die-refusal
        // lane is pinned in its own table below — owner ruling 1.5).
        const feature = makeFeature({
            type: 'custom_override',
            hasAutomation: false,
            usesMax: 99,
            uses: 42,
        })
        const stats = { ...BASE_STATS, class: { class_levels: [{ level: 5, bardic_die: 8 }] } }
        expect(bardicHandlers.bardic_inspiration(feature, stats)).toEqual({
            type: 'bardic_inspiration',
            name: 'Test Feature',
            range: '60_ft',
            action: 'bonus_action',
            usesMax: 0,
            usesRecharge: 'long_rest',
            dieSize: 8,
            hasAutomation: true,
        })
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

    it('derives usesMax as a resolved number by evaluating automation.uses_expression', () => {
        // BASE_STATS.proficiency = 3; token semantics canonical in #2090 —
        // this lane pins only that the envelope carries a resolved NUMBER.
        // The compound expression is the strongest single probe: a bare
        // token lookup could not evaluate "* 2".
        // Valid level-matching die keeps the uses pin pure (the die refusal
        // lane is pinned below — owner ruling 1.5).
        const feature = makeFeature({ type: 'bardic_inspiration', uses_expression: 'proficiency_bonus * 2' })
        const stats = { ...BASE_STATS, class: { class_levels: [{ level: 5, bardic_die: 6 }] } }
        expect(bardicHandlers.bardic_inspiration(feature, stats).usesMax).toBe(6)
    })

    // Builder's own selection preference (synthetic fixtures — disk ladder
    // truth is pinned from disk in bardicInspirationState.test.js, #2073):
    // exact-level match, then the ruleset-correct key (owner ruling 1.5:
    // 2024 flat bardic_die first; 5e class_specific.bardic_inspiration_die).
    it.each([
        ['exact-level entry wins among non-matching siblings', [{ level: 3, bardic_die: 6 }, { level: 5, bardic_die: 8 }, { level: 7, bardic_die: 10 }], 8],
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
    // NEVER falls through to the other ruleset's key). One uniform table —
    // absence shapes (no matching level entry; class data missing, the
    // BASE_STATS-native shape) and corrupt faces (authored 0 with a valid
    // class_specific sibling; fractional 1.5 — isInteger subsumes isFinite,
    // fixpass#1006 / #953 f3). Each fixture: fresh spy + exact-one-error.
    // (Dropped as redundant: "entry without die keys" / "empty
    // class_levels" — identical classLevel-undefined → NaN refusal.)
    it.each([
        ['non-matching level entries are ignored', { class: { class_levels: [{ level: 3, bardic_die: 8 }, { level: 10, bardic_die: 12 }] } }],
        ['zero bardic_die is corrupt — no fall-through to class_specific', { class: { class_levels: [{ level: 5, bardic_die: 0, class_specific: { bardic_inspiration_die: 10 } }] } }],
        ['class data is missing', { class: undefined }],
        ['a FRACTIONAL bardic_die (1.5) is corrupt', { class: { class_levels: [{ level: 5, bardic_die: 1.5 }] } }],
    ])('dieSize refuses loudly: %s', (_label, classPatch) => {
        const stats = { ...BASE_STATS, ...classPatch }
        const feature = makeFeature({ type: 'bardic_inspiration' })
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
            expect(bardicHandlers.bardic_inspiration(feature, stats).dieSize).toBeNull()
            expect(errSpy).toHaveBeenCalledTimes(1)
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
