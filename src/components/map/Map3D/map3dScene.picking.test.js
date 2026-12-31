// Phase-1 readability lanes on the indoor scene (plan 3d-gameplay.md): grid
// intensity, hover cell highlight, edge coord labels, ruler patch lane, token
// footprints, and the census seeds that keep getCensus NaN-free. REAL three.js,
// headless (no WebGLRenderer) — the same posture as map3dScene.floor.test.js.
// Canvas-backed sprite lanes (coords digits, ruler label) honestly refuse in
// jsdom (no 2D context); those faces are live-verified in Playwright.
/* global HTMLCanvasElement */
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

const headlessScene = (gridSize = 10) => {
    const scene = new Map3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {}; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    scene.mapGroup = new THREE.Group();
    scene.scene.add(scene.mapGroup);
    scene.rulerGroup = new THREE.Group();
    scene.scene.add(scene.rulerGroup);
    scene.previewGroup = new THREE.Group();
    scene.scene.add(scene.previewGroup);
    scene.gridSize = gridSize;
    scene.half = (gridSize * CELL_SIZE) / 2;
    return scene;
};

const gridHelper = (scene) => scene.mapGroup.children.find((o) => o.userData.census?.kind === 'grid');

describe('grid intensity lane', () => {
    let scene;
    beforeEach(() => {
        scene = headlessScene();
        scene._buildFloorAndGrid(10, null, 'stone');
    });

    const lattice = (scene) => scene.mapGroup.children.find((o) => o.userData.census?.kind === 'gridLattice');

    it('rests at the whisper: the as-built 1px helper visible, the thick lattice hidden', () => {
        const grid = gridHelper(scene);
        expect(grid.visible).toBe(true);
        // The helper is never mutated now — 'normal' IS the as-built look.
        expect(grid.material.vertexColors).toBe(true);
        expect(lattice(scene).visible).toBe(false);
    });

    it('the Grid button promise: strong hides the whisper and shows the THICK bright lattice', () => {
        scene.setGridIntensity('strong');
        const grid = gridHelper(scene);
        const thick = lattice(scene);
        expect(grid.visible).toBe(false);
        expect(thick.visible).toBe(true);
        expect(thick.material.color.getHex()).toBe(0xcfe2f2);
        expect(thick.material.opacity).toBe(0.95);
        // Thickness is real geometry (WebGL ignores linewidth): the lattice is
        // a merged-quad Mesh, not a LineSegments.
        expect(thick.type).toBe('Mesh');
    });

    it('move-mode emphasis forces the brightest face over ANY resting level, and restores', () => {
        const grid = gridHelper(scene);
        const thick = lattice(scene);
        scene.setGridEmphasis(true);
        expect(grid.visible).toBe(false);
        expect(thick.visible).toBe(true);
        expect(thick.material.color.getHex()).toBe(0xeaf6ff);
        expect(thick.material.opacity).toBe(1);
        // Emphasis holds even when the resting level is 'off'.
        scene.setGridIntensity('off');
        scene.setGridEmphasis(true);
        expect(thick.visible).toBe(true);
        scene.setGridEmphasis(false);
        expect(grid.visible).toBe(false);
        expect(thick.visible).toBe(false);
    });

    it('off hides both faces', () => {
        scene.setGridIntensity('off');
        expect(gridHelper(scene).visible).toBe(false);
        expect(lattice(scene).visible).toBe(false);
    });

    it('refuses an unknown level loudly and keeps the current state', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.setGridIntensity('neon');
        expect(err).toHaveBeenCalled();
        expect(scene.gridIntensity).toBe('normal');
        err.mockRestore();
    });
});

describe('hover cell highlight', () => {
    it('tracks the hovered cell and hides on absence', () => {
        const scene = headlessScene();
        scene._buildFloorAndGrid(10, null, 'stone');
        const hover = scene._hoverMesh;
        expect(hover).toBeDefined();
        expect(hover.visible).toBe(false);
        scene._setHoverCell({ gridX: 2, gridY: 3 });
        expect(hover.visible).toBe(true);
        expect(hover.position.x).toBe(scene.cellX(2));
        expect(hover.position.z).toBe(scene.cellZ(3));
        scene._setHoverCell(null);
        expect(hover.visible).toBe(false);
    });
});

describe('token footprints', () => {
    // Token labels paint on a canvas — jsdom has no 2D context; the sibling
    // census test stubs it the same way (the footprint tagging is what matters).
    const CANVAS_CTX = {
        font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
        strokeText: vi.fn(), fillText: vi.fn(),
        measureText: (t) => ({ width: t.length * 40 }),
    };
    let ctxSpy;
    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('every token carries a cell-floor square outline (the orbit-safe cell anchor)', () => {
        const scene = headlessScene();
        const token = scene._makeToken('Aria', 0x4a90d9, 0x2c5f8a);
        const footprint = token.children.find((o) => o.userData.census?.kind === 'tokenFootprint');
        expect(footprint).toBeDefined();
        expect(footprint.type).toBe('Mesh');
    });
});

