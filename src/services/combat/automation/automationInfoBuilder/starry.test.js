// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:57:53
// ── starry.test.js — automationInfoBuilder starry slice (lane #952 template) ──
// Unit home for the EXACT emitted info bytes of starryHandlers (starry.js):
// sorcerer Starry Vision family feature automation rows → handler-input
// envelopes. 3 handlers, censused below, all stateless — the only test double
// is the per-test console.error spy for B3-7's loud face (no logic mocks,
// #791); cosmic_omen runs the REAL automationExpressions.evaluateAutoExpression
// with goldens hand-derived ONCE (#820, #710 no formula oracle).
//
// Builder family map (facade automationInfoBuilder.js spreads 21 domain maps;
// unit lanes pin per-type values, facade lane pins delegation only — see
// ../automationInfoBuilder.test.js header):
//   • THIS FILE: starry slice — starry_form / cosmic_omen /
//     twinkling_constellations. Distinguishing code paths: cosmic_omen is the
//     slice's only playerStats reader and its only eval guarded-read site
//     (`if (auto.uses_expression)` then eval-result `|| 0`); starry_form pairs
//     its per-field `||` fallbacks with the B3-7 validation guard (loud
//     console.error on missing/falsy resourceKey — never a fabricated key);
//     twinkling is the pure `||`-fallback shape with hardcoded
//     type/name/hasAutomation;
//     starry_form's `auto.options ||` lets a declared EMPTY array pass
//     through untouched (truthy [] ≠ default). Constellation SELECTION and
//     resource CONSUMPTION are executor-owned — cited, never re-driven here
//     (this lane pins BUILDER OUTPUT only):
//   • starry_form EXECUTION (form transform, Arrow of the Stars rider) →
//     automation/handlers/class-sorcerer/starryFormHandler.test.js ·
//     cosmic_omen EXECUTION (pending stores, restore) →
//     automation/handlers/class-sorcerer/cosmicOmenHandler.test.js (+
//     .pending-store.test.js) · twinkling EXECUTION / interactive row gate →
//     automation/handlers/class-sorcerer/twinklingConstellationHandler.test.js
//     and automationService.interactive.twinkling.test.js (CLA-368) ·
//     type→rowType routing → automationCollector.types.test.js ·
//     envelope assembly / null-automation facade contract → facade lane ·
//     real starry-vision DATA in /data → golden-once #820.
//
// Old → new map (old file: 12 toMatchObject/toBe its → 3 tests):
//   per-handler 'returns correct structure with defaults' ×3
//     → census + BARE exact-byte loop (1)
//   per-handler 'propagates the feature name' ×3 + 'passes through truthy/
//     custom fields' ×3 → one full-custom exact table, customs ≠ defaults
//     (#954), unread-key DROP pins (cosmic_omen ignores uses/effect;
//     starry_form ignores recharge; unknownKey never leaks) (2)
//   cosmic_omen 'resolves uses_expression' + 'defaults falsy' ×2
//     + starry_form 'replaces falsy values' → coercion + REAL-evaluator
//     golden loop on THIS module's actual operator sites only (guard-skip
//     '', eval→numeric goldens, dice-string passthrough past || 0, empty
//     options [] truthy survives) (3). The 2026-12-11 pass DROPPED 'uses: 0
//     → default' (indistinguishable — 0||0 ≡ the 0 default) and 'uses: 50 →
//     BARE' (same guard-skip path as the '' golden; the unread-uses drop is
//     already pinned exact in test (2)).
//   null-automation throw loop → REMOVED (2026-12-11): the null/undefined
//     contract is owned by the facade lane — buildAttackInfo guards
//     `if (!auto) return null` BEFORE dispatch (automationInfoBuilder.js:48)
//     and ../automationInfoBuilder.test.js pins it; handler-level toThrow is
//     unreachable via the only supported call path (temp.test.js /
//     psionic.test.js precedent) and pins throw-instead-of-guard as an
//     implementation detail.
//
// 2026-12-20 B3-7 (owner ruling): starry.js's starry_form fallback
//     `auto.resourceKey || 'starryFormUses'` RETIRED — dead (the sole disk
//     row always declares resourceKey 'wildShapeUses', fixpass#711) and
//     wrong-key (no lane reads the fabricated key; starryFormHandler
//     hardcodes 'wildShapeUses' and never reads this byte). The pin-and-
//     fallback unit flips TOGETHER: BARE.starry_form's resourceKey (:77)
//     becomes the honest undefined; the falsy-collapse arm drops
//     resourceKey (no longer a || site); a DEDICATED test pins the new
//     face — loud console.error + honest pass-through on missing/falsy,
//     verbatim on declared, 'starryFormUses' gone from every shape.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { starryHandlers } from './starry.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

