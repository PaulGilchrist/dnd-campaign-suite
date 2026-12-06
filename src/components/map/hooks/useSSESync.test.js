// @maintained-by-ai 2026-11-28
// Lane: useSSESync = the map's handleSSEEvent input->output contract, bytes pinned here
// (key filter + campaign/map retarget, field dispatch, the present-lands merge law
// with per-field coercion, guarded echo suppression, foreign-row skip).
//
// Subscription seams owned elsewhere, not duplicated in this file:
// | seam                                        | owner                                                     |
// | one shared connection via subscribeToSSE    | src/components/common/subscriber.test.jsx                 |
// |     never a raw EventSource                 |     (Subscriber -> sseClient.js, #841)                    |
// | Map.jsx <Subscriber> -> combined handler    | Map-tool-handlers.test.jsx (handlers.mapSSE receives      |
// |     -> this hook (Map.jsx useSSESync wiring |     the routed event, :419)                               |
// |     and handleSSEEvent combiner)            |                                                           |
// | deep-equality guard internals               | src/hooks/runtime/useSSEEqualityGuard.test.js             |
// | overlay event bodies (#873) / sse (#872)    | useSpellOverlay.test.js / sseHandlers owner lanes         |
//
// Consolidation history: the original 16 per-field/per-case tests were folded into
// parameterized law blocks — key filter + positive control (1), falsy-boundary and
// dispatch-all field landing (1 it.each), present-lands merge law incl. absent-
// preserves and unrelated-key survival (1 it.each), items/pois conditional lanes,
// lastKnownMode strict boolean, foreign wall-row skip, echo suppression, key
// retarget. "Exposes exactly {handleSSEEvent}" shape test removed — every block
// here already calls result.current.handleSSEEvent, so a changed return contract
// fails the whole file, not a tautology.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import useSSESync from './useSSESync.js';

const VALID_KEY = 'map-data-test-campaign-test-map';

function renderSync(props = {}) {
    const args = {
        campaignName: 'test-campaign',
        mapName: 'test-map',
        setGridSize: vi.fn(),
        setMapData: vi.fn(),
        setPlacedItems: vi.fn(),
        ...props,
    };
    const { result, rerender } = renderHook(
        ({ campaignName, mapName }) => useSSESync({ ...args, campaignName, mapName }),
        { initialProps: { campaignName: args.campaignName, mapName: args.mapName } }
    );
    return { args, result, rerender };
}

const mapEvent = (data, key = VALID_KEY) => ({ key, data });

function expectNoDispatches(args) {
    expect(args.setGridSize).not.toHaveBeenCalled();
    expect(args.setMapData).not.toHaveBeenCalled();
    expect(args.setPlacedItems).not.toHaveBeenCalled();
}

