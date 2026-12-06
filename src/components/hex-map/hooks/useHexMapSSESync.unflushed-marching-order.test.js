// @maintained-by-ai 2026-12-05
/**
 * Regression lock for bug-hex-map-field-lanes-two-tab-lost-update (the hex
 * twin of bug-two-gm-tabs-map-doc-edit-silently-reverted, indoor-fixed by
 * bdbdb850d): two GM tabs dwelling the SAME outdoor/hex map, both flipping
 * DIFFERENT names in the marching-order panel inside the 1s autosave-debounce
 * window. The tab whose debounced PUT lost the disk race used to have its
 * acknowledged flip stomped: the foreign `map-data-*` snapshot wholesale-
 * replaced `marchingOrder`, the still-open panel snapped the name back, and
 * the loser's echo-chase flush replayed the winner's bytes — the edit was
 * permanently lost with zero feedback.
 *
 * Locked here (the fix law, wired exactly like HexMap.jsx: real hex
 * useMapLoader → mergeUnflushedMarchingOrder → real useHexMapSSESync):
 *  1. ADOPTION re-applies the unflushed local delta by NAME — names this tab
 *     moved/added since the last-saved baseline win at their local index,
 *     locally-removed names are never resurrected, every other name adopts
 *     the snapshot's position;
 *  2. the next debounced flush therefore carries BOTH tabs' flips (the exact
 *     wire face that was broken — it replayed the winner's bytes);
 *  3. a clean board (no unflushed order edits) keeps the old wholesale-replace
 *     bytes, so echo suppression and foreign adoption are unchanged;
 *  4. an unwired merge prop (and malformed inputs) keep the pre-fix replace.
 *
 * Sibling lanes (NOT re-pinned here): the present-lands field dispatch, key
 * filter and echo suppression → useHexMapSSESync.test.js; debounce/retry
 * census → useMapLoader.save-failure-retry.test.js.
 *
 * Harness mirrors useMapLoader.save-failure-retry.test.js (fake timers — the
 * authored debounce timer is the permitted save-debounce category; settled-doc
 * fixture ⇒ quiet open; spies on mapsService so only write traffic is visible).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import useHexMapSSESync from './useHexMapSSESync.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { hexGridPixelBounds, clampHexPan } from '../../../services/maps/hexViewMath.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'bb-hex-sandbox';
const CHARACTERS = ['AasimarTest', 'CelestialWarlock', 'ElderPaladin', 'HexWarlock', 'FeyRanger']
    .map(name => ({ name }));

// Disk baseline both tabs share at mount (fully-settled view ⇒ quiet open).
const SETTLED_PAN = clampHexPan(hexGridPixelBounds(60, 30), 30, 2, -100, -50);
const BASE_ORDER = ['AasimarTest', 'CelestialWarlock', 'ElderPaladin', 'HexWarlock', 'FeyRanger'];
const OUTDOOR_DOC = {
    type: 'outdoor',
    displayName: 'BB Hex Sandbox',
    gridSize: 30,
    terrain: { '30,15': 'plains' },
    rivers: [],
    roads: [],
    pois: [],
    zoom: 2,
    panX: SETTLED_PAN.x,
    panY: SETTLED_PAN.y,
    marchingOrder: [...BASE_ORDER],
    partyPosition: { q: 30, r: 15 },
    weather: null,
    travelState: null,
};

// A full-document snapshot, exactly the shape the server publishes verbatim
// after the OTHER tab's PUT lands (server/routes/maps.js).
const snapshotEvent = (data) => ({ key: `map-data-${CAMPAIGN}-${MAP}`, data });

// The winner's flip: CelestialWarlock moved DOWN one (its swap partner
// follows), HexWarlock untouched at its baseline slot.
const WINNER_ORDER = ['AasimarTest', 'ElderPaladin', 'CelestialWarlock', 'HexWarlock', 'FeyRanger'];

describe('hex useHexMapSSESync + useMapLoader — unflushed marching-order edits survive snapshot adoption', () => {
    let saveMapDataSpy;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(mapsService, 'loadMapData').mockResolvedValue(OUTDOOR_DOC);
        saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    // HexMap.jsx wiring: the loader owns the last-saved baseline; the SSE seam
    // routes present-`marchingOrder` snapshots through loader.mergeUnflushedMarchingOrder.
    const renderPair = () =>
        renderHook(() => {
            const loader = useMapLoader(CAMPAIGN, MAP, CHARACTERS);
            const { handleSSEEvent } = useHexMapSSESync({
                campaignName: CAMPAIGN, mapName: MAP,
                setGridSize: loader.setGridSize, setTerrain: loader.setTerrain,
                setRivers: loader.setRivers, setRoads: loader.setRoads,
                setPois: loader.setPois, setZoom: loader.setZoom,
                setPanX: loader.setPanX, setPanY: loader.setPanY,
                setMarchingOrder: loader.setMarchingOrder,
                setPartyPosition: loader.setPartyPosition,
                setMapData: loader.setMapData, setWeather: loader.setWeather,
                onTravelStateChange: () => {},
                mergeUnflushedMarchingOrder: loader.mergeUnflushedMarchingOrder,
            });
            return { ...loader, handleSSEEvent };
        });

    // Quiet open: the loaded document seeds the baseline; nothing queued, no writes.
    const loadQuiet = async (result) => {
        await act(async () => { vi.advanceTimersByTime(1500); });
        expect(saveMapDataSpy).not.toHaveBeenCalled();
        expect(result.current.marchingOrder).toEqual(BASE_ORDER);
    };

    // Mirrors the marching-order panel's flip-commit: one optimistic whole-array
    // state edit, still inside the debounced save window.
    const flipLocal = (result, order) => act(() => result.current.setMarchingOrder(order));

    it('keeps the unflushed local flip AND adopts the foreign flip, then flushes BOTH to disk', async () => {
        const { result } = renderPair();
        await loadQuiet(result);

        // Tab B flips FeyRanger UP one (its swap partner HexWarlock follows):
        // optimistic commit, debounce pending. The flip region is DISJOINT
        // from the winner's.
        flipLocal(result, ['AasimarTest', 'CelestialWarlock', 'ElderPaladin', 'FeyRanger', 'HexWarlock']);

        // Tab A's PUT lands first; its full-doc snapshot (B's flip absent)
        // echoes on the map-data lane mid B's debounce window.
        act(() => { result.current.handleSSEEvent(snapshotEvent({ marchingOrder: WINNER_ORDER })); });

        // The face that was broken: the panel NO LONGER snaps the flipped name
        // back — the merge keeps B's FeyRanger above HexWarlock AND lands A's
        // CelestialWarlock-moved-down flip.
        expect(result.current.marchingOrder)
            .toEqual(['AasimarTest', 'ElderPaladin', 'CelestialWarlock', 'FeyRanger', 'HexWarlock']);

        // The wire face that was broken: the next flush carries BOTH flips,
        // not the winner's bytes.
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        expect(saveMapDataSpy.mock.calls[0][2].marchingOrder)
            .toEqual(['AasimarTest', 'ElderPaladin', 'CelestialWarlock', 'FeyRanger', 'HexWarlock']);
    });

    it('a clean board keeps the wholesale snapshot replace, and the adopt-replay converges (echo-storm-free)', async () => {
        const { result } = renderPair();
        await loadQuiet(result);

        act(() => { result.current.handleSSEEvent(snapshotEvent({ marchingOrder: WINNER_ORDER })); });
        expect(result.current.marchingOrder).toEqual(WINNER_ORDER);

        // Pre-existing lane behavior: the adopted doc differs from THIS tab's
        // baseline, so it re-PUTs once (bytes identical to the winner's save —
        // a disk no-op). The fix must not change these bytes, and after the
        // ack advances the baseline the replay stops (no echo storm).
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        expect(saveMapDataSpy.mock.calls[0][2].marchingOrder).toEqual(WINNER_ORDER);
        await act(async () => { vi.advanceTimersByTime(3000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    });

    describe('mergeUnflushedMarchingOrder law (direct, no SSE)', () => {
        const renderLoaderOnly = async () => {
            const { result } = renderPair();
            await loadQuiet(result);
            return result;
        };

        it('locally-moved/added names win at their local index, removals never resurrect, the rest adopts the snapshot', async () => {
            const result = await renderLoaderOnly();

            // Local edits vs baseline: FeyRanger MOVED to the front,
            // ElderPaladin REMOVED, a NEW name appended; a foreign snapshot
            // moves the SAME name the local tab moved, resurrects the deleted
            // one, and adds its own name.
            const local = ['FeyRanger', 'AasimarTest', 'CelestialWarlock', 'HexWarlock', 'NewRecruit'];
            const snapshot = ['AasimarTest', 'CelestialWarlock', 'FeyRanger', 'HexWarlock', 'ElderPaladin', 'ForeignAdd'];
            const merged = result.current.mergeUnflushedMarchingOrder(snapshot, local);
            // FeyRanger (locally moved) re-anchors at index 0, the passively
            // shifted names follow at their local slots, HexWarlock keeps its
            // snapshot slot, the local NewRecruit add lands at its local index,
            // and ForeignAdd (a baseline-unknown snapshot add) survives.
            expect(merged).toEqual(['FeyRanger', 'AasimarTest', 'CelestialWarlock', 'HexWarlock', 'NewRecruit', 'ForeignAdd']);
            // ElderPaladin (locally removed, snapshot-carried) never resurrects.
            expect(merged).not.toContain('ElderPaladin');
        });

        it('returns the snapshot verbatim with no unflushed delta or no baseline', async () => {
            const result = await renderLoaderOnly();
            // Clean board: local deep-equals the last-saved baseline.
            expect(result.current.mergeUnflushedMarchingOrder(WINNER_ORDER, cloneBase()))
                .toBe(WINNER_ORDER);
            // Malformed inputs keep the pre-fix replace (null snapshot etc.).
            expect(result.current.mergeUnflushedMarchingOrder(null, cloneBase())).toBe(null);
            expect(result.current.mergeUnflushedMarchingOrder(WINNER_ORDER, null)).toBe(WINNER_ORDER);
        });
    });

    it('routes marchingOrder through the merge only when wired; unwired lanes dispatch the snapshot value verbatim', async () => {
        const setMarchingOrder = vi.fn();
        const { result } = renderHook(() => useHexMapSSESync({
            campaignName: CAMPAIGN, mapName: MAP,
            setGridSize: () => {}, setTerrain: () => {}, setRivers: () => {},
            setRoads: () => {}, setPois: () => {}, setZoom: () => {},
            setPanX: () => {}, setPanY: () => {}, setMarchingOrder,
            setPartyPosition: () => {}, setMapData: () => {}, setWeather: () => {},
        }));
        act(() => { result.current.handleSSEEvent(snapshotEvent({ marchingOrder: WINNER_ORDER })); });
        expect(setMarchingOrder).toHaveBeenCalledWith(WINNER_ORDER);
    });
});

// A structural clone of the loaded baseline (deep-equal, fresh identity) — the
// clean-board merge leg must compare CONTENT, not references.
function cloneBase() {
    return JSON.parse(JSON.stringify(BASE_ORDER));
}
