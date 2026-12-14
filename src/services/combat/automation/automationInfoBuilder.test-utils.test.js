// @maintained-by-ai 2026-10-16
// ── automationInfoBuilder.test-utils.test.js ─────────────────────────
// Pins the contract of the shared fixtures consumed by ~30 automationInfoBuilder
// test files (BASE_STATS, makeFeature).

import { describe, it, expect } from 'vitest'
import {
    BASE_STATS,
    makeFeature,
} from './automationInfoBuilder.test-utils.js'

// ── BASE_STATS / makeFeature ─────────────────────────────────────────

describe('BASE_STATS', () => {
    it('is the exact five-level fixture every consumer test depends on', () => {
        expect(BASE_STATS).toEqual({
            level: 5,
            proficiency: 3,
            abilities: [
                { name: 'Strength', bonus: 4 },
                { name: 'Dexterity', bonus: 2 },
                { name: 'Constitution', bonus: 3 },
                { name: 'Intelligence', bonus: 1 },
                { name: 'Wisdom', bonus: 5 },
                { name: 'Charisma', bonus: 2 },
            ],
        })
    })
})

describe('makeFeature', () => {
    it('wraps automation by reference with the default name', () => {
        const auto = { type: 'test', foo: 'bar', baz: 42 }
        const feature = makeFeature(auto)
        expect(feature).toEqual({ name: 'Test Feature', automation: auto })
        // automation is passed through by reference — consumers may mutate it
        expect(feature.automation).toBe(auto)
    })

    it('accepts a custom name', () => {
        expect(makeFeature({ type: 'test' }, 'Custom Name')).toEqual({
            name: 'Custom Name',
            automation: { type: 'test' },
        })
    })
})