describe('useSSESync', () => {
    it('ignores malformed events and keys belonging to other campaigns or maps', () => {
        const { args, result } = renderSync();
        const rejected = [
            null,
            undefined,
            {},
            { key: VALID_KEY },
            mapEvent(null),
            mapEvent({ gridSize: 5 }, 'wrong-key'),
            mapEvent({ gridSize: 5 }, 'map-data-other-campaign-test-map'),
            mapEvent({ gridSize: 5 }, 'map-data-test-campaign-other-map'),
            mapEvent({ gridSize: 5 }, 'map-data-test-campaign-test-map-extra'),
        ];
        rejected.forEach(event => {
            act(() => { result.current.handleSSEEvent(event); });
            expectNoDispatches(args);
        });

        // Positive control: a well-formed matching event dispatches, and a
        // gridSize-only event leaves the placedItems lane untouched.
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 5 })); });
        expect(args.setGridSize).toHaveBeenCalledTimes(1);
        expect(args.setGridSize).toHaveBeenCalledWith(5);
        expect(args.setPlacedItems).not.toHaveBeenCalled();
        expect(args.setMapData).toHaveBeenCalledTimes(1);
    });

    // `!== undefined` dispatch law: every PRESENT field lands on its setter with
    // the exact value — including falsy boundaries (0, []) — and absent fields'
    // setters are never called. Every accepted event also feeds the guarded
    // setMapData merge sink exactly once.
    it.each([
        { title: 'falsy gridSize 0 still dispatches', data: { gridSize: 0 } },
        { title: 'empty placedItems array still dispatches', data: { placedItems: [] } },
        {
            title: 'every present field dispatches from a single event',
            data: {
                gridSize: 15,
                players: [{ id: 'p1' }],
                walls: ['w1'],
                placedItems: [{ id: 'item1', x: 1, y: 2 }],
                revealed: ['r1'],
            },
        },
    ])('$title', ({ data }) => {
        const { args, result } = renderSync();
        act(() => { result.current.handleSSEEvent(mapEvent(data)); });
        for (const [field, setter] of [['gridSize', 'setGridSize'], ['placedItems', 'setPlacedItems']]) {
            if (data[field] !== undefined) {
                expect(args[setter]).toHaveBeenCalledTimes(1);
                expect(args[setter]).toHaveBeenCalledWith(data[field]);
            } else {
                expect(args[setter]).not.toHaveBeenCalled();
            }
        }
        expect(args.setMapData).toHaveBeenCalledTimes(1);
        // The merge sink lands the snapshot's players/walls/revealed with their
        // coercions (players cloned, walls Set-ified) over an empty prev.
        expect(args.setMapData.mock.calls[0][0]({ players: [], walls: new Set(), revealed: [] }))
            .toEqual({
                players: data.players ?? [],
                walls: new Set(data.walls ?? []),
                revealed: data.revealed ?? [],
            });
    });

    it('merges the snapshot with the present-lands, absent-preserves law', () => {
        // One predicate (mergedField) for the three legacy fields: a present key
        // lands — including honest clears (null/[] coerced to [] / new Set()) —
        // an absent key preserves prev, and unrelated document keys survive via
        // the spread. Unified snapshot law (#915): map-data-* payloads are full
        // documents (server maps.js PUT + description lanes), so an explicit
        // null LANDS; it never collapses to stale prev (the old || defect) and
        // never lands as a raw non-array (the old !== undefined defect).
        const prev = { players: [{ id: 'p1' }], walls: new Set(['w1']), revealed: ['r1'], tokens: [7] };
        const cases = [
            {
                title: 'converts walls array to a Set, replacing prev',
                data: { walls: ['wA', 'wB'] },
                expected: { players: [{ id: 'p1' }], walls: new Set(['wA', 'wB']), revealed: ['r1'], tokens: [7] },
            },
            {
                // Key present -> value lands: an empty array is an honest clear,
                // for each field domain.
                title: 'empty walls array clears existing walls',
                data: { walls: [] },
                expected: { players: [{ id: 'p1' }], walls: new Set(), revealed: ['r1'], tokens: [7] },
            },
            {
                title: 'empty players array clears existing players',
                data: { players: [] },
                expected: { players: [], walls: new Set(['w1']), revealed: ['r1'], tokens: [7] },
            },
            {
                title: 'present players array replaces prev players only',
                data: { players: [{ id: 'new' }] },
                expected: { players: [{ id: 'new' }], walls: new Set(['w1']), revealed: ['r1'], tokens: [7] },
            },
            {
                title: 'null players is an honest clear to [], not stale prev',
                data: { players: null },
                expected: { players: [], walls: new Set(['w1']), revealed: ['r1'], tokens: [7] },
            },
            {
                title: 'null revealed is an honest clear to [], never a raw null',
                data: { revealed: null },
                expected: { players: [{ id: 'p1' }], walls: new Set(['w1']), revealed: [], tokens: [7] },
            },
            {
                title: 'null walls is an honest clear to an empty Set',
                data: { walls: null },
                expected: { players: [{ id: 'p1' }], walls: new Set(), revealed: ['r1'], tokens: [7] },
            },
            {
                // Absent keys on a full prev: everything survives byte-identical.
                title: 'gridSize-only event preserves every field and unrelated keys',
                data: { gridSize: 5 },
                expected: prev,
            },
            {
                title: 'missing previous state yields empty players, walls and revealed',
                data: { gridSize: 5 },
                prev: undefined,
                expected: { players: [], walls: new Set(), revealed: [] },
            },
        ];
        const { args, result } = renderSync();
        cases.forEach(({ data, expected }, i) => {
            // 'prev' omitted -> shared full prev; 'prev: undefined' -> no history.
            const casePrev = 'prev' in cases[i] ? cases[i].prev : prev;
            act(() => { result.current.handleSSEEvent(mapEvent(data)); });
            expect(args.setMapData).toHaveBeenCalledTimes(i + 1);
            expect(args.setMapData.mock.calls[i][0](casePrev)).toEqual(expected);
        });
    });

    // Backlog ai-dress-belongs-in-map-view live find: an AI Dress applied while
    // the editor is open echoed its snapshot, but the items/pois lanes were not
    // merged — the debounced autosave then re-PUT the stale rows (a dress
    // REMOVE resurrected the token on disk). These conditional lanes obey the
    // same present-lands law: present lands (null → honest []), absent
    // preserves — and a lane-less document never grows phantom empty arrays.
    it('lands items/pois lanes carried by the snapshot; null clears honestly, absence preserves prev', () => {
        const { args, result } = renderSync();
        const prev = { players: [], walls: new Set(), revealed: [], items: [{ id: 'gob-1' }], pois: [{ id: 'poi-a' }] };

        act(() => { result.current.handleSSEEvent(mapEvent({ items: [], pois: [{ id: 'poi-a' }, { id: 'poi-b' }] })); });
        expect(args.setMapData.mock.calls[0][0](prev))
            .toEqual({ players: [], walls: new Set(), revealed: [], items: [], pois: [{ id: 'poi-a' }, { id: 'poi-b' }] });

        act(() => { result.current.handleSSEEvent(mapEvent({ items: null })); });
        expect(args.setMapData.mock.calls[1][0](prev))
            .toEqual({ players: [], walls: new Set(), revealed: [], items: [], pois: [{ id: 'poi-a' }] });

        // Event carries neither lane → prev's items/pois survive byte-identical,
        // and no phantom empty arrays are invented for lane-less documents.
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 5 })); });
        expect(args.setMapData.mock.calls[2][0](prev)).toEqual(prev);
        expect(args.setMapData.mock.calls[2][0]({ players: [], walls: new Set(), revealed: [] }))
            .toEqual({ players: [], walls: new Set(), revealed: [] });
    });

    it('lands a present lastKnownMode flag (strict boolean); absence preserves the prev rule', () => {
        const { args, result } = renderSync();
        const prev = { players: [], walls: new Set(), revealed: [], lastKnownMode: true };

        act(() => { result.current.handleSSEEvent(mapEvent({ lastKnownMode: false })); });
        expect(args.setMapData.mock.calls[0][0](prev).lastKnownMode).toBe(false);

        // Non-boolean document bytes normalize to a strict boolean.
        act(() => { result.current.handleSSEEvent(mapEvent({ lastKnownMode: 1 })); });
        expect(args.setMapData.mock.calls[1][0](prev).lastKnownMode).toBe(true);

        // Snapshot without the key (e.g. an outdoor doc or a pre-toggle-era
        // broadcast) → the client keeps its current rule untouched, and a
        // flag-less document never grows a phantom lastKnownMode key (false is
        // not undefined, so toEqual here would catch an emitted flag).
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 5 })); });
        expect(args.setMapData.mock.calls[2][0](prev)).toEqual(prev);
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 6 })); });
        expect(args.setMapData.mock.calls[3][0]({ players: [], walls: new Set(), revealed: [] }))
            .toEqual({ players: [], walls: new Set(), revealed: [] });
    });

    // bug-veil-toggles-poison-map-doc-save-lane: the Torchlight document flag
    // must adopt on the map-data echo exactly like lastKnownMode. Left out of
    // this seam, a mounted tab kept a stale `lighting` in its mapData — so the
    // veil never appeared live AND the tab's next autosave PUT wrote the stale
    // value back over the GM's press (the items/pois stomp class).
    it('lands a present lighting flag (strict boolean); absence preserves the prev rule', () => {
        const { args, result } = renderSync();
        const prev = { players: [], walls: new Set(), revealed: [], lighting: true };

        act(() => { result.current.handleSSEEvent(mapEvent({ lighting: false })); });
        expect(args.setMapData.mock.calls[0][0](prev).lighting).toBe(false);

        // Non-boolean document bytes normalize to a strict boolean.
        act(() => { result.current.handleSSEEvent(mapEvent({ lighting: 1 })); });
        expect(args.setMapData.mock.calls[1][0](prev).lighting).toBe(true);

        // Snapshot without the key → prev rule survives untouched, and a
        // flag-less document never grows a phantom lighting key.
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 5 })); });
        expect(args.setMapData.mock.calls[2][0](prev)).toEqual(prev);
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 6 })); });
        expect(args.setMapData.mock.calls[3][0]({ players: [], walls: new Set(), revealed: [] }))
            .toEqual({ players: [], walls: new Set(), revealed: [] });
    });

    // bug-map-walls-unvalidated-nonstring-row-bricks-map-view: the echo seam
    // is the twin of the useMapLoader load seam — a snapshot carrying foreign
    // rows (a historically poisoned doc re-broadcast, e.g. by the description
    // lane) must never enter client state, so a mounted view adopts cleanly
    // instead of crashing through the ErrorBoundary.
    it('drops foreign non-string wall rows from the snapshot', () => {
        const { args, result } = renderSync();
        act(() => { result.current.handleSSEEvent(mapEvent({ walls: ['1,1', 5, null] })); });
        expect(args.setMapData.mock.calls[0][0]({ players: [], walls: new Set(['old']), revealed: [] }))
            .toEqual({ players: [], walls: new Set(['1,1']), revealed: [] });
    });

    it('suppresses SSE echoes identical to current state but dispatches changed values', () => {
        const { args, result } = renderSync();
        const echo = mapEvent({ gridSize: 10, placedItems: [{ id: 'i1' }], players: [{ id: 'p1' }], walls: ['w1'] });

        act(() => { result.current.handleSSEEvent(echo); });
        const firstMerged = args.setMapData.mock.calls[0][0]({ players: [], walls: new Set(), revealed: [] });
        expect(firstMerged.players).toEqual([{ id: 'p1' }]);

        act(() => { result.current.handleSSEEvent(echo); });
        expect(args.setGridSize).toHaveBeenCalledTimes(1);
        expect(args.setPlacedItems).toHaveBeenCalledTimes(1);
        // The guarded merge resolves to the identical state object, so an echo loop
        // cannot churn map state even though the setter wrapper is invoked again.
        expect(args.setMapData).toHaveBeenCalledTimes(2);
        expect(args.setMapData.mock.calls[1][0](firstMerged)).toBe(firstMerged);

        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 12 })); });
        expect(args.setGridSize).toHaveBeenCalledTimes(2);
        expect(args.setGridSize).toHaveBeenNthCalledWith(2, 12);
    });

    it('retargets the expected key when campaignName or mapName changes', () => {
        const otherKey = 'map-data-other-campaign-other-map';
        const { args, result, rerender } = renderSync();

        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 30 }, otherKey)); });
        expectNoDispatches(args);

        rerender({ campaignName: 'other-campaign', mapName: 'other-map' });
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 30 }, otherKey)); });
        expect(args.setGridSize).toHaveBeenCalledTimes(1);
        expect(args.setGridSize).toHaveBeenCalledWith(30);

        // Old key no longer accepted (different value proves the key check, not the guard).
        act(() => { result.current.handleSSEEvent(mapEvent({ gridSize: 99 }, VALID_KEY)); });
        expect(args.setGridSize).toHaveBeenCalledTimes(1);
    });
});
