// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:34:30
// Duration/dismiss pins for the shared map-notice channel (backlog
// 2026-11-03 CN: OA enforcement advisories auto-hid at 4000ms while their
// log row is permanent — producers now pass { sticky: true } and the toast
// waits for an explicit dismiss; every other lane keeps its timer).
// Timers here are display-only auto-hide (AGENTS.md benign UI category).
// Sole hook-level authority: component-level consumers (MapsManager,
// CampaignSelection, MapNoticeToast.test.jsx) explicitly defer their
// duration/sticky/re-arm pins to this file.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useEphemeralToast from './useEphemeralToast.js';

describe('useEphemeralToast', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('idle hook exposes a null, non-sticky message', () => {
        const { result } = renderHook(() => useEphemeralToast(4000));
        expect(result.current.message).toBeNull();
        expect(result.current.sticky).toBe(false);
    });

    it('non-sticky notice auto-hides exactly at the configured duration', () => {
        const { result } = renderHook(() => useEphemeralToast(4000));
        act(() => { result.current.show('Could not load "Test Map" — opened a fresh copy'); });
        expect(result.current.message).toBe('Could not load "Test Map" — opened a fresh copy');
        expect(result.current.sticky).toBe(false);
        act(() => { vi.advanceTimersByTime(3999); });
        expect(result.current.message).not.toBeNull();
        act(() => { vi.advanceTimersByTime(1); });
        expect(result.current.message).toBeNull();
    });

    it('default duration is 2500ms when none is configured', () => {
        const { result } = renderHook(() => useEphemeralToast());
        act(() => { result.current.show('snap'); });
        act(() => { vi.advanceTimersByTime(2499); });
        expect(result.current.message).toBe('snap');
        act(() => { vi.advanceTimersByTime(1); });
        expect(result.current.message).toBeNull();
    });

    it('sticky notice (enforcement lane) stays past the duration until dismissed', () => {
        const { result } = renderHook(() => useEphemeralToast(4000));
        act(() => {
            result.current.show('DraconicDragon reacts — Winged Kobold left their reach.', { sticky: true });
        });
        expect(result.current.sticky).toBe(true);
        act(() => { vi.advanceTimersByTime(60000); }); // far beyond 4000ms
        expect(result.current.message).toBe('DraconicDragon reacts — Winged Kobold left their reach.');
        act(() => { result.current.dismiss(); });
        expect(result.current.message).toBeNull();
        expect(result.current.sticky).toBe(false);
    });

    it('show() replaces the current notice (single slot) and re-arms the countdown from the re-show moment', () => {
        const { result } = renderHook(() => useEphemeralToast(4000));
        // Sticky advisory on screen → a transient show replaces it (flag flips, timer arms).
        act(() => { result.current.show('enforcement advisory', { sticky: true }); });
        act(() => { vi.advanceTimersByTime(1000); });
        act(() => { result.current.show('rejected-load notice'); });
        expect(result.current.message).toBe('rejected-load notice');
        expect(result.current.sticky).toBe(false);
        // Re-show mid-window → the earlier timer must be cleared and the full
        // duration restarts from the re-show moment.
        act(() => { vi.advanceTimersByTime(3000); });
        act(() => { result.current.show('another notice'); });
        expect(result.current.message).toBe('another notice');
        act(() => { vi.advanceTimersByTime(3000); });
        // The first transient's timer would have fired 1s ago had show() not cleared it.
        expect(result.current.message).toBe('another notice');
        act(() => { vi.advanceTimersByTime(1000); });
        expect(result.current.message).toBeNull();
    });

    it('unmount clears the pending auto-hide timer (no leaked timers)', () => {
        const { result, unmount } = renderHook(() => useEphemeralToast(4000));
        act(() => { result.current.show('notice'); });
        // Pre-check so the post-unmount zero can't pass vacuously: the timer is armed.
        expect(vi.getTimerCount()).toBe(1);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });
});
