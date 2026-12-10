// @maintained-by-ai
// usePoiStoryData (map-campaign-weave §2-3) — the four board-lane loader
// contract: mount load of all four whitelisted lanes, the <kind>-list SSE
// frame → re-fetch-the-changed-lane liveness (QuestBoard precedent — refetch,
// never merge the frame row), fail-soft per lane, and the campaign-switch
// reset. The frames themselves ride the ONE shared SSE connection (HexMap's
// existing handleSSEEvent funnels them in — one-connection law).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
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

describe('usePoiStoryData — mount load', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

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

describe('usePoiStoryData — SSE lane-frame liveness', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a quests-list frame re-fetches ONLY the quests lane (the QuestBoard refetch precedent)', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));
        vi.clearAllMocks();
        loadQuestBoard.mockResolvedValue([{ id: 'q-1', status: 'completed' }]);

        result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` });

        await waitFor(() => expect(result.current.lanes.quests[0].status).toBe('completed'));
        expect(loadQuestBoard).toHaveBeenCalledTimes(1);
        expect(loadSettlementBoard).not.toHaveBeenCalled();
        expect(loadNpcBoard).not.toHaveBeenCalled();
        expect(loadFactionStandings).not.toHaveBeenCalled();
    });

    it.each([
        ['settlements', loadSettlementBoard],
        ['npcs', loadNpcBoard],
        ['factions', loadFactionStandings],
    ])('a %s-list frame refreshes its own lane', async (lane, loader) => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.settlements).toHaveLength(1));
        vi.clearAllMocks();

        result.current.handleLaneFrame({ key: `${lane}-list-${CAMPAIGN}` });

        await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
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

describe('usePoiStoryData — campaign switch', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('switching campaigns resets the lanes and reloads for the new campaign', async () => {
        const { result, rerender } = renderHook(({ campaign }) => usePoiStoryData(campaign), {
            initialProps: { campaign: 'campaign-a' },
        });
        await waitFor(() => expect(loadSettlementBoard).toHaveBeenCalledWith('campaign-a'));

        rerender({ campaign: 'campaign-b' });
        await waitFor(() => expect(loadSettlementBoard).toHaveBeenCalledWith('campaign-b'));
        // The new campaign's rows land through the same lane shape.
        await waitFor(() => expect(result.current.lanes.settlements).toEqual([{ name: 'Ironhaven' }]));
    });
});