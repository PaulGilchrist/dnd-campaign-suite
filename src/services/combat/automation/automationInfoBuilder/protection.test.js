// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 07:13:54
// ── protection.test.js — automationInfoBuilder shield slice ──
// Unit home for the EXACT emitted info bytes of the `shield` builder in
// reaction.js — the Shield spell (both rulesets' spells.json declare
// automation { type: 'shield' }). reaction.test.js's census excludes shield
// (ENVELOPE_OWNED_ELSEWHERE) and pins only its null-automation throw, so this
// lane owns the full-envelope toEqual falsifier: exact 4-key set, non-vacuous
// casting_time override, unread-input key set, name forwarding, and the ''
// falsy ||-coercion leg.
//
// Why no `protection` tests here (#1147 S81-F5, Class E deletion): the
// reactionHandlers.protection entry was DELETED as production-dead — no disk
// row, current or historical, ever carried automation type "protection"; the
// fighting-style synths + the 2024 Protection feat all route via
// reaction_debuff. Its exact-envelope pins died WITH the handler — do not
// re-add protection-slice tests. The deletion record lives inline at the
// reaction.js seam.
//
// Family map: facade automationInfoBuilder.test.js pins delegation only
// (shield rides its registry loop) · census + null-automation throw →
// reaction.test.js · interception's requiresShield shape → interception.test.js
// — distinct owners, not re-pinned here.

import { describe, it, expect } from 'vitest'
import { reactionHandlers } from './reaction.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

describe('reactionHandlers – shield slice (exact envelopes)', () => {
    // Hand-derived exact envelope for a bare feature makeFeature({ type: 'shield' }):
    // the handler emits exactly 4 keys and reads NOTHING but feature.name and
    // feature.automation.casting_time — playerStats is inert, so BASE_STATS keeps
    // the builder contract honest without feeding any derivation. Any added or
    // dropped key, or fabricated field, fails toEqual.
    const BARE_ENVELOPE = {
        type: 'shield',
        name: 'Test Feature',
        casting_time: '1 reaction',
        hasAutomation: true
    }

    it('emits the exact 4-key envelope (default, override, falsy coercion)', () => {
        const cases = [
            {
                label: 'bare default',
                feature: makeFeature({ type: 'shield' }),
                expected: BARE_ENVELOPE
            },
            {
                // casting_time override that is NOT the default (non-vacuity rule —
                // reaction.test.js's custom-set '1 reaction' would be vacuous).
                // trigger/range/damageExpression are fields sibling reaction
                // handlers read; shield must not — they stay absent. Name
                // forwarding is pinned here (delegated from reaction.test.js's
                // census exclusion).
                label: 'declared override + unread inputs dropped',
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
                // Falsy leg: '' is falsy so the || fallback re-engages — under a
                // ?? refactor this empty would leak and fail here.
                label: "'' falsy coercion (|| not ??)",
                feature: makeFeature({ type: 'shield', casting_time: '' }),
                expected: BARE_ENVELOPE
            }
        ]

        for (const { label, feature, expected } of cases) {
            expect(reactionHandlers[feature.automation.type](feature, BASE_STATS), label).toEqual(expected)
        }
    })
})