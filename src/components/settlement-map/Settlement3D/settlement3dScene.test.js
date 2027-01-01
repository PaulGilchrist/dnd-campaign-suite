// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:18:51
/* global HTMLCanvasElement */
// Lane: the settlement 3D scene (settlement-maps Phase 5) — twin of
// hex3dScene.census.test.js. REAL three.js, headless (no WebGLRenderer):
// buildMap runs its FULL structural pipeline (ground, grid, road ribbons,
// building placements) with only the GLB model loader overridden per
// instance (jsdom cannot fetch/stream the settlement art). Pins:
//   • the pure laws — buildingRotationY (the glTF/export orientation law),
//     ribbonVertexXZ (the road ribbon math), itemAvatarUrl (the 2D art
//     precedence mirror);
//   • the hidden-building law on BOTH faces (players cull; GM dims the row
//     WITH its label — ruling 13, 2026-12-16: the name is signage, the row's
//     existence is the secret);
//   • the road junction laws carried into 3D — merge order becomes the Y
//     lift, so a merger's ribbon always sits UNDER its target's;
//   • the token patch lane — counts change without touching the town, and
//     the stack fan mirrors the 2D buildTokenStackOffsets entries.
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    Settlement3DScene,
    buildingRotationY,
    ribbonVertexXZ,
    itemAvatarUrl,
    skyGradientStops,
} from './settlement3dScene.js';
import { skyGradientStops as hexSkyGradientStops } from '../../hex-map/HexMap3D/hex3dScene.js';
import { buildTokenStackOffsets } from '../../../services/maps/tokenStackOffsets.js';
import { SETTLEMENT_CELL_SIZE, getBuildingTypeDef } from '../../../config/settlementConfig.js';
import { HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';

// A scene that has "finished init" without any WebGL (the hex census idiom).
const headlessScene = () => {
    const scene = new Settlement3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = { dispose: vi.fn() }; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    for (const lane of ['mapGroup', 'tokenGroup']) {
        scene[lane] = new THREE.Group();
        scene.scene.add(scene[lane]);
    }
    scene.camera = { near: 1, far: 1, position: { set: vi.fn() }, updateProjectionMatrix: vi.fn() };
    scene.controls = { target: { set: vi.fn() }, update: vi.fn() };
    scene._sun = { shadow: { camera: { updateProjectionMatrix: vi.fn() } } };
    return scene;
};

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    measureText: () => ({ width: 100 }), strokeText: vi.fn(), fillText: vi.fn(),
};

const BUILDINGS = [
    { id: 'b1', type: 'inn', name: 'The Gilded Lion', x: 10, y: 10, w: 4, h: 3, rotation: 0, visible: true },
    { id: 'b2', type: 'market_square', name: 'Market Square', x: 2, y: 2, w: 6, h: 6, rotation: 0, visible: true },
    { id: 'b3', type: 'thieves_hideout', name: 'Hidden Cellar', x: 16, y: 16, w: 2, h: 2, rotation: 90, visible: false },
];

const ROADS = [
    { id: 'r-main', cells: ['5,18', '10,18'], width: 2, surface: 'cobble' },
    { id: 'r-stub', cells: ['7,15', '7,18'], width: 1, surface: 'dirt' }, // tip lands ON the main road
];

const DOC = {
    gridSize: 20,
    roads: ROADS,
    buildings: BUILDINGS,
    players: [
        { id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 3 },
        { id: 'p2', name: 'FeyRanger', gridX: 3, gridY: 3 },
    ],
    placedItems: [
        { id: 'i1', type: 'npc', name: 'Gatekeeper', gridX: 4, gridY: 4, visible: true },
        { id: 'i2', type: 'monster', name: 'Wolf', gridX: 5, gridY: 5, visible: false },
        { id: 'i3', type: 'door', name: 'Not a creature', gridX: 6, gridY: 6 },
    ],
};

// A GLB-template stand-in: a 4×1.2×3 box (the inn's footprint envelope).
const templateBox = () => {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(4, 1.2, 3),
        new THREE.MeshStandardMaterial({ color: 0xa8552e }));
    mesh.position.y = 0.6;
    g.add(mesh);
    return g;
};

