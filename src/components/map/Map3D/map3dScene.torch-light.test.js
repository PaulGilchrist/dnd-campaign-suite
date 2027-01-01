// ─── Lane: 3D torch light — P1-03 intent (QA backlog 2026-12-31) ────────────
// "Indoor torch light is perceptually inert at play zoom": three's physical
// lights read PointLight.intensity as candela with decay 2, so the old
// intensity-3 pool added ~0.002 irradiance a cell out — invisible against the
// ~1.0 fill stack — and the Torch toggle changed no pixel (browser A/B
// 2026-12-31: identical frames). Pins the fix's testable seams on a real
// THREE headless scene (no WebGLRenderer; seam copied from the census /
// hidden-dim siblings): the pool light is no longer inert, every torch mints
// an additive flame-glow billboard at flame height (honestly absent when the
// flame texture never loaded), setToggles flips light+glow together with no
// rebuild, and the flicker is rAF-scheduled only — subtle depth, reschedules
// per frame, stops cleanly on toggle-off / clearMap / dispose.
// VISUAL-ONLY seams (covered by the 2026-12-31 browser A/B evidence, not
// pinned here): the perceptible ON/OFF delta at play zoom, the pools reading
// warmer/brighter than the fill, and the flicker being visible-but-subtle.
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

const builtScene = (gridSize = 10) => {
    const scene = new Map3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {}; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    scene.mapGroup = new THREE.Group();
    scene.scene.add(scene.mapGroup);
    scene.gridSize = gridSize;
    scene.half = (gridSize * CELL_SIZE) / 2;
    return scene;
};

const TORCH = { id: 't1', type: 'torch', gridX: 2, gridY: 3, visible: true, rotation: 0 };
const FIREPIT = { id: 'f1', type: 'firepit', gridX: 5, gridY: 4, visible: true, rotation: 0 };

// rAF harness: the flicker loop must schedule through requestAnimationFrame
// and NOTHING else — capture the scheduled callbacks instead of letting jsdom
// run them on its clock.
let rafCbs;
let cancelled;
beforeEach(() => {
    rafCbs = [];
    cancelled = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (cb) => { rafCbs.push(cb); return rafCbs.length; });
    vi.stubGlobal('cancelAnimationFrame', cancelled);
});
afterEach(() => {
    vi.unstubAllGlobals();
});

const torchObjects = (scene) => {
    const lights = [];
    const glows = [];
    scene.mapGroup.traverse((o) => {
        if (!o.userData.isTorchLight) return;
        if (o.isSprite) glows.push(o);
        else lights.push(o);
    });
    return { lights, glows };
};

