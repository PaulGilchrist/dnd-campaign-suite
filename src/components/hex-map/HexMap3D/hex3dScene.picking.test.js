// Phase-1 readability lanes on the outdoor hex scene (plan 3d-gameplay.md):
// the pointer-pick lane's centering law, the hover hex highlight, the opt-in
// hex lattice (rest vs move/travel emphasis faces + the dedup law), the party
// cell footprint (never inside the bobbing group), and the hex ruler — which
// counts HEX STEPS, not feet (the indoor 5ft/cell law does not transfer).
// REAL three.js, headless (no WebGLRenderer) — the posture of the indoor
// map3dScene.picking.test.js. Canvas-backed sprite lanes honestly refuse in
// jsdom (no 2D context) unless stubbed; the ruler label bytes are pinned both
// pure (hexRulerLabel) and through the stubbed sprite lane.
/* global HTMLCanvasElement */
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hex3DScene, hexRulerLabel, collectRelief } from './hex3dScene.js';
import { HEX_SIZE } from '../../../config/outdoorConfig.js';
import { getHexGridPixelDimensions } from '../../../services/maps/hexMapUtils.js';

const COLS = 6;
const ROWS = 4;

const headlessScene = (cols = COLS, rows = ROWS) => {
    const scene = new Hex3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {}; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    for (const lane of ['mapGroup', 'partyGroup', 'footprintGroup', 'rulerGroup', 'stepCostGroup']) {
        scene[lane] = new THREE.Group();
        scene.scene.add(scene[lane]);
    }
    scene._hexCols = cols;
    scene._hexRows = rows;
    const dims = getHexGridPixelDimensions(cols, rows, HEX_SIZE);
    scene._centerX = dims.centerX;
    scene._centerY = dims.centerY;
    return scene;
};

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }),
};

const topDownCameraOver = (scene, col, row) => {
    const w = scene._world(col, row);
    const camera = new THREE.PerspectiveCamera(50, 1, 1, 40000);
    camera.position.set(w.x, 1000, w.z);
    camera.lookAt(w.x, 0, w.z);
    camera.updateMatrixWorld();
    scene.camera = camera;
    scene.renderer = { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } };
};

describe('hex pointer pick lane', () => {
    it('picks the hex under a top-down pointer (the centering offset law)', () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        expect(scene._pickHexFromEvent({ clientX: 50, clientY: 50 })).toEqual({ col: 2, row: 1 });
    });

    it('answers null far beyond the board (honest absence, never a clamp lie)', () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        expect(scene._pickHexFromEvent({ clientX: 5000, clientY: 50 })).toBeNull();
    });

    it('a pre-build pick is an honest null (no camera, no board yet)', () => {
        const scene = new Hex3DScene({ clientWidth: 1, clientHeight: 1 });
        expect(scene._pickHexFromEvent({ clientX: 1, clientY: 1 })).toBeNull();
    });
});

describe('hover hex highlight', () => {
    it('rides the hovered hex terrace and hides on absence', () => {
        const scene = headlessScene();
        scene._buildHoverHex();
        const hover = scene._hoverMesh;
        expect(hover).toBeDefined();
        expect(hover.visible).toBe(false);
        scene._setHoverHex({ col: 2, row: 3 });
        expect(hover.visible).toBe(true);
        const w = scene._world(2, 3);
        expect(hover.position.x).toBeCloseTo(w.x, 9);
        expect(hover.position.z).toBeCloseTo(w.z, 9);
        expect(hover.position.y).toBe(scene._surface(2, 3) + 0.5);
        scene._setHoverHex(null);
        expect(hover.visible).toBe(false);
    });
});

