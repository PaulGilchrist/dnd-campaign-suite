// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// AI Dress overlay-preview helpers (backlog ai-dress-belongs-in-map-view):
// proposed ops → cell-anchored markers the map view paints over its own grid.
// (Pixel-path bytes live in hexMapUtils.test.js; rendering lives in
// DressPreviewOverlay.test.jsx — this file owns op→marker derivation + wiring.)
import { describe, it, expect } from 'vitest';
import {
    buildDressMarkers,
    squareDressGeometry,
    hexDressGeometry,
    indoorDressMarkers,
    hexDressMarkers,
} from './dressPreview.js';
import { hexToPixel } from './hexMapUtils.js';

const DOC = {
    // creature tokens share the rendered placedItems lane (dressMap.js laneOf
    // parity — the legacy items[] lane renders nothing); only POIs are separate.
    placedItems: [
        { id: 'torch-0-2-4', type: 'torch', gridX: 2, gridY: 4 },
        { id: 'npc-1', name: 'Goblin', type: 'monster', gridX: 3, gridY: 4 },
    ],
    pois: [{ id: 'poi-0', label: 'Arch', col: 5, row: 6 }],
};

describe('buildDressMarkers', () => {
    it('anchors add ops at their cell with the server preview label idiom', () => {
        const [m] = buildDressMarkers(
            [{ op: 'add', target: 'item', item: { type: 'chest' }, gridX: 12, gridY: 8 }],
            DOC,
        );
        expect(m).toMatchObject({ kind: 'add', x: 12, y: 8, label: 'add chest at 12,8', valid: true });
    });

    it('resolves remove ops to the CURRENT document row cell + plain-English label', () => {
        const [m] = buildDressMarkers([{ op: 'remove', target: 'token', id: 'npc-1' }], DOC);
        expect(m).toMatchObject({ kind: 'remove', x: 3, y: 4, label: 'remove Goblin at 3,4', valid: true });
    });

    it('resolves hex POI rows through col,row addressing', () => {
        const [m] = buildDressMarkers([{ op: 'remove', target: 'poi', id: 'poi-0' }], DOC);
        expect(m).toMatchObject({ kind: 'remove', x: 5, y: 6, label: 'remove Arch at 5,6' });
    });

    it('emits a source + destination pair for move ops', () => {
        const markers = buildDressMarkers(
            [{ op: 'move', target: 'item', id: 'torch-0-2-4', gridX: 9, gridY: 6 }],
            DOC,
        );
        expect(markers).toHaveLength(2);
        expect(markers[0]).toMatchObject({ kind: 'move-from', x: 2, y: 4, label: '' });
        expect(markers[1]).toMatchObject({ kind: 'add', x: 9, y: 6, label: 'move torch → 9,6' });
    });

    it('flags unresolvable ids with coords null + invalid (modal preview stays honest)', () => {
        const [m] = buildDressMarkers([{ op: 'remove', target: 'item', id: 'ghost' }], DOC);
        expect(m).toMatchObject({ kind: 'remove', x: null, y: null, valid: false });
        expect(m.label).toBe('remove ghost (not on this view)');
    });

    it('adds without a cell (schema-incomplete) degrade to coord-less invalid markers', () => {
        const [m] = buildDressMarkers([{ op: 'add', target: 'poi', poi: { name: 'Arch' } }], DOC);
        expect(m).toMatchObject({ kind: 'add', x: null, y: null, valid: false, label: 'add Arch (no cell)' });
    });

    it('names a portal POI\'s destination (server-parity copy; the door is visible on the grid)', () => {
        const [portal] = buildDressMarkers(
            [{ op: 'add', target: 'poi', poi: { name: 'Gate', targetMap: 'battle-arena' }, gridX: 7, gridY: 2 }],
            DOC,
        );
        expect(portal).toMatchObject({ kind: 'add', x: 7, y: 2, label: 'add portal POI Gate → battle-arena at 7,2' });
        // a plain POI keeps the generic landmark copy
        const [plain] = buildDressMarkers(
            [{ op: 'add', target: 'poi', poi: { name: 'Shrine' }, gridX: 6, gridY: 3 }],
            DOC,
        );
        expect(plain.label).toBe('add Shrine at 6,3');
    });
});

