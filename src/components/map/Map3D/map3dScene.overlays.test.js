// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* global HTMLCanvasElement */
// Lane: map3dScene sub-layer semantics with REAL THREE objects but a headless
// scene (no WebGLRenderer — jsdom can't create one). Locks the 2026-10-30
// camera-reset fix: overlay edits patch ONLY overlayGroup (never mapGroup,
// never the camera); setToggles flips .visible on the always-built labels /
// torch lights (no rebuild); _frameCamera is idempotent per gridSize so
// repeat builds preserve the user's orbit/zoom.
// Sibling lanes (no overlap): Map3D.test.jsx (effect routing with a MOCKED
// scene), map3dSpellOverlays.test.js (shape geometry bytes of createOverlayGroup),
// map3dScene.last-known.test.js (setToggles label branch on real built tokens),
// map3dScene.census.test.js (overlay counts via getCensus, not group surgery).
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

const OVERLAY = (id, overrides = {}) => ({
    id,
    shape: 'sphere',
    startGridX: 2,
    startGridY: 3,
    angle: 0,
    radiusFt: 20,
    coneAngle: 0,
    widthFt: 0,
    distanceFt: 0,
    sizeFt: 0,
    color: 'rgba(255,80,60,0.35)',
    ...overrides,
});

// A scene that has "finished init + one build" without any WebGL: just the
// fields the patched methods touch.
const builtScene = (gridSize = 10) => {
    const scene = new Map3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {}; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    scene.mapGroup = new THREE.Group();
    scene.scene.add(scene.mapGroup);
    scene.overlayGroup = new THREE.Group();
    scene.scene.add(scene.overlayGroup);
    scene.gridSize = gridSize;
    scene.half = (gridSize * CELL_SIZE) / 2;
    return scene;
};

