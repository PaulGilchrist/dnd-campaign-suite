// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:29:36
// settlement3dCensus contract (settlement-maps Phase 5): the per-origin
// header counts derive from the SAME predicates the 3D scene's build dispatch
// applies — the map3dCensus law. Players never count a hidden building /
// placedItem row the scene culls for them; the GM keeps the full doc counts.
// (settlement3dScene.test.js owns scene.getCensus() — the built-object count;
// this file owns the censusCounts/buildCensusLine header-line predicates.)
import { describe, it, expect } from 'vitest';
import { censusCounts, buildCensusLine } from './settlement3dCensus.js';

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
        // i1 Guard + i3 Smuggler are npcs; i2 Wolf the only monster; i4 the door row is out
        expect(c).toEqual({ buildings: 0, roads: 0, players: 0, npcs: 2, monsters: 1 });
    });

    it.each([
        ['full GM doc reads plural per term', { ...DOC, isLocalhost: true },
            '3 buildings · 1 road · 1 player · 2 npcs · 1 monster'],
        ['count-1 rows read singular', {
            buildings: [{ id: 'b', visible: true }],
            roads: [], players: [], placedItems: [], isLocalhost: true,
        }, '1 building · 0 roads · 0 players · 0 npcs · 0 monsters'],
        ['an all-zero doc reads the honest empty face', {
            buildings: [], roads: [], players: [], placedItems: [], isLocalhost: true,
        }, 'Empty settlement'],
    ])('buildCensusLine: %s', (_name, data, expected) => {
        expect(buildCensusLine(data)).toBe(expected);
    });

    it('missing arrays never crash (defensive doc reads)', () => {
        expect(censusCounts({ isLocalhost: true })).toEqual({
            buildings: 0, roads: 0, players: 0, npcs: 0, monsters: 0,
        });
    });
});