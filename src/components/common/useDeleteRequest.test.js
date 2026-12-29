// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:42:25
// Lane: useDeleteRequest — the shared pendingDelete staging mechanics
// (backlog 2026-11-01 BA extraction of the 37112c75b inline seam). OWNED
// here: arm stores the descriptor (state + ref), cancel is fully inert (the
// confirm closure NEVER runs), confirm fires the closure exactly once and
// disarms (a second confirm is inert), and same-tick re-arm is last-wins
// with the confirm acting on the EXACTLY-armed descriptor via the ref mirror
// before any state commit. Lane wiring rides the consumers' tests
// (usePlacedItems / usePoiManagement / useSpellOverlay).
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import useDeleteRequest from './useDeleteRequest.js';

describe('useDeleteRequest', () => {
    it('arms a descriptor into pendingDelete and disarms on cancel WITHOUT running confirm', () => {
        const { result } = renderHook(() => useDeleteRequest());
        expect(result.current.pendingDelete).toBeNull();

        const confirm = vi.fn();
        act(() => { result.current.requestDelete({ label: 'QA Shrine', confirm }); });
        expect(result.current.pendingDelete).toMatchObject({ label: 'QA Shrine' });

        act(() => { result.current.cancelDelete(); });
        expect(result.current.pendingDelete).toBeNull();
        expect(confirm).not.toHaveBeenCalled();
    });

    it('confirm runs the staged closure exactly once, then clears the arm; a second confirm is inert', () => {
        const { result } = renderHook(() => useDeleteRequest());
        const confirm = vi.fn();
        act(() => { result.current.requestDelete({ label: 'x', confirm }); });
        act(() => { result.current.confirmDelete(); });
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(result.current.pendingDelete).toBeNull();
        // Nothing armed anymore (the confirm-with-nothing path) — no ghost re-fire.
        act(() => { result.current.confirmDelete(); });
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('same-tick re-arm is last wins; confirm fires only the newest descriptor via the ref mirror before commit', () => {
        const { result } = renderHook(() => useDeleteRequest());
        const first = vi.fn();
        const second = vi.fn();
        act(() => {
            result.current.requestDelete({ label: 'first', confirm: first });
            result.current.requestDelete({ label: 'second', confirm: second });
            // pendingDelete state has not committed yet, but the ref mirror has
            // the latest descriptor — confirm must act on it, exactly once.
            result.current.confirmDelete();
        });
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
        expect(result.current.pendingDelete).toBeNull();
    });
});
