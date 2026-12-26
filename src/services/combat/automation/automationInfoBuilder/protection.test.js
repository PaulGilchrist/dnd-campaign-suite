// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// ── protection.test.js — automationInfoBuilder shield slice (lane #952 template) ──
// Unit home for the EXACT emitted info bytes of the shield builder in
// reaction.js. reaction.test.js's registerStandardTests pins per-property
// defaults (toHaveProperty loop) but cannot catch extra/dropped keys — this
// lane owns the full-envelope toEqual falsifier (#829 exact bytes, #842
// falsifiable).
//
// OLD → NEW map (#1147 S81-F5, Class E deletion):
//   • The `protection` slice is GONE — the reactionHandlers.protection entry
//     was DELETED as production-dead (the #1141 census: NO disk row — and no
//     row in git history — ever carried automation "type": "protection"; the
//     fighting-style synths + the 2024 Protection feat all route via
//     reaction_debuff; the standalone protectionHandler.js died in 055ed57a7).
//     Its exact-envelope pins (BARE.protection, the requiresShield
//     hardcode-pins, the custom/falsy legs) died WITH the handler — deleted
//     here, not migrated: there is no builder left to pin. The deletion record
//     lives inline at the reaction.js seam.
//   • The shield slice is UNTOUCHED (#952): exact envelope, non-vacuous
//     casting_time override, unread-input key set, '' falsy-coercion leg.
//
// Builder family map (facade automationInfoBuilder.js spreads domain maps;
// unit lanes pin per-type values, facade lane pins delegation only):
//   • THIS FILE: shield exact envelope. The distinguishing code paths are the
//     unread-input key set (shield emits 4 keys even when trigger/range are
//     declared) and the per-field `||` fallbacks (#953 coercion legs).
//   • interception builder exact shape → interception.test.js (distinct owner —
//     not re-pinned here) · runtime store writes → interceptionHandler
//     (#948) executor tests (different module, cited not re-driven) ·
//     ward/abjuration spell handlers → spell.test.js &
//     class-feature-handlers.test.js (arcane_ward / projected_ward owned
//     there) · te/condition registry golden-once → #820 · full reaction-handler
//     partial-key matrix & null-automation throw → reaction.test.js ·
//     envelope assembly → facade lane. No categorization rebuilt here (#710).

import { describe, it, expect } from 'vitest'
import { reactionHandlers } from './reaction.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

const NAME = 'Test Feature'

// Hand-derived exact envelope for a bare feature makeFeature({ type }).
// Pins the full key set of the handler: shield emits exactly 4 keys — any
// handler adding or dropping a key fails toEqual. The handler does not read
// playerStats, so BASE_STATS is inert here; passing it keeps the builder
// contract honest.
const BARE = {
    shield: {
        type: 'shield',
        name: NAME,
        casting_time: '1 reaction',
        hasAutomation: true
    }
}

describe('reactionHandlers – shield slice (exact envelopes)', () => {
    it('emits the exact default envelope (exact bytes, full key set)', () => {
        for (const [type, expected] of Object.entries(BARE)) {
            expect(reactionHandlers[type](makeFeature({ type }), BASE_STATS), type).toEqual(expected)
        }
    })

    it('copies declared fields verbatim, drops unread inputs', () => {
        const cases = [
            {
                // shield: casting_time override that is NOT the default
                // (reaction.test.js's custom set '1 reaction' === default — vacuous);
                // trigger/range/damageExpression are unread and must stay absent.
                feature: makeFeature({
                    type: 'shield',
                    casting_time: '1 bonus action',
                    trigger: 'melee_attack_roll',
                    range: '60_ft',
                    damageExpression: '1d10'
                }, 'Shield (synthetic)'),
                expected: {
                    type: 'shield',
                    name: 'Shield (synthetic)',
                    casting_time: '1 bonus action',
                    hasAutomation: true
                }
            },
            {
                // Falsy leg (#953): '' is falsy so the || fallback re-engages —
                // under a ?? refactor this empty would leak and fail here.
                feature: makeFeature({ type: 'shield', casting_time: '' }),
                expected: BARE.shield
            }
        ]

        for (const { feature, expected } of cases) {
            expect(reactionHandlers[feature.automation.type](feature, BASE_STATS), feature.name).toEqual(expected)
        }
    })
})