const censusOf = (scene, kind, predicate = () => true) => {
    const out = [];
    const visit = (obj) => {
        if (obj.userData?.census?.kind === kind && predicate(obj)) out.push(obj);
        for (const child of obj.children) visit(child);
    };
    scene.mapGroup.children.forEach(visit);
    scene.tokenGroup.children.forEach(visit);
    return out;
};

// Count the sprite labels currently visible across both lanes.
const visibleLabelCount = (scene) => {
    let n = 0;
    const visit = (o) => {
        // P1-07: only LABEL sprites count — token monogram fallback faces are
        // sprites too, but they are token identity, not labels, and must NOT
        // flip with the Labels toggle.
        if (o.isSprite && o.visible && o.userData.isTokenLabel) n += 1;
        for (const c of o.children) visit(c);
    };
    scene.mapGroup.children.forEach(visit);
    scene.tokenGroup.children.forEach(visit);
    return n;
};

describe('settlement3dScene pure laws', () => {
    it('buildingRotationY: the glTF/export orientation law (0° = door south)', () => {
        expect(buildingRotationY(0)).toBeCloseTo(Math.PI, 10);
        expect(buildingRotationY(90)).toBeCloseTo(Math.PI / 2, 10);
        expect(buildingRotationY(180)).toBeCloseTo(0, 10);
        expect(buildingRotationY(270)).toBeCloseTo(-Math.PI / 2, 10);
        expect(buildingRotationY(3.97)).toBeCloseTo(Math.PI - (3.97 * Math.PI) / 180, 10);
    });

    it('ribbonVertexXZ: a straight east road fans ±halfWidth along z', () => {
        const flat = ribbonVertexXZ([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], 0.5);
        expect(flat).toHaveLength(12); // 3 samples × 2 vertices × (x,z)
        // Interior sample tangent (1,0) → normal (0,1): left vertex z +0.5.
        expect(flat[4]).toBeCloseTo(1, 10); // x of sample 2
        expect(flat[5]).toBeCloseTo(0.5, 10);
        expect(flat[6]).toBeCloseTo(1, 10);
        expect(flat[7]).toBeCloseTo(-0.5, 10);
    });

    it('itemAvatarUrl: imagePath wins, else the bestiary cache, else null (the 2D mirror)', () => {
        expect(itemAvatarUrl({ name: 'G', imagePath: 'npcs/g.png' }, 'camp', { G: 'cache.png' }))
            .toBe('campaigns/camp/npcs/g.png');
        expect(itemAvatarUrl({ name: 'G' }, 'camp', { G: 'cache.png' })).toBe('cache.png');
        expect(itemAvatarUrl({ name: 'G' }, 'camp', {})).toBeNull();
        expect(itemAvatarUrl({ name: 'G' }, 'camp', null)).toBeNull();
    });
});

