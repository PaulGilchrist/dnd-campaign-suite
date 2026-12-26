// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/*
 * useMapLoader — mount-fit stamp lane (fitVersion law, YG backlog 2026-11-16,
 * owner Option B: the STORED view is CANONICAL).
 *
 * Owns here the legs of the law no sibling file pins:
 * - heldFitVersion reports the doc's RAW stored stamp (null when absent) —
 *   the hook's only contract with the board's mount-fit decision;
 * - the claim leg: claimMountFitStamp (HexMap's fit pass calls it the instant
 *   the fit lands) earns exactly ONE flush persisting view + fresh
 *   HEX_FIT_VERSION together, carried generation keys intact — for both
 *   stamp-less and stale docs (it.each);
 * - the negative: without a claim nothing ever grows the stamp key (the stamp
 *   rides the fit, it is never inferred from view bytes);
 * - an in-place map switch re-decides from the NEW doc — a stale B stays
 *   armable and only B's URL is ever written.
 *
 * NOT owned here (covered stronger elsewhere — do not duplicate): the
 * zero-PUT dwell of a stamped settled mount and the fitVersion CARRY through
 * deliberate pan/zoom and party-travel write envelopes are both pinned by
 * exact full-snapshot matches in useMapLoader.api.test.js. The fit-geometry
 * half (fitHexView itself) lives in src/services/maps/hexViewMath.test.js;
 * the board-pass decision half — stamped → no fit, unstamped/stale → fit +
 * claim — lives in HexMap.mount-fit.test.jsx. jsdom never fits against fake
 * dimensions (playbook §632), so this file pins the claim/envelope legs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useMapLoader from './useMapLoader.js';
import { HEX_FIT_VERSION } from '../../../services/maps/hexViewMath.js';

// Fake only the transport seam and the numeric config fixtures (mirrors
// useMapLoader.api.test.js — hexViewMath reads HEX_SIZE, so any outdoorConfig
// mock on this chain MUST carry it); the hook's state/persistence logic runs
// for real.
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
import { hexGridPixelBounds, clampHexPan } from '../../../services/maps/hexViewMath.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

// Autosave coalescing window (1s) + margin — mirrors useMapLoader.api.test.js.
const settleAutosave = async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1300)); });
};

const characters = [{ name: 'Thorin' }];

// Fully-settled view bytes for the fixture grid (pan exactly where the
// loader's settle-at-mount clamp puts it): a mount of this doc normalizes to
// itself, so any write observed below is earned by the STAMP or a real edit,
// never by view settling.
const SETTLED_PAN = clampHexPan(hexGridPixelBounds(10, 12), 3, 40, 60);

const settledDoc = (stamps = {}) => ({
    type: 'outdoor',
    displayName: 'Frostpeak Wilderness',
    terrain: { '1,1': 'hills' },
    rivers: [],
    roads: [],
    pois: [],
    gridSize: 12,
    hexCols: 10,
    miPerHex: 6,
    zoom: 3,
    panX: SETTLED_PAN.x,
    panY: SETTLED_PAN.y,
    marchingOrder: [],
    partyPosition: { col: 7, row: 3 },
    weather: null,
    travelState: null,
    ...stamps,
});

const renderLoadedMap = async (doc) => {
    mapsService.loadMapData.mockResolvedValue(doc);
    const utils = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
    await waitFor(() => expect(utils.result.current.loading).toBe(false));
    return utils;
};

describe('useMapLoader - mount-fit stamp (fitVersion law)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('stamped doc: heldFitVersion reports the stored stamp verbatim', async () => {
        const { result } = await renderLoadedMap(settledDoc({ fitVersion: HEX_FIT_VERSION }));

        // The RAW stamp is the hook's only contract with HexMap's mount-fit
        // pass (that pass mocks the loader, so nothing else pins the report).
        // The zero-PUT dwell of this mount is pinned by
        // useMapLoader.api.test.js ("zero-edit opens of a fully-settled doc
        // emit ZERO PUTs, on every mount").
        expect(result.current.heldFitVersion).toBe(HEX_FIT_VERSION);
    });

    it.each([
        { label: 'stamp-less', stamps: {}, held: null, carried: {} },
        {
            label: 'stale-stamped',
            stamps: { fitVersion: 0, seed: 7, generationOpts: { mode: 'terrain' } },
            held: 0,
            carried: { seed: 7, generationOpts: { mode: 'terrain' } },
        },
    ])('$label doc: the mount-fit claim restamps to HEX_FIT_VERSION in ONE whole-doc write, carried keys intact',
        async ({ stamps, held, carried }) => {
            const { result } = await renderLoadedMap(settledDoc(stamps));

            // The held stamp reports the doc's RAW stored value — null when
            // absent, the stale number when present.
            expect(result.current.heldFitVersion).toBe(held);

            // jsdom never runs the board fit (fake dimensions);
            // claimMountFitStamp is the witness the HexMap view pass calls the
            // moment a real fit lands (HexMap.mount-fit.test.jsx pins the fit
            // itself).
            act(() => { result.current.claimMountFitStamp(); });
            await settleAutosave();

            expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
            const body = mapsService.saveMapData.mock.calls[0][2];
            expect(body.fitVersion).toBe(HEX_FIT_VERSION);
            // Generation keys already in the carried copy survive the restamp —
            // the claim mutates the carried stamp, it never replaces it.
            for (const [key, value] of Object.entries(carried)) {
                expect(body[key]).toEqual(value);
            }
        });

    it('no claim, no stamp: an unclaimed unstamped doc never grows the fitVersion key', async () => {
        const { result } = await renderLoadedMap(settledDoc());

        act(() => { result.current.setWeather('rain'); });
        await settleAutosave();

        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const body = mapsService.saveMapData.mock.calls[0][2];
        expect('fitVersion' in body).toBe(false);
    });

    it('an in-place map switch re-decides from the NEW doc (stale B stays armable, only B is written)', async () => {
        mapsService.loadMapData.mockImplementation((_c, name) =>
            Promise.resolve(name === MAP
                ? settledDoc({ fitVersion: HEX_FIT_VERSION })
                : settledDoc()));
        const utils = renderHook(({ mapName }) => useMapLoader(CAMPAIGN, mapName, characters),
            { initialProps: { mapName: MAP } });
        await waitFor(() => expect(utils.result.current.loading).toBe(false));
        expect(utils.result.current.heldFitVersion).toBe(HEX_FIT_VERSION);

        utils.rerender({ mapName: 'map-b' });
        await waitFor(() => expect(utils.result.current.loading).toBe(false));
        // The switch re-decides from B's bytes: A's stamp does not survive the
        // swap, so B (stamp-less) is armable for a fresh fit + claim.
        expect(utils.result.current.heldFitVersion).toBeNull();

        act(() => { utils.result.current.claimMountFitStamp(); });
        await settleAutosave();
        // B's zero-edit mount wrote nothing; the claim's single flush targets
        // B's URL with the CURRENT constant.
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData.mock.calls[0][1]).toBe('map-b');
        expect(mapsService.saveMapData.mock.calls[0][2].fitVersion).toBe(HEX_FIT_VERSION);
    });
});
