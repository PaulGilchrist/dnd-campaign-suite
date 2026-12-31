// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:12:44
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Map3D from './Map3D.jsx';

// Dev-only automation handle lane (backlog 2026-11-10 HD): Map3D.jsx exposes
// globalThis.__map3d whose `census` getter delegates to Map3DScene.getCensus
// ON READ (live scene, never a mount snapshot), gated behind import.meta.env.DEV
// so production builds attach nothing. Run BF 2026-12-06 sharpened the gate:
// the handle mounts only after the FIRST buildMap resolves `true` (a fully
// populated scene), so a naive read while the async build is still in flight
// is an honest `undefined`, never a populated-looking all-zero census. Scene
// is mocked with a getCensus stub — census CONTENT is owned by
// ./map3dScene.census.test.js; this file owns the handle's
// attach-after-build/read/detach lifecycle, the falsy/rejected-build branches,
// and the DEV guard branch. three.js is never loaded here.

const getCensusMock = vi.fn();
const buildMapMock = vi.fn();
let initDeferred;
let buildDeferred;

vi.mock('./map3dScene.js', () => ({
    Map3DScene: class {
        init() {
            return initDeferred.promise;
        }
        buildMap(data) {
            buildMapMock(data);
            return buildDeferred.promise;
        }
        setToggles() {}
        updateSpellOverlays() {}
        setGridIntensity() {}
        setCoordsMode() {}
        setRuler() {}
        updateTokens() {}
        selectToken() {}
        clearSelection() {}
        setPickHandlers() {}
        setOverlayPreview() {}
        topDown() {}
        dispose() {}
        getCensus() {
            return getCensusMock();
        }
    },
}));

const map3dProps = (overrides = {}) => ({
    campaignName: 'test-campaign',
    mapData: { displayName: 'Census Map', gridSize: 10, walls: new Set(), players: [], bgFill: '#1a1a1a' },
    placedItems: [],
    characters: [],
    isLocalhost: true,
    fog: new Set(),
    npcImages: {},
    overlays: [],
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
    const view = render(<Map3D {...map3dProps()} />);
    await act(async () => {
        initDeferred.resolve();
    });
    await act(async () => {
        buildDeferred.resolve(true);
    });
    return view;
};

describe('Map3D dev census handle (globalThis.__map3d)', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        delete globalThis.__map3d;
    });

    beforeEach(() => {
        vi.clearAllMocks();
        initDeferred = deferred();
        buildDeferred = deferred();
    });

    it('waits for the FIRST build: init-only reads are an honest undefined, attach follows build success', async () => {
        render(<Map3D {...map3dProps()} />);
        expect(globalThis.__map3d).toBeUndefined(); // init still pending

        await act(async () => {
            initDeferred.resolve();
        });
        // init resolved and the first buildMap is IN FLIGHT (the run BF defect
        // window): the handle must not exist yet, so no census can masquerade
        // as an empty board.
        expect(buildMapMock).toHaveBeenCalledTimes(1);
        expect(globalThis.__map3d).toBeUndefined();

        await act(async () => {
            buildDeferred.resolve(true);
        });
        expect(globalThis.__map3d).toBeTruthy();
        getCensusMock.mockReturnValue({ players: 2, items: { barrel: 2 } });
        expect(globalThis.__map3d.census).toEqual({ players: 2, items: { barrel: 2 } });
        expect(getCensusMock).toHaveBeenCalledTimes(1);
    });

    // Consolidated pair (superseded false vs rejected build) — the reject-log
    // face STAYS here: no indoor sibling owns it (Map3D.test.jsx's buildMap
    // mock always resolves true; its error test covers only INIT rejection).
    it.each([
        { face: 'resolves false (superseded)', settle: (d) => d.resolve(false), logs: false },
        { face: 'rejects', settle: (d) => d.reject(new Error('WebGL boom')), logs: true },
    ])('a build that $face never attaches the handle', async ({ settle, logs }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<Map3D {...map3dProps()} />);
        await act(async () => {
            initDeferred.resolve();
        });
        await act(async () => {
            settle(buildDeferred);
        });
        expect(globalThis.__map3d).toBeUndefined();
        if (logs) {
            // Honest failure: the error is logged with the component prefix,
            // never swallowed into a silent success.
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[Map3D]'), expect.any(Error));
        } else {
            // Supersession is a normal quiet path — a false build must NOT cry error.
            expect(errSpy).not.toHaveBeenCalled();
        }
    });

    it('is LIVE: reads after a scene-side change return fresh counts with no remount', async () => {
        await mountBuilt();
        getCensusMock.mockReturnValue({ overlays: 0 });
        expect(globalThis.__map3d.census.overlays).toBe(0);
        // Server-side overlay add adopted by the mounted scene (SSE patch
        // lane): the next read reflects it — no rerender, no remount.
        getCensusMock.mockReturnValue({ overlays: 1 });
        expect(globalThis.__map3d.census.overlays).toBe(1);
        expect(getCensusMock).toHaveBeenCalledTimes(2);
    });

    it('detaches the handle on unmount (no stale scene left reachable)', async () => {
        const { unmount } = await mountBuilt();
        expect(globalThis.__map3d).toBeTruthy();
        unmount();
        expect(globalThis.__map3d).toBeUndefined();
    });

    it('production builds (DEV=false) never expose the handle', async () => {
        vi.stubEnv('DEV', false); // pins the import.meta.env.DEV guard branch
        expect(import.meta.env.DEV).toBe(false);
        await mountBuilt();
        expect(globalThis.__map3d).toBeUndefined();
    });
});
