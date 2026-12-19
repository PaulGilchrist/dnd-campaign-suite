// @maintained-by-ai 2026-12-10
// usePoiStoryData — the four board-lane loader contract: mount load of all
// whitelisted lanes, `<kind>-list` SSE frame → refetch-the-changed-lane
// liveness (QuestBoard precedent — refetch, never merge the frame row),
// fail-soft per lane, and campaign-switch reset + late-resolve guard. The
// frames ride the ONE shared SSE connection (HexMap's handleSSEEvent funnels
// them in — one-connection law).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import usePoiStoryData from './usePoiStoryData.js';

vi.mock('../../../services/campaign/settlementsService.js', () => ({
    loadSettlementBoard: vi.fn(() => Promise.resolve([{ name: 'Ironhaven' }])),
}));
vi.mock('../../../services/npcs/npcsService.js', () => ({
    loadNpcBoard: vi.fn(() => Promise.resolve([{ name: 'Marta', attitude: 'positive' }])),
}));
vi.mock('../../../services/campaign/questsService.js', () => ({
    loadQuestBoard: vi.fn(() => Promise.resolve([{ id: 'q-1', status: 'active' }])),
}));
vi.mock('../../../services/campaign/factionsService.js', () => ({
    loadFactionStandings: vi.fn(() => Promise.resolve([{ id: 'f-1', name: 'Consortium' }])),
}));

import { loadSettlementBoard } from '../../../services/campaign/settlementsService.js';
import { loadNpcBoard } from '../../../services/npcs/npcsService.js';
import { loadQuestBoard } from '../../../services/campaign/questsService.js';
import { loadFactionStandings } from '../../../services/campaign/factionsService.js';

const CAMPAIGN = 'test-campaign';

beforeEach(() => {
    vi.clearAllMocks();
});

describe('usePoiStoryData — mount load', () => {
    it('loads all four whitelisted lanes on mount', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        expect(loadSettlementBoard).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadNpcBoard).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadQuestBoard).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadFactionStandings).toHaveBeenCalledWith(CAMPAIGN);
        expect(result.current.lanes).toEqual({
            settlements: [{ name: 'Ironhaven' }],
            npcs: [{ name: 'Marta', attitude: 'positive' }],
            quests: [{ id: 'q-1', status: 'active' }],
            factions: [{ id: 'f-1', name: 'Consortium' }],
        });
    });

    it('a failed lane stays empty while the others load (fail-soft — the popover omits the section)', async () => {
        loadSettlementBoard.mockRejectedValueOnce(new Error('board down'));
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        expect(result.current.lanes.settlements).toEqual([]);
        expect(result.current.lanes.npcs).toHaveLength(1);
    });
});

describe('usePoiStoryData — campaign switch', () => {
    it('switching campaigns reloads the lanes for the new campaign and a late load from the superseded one never lands', async () => {
        let settleA;
        loadSettlementBoard.mockImplementationOnce(() => new Promise((resolve) => { settleA = resolve; }));
        const { result, rerender } = renderHook(({ campaign }) => usePoiStoryData(campaign), {
            initialProps: { campaign: 'campaign-a' },
        });
        rerender({ campaign: 'campaign-b' });
        await waitFor(() => expect(loadSettlementBoard).toHaveBeenLastCalledWith('campaign-b'));

        // The new campaign's rows land through the same lane shape.
        await waitFor(() => expect(result.current.lanes.npcs).toHaveLength(1));
        expect(result.current.lanes.settlements).toEqual([{ name: 'Ironhaven' }]);

        // A superseded campaign's in-flight load resolving late is discarded —
        // it must not clobber the new campaign's rows.
        settleA([{ name: 'Stalehaven' }]);
        await waitFor(() => expect(loadSettlementBoard).toHaveBeenCalledTimes(2));
        expect(result.current.lanes.settlements).toEqual([{ name: 'Ironhaven' }]);
    });
});

// What each lane's refetch resolves to — distinct per lane so the frame's
// target lane is the only one whose rows can change.
const REFRESHED_ROWS = {
    settlements: [{ name: 'Steelmarsh' }],
    npcs: [{ name: 'Marta', attitude: 'hostile' }],
    quests: [{ id: 'q-1', status: 'completed' }],
    factions: [{ id: 'f-1', name: 'Consortium', standing: -1 }],
};

