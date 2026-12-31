// Phase-1 readability lanes on the settlement scene (plan 3d-gameplay.md):
// grid intensity + move-mode emphasis, the pick math in settlement world
// space (1 cell = 1 world unit, board spans [0, span] — NOT centered), the
// hover cell highlight, token cell footprints, the ruler patch lane, and the
// census seeds that keep getCensus NaN-free. REAL three.js, headless (no
// WebGLRenderer) — the same posture as settlement3dScene.test.js. The ruler
// label's bytes are pinned against the 2D SettlementRulerOverlay's feet law
// through the canvas stub's fillText capture.
/* global HTMLCanvasElement */
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Settlement3DScene, nextGridIntensity } from './settlement3dScene.js';
import { buildTokenStackOffsets } from '../../../services/maps/tokenStackOffsets.js';
import { HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    measureText: () => ({ width: 100 }), strokeText: vi.fn(), fillText: vi.fn(),
};

// A scene that has "finished init" without any WebGL, sized for the Phase-1
// lanes: a 20-cell board, the doc's 10 ft/cell scale, every lane group live.
const headlessScene = (gridSize = 20) => {
    const scene = new Settlement3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = { dispose: vi.fn() }; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    for (const lane of ['mapGroup', 'tokenGroup', 'rulerGroup']) {
        scene[lane] = new THREE.Group();
        scene.scene.add(scene[lane]);
    }
    scene._gridSize = gridSize;
    scene._mapSpan = gridSize;
    scene._feetPerCell = 10;
    // The buildMap/_frameCamera stubs (the settlement3dScene.test.js idiom) —
    // pickScene() replaces the camera with a real one where the ray math matters.
    scene.camera = { near: 1, far: 1, position: { set: vi.fn() }, updateProjectionMatrix: vi.fn() };
    scene.controls = { target: { set: vi.fn() }, update: vi.fn() };
    scene._sun = { shadow: { camera: { updateProjectionMatrix: vi.fn() } } };
    return scene;
};

const DOC = {
    gridSize: 20,
    feetPerCell: 10,
    roads: [{ id: 'r-main', cells: ['5,18', '10,18'], width: 2, surface: 'cobble' }],
    buildings: [{ id: 'b1', type: 'inn', name: 'The Gilded Lion', x: 10, y: 10, w: 4, h: 3, rotation: 0, visible: true }],
    // Both players share cell (3,3) — the crowded-cell stack whose footprints
    // must all anchor the SAME cell despite the fan offsets.
    players: [
        { id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 3 },
        { id: 'p2', name: 'FeyRanger', gridX: 3, gridY: 3 },
    ],
    placedItems: [
        { id: 'i1', type: 'npc', name: 'Gatekeeper', gridX: 4, gridY: 4, visible: true },
        { id: 'i2', type: 'monster', name: 'Wolf', gridX: 5, gridY: 5, visible: false },
    ],
};

const censusOf = (scene, kind) => {
    const out = [];
    const visit = (obj) => {
        if (obj.userData?.census?.kind === kind) out.push(obj);
        for (const child of obj.children) visit(child);
    };
    for (const lane of [scene.mapGroup, scene.tokenGroup, scene.rulerGroup]) {
        if (lane) lane.children.forEach(visit);
    }
    return out;
};

const townWithTokens = async () => {
    const scene = headlessScene();
    // The placeholder lane needs no GLB art — the footprint pin is about the
    // token patch lane, not the building models.
    scene._loadBuildingModel = async () => null;
    await scene.buildMap({ ...DOC, isLocalhost: true });
    scene.updateTokens({
        players: DOC.players,
        placedItems: DOC.placedItems,
        tokenOffsets: buildTokenStackOffsets({ mapData: DOC, placedItems: DOC.placedItems }),
        playerAvatars: null,
        npcImages: null,
        campaignName: 'test-campaign',
        isLocalhost: true,
    });
    return scene;
};

