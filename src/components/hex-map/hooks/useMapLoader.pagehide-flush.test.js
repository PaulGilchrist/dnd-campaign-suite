// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Lane: hex map loader — pagehide keepalive flush (bug-hex-map-unload-drops-
 * pending-autosave, hex twin of the indoor backlog 2026-11-24 QE law).
 *
 * Live fingerprint (2026-12-05): marching-order flip + reload at ~350 ms →
 * disk kept the OLD order. The hex lane's only flushes were the 1 s debounce
 * and the SPA unmount, so a reload/tab-close inside the debounce window
 * silently dropped the pending document — on the shared travel doc that rolls
 * back party position/marching order for every connected tab.
 *
 * Four laws pinned here (the flush effect, useMapLoader.js):
 *  1. pagehide inside the debounce window pushes the pending dirty doc
 *     through the unload-twin keepalive PUT lane (mapsService.
 *     saveMapDataKeepalive — the SAME lane the indoor board rides) with the
 *     NEW bytes; the normal lane is untouched.
 *  2. A consumed doc is never re-flushed by ANY lane: debounce flush ⇒
 *     pagehide silent; pagehide flush ⇒ second pagehide + elapsed debounce
 *     silent.
 *  3. Clean mount + reload: ZERO pagehide traffic (idle network census).
 *  4. SPA unmount lands the pending edit through the NORMAL lane (a
 *     navigation never fires pagehide), and the tab stays silent afterwards.
 *
 * Authored debounce timers = permitted save-debounce category (No-Game-Timers
 * allowlist); vi.useFakeTimers flushed deterministically like the sibling
 * useMapLoader.indoor-switch.test.js. jsdom has no PageTransitionEvent, so the
 * harness dispatches a plain Event('pagehide') — the listener only cares
 * about type.
 *
 * Sibling lanes (NOT re-pinned here): failure ladder + strip →
 * useMapLoader.save-failure-retry.test.js; envelope persistence census →
 * useMapLoader.api.test.js; create lane → useMapLoader.createNew.test.js.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { hexGridPixelBounds, clampHexPan } from '../../../services/maps/hexViewMath.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'qa-hex-flush';
const CHARACTERS = [{ name: 'Thorin' }];

// Fully-settled outdoor document (real-config grid 30, pan stored at the
// loader's mount clamp point, every adoption default present, fit stamped): a
// zero-edit open writes NOTHING, so every save observed here is one the test
// caused (backlog 2026-11-12 VX zero-write contract).
const SETTLED_PAN = clampHexPan(hexGridPixelBounds(26, 30), 2, -100, -50);
const OUTDOOR_DOC = {
    type: 'outdoor',
    displayName: 'QA Hex Flush',
    gridSize: 30,
    hexCols: 26,
    terrain: { '10,15': 'plains' },
    rivers: [],
    roads: [],
    pois: [{ id: 'poi-1', name: 'Watchtower', col: 11, row: 15, visible: true }],
    placedEncounters: [],
    zoom: 2,
    panX: SETTLED_PAN.x,
    panY: SETTLED_PAN.y,
    marchingOrder: ['Thorin'],
    partyPosition: { col: 30, row: 15 },
    weather: null,
    travelState: null,
};

const dispatchPageHide = () => {
    act(() => {
        window.dispatchEvent(new Event('pagehide'));
    });
};

describe('hex useMapLoader — pagehide keepalive flush', () => {
    let saveMapDataSpy;
    let keepaliveSpy;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(mapsService, 'loadMapData').mockResolvedValue(OUTDOOR_DOC);
        saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
        keepaliveSpy = vi.spyOn(mapsService, 'saveMapDataKeepalive').mockResolvedValue({});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const renderHexLoader = () =>
        renderHook(() => useMapLoader(CAMPAIGN, MAP, CHARACTERS));

    // Settle the mount load (dirty gate ⇒ zero writes on a clean open) without
    // leaving anything queued, so later assertions see only flush-driven calls.
    const loadQuiet = async () => {
        await act(async () => { vi.advanceTimersByTime(1500); });
        expect(saveMapDataSpy).not.toHaveBeenCalled();
        expect(keepaliveSpy).not.toHaveBeenCalled();
    };

    // Mirrors the marching-order editor's flip-commit: one state edit queues
    // the dirty doc; the 1 s debounce has NOT fired yet.
    const editWithinDebounce = (result) => {
        act(() => result.current.setPois(OUTDOOR_DOC.pois.map(p => ({ ...p, visible: false }))));
        act(() => { vi.advanceTimersByTime(350); });
    };

    it('flushes the pending dirty doc through the keepalive lane when pagehide fires inside the debounce window (mid-edit reload)', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();

        editWithinDebounce(result);
        // Still inside the debounce window: nothing has hit the normal PUT lane.
        expect(saveMapDataSpy).not.toHaveBeenCalled();

        dispatchPageHide();

        expect(keepaliveSpy).toHaveBeenCalledTimes(1);
        expect(keepaliveSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({
            type: 'outdoor',
            pois: [expect.objectContaining({ visible: false })],
        }));
        expect(saveMapDataSpy).not.toHaveBeenCalled();
    });

    it('never re-flushes a consumed doc: a debounce-flushed doc survives a pagehide, and a pagehide-flushed doc survives a second pagehide + the elapsed debounce', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();

        // Normal-lane (debounce) flush consumes the pending doc…
        act(() => result.current.setPois(OUTDOOR_DOC.pois.map(p => ({ ...p, visible: false }))));
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

        // …so a reload now finds nothing pending.
        dispatchPageHide();
        expect(keepaliveSpy).not.toHaveBeenCalled();

        // A fresh edit claimed by pagehide rides the keepalive lane with the
        // NEW bytes; a second pagehide (and any elapsed debounce) never re-PUTs.
        act(() => result.current.setPois([]));
        dispatchPageHide();
        expect(keepaliveSpy).toHaveBeenCalledTimes(1);
        expect(keepaliveSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({ pois: [] }));

        dispatchPageHide();
        await act(async () => { vi.advanceTimersByTime(3000); });
        expect(keepaliveSpy).toHaveBeenCalledTimes(1);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    });

    it('issues ZERO pagehide traffic when nothing is dirty (idle mount + reload network census)', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();

        dispatchPageHide();

        expect(keepaliveSpy).not.toHaveBeenCalled();
        expect(saveMapDataSpy).not.toHaveBeenCalled();
        expect(result.current.saveFailed).toBe(false);
    });

    it('SPA unmount flushes the pending edit through the NORMAL lane, and the tab stays silent to pagehide afterwards', async () => {
        const { result, unmount } = renderHexLoader();
        await loadQuiet();

        editWithinDebounce(result);
        unmount();
        // The unmount flush is the last seam on SPA navigation (pagehide never
        // fires): it lands the pending doc through the normal PUT lane.
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        expect(keepaliveSpy).not.toHaveBeenCalled();

        // A stale listener could only ever re-PUT a consumed doc: silence both ways.
        dispatchPageHide();
        expect(keepaliveSpy).not.toHaveBeenCalled();
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    });
});