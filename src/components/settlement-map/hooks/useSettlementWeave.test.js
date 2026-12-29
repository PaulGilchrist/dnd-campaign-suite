// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:39:59
// useSettlementWeave (settlement-maps plan §4 items 5.2/5.4) — the board's
// story/link/bind subsystem contract: the indoor picker list + the validity
// probe (the hex stale-gate twins — a live probe arms the Enter lane, a dead
// target retires it), the Enter law (GM free; visitor OWN-token adjacency; a
// confirmed-missing target self-heals the row for the GM and refuses the
// visitor with the honest copy; a FAILED re-check is never proof), the
// id-keyed popover (resolves the LIVE row) + the GM bind door, and the
// ONE-funnel SSE routing (lane frames + the maps-list version bump).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useSettlementWeave from './useSettlementWeave.js';

const mocks = vi.hoisted(() => ({ handleLaneFrame: vi.fn() }));

vi.mock('../../hex-map/hooks/usePoiStoryData.js', () => ({
    default: vi.fn(() => ({
        lanes: { settlements: [], npcs: [], quests: [], factions: [], dungeons: [], encounters: [] },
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

const DUNGEON_ROW = { name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' };

const makeDoc = (overrides = {}) => ({
    gridSize: 60,
    roads: [],
    buildings: [BUILDING],
    players: [{ id: 'thorin', name: 'Thorin', gridX: 14, gridY: 27 }],
    ...overrides,
});

// The setMapData mock runs the updater like React does, so tests read the
// real post-write document through getDoc(). rerenderDoc re-renders the hook
// with a NEW mapData prop — the way the board's live document edits arrive.
const renderWeave = ({ mapData: mapDataOverride, ...overrides } = {}) => {
    const docRef = { current: makeDoc(mapDataOverride) };
    const setMapData = vi.fn((updater) => {
        docRef.current = typeof updater === 'function' ? updater(docRef.current) : updater;
    });
    const onEnterBuilding = vi.fn();
    const buildProps = (mapData) => ({
        campaignName: 'test-campaign',
        mapData,
        setMapData,
        isLocalhost: true,
        localCharacterName: null,
        onEnterBuilding,
        ...overrides,
    });
    const result = renderHook((props) => useSettlementWeave(props), { initialProps: buildProps(docRef.current) });
    return {
        ...result, setMapData, onEnterBuilding,
        getDoc: () => docRef.current,
        rerenderDoc: (doc) => result.rerender(buildProps(doc)),
    };
};

// The picker-list load and the Enter re-check share loadMaps; a leg that
// needs DIFFERENT answers for the two calls resets and re-arms both.
const armMissingTarget = () => mapsService.loadMaps
    .mockReset()
    .mockResolvedValueOnce({ maps: [DUNGEON_ROW] })   // the picker list
    .mockResolvedValue({ maps: [] });                 // the re-check: gone

beforeEach(() => {
    vi.clearAllMocks();
    mapsService.loadMaps.mockResolvedValue({ maps: [DUNGEON_ROW] });
    mapsService.loadMapData.mockResolvedValue({ type: 'indoor' });
});

describe('useSettlementWeave — picker list + validity probe', () => {
    it('loads the INDOOR maps only into the picker list', async () => {
        mapsService.loadMaps.mockResolvedValue({
            maps: [
                DUNGEON_ROW,
                { name: 'Phandalin', slug: 'phandalin', type: 'settlement' },
                { name: 'The Wilds', slug: 'the-wilds', type: 'outdoor' },
            ],
        });
        const { result } = renderWeave();
        await waitFor(() => expect(result.current.indoorMaps).toEqual(['Dungeon Vault']));
    });

    it('the validity probe gates the Enter lane: a live probe arms it and the click enters; a dead target retires affordance AND click', async () => {
        const { result, onEnterBuilding } = renderWeave();
        await waitFor(() => expect(result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        act(() => { result.current.openPopover(BUILDING); });
        expect(result.current.popoverEnterable).toBe(true);

        await act(async () => { result.current.handleEnterBuilding(BUILDING); });
        expect(onEnterBuilding).toHaveBeenCalledWith('Dungeon Vault');
        expect(onEnterBuilding).toHaveBeenCalledTimes(1);

        // The interior dies and the maps-list SSE frame re-probes: the ghost
        // Enter retires — the affordance AND the click.
        mapsService.loadMapData.mockRejectedValue(new Error('gone'));
        act(() => { result.current.handleWeaveEvent({ key: 'maps-list-test-campaign', data: [] }); });
        await waitFor(() => expect(result.current.validLinkedBuildings.size).toBe(0));
        expect(result.current.popoverEnterable).toBe(false);

        await act(async () => { result.current.handleEnterBuilding(BUILDING); });
        expect(onEnterBuilding).toHaveBeenCalledTimes(1);
    });
});

describe('useSettlementWeave — the Enter law', () => {
    it('a confirmed-missing target: the GM self-heals the row (linkedMap null) with the named notice; the visitor is refused with the honest copy and NO write', async () => {
        // GM leg — the probe says valid (snapshot), the enter re-check says gone.
        armMissingTarget();
        const gm = renderWeave();
        await waitFor(() => expect(gm.result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        await act(async () => { gm.result.current.handleEnterBuilding(BUILDING); });

        expect(gm.onEnterBuilding).not.toHaveBeenCalled();
        expect(gm.getDoc().buildings[0].linkedMap).toBeNull();
        await waitFor(() => expect(gm.result.current.notice).toContain('no longer exists'));

        // Visitor leg — same confirmation, but their unlink write would 403
        // as an editor delta, so the row stays and the copy is theirs.
        armMissingTarget();
        const visitor = renderWeave({ isLocalhost: false, localCharacterName: 'Thorin' });
        await waitFor(() => expect(visitor.result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        await act(async () => { visitor.result.current.handleEnterBuilding(BUILDING); });

        expect(visitor.onEnterBuilding).not.toHaveBeenCalled();
        expect(visitor.setMapData).not.toHaveBeenCalled();
        await waitFor(() => expect(visitor.result.current.notice).toContain('no longer available'));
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
        const callsBefore = mapsService.loadMaps.mock.calls.length;
        await act(async () => { far.result.current.handleEnterBuilding(BUILDING); });
        expect(far.onEnterBuilding).not.toHaveBeenCalled();
        // ZERO wire: the far refusal never even reaches the re-check — the
        // count is unchanged by the click.
        expect(mapsService.loadMaps).toHaveBeenCalledTimes(callsBefore);

        // …and so is a STRANGER's token (the name gate): Thorin's adjacency
        // does not lend its doorstep to another identity.
        const stranger = renderWeave({ isLocalhost: false, localCharacterName: 'Gimli' });
        await waitFor(() => expect(stranger.result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));
        act(() => { stranger.result.current.openPopover(BUILDING); });
        expect(stranger.result.current.popoverEnterable).toBe(false);
    });

    it('a failed re-check is never proof: the "try again" notice, NO unlink, NO enter', async () => {
        mapsService.loadMaps
            .mockReset()
            .mockResolvedValueOnce({ maps: [DUNGEON_ROW] })   // the picker list
            .mockRejectedValue(new Error('network'));          // the re-check fails
        const { result, getDoc, onEnterBuilding } = renderWeave();
        await waitFor(() => expect(result.current.validLinkedBuildings.has('Dungeon Vault')).toBe(true));

        await act(async () => { result.current.handleEnterBuilding(BUILDING); });

        expect(onEnterBuilding).not.toHaveBeenCalled();
        expect(getDoc().buildings[0].linkedMap).toBe('Dungeon Vault');
        await waitFor(() => expect(result.current.notice).toContain('Could not verify'));
    });
});

describe('useSettlementWeave — popover + bind doors', () => {
    it('the popover is id-keyed: it resolves the LIVE row, renders null for a deleted building, and closes', () => {
        const { result, rerenderDoc } = renderWeave();
        act(() => { result.current.openPopover(BUILDING); });
        expect(result.current.popoverBuilding.name).toBe('The Prancing Pony');

        // A GM rename under the open card re-renders it (the id resolves LIVE).
        rerenderDoc(makeDoc({ buildings: [{ ...BUILDING, name: 'The Prancing Pony Inn' }] }));
        expect(result.current.popoverBuilding.name).toBe('The Prancing Pony Inn');

        act(() => { result.current.closePopover(); });
        expect(result.current.popoverBuilding).toBeNull();

        // A deleted building renders null (the id no longer resolves).
        act(() => { result.current.openPopover(BUILDING); });
        rerenderDoc(makeDoc({ buildings: [] }));
        expect(result.current.popoverBuilding).toBeNull();
    });

    it('the bind door: openBind retires the popover and arms the modal; apply writes the draft onto the TARGET row only', () => {
        const twoRows = makeDoc({
            buildings: [BUILDING, { ...BUILDING, id: 'b2', name: 'Market Square', x: 20, y: 20 }],
        });
        const { result, getDoc } = renderWeave({ mapData: twoRows });

        act(() => { result.current.openPopover(BUILDING); });
        act(() => { result.current.openBind('b1'); });
        expect(result.current.popoverBuilding).toBeNull();
        expect(result.current.bindBuilding.id).toBe('b1');

        const draft = { settlementId: 'Ironhaven', questIds: ['q-1'], npcIds: [], factionTags: ['f-1'], encounterId: 'Goblin Ambush' };
        act(() => { result.current.handleApplyBinding('b1', draft); });

        const [target, other] = getDoc().buildings;
        expect(target.settlementId).toBe('Ironhaven');
        expect(target.questIds).toEqual(['q-1']);
        expect(target.factionTags).toEqual(['f-1']);
        // The encounters lane (encounter-map-bindings Phase 2) rides the same
        // merge — the building row carries the encounter NAME.
        expect(target.encounterId).toBe('Goblin Ambush');
        expect(other.settlementId).toBeUndefined();
        expect(result.current.bindBuilding).toBeNull();
    });
});

describe('useSettlementWeave — the ONE funnel', () => {
    it('routes lane frames to the story lanes and bumps the maps-list version ONLY on the maps-list key', async () => {
        const { result } = renderWeave();
        await waitFor(() => expect(mapsService.loadMaps).toHaveBeenCalledTimes(1));

        act(() => { result.current.handleWeaveEvent({ key: 'quests-list-test-campaign', data: [] }); });
        expect(mocks.handleLaneFrame).toHaveBeenCalledWith({ key: 'quests-list-test-campaign', data: [] });
        expect(mapsService.loadMaps).toHaveBeenCalledTimes(1);  // a story frame never bumps

        act(() => { result.current.handleWeaveEvent({ key: 'maps-list-test-campaign', data: [] }); });
        await waitFor(() => expect(mapsService.loadMaps).toHaveBeenCalledTimes(2));
    });
});