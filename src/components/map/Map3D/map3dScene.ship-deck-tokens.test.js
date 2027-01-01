// Lane: underwater-encounters Phase 3 — the ship-deck board splits tokens by
// ZONE in 3D: a token on a hull cell rides the deck (SHIP_DECK_TOP_CELLS), a
// token in the water ring (an aquatic monster spawned there) sits at the water
// plane. tokenBaseYForCell is the single read every token placement site uses;
// these pins own the zone split + the lane it rides. Grounded boards keep
// y=0 byte-identical (the Phase-2 read). Sibling lanes (no overlap):
// map3dScene.altitude.test.js owns the flight lift ABOVE the token base.
/* global HTMLCanvasElement */
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';
import { shipSceneArt, SHIP_DECK_GRID, SHIP_DECK_TOP_CELLS, isShipDeckCellAt } from '../../../services/encounters/shipDeckLayout.js';

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }),
};

const bareScene = () => {
    const scene = new Map3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {};
    scene.scene = new THREE.Scene();
    scene.mapGroup = new THREE.Group();
    scene.scene.add(scene.mapGroup);
    scene.overlayGroup = new THREE.Group();
    scene.scene.add(scene.overlayGroup);
    return scene;
};

const armShipDeck = (scene) => {
    scene.gridSize = SHIP_DECK_GRID;
    scene.half = (SHIP_DECK_GRID * CELL_SIZE) / 2;
    scene.tokenBaseY = SHIP_DECK_TOP_CELLS * CELL_SIZE;
    scene._shipSceneArt = shipSceneArt(SHIP_DECK_GRID);
};

describe('Map3DScene ship-deck token zones (Phase 3)', () => {
    let ctxSpy;

    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    describe('tokenBaseYForCell', () => {
        it('returns 0 for every cell on a grounded board (byte-identical to the pre-Phase-3 read)', () => {
            const scene = bareScene();
            expect(scene.tokenBaseYForCell(10, 10)).toBe(0);
            expect(scene.tokenBaseYForCell(0, 0)).toBe(0);
        });

        it('lifts hull cells to the deck and leaves water-ring cells at the water plane', () => {
            const scene = bareScene();
            armShipDeck(scene);
            const deckCell = { gridX: 24, gridY: 24 };   // amidships centerline
            const waterCell = { gridX: 2, gridY: 2 };   // off the bow
            // The predicate and the height read agree by construction.
            expect(isShipDeckCellAt(deckCell.gridX, deckCell.gridY, scene._shipSceneArt)).toBe(true);
            expect(isShipDeckCellAt(waterCell.gridX, waterCell.gridY, scene._shipSceneArt)).toBe(false);
            expect(scene.tokenBaseYForCell(deckCell.gridX, deckCell.gridY)).toBe(SHIP_DECK_TOP_CELLS * CELL_SIZE);
            expect(scene.tokenBaseYForCell(waterCell.gridX, waterCell.gridY)).toBe(0);
        });
    });

    describe('creature screen-space pick (Phase 3 GM monster movement)', () => {
        // A real camera + a fake renderer rect make the projection
        // self-consistent: the expected client coords come from projecting the
        // token's anchor (position.y + 46 × span — the avatar/monogram centre)
        // through the SAME camera the lane projects with.
        const rect = { left: 0, top: 0, width: 1000, height: 1000 };
        const clientOf = (scene, token) => {
            const v = token.position.clone();
            v.y += 46 * (token.userData.spanCells || 1);
            v.project(scene.camera);
            return { clientX: ((v.x + 1) / 2) * rect.width, clientY: ((1 - v.y) / 2) * rect.height };
        };
        const armedWithCamera = () => {
            const scene = bareScene();
            armShipDeck(scene);
            scene.renderer = { domElement: { getBoundingClientRect: () => rect } };
            scene.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10000);
            scene.camera.position.set(0, 900, 900);
            scene.camera.lookAt(0, 0, 0);
            scene.camera.updateMatrixWorld(true);
            return scene;
        };

        it('registers every creature token with its cell, and picks it by body click', () => {
            const scene = armedWithCamera();
            scene._buildNpcs({
                items: [
                    { id: 'm-kraken', type: 'monster', name: 'Kraken', gridX: 26, gridY: 31, visible: true },
                    { id: 'm-ogre', type: 'npc', name: 'Ogre', gridX: 14, gridY: 20, visible: true },
                    { id: 'not-a-creature', type: 'barrel', gridX: 5, gridY: 5, visible: true },
                ],
                fog: new Set(),
                isLocalhost: true,
                npcImages: null,
                gen: 1,
                monsters: [],
            });
            expect(scene._creatureTokens.has('m-kraken')).toBe(true);
            expect(scene._creatureTokens.has('m-ogre')).toBe(true);
            expect(scene._creatureTokens.has('not-a-creature')).toBe(false);
            const kraken = scene._creatureTokens.get('m-kraken');
            expect(kraken.userData.cell).toEqual({ gridX: 26, gridY: 31 });

            const at = clientOf(scene, kraken);
            const pick = scene._tokenCellAtEvent(at);
            expect(pick).toEqual({ cell: { gridX: 26, gridY: 31 }, kind: 'item', id: 'm-kraken' });
        });

        it('still picks player tokens as kind player (the Phase-2 lane survives)', () => {
            const scene = armedWithCamera();
            scene.updateTokens({
                players: [{ id: 'p1', name: 'Aria', gridX: 24, gridY: 24 }],
                playerAvatars: null,
                fog: new Set(),
                isLocalhost: true,
            });
            const token = scene._tokenGroups.get('p1');
            const at = clientOf(scene, token);
            expect(scene._tokenCellAtEvent(at)).toEqual({ cell: { gridX: 24, gridY: 24 }, kind: 'player', id: 'p1' });
        });

        it('returns null on an EMPTY grounded board (no body floats — the cell pick is exact there)', () => {
            const scene = bareScene();
            scene.gridSize = 30;
            scene.half = (30 * CELL_SIZE) / 2;
            scene.renderer = { domElement: { getBoundingClientRect: () => rect } };
            scene.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10000);
            scene.camera.position.set(0, 900, 900);
            scene.camera.lookAt(0, 0, 0);
            scene.camera.updateMatrixWorld(true);
            expect(scene._tokenCellAtEvent({ clientX: 500, clientY: 500 })).toBeNull();
        });
    });

    it('the player patch lane places a deck-cell token at deck height and a water-cell token at the plane', () => {
        const scene = bareScene();
        armShipDeck(scene);
        scene.updateTokens({
            players: [
                { id: 'on-deck', name: 'On Deck', gridX: 24, gridY: 24 },
                { id: 'in-water', name: 'In Water', gridX: 2, gridY: 2 },
            ],
            playerAvatars: null,
            fog: new Set(),
            isLocalhost: true,
        });
        const deckToken = scene._tokenGroups.get('on-deck');
        const waterToken = scene._tokenGroups.get('in-water');
        expect(deckToken.position.y).toBe(SHIP_DECK_TOP_CELLS * CELL_SIZE);
        expect(waterToken.position.y).toBe(0);
        // X/Z still ride the cell math — only the base height splits by zone.
        expect(deckToken.position.x).toBe(24 * CELL_SIZE + CELL_SIZE / 2 - scene.half);
        expect(waterToken.position.z).toBe(2 * CELL_SIZE + CELL_SIZE / 2 - scene.half);
    });
});
