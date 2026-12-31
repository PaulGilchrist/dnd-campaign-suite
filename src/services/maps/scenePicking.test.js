// Phase-1 pick math (plan 3d-gameplay.md) — REAL three.js, headless: the
// ray/plane and cell math is pure geometry, no renderer involved. The scene
// lanes that consume it (hover mesh, ruler, coords) are pinned in
// src/components/map/Map3D/map3dScene.picking.test.js.
import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { ndcFromClient, floorHit, cellFromWorld, squareFrameMesh, gridLatticeGeometry } from './scenePicking.js';

const domAt = (left, top, width, height) => ({
    getBoundingClientRect: () => ({ left, top, width, height }),
});

describe('ndcFromClient', () => {
    it('maps the canvas centre to (0,0) and the corners to ±1 with Y flipped', () => {
        const dom = domAt(10, 20, 800, 600);
        expect(ndcFromClient(dom, 410, 320)).toEqual({ x: 0, y: 0 });
        expect(ndcFromClient(dom, 10, 20)).toEqual({ x: -1, y: 1 });
        expect(ndcFromClient(dom, 810, 620)).toEqual({ x: 1, y: -1 });
    });
});

describe('floorHit', () => {
    const cameraAt = (x, y, z, tx, ty, tz) => {
        const camera = new THREE.PerspectiveCamera(50, 1, 1, 10000);
        camera.position.set(x, y, z);
        camera.lookAt(tx, ty, tz);
        camera.updateMatrixWorld();
        return camera;
    };

    it('intersects the y=0 plane at the point the centre ray aims at', () => {
        // Non-degenerate lookAt: straight-down cameras make lookAt's up-vector
        // degenerate, so aim from an offset and check the target point itself.
        const camera = cameraAt(0, 100, 10, 0, 0, 0);
        const hit = floorHit(THREE, camera, { x: 0, y: 0 }, 0);
        expect(hit.y).toBe(0);
        expect(hit.x).toBeCloseTo(0, 5);
        expect(hit.z).toBeCloseTo(0, 5);
    });

    it('returns an offset point for an off-centre ray', () => {
        const camera = cameraAt(0, 50, 50, 0, 0, 0);
        const hit = floorHit(THREE, camera, { x: 0.5, y: 0 }, 0);
        expect(hit.y).toBe(0);
        expect(hit.x).toBeGreaterThan(0);
    });

    it('returns null when the plane sits behind the ray (honest absence)', () => {
        // Camera above the plane looking DOWN; a plane ABOVE the camera can
        // only be hit by rays pointing up, which none are.
        const camera = cameraAt(0, 10, 0, 0, 1, 0);
        expect(floorHit(THREE, camera, { x: 0, y: 0 }, 50)).toBeNull();
    });
});

describe('cellFromWorld', () => {
    // 20x20 board, 10-unit cells → half = 100.
    it('floors a world point to its cell', () => {
        expect(cellFromWorld({ x: 5, z: 15 }, 10, 100, 20)).toEqual({ gridX: 10, gridY: 11 });
        expect(cellFromWorld({ x: -99.9, z: -99.9 }, 10, 100, 20)).toEqual({ gridX: 0, gridY: 0 });
    });

    it('returns null outside the board — never a clamp-to-edge lie', () => {
        expect(cellFromWorld({ x: 500, z: 0 }, 10, 100, 20)).toBeNull();
        expect(cellFromWorld({ x: -500, z: 0 }, 10, 100, 20)).toBeNull();
        expect(cellFromWorld(null, 10, 100, 20)).toBeNull();
    });
});

describe('squareFrameMesh', () => {
    it('builds a holed flat frame with the caller-owned material', () => {
        const mesh = squareFrameMesh(THREE, 20, 4, 0x7fd4ff, 0.85);
        expect(mesh.type).toBe('Mesh');
        // ShapeGeometry with one hole: the ring band carries 8 corners (4
        // outer + 4 inner) — a solid square would be 4, so 8 IS the hole pin.
        expect(mesh.geometry.attributes.position.count).toBe(8);
        expect(mesh.material.opacity).toBe(0.85);
        expect(mesh.material.transparent).toBe(true);
        expect(mesh.material.depthWrite).toBe(false);
    });
});

describe('gridLatticeGeometry', () => {
    it('emits two thick quads per line (both axes) as merged triangles', () => {
        const geo = gridLatticeGeometry(THREE, 40, 4, 2);
        // (divisions+1) lines per axis × 2 quads × 3 verts = 10*2*6 = 120.
        expect(geo.attributes.position.count).toBe((4 + 1) * 2 * 6);
        // The first quad is the vertical line at x=0 widened by half-width:
        // corners at x = ±1 (lineWidth 2), spanning y 0..40.
        const xs = [0, 1, 2, 3].map((i) => geo.attributes.position.getX(i));
        expect(Math.max(...xs)).toBe(1);
        expect(Math.min(...xs)).toBe(-1);
    });
});