describe('grid intensity lane', () => {
    let scene;
    beforeEach(() => {
        scene = headlessScene();
        scene._buildGround();
    });

    it('rests at the town whisper — byte-identical to the pre-Phase-1 read', () => {
        const grid = scene._gridHelper;
        expect(scene.gridIntensity).toBe('normal');
        expect(grid.visible).toBe(true);
        expect(grid.material.vertexColors).toBe(false);
        expect(grid.material.color.getHex()).toBe(0x57653f); // GRID_COLOR
        expect(grid.material.opacity).toBe(0.35);
    });

    it('move-mode emphasis lifts to the bright full-opacity face and restores the whisper', () => {
        const grid = scene._gridHelper;
        scene.setGridEmphasis(true);
        expect(grid.visible).toBe(true);
        expect(grid.material.color.getHex()).toBe(0xcfe2f2);
        expect(grid.material.opacity).toBe(1);
        scene.setGridEmphasis(false);
        expect(grid.material.color.getHex()).toBe(0x57653f);
        expect(grid.material.opacity).toBe(0.35);
    });

    it('strong is the readable lattice; off hides the helper; an unknown level refuses loudly', () => {
        const grid = scene._gridHelper;
        scene.setGridIntensity('strong');
        expect(grid.material.color.getHex()).toBe(0x9db4c9);
        expect(grid.material.opacity).toBe(0.85);
        scene.setGridIntensity('off');
        expect(grid.visible).toBe(false);
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.setGridIntensity('neon');
        expect(err).toHaveBeenCalled();
        expect(scene.gridIntensity).toBe('off');
        err.mockRestore();
    });

    it('the cycle law: off → normal → strong → off', () => {
        expect(nextGridIntensity('off')).toBe('normal');
        expect(nextGridIntensity('normal')).toBe('strong');
        expect(nextGridIntensity('strong')).toBe('off');
    });
});

describe('hover cell highlight', () => {
    it('tracks the hovered cell center and hides on absence', () => {
        const scene = headlessScene();
        scene._buildGround();
        const hover = scene._hoverMesh;
        expect(hover).toBeDefined();
        expect(hover.visible).toBe(false);
        scene._setHoverCell({ gridX: 2, gridY: 3 });
        expect(hover.visible).toBe(true);
        // Cell CENTERS on a [0, span] board: (gridX + 0.5, gridY + 0.5).
        expect(hover.position.x).toBe(2.5);
        expect(hover.position.z).toBe(3.5);
        expect(hover.position.y).toBe(0.06);
        scene._setHoverCell(null);
        expect(hover.visible).toBe(false);
    });
});

describe('pointer pick math (settlement world space)', () => {
    // A top-down camera over the board center with the same 0.01 anti-
    // degeneracy offset the topDown() lane uses; the fake dom answers the
    // bounding-box rect ndcFromClient reads.
    const pickScene = () => {
        const scene = headlessScene();
        scene.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 4000);
        scene.camera.position.set(10.5, 40, 10.51);
        scene.camera.lookAt(10.5, 0, 10.5);
        scene.camera.updateMatrixWorld();
        scene.renderer = { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } };
        return scene;
    };

    it('the board center under the camera reads the center cell of a [0, span] board', () => {
        const scene = pickScene();
        // Canvas center → the straight-down ray at (10.5, 10.5) → cell (10,10).
        expect(scene._pickCellFromEvent({ clientX: 50, clientY: 50 })).toEqual({ gridX: 10, gridY: 10 });
    });

    it('picks beyond the board edge are an honest absence, never a clamp', () => {
        const scene = pickScene();
        // Canvas right edge (ndc x = +1) lands well past x = 20 on a 40-high camera.
        expect(scene._pickCellFromEvent({ clientX: 100, clientY: 50 })).toBeNull();
    });
});

