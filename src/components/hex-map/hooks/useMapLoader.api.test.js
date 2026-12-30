// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:48:07
/*
 * useMapLoader — API & persistence lane (post-load public surface).
 *
 * Owns here: every exposed setter updates its paired state slot; each change
 * persists to mapsService.saveMapData as one exact full snapshot envelope;
 * byte-identical churn never re-PUTs (dirty gate, and re-baseline after a
 * settling flush); the mount-write census (unsettled doc -> exactly ONE
 * settling PUT carrying the adopted defaults, view reset and the
 * seed/generationOpts stamp verbatim — live-proved 2026-11-12 regenerate-lane
 * clobber; settled doc -> ZERO PUTs across repeated mounts — backlog
 * 2026-11-12 VX); setTravelStateRef publishes the ref + bumps
 * travelSaveVersion + persists travelState; a loaded trip is CARRIED, never
 * clobbered, by the first unrelated edit; an in-place mapName switch drops
 * cross-map bytes and resumes saving under the new name (#801), its MISS
 * target zeroing every trip-shaped AND collection slot (#21/#603); a load
 * resolving after unmount never saves.
 *
 * Lane map (do NOT duplicate across these files):
 * - mount/load args + loaded-field application -> useMapLoader.loadExisting.test.js
 * - pre-load defaults and ref seeding            -> useMapLoader.init.test.js
 * - create-new-map bytes (miss / load reject)    -> useMapLoader.createNew.test.js
 * - travelInit derivation from loaded travelState -> useMapLoader.travelState.test.js
 * - fitVersion stamp law (claims + raw-stamp reporting) -> useMapLoader.fit-stamp.test.js;
 *   fitVersion dwell + loaded-trip carry -> THIS file (the 'Owns here' carry census above)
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
import { DEFAULT_GRID_SIZE, DEFAULT_MI_PER_HEX, hexColsForSquare, MIN_ZOOM } from '../../../config/outdoorConfig.js';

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
    placedEncounters: [],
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
    placedEncounters: [],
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

// bug-hex-map-view-ride-writes-doc fixture: the SETTLED loadedMap with the
// placedEncounters key REMOVED — the canonical unbound shape (key ABSENT, not
// []). Every other key is present and settled, so placedEncounters key-presence
// is the only axis under test.
const keylessLoadedMap = () => {
    const doc = loadedMap();
    delete doc.placedEncounters;
    return doc;
};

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
        // The reduced publish-snapshot shape (owner ruling 2026-12-27): the
        // manual-step model retired the path lane — a resumed trip carries no
        // path/pathIndex bytes.
        const midTripBytes = {
            travelMode: 'traveling',
            travelPace: 'normal',
            destination: { col: 14, row: 10 },
            accruedCost: 3,
            dailyBudget: 4,
            dayExhausted: true,
            forcedMarchHours: 1,
            believedPosition: { col: 13, row: 10 },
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

    // Placed-encounter plumbing (hex-crawl-travel-rework R7): the doc's
    // authored ambush list loads into the slot the travel roll lane reads,
    // and the CARRY law holds like every other authored collection — an
    // unrelated edit re-PUTs the SAME placements instead of clobbering them
    // (the whole-doc replace can never drop a GM's placements).
    it('adopts the doc placedEncounters into the slot and carries them through an unrelated edit', async () => {
        const placements = [
            { id: 'place-1', encounterId: 'goblin-ambush', col: 3, row: 4, repeat: false },
            { id: 'place-2', encounterId: 'river-ambush', col: 8, row: 2, repeat: true },
        ];
        mapsService.loadMapData.mockResolvedValue({ ...loadedMap(), placedEncounters: placements });
        const { result } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
        await waitFor(() => expect(result.current.loading).toBe(false));

        // The travel roll lane's read seam: the slot holds the doc's rows.
        expect(result.current.placedEncounters).toEqual(placements);

        // An unrelated edit (party move) re-PUTs the SAME placements.
        act(() => { result.current.setPartyPosition({ col: 1, row: 1 }); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, savedSnapshot({
            placedEncounters: placements,
            partyPosition: { col: 1, row: 1 },
        }));
    });

    // bug-hex-map-view-ride-writes-doc: a pure VIEW ride on a keyless doc used
    // to rewrite the stored document — the load normalization adopted
    // `placedEncounters: []` into the state slot while the dirty baseline held
    // the key ABSENT, so the dirty gate saw a difference and the one "settling"
    // PUT stamped `placedEncounters: []` (the non-canonical shape — the
    // canonical unbound shape is key ABSENT, playbook §58) and reordered
    // worldAtlas. The serializer now preserves key-absence: a keyless doc's
    // empty list serializes to NO key, and the zero-edit open PUTs nothing.
    it('zero-edit opens of a settled keyless doc emit ZERO PUTs', async () => {
        for (let i = 0; i < 2; i++) {
            mapsService.saveMapData.mockClear();
            mapsService.loadMapData.mockResolvedValue(keylessLoadedMap());
            const { result, unmount } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
            await waitFor(() => expect(result.current.loading).toBe(false));
            await settleAutosave();   // let any (forbidden) debounce flush land
            expect(mapsService.saveMapData, `mount ${i} save count`).toHaveLength(0);
            unmount();
        }
    });

    it('a real edit of a keyless doc PUTs an envelope WITHOUT the placedEncounters key', async () => {
        mapsService.loadMapData.mockResolvedValue(keylessLoadedMap());
        const { result } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
        await waitFor(() => expect(result.current.loading).toBe(false));
        // Zero-edit open: baseline key-absent == envelope key-absent — nothing
        // to settle, nothing written (the live view-ride bug's unit twin).
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        act(() => { result.current.setWeather('rain'); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const body = mapsService.saveMapData.mock.calls[0][2];
        // TRUE key absence (not `placedEncounters: undefined` — toEqual's
        // undefined-tolerance would pass both faces).
        expect(Object.keys(body)).not.toContain('placedEncounters');
        expect(body).toEqual(savedSnapshot({ weather: 'rain', placedEncounters: undefined }));
    });

    it('a doc that stores [] echoes the key through a zero-edit open and a real edit', async () => {
        // loadedMap() stores placedEncounters: [] — the keyed-doc echo law: the
        // stored state rides verbatim (never stripped, never re-invented).
        const { result } = await renderLoadedHook();
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        act(() => { result.current.setWeather('rain'); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const body = mapsService.saveMapData.mock.calls[0][2];
        expect(Object.keys(body)).toContain('placedEncounters');
        expect(body.placedEncounters).toEqual([]);
    });

    it('placing an encounter on a keyless doc rides the key; removing the last placement converges back to key-absent', async () => {
        mapsService.loadMapData.mockResolvedValue(keylessLoadedMap());
        const { result } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
        await waitFor(() => expect(result.current.loading).toBe(false));

        // The GM place lane: a NON-EMPTY list always rides — a placement is the
        // key's reason to exist.
        const placements = [
            { id: 'place-1', encounterId: 'goblin-ambush', col: 3, row: 4, repeat: false },
        ];
        act(() => { result.current.setPlacedEncounters(placements); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP,
            savedSnapshot({ placedEncounters: placements }));

        // Removing the last placement on a doc that was keyless at load
        // converges back to the canonical unbound shape — the key is never
        // fabricated, even after a place+delete cycle.
        mapsService.saveMapData.mockClear();
        act(() => { result.current.setPlacedEncounters([]); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const body = mapsService.saveMapData.mock.calls[0][2];
        expect(Object.keys(body)).not.toContain('placedEncounters');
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
            placedEncounters: [],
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
            placedEncounters: [],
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

    // Triage #21 + fixpass#603 follow-on — the in-place switch's MISS target
    // (the renderFreshMap lane, shared with the reject lane) must zero EVERY
    // slot the previous map carried, both groups in ONE law:
    //  • trip-shaped slots (#21): travelStateRef collapses to the pristine
    //    null shape through the SAME trail seam the adopt path stamps with,
    //    travelInit is rebuilt as buildTravelInit's zero shape — so the new
    //    map's first envelope carries a NULL travelState instead of riding the
    //    previous map's bytes;
    //  • collection slots (#603): the persistence effect reads the LIVE
    //    rivers/roads/pois/weather slots into every envelope while
    //    renderFreshMap's buildEnvelope baseline hardcodes the fresh empties —
    //    without the four resets the settling PUT fires immediately under B's
    //    URL carrying A's stale bytes.
    // Fixture: A differs from the fresh document on ALL slots under test (all
    // four collections AND a live trip with a trail), so a missing reset leg
    // turns the census RED (a settling PUT fires), its slot assertion RED,
    // and the wire-face envelope RED (A's bytes ride B's edit).
    it('in-place switch to a MISS target: renderFreshMap zeroes the trip AND collection slots — B stays travel-clean and collection-fresh, first PUT under B carries neither', async () => {
        const tripBytes = {
            travelMode: 'traveling',
            travelPace: 'normal',
            destination: { col: 14, row: 10 },
            accruedCost: 3,
            dailyBudget: 4,
            dayExhausted: false,
            forcedMarchHours: 0,
            believedPosition: { col: 13, row: 10 },
            // A NON-EMPTY trail: the fresh map must not resurrect it either —
            // the synced-empty collapse is only pristine once the previous
            // map's trail bytes are gone.
            visitedHexes: [{ col: 18, row: 10 }],
            visitedPois: [],
        };
        mapsService.loadMapData.mockImplementation((_campaign, name) =>
            (name === MAP
                ? Promise.resolve({ ...loadedMap(), roads: [{ hexes: ['1,1'] }], travelState: tripBytes })
                : Promise.resolve(null)));

        const { result, rerender } = renderHook(
            ({ mapName }) => useMapLoader(CAMPAIGN, mapName, characters),
            { initialProps: { mapName: MAP } },
        );
        await waitFor(() => expect(result.current.loading).toBe(false));
        // Both groups are live in state before the switch (adopt-path canon).
        expect(result.current.travelStateRef.current).toEqual(tripBytes);
        expect(result.current.travelInit.travelMode).toBe('traveling');
        expect(result.current.rivers).toEqual([{ hexes: ['2,2'] }]);
        expect(result.current.roads).toEqual([{ hexes: ['1,1'] }]);
        expect(result.current.pois).toEqual([{ name: 'Watchtower' }]);
        expect(result.current.weather).toBe('fog');

        rerender({ mapName: 'map-b' });
        await waitFor(() => expect(result.current.loading).toBe(false));

        // The miss lane ran under B: the create lane's direct save fired and
        // nothing else — zero-edit B stays quiet past the debounce window
        // (the reset envelopes == the persistence envelope, BOTH groups).
        expect(mapsService.saveMapData.mock.calls.map(call => call[1])).toEqual(['map-b']);
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);

        // THE LAW: renderFreshMap zeroed every slot A carried.
        expect(result.current.travelStateRef.current).toBeNull();
        expect(result.current.resumedTripRef.current).toBe(false);
        // buildTravelInit({}, null) — the adopt path's own builder, empty
        // source + no weather: the zero shape (dailyBudget 4 = the mocked
        // getDailyHexBudget('normal')). The reduced snapshot shape — no
        // path/pathIndex (the path lane died with the manual-step model).
        expect(result.current.travelInit).toEqual({
            travelMode: 'inactive',
            travelPace: 'normal',
            forcedMarchHours: 0,
            accruedCost: 0,
            dailyBudget: 4,
            destination: null,
            dayExhausted: false,
            believedPosition: null,
        });
        expect(result.current.rivers).toEqual([]);
        expect(result.current.roads).toEqual([]);
        expect(result.current.pois).toEqual([]);
        expect(result.current.weather).toBeNull();

        // The wire face: B's first real edit (terrain) PUTs the fully fresh
        // envelope — every collection slot empty, weather null (A's 'fog'
        // never rides) and a NULL travelState (never A's trip bytes).
        act(() => { result.current.setTerrain({ '0,0': 'forest' }); });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(2);
        expect(mapsService.saveMapData).toHaveBeenLastCalledWith(CAMPAIGN, 'map-b', {
            type: 'outdoor',
            displayName: 'map-b',
            gridSize: DEFAULT_GRID_SIZE,
            hexCols: hexColsForSquare(DEFAULT_GRID_SIZE),
            miPerHex: DEFAULT_MI_PER_HEX,
            terrain: { '0,0': 'forest' },
            rivers: [],
            roads: [],
            pois: [],
            placedEncounters: [],
            zoom: MIN_ZOOM,
            panX: 0,
            panY: 0,
            marchingOrder: ['Thorin', 'Gandalf'],
            partyPosition: {
                col: Math.floor(hexColsForSquare(DEFAULT_GRID_SIZE) / 2),
                row: Math.floor(DEFAULT_GRID_SIZE / 2),
            },
            weather: null,
            travelState: null,
        });
    });

    // fixpass#605 follow-on / triage #618 #8 — the WEATHER twin on the
    // applyExistingMap lane (#603's pin above owns the renderFreshMap/MISS
    // lane): A carries weather; B is an EXISTING doc whose weather key is
    // ABSENT — the shape of builder-created docs, fresh create-lane docs,
    // and the pre-weather hand-authored docs still on disk (2026-12-18
    // census: 4 of 12 outdoor docs lack the key). applyExistingMap used to
    // set weather CONDITIONALLY (`if (existing.weather)`) while
    // rivers/roads/pois set unconditionally, so the switch left A's weather
    // LIVE in the slot — baseline (undefined) ≠ envelope ('fog') — and the
    // settling PUT carried A's weather under B's URL. The unconditional
    // `existing.weather || null` set drops the slot to the fresh null: the
    // settling write stamps the adoption default (weather: null), exactly
    // the one write a fresh mount of the same doc emits. Revert the fix and
    // BOTH legs go RED (state leg: 'fog' survives the switch; wire leg:
    // 'fog' rides the PUT body).
    it('in-place switch to an existing doc WITHOUT the weather key: the slot drops to null — the settling PUT stamps weather: null, never the previous map weather', async () => {
        const loadedMapB = () => {
            const doc = loadedMap();
            doc.displayName = 'The Weatherless Wilds';
            // THE NARROW: B's doc lacks the weather key ENTIRELY.
            delete doc.weather;
            return doc;
        };
        mapsService.loadMapData.mockImplementation((_campaign, name) =>
            (name === MAP ? Promise.resolve(loadedMap()) : Promise.resolve(loadedMapB())));

        const { result, rerender } = renderHook(
            ({ mapName }) => useMapLoader(CAMPAIGN, mapName, characters),
            { initialProps: { mapName: MAP } },
        );
        await waitFor(() => expect(result.current.loading).toBe(false));
        // A's weather is live before the switch.
        expect(result.current.weather).toBe('fog');

        rerender({ mapName: 'map-b' });
        await waitFor(() => expect(result.current.loading).toBe(false));

        // THE LAW: B's weather-less doc drops the slot to the fresh null —
        // A's 'fog' never survives the switch.
        expect(result.current.weather).toBeNull();

        // The settling write is QUEUED, not immediate, and it is the ONLY
        // write under B (B is otherwise settled — the weather adoption stamp
        // is the single delta against the stored baseline).
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, 'map-b', {
            type: 'outdoor',
            displayName: 'The Weatherless Wilds',
            gridSize: 12,
            hexCols: hexColsForSquare(12),
            miPerHex: 6,
            terrain: { '1,1': 'hills' },
            rivers: [{ hexes: ['2,2'] }],
            roads: [],
            pois: [{ name: 'Watchtower' }],
            placedEncounters: [],
            zoom: 3,
            panX: PAN_12.x,
            panY: PAN_12.y,
            marchingOrder: ['Gandalf', 'Thorin'],
            partyPosition: { col: 7, row: 3 },
            weather: null,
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

    // Generation-stamp carry (VG backlog 2026-11-12): the board must never
    // strip seed/generationOpts from the doc it re-saves — opening a generated
    // map used to clobber the stamp on the mount flush, silently killing the
    // Maps-manager Regenerate lane for that map (live-proved 2026-11-12). The
    // exact settling body below IS the carry pin: deliberate edits re-emit the
    // stamp through the SAME single builder (CARRIED_DOC_KEYS spread), and the
    // quiet-open baseline leg is pinned by the settled-doc census above (the
    // same pickCarriedDocKeys path, via fitVersion) — so no separate
    // edit-leg stamp test is needed here.
    //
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
            // NO rivers/roads/marchingOrder/weather/travelState keys at all —
            // the settling write stamps every adoption default. placedEncounters
            // is the ONE exception (bug-hex-map-view-ride-writes-doc): the
            // canonical unbound shape is key ABSENT, so the settling write
            // never invents a `placedEncounters: []` for a keyless doc.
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
            // NO placedEncounters key — the canonical unbound shape is key
            // ABSENT; the serializer never invents it for a keyless doc
            // (bug-hex-map-view-ride-writes-doc). TRUE absence, not
            // `undefined`: toEqual would pass both, so the key set is pinned
            // explicitly below.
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
        // TRUE key absence (not `placedEncounters: undefined` — toEqual's
        // undefined-tolerance would pass both faces).
        expect(Object.keys(body)).not.toContain('placedEncounters');

        // Post-flush byte-identical churn (echo lane re-emitting the same
        // values) adds no further writes — the flushed bytes re-baselined.
        act(() => {
            utils.result.current.setTerrain({ '1,1': 'hills' });
            utils.result.current.setPois([]);
        });
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    });
});
