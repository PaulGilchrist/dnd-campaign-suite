// ─── Lane: size-aware 3D token bodies (owner request 2026-12-31) ────────────
/* global HTMLCanvasElement */
// The 3D face of the tokenSize ladder: a creature token's body scales in ALL
// THREE dimensions with the creature's D&D size — the base cylinder (radius +
// height), the stroke ring, the floor footprint frame (span × span cells), the
// monogram face and the arriving portrait sprite — while the group position
// rides the same anchor offset the 2D disc does (the footprint box anchors AT
// the cell extending right/down). Span 1 (player tokens + the unknown-size
// default) stays byte-identical. Real THREE headless scene, seam copied from
// the sibling last-known/census tests. Owned here: the 3D body scaling. Owned
// elsewhere: the ladder (tokenSize.test.js), the 2D disc (PlacedItems.token-
// size), the chip row (TokenStatusLayer.token-size).
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

const BESTIARY = [
    { index: 'rat', name: 'Rat', size: 'Tiny' },
    { index: 'ogre', name: 'Ogre', size: 'Large' },
    { index: 'tarrasque', name: 'Tarrasque', size: 'Gargantuan' },
];

// Headless "init-complete" scene (see census/last-known test twins).
const builtScene = (gridSize = 10) => {
    const scene = new Map3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {};
    scene.scene = new THREE.Scene();
    scene.mapGroup = new THREE.Group();
    scene.scene.add(scene.mapGroup);
    scene.overlayGroup = new THREE.Group();
    scene.scene.add(scene.overlayGroup);
    scene.gridSize = gridSize;
    scene.half = (gridSize * CELL_SIZE) / 2;
    return scene;
};

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }),
};

const buildOne = (scene, name, monsters = BESTIARY) => {
    scene._buildNpcs({
        items: [{ id: 'm1', type: 'monster', name, gridX: 5, gridY: 5, visible: true }],
        fog: new Set(), isLocalhost: true, npcImages: null, gen: scene.buildGen, monsters,
    });
    return scene.mapGroup.children.find((o) => o.userData.census?.kind === 'monsters');
};

const lanes = (token) => {
    const body = token.children.find((c) => c.userData.isTokenBody);
    return {
        body,
        cylinder: body.children.find((c) => c.isMesh),
        monogram: body.children.find((c) => c.userData.isTokenMonogram),
        label: body.children.find((c) => c.userData.isTokenLabel),
        ring: token.children.find((c) => c.isMesh && c.geometry?.type === 'RingGeometry'),
        footprint: token.children.find((o) => o.userData.census?.kind === 'tokenFootprint'),
    };
};

describe('Map3DScene — size-aware token bodies (3D)', () => {
    let ctxSpy;

    beforeEach(() => {
        // Token labels paint on a canvas — jsdom has no 2D context.
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('Large: body, ring, footprint, monogram and position all scale ×2 with the anchor offset', () => {
        const scene = builtScene();
        const token = buildOne(scene, 'Ogre');
        const { cylinder, ring, footprint, monogram, label } = lanes(token);

        // The group position rides the 2D anchor law: (span-1)/2 cells past the
        // cell centre on BOTH axes (world units == 2D px).
        expect(token.position.x).toBeCloseTo(scene.cellX(5) + CELL_SIZE / 2);
        expect(token.position.z).toBeCloseTo(scene.cellZ(5) + CELL_SIZE / 2);
        expect(token.userData.spanCells).toBe(2);

        // Body: radius AND height scale (the third dimension).
        expect(cylinder.geometry.parameters.radiusTop).toBe(40);
        expect(cylinder.geometry.parameters.height).toBe(48);
        expect(cylinder.position.y).toBe(24);
        // Stroke ring tracks the disc radius.
        expect(ring.geometry.parameters.outerRadius).toBe(40);
        expect(ring.geometry.parameters.innerRadius).toBe(38);
        // Floor footprint: a 2×2-cell frame (the ShapeGeometry lies on XY —
        // the mesh rotation maps it to the floor plane).
        footprint.geometry.computeBoundingBox();
        const box = footprint.geometry.boundingBox;
        expect(box.max.x - box.min.x).toBeCloseTo(CELL_SIZE * 2);
        expect(box.max.y - box.min.y).toBeCloseTo(CELL_SIZE * 2);
        // Monogram face + label lift scale with the token.
        expect(monogram.scale.x).toBe(88);
        expect(monogram.position.y).toBe(92);
        expect(label.position.y).toBe(152);
    });

    it('Tiny: every dimension halves (0.5-cell footprint, radius-10 body)', () => {
        const scene = builtScene();
        const token = buildOne(scene, 'Rat');
        const { cylinder, ring, footprint } = lanes(token);
        expect(token.position.x).toBeCloseTo(scene.cellX(5) - CELL_SIZE / 4);
        expect(cylinder.geometry.parameters.radiusTop).toBe(10);
        expect(cylinder.geometry.parameters.height).toBe(12);
        expect(ring.geometry.parameters.outerRadius).toBe(10);
        footprint.geometry.computeBoundingBox();
        const box = footprint.geometry.boundingBox;
        expect(box.max.x - box.min.x).toBeCloseTo(CELL_SIZE / 2);
    });

    it('Gargantuan: the 4-cell body reads at full scale', () => {
        const scene = builtScene();
        const token = buildOne(scene, 'Tarrasque');
        const { cylinder, footprint } = lanes(token);
        expect(cylinder.geometry.parameters.radiusTop).toBe(80);
        expect(cylinder.geometry.parameters.height).toBe(96);
        expect(token.position.x).toBeCloseTo(scene.cellX(5) + CELL_SIZE * 1.5);
        footprint.geometry.computeBoundingBox();
        expect(footprint.geometry.boundingBox.max.x - footprint.geometry.boundingBox.min.x)
            .toBeCloseTo(CELL_SIZE * 4);
    });

    it('an unknown size (bestiary-less build) is the documented 1-cell default — byte-identical body', () => {
        const scene = builtScene();
        const token = buildOne(scene, 'Bob the Stablehand', []);
        const { cylinder, footprint, monogram, label } = lanes(token);
        expect(token.userData.spanCells).toBe(1);
        expect(token.position.x).toBeCloseTo(scene.cellX(5));
        expect(token.position.z).toBeCloseTo(scene.cellZ(5));
        expect(cylinder.geometry.parameters.radiusTop).toBe(20);
        expect(cylinder.geometry.parameters.height).toBe(24);
        footprint.geometry.computeBoundingBox();
        expect(footprint.geometry.boundingBox.max.x - footprint.geometry.boundingBox.min.x)
            .toBeCloseTo(CELL_SIZE);
        expect(monogram.scale.x).toBe(44);
        expect(label.position.y).toBe(76);
    });

    it('the arriving portrait scales with the token span (monogram out, sized avatar in)', () => {
        const scene = builtScene();
        const token = buildOne(scene, 'Ogre');
        scene._attachAvatarSprite(token, new THREE.Texture());
        const { body, monogram } = lanes(token);
        expect(monogram).toBeUndefined();
        const avatar = body.children.find((c) => c.userData.census?.kind === 'avatar');
        expect(avatar.scale.x).toBe(88); // 44 × 2
        expect(avatar.position.y).toBe(92); // 46 × 2
    });
});