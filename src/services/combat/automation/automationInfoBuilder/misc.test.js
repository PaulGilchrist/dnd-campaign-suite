// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect } from 'vitest'
import { coreHandlers } from './core-handlers.js'
import { classFeatureHandlers } from './class-feature-handlers.js'
import { elementalHandlers } from './elemental-handlers.js'
import { utilityHandlers } from './utility-handlers.js'
import { miscHandlers } from './misc.js'

// misc.js is a pure aggregator:
//   miscHandlers = { ...coreHandlers, ...classFeatureHandlers, ...elementalHandlers, ...utilityHandlers }
// These tests pin THAT merge contract only. Per-handler envelopes live in each
// unit's own test file (core-handlers.test.js, class-feature-handlers.test.js,
// elemental-handlers.test.js, utility-handlers.test.js); facade delegation +
// registry liveness is pinned by ../automationInfoBuilder.test.js. The union and
// collision checks below are NOT covered there: the facade reads miscHandlers as
// its own source, so a key shadowed inside misc.js (or a unit map dropped
// wholesale) is invisible to every other lane.

// Spread order matters: a later map shadows an earlier one on key collision.
const SOURCE_MAPS = [
    ['coreHandlers', coreHandlers],
    ['classFeatureHandlers', classFeatureHandlers],
    ['elementalHandlers', elementalHandlers],
    ['utilityHandlers', utilityHandlers],
]

describe('miscHandlers – aggregation contract', () => {
    // Winner per key = last source map containing it (Object-spread semantics, same
    // first-insert position rule as Map.set).
    const winnerByKey = new Map()
    for (const [, map] of SOURCE_MAPS) {
        for (const key of Object.keys(map)) winnerByKey.set(key, map[key])
    }

    it('is exactly the union of the four unit maps — same keys, same order, same function references, nothing added', () => {
        expect(Object.keys(miscHandlers)).toEqual([...winnerByKey.keys()])
        for (const [key, winningFn] of winnerByKey) {
            expect(miscHandlers[key]).toBe(winningFn)
        }
    })

    it('has zero key collisions across the four unit maps (a shadowed key = silently lost automation)', () => {
        const allKeys = SOURCE_MAPS.flatMap(([, map]) => Object.keys(map))
        // Pure collision detector: if a future key lands in two unit maps this fails,
        // forcing a deliberate decision about the merge order above (later-map-wins)
        // instead of a silent shadow. Never breaks on legitimate handler additions.
        expect(new Set(allKeys).size).toBe(allKeys.length)
        // Liveness floor (family pattern: automationInfoBuilder.test.js's ≥240):
        // catches accidental wholesale removal from a unit map, which the
        // merge-equality test cannot — it reads the same shrunken sources. Floor =
        // the current count (57 core + 4 class-feature + 5 elemental + 2 utility =
        // 68, verified 2026-12-25); lower it ONLY in the same change that
        // intentionally removes handlers (precedent: S45 dead-builder removal,
        // fixpass#1130 — there the count drop WAS the fix, not an accident).
        expect(allKeys.length).toBeGreaterThanOrEqual(68)
    })
})