// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// useSettlementWeave (settlement-maps plan §4 items 5.2/5.4) — the board's
// story/link/bind subsystem contract: the resolved story index over building
// rows (dangling ids resolve to nothing), the id-keyed popover lane, the
// indoor picker list + the validity probe (the hex stale-gate twins), the
// Enter law (GM free; visitor OWN-token adjacency; confirmed-missing target
// self-heals the row for the GM and refuses the visitor with the honest
// copy), the GM bind door (rowWithBindings write, popover retires), and the
// ONE-funnel SSE routing (lane frames + the maps-list version bump).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useSettlementWeave from './useSettlementWeave.js';

const mocks = vi.hoisted(() => ({ handleLaneFrame: vi.fn() }));

vi.mock('../../hex-map/hooks/usePoiStoryData.js', () => ({
    default: vi.fn(() => ({
        lanes: { settlements: [], npcs: [], quests: [], factions: [] },
        handleLaneFrame: mocks.handleLaneFrame,
    })),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(),
    loadMapData: vi.fn(),
    toKebabCase: (name) => name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
}));

import * as mapsService from '../../../services/maps/mapsService.js';

const BUILDING = {
    id: 'b1', type: 'inn', name: 'The Prancing Pony',
    x: 10, y: 26, w: 4, h: 3, rotation: 0, autoFacing: false, visible: true,
    linkedMap: 'Dungeon Vault',
};

const makeDoc = (overrides = {}) => ({
    gridSize: 60,
    roads: [],
    buildings: [BUILDING],
    players: [{ id: 'thorin', name: 'Thorin', gridX: 14, gridY: 27 }],
    ...overrides,
});

// The setMapData mock runs the updater like React does, so tests read the
// real post-write document through getDoc().
const renderWeave = (overrides = {}) => {
    const docRef = { current: makeDoc(overrides.mapData) };
    const setMapData = vi.fn((updater) => {
        docRef.current = typeof updater === 'function' ? updater(docRef.current) : updater;
    });
    const onEnterBuilding = vi.fn();
    const result = renderHook(() => useSettlementWeave({
        campaignName: 'test-campaign',
        mapData: docRef.current,
        setMapData,
        isLocalhost: true,
        localCharacterName: null,
        onEnterBuilding,
        ...overrides,
    }));
    return { ...result, setMapData, onEnterBuilding, getDoc: () => docRef.current };
};

