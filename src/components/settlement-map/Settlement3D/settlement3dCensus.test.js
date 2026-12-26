// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// settlement3dCensus contract (settlement-maps Phase 5): the per-origin
// header counts derive from the SAME predicates the 3D scene's build dispatch
// applies — the map3dCensus law. Players never count a hidden building /
// placedItem row the scene culls for them; the GM keeps the full doc counts.
import { describe, it, expect } from 'vitest';
import { censusCounts, buildCensusLine, EMPTY_SETTLEMENT_LINE } from './settlement3dCensus.js';

const DOC = {
    buildings: [
        { id: 'b1', type: 'inn', name: 'Inn', visible: true },
        { id: 'b2', type: 'temple', name: 'Temple', visible: true },
        { id: 'b3', type: 'thieves_hideout', name: 'Hidden Cellar', visible: false },
    ],
    roads: [{ id: 'r1', cells: ['1,1', '2,1'] }],
    players: [{ id: 'p1', name: 'A', gridX: 1, gridY: 1 }],
    placedItems: [
        { id: 'i1', type: 'npc', name: 'Guard', gridX: 2, gridY: 2, visible: true },
        { id: 'i2', type: 'monster', name: 'Wolf', gridX: 3, gridY: 3, visible: true },
        { id: 'i3', type: 'npc', name: 'Smuggler', gridX: 4, gridY: 4, visible: false },
        { id: 'i4', type: 'door', name: 'Not a creature', gridX: 5, gridY: 5 },
    ],
};

describe('settlement3dCensus', () => {
    it('GM counts keep the full doc (hidden rows are dimmed, not culled)', () => {
        const c = censusCounts({ ...DOC, isLocalhost: true });
        expect(c).toEqual({ buildings: 3, roads: 1, players: 1, npcs: 2, monsters: 1 });
    });

    it('visitor counts cull every hidden row (the hidden-building law)', () => {
        const c = censusCounts({ ...DOC, isLocalhost: false });
        expect(c).toEqual({ buildings: 2, roads: 1, players: 1, npcs: 1, monsters: 1 });
    });

    it('non-creature placedItem types never count (CREATURE_ITEM_TYPES law)', () => {
        const c = censusCounts({ buildings: [], roads: [], players: [], placedItems: DOC.placedItems, isLocalhost: true });
        expect(c.npcs + c.monsters).toBe(3); // i1, i2, i3 — the door row is out
    });

    it('builds the pluralized line for the GM', () => {
        expect(buildCensusLine({ ...DOC, isLocalhost: true }))
            .toBe('3 buildings · 1 road · 1 player · 2 npcs · 1 monster');
    });

    it('singular wording per term', () => {
        const line = buildCensusLine({
            buildings: [{ id: 'b', visible: true }],
            roads: [],
            players: [],
            placedItems: [],
            isLocalhost: true,
        });
        expect(line).toBe('1 building · 0 roads · 0 players · 0 npcs · 0 monsters');
    });

    it('an all-zero doc reads the honest empty face', () => {
        expect(buildCensusLine({ buildings: [], roads: [], players: [], placedItems: [], isLocalhost: true }))
            .toBe(EMPTY_SETTLEMENT_LINE);
    });

    it('missing arrays never crash (defensive doc reads)', () => {
        expect(censusCounts({ isLocalhost: true })).toEqual({
            buildings: 0, roads: 0, players: 0, npcs: 0, monsters: 0,
        });
    });
});
