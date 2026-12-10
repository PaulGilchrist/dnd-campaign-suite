// @maintained-by-ai
// usePoiWeave (map-campaign-weave) — the weave subsystem's write contract:
// the ONE binding merge (bind sets the keys; unbind DELETES them — the
// canonical unbound shape is absence, JSON drops undefined, so the stored row
// and the in-memory row never carry a second "empty" shape), the popover
// activation/close lanes, the GM bind door (arms the modal + retires the
// popover), and the trail-reset staging (the shared confirm tier — cancel
// inert, confirm fires resetJourneyTrail exactly once).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import usePoiWeave from './usePoiWeave.js';

vi.mock('./usePoiStoryData.js', () => ({
    default: vi.fn(() => ({
        lanes: { settlements: [], npcs: [], quests: [], factions: [] },
        handleLaneFrame: vi.fn(),
    })),
}));

const POI = { id: 'poi-1', type: 'settlement', label: 'Ironhaven', col: 4, row: 4, visible: true };
const OTHER = { id: 'poi-2', type: 'camp', label: 'Camp', col: 6, row: 4, visible: true };

// The setPois mock runs the updater like React does, so tests read the real
// post-merge state through getPois().
const renderWeave = (overrides = {}) => {
    const poisRef = { current: [POI, OTHER] };
    const setPois = vi.fn((updater) => {
        poisRef.current = typeof updater === 'function' ? updater(poisRef.current) : updater;
    });
    const resetJourneyTrail = vi.fn();
    const result = renderHook(() => usePoiWeave({
        campaignName: 'test-campaign',
        pois: [POI, OTHER],
        setPois,
        journeyTrail: { visitedHexes: [{ col: 1, row: 1 }], visitedPois: [] },
        resetJourneyTrail,
        partyPosition: null,
        validLinkedMaps: new Set(),
        hexCols: 10,
        hexRows: 10,
        setZoom: vi.fn(),
        setPanX: vi.fn(),
        setPanY: vi.fn(),
        svgRef: { current: null },
        panX: 0, panY: 0, zoom: 2, svgWidth: 600, svgHeight: 400,
        ...overrides,
    }));
    return { ...result, setPois, resetJourneyTrail, getPois: () => poisRef.current };
};

describe('usePoiWeave — the binding merge', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('apply sets every binding field on the target row and leaves other rows byte-identical', () => {
        const { result, getPois } = renderWeave();
        const draft = { settlementId: 'Ironhaven', questIds: ['q-1'], npcIds: ['Marta'], factionTags: ['f-1'] };

        act(() => { result.current.handleApplyBinding('poi-1', draft); });

        const [poi1, poi2] = getPois();
        expect(poi1.settlementId).toBe('Ironhaven');
        expect(poi1.questIds).toEqual(['q-1']);
        expect(poi1.npcIds).toEqual(['Marta']);
        expect(poi1.factionTags).toEqual(['f-1']);
        // The untouched row comes back by REFERENCE — zero churn on the rest
        // of the board (the autosave dirty gate depends on it).
        expect(poi2).toBe(OTHER);
    });

    it('empty draft lists write NO keys (the canonical unbound shape is absence — not "", not [])', () => {
        const { result, getPois } = renderWeave();

        act(() => {
            result.current.handleApplyBinding('poi-1', { settlementId: '', questIds: [], npcIds: [], factionTags: [] });
        });

        const [poi1] = getPois();
        expect('settlementId' in poi1).toBe(false);
        expect('questIds' in poi1).toBe(false);
        expect('npcIds' in poi1).toBe(false);
        expect('factionTags' in poi1).toBe(false);
        expect(poi1.label).toBe('Ironhaven'); // every other field survives
    });

    it('unbind DELETES previously-stored keys on the row', () => {
        const bound = { ...POI, settlementId: 'Ironhaven', questIds: ['q-1'], npcIds: ['Marta'], factionTags: ['f-1'] };
        const { result, getPois } = renderWeave({ pois: [bound] });

        act(() => {
            result.current.handleApplyBinding('poi-1', { settlementId: '', questIds: [], npcIds: [], factionTags: [] });
        });

        const [poi1] = getPois();
        expect('settlementId' in poi1).toBe(false);
        expect('questIds' in poi1).toBe(false);
        expect('npcIds' in poi1).toBe(false);
        expect('factionTags' in poi1).toBe(false);
    });

    it('apply retires the bind door (the modal closes at the commit)', () => {
        const { result } = renderWeave();

        act(() => { result.current.handleOpenBind('poi-1'); });
        expect(result.current.bindPoi?.id).toBe('poi-1');

        act(() => {
            result.current.handleApplyBinding('poi-1', { settlementId: 'Ironhaven', questIds: [], npcIds: [], factionTags: [] });
        });
        expect(result.current.bindPoi).toBeNull();
    });
});

describe('usePoiWeave — popover + trail-reset lanes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('activation arms the open POI (resolved live from the rows); close retires it', () => {
        const { result } = renderWeave();

        act(() => { result.current.handlePoiActivate(POI); });
        expect(result.current.popoverPoi?.id).toBe('poi-1');

        act(() => { result.current.closePopover(); });
        expect(result.current.popoverPoi).toBeNull();
    });

    it('opening the bind door retires an open popover (one modal surface at a time)', () => {
        const { result } = renderWeave();

        act(() => { result.current.handlePoiActivate(POI); });
        act(() => { result.current.handleOpenBind('poi-1'); });

        expect(result.current.popoverPoi).toBeNull();
        expect(result.current.bindPoi?.id).toBe('poi-1');
    });

    it('the trail reset stages through the confirm tier; cancel is inert; confirm fires the loader reset once', () => {
        const { result, resetJourneyTrail } = renderWeave();

        expect(result.current.journeyTrailSize).toBe(1);

        act(() => { result.current.handleRequestTrailReset(); });
        expect(result.current.trailReset.pendingDelete).not.toBeNull();
        expect(resetJourneyTrail).not.toHaveBeenCalled();

        act(() => { result.current.trailReset.cancelDelete(); });
        expect(result.current.trailReset.pendingDelete).toBeNull();
        expect(resetJourneyTrail).not.toHaveBeenCalled();

        act(() => { result.current.handleRequestTrailReset(); });
        act(() => { result.current.trailReset.confirmDelete(); });
        expect(resetJourneyTrail).toHaveBeenCalledTimes(1);
        expect(result.current.trailReset.pendingDelete).toBeNull();
    });

    it('the journey trail size counts hexes + landmarks', () => {
        const { result } = renderWeave({
            journeyTrail: { visitedHexes: [{ col: 1, row: 1 }, { col: 2, row: 1 }], visitedPois: ['poi-1'] },
        });
        expect(result.current.journeyTrailSize).toBe(3);
    });
});