beforeEach(() => {
    vi.clearAllMocks();
    mapsService.loadMaps.mockResolvedValue({
        maps: [{ name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' }],
    });
    mapsService.loadMapData.mockResolvedValue({ type: 'indoor' });
});

describe('useSettlementWeave — picker list + validity probe', () => {
    it('loads the INDOOR maps only into the picker list', async () => {
        mapsService.loadMaps.mockResolvedValue({
            maps: [
                { name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' },
                { name: 'Phandalin', slug: 'phandalin', type: 'settlement' },
                { name: 'The Wilds', slug: 'the-wilds', type: 'outdoor' },
            ],
        });
        const { result } = renderWeave();
        await waitFor(() => expect(result.current.indoorMaps).toEqual(['Dungeon Vault']));
    });

    it('probes each linked building target; a failed probe retires the Enter lane', async () => {
        mapsService.loadMapData.mockImplementation((campaign, name) => (
            name === 'Dungeon Vault' ? Promise.reject(new Error('gone')) : Promise.resolve({})
        ));
        const { result } = renderWeave();
        await waitFor(() => expect(result.current.validLinkedBuildings.size).toBe(0));

        act(() => { result.current.openPopover(BUILDING); });
        expect(result.current.popoverEnterable).toBe(false);
    });
});

describe('useSettlementWeave — the Enter law', () => {
    it('the GM enters freely once the probe is live and the re-check confirms the target', async () => {
        const { result, onEnterBuilding } = renderWeave();
        await waitFor(() => expect(result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        act(() => { result.current.openPopover(BUILDING); });
        expect(result.current.popoverEnterable).toBe(true);

        await act(async () => { result.current.handleEnterBuilding(BUILDING); });
        expect(onEnterBuilding).toHaveBeenCalledWith('Dungeon Vault');
        expect(onEnterBuilding).toHaveBeenCalledTimes(1);
    });

    it('a confirmed-missing target self-heals the GM row (linkedMap null) with the named notice', async () => {
        // Probe says valid (snapshot), the enter re-check says gone.
        mapsService.loadMaps
            .mockResolvedValueOnce({ maps: [{ name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' }] })
            .mockResolvedValue({ maps: [] });
        const { result, getDoc, onEnterBuilding } = renderWeave();
        await waitFor(() => expect(result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        await act(async () => { result.current.handleEnterBuilding(BUILDING); });

        expect(onEnterBuilding).not.toHaveBeenCalled();
        expect(getDoc().buildings[0].linkedMap).toBeNull();
        await waitFor(() => expect(result.current.notice).toContain('no longer exists'));
    });

    it('a visitor enters ONLY while their own token touches the building', async () => {
        const near = renderWeave({ isLocalhost: false, localCharacterName: 'Thorin' });
        await waitFor(() => expect(near.result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        // (14,27) touches the footprint's east edge (x 10..13) — adjacent.
        act(() => { near.result.current.openPopover(BUILDING); });
        expect(near.result.current.popoverEnterable).toBe(true);
        await act(async () => { near.result.current.handleEnterBuilding(BUILDING); });
        expect(near.onEnterBuilding).toHaveBeenCalledWith('Dungeon Vault');

        // A far OWN token is refused with ZERO wire (the re-check never runs)…
        const farDoc = makeDoc({ players: [{ id: 'x', name: 'Thorin', gridX: 40, gridY: 40 }] });
        const far = renderWeave({ isLocalhost: false, localCharacterName: 'Thorin', mapData: farDoc });
        await waitFor(() => expect(far.result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));
        act(() => { far.result.current.openPopover(BUILDING); });
        expect(far.result.current.popoverEnterable).toBe(false);
        await act(async () => { far.result.current.handleEnterBuilding(BUILDING); });
        expect(far.onEnterBuilding).not.toHaveBeenCalled();

        // …and so is a STRANGER's token (the name gate): Thorin's adjacency
        // does not lend its doorstep to another identity.
        const stranger = renderWeave({ isLocalhost: false, localCharacterName: 'Gimli' });
        await waitFor(() => expect(stranger.result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));
        act(() => { stranger.result.current.openPopover(BUILDING); });
        expect(stranger.result.current.popoverEnterable).toBe(false);
    });

    it('a visitor refused on a confirmed-missing target gets the honest copy and NO self-heal write', async () => {
        mapsService.loadMaps
            .mockResolvedValueOnce({ maps: [{ name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' }] })
            .mockResolvedValue({ maps: [] });
        const { result, setMapData, onEnterBuilding } = renderWeave({
            isLocalhost: false, localCharacterName: 'Thorin',
        });
        await waitFor(() => expect(result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        await act(async () => { result.current.handleEnterBuilding(BUILDING); });

        expect(onEnterBuilding).not.toHaveBeenCalled();
        expect(setMapData).not.toHaveBeenCalled();
        await waitFor(() => expect(result.current.notice).toContain('no longer available'));
    });
});

describe('useSettlementWeave — popover + bind doors', () => {
    it('the popover is id-keyed: it resolves the LIVE row and closes to null', async () => {
        const { result } = renderWeave();
        act(() => { result.current.openPopover(BUILDING); });
        expect(result.current.popoverBuilding.name).toBe('The Prancing Pony');

        act(() => { result.current.closePopover(); });
        expect(result.current.popoverBuilding).toBeNull();
    });

    it('openBind retires the popover and arms the modal for the row', async () => {
        const { result } = renderWeave();
        act(() => { result.current.openPopover(BUILDING); });
        act(() => { result.current.openBind('b1'); });
        expect(result.current.popoverBuilding).toBeNull();
        expect(result.current.bindBuilding.id).toBe('b1');
    });

    it('apply writes the binding keys onto the target row and leaves the doc otherwise identical', async () => {
        const { result, getDoc } = renderWeave();
        const draft = { settlementId: 'Ironhaven', questIds: ['q-1'], npcIds: [], factionTags: ['f-1'] };

        act(() => { result.current.handleApplyBinding('b1', draft); });

        const row = getDoc().buildings[0];
        expect(row.settlementId).toBe('Ironhaven');
        expect(row.questIds).toEqual(['q-1']);
        expect(row.npcIds).toBeUndefined();
        expect(row.factionTags).toEqual(['f-1']);
        expect(result.current.bindBuilding).toBeNull();
    });
});

describe('useSettlementWeave — the ONE funnel', () => {
    it('routes lane frames to the story lanes and bumps the maps-list version', async () => {
        const { result } = renderWeave();
        const firstLoads = mapsService.loadMaps.mock.calls.length;

        act(() => { result.current.handleWeaveEvent({ key: 'quests-list-test-campaign', data: [] }); });
        expect(mocks.handleLaneFrame).toHaveBeenCalledWith({ key: 'quests-list-test-campaign', data: [] });

        act(() => { result.current.handleWeaveEvent({ key: 'maps-list-test-campaign', data: [] }); });
        await waitFor(() => expect(mapsService.loadMaps.mock.calls.length).toBeGreaterThan(firstLoads));
    });
});