describe('Settlement3DScene.buildMap (headless)', () => {
    let ctxSpy;

    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    const builtScene = async (overrides = {}, isLocalhost = true) => {
        const scene = headlessScene();
        scene._loadBuildingModel = overrides.loadModel || (async () => templateBox());
        const filled = await scene.buildMap({ ...DOC, isLocalhost });
        expect(filled).toBe(true);
        return scene;
    };

    it('grounds, ribbons and places every building (GM census)', async () => {
        const scene = await builtScene();
        const census = scene.getCensus();
        expect(census.buildings).toBe(3);
        expect(census.roads).toBe(2);
        // The ground rides its own census kind — getCensus counts only the
        // five census keys, so the ground is checked straight off the graph.
        expect(censusOf(scene, 'ground')).toHaveLength(1);
    });

    it('places a building at its footprint center with the orientation law, labeled above the roof', async () => {
        const scene = await builtScene();
        const lion = censusOf(scene, 'buildings', (o) => o.position.x === 12)[0]; // inn x 10 + w/2 2
        expect(lion).toBeTruthy();
        expect(lion.position.z).toBeCloseTo(11.5, 10); // y 10 + h/2 1.5
        expect(lion.rotation.y).toBeCloseTo(Math.PI, 10); // rotation 0 → π
        const label = lion.children.find((o) => o.isSprite);
        expect(label).toBeTruthy();
        // Template roof 1.2 + 0.5 — float32-rounded through Box3, so the pin
        // is at 1e-5 (the geometry stores positions as float32).
        expect(label.position.y).toBeCloseTo(1.7, 5);
    });

    it('the hidden law — GM: dimmed row WITH its label (ruling 13); visitor: row never added', async () => {
        const gm = await builtScene({}, true);
        const gmCellar = censusOf(gm, 'buildings').find((o) => Math.abs(o.position.x - 17) < 0.01);
        expect(gmCellar).toBeTruthy();
        let opacity = null;
        let labels = 0;
        gmCellar.traverse((o) => {
            if (o.isMesh && o.material) opacity = o.material.opacity;
            if (o.isSprite) labels += 1;
        });
        expect(opacity).toBe(HIDDEN_MARKER_OPACITY);
        // Ruling 13: the row's EXISTENCE is the secret, not the name — the GM
        // sees the dimmed cellar labeled, mirroring the 2D building law.
        expect(labels).toBe(1);

        const visitor = await builtScene({}, false);
        const visitorCensus = visitor.getCensus();
        expect(visitorCensus.buildings).toBe(2);
    });

    it('GLB load failure → honest footprint placeholder in the type roof tint', async () => {
        const scene = await builtScene({ loadModel: async () => null });
        const shop = censusOf(scene, 'buildings', (o) => o.position.x === 5)[0]; // market_square 2+6/2
        expect(shop).toBeTruthy();
        const box = [];
        shop.traverse((o) => { if (o.isMesh) box.push(o); });
        expect(box.length).toBeGreaterThanOrEqual(1);
        expect(box[0].geometry.type).toBe('BoxGeometry');
        // The placeholder is tinted with the type's roof color — the failure
        // stays honest, never a default-gray box.
        expect(box[0].material.color.getHex())
            .toBe(new THREE.Color(getBuildingTypeDef('market_square').roof).getHex());
    });

    it('road ribbons ride the paint-order lift: the merger stub sits UNDER the main road, above the ground', async () => {
        const scene = await builtScene();
        const yOf = (roadId) => {
            const mesh = censusOf(scene, 'roads', (o) => o.userData.census.roadId === roadId)[0];
            expect(mesh).toBeTruthy();
            return mesh.geometry.attributes.position.getY(0);
        };
        // Merge order puts mergers first, so the stub's ribbon lifts less
        // than the main road's — the through road's surface always covers
        // the junction (no z-fight, no cap-crossing).
        expect(yOf('r-stub')).toBeLessThan(yOf('r-main'));
        // The base lift (ROAD_Y_BASE 0.02) seats every ribbon above ground.
        expect(yOf('r-main')).toBeGreaterThan(0.01);
    });
});

