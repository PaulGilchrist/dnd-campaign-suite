// Lane: Phase 6 flight cross-surface (improve 2027-01-01, owner ruling
// 2027-01-01 "fix both now") — the settlement 3D token LIFT. Real three.js
// on the headless scene (the settlement3dScene.test.js census posture): the
// token SPLITS in two — the FLOOR lane (the ring on the group + the cell
// footprint frame on tokenGroup) stays on the cell, and the BODY lane (base
// puck + monogram + label) rides a bodyGroup that _applyTokenAltitude lifts
// through the SHARED converter (services/maps/altitudeUnits.js) with the
// doc's OWN feetPerCell. Pins: the group NEVER leaves the cell (the anchor
// law — any future projection off a token reads the lifted body child, never
// the group position; this scene has NO token pick lane — the floor-cell pick
// is the measurement lane by design, so the anchor law is structural here);
// the amber drop-line exists ONLY while airborne (census 'altitudeDropLine',
// the honest absence face at 0); landing removes it; junk altitude reads the
// ground band; a missing doc scale refuses the lift loudly; altitude changes
// ride the PATCH lane (updateTokens) with no board rebuild (buildGen stable);
// and players[] is the ONLY altitude lane (item tokens never lift). Sibling
// lanes (no overlap): settlement3dScene.test.js owns the town build + the
// token patch-lane counts; settlement3dScene.picking.test.js owns the
// Phase-1 readability census; the indoor twin is map3dScene.altitude.test.js.
/* global HTMLCanvasElement */
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Settlement3DScene } from './settlement3dScene.js';
import { ftToUnits } from '../../../services/maps/altitudeUnits.js';

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }),
};

// The headless scene idiom (settlement3dScene.test.js): init-complete without
// any WebGL. _feetPerCell rides buildMap (the doc's own scale source — the
// ruler lane's law), so the fixture builds a minimal town once.
const FEET_PER_CELL = 10;
const builtScene = async (players = [], placedItems = []) => {
    const scene = new Settlement3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = { dispose: vi.fn() };
    scene.scene = new THREE.Scene();
    for (const lane of ['mapGroup', 'tokenGroup']) {
        scene[lane] = new THREE.Group();
        scene.scene.add(scene[lane]);
    }
    scene.camera = { near: 1, far: 1, position: { set: vi.fn() }, updateProjectionMatrix: vi.fn() };
    scene.controls = { target: { set: vi.fn() }, update: vi.fn() };
    scene._sun = { shadow: { camera: { updateProjectionMatrix: vi.fn() } } };
    await scene.buildMap({ gridSize: 20, roads: [], buildings: [], isLocalhost: true, feetPerCell: FEET_PER_CELL });
    scene.updateTokens({
        players, placedItems,
        tokenOffsets: { players: new Map(), items: new Map() },
        playerAvatars: null, npcImages: null,
        campaignName: 'test-campaign', isLocalhost: true,
    });
    return scene;
};

const playerTokens = (scene) => scene.tokenGroup.children
    .filter((c) => c.userData.census?.kind === 'players');
const bodyOf = (token) => token.children.find((c) => c.userData.isTokenBody);
const dropLineOf = (token) => token.children.find((c) => c.userData.census?.kind === 'altitudeDropLine');
const ringOf = (token) => token.children.find((c) => c.isMesh && c.geometry?.type === 'RingGeometry');
const footprintOf = (scene, gridX, gridY) => scene.tokenGroup.children
    .find((c) => c.userData.census?.kind === 'tokenFootprint'
        && c.position.x === gridX + 0.5 && c.position.z === gridY + 0.5);

// The rows carry no id-to-token map in this scene (tokens rebuild per patch),
// so the fixture seeds ONE player per scene and reads the single token.
const seedOne = (players) => builtScene(players);

