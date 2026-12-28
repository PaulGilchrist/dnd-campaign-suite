// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:09:50
/**
 * Lane: hex map loader — cross-shape save guard on the hex→indoor POI-entry
 * switch (bug 2026-10-30).
 *
 * Live fingerprint: entering a POI's linked INDOOR map while the hex editor
 * still held a dirty OUTDOOR document. The load effect re-armed for the
 * indoor map, applyExistingMap re-claimed hexMapNameRef (so the name guard
 * legitimately passed), and HexMap's view-normalize layout effect (stale
 * needsResetViewRef → zoom/pan rewrite) then dirtied the just-seeded baseline
 * — queueing a players-less outdoor envelope under the INDOOR URL. The server
 * players guard 400'd it (data safe, guaranteed console trio per entry).
 *
 * Contract locked here: while the loaded document is not type 'outdoor', the
 * persistence effect queues NOTHING; an outdoor document queued BEFORE the
 * switch still flushes to its OWN URL (debounce flush and unmount flush).
 *
 * Lane map: plain same-map autosave persistence is owned by
 * useMapLoader.api.test.js (setter-persist census + the outdoor→outdoor
 * in-place switch arm); the cross-shape (outdoor↔indoor) guard and the
 * pre-switch queued document's flush seams live ONLY here.
 *
 * Conventions mirror src/components/map/hooks/useMapLoader.test.js (fake
 * timers, mapsService spies, flush semantics of the 1s autosave debounce).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { hexGridPixelBounds, clampHexPan } from '../../../services/maps/hexViewMath.js';

const CAMPAIGN = 'test-campaign';
const OUTDOOR = 'qa-hex-fix';
const INDOOR = 'battle-arena';
const CHARACTERS = [{ name: 'Thorin', class: 'Fighter' }];

// Fully-settled outdoor document (real-config grid 30): pan stored at the
// loader's mount clamp point, defaults present — a zero-edit open writes
// NOTHING, so every save observed in this lane's tests is one the test caused
// (backlog 2026-11-12 VX zero-write contract).
const SETTLED_PAN = clampHexPan(hexGridPixelBounds(26, 30), 2, -100, -50);
const OUTDOOR_DOC = {
    type: 'outdoor',
    displayName: 'QA Hex Fix',
    gridSize: 30,
    hexCols: 26,
    miPerHex: 6,
    terrain: { '10,15': 'plains' },
    rivers: [],
    roads: [],
    pois: [{ id: 'poi-arena', type: 'dungeon', col: 11, row: 15, visible: true, linkedMap: 'battle-arena.json' }],
    placedEncounters: [],
    zoom: 2,
    panX: SETTLED_PAN.x,
    panY: SETTLED_PAN.y,
    marchingOrder: ['Thorin'],
    partyPosition: { col: 30, row: 15 },
    weather: null,
    travelState: null,
};

// Indoor document as stored: zero pan (isOldDefault → the component's
// needsResetView lane fires after adoption) and a players array the outdoor
// envelope builder can never carry.
const INDOOR_DOC = {
    type: 'indoor',
    displayName: 'Battle Arena',
    gridSize: 20,
    walls: [],
    placedItems: [],
    items: [],
    players: [{ name: 'Thorin' }],
    revealed: [],
    terrain: {},
    pois: [],
    zoom: 2,
    panX: 0,
    panY: 0,
};

describe('hex useMapLoader — hex→indoor POI-entry switch (mis-targeted save guard)', () => {
    let loadMapDataSpy;
    let saveMapDataSpy;
    let consoleErrorSpy;

    beforeEach(() => {
        vi.useFakeTimers();
        loadMapDataSpy = vi.spyOn(mapsService, 'loadMapData').mockResolvedValue(OUTDOOR_DOC);
        saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const renderHexLoader = (mapName = OUTDOOR) =>
        renderHook(
            (props) => useMapLoader(props.campaignName, props.mapName, CHARACTERS),
            { initialProps: { campaignName: CAMPAIGN, mapName } },
        );

    // Settle an in-flight load (microtasks only — no debounce advance).
    const settleLoad = async () => {
        await act(async () => {});
    };

    // HexMap's post-adoption view normalization (needsResetViewRef →
    // centerView(2)): exactly the churn that dirtied the baseline pre-fix.
    const normalizeView = (result) => {
        act(() => {
            result.current.setZoom(2);
            result.current.setPanX(617.04);
            result.current.setPanY(198.75);
        });
    };

    const enterIndoor = async ({ result, rerender }) => {
        loadMapDataSpy.mockResolvedValue(INDOOR_DOC);
        rerender({ campaignName: CAMPAIGN, mapName: INDOOR });
        await settleLoad();
        normalizeView(result);
    };

    const savesTo = (mapName) =>
        saveMapDataSpy.mock.calls.filter(([, name]) => name === mapName);

    it('a dirty outdoor document queued before the switch flushes to its OWN URL and is never PUT to the indoor map', async () => {
        const { result, rerender } = renderHexLoader();
        await settleLoad();

        // Real outdoor edit (POI Hide): queues under the outdoor name, inside
        // the 1s debounce window…
        act(() => result.current.setPois(OUTDOOR_DOC.pois.map((p) => ({ ...p, visible: false }))));

        // …then the GM enters the linked indoor map before the debounce fires.
        await enterIndoor({ result, rerender });

        await act(async () => { vi.advanceTimersByTime(1500); });

        // Exactly ONE save: the outdoor edit under the outdoor name, carrying
        // the outdoor bytes — zero traffic addressed to the indoor URL.
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        expect(savesTo(INDOOR)).toHaveLength(0);
        expect(savesTo(OUTDOOR)).toHaveLength(1);
        const [, , payload] = saveMapDataSpy.mock.calls[0];
        expect(payload.type).toBe('outdoor');
        expect(payload.pois[0].visible).toBe(false);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it('a zero-edit indoor entry writes NOTHING even after the post-adoption view normalization churns', async () => {
        const { result, rerender } = renderHexLoader();
        await settleLoad();

        await enterIndoor({ result, rerender });
        // Precondition pin: the indoor document was ADOPTED (name guard passes
        // legitimately) — so the SHAPE guard is the only thing standing
        // between the churn below and a mis-targeted PUT.
        expect(result.current.mapData.type).toBe('indoor');

        await act(async () => { vi.advanceTimersByTime(3000); });

        expect(saveMapDataSpy).not.toHaveBeenCalled();
    });

    it('the unmount flush still lands the pre-switch outdoor edit under the old captured name', async () => {
        const { result, rerender, unmount } = renderHexLoader();
        await settleLoad();

        act(() => result.current.setPois(OUTDOOR_DOC.pois.map((p) => ({ ...p, visible: false }))));
        await enterIndoor({ result, rerender });

        // HexMap unmounts (indoor editor takes over) before the debounce elapses.
        unmount();

        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        expect(saveMapDataSpy).toHaveBeenCalledWith(
            CAMPAIGN,
            OUTDOOR,
            expect.objectContaining({ type: 'outdoor' }),
        );
        // The flushed bytes are the QUEUED pre-switch outdoor document (user
        // edit intact) — never a re-derived post-switch envelope.
        const [, , payload] = saveMapDataSpy.mock.calls[0];
        expect(payload.pois[0].visible).toBe(false);
        expect(savesTo(INDOOR)).toHaveLength(0);
    });
});