describe('usePoiStoryData — SSE lane-frame liveness', () => {
    it.each([
        ['settlements', loadSettlementBoard],
        ['npcs', loadNpcBoard],
        ['quests', loadQuestBoard],
        ['factions', loadFactionStandings],
    ])('a %s-list frame re-fetches ONLY that lane (the QuestBoard refetch precedent)', async (lane, loader) => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes[lane]).toHaveLength(1));
        vi.clearAllMocks();
        loader.mockResolvedValueOnce(REFRESHED_ROWS[lane]);

        result.current.handleLaneFrame({ key: `${lane}-list-${CAMPAIGN}` });

        // The changed lane's new rows land through a refetch — the frame row
        // is never merged in directly.
        await waitFor(() => expect(result.current.lanes[lane]).toEqual(REFRESHED_ROWS[lane]));
        expect(loader).toHaveBeenCalledTimes(1);
        expect(loader).toHaveBeenCalledWith(CAMPAIGN);
        // The other lanes are untouched by the frame.
        for (const [other, otherLoader] of Object.entries({
            settlements: loadSettlementBoard, npcs: loadNpcBoard,
            quests: loadQuestBoard, factions: loadFactionStandings,
        })) {
            if (other !== lane) expect(otherLoader).not.toHaveBeenCalled();
        }
    });

    it('frames for other campaigns / other lanes / non-list keys are inert', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));
        vi.clearAllMocks();

        result.current.handleLaneFrame({ key: `quests-list-other-campaign` });
        result.current.handleLaneFrame({ key: `map-data-${CAMPAIGN}-test-map` });
        result.current.handleLaneFrame(null);
        result.current.handleLaneFrame({});

        expect(loadQuestBoard).not.toHaveBeenCalled();
        expect(loadSettlementBoard).not.toHaveBeenCalled();
    });
});

// Same-campaign overlap (SESSION 21 addendum 9 ruling — the per-lane
// request-generation counters): loadedCampaignRef discriminates campaign
// IDENTITY, but two overlapping reads for the SAME campaign (back-to-back
// list frames on one lane, a frame racing the mount board load) share the
// name — the earlier-issued, slower response can still win by resolution
// order. The LATEST ISSUED read per lane wins, regardless of resolution
// order.
describe('usePoiStoryData — same-campaign overlap (request-generation guard)', () => {
    it('two overlapping same-lane refreshes: the earlier-issued slower refetch never lands after the latest', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        // Back-to-back quests-list frames → two overlapping quests reads.
        // The LATEST read carries the completed status; the earlier-issued
        // read (still in flight) carries the older active status.
        let resolveFirst;
        loadQuestBoard
            .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
            .mockResolvedValueOnce([{ id: 'q-1', status: 'completed' }]);
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        await waitFor(() => expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed' }]));
        expect(loadQuestBoard).toHaveBeenCalledTimes(3);

        // The earlier-issued refetch lands LAST with the older rows: the
        // generation guard discards it — stale quest rows never overwrite.
        await act(async () => { resolveFirst([{ id: 'q-1', status: 'active' }]); });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed' }]);
    });

    it('an earlier-issued refetch that resolves FIRST is still superseded — the stale rows never paint', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        // Two overlapping reads, BOTH controlled: the earlier-issued one
        // resolves first — the generation guard must still refuse it (the
        // latest read is already current).
        let resolveFirst;
        let resolveSecond;
        loadQuestBoard
            .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
            .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });

        await act(async () => {
            resolveFirst([{ id: 'q-1', status: 'active', stale: true }]);
        });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'active' }]);

        // The latest read then lands and applies.
        await act(async () => {
            resolveSecond([{ id: 'q-1', status: 'completed' }]);
        });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed' }]);
    });

    it('a refreshLane issued during the mount board load supersedes that lane; the other lanes still mount', async () => {
        // The settlements leg of the mount load is slow; the other three
        // resolve immediately.
        let resolveSettlements;
        loadSettlementBoard
            .mockImplementationOnce(() => new Promise((resolve) => { resolveSettlements = resolve; }))
            .mockResolvedValueOnce([{ name: 'Freshhaven' }]);

        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));

        // A settlements frame arrives WHILE the mount board load is in
        // flight — the refetch supersedes the mount's settlements leg.
        act(() => { result.current.handleLaneFrame({ key: `settlements-list-${CAMPAIGN}` }); });
        // The superseding read lands first with fresh rows.
        await waitFor(() => expect(result.current.lanes.settlements).toEqual([{ name: 'Freshhaven' }]));

        // The mount's slow settlements leg now lands with its older rows:
        // that lane is superseded (keeps the fresh rows) while the other
        // three lanes still mount from the board load.
        await act(async () => { resolveSettlements([{ name: 'Oldhaven' }]); });
        expect(result.current.lanes).toEqual({
            settlements: [{ name: 'Freshhaven' }],
            npcs: [{ name: 'Marta', attitude: 'positive' }],
            quests: [{ id: 'q-1', status: 'active' }],
            factions: [{ id: 'f-1', name: 'Consortium' }],
        });
    });
});