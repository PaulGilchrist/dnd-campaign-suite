// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* global HTMLCanvasElement */
// Lane: the dev-only scene census (Map3DScene.getCensus) — the machine-readable
// proof handle for per-mesh assertions (backlog 2026-11-10 HD). Built on the
// sibling overlays-test posture: REAL three.js objects, headless scene (no
// WebGLRenderer). Pins: every mesh lane tags itself exactly once, registered
// prop types census individually, unregistered ("ghost") types land in the
// single `fallback` bucket, tokens/overlays/fog count live, player avatar
// discs nested in tokens count with a textured subset, superseded build
// generations never append into the newer one, and the census re-reads the
// scene graph on every call (overlay add/clear and clearMap show through with
// NO rebuild — the handle is a traversal, not a mount snapshot).
// Sibling lanes (no overlap): map3dScene.npc-art.test.js owns the npc/monster
// art precedence and their avatar counts; map3dCensus.test.js owns the pure
// per-origin count functions; Map3D.dev-census.test.jsx owns the component
// handle wiring with a mocked scene.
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

// A scene that has "finished init" without any WebGL (see overlays test twin).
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

// Runs every mesh-bearing build lane directly (buildMap itself needs the
// texture loaders). _loadAsset is stubbed: every non-ghost type resolves a
// registered prototype, the ghost type resolves null → _fallbackBox lane.
const buildAllLanes = async (scene) => {
    scene._loadAsset = async (type) => (type === 'ghostProp' ? null : new THREE.Group());
    scene._buildFloorAndGrid(scene.gridSize, '#1a1a1a');
    scene._buildWalls(['0,0', '0,1', '1,0'], new Set(), true);
    await scene._buildPlacedItems([
        { id: 'b1', type: 'barrel', gridX: 2, gridY: 2, visible: true },
        { id: 'b2', type: 'barrel', gridX: 3, gridY: 2, visible: true },
        { id: 'bed1', type: 'bed', gridX: 4, gridY: 2, rotation: 90, visible: true },
        { id: 'g1', type: 'ghostProp', gridX: 6, gridY: 6, visible: true },
    ], new Set(), true, scene.buildGen);
    scene.updateTokens({
        players: [
            { id: 'p1', name: 'Aria', gridX: 1, gridY: 1 },
            { id: 'p2', name: 'Bram', gridX: 1, gridY: 2 },
        ],
        playerAvatars: null,
        fog: new Set(),
        isLocalhost: true,
    });
    scene._buildNpcs({
        items: [
            { id: 'n1', type: 'npc', name: 'Orc', gridX: 5, gridY: 1, visible: true },
            { id: 'm1', type: 'monster', name: 'Goblin', gridX: 5, gridY: 2, visible: true },
        ],
        fog: new Set(), isLocalhost: true, npcImages: null, gen: scene.buildGen,
    });
    scene._buildPointLights([{ id: 't1', type: 'torch', gridX: 0, gridY: 3, visible: true }], new Set(), true);
    scene._buildFog(new Set(['8,8', '8,9', '9,8', '9,9']), true);
};

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }), // snug-canvas sizing (40px/char mock)
};

