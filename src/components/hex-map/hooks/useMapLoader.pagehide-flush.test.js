// @maintained-by-ai 2026-12-05
/**
 * Lane: hex map loader — pagehide keepalive flush (bug-hex-map-unload-drops-
 * pending-autosave, hex twin of the indoor backlog 2026-11-24 QE law).
 *
 * Live fingerprint (2026-12-05): marching-order flip + reload at ~350 ms →
 * disk kept the OLD order. The hex lane's only flushes were the 1 s debounce
 * and the SPA unmount, so a reload/tab-close inside the debounce window
 * silently dropped the pending document — on the shared travel doc that rolls
 * back party position/marching order for every connected tab. The `pagehide`
 * listener must push the pending dirty doc through the unload-twin keepalive
 * PUT lane (mapsService.saveMapDataKeepalive — the SAME lane the indoor board
 * rides), stay SILENT when nothing is dirty (zero extra traffic on an idle
 * mount + reload), and stay idempotent with the debounce/unmount flushes (a
 * doc already flushed must never double-PUT on pagehide).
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

    it('is idempotent: consume + baseline move means a second pagehide (and the elapsed debounce) write nothing', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();

        editWithinDebounce(result);
        dispatchPageHide();
        expect(keepaliveSpy).toHaveBeenCalledTimes(1);

        dispatchPageHide();
        await act(async () => { vi.advanceTimersByTime(3000); });
        expect(keepaliveSpy).toHaveBeenCalledTimes(1);
        expect(saveMapDataSpy).not.toHaveBeenCalled();
    });

    it('issues ZERO pagehide traffic when nothing is dirty (idle mount + reload network census)', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();

        dispatchPageHide();

        expect(keepaliveSpy).not.toHaveBeenCalled();
        expect(saveMapDataSpy).not.toHaveBeenCalled();
        expect(result.current.saveFailed).toBe(false);
    });

    it('does not double-PUT when the 1 s debounce already flushed before the reload', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();

        act(() => result.current.setPois(OUTDOOR_DOC.pois.map(p => ({ ...p, visible: false }))));
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

        dispatchPageHide();
        expect(keepaliveSpy).not.toHaveBeenCalled();
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    });

    it('unmounting removes the pagehide listener (no stale-hook flushes after SPA navigation)', async () => {
        const { result, unmount } = renderHexLoader();
        await loadQuiet();

        editWithinDebounce(result);
        unmount();
        // The unmount flush consumed the pending doc through the NORMAL lane.
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

        dispatchPageHide();
        expect(keepaliveSpy).not.toHaveBeenCalled();
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    });
});