describe('Map3D torch light (P1-03 intent, QA 2026-12-31)', () => {
    it('the pool light is no longer inert: warm, decay-2, far-throw PointLight', () => {
        const scene = builtScene();
        scene._buildPointLights([TORCH], new Set(), true);
        const { lights } = torchObjects(scene);
        expect(lights).toHaveLength(1);
        const l = lights[0];
        expect(l.isPointLight).toBe(true);
        // The inert face was intensity 3 / distance 200 (~0.002 irradiance a
        // cell out under decay 2). The pool must dominate the fill stack.
        expect(l.intensity).toBeGreaterThan(1000);
        expect(l.distance).toBeGreaterThan(200);
        expect(l.decay).toBe(2);
        expect(l.color.getHex()).toBe(0xff9440);
        expect(l.userData.census).toEqual({ kind: 'torchLights' });
    });

    it('every torch mints an additive flame-glow billboard at flame height, tagged with the same toggle', () => {
        const scene = builtScene();
        scene._flameTex = new THREE.Texture();
        scene._buildPointLights([TORCH], new Set(), true);
        const { lights, glows } = torchObjects(scene);
        expect(lights).toHaveLength(1);
        expect(glows).toHaveLength(1);
        const g = glows[0];
        expect(g.isSprite).toBe(true);
        expect(g.material.blending).toBe(THREE.AdditiveBlending);
        expect(g.material.transparent).toBe(true);
        expect(g.material.depthWrite).toBe(false);
        expect(g.material.opacity).toBeGreaterThan(0.5);
        expect(g.userData.isTorchLight).toBe(true);
        expect(g.userData.census).toEqual({ kind: 'torchGlow' });
        // The glow rides the FLAME (torch.glb flame node y=0.43 above the
        // 5'-high sconce mount), not the cell floor.
        expect(g.position.y).toBeCloseTo(40 + 0.43 * CELL_SIZE, 6);
        expect(g.position.x).toBe(scene.cellX(2));
        expect(g.position.z).toBe(scene.cellZ(3));
    });

    it('a firepit glows at pit-flame height with the same pair', () => {
        const scene = builtScene();
        scene._flameTex = new THREE.Texture();
        scene._buildPointLights([FIREPIT], new Set(), true);
        const { lights, glows } = torchObjects(scene);
        expect(lights).toHaveLength(1);
        expect(glows).toHaveLength(1);
        expect(glows[0].position.y).toBeCloseTo(0.26 * CELL_SIZE, 6);
    });

    it('honest absence: no flame texture → no glow sprite, the pool light still builds', () => {
        const scene = builtScene();
        scene._flameTex = null;
        scene._buildPointLights([TORCH], new Set(), true);
        const { lights, glows } = torchObjects(scene);
        expect(lights).toHaveLength(1);
        expect(glows).toHaveLength(0);
    });

    it('setToggles flips light and glow together with no rebuild; a foreign object is untouched', () => {
        const scene = builtScene();
        scene._flameTex = new THREE.Texture();
        scene._buildPointLights([TORCH], new Set(), true);
        const { lights, glows } = torchObjects(scene);
        const buildSpy = vi.spyOn(scene, 'buildMap');
        const untouched = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
        scene.mapGroup.add(untouched);

        scene.setToggles({ showTorch: false });
        expect(lights[0].visible).toBe(false);
        expect(glows[0].visible).toBe(false);
        expect(untouched.visible).toBe(true);

        scene.setToggles({ showTorch: true });
        expect(lights[0].visible).toBe(true);
        expect(glows[0].visible).toBe(true);
        expect(buildSpy).not.toHaveBeenCalled();
    });

    it('the flicker schedules via rAF only, wobbles within a subtle depth, and reschedules every frame', () => {
        const scene = builtScene();
        scene._flameTex = new THREE.Texture();
        scene._buildPointLights([TORCH], new Set(), true);
        const { lights, glows } = torchObjects(scene);
        const l = lights[0];
        const base = l.intensity;
        const baseGlow = glows[0].material.opacity;
        expect(rafCbs).toHaveLength(1); // the loop scheduled itself at build

        // Drive frames by hand (jsdom's clock never runs in this file).
        rafCbs[rafCbs.length - 1](1000);
        expect(rafCbs.length).toBeGreaterThanOrEqual(2); // rescheduled per frame
        expect(l.intensity).not.toBe(base);
        expect(l.intensity).toBeGreaterThanOrEqual(base * 0.88 - 1e-9);
        expect(l.intensity).toBeLessThanOrEqual(base * 1.12 + 1e-9);
        expect(glows[0].material.opacity).toBeLessThanOrEqual(1);
        expect(glows[0].material.opacity).toBeGreaterThanOrEqual(baseGlow * 0.85 - 1e-9);
        // Determinism: the same timestamp wobbles the same way.
        const atOneSecond = l.intensity;
        scene._stopTorchFlicker();
        scene._startTorchFlicker();
        rafCbs[rafCbs.length - 1](1000);
        expect(l.intensity).toBe(atOneSecond);
    });

    it('toggle-off stops the loop: cancelAnimationFrame runs and queued frames freeze the modulation', () => {
        const scene = builtScene();
        scene._flameTex = new THREE.Texture();
        scene._buildPointLights([TORCH], new Set(), true);
        const { lights, glows } = torchObjects(scene);
        const step = rafCbs[0];
        step(1000);
        const frozenIntensity = lights[0].intensity;
        const frozenGlow = glows[0].material.opacity;

        scene.setToggles({ showTorch: false });
        expect(cancelled).toHaveBeenCalledTimes(1);
        expect(scene._flickerRaf).toBe(0);

        // A frame that was already queued lands after the cancel: it must NOT
        // resume the wobble (the loop self-stops on !showTorch).
        step(2000);
        expect(lights[0].intensity).toBe(frozenIntensity);
        expect(glows[0].material.opacity).toBe(frozenGlow);
        expect(cancelled).toHaveBeenCalledTimes(1); // no new schedule

        // Toggle back on resumes the loop.
        scene.setToggles({ showTorch: true });
        expect(rafCbs.length).toBeGreaterThan(2);
    });

    it('clearMap and dispose stop the loop and drop the registry (no leaked frames, no disposed-object writes)', () => {
        const scene = builtScene();
        scene._flameTex = new THREE.Texture();
        scene._buildPointLights([TORCH], new Set(), true);
        expect(scene._torchFlicker).toHaveLength(1);

        scene.clearMap();
        expect(scene._torchFlicker).toHaveLength(0);
        expect(cancelled).toHaveBeenCalledTimes(1);

        scene._buildPointLights([TORCH], new Set(), true);
        expect(scene._torchFlicker).toHaveLength(1);
        scene.renderer = { dispose: vi.fn(), domElement: { remove: vi.fn() } };
        scene.dispose();
        expect(scene._torchFlicker).toHaveLength(0);
        expect(scene._flickerRaf).toBe(0);
    });

    it('the module schedules the flicker with rAF and NEVER a timer', async () => {
        const src = await import('./map3dScene.js?raw');
        expect(src.default).not.toMatch(/\bset(Timeout|Interval)\s*\(/);
    });
});