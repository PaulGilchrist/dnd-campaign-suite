// @maintained-by-ai 2026-12-09
// Lane: the flagstone floor (map-visual-polish Phase 2 item 13) — pure pixel
// bytes + the floor material / depth-fog branches. REAL three.js, headless
// (no WebGLRenderer), same posture as the census twin: jsdom has no 2D
// context and the floor lane never needs one (DataTexture, not canvas).
import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { Map3DScene, flagstonePixels, FLOOR_TILE_CELLS } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

const headlessScene = (gridSize = 10) => {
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

const floorMesh = (scene) => scene.mapGroup.children.find((o) => o.userData.census?.kind === 'floor');

describe('flagstonePixels', () => {
    it('tiles cell-aligned stones over a mortar bed (byte law)', () => {
        const { width, height, data } = flagstonePixels();
        expect(width).toBe(FLOOR_TILE_CELLS * 32);
        expect(height).toBe(width);
        const px = (x, y) => {
            const i = (y * width + x) * 4;
            return [data[i], data[i + 1], data[i + 2], data[i + 3]];
        };
        // (0,0) is the mortar seam (stones inset 2px per side).
        expect(px(0, 0)).toEqual([0x45, 0x45, 0x4D, 255]);
        // Cell (0,0) stone centre: tone A; the checker flips on (1,0).
        expect(px(16, 16)).toEqual([0x6E, 0x6E, 0x7A, 255]);
        expect(px(48, 16)).toEqual([0x61, 0x61, 0x6C, 255]);
        // Every pixel is opaque (no transparent seams for the mortar pass to hit).
        for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255);
    });
});

describe('_buildFloorAndGrid (item 13)', () => {
    it('gives the floor a flagstone DataTexture and a depth fog when no bgFill is authored', () => {
        const scene = headlessScene(8);
        scene._buildFloorAndGrid(8, undefined);
        const floor = floorMesh(scene);
        expect(floor.material.map).toBeInstanceOf(THREE.DataTexture);
        // One texture tile = 4×4 cells: an 8-cell board repeats it twice.
        expect(floor.material.map.repeat.x).toBe(2);
        expect(floor.material.map.repeat.y).toBe(2);
        expect(scene.scene.fog).toBeInstanceOf(THREE.Fog);
        expect(scene.scene.fog.color.getHexString()).toBe('1a1a1a');
    });

    it('an authored bgFill keeps the flat face (map content wins) but still fogs', () => {
        const scene = headlessScene(8);
        scene._buildFloorAndGrid(8, '#332211');
        const floor = floorMesh(scene);
        expect(floor.material.map).toBeNull();
        expect(floor.material.color.getHexString()).toBe('332211');
        expect(scene.scene.fog).not.toBeNull();
    });
});
