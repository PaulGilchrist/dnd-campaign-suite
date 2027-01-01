// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:56:29
/* global HTMLCanvasElement */
// Lane: the dev-only hex census (Hex3DScene.getCensus) — twin of
// ./map3dScene.census.test.js for the outdoor diorama (backlog 2026-11-10 HD).
// REAL three.js, headless (no WebGLRenderer): buildMap runs its FULL structural
// pipeline (relief, decorations, rivers, roads, POIs) with only the GLB model
// loader stubbed (jsdom cannot fetch/stream POI art — primitive placements
// census identically). Pins the live-patch contract: party/weather reads
// change without a rebuild. (The travel-path census lane died with the
// manual-step model — owner ruling 2026-12-27: no path state to draw.)
import * as THREE from 'three';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hex3DScene } from './hex3dScene.js';

// A scene that has "finished init" without any WebGL.
const headlessScene = () => {
    const scene = new Hex3DScene({ clientWidth: 100, clientHeight: 100 });
    scene.THREE = THREE;
    scene.renderer = {}; // init-complete marker for the guards
    scene.scene = new THREE.Scene();
    for (const lane of ['mapGroup', 'partyGroup', 'weatherGroup', 'footprintGroup', 'rulerGroup', 'stepCostGroup']) {
        scene[lane] = new THREE.Group();
        scene.scene.add(scene[lane]);
    }
    scene.camera = { near: 1, far: 1, position: { set: vi.fn() }, updateProjectionMatrix: vi.fn() };
    scene.controls = { target: { set: vi.fn() }, update: vi.fn() };
    scene._sun = { shadow: { camera: { updateProjectionMatrix: vi.fn() } } }; // built in real init()
    return scene;
};

const STRUCTURE = {
    hexCols: 4,
    hexRows: 3, // 12 hexes
    terrain: { '1,1': 'forest', '2,2': 'forest', '3,0': 'mountains' },
    rivers: ['0,0', '1,0', '3,2'], // one 2-hex chain + one isolated pool
    roads: [{ id: 'r1', hexes: ['0,1', '1,1', '2,1'] }],
    pois: [
        { id: 'p1', type: 'tower', col: 0, row: 2, visible: true, label: 'Watchtower' },
        { id: 'p2', type: 'camp', col: 2, row: 0, visible: true, label: 'Camp' },
        { id: 'p3', type: 'void-gate', col: 3, row: 1, visible: true, label: 'Void Gate' },
    ],
    isLocalhost: true,
};

const CANVAS_CTX = {
    font: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
    measureText: () => ({ width: 100 }), strokeText: vi.fn(), fillText: vi.fn(),
    // Fog haze sprite bake (_fogSpriteTexture): radial gradient + fill.
    fillRect: vi.fn(),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
};

