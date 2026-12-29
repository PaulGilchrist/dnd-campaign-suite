// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:46:31
// ─── Lane: 3D GM hidden-marker dim ───────────────────────────────────────────
// 3D mirror of the 2D GM hidden dim (backlog 2026-11-01 AZ2): a `visible:false`
// row renders for the GM at the shared HIDDEN_MARKER_OPACITY
// (config/mapConfig.js) — translucent, no depth write — while a visitor never
// sees it at all (the "GM-dimmed / LAN-invisible" pair the sibling
// PlacedEncounterLayer.test.jsx pins on the hex lane). Both halves are pinned
// HERE at the _buildPlacedItems call sites, so the gate (`isLocalhost &&
// item.visible === false`) AND the shared _setDimmed idiom (nested-mesh
// traversal, material arrays, depthWrite off) ride one build. The dim idiom's
// other consumer — the visitor last-seen ghost lane — is pinned in
// map3dScene.last-known.test.js. Real THREE headless scene (no WebGLRenderer),
// asset loader stubbed; seam copied from the census/last-known siblings.

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE, HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';

// Headless "init-complete" scene — just what _buildPlacedItems consumes.
const builtScene = () => {
    const scene = new Map3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.mapGroup = new THREE.Group();
    scene.gridSize = 10;
    scene.half = (10 * CELL_SIZE) / 2;
    return scene;
};

// A fresh proto asset per build: ONE plain-material mesh plus ONE nested
// multi-material mesh — so a single dimmed build proves the treatment walks
// the whole item graph (nested groups) and every material of an array.
const protoProp = () => {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0x888888 })));
    inner.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1),
        [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]));
    group.add(inner);
    return group;
};

const barrel = (over) => ({ id: 'b1', type: 'barrel', gridX: 2, gridY: 2, ...over });

const allMaterials = (obj) => {
    const mats = [];
    obj.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        mats.push(...(Array.isArray(o.material) ? o.material : [o.material]));
    });
    return mats;
};

describe('Map3D GM hidden-marker dim (visible:false rows)', () => {
    it('GM lane: a hidden item renders translucent at the shared HIDDEN_MARKER_OPACITY (every material, depth writes off); a visible item stays solid', async () => {
        const scene = builtScene();
        scene._loadAsset = async () => protoProp();
        await scene._buildPlacedItems([
            barrel({ id: 'secret', visible: false }),
            barrel({ id: 'shown', gridX: 3, visible: true }),
        ], new Set(), true, scene.buildGen);

        // Build order preserved: [hidden, visible] — each a group of 3 materials.
        const [hidden, shown] = scene.mapGroup.children;
        expect(scene.mapGroup.children).toHaveLength(2);

        const hiddenMats = allMaterials(hidden);
        expect(hiddenMats).toHaveLength(3); // plain + 2 from the material array
        for (const m of hiddenMats) {
            expect(m.transparent).toBe(true);
            expect(m.opacity).toBe(HIDDEN_MARKER_OPACITY);
            expect(m.depthWrite).toBe(false);
        }

        const shownMats = allMaterials(shown);
        expect(shownMats).toHaveLength(3);
        for (const m of shownMats) {
            expect(m.transparent).toBe(false); // untouched — no dim leak
            expect(m.opacity).toBe(1);
            expect(m.depthWrite).toBe(true);
        }
    });

    it('visitor lane: a hidden item is NEVER built — no mesh in the scene, visible sibling unaffected', async () => {
        const scene = builtScene();
        scene._loadAsset = async () => protoProp();
        await scene._buildPlacedItems([
            barrel({ id: 'secret', visible: false }),
            barrel({ id: 'shown', gridX: 3, visible: true }),
        ], new Set(), false, scene.buildGen);

        expect(scene.mapGroup.children).toHaveLength(1); // hidden row culled entirely
        for (const m of allMaterials(scene.mapGroup.children[0])) {
            expect(m.opacity).toBe(1); // the visible sibling renders solid
        }
    });
});