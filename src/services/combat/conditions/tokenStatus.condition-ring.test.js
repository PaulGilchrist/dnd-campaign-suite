// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:55:17
// ─── Lane: tokenStatus.hasTokenStatusIndicators (Item 5 condition-ring law) ───
// The uniform "wears a condition ring" predicate must answer from the ONE
// registry derivation the chips use — never a second read of the raw
// buckets. Chip building/limits/dedupe stay in tokenStatus.test.js; the
// ring ELEMENT (indoor) and avatar CLASS (hex) integrations stay in
// TokenStatusLayer.condition-ring.test.jsx / MarchingOrderPanel.cosmetics
// .test.jsx — this file owns only the pure predicate's semantics.
import { describe, it, expect } from 'vitest';
import {
    hasTokenStatusIndicators,
    TOKEN_CONDITION_RING_RADIUS,
} from './tokenStatus.js';

describe('hasTokenStatusIndicators', () => {
    it('honestly false on empty or non-array input (never throws, never fabricates a ring)', () => {
        expect(hasTokenStatusIndicators('Thorin', null, null)).toBe(false);
        expect(hasTokenStatusIndicators('Thorin', [], [])).toBe(false);
        // A bare string is NOT a conditions array — normalizeConditionKeys
        // refuses it; the predicate must answer false, not crash or invent.
        expect(hasTokenStatusIndicators('Thorin', 'prone', [])).toBe(false);
    });

    it('true for any condition present — even an unknown key degrades to a chip', () => {
        expect(hasTokenStatusIndicators('Thorin', ['poisoned'], [])).toBe(true);
        // Unknown keys still build an indicator (label = key), so the ring shows.
        expect(hasTokenStatusIndicators('Thorin', ['not-a-known-key'], [])).toBe(true);
    });

    it('true for a campaign targetEffect aimed at THIS creature only', () => {
        const effects = [{ target: 'Gimli', effect: 'sanctuary', source: 'Cleric' }];
        expect(hasTokenStatusIndicators('Thorin', [], effects)).toBe(false);
        expect(hasTokenStatusIndicators('Gimli', [], effects)).toBe(true);
    });
});

describe('TOKEN_CONDITION_RING_RADIUS', () => {
    it('clears the shared 20px token disc (Players/PlacedItems RADIUS = 20)', () => {
        expect(TOKEN_CONDITION_RING_RADIUS).toBeGreaterThan(20);
    });
});