const NAME = 'Test Feature'

// Hand-derived exact envelopes for a bare feature makeFeature({ type })
// against BASE_STATS (level 5, proficiency 3). Pins every default — including
// the module-local CONSTELLATION_OPTIONS contents — the full key set (extra/
// dropped keys fail), name forwarding and hasAutomation.
const BARE = {
    starry_form: {
        type: 'starry_form',
        name: NAME,
        effect: 'starry_form',
        // Q8 (owner ruling 2026-11-29): default reconciled '1_minute' →
        // '10_minutes' — this envelope byte feeds starryFormHandler's
        // disk-derived ceiling clock; the default must match the migrated
        // disk row (a stale '1_minute' would launder a missing disk byte
        // into a fabricated 10-round clock instead of the loud refusal).
        duration: '10_minutes',
        options: ['Archer', 'Chalice', 'Dragon'],
        // B3-7 (owner ruling 2026-12-20): the retired fallback's fabrication
        // ('starryFormUses') is gone — the bare feature declares no
        // resourceKey, so the envelope carries the honest undefined absence.
        // The disk row's declared 'wildShapeUses' passes through verbatim
        // (pinned in the custom-fields test below).
        resourceKey: undefined,
        uses: 0,
        hasAutomation: true
    },
    cosmic_omen: {
        type: 'cosmic_omen',
        name: NAME,
        usesMax: 0,
        usesRecharge: 'long_rest',
        action: 'action',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    twinkling_constellations: {
        type: 'twinkling_constellations',
        name: NAME,
        options: ['Archer', 'Chalice', 'Dragon'],
        hasAutomation: true
    }
}

const TYPES = Object.keys(BARE)

describe('starryHandlers', () => {
    // B3-7: the starry_form handler console.errors when the feature declares
    // no resourceKey (the retired fallback's loud face). Several arms here
    // build starry_form features without one — a per-test spy keeps the runs
    // clean; the dedicated test below asserts the calls themselves.
    let consoleErrorSpy
    beforeEach(() => {
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    })
    afterEach(() => {
        consoleErrorSpy.mockRestore()
    })

    it('emits the exact default envelope for every handler (census of all 3)', () => {
        // Census (#952): a new starry handler added to neither table fails here.
        expect(Object.keys(starryHandlers).sort()).toEqual(TYPES.slice().sort())

        for (const type of TYPES) {
            expect(starryHandlers[type](makeFeature({ type }), BASE_STATS), type).toEqual(BARE[type])
        }
    })

    it('copies declared fields verbatim, drops unread keys (all customs ≠ defaults)', () => {
        const build = (feature) => starryHandlers[feature.automation.type](feature, BASE_STATS)

        const cases = [
            {
                // starry_form: recharge is unread here (cosmic_omen owns it);
                // unknownKey must never leak into the envelope. duration is a
                // verbatim pass-through token — the custom ≠ default law
                // (#954) keeps it off the disk-true '10_minutes' default.
                feature: makeFeature({
                    type: 'starry_form', effect: 'starry_form_archer', duration: '30_minutes',
                    options: ['Serpent', 'Phoenix'], resourceKey: 'customFormUses', uses: 4,
                    recharge: 'short_rest', unknownKey: 'leak?'
                }, 'Starry Form'),
                expected: {
                    ...BARE.starry_form, name: 'Starry Form', effect: 'starry_form_archer',
                    duration: '30_minutes', options: ['Serpent', 'Phoenix'],
                    resourceKey: 'customFormUses', uses: 4
                }
            },
            {
                // cosmic_omen full custom: recharge/action/casting_time
                // propagate at ||; 'level' resolves via the REAL evaluator to
                // BASE_STATS.level 5; uses/effect are UNREAD keys — declared
                // uses:50 and effect custom drop (exact toEqual pins the drop,
                // #842 falsifiable).
                feature: makeFeature({
                    type: 'cosmic_omen', recharge: 'short_rest', action: 'bonus_action',
                    casting_time: '1 bonus action', uses_expression: 'level',
                    uses: 50, effect: 'leak?', unknownKey: 'leak?'
                }, 'Cosmic Omen'),
                expected: {
                    ...BARE.cosmic_omen, name: 'Cosmic Omen', usesMax: 5,
                    usesRecharge: 'short_rest', action: 'bonus_action',
                    casting_time: '1 bonus action'
                }
            },
            {
                // twinkling: options is its ONLY readable automation key.
                feature: makeFeature({
                    type: 'twinkling_constellations', options: ['Serpent'],
                    duration: 'instant', unknownKey: 'leak?'
                }, 'Twinkling Constellations'),
                expected: { ...BARE.twinkling_constellations, name: 'Twinkling Constellations', options: ['Serpent'] }
            }
        ]

        for (const { feature, expected } of cases) {
            expect(build(feature), feature.name).toEqual(expected)
        }
    })

    it('collapses falsy at || sites, passes truthy falsy-lookalikes through, and runs the REAL evaluator for cosmic_omen', () => {
        const build = (type, auto) => starryHandlers[type](makeFeature({ type, ...auto }), BASE_STATS)

        // Empty-string || sites fall back to their defaults (= BARE). B3-7:
        // resourceKey is NO LONGER a || site — the retired fallback is gone;
        // its missing/falsy face is pinned by the dedicated test below.
        expect(build('starry_form', { effect: '', duration: '' })).toEqual(BARE.starry_form)
        expect(build('cosmic_omen', { recharge: '', action: '', casting_time: '' })).toEqual(BARE.cosmic_omen)

        // options || CONSTELLATION_OPTIONS: [] is TRUTHY — a declared empty
        // constellation list survives verbatim instead of re-filling defaults.
        expect(build('starry_form', { options: [] }).options).toEqual([])
        expect(build('twinkling_constellations', { options: [] }).options).toEqual([])

        // REAL evaluateAutoExpression goldens, hand-derived once (#820/#710):
        // guard '' skips evaluation → 0; token+pure-arith goldens below.
        expect(build('cosmic_omen', { uses_expression: '' }).usesMax).toBe(0)
        // 'proficiency_bonus' → BASE_STATS.proficiency 3 → 3 || 0 → 3.
        expect(build('cosmic_omen', { uses_expression: 'proficiency_bonus' }).usesMax).toBe(3)
        // '\blevel\b' token → 5 → pure arithmetic → 5.
        expect(build('cosmic_omen', { uses_expression: 'level' }).usesMax).toBe(5)
        // Dice notation is NOT evaluated: evaluator returns the string, which
        // is truthy and survives the eval-result || 0 untouched.
        expect(build('cosmic_omen', { uses_expression: '2d4' }).usesMax).toBe('2d4')
    })

    it('B3-7 retired fallback: missing/falsy resourceKey is loud + honest, declared passes verbatim, never fabricated', () => {
        const build = (auto) => starryHandlers.starry_form(makeFeature(auto, 'Starry Form'), BASE_STATS)

        // Declared: verbatim pass-through, NO loud face (the production path —
        // the disk row declares 'wildShapeUses').
        const declared = build({ type: 'starry_form', resourceKey: 'wildShapeUses' })
        expect(declared.resourceKey).toBe('wildShapeUses')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest undefined absence.
        const missing = build({ type: 'starry_form' })
        expect(missing.resourceKey).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // Falsy '': loud + the honest declared value passes through — the old
        // || site collapsed it to the fabricated key.
        const empty = build({ type: 'starry_form', resourceKey: '' })
        expect(empty.resourceKey).toBe('')
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // The fabricated key is gone from every shape.
        for (const env of [declared, missing, empty]) {
            expect(JSON.stringify(env)).not.toContain('starryFormUses')
        }
    })
})
