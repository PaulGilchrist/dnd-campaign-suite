// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* global HTMLCanvasElement */
// Creature-token art lane (backlog 2026-11-11 IE; docs/test-setup-playbook.md
// "Creature art"): 3D _buildNpcs resolves token art as
//   npcImages[item.name] (name-keyed bestiary lane — useNpcImageCache
//   hydrates type:'npc' rows only) > item.imageUrl (inline off-catalog art)
//   > plain disc.
// item.imageUrl is a 3D-only field: the 2D board's precedence chain reads
// item.imagePath (GM token uploads) instead — pinned in
// PlacedItems-localhost-rendering.test.jsx — so parity with 2D is
// behavioral (art lands on the token), not field-identical.
// Sibling lanes (no overlap here): map3dScene.census.test.js owns the
// player-avatar discs + the textured-bucket distinction;
// map3dScene.last-known.test.js owns the fog-cull gate in _buildNpcs
// (isItemVisible continue — type-agnostic, so it culls inline-art tokens too).
// Posture (sibling census test): REAL three.js objects, headless scene,
// _loadTexture stubbed so each disc's material.map.image.src records the
// URL that was requested.
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

// A scene that has "finished init" without any WebGL (see census test twin).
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
    // Stub the network lane: "missing" urls resolve null (no disc is added);
    // the rest resolve a texture whose image records the requested src.
    scene._loadTexture = (url) => {
        if (url.includes('missing')) return Promise.resolve(null);
        const tex = new THREE.Texture();
        tex.image = { src: url };
        return Promise.resolve(tex);
    };
    return scene;
};

// Tokens are keyed by census kind + grid position (labels share the group, so
// position is the stable identity for scene-unit lookups).
const tokenAt = (scene, kind, gridX, gridY) =>
    scene.mapGroup.children.find((o) => {
        if (o.userData.census?.kind !== kind) return false;
        const x = gridX * CELL_SIZE + CELL_SIZE / 2 - scene.half;
        const z = gridY * CELL_SIZE + CELL_SIZE / 2 - scene.half;
        return Math.abs(o.position.x - x) < 0.01 && Math.abs(o.position.z - z) < 0.01;
    });

// Avatar discs are token children. Migrated with Phase 6 flight: discs ride
// the token's bodyGroup (the lift lane) now, so the lookup descends one level
// into it. Still an array (not .find) so tests can pin the EXACT disc count:
// precedence must yield one disc, never one per lane.
const avatarDiscs = (token) => {
    if (!token) return [];
    const body = token.children.find((c) => c.userData.isTokenBody);
    return (body ? body.children : token.children).filter((c) => c.userData.census?.kind === 'avatar');
};

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }), // snug-canvas sizing (40px/char mock)
};

describe('Map3DScene._buildNpcs creature-token art precedence (name map > inline imageUrl > plain)', () => {
    let ctxSpy;

    beforeEach(() => {
        // Token labels paint on a canvas — jsdom has no 2D context.
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    // Both flavours of the inline fallback: the name map hydrates npc rows
    // only, so a monster row (and an npc row whose name misses the cache)
    // reaches art solely through item.imageUrl — one disc each, census counts
    // the art.
    it('textures creature tokens from item.imageUrl on a name-map miss (npc and monster flavours)', async () => {
        const scene = builtScene();
        scene._buildNpcs({
            items: [
                { id: 'n1', type: 'npc', name: 'Custom Vendor', gridX: 6, gridY: 2, visible: true, imageUrl: '/images/vendor.png' },
                { id: 'm1', type: 'monster', name: 'Mossback Troll', gridX: 5, gridY: 1, visible: true, imageUrl: '/campaigns/test-campaign/troll.jpg' },
            ],
            fog: new Set(), isLocalhost: true, npcImages: { SomeNpc: 'npc.png' }, gen: scene.buildGen,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        const npcDiscs = avatarDiscs(tokenAt(scene, 'npcs', 6, 2));
        expect(npcDiscs).toHaveLength(1);
        expect(npcDiscs[0].material.map.image.src).toBe('/images/vendor.png');
        const monsterDiscs = avatarDiscs(tokenAt(scene, 'monsters', 5, 1));
        expect(monsterDiscs).toHaveLength(1);
        expect(monsterDiscs[0].material.map.image.src).toBe('/campaigns/test-campaign/troll.jpg');
        const census = scene.getCensus();
        expect(census.npcs).toBe(1);
        expect(census.monsters).toBe(1);
        expect(census.avatars).toBe(2);
        expect(census.textured).toBe(2);
    });

    // The name-keyed bestiary lane keeps precedence over a CONFLICTING inline
    // URL: exactly ONE disc, carrying the bestiary art — not one per lane.
    it('name-map texture beats a conflicting inline imageUrl', async () => {
        const scene = builtScene();
        scene._buildNpcs({
            items: [
                { id: 'n1', type: 'npc', name: 'Orc', gridX: 5, gridY: 1, visible: true, imageUrl: '/inline-wrong.jpg' },
            ],
            fog: new Set(), isLocalhost: true, npcImages: { Orc: 'dnd-tools/images/orc.jpg' }, gen: scene.buildGen,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        const discs = avatarDiscs(tokenAt(scene, 'npcs', 5, 1));
        expect(discs).toHaveLength(1);
        expect(discs[0].material.map.image.src).toBe('dnd-tools/images/orc.jpg');
    });

    // Neither lane present → plain token: no avatar child, census buckets keep
    // their semantics (token counted, no art).
    it('renders plain tokens when neither the name map nor an inline URL is present', async () => {
        const scene = builtScene();
        scene._buildNpcs({
            items: [
                { id: 'n1', type: 'npc', name: 'Nobody', gridX: 5, gridY: 1, visible: true },
                { id: 'm1', type: 'monster', name: 'Nowhere', gridX: 5, gridY: 2, visible: true },
            ],
            fog: new Set(), isLocalhost: true, npcImages: { Goblin: 'dnd-tools/images/goblin.jpg' }, gen: scene.buildGen,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(avatarDiscs(tokenAt(scene, 'npcs', 5, 1))).toHaveLength(0);
        expect(avatarDiscs(tokenAt(scene, 'monsters', 5, 2))).toHaveLength(0);
        const census = scene.getCensus();
        expect(census.npcs).toBe(1);
        expect(census.monsters).toBe(1);
        expect(census.avatars).toBe(0);
        expect(census.textured).toBe(0);
    });

    // A broken inline URL behaves like a name-map miss — the _loadTexture
    // null exit adds no disc (no half-textured ghost), token still counts.
    it('adds no avatar disc when the inline URL fails to load', async () => {
        const scene = builtScene();
        scene._buildNpcs({
            items: [
                { id: 'n1', type: 'npc', name: 'Broken Art', gridX: 7, gridY: 3, visible: true, imageUrl: '/missing/art.png' },
            ],
            fog: new Set(), isLocalhost: true, npcImages: null, gen: scene.buildGen,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(avatarDiscs(tokenAt(scene, 'npcs', 7, 3))).toHaveLength(0);
        const census = scene.getCensus();
        expect(census.npcs).toBe(1);
        expect(census.avatars).toBe(0);
        expect(census.textured).toBe(0);
    });
});