describe('token cell footprints', () => {
    let ctxSpy;
    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('every token carries a square frame on its TRUE cell — the stack fan is cancelled', async () => {
        const scene = await townWithTokens();
        const footprints = censusOf(scene, 'tokenFootprint');
        // 2 players + 1 npc + 1 monster (the GM lane keeps the hidden row).
        expect(footprints).toHaveLength(4);
        expect(footprints.every((f) => f.type === 'Mesh')).toBe(true);
        // The crowded-cell stack: both player footprints sit on the SAME cell
        // center (3.5, 3.5) even though the tokens themselves fan out.
        const stacked = footprints.filter((f) => f.position.x === 3.5 && f.position.z === 3.5);
        expect(stacked).toHaveLength(2);
        // Inset 0: the frame geometry carries the width; the mesh sits at the
        // cell center, just above the ground/road lifts.
        expect(stacked[0].position.y).toBe(0.05);
    });

    it('the GM hidden row dims its footprint with the token (the hidden-building law)', async () => {
        const scene = await townWithTokens();
        const wolfFootprint = censusOf(scene, 'tokenFootprint')
            .find((f) => f.position.x === 5.5 && f.position.z === 5.5);
        expect(wolfFootprint).toBeTruthy();
        expect(wolfFootprint.material.opacity).toBe(HIDDEN_MARKER_OPACITY);
    });
});

describe('ruler patch lane', () => {
    let ctxSpy;
    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('rebuilds line + points + label in place and empties on reset', () => {
        const scene = headlessScene();
        CANVAS_CTX.fillText.mockClear();
        scene.setRuler({ start: { gridX: 0, gridY: 0 }, end: { gridX: 3, gridY: 0 } });
        const kinds = scene.rulerGroup.children.map((o) => o.userData.census?.kind);
        expect(kinds).toContain('rulerLine');
        expect(kinds.filter((k) => k === 'rulerPoint')).toHaveLength(2);
        expect(kinds).toContain('rulerLabel');
        // The EXACT bytes the 2D SettlementRulerOverlay renders: 3 cells ×
        // the doc's 10 ft/cell → "30 ft". The x is the SNUG canvas centre
        // (width/2 — the canvas is measured per text, owner report
        // 2026-12-31), so only the bytes and the baseline are pinned here.
        expect(CANVAS_CTX.fillText).toHaveBeenCalledWith('30 ft', expect.any(Number), 48);
        scene.setRuler({ start: null, end: null });
        expect(scene.rulerGroup.children).toHaveLength(0);
    });

    it('a half measure draws one point and no line or label', () => {
        const scene = headlessScene();
        scene.setRuler({ start: { gridX: 1, gridY: 1 }, end: null });
        const kinds = scene.rulerGroup.children.map((o) => o.userData.census?.kind);
        expect(kinds).toEqual(['rulerPoint']);
    });

    it('refuses the label loudly when the doc carries no feetPerCell — the line survives', () => {
        const scene = headlessScene();
        scene._feetPerCell = null;
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.setRuler({ start: { gridX: 0, gridY: 0 }, end: { gridX: 4, gridY: 0 } });
        expect(err).toHaveBeenCalled();
        const kinds = scene.rulerGroup.children.map((o) => o.userData.census?.kind);
        expect(kinds).not.toContain('rulerLabel');
        expect(kinds).toContain('rulerLine');
        expect(kinds.filter((k) => k === 'rulerPoint')).toHaveLength(2);
        err.mockRestore();
    });
});

describe('census seeds', () => {
    let ctxSpy;
    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });
    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('every tagged Phase-1 kind is a seeded finite number — no NaN masquerade', async () => {
        const scene = await townWithTokens();
        scene._setHoverCell({ gridX: 1, gridY: 1 });
        scene.setRuler({ start: { gridX: 0, gridY: 0 }, end: { gridX: 3, gridY: 4 } });
        const census = scene.getCensus();
        for (const kind of ['hoverCell', 'tokenFootprint', 'rulerLine', 'rulerPoint', 'rulerLabel']) {
            expect(typeof census[kind], kind).toBe('number');
            expect(Number.isFinite(census[kind]), kind).toBe(true);
        }
        expect(census.hoverCell).toBe(1);
        expect(census.tokenFootprint).toBe(4);
        expect(census.rulerLine).toBe(1);
        expect(census.rulerPoint).toBe(2);
        expect(census.rulerLabel).toBe(1);
        // The structural counts are untouched by the readability lanes.
        expect(census.buildings).toBe(1);
        expect(census.roads).toBe(1);
        expect(census.players).toBe(2);
    });
});
