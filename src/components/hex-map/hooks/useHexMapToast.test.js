// Duration/dismiss/sticky pins for the hex lane's single-slot toast
// (backlog 2027-01-01: the encounter-start refusal at the hex marker-menu +
// POI-popover doors must stay until the GM dismisses it — the indoor
// useEphemeralToast posture — while every other consumer keeps its
// (message, duration) auto-hide face). Timers here are display-only
// auto-hide (AGENTS.md benign UI category). Sole hook-level authority for
// the hex slot: HexMap-level toast tests defer their duration/sticky pins
// here (HexMap.load-rejected-toast.test.jsx keeps the non-sticky DOM
// contract: the .travel-toast slot + role=status + unmodified copy).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useHexMapToast from './useHexMapToast.js';

describe('useHexMapToast', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('idle hook exposes a null, non-sticky message', () => {
        const { result } = renderHook(() => useHexMapToast());
        expect(result.current.message).toBeNull();
        expect(result.current.sticky).toBe(false);
    });

    it('non-sticky notice auto-hides exactly at the per-call duration (the success leg: 4000ms)', () => {
        const { result } = renderHook(() => useHexMapToast());
        act(() => { result.current.show('"Goblin Ambush" joined initiative', 4000); });
        expect(result.current.message).toBe('"Goblin Ambush" joined initiative');
        expect(result.current.sticky).toBe(false);
        act(() => { vi.advanceTimersByTime(3999); });
        expect(result.current.message).not.toBeNull();
        act(() => { vi.advanceTimersByTime(1); });
        expect(result.current.message).toBeNull();
    });

    it('sticky refusal stays far past any duration until dismissed (arms NO timer)', () => {
        const { result } = renderHook(() => useHexMapToast());
        act(() => {
            result.current.show(
                'Encounter refused — "QA Phantom Beast" is not in the bestiary and matches no campaign NPC with combat stats',
                4000,
                { sticky: true },
            );
        });
        expect(result.current.sticky).toBe(true);
        // Sticky = no timer + explicit dismiss (the useEphemeralToast
        // contract) — the refusal never auto-hides, so nothing is armed.
        expect(vi.getTimerCount()).toBe(0);
        act(() => { vi.advanceTimersByTime(60000); }); // far beyond any duration
        expect(result.current.message).toBe('Encounter refused — "QA Phantom Beast" is not in the bestiary and matches no campaign NPC with combat stats');
        act(() => { result.current.dismiss(); });
        expect(result.current.message).toBeNull();
        expect(result.current.sticky).toBe(false);
    });

    it('a later non-sticky show REPLACES a showing sticky refusal (single-slot contract)', () => {
        const { result } = renderHook(() => useHexMapToast());
        act(() => { result.current.show('refusal', 4000, { sticky: true }); });
        act(() => { vi.advanceTimersByTime(5000); });
        expect(result.current.message).toBe('refusal'); // still showing — sticky never timed out
        act(() => { result.current.show('arrival toast', 4000); });
        expect(result.current.message).toBe('arrival toast');
        expect(result.current.sticky).toBe(false);
        act(() => { vi.advanceTimersByTime(4000); });
        expect(result.current.message).toBeNull(); // the replacement's own timer decides
    });

    it('dismiss clears a pending non-sticky timer too (the × lane)', () => {
        const { result } = renderHook(() => useHexMapToast());
        act(() => { result.current.show('notice', 4000); });
        expect(vi.getTimerCount()).toBe(1);
        act(() => { result.current.dismiss(); });
        expect(result.current.message).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('unmount clears the pending auto-hide timer (no leaked timers)', () => {
        const { result, unmount } = renderHook(() => useHexMapToast());
        act(() => { result.current.show('notice', 4000); });
        // Pre-check so the post-unmount zero can't pass vacuously: the timer is armed.
        expect(vi.getTimerCount()).toBe(1);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });
});