describe('ruler patch lane', () => {
    it('rebuilds line + points in place and empties on reset', () => {
        const scene = headlessScene();
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.setRuler({ start: { gridX: 0, gridY: 0 }, end: { gridX: 3, gridY: 0 } });
        // jsdom has no 2D canvas → the label sprite honestly refuses; the
        // line + two point markers still land.
        const kinds = scene.rulerGroup.children.map((o) => o.userData.census?.kind);
        expect(kinds).toContain('rulerLine');
        expect(kinds.filter((k) => k === 'rulerPoint')).toHaveLength(2);
        scene.setRuler({ start: null, end: null });
        expect(scene.rulerGroup.children).toHaveLength(0);
        err.mockRestore();
    });
});

describe('wand preview lane (Phase 3)', () => {
    const SPHERE_PARAMS = { radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0, heightFt: 0, color: 'rgba(255,80,60,0.07)' };
    const preview = (overrides = {}) => ({
        shape: 'sphere',
        params: SPHERE_PARAMS,
        cell: { gridX: 2, gridY: 3 },
        angle: 0,
        ...overrides,
    });

    it('builds the ghost cursor at the cell and tags it for the census', () => {
        const scene = headlessScene();
        scene.setOverlayPreview(preview());
        expect(scene.previewGroup.children).toHaveLength(1);
        const cursor = scene.previewGroup.children[0];
        expect(cursor.userData.census?.kind).toBe('overlayPreview');
        // cellX(2) = -100, cellZ(3) = -60 at gridSize 10 (half 200, CELL_SIZE 40).
        expect(cursor.position.x).toBeCloseTo(-100, 6);
        expect(cursor.position.z).toBeCloseTo(-60, 6);
        expect(scene.getCensus().overlayPreview).toBe(1);
    });

    it('floats the cursor by heightFt (20 ft = 160 units)', () => {
        const scene = headlessScene();
        scene.setOverlayPreview(preview({ params: { ...SPHERE_PARAMS, heightFt: 20 } }));
        expect(scene.previewGroup.children[0].position.y).toBeCloseTo(160, 6);
    });

    it('dedupes identical feeds (hover jitter never rebuilds) and rebuilds on a real change', () => {
        const scene = headlessScene();
        scene.setOverlayPreview(preview());
        const first = scene.previewGroup.children[0];
        scene.setOverlayPreview(preview()); // identical key → no-op
        expect(scene.previewGroup.children[0]).toBe(first);
        scene.setOverlayPreview(preview({ cell: { gridX: 5, gridY: 5 } }));
        expect(scene.previewGroup.children).toHaveLength(1);
        expect(scene.previewGroup.children[0]).not.toBe(first);
    });

    it('clears on null and on a structural rebuild (clearMap)', () => {
        const scene = headlessScene();
        scene.setOverlayPreview(preview());
        expect(scene.previewGroup.children).toHaveLength(1);
        scene.setOverlayPreview(null);
        expect(scene.previewGroup.children).toHaveLength(0);
        scene.setOverlayPreview(preview());
        scene.clearMap();
        expect(scene.previewGroup.children).toHaveLength(0);
    });
});

describe('coord label lane (headless honest face)', () => {
    it('builds the group but yields zero sprites without a 2D canvas, loudly', () => {
        const scene = headlessScene();
        scene._buildFloorAndGrid(10, null, 'stone');
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.setCoordsMode(true);
        expect(scene._coordGroup).toBeDefined();
        expect(scene._coordGroup.children).toHaveLength(0);
        expect(err).toHaveBeenCalled();
        scene.setCoordsMode(false);
        expect(scene._coordGroup).toBeNull();
        err.mockRestore();
    });
});

describe('census seeds', () => {
    it('every tagged Phase-1 kind is a seeded number — no NaN masquerade', () => {
        const scene = headlessScene();
        scene._buildFloorAndGrid(10, null, 'stone');
        scene._setHoverCell({ gridX: 1, gridY: 1 });
        const census = scene.getCensus();
        for (const kind of ['hoverCell', 'coordLabel', 'tokenFootprint', 'gridLattice', 'rulerLine', 'rulerPoint', 'rulerLabel']) {
            expect(typeof census[kind], kind).toBe('number');
            expect(Number.isFinite(census[kind]), kind).toBe(true);
        }
        expect(census.hoverCell).toBe(1);
        expect(census.grid).toBe(1);
    });
});