describe('Settlement3DScene.updateTokens (patch lane)', () => {
    let ctxSpy;

    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    const townWithTokens = async (isLocalhost = true) => {
        const scene = headlessScene();
        scene._loadBuildingModel = async () => templateBox();
        await scene.buildMap({ ...DOC, isLocalhost });
        scene.updateTokens({
            players: DOC.players,
            placedItems: DOC.placedItems,
            tokenOffsets: buildTokenStackOffsets({ mapData: DOC, placedItems: DOC.placedItems }),
            playerAvatars: null,
            npcImages: null,
            campaignName: 'test-campaign',
            isLocalhost,
        });
        return scene;
    };

    it('counts players and creature tokens; the door row never counts', async () => {
        const scene = await townWithTokens(true);
        const census = scene.getCensus();
        expect(census.players).toBe(2);
        expect(census.npcs).toBe(1);
        expect(census.monsters).toBe(1);
        expect(census.buildings).toBe(3); // the patch lane never touched the town
    });

    it('the hidden law on tokens: visitors cull, the GM sees the dimmed row', async () => {
        const gm = await townWithTokens(true);
        const wolf = censusOf(gm, 'monsters')[0];
        expect(wolf).toBeTruthy();
        let dimmed = false;
        wolf.traverse((o) => {
            if (o.isMesh && o.material?.transparent && o.material.opacity === HIDDEN_MARKER_OPACITY) dimmed = true;
        });
        expect(dimmed).toBe(true);

        const visitor = await townWithTokens(false);
        expect(visitor.getCensus().monsters).toBe(0);
    });

    it('the stack fan mirrors the 2D offsets in world units', async () => {
        const offsets = buildTokenStackOffsets({ mapData: DOC, placedItems: DOC.placedItems });
        const scene = await townWithTokens(true);
        const tokens = censusOf(scene, 'players');
        expect(tokens).toHaveLength(2);
        const [a, b] = tokens.map((t) => t.position);
        const worldDelta = Math.hypot(a.x - b.x, a.z - b.z);
        // The mirror law: the 2D fan's pixel {dx,dy} converts by ÷CELL — the
        // world delta equals the widest fan entry in world units, exactly.
        const widestPx = Math.max(...[...offsets.players.values()].map((e) => Math.hypot(e.dx, e.dy)));
        expect(worldDelta).toBeCloseTo(widestPx / SETTLEMENT_CELL_SIZE, 10);
        expect(worldDelta).toBeGreaterThan(0); // same-cell stack fans, never coincident
    });

    it('a second patch replaces the tokens without rebuilding the town', async () => {
        const scene = await townWithTokens(true);
        const buildingsBefore = scene.getCensus().buildings;
        scene.updateTokens({
            players: [DOC.players[0]],
            placedItems: [],
            tokenOffsets: { players: new Map(), items: new Map() },
            playerAvatars: null,
            npcImages: null,
            campaignName: 'test-campaign',
            isLocalhost: true,
        });
        const census = scene.getCensus();
        expect(census.players).toBe(1);
        expect(census.npcs + census.monsters).toBe(0);
        expect(census.buildings).toBe(buildingsBefore);
    });

    it('setToggles flips every label without a rebuild', async () => {
        const scene = await townWithTokens(true);
        // 3 building labels (the GM keeps the hidden cellar's) + 4 token
        // labels (2 players, 1 npc, 1 monster) — every label in the town.
        expect(visibleLabelCount(scene)).toBe(7);
        scene.setToggles({ showLabels: false });
        expect(visibleLabelCount(scene)).toBe(0);
        scene.setToggles({ showLabels: true });
        expect(visibleLabelCount(scene)).toBe(7);
    });

    it('dispose clears the lanes and is idempotent', async () => {
        const scene = await townWithTokens(true);
        scene.dispose();
        expect(scene.mapGroup.children.length).toBe(0);
        expect(scene.tokenGroup.children.length).toBe(0);
        scene.dispose(); // idempotent — no throw
    });
});

// Sky mood palette (backlog 2026-12-31 sky-mood lane): the settlement
// diorama's warm hearth-gold identity, pinned at the pure seam
// _makeSkyTexture paints from — plus the cross-surface divergence pin that
// makes the two 3D skies distinct identities (owner ruling 2027-01-01).
describe('sky mood palette (settlement identity)', () => {
    it('pins the gradient stops: the 2-stop zenith→horizon sky face', () => {
        const stops = skyGradientStops();
        expect(stops.map((s) => s.offset)).toEqual([0, 1]);
        expect(stops[0].color).not.toBe(stops[1].color);
    });

    it('is deterministic across calls (the texture build never drifts)', () => {
        expect(skyGradientStops()).toEqual(skyGradientStops());
    });

    it('carries the warm hearth-gold identity and diverges from the hex wilds sky', () => {
        const rgb = (hex) => [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
        const settlementHorizon = skyGradientStops()[1].color;
        const hexHorizon = hexSkyGradientStops()[1].color;
        const [sr, , sb] = rgb(settlementHorizon);
        const [hr, , hb] = rgb(hexHorizon);
        expect(sr).toBeGreaterThan(sb); // warm: red over blue (hearth gold)
        expect(hb).toBeGreaterThan(hr); // cool: blue over red (highland mist)
        expect(settlementHorizon).not.toBe(hexHorizon);
    });
});