describe('hex lattice outline (opt-in + move/travel emphasis)', () => {
    it('rests OFF; the toggle builds the merged lattice at the whisper face; emphasis forces the bright face and restores', () => {
        const scene = headlessScene();
        scene._relief = collectRelief(COLS, ROWS, {});
        expect(scene._hexOutlineLines).toBeNull();
        expect(scene.getCensus().hexOutline).toBe(0);

        scene.setHexOutline(true);
        const lines = scene._hexOutlineLines;
        expect(lines).toBeDefined();
        expect(lines.type).toBe('LineSegments');
        expect(lines.visible).toBe(true);
        expect(lines.material.color.getHex()).toBe(0x9db4c9);
        expect(lines.material.opacity).toBe(0.8);

        scene.setHexEmphasis(true);
        expect(lines.visible).toBe(true);
        expect(lines.material.color.getHex()).toBe(0xeaf6ff);
        expect(lines.material.opacity).toBe(1);

        scene.setHexEmphasis(false);
        expect(lines.material.color.getHex()).toBe(0x9db4c9);
        expect(lines.material.opacity).toBe(0.8);

        scene.setHexOutline(false);
        expect(lines.visible).toBe(false);
    });

    it('a 2x2 board dedupes shared edges: 24 side slots − 5 shared = 19 unique edges (38 vertices)', () => {
        const scene = headlessScene(2, 2);
        scene._relief = collectRelief(2, 2, {});
        scene.setHexOutline(true);
        // 4 hexes × 6 sides = 24 side slots; the 2×2 odd-r board has exactly
        // 5 adjacent pairs — (0,0)-(1,0), (0,1)-(1,1), (0,0)-(0,1),
        // (1,0)-(1,1), (1,0)-(0,1) — each shared edge counted twice →
        // 24 − 5 = 19 unique edges → 38 vertices.
        expect(scene._hexOutlineLines.geometry.attributes.position.count).toBe(38);
    });

    it('vertex heights drape the terrain: flat on plains, stepped over a massif', () => {
        const plains = headlessScene();
        plains._relief = collectRelief(COLS, ROWS, {});
        plains.setHexOutline(true);
        const flatYs = new Set();
        const p = plains._hexOutlineLines.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) flatYs.add(p.getY(i));
        expect(flatYs.size).toBe(1);

        const mountains = headlessScene();
        mountains._relief = collectRelief(COLS, ROWS, { '2,1': 'mountains' });
        mountains.setHexOutline(true);
        const steppedYs = new Set();
        const m = mountains._hexOutlineLines.geometry.attributes.position;
        for (let i = 0; i < m.count; i++) steppedYs.add(m.getY(i));
        expect(steppedYs.size).toBeGreaterThan(1);
    });
});

describe('party cell footprint', () => {
    let ctxSpy;
    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('lands in footprintGroup — NEVER the bobbing partyGroup — and clears with the tick', () => {
        const scene = headlessScene();
        scene.updateParty({ col: 2, row: 1 });
        const marks = scene.footprintGroup.children.filter((o) => o.userData.census?.kind === 'partyFootprint');
        expect(marks).toHaveLength(1);
        expect(scene.partyGroup.children.some((o) => o.userData.census?.kind === 'partyFootprint')).toBe(false);
        const w = scene._world(2, 1);
        expect(marks[0].position.x).toBeCloseTo(w.x, 9);
        expect(marks[0].position.z).toBeCloseTo(w.z, 9);
        scene.updateParty(null);
        expect(scene.footprintGroup.children).toHaveLength(0);
    });
});

describe('hex ruler (hex steps, not feet)', () => {
    it('hexRulerLabel counts hex steps: 0 → "0 hexes", 1 → "1 hex", 3 → "3 hexes"', () => {
        expect(hexRulerLabel({ col: 2, row: 1 }, { col: 2, row: 1 })).toBe('0 hexes');
        expect(hexRulerLabel({ col: 0, row: 0 }, { col: 1, row: 0 })).toBe('1 hex');
        expect(hexRulerLabel({ col: 0, row: 0 }, { col: 2, row: 1 })).toBe('3 hexes');
    });

    it('rebuilds line + two points in place; a half measure has one point; reset empties; the label refuses without a canvas', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const scene = headlessScene();
        scene.setRuler({ start: { col: 0, row: 0 }, end: { col: 2, row: 1 } });
        const kinds = scene.rulerGroup.children.map((o) => o.userData.census?.kind);
        expect(kinds).toContain('rulerLine');
        expect(kinds.filter((k) => k === 'rulerPoint')).toHaveLength(2);
        // jsdom has no 2D canvas → the label sprite honestly refuses.
        expect(kinds).not.toContain('rulerLabel');
        scene.setRuler({ start: { col: 0, row: 0 }, end: null });
        expect(scene.rulerGroup.children.map((o) => o.userData.census?.kind)).toEqual(['rulerPoint']);
        scene.setRuler({ start: null, end: null });
        expect(scene.rulerGroup.children).toHaveLength(0);
        err.mockRestore();
    });

    it('the label sprite lands with the hex-step byte string when a 2D canvas exists', () => {
        const fillText = vi.fn();
        const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
            .mockReturnValue({ ...CANVAS_CTX, fillText });
        const scene = headlessScene();
        scene.setRuler({ start: { col: 0, row: 0 }, end: { col: 2, row: 1 } });
        const label = scene.rulerGroup.children.find((o) => o.userData.census?.kind === 'rulerLabel');
        expect(label).toBeDefined();
        expect(fillText).toHaveBeenCalledWith('3 hexes', expect.any(Number), expect.any(Number));
        ctxSpy.mockRestore();
    });
});

