// @maintained-by-ai 2026-12-13
/*
 * useMapLoader — API & persistence lane (post-load public surface).
 *
 * Owns here: every exposed setter updates its paired state slot; each change
 * persists to mapsService.saveMapData as one exact full snapshot envelope;
 * byte-identical churn never re-PUTs (dirty gate, and re-baseline after a
 * settling flush); the mount-write census (unsettled doc -> exactly ONE
 * settling PUT, settled doc -> ZERO PUTs across repeated mounts — backlog
 * 2026-11-12 VX); setTravelStateRef publishes the ref + bumps
 * travelSaveVersion + persists travelState; a loaded trip is CARRIED, never
 * clobbered, by the first unrelated edit; an in-place mapName switch drops
 * cross-map bytes and resumes saving under the new name (#801); a load
 * resolving after unmount never saves; seed/generationOpts ride deliberate
 * edit envelopes verbatim (live-proved 2026-11-12 regenerate-lane clobber).
 *
 * Lane map (do NOT duplicate across these files):
 * - mount/load args + loaded-field application -> useMapLoader.loadExisting.test.js
 * - pre-load defaults and ref seeding            -> useMapLoader.init.test.js
 * - create-new-map bytes (miss / load reject)    -> useMapLoader.createNew.test.js
 * - travelInit derivation from loaded travelState -> useMapLoader.travelState.test.js
 * - fitVersion stamp law (claims, dwell, carry)  -> useMapLoader.fit-stamp.test.js
 * - store-vs-file trip reconcile/quiet-adopt     -> useMapLoader.quiet-adopt-reconcile.test.js
 * Container tests (HexMap*.test.jsx) mock this hook wholesale, so the real
 * setter/ref/persistence contract is verified only in this file.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useMapLoader from './useMapLoader.js';

// Fake only the transport seam and the numeric config fixtures (real
// DEFAULT_GRID_SIZE is 30 — fixtures pin 10-scale math); the hook's own
// state/reducer logic runs for real.
vi.mock('../../../config/outdoorConfig.js', () => ({
    DEFAULT_GRID_SIZE: 10,
    DEFAULT_MI_PER_HEX: 6,
    hexColsForSquare: (rows) => Math.max(1, Math.round(rows * Math.sqrt(3) / 2)),
    MIN_ZOOM: 2,
    DEFAULT_TERRAIN: 'plains',
    HEX_SIZE: 30,
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/campaign/travelService.js', () => ({
    getDailyHexBudget: vi.fn(() => 4),
}));

import * as mapsService from '../../../services/maps/mapsService.js';
import { hexGridPixelBounds, clampHexPan, centerHexView, VIEW_RESET_ZOOM, HEX_FIT_VERSION } from '../../../services/maps/hexViewMath.js';
import { hexColsForSquare } from '../../../config/outdoorConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

// Autosave coalescing window (1s) + margin — mirrors settleAutosave in the
// indoor map tests (PlacedItems.delete.test.jsx).
const settleAutosave = async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1300)); });
};

const characters = [
    { name: 'Thorin' },
    { name: 'Gandalf' },
];

// View bytes the loader's settle-at-mount pass adopts for a stored (zoom, pan)
// (shared hexViewMath, mock-configured to HEX_SIZE 30 / multiplier 2) — the
// SAME computation HexMap's layout pass performs post-mount, so fixtures that
// store these bytes are fully settled and open with zero PUTs.
const settledPan = (gridSize, zoom, panX, panY) =>
    clampHexPan(hexGridPixelBounds(hexColsForSquare(gridSize), gridSize), zoom, panX, panY);

// Factory so each render gets fresh objects (the hook stores these by reference).
// SETTLED, FITTED document: every adoption default present, pan already at the
// view the mount pass would normalize it to, travelState the null the loader
// adopts for a trip-less file — the exact bytes the settling/stamping mount
// write leaves behind, including the fitVersion stamp that makes every later
// mount verbatim/zero-PUT (fitVersion law, YG backlog 2026-11-16).
const PAN_12 = settledPan(12, 3, 40, 60);
const loadedMap = () => ({
    type: 'outdoor',
    displayName: 'Frostpeak Wilderness',
    terrain: { '1,1': 'hills' },
    rivers: [{ hexes: ['2,2'] }],
    roads: [],
    pois: [{ name: 'Watchtower' }],
    gridSize: 12,
    hexCols: hexColsForSquare(12),
    miPerHex: 6,
    zoom: 3,
    panX: PAN_12.x,
    panY: PAN_12.y,
    marchingOrder: ['Gandalf', 'Thorin'],
    partyPosition: { col: 7, row: 3 },
    weather: 'fog',
    travelState: null,
    fitVersion: HEX_FIT_VERSION,
});

// The exact envelope the save effect writes: every persisted slot of current
// state, keyed exactly as mapsService.saveMapData receives it. The stamped doc
// re-emits fitVersion verbatim through the CARRIED_DOC_KEYS passthrough
// (deliberate edits never drop it — criterion of the fitVersion law).
const savedSnapshot = (overrides = {}) => ({
    type: 'outdoor',
    displayName: 'Frostpeak Wilderness',
    gridSize: 12,
    hexCols: hexColsForSquare(12),
    miPerHex: 6,
    terrain: { '1,1': 'hills' },
    rivers: [{ hexes: ['2,2'] }],
    roads: [],
    pois: [{ name: 'Watchtower' }],
    zoom: 3,
    panX: PAN_12.x,
    panY: PAN_12.y,
    marchingOrder: ['Gandalf', 'Thorin'],
    partyPosition: { col: 7, row: 3 },
    weather: 'fog',
    travelState: null,
    fitVersion: HEX_FIT_VERSION,
    ...overrides,
});

// Renders the hook against an already-loaded map and waits for the load to
// settle with waitFor (no raw timers), so tests exercise the post-load API.
const renderLoadedHook = async () => {
    mapsService.loadMapData.mockResolvedValue(loadedMap());
    const utils = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
    await waitFor(() => expect(utils.result.current.loading).toBe(false));
    return utils;
};

describe('useMapLoader - API & persistence', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('exposes setters whose changes persist to saveMapData as one exact full snapshot', async () => {
        const { result } = await renderLoadedHook();

        // Zero-edit open dirties nothing: the loaded snapshot seeds the
        // persistence baseline, so no write fires until a real mutation
        // (backlog 2026-10-26 write-amplification fix; the determinism of the
        // FIRST real write still rides the `loading`-state guard, #800). This
        // exact-argument match also proves a stamp-less doc never grows
        // seed/generationOpts keys on the re-saved envelope.
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        act(() => {
            result.current.setMapData({ type: 'cave' });
            result.current.setGridSize(20);
            result.current.setTerrain({ '5,5': 'mountain' });
            result.current.setRivers([{ hexes: ['0,0'] }]);
            result.current.setRoads([{ hexes: ['1,1'] }]);
            result.current.setPois([{ name: 'Camp' }]);
            result.current.setMarchingOrder(['Thorin']);
            result.current.setPartyPosition({ col: 3, row: 4 });
            result.current.setWeather('rain');
            result.current.setTravelInit({ travelMode: 'active' });
            result.current.setZoom(5);
            result.current.setPanX(100);
            result.current.setPanY(50);
        });

        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, savedSnapshot({
            gridSize: 20,
            terrain: { '5,5': 'mountain' },
            rivers: [{ hexes: ['0,0'] }],
            roads: [{ hexes: ['1,1'] }],
            pois: [{ name: 'Camp' }],
            marchingOrder: ['Thorin'],
            partyPosition: { col: 3, row: 4 },
            weather: 'rain',
            zoom: 5,
            panX: 100,
            panY: 50,
        }));

        // Non-persisted slots stay readable through the same exposed API.
        expect(result.current.mapData).toEqual({ type: 'cave' });
        expect(result.current.travelInit).toEqual({ travelMode: 'active' });
    });

    it('setTravelStateRef publishes the ref, bumps travelSaveVersion, and persists travelState', async () => {
        const { result } = await renderLoadedHook();
        mapsService.saveMapData.mockClear();

        const initialVersion = result.current.travelSaveVersion;
        act(() => {
            result.current.setTravelStateRef({ travelMode: 'active', destination: 'City A' });
        });

        expect(result.current.travelSaveVersion).toBe(initialVersion + 1);
        expect(result.current.travelStateRef.current).toEqual({ travelMode: 'active', destination: 'City A' });

        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, savedSnapshot({
            travelState: { travelMode: 'active', destination: 'City A' },
        }));
    });

    // Improve 2026-10-26-D (file-lane half): a loaded trip's quiet resume +
    // ref-adoption legs live in useMapLoader.quiet-adopt-reconcile.test.js;
    // this file owns the CARRY leg — the first unrelated edit re-PUTs the
    // SAME travelState instead of clobbering it back to null.
    it('a loaded trip is carried, not clobbered, by the first unrelated edit', async () => {
        const midTripBytes = {
            travelMode: 'traveling',
            travelPace: 'normal',
            destination: { col: 14, row: 10 },
            path: [{ col: 18, row: 10 }, { col: 17, row: 10 }, { col: 16, row: 10 }],
            pathIndex: 2,
            accruedCost: 3,
            dailyBudget: 4,
            dayExhausted: true,
            forcedMarchHours: 1,
        };
        mapsService.loadMapData.mockResolvedValue({ ...loadedMap(), travelState: midTripBytes });
        const { result } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
        await waitFor(() => expect(result.current.loading).toBe(false));

        // An unrelated edit (weather roll) re-PUTs the SAME travelState.
        act(() => { result.current.setWeather('rain'); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, savedSnapshot({
            weather: 'rain',
            travelState: midTripBytes,
        }));
    });

    // #800 determinism + the dirty gate (backlog 2026-10-26/11-12 VX): a doc
    // whose adopted defaults + normalized view are ALREADY on disk (exactly
    // what the settling mount write leaves behind) compares byte-equal against
    // the baseline — every zero-edit open, including repeated re-mounts,
    // fires ZERO PUTs even after outlasting the debounce window.
    it('zero-edit opens of a fully-settled doc emit ZERO PUTs, on every mount', async () => {
        for (let i = 0; i < 2; i++) {
            mapsService.saveMapData.mockClear();
            const { unmount } = await renderLoadedHook();

            await settleAutosave();   // let any (forbidden) debounce flush land
            expect(mapsService.saveMapData, `mount ${i} save count`).toHaveLength(0);
            unmount();
        }
    });

    // A byte-identical envelope re-computation (SSE echo of this tab's own
    // write landing back in state) must not re-PUT. The zero-save assertion
    // waits OUTLASTING the debounce window: saves are deferred 1s, so a
    // pre-flush check would pass even with a reference-equality dirty gate —
    // the gate must hold deep equality across the flush seam.
    it('does not re-save when state churn produces a byte-identical envelope', async () => {
        const { result } = await renderLoadedHook();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        act(() => { result.current.setTerrain({ '1,1': 'hills' }); });   // same value, new object
        act(() => { result.current.setPois([{ name: 'Watchtower' }]); }); // same value, new object
        act(() => { result.current.setZoom(3); });                        // same primitive

        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        // A real deep change still lands exactly once.
        act(() => { result.current.setPois([{ name: 'Watchtower' }, { name: 'Camp' }]); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP,
            savedSnapshot({ pois: [{ name: 'Watchtower' }, { name: 'Camp' }] }));
    });

    // #801 IN-PLACE mapName switch lane: the persistence guard (:201) compares
    // live mapName against hexMapNameRef — the name whose bytes this instance
    // HOLDS. Pre-fix the ref was never written after `useRef(mapName)`, so an
    // in-place A→B switch opened guard-death: every later save was swallowed
    // silently. Fix: the load effect reloads on a name change and claims
    // hexMapNameRef.current inside applyExistingMap BEFORE the loading-flip
    // batch, so (a) the switch commit + any A-dirty edit attempted mid-switch
    // can never write A's bytes to B's URL, and (b) saves resume under B
    // exactly once when B's bytes land (#800 flush determinism preserved —
    // the trigger remains the loading STATE).
    it('in-place mapName switch: drops A edits attempted mid-switch, then saves B edits under B', async () => {
        const PAN_14 = settledPan(14, 4, 7, 9);
        const loadedMapB = () => ({
            type: 'outdoor',
            displayName: 'The Marshlands',
            terrain: { '9,9': 'bog' },
            rivers: [],
            roads: [],
            pois: [{ name: 'Fen Shrine' }],
            gridSize: 14,
            hexCols: hexColsForSquare(14),
            miPerHex: 6,
            zoom: 4,
            panX: PAN_14.x,
            panY: PAN_14.y,
            marchingOrder: ['Gandalf', 'Thorin'],
            partyPosition: { col: 5, row: 2 },
            weather: 'clear',
            travelState: null,
            fitVersion: HEX_FIT_VERSION,
        });

        let resolveB = () => {};
        mapsService.loadMapData.mockImplementation((_campaign, name) =>
            (name === MAP ? Promise.resolve(loadedMap()) : new Promise(res => { resolveB = res; })));
        // Delegate through a function: spread would snapshot the placeholder
        // before the map-b request assigns the real resolver.
        const resolveLoadB = (m) => resolveB(m);
        const { result, rerender } = renderHook(
            ({ mapName }) => useMapLoader(CAMPAIGN, mapName, characters),
            { initialProps: { mapName: MAP } },
        );
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(mapsService.saveMapData).not.toHaveBeenCalled(); // zero-edit mount is quiet

        rerender({ mapName: 'map-b' });
        // A dirty A-state mutation mid-switch: the guard blocks every save —
        // no write may address either map until B's bytes land.
        act(() => { result.current.setTerrain({ '1,1': 'blasted' }); });
        await act(async () => {});
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        await act(async () => { resolveLoadB(loadedMapB()); });
        await waitFor(() => expect(result.current.loading).toBe(false));

        // The abandoned A edit never flushes late under B (past the debounce
        // window) and never survives in state: B's bytes land verbatim.
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        expect(result.current.terrain).toEqual({ '9,9': 'bog' });

        // B's zero-edit load re-armed the guard; a real edit now lands under B
        // exactly once with B's full envelope (#801).
        act(() => { result.current.setTerrain({ '9,9': 'bog', '1,0': 'forest' }); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, 'map-b', {
            type: 'outdoor',
            displayName: 'The Marshlands',
            gridSize: 14,
            hexCols: hexColsForSquare(14),
            miPerHex: 6,
            terrain: { '9,9': 'bog', '1,0': 'forest' },
            rivers: [],
            roads: [],
            pois: [{ name: 'Fen Shrine' }],
            zoom: 4,
            panX: PAN_14.x,
            panY: PAN_14.y,
            marchingOrder: ['Gandalf', 'Thorin'],
            partyPosition: { col: 5, row: 2 },
            weather: 'clear',
            travelState: null,
            fitVersion: HEX_FIT_VERSION,
        });
    });

    it('ignores a load that resolves after unmount and never saves', async () => {
        let resolveLoad;
        mapsService.loadMapData.mockReturnValue(new Promise(resolve => { resolveLoad = resolve; }));
        const { unmount } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));

        unmount();
        await act(async () => {
            resolveLoad(loadedMap());
        });

        // A late-resolving load must not spill into a save after unmount —
        // even past the debounce window. A throw inside the load path would
        // fall through to createAndSaveNewMap and save, so zero save calls
        // across the full window proves the quiet path held (act-clean, no crash).
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    // Mount-write coalescing (backlog 2026-11-12 VX): a zero-edit open of an
    // UNSETTLED document (create-stamped bytes: no marchingOrder/roads/
    // rivers/weather/travelState, legacy zoom/pan) must flush AT MOST ONE
    // whole-document PUT for the whole mount — the baseline holds the stored
    // bytes, the flip-commit envelope the fully-settled ones, and the 1s
    // debounce folds every remaining mount leg into that same flush. The one
    // write carries the adopted defaults AND the view reset together, plus the
    // generation stamp verbatim. FitVersion note (YG backlog 2026-11-16): in a
    // VISIBLE browser the same single write would also carry the fitted view +
    // the fresh fitVersion stamp — jsdom harnesses never mount the board's
    // layout pass (§632), so the claim legs are pinned in
    // useMapLoader.fit-stamp.test.js and HexMap.mount-fit.test.jsx instead.
    it('zero-edit open of an unsettled doc emits exactly ONE PUT with adopted defaults + view reset + stamp', async () => {
        mapsService.loadMapData.mockResolvedValue({
            type: 'outdoor',
            displayName: 'Raw Rock',
            terrain: { '1,1': 'hills' },
            pois: [],
            gridSize: 12,
            miPerHex: 6,
            zoom: 1,          // below MIN_ZOOM → view leg must settle to the reset bytes
            panX: 0,
            panY: 0,          // old default pan → centerHexView reset
            partyPosition: { col: 12, row: 6 },
            seed: 7,
            generationOpts: { mode: 'terrain', gridSize: 12, seed: 7 },
            // NO rivers/roads/marchingOrder/weather/travelState keys at all.
        });
        const utils = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
        await waitFor(() => expect(utils.result.current.loading).toBe(false));
        // The write is QUEUED, not immediate — nothing flushes pre-debounce.
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const body = mapsService.saveMapData.mock.calls[0][2];
        const centered = centerHexView(hexColsForSquare(12), 12, VIEW_RESET_ZOOM);
        expect(body).toEqual({
            type: 'outdoor',
            displayName: 'Raw Rock',
            gridSize: 12,
            hexCols: 10,
            miPerHex: 6,
            terrain: { '1,1': 'hills' },
            rivers: [],
            roads: [],
            pois: [],
            zoom: VIEW_RESET_ZOOM,
            panX: centered.x,
            panY: centered.y,
            marchingOrder: ['Thorin', 'Gandalf'],
            partyPosition: { col: 12, row: 6 },
            weather: null,
            travelState: null,
            seed: 7,
            generationOpts: { mode: 'terrain', gridSize: 12, seed: 7 },
        });

        // Post-flush byte-identical churn (echo lane re-emitting the same
        // values) adds no further writes — the flushed bytes re-baselined.
        act(() => {
            utils.result.current.setTerrain({ '1,1': 'hills' });
            utils.result.current.setPois([]);
        });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    });

    // Generation-stamp carry (VG backlog 2026-11-12): the board must never
    // strip seed/generationOpts from the doc it re-saves — opening a generated
    // map used to clobber the stamp on the mount flush, silently killing the
    // Maps-manager Regenerate lane for that map (live-proved 2026-11-12). The
    // settling-write leg rides the unsettled-doc test above; this pins the
    // DELIBERATE-EDIT envelope on a stamped, otherwise-clean doc.
    it('carries seed + generationOpts verbatim into the save envelope', async () => {
        const stamp = { mode: 'terrain', gridSize: 30, seed: 7 };
        mapsService.loadMapData.mockResolvedValue({ ...loadedMap(), seed: 7, generationOpts: stamp });
        const utils = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
        await waitFor(() => expect(utils.result.current.loading).toBe(false));
        // Zero-edit open stays clean: the stamp bytes ride the baseline too.
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        act(() => { utils.result.current.setWeather('rain'); });
        await settleAutosave();

        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        // Exact envelope: the deliberate edit changes ONLY weather; the whole
        // settled doc — stamps and carried fitVersion included — re-emits byte-
        // for-byte (a partial field check would miss envelope drift).
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP,
            savedSnapshot({ weather: 'rain', seed: 7, generationOpts: stamp }));
    });
});
