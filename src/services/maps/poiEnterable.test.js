// The Enter affordance's ONE predicate (plan 3d-gameplay.md Phase 4): the
// golden-ring law every surface reads — POILayer's ring/badge/click lane,
// usePoiWeave's popover Enter button, and the 3D diorama's POI pick routing.
// Pinned behaviorally: each leg of the conjunction plus the adjacency math
// (offsetDistance === 1 — the party STANDS NEXT TO the landmark, never two
// hexes away, never its own hex).
import { describe, it, expect } from 'vitest';
import { poiEnterable } from './poiEnterable.js';
import { offsetNeighbors, offsetDistance } from './hexMapUtils.js';

const PARTY = { col: 10, row: 10 };
const VALID = new Set(['QA Room']);
const poi = (overrides = {}) => ({ id: 'p1', type: 'city', col: 11, row: 10, visible: true, linkedMap: 'QA Room', ...overrides });

describe('poiEnterable', () => {
    it('admits the canonical enterable row: visible + linked + valid target + party adjacency', () => {
        expect(poiEnterable(poi(), VALID, PARTY)).toBe(true);
    });

    it.each([
        ['a hidden row (the GM-dimmed face never enters)', poi({ visible: false })],
        ['a row with no linked map', poi({ linkedMap: null })],
        ['a row whose linked map is not in the validity set', poi({ linkedMap: 'Ghost Room' })],
        ['a row two hexes from the party', poi({ col: 12, row: 10 })],
        ['a row on the party\'s own hex (already there — not an enter)', poi({ col: 10, row: 10 })],
    ])('refuses %s', (_label, row) => {
        expect(poiEnterable(row, VALID, PARTY)).toBe(false);
    });

    it('refuses without a party position (nothing to be adjacent TO)', () => {
        expect(poiEnterable(poi(), VALID, null)).toBe(false);
        expect(poiEnterable(poi(), VALID, undefined)).toBe(false);
    });

    it('refuses without a validity set (POILayer\'s `!validLinkedMaps` guard leg)', () => {
        expect(poiEnterable(poi(), null, PARTY)).toBe(false);
        expect(poiEnterable(poi(), undefined, PARTY)).toBe(false);
    });

    it('refuses a null/absent row honestly (the pick seam resolves ids — a vanished row is not a crash)', () => {
        expect(poiEnterable(null, VALID, PARTY)).toBe(false);
        expect(poiEnterable(undefined, VALID, PARTY)).toBe(false);
    });

    it('reads adjacency in HEX distance — every offsetNeighbors hex admits, two-away and own-hex refuse', () => {
        // The truth comes from the SAME neighbor law the 2D travel lane
        // uses — no hand-derived odd-r claims in the pin.
        const neighbors = offsetNeighbors(PARTY.col, PARTY.row);
        expect(neighbors.length).toBe(6);
        for (const nb of neighbors) {
            expect(offsetDistance(PARTY, nb)).toBe(1);
            expect(poiEnterable(poi(nb), VALID, PARTY)).toBe(true);
        }
        // Two hexes east on the same row is NOT adjacent.
        expect(poiEnterable(poi({ col: PARTY.col + 2, row: PARTY.row }), VALID, PARTY)).toBe(false);
    });
});
