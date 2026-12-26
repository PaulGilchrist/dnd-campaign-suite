// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTerrainPainting from './useTerrainPainting.js';
import { TOOL_PAINT, TOOL_ERASE, TOOL_RIVER } from '../../../config/outdoorConfig.js';

const HEX = { col: 2, row: 3 };
const HEX_KEY = '2,3';
const OTHER_HEX = { col: 4, row: 5 };
const OTHER_KEY = '4,5';
// Terrain state used by the click/drag tables: the targeted hex is forest, a far hex is desert.
const START_TERRAIN = { [HEX_KEY]: 'forest', [OTHER_KEY]: 'desert' };

const setup = ({
    hexCols = 10,
    hexRows = 10,
    getHex = () => HEX,
    selectedTerrain = 'forest',
} = {}) => {
    const setTerrain = vi.fn();
    const setRivers = vi.fn();
    const { result } = renderHook(() =>
        useTerrainPainting({ hexCols, hexRows, getHexFromEvent: getHex, selectedTerrain, setTerrain, setRivers })
    );
    return { result, setTerrain, setRivers };
};

// Applies the nth functional updater captured by a mock to `initialState`.
const applyUpdater = (mock, callIndex, initialState) => mock.mock.calls[callIndex][0](initialState);

describe('useTerrainPainting', () => {
    describe('handleTerrainPointerDown', () => {
        it.each([
            ['no hex at all', null],
            ['negative column', { col: -1, row: 3 }],
            ['negative row', { col: 2, row: -1 }],
            ['column past the last column', { col: 10, row: 3 }],
            ['row past the last row', { col: 2, row: 10 }],
        ])('writes nothing when the event resolves to %s', (_, hex) => {
            const { result, setTerrain, setRivers } = setup({ getHex: () => hex });

            act(() => {
                result.current.handleTerrainPointerDown({}, TOOL_PAINT);
            });

            expect(setTerrain).not.toHaveBeenCalled();
            expect(setRivers).not.toHaveBeenCalled();
        });

        it.each([
            [TOOL_PAINT, { [HEX_KEY]: 'mountains', [OTHER_KEY]: 'desert' }],
            [TOOL_ERASE, { [OTHER_KEY]: 'desert' }],
        ])('%s click touches only the targeted hex, preserving other terrain', (tool, expected) => {
            const { result, setTerrain, setRivers } = setup({ selectedTerrain: 'mountains' });

            act(() => {
                result.current.handleTerrainPointerDown({}, tool);
            });

            expect(setTerrain).toHaveBeenCalledTimes(1);
            expect(setRivers).not.toHaveBeenCalled();
            expect(applyUpdater(setTerrain, 0, START_TERRAIN)).toEqual(expected);
        });

        it('toggles a river on the hex without touching terrain', () => {
            const { result, setTerrain, setRivers } = setup();

            act(() => {
                result.current.handleTerrainPointerDown({}, TOOL_RIVER);
            });

            expect(setTerrain).not.toHaveBeenCalled();
            const updater = setRivers.mock.calls[0][0];
            expect(updater([])).toEqual([HEX_KEY]);
            expect(updater([HEX_KEY])).toEqual([]);
        });
    });

    describe('handleTerrainPointerMove', () => {
        it.each([
            [
                TOOL_PAINT,
                { [HEX_KEY]: 'mountains', [OTHER_KEY]: 'desert' },
                { [HEX_KEY]: 'mountains', [OTHER_KEY]: 'mountains' },
            ],
            [TOOL_ERASE, { [OTHER_KEY]: 'desert' }, {}],
        ])('%s drag updates each visited hex while preserving earlier edits', (tool, afterDown, afterMove) => {
            const getHex = (e) => (e.clientX < 5 ? HEX : OTHER_HEX);
            const { result, setTerrain } = setup({ getHex, selectedTerrain: 'mountains' });

            act(() => {
                result.current.handleTerrainPointerDown({ clientX: 0 }, tool);
            });
            act(() => {
                result.current.handleTerrainPointerMove({ clientX: 10 }, tool);
            });

            expect(applyUpdater(setTerrain, 0, START_TERRAIN)).toEqual(afterDown);
            expect(applyUpdater(setTerrain, 1, afterDown)).toEqual(afterMove);
        });

        it('ignores hexes outside the grid while dragging', () => {
            const getHex = (e) => (e.clientX === 0 ? HEX : { col: -1, row: 3 });
            const { result, setTerrain } = setup({ getHex });

            act(() => {
                result.current.handleTerrainPointerDown({ clientX: 0 }, TOOL_PAINT);
            });
            expect(setTerrain).toHaveBeenCalledTimes(1);

            act(() => {
                result.current.handleTerrainPointerMove({ clientX: 10 }, TOOL_PAINT);
            });

            expect(setTerrain).toHaveBeenCalledTimes(1);
        });

        it('river drags append new hexes without duplicating or toggling existing ones', () => {
            const getHex = (e) => (e.clientX < 5 ? HEX : OTHER_HEX);
            const { result, setRivers } = setup({ getHex });

            act(() => {
                result.current.handleTerrainPointerDown({ clientX: 0 }, TOOL_RIVER);
            });
            act(() => {
                result.current.handleTerrainPointerMove({ clientX: 10 }, TOOL_RIVER);
            });
            act(() => {
                result.current.handleTerrainPointerMove({ clientX: 0 }, TOOL_RIVER);
            });

            const afterDown = applyUpdater(setRivers, 0, []);
            const afterNewHex = applyUpdater(setRivers, 1, afterDown);
            expect(afterNewHex).toEqual([HEX_KEY, OTHER_KEY]);
            expect(applyUpdater(setRivers, 2, afterNewHex)).toEqual([HEX_KEY, OTHER_KEY]);
        });
    });

    describe('press gate', () => {
        it('writes only while the pointer is held down, in both lanes', () => {
            const { result, setTerrain, setRivers } = setup({ selectedTerrain: 'mountains' });

            // Before the first press the gate is closed: no drag writes anything.
            act(() => {
                result.current.handleTerrainPointerMove({}, TOOL_PAINT);
            });
            act(() => {
                result.current.handleTerrainPointerMove({}, TOOL_RIVER);
            });
            expect(setTerrain).not.toHaveBeenCalled();
            expect(setRivers).not.toHaveBeenCalled();

            // Press opens the gate; drags write.
            act(() => {
                result.current.handleTerrainPointerDown({}, TOOL_PAINT);
            });
            act(() => {
                result.current.handleTerrainPointerMove({}, TOOL_PAINT);
            });
            expect(setTerrain).toHaveBeenCalledTimes(2);

            // Release closes the gate: further drags write nothing.
            act(() => {
                result.current.handleTerrainPointerUp();
            });
            act(() => {
                result.current.handleTerrainPointerMove({}, TOOL_PAINT);
            });
            expect(setTerrain).toHaveBeenCalledTimes(2);

            // A new press re-opens the gate.
            act(() => {
                result.current.handleTerrainPointerDown({}, TOOL_PAINT);
            });
            act(() => {
                result.current.handleTerrainPointerMove({}, TOOL_PAINT);
            });
            expect(setTerrain).toHaveBeenCalledTimes(4);

            // The river lane shares the same press gate: down toggles once,
            // then moves after release are ignored.
            act(() => {
                result.current.handleTerrainPointerDown({}, TOOL_RIVER);
            });
            expect(setRivers).toHaveBeenCalledTimes(1);
            act(() => {
                result.current.handleTerrainPointerUp();
            });
            act(() => {
                result.current.handleTerrainPointerMove({}, TOOL_RIVER);
            });
            expect(setRivers).toHaveBeenCalledTimes(1);
        });
    });
});
