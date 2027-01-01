/**
 * Lane: settlement-map loader — GM whole-doc lane unload flushes (backlog
 * 2027-01-01 cycle 10; hex twin bug-hex-map-unload-drops-pending-autosave,
 * commit 31192a3d3).
 *
 * Live fingerprint: pressing a settlement-token altitude +5 then reloading the
 * page inside the 1 s autosave debounce window LOST the write (disk stayed at
 * the prior altitude — altitudeFt:0, not 5). The GM whole-doc lane had ONLY
 * the 1 s debounce; the unload (:232) + pagehide-keepalive (:240-243) flushes
 * belonged to the visitor narrow players[] lane alone.
 *
 * Six laws pinned here (the unload flushes, useSettlementMapLoader.js):
 *  1. pagehide inside the debounce window pushes the pending WHOLE doc through
 *     the keepalive lane (mapsService.saveMapDataKeepalive — the SAME seam the
 *     visitor narrow lane rides); the normal lane is untouched.
 *  2. SPA unmount inside the debounce window lands the pending WHOLE doc
 *     through the NORMAL lane (a navigation never fires pagehide).
 *  3. A consumed doc is never re-flushed by ANY lane: debounce flush ⇒
 *     pagehide silent; pagehide flush ⇒ second pagehide + elapsed debounce
 *     silent (the flush consumes pendingSaveRef).
 *  4. One edit + pagehide inside the debounce = EXACTLY ONE write — the
 *     elapsed debounce adds nothing (no competing saves).
 *  5. An unmount while a whole-doc flush is already on the wire does not
 *     double-write (the in-flight guard skips).
 *  6. Clean mount + reload/unmount: ZERO traffic on both lanes (idle-network
 *     census — the dirty-compare law holds), and the visitor narrow lane's
 *     own flushes still fire (its behavior is unchanged).
 *
 * Authored debounce timers = permitted save-debounce category (No-Game-Timers
 * allowlist); vi.useFakeTimers flushed deterministically like the sibling
 * useSettlementMapLoader.test.js. jsdom has no PageTransitionEvent, so the
 * harness dispatches a plain Event('pagehide') — the listener only cares
 * about type.
 *
 * Sibling lanes (NOT re-pinned here): the GM debounce/save-failure laws →
 * useSettlementMapLoader.test.js; the visitor narrow lane's full law set →
 * useSettlementMapLoader.test.js (players[] all-tab lane).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as mapsService from '../../../services/maps/mapsService.js';
import useSettlementMapLoader from './useSettlementMapLoader.js';

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(),
    saveMapDataKeepalive: vi.fn(),
}));

const TOWN = {
    type: 'settlement', displayName: 'Phandalin', name: 'phandalin',
    gridSize: 60, feetPerCell: 10, settlementId: 'Ironhaven',
    roads: [], buildings: [], players: [], placedItems: [],
    zoom: 1, panX: 0, panY: 0,
};

const CAMPAIGN = 'test-campaign';
const MAP = 'phandalin';

const setup = (overrides = {}) =>
    renderHook(() => useSettlementMapLoader({ campaignName: CAMPAIGN, mapName: MAP, ...overrides }));

// Flush the load promise chain (fake timers do not auto-advance microtasks).
const flush = async () => { await act(async () => { await Promise.resolve(); }); };

const dispatchPageHide = () => {
    act(() => { window.dispatchEvent(new Event('pagehide')); });
};

// The altitude-commit shape (the live fingerprint's carrier): a players[] row
// with a fresh altitudeFt. updatePlayers is the GM seam's entry point — on a
// localhost tab it rides the whole-doc lane, exactly like a building move.
const tok = (altitudeFt) => ({ id: 'flyer', name: 'Flyer', gridX: 3, gridY: 4, flySpeed: 60, altitudeFt });
const editWithinDebounce = (result, next) => {
    act(() => { result.current.updatePlayers([tok(next)]); });
    act(() => { vi.advanceTimersByTime(350); });
};

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mapsService.loadMapData.mockResolvedValue(TOWN);
    mapsService.saveMapData.mockResolvedValue({ message: 'Map saved successfully' });
});

afterEach(() => {
    vi.useRealTimers();
});

describe('useSettlementMapLoader — GM whole-doc unload flushes', () => {
    it('flushes the pending whole doc through the keepalive lane when pagehide fires inside the debounce window (mid-edit reload)', async () => {
        const { result } = setup();
        await flush();

        editWithinDebounce(result, 5);
        // Still inside the debounce window: nothing has hit the normal PUT lane.
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        dispatchPageHide();

        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledWith(CAMPAIGN, MAP, {
            ...TOWN, players: [tok(5)],
        });
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('lands the pending whole doc through the normal lane on SPA unmount inside the debounce window', async () => {
        const { result, unmount } = setup();
        await flush();

        editWithinDebounce(result, 5);
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        unmount();

        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, {
            ...TOWN, players: [tok(5)],
        });
        expect(mapsService.saveMapDataKeepalive).not.toHaveBeenCalled();
    });

    it('never re-flushes a consumed doc: a debounce-flushed doc survives a pagehide, and a pagehide-flushed doc survives a second pagehide + the elapsed debounce', async () => {
        const { result } = setup();
        await flush();

        // Normal-lane (debounce) flush consumes the pending doc…
        editWithinDebounce(result, 5);
        await act(async () => { vi.advanceTimersByTime(1000); });
        await flush();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);

        // …so a reload now finds nothing pending.
        dispatchPageHide();
        expect(mapsService.saveMapDataKeepalive).not.toHaveBeenCalled();

        // A fresh edit claimed by pagehide rides the keepalive lane with the
        // NEW bytes; a second pagehide (and any elapsed debounce) never re-PUTs.
        editWithinDebounce(result, 10);
        dispatchPageHide();
        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledWith(CAMPAIGN, MAP, {
            ...TOWN, players: [tok(10)],
        });

        dispatchPageHide();
        await act(async () => { vi.advanceTimersByTime(3000); });
        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    });

    it('one edit + pagehide inside the debounce is EXACTLY ONE write — the elapsed debounce adds nothing', async () => {
        const { result } = setup();
        await flush();

        editWithinDebounce(result, 5);
        dispatchPageHide();
        await act(async () => { vi.advanceTimersByTime(5000); });
        await flush();

        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('an unmount while a whole-doc flush is already on the wire does not double-write', async () => {
        mapsService.saveMapData.mockReturnValueOnce(new Promise(() => {})); // never settles
        const { result, unmount } = setup();
        await flush();

        editWithinDebounce(result, 5);
        // The debounce fires: the doc is on the wire (in flight, never settles).
        act(() => { vi.advanceTimersByTime(1000); });
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);

        unmount();

        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapDataKeepalive).not.toHaveBeenCalled();
    });

    it('issues ZERO traffic on a clean mount + pagehide + unmount, and the visitor narrow lane still fires its own flushes', async () => {
        // GM census: a zero-edit open never queues, so both unload lanes are silent.
        const gm = setup();
        await flush();
        dispatchPageHide();
        gm.unmount();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        expect(mapsService.saveMapDataKeepalive).not.toHaveBeenCalled();
        expect(gm.result.current.saveFailed).toBe(false);

        // Visitor regression pins (the restructured handler keeps both narrow
        // flushes): each in its OWN render, matching the main file's pins.
        const unmountRide = setup({ isLocalhost: false });
        await flush();
        act(() => { unmountRide.result.current.updatePlayers([tok(0)]); });
        unmountRide.unmount();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, {
            ...TOWN, players: [tok(0)],
        });

        vi.clearAllMocks();
        const pagehideRide = setup({ isLocalhost: false });
        await flush();
        act(() => { pagehideRide.result.current.updatePlayers([tok(0)]); });
        dispatchPageHide();
        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapDataKeepalive).toHaveBeenCalledWith(CAMPAIGN, MAP, {
            ...TOWN, players: [tok(0)],
        });
        pagehideRide.unmount();
    });
});