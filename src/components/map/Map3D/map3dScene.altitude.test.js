// Lane: Phase 6 flight — the 3D token LIFT (plan phase6-flight-altitude.md,
// Stage 5). Real three.js objects on a headless scene (the census-test
// posture): the token SPLITS in two — the FLOOR lane (ring + Phase-1 cell
// footprint) stays on the group at the cell, and the BODY lane (base puck +
// monogram + label, plus the arriving avatar) rides a bodyGroup that
// _applyTokenAltitude lifts by ftToUnits(altitudeFt). Pins: the group NEVER
// leaves the cell (the anchor law — orbit reads the footprint, not the body);
// the amber drop-line exists ONLY while airborne (census 'altitudeDropLine',
// the honest absence face at 0); landing removes it; junk altitude reads the
// ground band; and altitude changes ride the PATCH lane (updateTokens re-call)
// with no rebuild — the stepper's whole contract. Sibling lanes (no overlap):
// map3dScene.census.test.js owns the census shape; map3dScene.npc-art.test.js
// owns avatar precedence; Map3D.test.jsx owns the component wiring.
/* global HTMLCanvasElement */
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Map3DScene } from './map3dScene.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';
import { ftToUnits } from './map3dSpellOverlays.js';

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    strokeText: vi.fn(), fillText: vi.fn(),
    measureText: (t) => ({ width: t.length * 40 }),
};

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

const seed = (scene, players) => scene.updateTokens({
    players, playerAvatars: null, fog: new Set(), isLocalhost: true,
});

const tokenGroup = (scene, id) => scene._tokenGroups.get(id);
const bodyOf = (token) => token.children.find((c) => c.userData.isTokenBody);
const dropLineOf = (token) => token.children.find((c) => c.userData.census?.kind === 'altitudeDropLine');
const footprintOf = (token) => token.children.find((c) => c.userData.census?.kind === 'tokenFootprint');
const cellX = (scene, gx) => gx * CELL_SIZE + CELL_SIZE / 2 - scene.half;
const cellZ = (scene, gy) => gy * CELL_SIZE + CELL_SIZE / 2 - scene.half;

