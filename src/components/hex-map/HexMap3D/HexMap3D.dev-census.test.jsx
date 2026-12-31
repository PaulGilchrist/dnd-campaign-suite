// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:10:57
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HexMap3D from './HexMap3D.jsx';

// Dev-only automation handle lane for the OUTDOOR twin (backlog 2026-11-10 HD):
// HexMap3D.jsx exposes globalThis.__hexmap3d whose `census` getter delegates
// to Hex3DScene.getCensus ON READ (live scene, never a mount snapshot), gated
// behind import.meta.env.DEV. Run BF 2026-12-06 sharpened the gate: the handle
// mounts only after the FIRST buildMap resolves `true` (a fully populated
// scene), so a naive read while the async POI loads are still in flight is an
// honest `undefined`, never a populated-looking all-zero census. Mirrors
// ./Map3D/Map3D.dev-census.test.jsx; scene is mocked with a getCensus stub —
// census CONTENT is owned by ./hex3dScene.census.test.js. three.js is never
// loaded here.

const getCensusMock = vi.fn();
const buildMapMock = vi.fn();
let initDeferred;
let buildDeferred;

vi.mock('./hex3dScene.js', () => ({
    Hex3DScene: class {
        init() {
            return initDeferred.promise;
        }
        buildMap(data) {
            buildMapMock(data);
            return buildDeferred.promise;
        }
        setToggles() {}
        updateParty() {}
        updateTravelPath() {}
        setWeather() {}
        // Phase-1 readability lanes (plan 3d-gameplay.md) — the component's
        // patch effects dispatch these once ready; census CONTENT is owned by
        // ./hex3dScene.census.test.js, so no-ops here.
        setHexOutline() {}
        setRuler() {}
        setStepCosts() {}
        setPickHandlers() {}
        topDown() {}
        dispose() {}
        getCensus() {
            return getCensusMock();
        }
    },
}));

const hex3dProps = (overrides = {}) => ({
    displayName: 'Census Reach',
    hexCols: 8,
    hexRows: 6,
    terrain: {},
    rivers: [],
    roads: [],
    pois: [],
    partyPosition: null,
    travelPath: [],
    travelPathIndex: 0,
    weather: null,
    isLocalhost: true,
    onExit: vi.fn(),
    ...overrides,
});

const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
};

// Mount, settle init, then settle the first build as SUCCESS (fills:true).
const mountBuilt = async () => {
    const view = render(<HexMap3D {...hex3dProps()} />);
    await act(async () => {
        initDeferred.resolve();
    });
    await act(async () => {
        buildDeferred.resolve(true);
    });
    return view;
};

describe('HexMap3D dev census handle (globalThis.__hexmap3d)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initDeferred = deferred();
        buildDeferred = deferred();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        delete globalThis.__hexmap3d;
    });

    it('waits for the FIRST build: init-only reads are an honest undefined, attach follows build success', async () => {
        render(<HexMap3D {...hex3dProps()} />);
        expect(globalThis.__hexmap3d).toBeUndefined(); // init still pending

        await act(async () => {
            initDeferred.resolve();
        });
        // init resolved and the first buildMap is IN FLIGHT (the run BF defect
        // window): the handle must not exist yet, so no census can masquerade
        // as an empty board.
        expect(buildMapMock).toHaveBeenCalledTimes(1);
        expect(globalThis.__hexmap3d).toBeUndefined();

        await act(async () => {
            buildDeferred.resolve(true);
        });
        expect(globalThis.__hexmap3d).toBeTruthy();
        getCensusMock.mockReturnValue({ hexes: 48, pois: { tower: 1 } });
        expect(globalThis.__hexmap3d.census).toEqual({ hexes: 48, pois: { tower: 1 } });
        expect(getCensusMock).toHaveBeenCalledTimes(1);
    });

    // A build that does NOT report success must never attach the handle. The
    // honest console.error on rejection is owned by ./HexMap3D.test.jsx
    // ("logs honestly ... when a structural rebuild rejects") — only the
    // handle lane is pinned here; the spy just keeps the expected error quiet.
    it.each([
        ['resolves false (superseded/disposed build)', (d) => d.resolve(false)],
        ['rejects (WebGL failure)', (d) => d.reject(new Error('WebGL boom'))],
    ])('a build that %s never attaches the handle', async (_label, settleBuild) => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<HexMap3D {...hex3dProps()} />);
        await act(async () => {
            initDeferred.resolve();
        });
        await act(async () => {
            settleBuild(buildDeferred);
        });
        expect(globalThis.__hexmap3d).toBeUndefined();
    });

    it('is LIVE: reads after a scene-side change return fresh counts with no remount', async () => {
        await mountBuilt();
        getCensusMock.mockReturnValue({ party: 0 });
        expect(globalThis.__hexmap3d.census.party).toBe(0);
        // Whole-doc partyPosition PUT adopted via the patch lane: the next
        // read reflects it — no rerender, no remount.
        getCensusMock.mockReturnValue({ party: 1 });
        expect(globalThis.__hexmap3d.census.party).toBe(1);
        expect(getCensusMock).toHaveBeenCalledTimes(2);
    });

    it('detaches the handle on unmount (no stale scene left reachable)', async () => {
        const { unmount } = await mountBuilt();
        expect(globalThis.__hexmap3d).toBeTruthy();
        unmount();
        expect(globalThis.__hexmap3d).toBeUndefined();
    });

    it('production builds (DEV=false) never expose the handle', async () => {
        vi.stubEnv('DEV', false); // pins the import.meta.env.DEV guard branch
        expect(import.meta.env.DEV).toBe(false);
        await mountBuilt();
        expect(globalThis.__hexmap3d).toBeUndefined();
    });
});