describe('Map3DScene.getCensus (dev handle, backlog 2026-11-10 HD)', () => {
    let ctxSpy;

    beforeEach(() => {
        // Token labels paint on a canvas — jsdom has no 2D context (same
        // stub as the sibling overlays test; the tagging lane is what matters).
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('reports an item-type→instance census of the built scene, ghosts under fallback, tokens counted', async () => {
        const scene = builtScene();
        await buildAllLanes(scene);
        expect(scene.getCensus()).toEqual({
            gridSize: 10,
            walls: 3, // InstancedMesh instance count, not one merged mesh
            floor: 1,
            grid: 1,
            players: 2,
            npcs: 1,
            monsters: 1,
            lastKnown: 0, // lane never invoked here (GM flags) — bucket pinned present
            lastKnownDimmed: 0,
            lastKnownCells: [],
            avatars: 0, // no avatar maps passed → no token-nested discs
            textured: 0,
            fallback: 1, // ghostProp → _fallbackBox lane, bucketed not named
            // P1-07: 2 players + 1 npc + 1 monster — headless art never
            // resolves, so all four tokens stand on monogram fallback faces.
            tokenMonogram: 4,
            torchLights: 1,
            // P1-03 follow-up: the headless build never loads the flame
            // texture, so the additive glow billboards are honestly absent.
            torchGlow: 0,
            fogCells: 4, // merged fog mesh reports its cell count
            overlays: 0,
            // Phase-1 readability lanes (plan 3d-gameplay.md): the hover mesh
            // is built with the floor; 4 tokens (2 players + npc + monster)
            // each carry a cell footprint; the thick lattice face is built
            // hidden; ruler lane never invoked here.
            hoverCell: 1,
            coordLabel: 0,
            tokenFootprint: 4,
            gridLattice: 1,
            selectionRing: 0,
            reachableCell: 0,
            rulerLine: 0,
            rulerPoint: 0,
            rulerLabel: 0,
            // Phase 6 flight: every fixture token here is grounded, so the
            // altitude drop-line bucket is the honest absence face (0).
            altitudeDropLine: 0,
            // Phase-3 wand lane: the ghost placement cursor is absent at rest.
            overlayPreview: 0,
            items: { barrel: 2, bed: 1 },
        });
    });

    // Art-presence lane (backlog 2026-11-11 IE): _makeAvatar discs are token
    // CHILDREN, invisible to a top-level-only pass. The PLAYER avatar lane
    // (playerAvatars) is unique to this file — the npc/monster art lanes are
    // pinned in map3dScene.npc-art.test.js — and the two fields answer
    // different questions: avatars = "are discs there?", textured = "did the
    // art land?" (a disc counts as textured only when its material.map
    // carries a resolved image).
    it('counts token-nested player avatar discs; a disc counts as textured only with a resolved image', async () => {
        const scene = builtScene();
        // aria.png resolves a decoded texture (image set); bram.png resolves a
        // texture object whose image is not resolved — the exact shape the
        // census's textured guard distinguishes.
        scene._loadTexture = (url) => {
            const tex = new THREE.Texture();
            if (!url.includes('bram')) tex.image = { src: url };
            return Promise.resolve(tex);
        };
        scene.updateTokens({
            players: [
                { id: 'p1', name: 'Aria', gridX: 1, gridY: 1 },
                { id: 'p2', name: 'Bram', gridX: 1, gridY: 2 },
            ],
            playerAvatars: { p1: 'aria.png', p2: 'bram.png' },
            fog: new Set(),
            isLocalhost: true,
        });
        await new Promise((resolve) => setTimeout(resolve, 0)); // let the async disc-add land

        const census = scene.getCensus();
        expect(census.players).toBe(2);
        expect(census.avatars).toBe(2); // both discs landed, nested in their tokens
        expect(census.textured).toBe(1); // only Aria's decoded texture counts
    });

    // The census handle is a traversal of the LIVE scene graph, never a
    // parallel bookkeeping mirror: spell-overlay add/clear and a full map
    // rebuild (clearMap swaps mapGroup) all show through with no rebuild of
    // the map lanes and no stale mounts leaking back.
    it('is LIVE: overlay add/clear and clearMap all show through with no stale mounts', async () => {
        const scene = builtScene();
        await buildAllLanes(scene);
        expect(scene.getCensus().overlays).toBe(0);

        scene.updateSpellOverlays([OVERLAY('a'), OVERLAY('b')]);
        const afterAdd = scene.getCensus();
        expect(afterAdd.overlays).toBe(2);
        expect(afterAdd.items).toEqual({ barrel: 2, bed: 1 }); // map lanes untouched
        expect(afterAdd.players).toBe(2);

        scene.updateSpellOverlays([]);
        expect(scene.getCensus().overlays).toBe(0);

        // clearMap: every map bucket re-zeros; gridSize is a build input,
        // not a mesh, so it survives the swap.
        scene.clearMap();
        expect(scene.getCensus()).toEqual(expect.objectContaining({
            gridSize: 10, walls: 0, floor: 0, players: 0, avatars: 0, textured: 0, fallback: 0, items: {}, overlays: 0,
        }));
    });

    // Regression (bug-3d-placed-items-rebuild-double-add, 2026-12-06): a foreign
    // whole-doc PUT adopted while the mount-time build still awaits cold asset
    // loads overlaps two buildMap generations. The superseded generation must
    // not append item meshes after being superseded — its per-item await resumes
    // AFTER the newer generation's clearMap() swapped this.mapGroup, so a late
    // add stacks a second barrel into the NEW generation's group (census
    // items: {barrel: 2} for a one-barrel doc).
    it('a generation superseded mid-asset-await never appends item meshes into the newer generation', async () => {
        const scene = builtScene(5);
        // Texture lanes are not under test — resolve them instantly, and pin
        // framedFor so _frameCamera is a no-op (no camera in the headless scene).
        scene._loadWallTextures = async () => null;
        scene._loadFlameTexture = async () => null;
        scene.framedFor = 5;

        // Gen 1 stalls on a cold barrel load; gen 2's same-type load is warm.
        let resolveCold;
        const cold = new Promise((resolve) => { resolveCold = resolve; });
        let coldPending = true;
        scene._loadAsset = () => {
            if (coldPending) { coldPending = false; return cold; }
            return Promise.resolve(new THREE.Group());
        };

        const doc = {
            gridSize: 5,
            walls: ['0,0'],
            items: [{ id: 'b1', type: 'barrel', gridX: 2, gridY: 2, visible: true }],
            players: [],
            fog: new Set(),
            isLocalhost: true,
            npcImages: null,
            playerAvatars: null,
            bgFill: '#1a1a1a',
            lastKnown: null,
        };

        const first = scene.buildMap(doc);
        await new Promise((resolve) => setTimeout(resolve, 0)); // drain gen 1 into its cold await

        // Foreign PUT adoption: Map3D's effect re-runs buildMap while gen 1 is
        // still awaiting its asset load.
        const second = scene.buildMap(doc);
        await new Promise((resolve) => setTimeout(resolve, 0)); // warm gen 2 completes
        resolveCold(new THREE.Group()); // gen 1's cold load lands late

        expect(await second).toBe(true);
        expect(await first).toBe(false); // superseded build reports honestly
        // The exact defect: without the per-await gen re-check inside
        // _buildPlacedItems, the resumed gen 1 appends a second barrel mesh.
        expect(scene.getCensus().items).toEqual({ barrel: 1 });
    });

    it('is safe to read before init (null groups → zeroed census, no throw)', () => {
        const fresh = new Map3DScene({ clientWidth: 1, clientHeight: 1 });
        expect(() => fresh.getCensus()).not.toThrow();
        expect(fresh.getCensus()).toEqual(expect.objectContaining({ gridSize: 0, walls: 0, items: {} }));
    });
});