// Lane: DiceScene.roll()'s FAILED-load teardown (regression for
// bug-dice-reroll-asset-error-stale-die). A RE-roll whose die-asset load
// rejects must leave the stage bare — the previous die's mesh removed and the
// hit-box's placed geometry dropped — so the error state matches the
// documented first-roll invariant: "a failed die-asset load leaves the error
// message on screen with no die to click (the hit-box is never placed)".
// jsdom has no WebGL, so the renderer is stubbed through a partial three mock
// and the GLB loader is mocked to reject; the face-mapping fetch is stubbed.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// Mutable control flags read inside the mock factories (hoisted so the
// factories can close over them — the *.dataError.test.jsx convention).
const { gltf } = vi.hoisted(() => ({ gltf: { fail: false } }));

// Real three.js except the renderer: jsdom cannot create a WebGL context.
vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        WebGLRenderer: class MockWebGLRenderer {
            setPixelRatio() {}
            setSize() {}
            render() {}
            dispose() {}
        },
    };
});

vi.mock('three/addons/loaders/GLTFLoader.js', async () => {
    const THREE = await import('three');
    return {
        GLTFLoader: class MockGLTFLoader {
            loadAsync() {
                if (gltf.fail) {
                    return Promise.reject(new Error('Failed to fetch'));
                }
                // Enough of a glTF for _model()'s recentre + _addDie's clone.
                const scene = new THREE.Group();
                scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
                return Promise.resolve({ scene });
            }
        },
    };
});

import { DiceScene } from './diceScene';

// One face per die type: rollDie's clamp then always picks index 0, and the
// face carries the normal/up the settle quaternion needs.
const MAPPING = {
    d12: { faces: [{ value: 12, normal: [0, 1, 0], up: [0, 0, 1] }] },
    d8: { faces: [{ value: 8, normal: [0, 1, 0], up: [0, 0, 1] }] },
};

const makeScene = () => new DiceScene({}, { style: {} }, { style: {} }, null);

beforeEach(() => {
    gltf.fail = false;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({
        ok: true,
        json: () => Promise.resolve(MAPPING),
    })));
    // The RAF loop never advances in this lane (placement is driven by hand).
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('DiceScene.roll — failed asset load', () => {
    it('a failed RE-roll clears the resting die and un-places the hit-box', async () => {
        const scene = makeScene();
        const onError = vi.fn();

        // A settled previous roll: one die resting on the stage and the
        // hit-box placed over it (the state a successful roll leaves behind).
        await scene.roll('d12', {});
        expect(scene.dice).toHaveLength(1);
        scene._placeOverlay();
        const { hitEl } = scene;
        expect(hitEl.style.width).not.toBe('');
        const staleMesh = scene.dice[0].mesh;

        // The re-roll's die asset fails to load.
        gltf.fail = true;
        await scene.roll('d8', { onError });

        // The error is reported once, honestly…
        expect(onError).toHaveBeenCalledTimes(1);
        expect(onError.mock.calls[0][0].message).toBe('Failed to fetch');
        // …and the stage is bare: no die left rendered, no placed
        // click-absorber over page content, no stale animation.
        expect(scene.dice).toHaveLength(0);
        expect(staleMesh.parent).toBeNull();
        expect(scene.scene.children).not.toContain(staleMesh);
        expect(hitEl.style.left).toBe('');
        expect(hitEl.style.top).toBe('');
        expect(hitEl.style.width).toBe('');
        expect(hitEl.style.height).toBe('');
        expect(scene.anim).toBeNull();
        scene.dispose();
    });

    it('a failed FIRST roll still leaves the stage bare (the baseline invariant)', async () => {
        gltf.fail = true;
        const scene = makeScene();
        const onError = vi.fn();

        await scene.roll('d8', { onError });

        expect(onError).toHaveBeenCalledTimes(1);
        expect(scene.dice).toHaveLength(0);
        expect(scene.hitEl.style.width).toBe('');
        scene.dispose();
    });

    it('a retry after a failed load rolls clean — die placed, hit-box re-placeable', async () => {
        const scene = makeScene();
        gltf.fail = true;
        await scene.roll('d8', { onError: vi.fn() });

        // The failed model is dropped from the cache, so the retry loads fresh.
        gltf.fail = false;
        await scene.roll('d8', { onResult: vi.fn() });

        expect(scene.dice).toHaveLength(1);
        expect(scene.anim).not.toBeNull();
        scene._placeOverlay();
        expect(scene.hitEl.style.width).not.toBe('');
        scene.dispose();
    });
});