// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// ── automationInfoBuilder.test-utils.test.js ─────────────────────────
// Contract pin for the shared fixture module consumed by ~30 automationInfoBuilder
// test files. Only makeFeature has behavior worth pinning here: BASE_STATS is
// data, and its load-bearing values (level 5, proficiency 3, ability bonuses)
// are already pinned by consumer tests that hard-code expectations derived from
// them (save.test.js DC 15, attack.test.js proficiency gating) — a literal
// snapshot here would be a second signal with no added confidence.

import { describe, it, expect } from 'vitest'
import { makeFeature } from './automationInfoBuilder.test-utils.js'

describe('makeFeature', () => {
    it('wraps automation under the given name, defaulting to "Test Feature"', () => {
        const auto = { type: 'test' }
        expect(makeFeature(auto)).toEqual({ name: 'Test Feature', automation: auto })
        expect(makeFeature(auto, 'Custom Name')).toEqual({
            name: 'Custom Name',
            automation: auto,
        })
    })
})