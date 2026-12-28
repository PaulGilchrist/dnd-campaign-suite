// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:14:22
// usePoiStoryData — the board-lane loader contract: mount load of all
// whitelisted lanes, `<kind>-list` SSE frame → refetch-the-changed-lane
// liveness (QuestBoard precedent — refetch, never merge the frame row),
// fail-soft per lane (mount rejection + failed-refresh row retention), the
// GM-only dungeons/encounters gate (visitor ⇒ empty lane, never a fetch), and
// campaign-switch reset + late-resolve guard. The frames ride the ONE shared
// SSE connection (HexMap's handleSSEEvent funnels them in — one-connection law).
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
// GM-origin predicate (MusicPlayer.local-tracks.test.jsx idiom): the dungeons
// and encounters lanes are GM-only (dungeons-lane plan Phase 2;
// encounter-map-bindings Phase 2) — their story loaders gate on
// isLocalhostBrowser and unwrap { dungeons|encounters: [...] }. The holder
// defaults to the GM host so the mount tests exercise the fetch leg
// deterministically; the visitor face flips it.
const host = vi.hoisted(() => ({ localhost: true }));
vi.mock('../../../services/ui/isLocalhostBrowser.js', () => ({
    isLocalhostBrowser: () => host.localhost,
}));
vi.mock('../../../services/campaign/dungeonsService.js', () => ({
    loadDungeons: vi.fn(() => Promise.resolve({ dungeons: [] })),
}));
vi.mock('../../../services/encounters/encountersService.js', () => ({
    loadEncounters: vi.fn(() => Promise.resolve({ encounters: [] })),
}));

import { loadSettlementBoard } from '../../../services/campaign/settlementsService.js';
import { loadNpcBoard } from '../../../services/npcs/npcsService.js';
import { loadQuestBoard } from '../../../services/campaign/questsService.js';
import { loadFactionStandings } from '../../../services/campaign/factionsService.js';
import { loadDungeons } from '../../../services/campaign/dungeonsService.js';
import { loadEncounters } from '../../../services/encounters/encountersService.js';

const CAMPAIGN = 'test-campaign';

beforeEach(() => {
    vi.clearAllMocks();
    host.localhost = true;
});

describe('usePoiStoryData — mount load', () => {
    it('loads the four board lanes + the GM-only dungeons and encounters lanes on mount', async () => {
        // The GM host fetches the dungeons + encounters lanes; their
        // { dungeons|encounters: [...] } envelopes unwrap into the lane rows.
        loadDungeons.mockResolvedValueOnce({ dungeons: [{ id: 'd-1', name: 'Underdark' }] });
        loadEncounters.mockResolvedValueOnce({ encounters: [{ name: 'Goblin Ambush', effectiveXP: 300 }] });
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        expect(loadSettlementBoard).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadNpcBoard).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadQuestBoard).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadFactionStandings).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadDungeons).toHaveBeenCalledWith(CAMPAIGN);
        expect(loadEncounters).toHaveBeenCalledWith(CAMPAIGN);
        expect(result.current.lanes).toEqual({
            settlements: [{ name: 'Ironhaven' }],
            npcs: [{ name: 'Marta', attitude: 'positive' }],
            quests: [{ id: 'q-1', status: 'active' }],
            factions: [{ id: 'f-1', name: 'Consortium' }],
            dungeons: [{ id: 'd-1', name: 'Underdark' }],
            encounters: [{ name: 'Goblin Ambush', effectiveXP: 300 }],
        });
    });

    it('a visitor host never fetches the dungeons or encounters lanes — they stay honestly empty (GM-only faces)', async () => {
        host.localhost = false;
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        // The owner-ruling gate (dungeons-lane Phase 2, restated for the
        // encounters lane): a visitor fetch would surface the GM face, so the
        // hook must not issue it at all — the lanes stay empty and the
        // popover omits the sections.
        expect(loadDungeons).not.toHaveBeenCalled();
        expect(loadEncounters).not.toHaveBeenCalled();
        expect(result.current.lanes.dungeons).toEqual([]);
        expect(result.current.lanes.encounters).toEqual([]);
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
        await act(async () => { settleA([{ name: 'Stalehaven' }]); });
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

    it('an encounters-list frame re-fetches the encounters lane (the GM-only lane rides the same liveness)', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));
        vi.clearAllMocks();
        loadEncounters.mockResolvedValueOnce({ encounters: [{ name: 'Bridge Toll', effectiveXP: 0 }] });

        result.current.handleLaneFrame({ key: `encounters-list-${CAMPAIGN}` });

        // The changed lane's new rows land through a refetch — the frame row
        // is never merged in directly.
        await waitFor(() => expect(result.current.lanes.encounters).toEqual([{ name: 'Bridge Toll', effectiveXP: 0 }]));
        expect(loadEncounters).toHaveBeenCalledTimes(1);
        expect(loadEncounters).toHaveBeenCalledWith(CAMPAIGN);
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

    it('a failed lane refresh keeps the last rows (fail-soft — the service logged the failure)', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        // The frame's refetch rejects: the lane must keep the rows it already
        // had — the refreshLane .catch is the documented fail-soft contract.
        let rejectRefresh;
        loadQuestBoard.mockImplementationOnce(() => new Promise((_, reject) => { rejectRefresh = reject; }));
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        expect(loadQuestBoard).toHaveBeenCalledTimes(2);

        await act(async () => { rejectRefresh(new Error('board down')); });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'active' }]);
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
    it('two overlapping same-lane refreshes: the latest ISSUED read wins regardless of resolution order — earlier-issued rows never paint, in either order', async () => {
        const { result } = renderHook(() => usePoiStoryData(CAMPAIGN));
        await waitFor(() => expect(result.current.lanes.quests).toHaveLength(1));

        // ORDER 1 — the earlier-issued read is the SLOWER one: back-to-back
        // quests-list frames → reads #2 (controlled) and #3 (resolves with
        // the completed status). #3 lands first and applies; #2 then lands
        // LAST with the older active rows and must be discarded.
        let resolveSecond;
        loadQuestBoard
            .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }))
            .mockResolvedValueOnce([{ id: 'q-1', status: 'completed' }]);
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        await waitFor(() => expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed' }]));
        expect(loadQuestBoard).toHaveBeenCalledTimes(3);

        await act(async () => { resolveSecond([{ id: 'q-1', status: 'active' }]); });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed' }]);

        // ORDER 2 — the earlier-issued read is the FASTER one: reads #4 and
        // #5, both controlled. #4 (earlier-issued) resolves FIRST and must
        // still be refused — the latest issued read (#5) is already current.
        let resolveFourth;
        let resolveFifth;
        loadQuestBoard
            .mockImplementationOnce(() => new Promise((resolve) => { resolveFourth = resolve; }))
            .mockImplementationOnce(() => new Promise((resolve) => { resolveFifth = resolve; }));
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });
        act(() => { result.current.handleLaneFrame({ key: `quests-list-${CAMPAIGN}` }); });

        await act(async () => { resolveFourth([{ id: 'q-1', status: 'active', stale: true }]); });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed' }]);

        // The latest read then lands and applies.
        await act(async () => { resolveFifth([{ id: 'q-1', status: 'completed', refreshed: true }]); });
        expect(result.current.lanes.quests).toEqual([{ id: 'q-1', status: 'completed', refreshed: true }]);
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
            dungeons: [],
            encounters: [],
        });
    });
});