describe('Map3DScene overlay/toggle/camera lane (camera-reset fix)', () => {
    let scene;
    let ctxSpy;

    beforeEach(() => {
        scene = builtScene();
        // Token labels paint on a canvas — jsdom has no 2D context (same stub
        // as the sibling census/last-known tests).
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
            strokeText: vi.fn(), fillText: vi.fn(),
            measureText: (t) => ({ width: t.length * 40 }),
        });
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    describe('updateSpellOverlays', () => {
        it('patches overlayGroup in place — grid-positioned, never mapGroup, never a rebuild or camera move', () => {
            scene.camera = { near: 1, far: 1, position: { set: vi.fn() }, updateProjectionMatrix: vi.fn() };
            scene.controls = { target: { set: vi.fn() }, update: vi.fn() };
            const buildSpy = vi.spyOn(scene, 'buildMap');

            scene.updateSpellOverlays([OVERLAY('a'), OVERLAY('b')]);
            expect(scene.overlayGroup.children).toHaveLength(2);
            expect(scene.mapGroup.children).toHaveLength(0);
            // positioned at the centre of their grid cells: cellX(2)/cellZ(3)
            expect(scene.overlayGroup.children[0].position.x).toBe(2 * CELL_SIZE + CELL_SIZE / 2 - scene.half);
            expect(scene.overlayGroup.children[0].position.z).toBe(3 * CELL_SIZE + CELL_SIZE / 2 - scene.half);

            scene.updateSpellOverlays([]);
            expect(scene.overlayGroup.children).toHaveLength(0);
            expect(scene.mapGroup.children).toHaveLength(0);
            expect(buildSpy).not.toHaveBeenCalled();
            expect(scene.camera.position.set).not.toHaveBeenCalled();
            expect(scene.controls.target.set).not.toHaveBeenCalled();
        });

        it('replaces (disposing) the previous overlays on every call — never accumulates', () => {
            scene.updateSpellOverlays([OVERLAY('a')]);
            const first = scene.overlayGroup.children[0];
            const mesh = first.children[0];
            const geoDispose = vi.spyOn(mesh.geometry, 'dispose');
            const matDispose = vi.spyOn(mesh.material, 'dispose');

            scene.updateSpellOverlays([OVERLAY('b'), OVERLAY('c')]);
            expect(scene.overlayGroup.children).toHaveLength(2);
            expect(scene.overlayGroup.children).not.toContain(first);
            expect(geoDispose).toHaveBeenCalledTimes(1);
            expect(matDispose).toHaveBeenCalledTimes(1);
        });

        it('is a safe no-op before the first buildMap (gridSize unset) and after dispose', () => {
            const fresh = new Map3DScene({ clientWidth: 1, clientHeight: 1 });
            fresh.THREE = THREE;
            fresh.renderer = {};
            fresh.scene = new THREE.Scene();
            fresh.overlayGroup = new THREE.Group();
            expect(() => fresh.updateSpellOverlays([OVERLAY('a')])).not.toThrow();
            expect(fresh.overlayGroup.children).toHaveLength(0);

            scene.updateSpellOverlays([OVERLAY('a')]);
            // Post-dispose reality: dispose() nulls the renderer + groups.
            scene.renderer = null;
            scene.overlayGroup = null;
            expect(() => scene.updateSpellOverlays([OVERLAY('b'), OVERLAY('c')])).not.toThrow();
        });
    });

    describe('setToggles (labels / torch)', () => {
        it('tokens always carry a label sprite, hidden when showLabels=false at build time — setToggles re-shows it', () => {
            scene.showLabels = false;
            const token = scene._makeToken('Aria', 0x4a90d9, 0x2c5f8a);
            scene.mapGroup.add(token);
            // Migrated with Phase 6 flight: the label rides the token's
            // bodyGroup (the lift lane) — descend one level into it.
            const bodyLane = token.children.find((c) => c.userData.isTokenBody);
            const label = (bodyLane ? bodyLane.children : token.children)
                .find((o) => o.userData.isTokenLabel);
            expect(label).toBeTruthy();
            expect(label.visible).toBe(false);
            scene.setToggles({ showLabels: true });
            expect(label.visible).toBe(true);
        });

        it('torch lights are always built, hidden when showTorch=false — setToggles flips .visible with no rebuild and nothing else touched', () => {
            scene.showTorch = false;
            const buildSpy = vi.spyOn(scene, 'buildMap');
            scene._buildPointLights(
                [{ id: 't', type: 'torch', gridX: 1, gridY: 1, visible: true }],
                new Set(), true);
            const light = scene.mapGroup.children.find((o) => o.userData.isTorchLight);
            expect(light).toBeTruthy();
            expect(light.visible).toBe(false);
            const untouched = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
            scene.mapGroup.add(untouched);

            scene.setToggles({ showTorch: true });
            expect(light.visible).toBe(true);
            expect(untouched.visible).toBe(true);
            scene.setToggles({ showTorch: false });
            expect(light.visible).toBe(false);
            expect(untouched.visible).toBe(true);
            expect(buildSpy).not.toHaveBeenCalled();
        });
    });

    describe('_frameCamera idempotency', () => {
        it('frames once per gridSize; repeat frames for the same size are no-ops', () => {
            scene.camera = { near: 1, far: 1, position: { set: vi.fn() }, updateProjectionMatrix: vi.fn() };
            scene.controls = { target: { set: vi.fn() }, update: vi.fn() };

            scene._frameCamera(10);
            expect(scene.camera.position.set).toHaveBeenCalledTimes(1);
            expect(scene.camera.position.set.mock.calls[0]).toEqual([
                10 * CELL_SIZE * 0.52, 10 * CELL_SIZE * 0.5, 10 * CELL_SIZE * 0.92,
            ]);

            scene._frameCamera(10);
            expect(scene.camera.position.set).toHaveBeenCalledTimes(1);

            scene._frameCamera(12);
            expect(scene.camera.position.set).toHaveBeenCalledTimes(2);
        });
    });
});