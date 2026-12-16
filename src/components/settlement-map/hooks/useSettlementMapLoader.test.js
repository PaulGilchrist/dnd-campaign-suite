// @maintained-by-ai 2026-12-16
// Settlement loader persistence laws (settlement-maps plan §3.3): the zero-edit
// open writes NOTHING (stored bytes ARE the dirty baseline), the GM edit rides
// ONE debounced whole-doc PUT, visitors never write from this lane, the SSE
// frame adopts AND re-baselines (no echo re-PUT), and a failed PUT keeps the
// document queued behind the MapSaveStatus Retry chokepoint.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as mapsService from '../../../services/maps/mapsService.js';
import useSettlementMapLoader from './useSettlementMapLoader.js';

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(),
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

beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mapsService.loadMapData.mockResolvedValue(TOWN);
    mapsService.saveMapData.mockResolvedValue({ message: 'Map saved successfully' });
});

afterEach(() => {
    vi.useRealTimers();
});

describe('useSettlementMapLoader — load', () => {
    it('adopts the stored document as state AND as the dirty baseline', async () => {
        const { result } = setup();
        expect(result.current.loading).toBe(true);
        await flush();

        expect(result.current.loading).toBe(false);
        expect(result.current.mapData).toEqual(TOWN);
        expect(result.current.loadError).toBeNull();
    });

    it('a zero-edit open writes NOTHING (the settled-compare law)', async () => {
        setup();
        await flush();
        act(() => { vi.advanceTimersByTime(5000); });
        await flush();

        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('a rejected load surfaces the error face state, not a crash', async () => {
        mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));
        const { result } = setup();
        await flush();

        expect(result.current.loading).toBe(false);
        expect(result.current.mapData).toBeNull();
        expect(result.current.loadError).toBe('Map not found');
    });
});

describe('useSettlementMapLoader — GM save lane', () => {
    it('an edit rides ONE debounced whole-doc PUT and claims the baseline', async () => {
        const { result } = setup();
        await flush();

        act(() => { result.current.setMapData({ ...TOWN, panX: 12 }); });
        act(() => { vi.advanceTimersByTime(999); });
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(1); });
        await flush();

        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, { ...TOWN, panX: 12 });

        // The claimed baseline keeps the settled document quiet.
        act(() => { vi.advanceTimersByTime(5000); });
        await flush();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    });

    it('a deep-equal edit is a no-op (the equality guard)', async () => {
        const { result } = setup();
        await flush();

        act(() => { result.current.setMapData({ ...TOWN }); });
        act(() => { vi.advanceTimersByTime(5000); });
        await flush();

        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('a failed PUT lights the strip, keeps the document queued, and Retry re-runs the chokepoint', async () => {
        mapsService.saveMapData.mockRejectedValueOnce(new Error('network down'));
        const { result } = setup();
        await flush();

        act(() => { result.current.setMapData({ ...TOWN, panX: 7 }); });
        act(() => { vi.advanceTimersByTime(1000); });
        await flush();

        expect(result.current.saveFailed).toBe(true);

        // Retry: the SAME queued bytes re-run the chokepoint; success clears.
        mapsService.saveMapData.mockResolvedValue({ message: 'ok' });
        await act(async () => { await result.current.flushSave(); });

        expect(result.current.saveFailed).toBe(false);
        expect(mapsService.saveMapData).toHaveBeenLastCalledWith(CAMPAIGN, MAP, { ...TOWN, panX: 7 });
    });

    it('visitors never write from this lane', async () => {
        const { result } = setup({ isLocalhost: false });
        await flush();

        act(() => { result.current.setMapData({ ...TOWN, panX: 3 }); });
        act(() => { vi.advanceTimersByTime(5000); });
        await flush();

        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });
});

describe('useSettlementMapLoader — SSE adoption', () => {
    it('adopts the map-data frame as state AND baseline (no echo re-PUT)', async () => {
        const { result } = setup();
        await flush();

        const adopted = { ...TOWN, buildings: [{ id: 'b1', type: 'inn', name: 'The Prancing Pony', x: 10, y: 28, w: 4, h: 3, rotation: 0, autoFacing: true, visible: true, linkedMap: null }] };
        act(() => {
            result.current.handleSSEEvent({ key: `map-data-${CAMPAIGN}-${MAP}`, data: adopted });
        });
        act(() => { vi.advanceTimersByTime(5000); });
        await flush();

        expect(result.current.mapData).toEqual(adopted);
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('ignores foreign keys', async () => {
        const { result } = setup();
        await flush();

        act(() => {
            result.current.handleSSEEvent({ key: 'map-data-other-campaign-phandalin', data: { ...TOWN, panX: 99 } });
        });

        expect(result.current.mapData).toEqual(TOWN);
    });
});