describe('POI pick lane (Phase 4 — plan 3d-gameplay.md)', () => {
    let ctxSpy;
    beforeEach(() => {
        // The placeholder lane bakes a floating label sprite — jsdom has no
        // 2D canvas unless stubbed (the party-footprint describe's pattern).
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    // A legacy type id has NO GLB art (poiModelHref → null), so _buildPois
    // places the procedural placeholder synchronously — no GLTF load in jsdom.
    const legacyPoi = (id = 'poi-a', col = 2, row = 1) => ({ id, type: 'legacy-shrine', col, row, visible: true, label: 'Old Shrine' });
    const buildPois = async (scene, pois, isLocalhost = true) => {
        await scene._buildPois(pois, isLocalhost, scene.buildGen);
        // Headless has no rAF render loop to refresh world matrices — the
        // raycaster reads matrixWorld, so one explicit pass stands in for the
        // live lane (which updates every frame between pointer events).
        scene.scene.updateMatrixWorld(true);
    };

    it('picks the POI under a top-down pointer and reports its id (never the row)', async () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        await buildPois(scene, [legacyPoi()]);
        expect(scene._poiGroups).toHaveLength(1);
        expect(scene._pickPoiFromEvent({ clientX: 50, clientY: 50 })).toEqual({ poiId: 'poi-a' });
    });

    it('answers null before any POI is built and far off the model (honest absence)', async () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        expect(scene._pickPoiFromEvent({ clientX: 50, clientY: 50 })).toBeNull();
        await buildPois(scene, [legacyPoi()]);
        // The camera looks at (2,1); a pointer 5000px away is off the board.
        expect(scene._pickPoiFromEvent({ clientX: 5000, clientY: 50 })).toBeNull();
    });

    it('hidden rows are NEVER pickable for LAN clients — the culling law is unchanged', async () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        await buildPois(scene, [{ ...legacyPoi(), visible: false }], false);
        expect(scene._poiGroups).toHaveLength(0);
        expect(scene._pickPoiFromEvent({ clientX: 50, clientY: 50 })).toBeNull();
    });

    it('the GM sees hidden rows dimmed AND pickable (the 2D dimmed-row parity)', async () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        await buildPois(scene, [{ ...legacyPoi(), visible: false }], true);
        expect(scene._poiGroups).toHaveLength(1);
        expect(scene._pickPoiFromEvent({ clientX: 50, clientY: 50 })).toEqual({ poiId: 'poi-a' });
    });

    it('the hover feed carries the poiId and the pick feed carries the hit object', async () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        await buildPois(scene, [legacyPoi()]);
        const seen = [];
        scene.setPickHandlers({
            onHover: (hex, clientX, clientY, poiId) => seen.push(['hover', hex, poiId]),
            onPick: (hex, e, poiHit) => seen.push(['pick', hex, poiHit]),
        });
        scene._handlePointerMove({ clientX: 50, clientY: 50 });
        scene._pointerDownAt = { x: 50, y: 50 };
        scene._handlePointerUp({ clientX: 50, clientY: 50 });
        expect(seen).toEqual([
            ['hover', { col: 2, row: 1 }, 'poi-a'],
            ['pick', { col: 2, row: 1 }, { poiId: 'poi-a' }],
        ]);
    });

    it('a camera drag (pointerup far from pointerdown) never picks — the threshold law', async () => {
        const scene = headlessScene();
        topDownCameraOver(scene, 2, 1);
        await buildPois(scene, [legacyPoi()]);
        const seen = [];
        scene.setPickHandlers({ onHover: () => {}, onPick: (hex, e, poiHit) => seen.push(poiHit) });
        scene._pointerDownAt = { x: 10, y: 10 };
        scene._handlePointerUp({ clientX: 60, clientY: 60 });
        expect(seen).toEqual([]);
    });
});

