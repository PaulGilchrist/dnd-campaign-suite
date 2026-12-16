// @maintained-by-ai 2026-12-10
// usePoiWeave (map-campaign-weave) — the weave subsystem's write contract:
// the ONE binding merge (apply sets the keys; an empty draft DELETES them —
// the canonical unbound shape is absence, JSON drops undefined, so the stored
// row and the in-memory row never carry a second "empty" shape), the popover
// activation/close lane + its enter-ability law, the GM bind door (arms the
// modal, retires the popover, closes at the commit), the big-picture framing
// lane (ON fits the trail anchors, OFF leaves the view alone), and the
// trail-reset wiring (the confirm closure fires resetJourneyTrail exactly
// once — the staging mechanics themselves are pinned in useDeleteRequest.test).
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
    const setZoom = vi.fn();
    const setPanX = vi.fn();
    const setPanY = vi.fn();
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
        setZoom,
        setPanX,
        setPanY,
        svgRef: { current: null },
        panX: 0, panY: 0, zoom: 2, svgWidth: 600, svgHeight: 400,
        ...overrides,
    }));
    return { ...result, setPois, resetJourneyTrail, setZoom, setPanX, setPanY, getPois: () => poisRef.current };
};

describe('usePoiWeave — the binding merge (GM bind door)', () => {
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

    it('an empty draft DELETES previously-stored keys — the canonical unbound shape is absence, not "" or []', () => {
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
        expect(poi1.label).toBe('Ironhaven'); // every other field survives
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

describe('usePoiWeave — popover lane', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('activation arms the open POI; close retires it', () => {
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

    it('popoverEnterable mirrors POILayer\'s enter law — only visible + valid linked map + adjacent party', () => {
        // Default fixture: the POI has no linkedMap and there is no party.
        const first = renderWeave();
        act(() => { first.result.current.handlePoiActivate(POI); });
        expect(first.result.current.popoverEnterable).toBe(false);

        // Fully qualified: a visible POI whose linked map is valid, party one
        // hex away (odd-r axial neighbours: (0,0) ↔ (0,1)).
        const door = { id: 'poi-3', type: 'dungeon', label: 'Door', col: 0, row: 1, visible: true, linkedMap: 'dungeon-map.json' };
        const second = renderWeave({
            pois: [door],
            partyPosition: { col: 0, row: 0 },
            validLinkedMaps: new Set(['dungeon-map.json']),
        });
        act(() => { second.result.current.handlePoiActivate(door); });
        expect(second.result.current.popoverEnterable).toBe(true);
    });
});

describe('usePoiWeave — big-picture mode', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('ON frames the trail anchors through the fit; OFF leaves the view where the user left it', () => {
        const { result, setZoom, setPanX, setPanY } = renderWeave();

        act(() => { result.current.handleToggleBigPicture(); });
        expect(result.current.bigPicture).toBe(true);
        // The fit math is pinned in hexViewMath.test.js — here the law is that
        // pressing ON actually commits a framed view to the board.
        expect(setZoom).toHaveBeenCalledWith(expect.any(Number));
        expect(setPanX).toHaveBeenCalledWith(expect.any(Number));
        expect(setPanY).toHaveBeenCalledWith(expect.any(Number));

        act(() => { result.current.handleToggleBigPicture(); });
        expect(result.current.bigPicture).toBe(false);
        // Pressing OFF moves nothing — the view stays where the user left it.
        expect(setZoom).toHaveBeenCalledTimes(1);
        expect(setPanX).toHaveBeenCalledTimes(1);
        expect(setPanY).toHaveBeenCalledTimes(1);
    });

    // fixpass#264 owner ruling: the whole-board fallback (reached when
    // fitPointSetView has no anchors — empty trail, no party, no bound POIs)
    // admits ONLY rects clearing BOTH dims > 2·HEX_FIT_INSET_PX — the same
    // two-dim law as HexMap.jsx's consumeMountFit. A height-degenerate rect
    // (the column-flex layout resolving shorter than the toolbar) must take
    // the no-fit path, never fitHexView's degenerate zoom.
    const fitFallback = (rect) => ({
        journeyTrail: { visitedHexes: [], visitedPois: [] },
        svgRef: { current: { getBoundingClientRect: () => ({ ...rect }) } },
    });

    it.each([
        ['height-degenerate {width>0, height=0}', { width: 600, height: 0 }],
        ['width-degenerate {width=0, height>0}', { width: 0, height: 400 }],
        ['sub-inset 50×50 (clears the old >0 guard, not 2·inset)', { width: 50, height: 50 }],
    ])('ON with a %s rect commits NO view write', (_label, rect) => {
        const { result, setZoom, setPanX, setPanY } = renderWeave(fitFallback(rect));

        act(() => { result.current.handleToggleBigPicture(); });

        // The mode still toggles — only the VIEW write is refused.
        expect(result.current.bigPicture).toBe(true);
        expect(setZoom).not.toHaveBeenCalled();
        expect(setPanX).not.toHaveBeenCalled();
        expect(setPanY).not.toHaveBeenCalled();
    });

    it('ON with a healthy rect still fits the whole board (the normal face is unchanged)', () => {
        const { result, setZoom, setPanX, setPanY } = renderWeave(fitFallback({ width: 600, height: 400 }));

        act(() => { result.current.handleToggleBigPicture(); });

        // The fit math itself is pinned in hexViewMath.test.js — here the
        // law is that a BOTH-dims-healthy rect commits one finite framed view.
        expect(setZoom).toHaveBeenCalledTimes(1);
        expect(setPanX).toHaveBeenCalledTimes(1);
        expect(setPanY).toHaveBeenCalledTimes(1);
        expect(Number.isFinite(setZoom.mock.calls[0][0])).toBe(true);
        expect(setZoom.mock.calls[0][0]).toBeGreaterThan(0);
    });
});

describe('usePoiWeave — journey-trail reset', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('the reset request stages a confirm that fires the loader reset exactly once, then disarms', () => {
        const { result, resetJourneyTrail } = renderWeave();

        act(() => { result.current.handleRequestTrailReset(); });
        expect(result.current.trailReset.pendingDelete).not.toBeNull();
        expect(resetJourneyTrail).not.toHaveBeenCalled();

        act(() => { result.current.trailReset.confirmDelete(); });
        expect(resetJourneyTrail).toHaveBeenCalledTimes(1);
        expect(result.current.trailReset.pendingDelete).toBeNull();
    });

    it('journeyTrailSize counts visited hexes + landmarks', () => {
        const { result } = renderWeave({
            journeyTrail: { visitedHexes: [{ col: 1, row: 1 }, { col: 2, row: 1 }], visitedPois: ['poi-1'] },
        });
        expect(result.current.journeyTrailSize).toBe(3);
    });
});