describe('Settlement3DScene token altitude (Phase 6 flight cross-surface)', () => {
    let ctxSpy;

    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('a grounded token is byte-identical to the pre-Phase-6 read: body at y 0, no drop-line', async () => {
        const scene = await seedOne([{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4 }]);
        const token = playerTokens(scene)[0];
        // The GROUP never leaves the cell — the anchor law (the group carries
        // the cell center; the lift lives on the bodyGroup child).
        expect(token.position.x).toBeCloseTo(3.5, 6);
        expect(token.position.z).toBeCloseTo(4.5, 6);
        expect(token.position.y).toBe(0);
        expect(bodyOf(token).position.y).toBe(0);
        expect(dropLineOf(token)).toBeUndefined();
        // The floor lane stays: the ring on the group, the footprint frame on
        // its TRUE cell (fan-cancelled), both at their grounded heights.
        expect(ringOf(token).position.y).toBeCloseTo(0.005, 6);
        const footprint = footprintOf(scene, 3, 4);
        expect(footprint.position.y).toBeCloseTo(0.05, 6);
    });

    it('an airborne token LIFTS its body through the shared converter at the doc scale', async () => {
        const scene = await seedOne([{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4, altitudeFt: 20 }]);
        const token = playerTokens(scene)[0];
        // The GROUP never leaves the cell (the anchor law).
        expect(token.position.y).toBe(0);
        // The body lifts by the SHARED conversion: 20 ft at 10 ft/cell, 1 cell
        // = 1 world unit → 2 units.
        expect(bodyOf(token).position.y).toBe(ftToUnits(20, FEET_PER_CELL, 1));
        expect(bodyOf(token).position.y).toBeCloseTo(2, 6);
        // The drop-line spans footprint frame (0.05) → body base (lift).
        const drop = dropLineOf(token);
        expect(drop).toBeTruthy();
        expect(drop.position.y).toBeCloseTo(0.05, 6);
        expect(drop.scale.y).toBeCloseTo(2 - 0.05, 6);
        // The floor lane stays ON the cell: ring + footprint untouched.
        expect(ringOf(token).position.y).toBeCloseTo(0.005, 6);
        expect(footprintOf(scene, 3, 4).position.y).toBeCloseTo(0.05, 6);
    });

    it('the census counts drop-lines ONLY for airborne tokens (grounded board = honest 0)', async () => {
        const scene = await builtScene(
            [{ id: 'p1', name: 'A', gridX: 1, gridY: 1 }],
        );
        scene.updateTokens({
            players: [
                { id: 'p1', name: 'A', gridX: 1, gridY: 1 },
                { id: 'p2', name: 'B', gridX: 2, gridY: 2, altitudeFt: 10 },
                { id: 'p3', name: 'C', gridX: 3, gridY: 3, altitudeFt: 35 },
            ],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        const census = scene.getCensus();
        expect(census.altitudeDropLine).toBe(2);
        expect(census.players).toBe(3);
        // Grounded-only board: the bucket seeds at 0, never NaN.
        const grounded = await seedOne([{ id: 'p1', name: 'A', gridX: 1, gridY: 1 }]);
        expect(grounded.getCensus().altitudeDropLine).toBe(0);
        expect(typeof grounded.getCensus().altitudeDropLine).toBe('number');
    });

    it('landing REMOVES the drop-line and settles the body (the lane re-reads every tick)', async () => {
        const scene = await seedOne([{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4, altitudeFt: 20 }]);
        const token = playerTokens(scene)[0];
        expect(dropLineOf(token)).toBeTruthy();
        // The stepper wrote altitudeFt 0 — the next patch tick lands the token.
        scene.updateTokens({
            players: [{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4, altitudeFt: 0 }],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        const landed = playerTokens(scene)[0];
        expect(bodyOf(landed).position.y).toBe(0);
        expect(dropLineOf(landed)).toBeUndefined();
        expect(scene.getCensus().altitudeDropLine).toBe(0);
    });

    it('junk altitudeFt reads the ground band — never a fabricated height (getAltitudeFt is the one reader)', async () => {
        const scene = await builtScene([]);
        scene.updateTokens({
            players: [
                { id: 'p1', name: 'A', gridX: 1, gridY: 1, altitudeFt: '20' },
                { id: 'p2', name: 'B', gridX: 2, gridY: 2, altitudeFt: -10 },
            ],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        for (const token of playerTokens(scene)) {
            expect(bodyOf(token).position.y).toBe(0);
            expect(dropLineOf(token)).toBeUndefined();
        }
    });

    it('a missing doc scale REFUSES the lift loudly — never a fabricated height (the ruler lane\'s scale law)', async () => {
        const scene = await seedOne([{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4, altitudeFt: 20 }]);
        // Wipe the doc scale (a malformed/legacy doc) and re-patch.
        scene._feetPerCell = null;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        scene.updateTokens({
            players: [{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4, altitudeFt: 20 }],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        const token = playerTokens(scene)[0];
        expect(bodyOf(token).position.y).toBe(0); // grounded — honest absence
        expect(dropLineOf(token)).toBeUndefined();
        // Judge BEFORE mockRestore — restore clears the recorded calls.
        expect(errSpy).toHaveBeenCalled(); // the refusal is LOUD
        expect(errSpy.mock.calls.flat().join(' ')).toContain('feetPerCell');
        errSpy.mockRestore();
    });

    it('altitude + cell changes ride the PATCH lane: the town and buildGen are untouched (no rebuild)', async () => {
        const scene = await seedOne([{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 4, altitudeFt: 20 }]);
        const buildGenBefore = scene.buildGen;
        const mapChildrenBefore = scene.mapGroup.children.length;
        // A committed move to a new cell keeps the lift (the row spreads).
        scene.updateTokens({
            players: [{ id: 'p1', name: 'AasimarTest', gridX: 6, gridY: 7, altitudeFt: 20 }],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        const token = playerTokens(scene)[0];
        expect(token.position.x).toBeCloseTo(6.5, 6);
        expect(token.position.z).toBeCloseTo(7.5, 6);
        expect(bodyOf(token).position.y).toBeCloseTo(2, 6);
        // A stepper step up (+5 ft → 25 ft) grows the SAME lane's drop-line.
        scene.updateTokens({
            players: [{ id: 'p1', name: 'AasimarTest', gridX: 6, gridY: 7, altitudeFt: 25 }],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        const grown = playerTokens(scene)[0];
        expect(dropLineOf(grown).scale.y).toBeCloseTo(ftToUnits(25, FEET_PER_CELL, 1) - 0.05, 6);
        // The patch lane NEVER touched the town (buildGen stability = the pin law).
        expect(scene.buildGen).toBe(buildGenBefore);
        expect(scene.mapGroup.children.length).toBe(mapChildrenBefore);
    });

    it('players[] is the ONLY altitude lane — item tokens never lift (the field law)', async () => {
        const scene = await builtScene([], [
            { id: 'i1', type: 'npc', name: 'Gatekeeper', gridX: 5, gridY: 6, visible: true },
            { id: 'i2', type: 'monster', name: 'Wolf', gridX: 6, gridY: 6, visible: true },
        ]);
        // A junk altitudeFt on an item row must NOT lift it (the field law:
        // altitude lives on players[] rows; _rebuildItemTokens never applies it).
        scene.updateTokens({
            players: [],
            placedItems: [
                { id: 'i1', type: 'npc', name: 'Gatekeeper', gridX: 5, gridY: 6, visible: true, altitudeFt: 20 },
                { id: 'i2', type: 'monster', name: 'Wolf', gridX: 6, gridY: 6, visible: true, altitudeFt: 20 },
            ],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null, npcImages: null,
            campaignName: 'test-campaign', isLocalhost: true,
        });
        const items = scene.tokenGroup.children
            .filter((c) => ['npcs', 'monsters'].includes(c.userData.census?.kind));
        expect(items).toHaveLength(2);
        for (const token of items) {
            expect(bodyOf(token).position.y).toBe(0);
            expect(dropLineOf(token)).toBeUndefined();
        }
        expect(scene.getCensus().altitudeDropLine).toBe(0);
    });
});