describe('Map3DScene token altitude (Phase 6 flight Stage 5)', () => {
    let ctxSpy;

    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    it('a grounded token is byte-identical to the pre-Phase-6 read: body at y 0, no drop-line', () => {
        const scene = builtScene();
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3 }]);
        const token = tokenGroup(scene, 'p1');
        expect(token.position.x).toBeCloseTo(cellX(scene, 2), 6);
        expect(token.position.z).toBeCloseTo(cellZ(scene, 3), 6);
        expect(token.position.y).toBe(0);
        expect(bodyOf(token).position.y).toBe(0);
        expect(dropLineOf(token)).toBeUndefined();
        // The Phase-1 cell anchor stays a DIRECT child on the floor lane.
        expect(footprintOf(token).position.y).toBe(0.6);
    });

    it('an airborne token LIFTS its body off the cell and grows the amber drop-line', () => {
        const scene = builtScene();
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3, altitudeFt: 20 }]);
        const token = tokenGroup(scene, 'p1');
        // The GROUP never leaves the cell — the anchor law (orbit reads the
        // footprint, not the body).
        expect(token.position.y).toBe(0);
        expect(token.position.x).toBeCloseTo(cellX(scene, 2), 6);
        expect(token.position.z).toBeCloseTo(cellZ(scene, 3), 6);
        // The body lifts by the SAME conversion the overlay lane uses.
        expect(bodyOf(token).position.y).toBe(ftToUnits(20));
        expect(ftToUnits(20)).toBeCloseTo(160, 6); // sanity: 20 ft = 4 cells × 40
        // The drop-line spans footprint top → body base.
        const drop = dropLineOf(token);
        expect(drop).toBeTruthy();
        expect(drop.position.y).toBe(0.6);
        expect(drop.scale.y).toBeCloseTo(ftToUnits(20) - 0.6, 6);
        // The footprint stays ON the floor cell.
        expect(footprintOf(token).position.y).toBe(0.6);
    });

    it('the census counts drop-lines ONLY for airborne tokens (grounded board = honest 0)', () => {
        const scene = builtScene();
        seed(scene, [
            { id: 'p1', name: 'Aria', gridX: 1, gridY: 1 },
            { id: 'p2', name: 'Bram', gridX: 1, gridY: 2, altitudeFt: 10 },
            { id: 'p3', name: 'Coral', gridX: 1, gridY: 3, altitudeFt: 35 },
        ]);
        const census = scene.getCensus();
        expect(census.altitudeDropLine).toBe(2);
        expect(census.players).toBe(3);
        // Grounded-only board: the bucket seeds at 0, never NaN.
        const grounded = builtScene();
        seed(grounded, [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }]);
        expect(grounded.getCensus().altitudeDropLine).toBe(0);
        expect(typeof grounded.getCensus().altitudeDropLine).toBe('number');
    });

    it('landing REMOVES the drop-line and settles the body (the patch lane re-reads every tick)', () => {
        const scene = builtScene();
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3, altitudeFt: 20 }]);
        const token = tokenGroup(scene, 'p1');
        expect(dropLineOf(token)).toBeTruthy();
        // The stepper wrote altitudeFt 0 — the next patch tick lands the token.
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3, altitudeFt: 0 }]);
        expect(bodyOf(token).position.y).toBe(0);
        expect(dropLineOf(token)).toBeUndefined();
        expect(scene.getCensus().altitudeDropLine).toBe(0);
    });

    it('junk altitudeFt reads the ground band — never a fabricated height (getAltitudeFt is the one reader)', () => {
        const scene = builtScene();
        seed(scene, [
            { id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: '20' },
            { id: 'p2', name: 'Bram', gridX: 1, gridY: 2, altitudeFt: -10 },
        ]);
        for (const id of ['p1', 'p2']) {
            const token = tokenGroup(scene, id);
            expect(bodyOf(token).position.y).toBe(0);
            expect(dropLineOf(token)).toBeUndefined();
        }
    });

    it('altitude + cell changes ride the PATCH lane: the group moves, the lift persists (no rebuild)', () => {
        const scene = builtScene();
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3, altitudeFt: 20 }]);
        const token = tokenGroup(scene, 'p1');
        // A committed move to a new cell keeps the SAME group and its lift.
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 5, gridY: 6, altitudeFt: 20 }]);
        expect(scene._tokenGroups.get('p1')).toBe(token); // patched in place, never rebuilt
        expect(token.position.x).toBeCloseTo(cellX(scene, 5), 6);
        expect(token.position.z).toBeCloseTo(cellZ(scene, 6), 6);
        expect(bodyOf(token).position.y).toBe(ftToUnits(20));
        // A stepper step up (+5 ft) grows the SAME drop-line in place.
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 5, gridY: 6, altitudeFt: 25 }]);
        expect(dropLineOf(token)).toBeTruthy();
        expect(dropLineOf(token).scale.y).toBeCloseTo(ftToUnits(25) - 0.6, 6);
    });

    it('a removed token disposes with the group (drop-line included — no orphan lane)', () => {
        const scene = builtScene();
        seed(scene, [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: 20 }]);
        const token = tokenGroup(scene, 'p1');
        const disposeSpy = vi.spyOn(scene, '_disposeObject');
        seed(scene, []);
        expect(scene._tokenGroups.has('p1')).toBe(false);
        // The WHOLE group (ring, footprint, lifted body, drop-line) leaves the
        // graph through the ONE dispose call — the census re-read sees no
        // altitudeDropLine because the subtree is gone with it.
        expect(scene.mapGroup.children.includes(token)).toBe(false);
        expect(disposeSpy).toHaveBeenCalledWith(token);
        expect(scene.getCensus().altitudeDropLine).toBe(0);
        disposeSpy.mockRestore();
    });

    // bug-map3d-airborne-token-body-pick-parallax: the screen-space body pick
    // was gated to ship decks (tokenBaseY > 0), but Phase-6 altitude lifts
    // player bodies on ANY board — on a grounded board a click on a flyer's
    // visible body fell through to the floor plane and resolved (parallax) to
    // the cell BEHIND it: dead click with no selection, silent MOVE COMMIT to
    // that phantom cell with one (disk-proven live 2027-01-01). Pins: a LIFTED
    // body competes with the cell pick on a grounded board, at its LIFTED
    // anchor (group + body lift + 46 × span — the avatar/monogram centre); a
    // GROUNDED body keeps the exact cell pick (null — the pre-fix invariant
    // for grounded bodies). Rig pattern copied from the ship-deck pick suite
    // (real camera + fake renderer rect → self-consistent projection).
    describe('grounded-board body pick for lifted bodies', () => {
        const rect = { left: 0, top: 0, width: 1000, height: 1000 };
        const cameraScene = () => {
            const scene = builtScene();
            scene.renderer = { domElement: { getBoundingClientRect: () => rect } };
            scene.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10000);
            scene.camera.position.set(0, 900, 900);
            scene.camera.lookAt(0, 0, 0);
            scene.camera.updateMatrixWorld(true);
            return scene;
        };
        // The avatar/monogram centre in LOCAL group space — the anchor the
        // pick lane must project: the body lift rides it (the group itself
        // never leaves the cell, so the lift lives on the bodyGroup child).
        const anchorLocalY = (token) => {
            const body = token.children.find((c) => c.userData.isTokenBody);
            return (body ? body.position.y : 0) + 46 * (token.userData.spanCells || 1);
        };
        const clientOf = (scene, token, extraY = 0) => {
            const v = token.position.clone();
            v.y += anchorLocalY(token) + extraY;
            v.project(scene.camera);
            return { clientX: ((v.x + 1) / 2) * rect.width, clientY: ((1 - v.y) / 2) * rect.height };
        };

        it('a LIFTED body on a grounded board is picked at its lifted anchor (the gate was ship-deck-only)', () => {
            const scene = cameraScene();
            seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3, altitudeFt: 20 }]);
            const token = tokenGroup(scene, 'p1');
            expect(token.position.y).toBe(0); // the group stays on the cell
            expect(bodyOf(token).position.y).toBe(ftToUnits(20)); // the body floats
            const pick = scene._tokenCellAtEvent(clientOf(scene, token));
            expect(pick).toEqual({ cell: { gridX: 2, gridY: 3 }, kind: 'player', id: 'p1' });
        });

        it('the anchor carries the LIFT: the unlifted anchor position misses at 20 ft', () => {
            const scene = cameraScene();
            seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3, altitudeFt: 20 }]);
            const token = tokenGroup(scene, 'p1');
            // -anchorLocalY strips the body lift → the PRE-FIX anchor (group +
            // 46 × span only), which sits ftToUnits(20) = 160 world units below
            // the visible body — far outside the 0.045 NDC best-hit radius.
            const at = clientOf(scene, token, -anchorLocalY(token));
            expect(scene._tokenCellAtEvent(at)).toBeNull();
        });

        it('a GROUNDED body on a grounded board keeps the exact cell pick (null)', () => {
            const scene = cameraScene();
            seed(scene, [{ id: 'p1', name: 'Aria', gridX: 2, gridY: 3 }]);
            const token = tokenGroup(scene, 'p1');
            expect(scene._tokenCellAtEvent(clientOf(scene, token))).toBeNull();
        });

        it('on a mixed board ONLY the lifted body competes (grounded neighbours stay cell-picked)', () => {
            const scene = cameraScene();
            seed(scene, [
                { id: 'fly', name: 'Flyer', gridX: 2, gridY: 3, altitudeFt: 20 },
                { id: 'walk', name: 'Walker', gridX: 6, gridY: 7 },
            ]);
            const fly = tokenGroup(scene, 'fly');
            const walk = tokenGroup(scene, 'walk');
            expect(scene._tokenCellAtEvent(clientOf(scene, fly)))
                .toEqual({ cell: { gridX: 2, gridY: 3 }, kind: 'player', id: 'fly' });
            expect(scene._tokenCellAtEvent(clientOf(scene, walk))).toBeNull();
        });
    });
});