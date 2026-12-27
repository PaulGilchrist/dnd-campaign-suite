// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:47:51
// Lane: the flagstone floor (map-visual-polish Phase 2 item 13 + styles item
// 15) — pure pixel bytes + the floor material / depth-fog / bgFill-outranks-
// floorStyle precedence branches. REAL three.js, headless (no WebGLRenderer),
// same posture as the census twin: jsdom has no 2D context and the floor lane
// never needs one (DataTexture, not canvas). Sibling lanes (no overlap):
// map3dScene.census.test.js only counts the floor/grid buckets; Map3D.test.jsx
// mocks Map3DScene — this file solely owns floor material behavior.
import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { Map3DScene, flagstonePixels, FLOOR_TILE_CELLS } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

const pxAt = ({ width, data }, x, y) => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
};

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
        const t = flagstonePixels();
        expect(t.width).toBe(FLOOR_TILE_CELLS * 32);
        expect(t.height).toBe(t.width);
        // (0,0) is the mortar seam (stones inset 2px per side).
        expect(pxAt(t, 0, 0)).toEqual([0x45, 0x45, 0x4D]);
        // Cell (0,0) stone centre: tone A; the checker flips on (1,0).
        expect(pxAt(t, 16, 16)).toEqual([0x6E, 0x6E, 0x7A]);
        expect(pxAt(t, 48, 16)).toEqual([0x61, 0x61, 0x6C]);
        // Every pixel is opaque (no transparent seams for the mortar pass to hit).
        for (let i = 3; i < t.data.length; i += 4) expect(t.data[i]).toBe(255);
    });
});

describe('flagstonePixels styles (item 15)', () => {
    it('wood: seam row at each half-cell band edge, plank tones alternate, grain dash inside the band', () => {
        const t = flagstonePixels('wood');
        expect(pxAt(t, 0, 15)).toEqual([0x5D, 0x4A, 0x36]); // band seam
        expect(pxAt(t, 0, 8)).toEqual([0x8A, 0x6F, 0x52]); // plankA band
        expect(pxAt(t, 0, 24)).toEqual([0x7D, 0x64, 0x49]); // plankB band
        // Grain row (inBand 6) carries a deterministic dash: (x + band*7) % 24 < 10.
        expect(pxAt(t, 2, 6)).toEqual([0x6B, 0x57, 0x41]); // inside the dash
        expect(pxAt(t, 12, 6)).toEqual([0x8A, 0x6F, 0x52]); // past the dash: plain plank
    });

    it('tile: grout at cell seams, sheen on the top inset row, face inside', () => {
        const t = flagstonePixels('tile');
        expect(pxAt(t, 0, 0)).toEqual([0x3A, 0x3A, 0x42]); // grout seam
        expect(pxAt(t, 16, 2)).toEqual([0x8C, 0x8C, 0x98]); // lit top edge
        expect(pxAt(t, 16, 16)).toEqual([0x7A, 0x7A, 0x86]); // ceramic face
    });

    it('dirt: three-tone speckle (base + dark + light flecks)', () => {
        const d = flagstonePixels('dirt');
        const tones = new Set();
        for (let i = 0; i < d.data.length; i += 4) {
            tones.add(`${d.data[i]},${d.data[i + 1]},${d.data[i + 2]}`);
        }
        expect(tones.has('107,91,69')).toBe(true); // base earth
        expect(tones.size).toBe(3);
    });

    it('an unknown style falls to stone (junk never invents a material)', () => {
        expect(flagstonePixels('marble').data).toEqual(flagstonePixels().data);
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
        // The depth fog rides the board's own tone — authored bgFill included.
        expect(scene.scene.fog.color.getHexString()).toBe('332211');
    });

    it('an authored floorStyle textures the floor; bgFill still outranks it', () => {
        const styled = headlessScene(8);
        styled._buildFloorAndGrid(8, undefined, 'wood');
        expect(floorMesh(styled).material.map).toBeInstanceOf(THREE.DataTexture);

        const both = headlessScene(8);
        both._buildFloorAndGrid(8, '#332211', 'wood');
        expect(floorMesh(both).material.map).toBeNull();
    });
});