describe('dress geometry', () => {
    it('square geometry centres cells through the caller\'s grid math and outlines a cellSize box', () => {
        // An explicit 10px cell keeps the expectation independent of CELL_SIZE
        // config — the contract is "delegate to the caller, box the cell".
        const g = squareDressGeometry((x) => x * 10 + 5, (y) => y * 10 + 5, 10);
        expect(g.cellCenter(3, 4)).toEqual({ x: 35, y: 45 });
        expect(g.cellPath({ x: 35, y: 45 })).toBe('M30,40h10v10h-10Z');
    });

    it('hex geometry maps q,r through the shared hex utils and outlines a closed hexagon', () => {
        const g = hexDressGeometry(25);
        const c = g.cellCenter(2, 1);
        expect(c).toEqual(hexToPixel(2, 1, 25));
        // Closed 6-corner path (M + 5L + Z); exact bytes are pinned in
        // hexMapUtils.test.js — here we only prove the wiring + shape.
        const path = g.cellPath(c);
        expect(path.startsWith('M')).toBe(true);
        expect(path.endsWith(' Z')).toBe(true);
        expect(path.match(/L/g)).toHaveLength(5);
    });
});

describe('per-surface wrappers', () => {
    const ops = [{ op: 'add', target: 'item', item: { type: 'chest' }, gridX: 5, gridY: 6 }];

    it('indoor: null ops / unloaded document → null; in-grid adds are valid; the placedItems param folds into the doc lanes', () => {
        expect(indoorDressMarkers(null, { gridSize: 10 }, [], 10)).toBeNull();
        expect(indoorDressMarkers(ops, null, [], 10)).toBeNull();
        expect(indoorDressMarkers(ops, { gridSize: 10 }, [], 10)[0])
            .toMatchObject({ x: 5, y: 6, valid: true });
        // 't1' exists ONLY in the placedItems param — a remove resolving it
        // proves the wrapper folds the param into the lanes buildDressMarkers reads.
        const [m] = indoorDressMarkers(
            [{ op: 'remove', target: 'token', id: 't1' }],
            { gridSize: 10 },
            [{ id: 't1', name: 'Torch', gridX: 2, gridY: 3 }],
            10,
        );
        expect(m).toMatchObject({ kind: 'remove', x: 2, y: 3, valid: true });
    });

    it('indoor: adds at the gridSize boundary flag invalid but keep their cell for the loud warning', () => {
        const [m] = indoorDressMarkers(
            [{ op: 'add', target: 'item', item: { type: 'chest' }, gridX: 30, gridY: 1 }],
            { gridSize: 30 }, [], 30,
        );
        expect(m).toMatchObject({ kind: 'add', x: 30, y: 1, valid: false });
    });

    it('hex: null ops → null; only cells that exist in terrain are valid; the POI lane resolves removes', () => {
        const terrain = { '5,6': 'forest' };
        expect(hexDressMarkers(null, { pois: DOC.pois, terrain })).toBeNull();
        const [remove] = hexDressMarkers([{ op: 'remove', target: 'poi', id: 'poi-0' }], { pois: DOC.pois, terrain });
        expect(remove).toMatchObject({ kind: 'remove', x: 5, y: 6, valid: true });
        const [add] = hexDressMarkers(
            [{ op: 'add', target: 'poi', poi: { name: 'Ruins' }, gridX: 9, gridY: 9 }],
            { pois: [], terrain },
        );
        expect(add).toMatchObject({ kind: 'add', x: 9, y: 9, valid: false });
    });
});