describe('Hex3DScene.getCensus (dev handle, backlog 2026-11-10 HD)', () => {
    let ctxSpy;

    beforeEach(() => {
        ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(CANVAS_CTX);
    });

    afterEach(() => {
        ctxSpy.mockRestore();
    });

    const builtScene = async () => {
        const scene = headlessScene();
        scene._loadPoiModel = async () => null; // keep the primitive lane (no GLB fetch)
        await scene.buildMap(STRUCTURE);
        return scene;
    };

    it('censuses the built board: hexes, terrain lanes, river chains/total, roads and per-type POIs', async () => {
        const scene = await builtScene();
        expect(scene.getCensus()).toEqual({
            hexes: 12,
            ground: 1,
            terrain: 1, // one merged relief mesh
            trees: 2, // instanced forest decorations (per-hex instances)
            peaks: 2, // P1-09c: massif + its seeded satellite lobe (ridge, not cone)
            rivers: 2, // one tube + one pool
            riverHexes: 3,
            roads: 1,
            pois: { tower: 1, camp: 1, 'void-gate': 1 }, // counts per placement
            party: 0,
            weather: null,
            // Phase-1 readability lanes (plan 3d-gameplay.md): the hover mesh
            // is built with the board (hidden at rest); the opt-in lattice,
            // party footprint and ruler lane are absent on a plain build.
            hoverHex: 1,
            hexOutline: 0,
            partyFootprint: 0,
            rulerLine: 0,
            rulerPoint: 0,
            rulerLabel: 0,
            // Phase-4 step-cost decision face (R12): absent on a plain build.
            stepCostChip: 0,
            // Fog haze lane (backlog 2026-12-31): no weather → no haze cloud.
            fogHaze: 0,
            // Parity treatment lanes (owner decision 2027-01-01): no weather →
            // no cloud shadow drift, no wind gust streaks, no extreme front.
            cloudDrift: 0,
            windStreaks: 0,
            extremeStreaks: 0,
        });
    });

    // Patch-lane liveness (party; the weather lane lives in the condition test
    // below). The travel-path patch lane died with the manual-step model
    // (owner ruling 2026-12-27) — updateTravelPath/pathGroup/PATH_COLOR are
    // gone from the scene class.
    it('patch ticks are LIVE: party shows through with no rebuild', async () => {
        const scene = await builtScene();
        const buildSpy = vi.spyOn(scene, 'buildMap');

        // Party lane: the disc set/clear reads through as the party flag.
        scene.updateParty({ col: 1, row: 1 });
        expect(scene.getCensus().party).toBe(1);
        scene.updateParty(null);
        expect(scene.getCensus().party).toBe(0);

        expect(buildSpy).not.toHaveBeenCalled();
    });

    // Backlog JT 2026-11-11: the weather bucket must answer the DOC's
    // condition verbatim so "no weather" (null) is distinguishable from
    // "clear weather" ("clear") without a DOM/weather-row probe.
    it('weather stamps the doc condition verbatim; the visual bucket is the honest fallback', async () => {
        const scene = await builtScene();
        const buildSpy = vi.spyOn(scene, 'buildMap');
        const weather = (w) => {
            scene.setWeather(w);
            return scene.getCensus().weather;
        };

        // Condition wins verbatim — even where the particle lane differs
        // (storm's bolt icon buckets as 'rain' visually).
        expect(weather({ condition: 'storm', label: 'Storm', icon: 'bolt' })).toBe('storm');
        // Clear weather has NO visual bucket (sun → null particles) — the
        // condition still reads out instead of the old null.
        expect(weather({ condition: 'clear', label: 'Clear', icon: 'sun' })).toBe('clear');
        // No weather object at all → stays null (the AC: null vs "clear").
        expect(weather(null)).toBeNull();
        // Weather object WITHOUT a condition string → pinned fallback to the
        // pre-existing visual bucket, never a crash…
        expect(weather({ icon: 'cloud-rain' })).toBe('rain');
        // …and with no visual lane either, the honest null.
        expect(weather({ label: 'Mystery' })).toBeNull();
        // Non-string condition: treated as absent, getter never throws.
        expect(weather({ condition: 42, icon: 'snowflake' })).toBe('snow');
        expect(weather({ condition: 42 })).toBeNull();
        // The whole ladder above is patch-only: no weather state ever triggers
        // a rebuild (the file's stated live-patch contract covers both lanes).
        expect(buildSpy).not.toHaveBeenCalled();
    });

    // Fog haze lane (backlog 2026-12-31): the fog bucket's over-board Points
    // cloud is the census face — 1 while weather buckets to fog, 0 for every
    // other sky — built/torn down across transitions on the SAME patch lane
    // (the group clear at the top of setWeather), never a rebuild. The
    // scene.fog distance wash coexists with the cloud; both clear together.
    it('fog builds the haze treatment; every other weather tears it down', async () => {
        const scene = await builtScene();
        const buildSpy = vi.spyOn(scene, 'buildMap');
        const FOG = { condition: 'fog', label: 'Fog', icon: 'smog' };

        scene.setWeather(FOG);
        expect(scene.getCensus().fogHaze).toBe(1);
        expect(scene.weatherGroup.children).toHaveLength(1);
        expect(scene.weatherGroup.children[0].userData.census).toEqual({ kind: 'fogHaze' });
        // The over-board cloud AND the distance wash ride together.
        expect(scene.scene.fog).not.toBeNull();

        // Clear weather: the haze cloud and the wash both go.
        scene.setWeather({ condition: 'clear', label: 'Clear', icon: 'sun' });
        expect(scene.getCensus().fogHaze).toBe(0);
        expect(scene.weatherGroup.children).toHaveLength(0);
        expect(scene.scene.fog).toBeNull();

        // fog → rain: the rain Points REPLACE the haze (untagged, so the fog
        // census reads 0 while the group still carries the rain cloud)…
        scene.setWeather({ condition: 'rain', label: 'Rain', icon: 'cloud-rain' });
        expect(scene.getCensus().fogHaze).toBe(0);
        expect(scene.weatherGroup.children).toHaveLength(1);
        // …and fog → rain → fog rebuilds the haze cloud.
        scene.setWeather(FOG);
        expect(scene.getCensus().fogHaze).toBe(1);

        // No weather at all: empty group, null wash, zero census.
        scene.setWeather(null);
        expect(scene.getCensus().fogHaze).toBe(0);
        expect(scene.weatherGroup.children).toHaveLength(0);
        expect(scene.scene.fog).toBeNull();

        expect(buildSpy).not.toHaveBeenCalled();
    });

    // Parity treatment lanes (owner decision 2027-01-01): cloudy/wind/extreme
    // join fog's build/teardown seam — each treatment's Points cloud IS its
    // census kind (1 while its weather buckets to that kind, 0 for every other
    // sky), built/torn down across transitions on the SAME patch lane (the
    // group clear at the top of setWeather), never a rebuild. The scene.fog
    // wash stays fog-only (the parity lanes add the over-board particles, not
    // the distance wash that is invisible at play zoom); rain/snow Points stay
    // untagged (the pre-parity census law).
    it('cloudy/wind/extreme build their parity treatments; every other weather tears them down', async () => {
        const scene = await builtScene();
        const buildSpy = vi.spyOn(scene, 'buildMap');
        const CLOUDY = { condition: 'cloudy', label: 'Cloudy', icon: 'cloud' };
        const WIND = { condition: 'wind', label: 'High Wind', icon: 'wind' };
        const EXTREME = { condition: 'extreme', label: 'Extreme', icon: 'triangle-exclamation' };

        const treatments = () => {
            const c = scene.getCensus();
            return { fogHaze: c.fogHaze, cloudDrift: c.cloudDrift, windStreaks: c.windStreaks, extremeStreaks: c.extremeStreaks };
        };

        // Each treatment builds ALONE — one tagged Points cloud per sky.
        scene.setWeather(CLOUDY);
        expect(treatments()).toEqual({ fogHaze: 0, cloudDrift: 1, windStreaks: 0, extremeStreaks: 0 });
        expect(scene.weatherGroup.children).toHaveLength(1);
        expect(scene.weatherGroup.children[0].userData.census).toEqual({ kind: 'cloudDrift' });

        scene.setWeather(WIND);
        expect(treatments()).toEqual({ fogHaze: 0, cloudDrift: 0, windStreaks: 1, extremeStreaks: 0 });
        expect(scene.weatherGroup.children).toHaveLength(1);
        expect(scene.weatherGroup.children[0].userData.census).toEqual({ kind: 'windStreaks' });

        scene.setWeather(EXTREME);
        expect(treatments()).toEqual({ fogHaze: 0, cloudDrift: 0, windStreaks: 0, extremeStreaks: 1 });
        expect(scene.weatherGroup.children).toHaveLength(1);
        expect(scene.weatherGroup.children[0].userData.census).toEqual({ kind: 'extremeStreaks' });

        // The wash stays fog-only across every parity sky.
        expect(scene.scene.fog).toBeNull();

        // fog ↔ parity transitions replace the cloud on the same patch lane.
        scene.setWeather({ condition: 'fog', label: 'Fog', icon: 'smog' });
        expect(treatments()).toEqual({ fogHaze: 1, cloudDrift: 0, windStreaks: 0, extremeStreaks: 0 });
        expect(scene.scene.fog).not.toBeNull();

        // Clear weather tears everything down (empty group, null wash).
        scene.setWeather({ condition: 'clear', label: 'Clear', icon: 'sun' });
        expect(treatments()).toEqual({ fogHaze: 0, cloudDrift: 0, windStreaks: 0, extremeStreaks: 0 });
        expect(scene.weatherGroup.children).toHaveLength(0);
        expect(scene.scene.fog).toBeNull();

        // The rain/snow Points stay untagged — a rain sky adds the cloud
        // without touching any parity census kind.
        scene.setWeather({ condition: 'rain', label: 'Rain', icon: 'cloud-rain' });
        expect(treatments()).toEqual({ fogHaze: 0, cloudDrift: 0, windStreaks: 0, extremeStreaks: 0 });
        expect(scene.weatherGroup.children).toHaveLength(1);

        // All of it is patch-only: no weather state ever triggers a rebuild.
        expect(buildSpy).not.toHaveBeenCalled();
    });

    // bug-river-branches-dropped-by-orderHexPath: a branching river builds one
    // tube per corridor segment and riverHexes counts EVERY chain hex — the
    // old post-orderHexPath census undercounted branches (Faerûn read 173 of
    // its 234 unique river hexes). The fork shape here meshes six corridors.
    it('censuses a branching river as one tube per corridor, counting every hex', async () => {
        const scene = headlessScene();
        scene._loadPoiModel = async () => null;
        await scene.buildMap({
            ...STRUCTURE,
            hexCols: 10,
            hexRows: 10,
            rivers: ['3,5', '4,5', '5,5', '6,5', '5,6', '5,7', '5,8'],
        });
        const census = scene.getCensus();
        expect(census.rivers).toBe(6); // six corridor tubes through the forks
        expect(census.riverHexes).toBe(7); // every hex built — none dropped
    });

    it('reads as an honest zero census before any build (no throw)', () => {
        const fresh = new Hex3DScene({ clientWidth: 1, clientHeight: 1 });
        expect(fresh.getCensus()).toEqual({
            hexes: 0, ground: 0, terrain: 0, trees: 0, peaks: 0,
            rivers: 0, riverHexes: 0, roads: 0, pois: {},
            party: 0,
            weather: null,
            hoverHex: 0, hexOutline: 0, partyFootprint: 0,
            rulerLine: 0, rulerPoint: 0, rulerLabel: 0,
            stepCostChip: 0,
            fogHaze: 0,
            cloudDrift: 0, windStreaks: 0, extremeStreaks: 0,
        });
    });
});