describe('step-cost decision face (Phase 4 — owner ruling R12)', () => {
    // The chip canvas draws arcs — extend the label stub with no-op path ops.
    let ctxSpy;
    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            ...CANVAS_CTX,
            beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(),
        });
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    const entries = () => ([
        { hex: { col: 2, row: 1 }, cost: 1, exceeds: false },
        { hex: { col: 3, row: 1 }, cost: 2.5, exceeds: true },
    ]);

    it('builds one tagged chip per entry at its hex, lifted off the terrace', () => {
        const scene = headlessScene();
        scene.setStepCosts(entries());
        const chips = scene.stepCostGroup.children;
        expect(chips).toHaveLength(2);
        for (const chip of chips) expect(chip.userData.census.kind).toBe('stepCostChip');
        const first = chips[0];
        const w = scene._world(2, 1);
        expect(first.position.x).toBeCloseTo(w.x, 6);
        expect(first.position.z).toBeCloseTo(w.z, 6);
        expect(first.position.y).toBeCloseTo(scene._surface(2, 1) + first.scale.y * 0.8, 6);
        expect(scene.getCensus().stepCostChip).toBe(2);
    });

    it('dedupes identical feeds (travel ticks never rebuild) and rebuilds on a real change', () => {
        const scene = headlessScene();
        scene.setStepCosts(entries());
        const first = scene.stepCostGroup.children[0];
        scene.setStepCosts(entries());
        expect(scene.stepCostGroup.children[0]).toBe(first);
        scene.setStepCosts([{ hex: { col: 4, row: 1 }, cost: 1, exceeds: false }]);
        expect(scene.stepCostGroup.children).toHaveLength(1);
        expect(scene.stepCostGroup.children[0]).not.toBe(first);
    });

    it('an empty list clears the face (travel inactive / panel closed)', () => {
        const scene = headlessScene();
        scene.setStepCosts(entries());
        expect(scene.stepCostGroup.children).toHaveLength(2);
        scene.setStepCosts([]);
        expect(scene.stepCostGroup.children).toHaveLength(0);
        expect(scene.getCensus().stepCostChip).toBe(0);
    });

    it('refuses honestly without a 2D canvas — never a silent blank chip', () => {
        const scene = headlessScene();
        ctxSpy.mockRestore();
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.setStepCosts(entries());
        expect(scene.stepCostGroup.children).toHaveLength(0);
        expect(err).toHaveBeenCalled();
        err.mockRestore();
    });
});

describe('hex census seeds', () => {
    it('every tagged Phase-1 kind is a seeded number — no NaN masquerade', () => {
        const scene = headlessScene();
        scene._relief = collectRelief(COLS, ROWS, {});
        scene._buildHoverHex();
        scene._setHoverHex({ col: 1, row: 1 });
        scene.setHexOutline(true);
        const census = scene.getCensus();
        for (const kind of ['hoverHex', 'hexOutline', 'partyFootprint', 'rulerLine', 'rulerPoint', 'rulerLabel', 'stepCostChip']) {
            expect(typeof census[kind], kind).toBe('number');
            expect(Number.isFinite(census[kind]), kind).toBe(true);
        }
        expect(census.hoverHex).toBe(1);
        expect(census.hexOutline).toBe(1);
        expect(census.partyFootprint).toBe(0);
        expect(census.stepCostChip).toBe(0);
    });
});
