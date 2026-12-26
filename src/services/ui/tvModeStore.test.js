// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// tvModeStore contract: idempotent set, listener notification on change only,
// unsubscribe stops delivery. The app shell reads this via useSyncExternalStore
// to hide the sidebar while the Initiative tracker is in TV mode. Plus the
// persisted pref slot (localStorage `initiative-tv`): getTvPref is a pure
// facade (no stale cached copy) and saveTvPref writes + notifies on flips only.
// The shared exit seam (exitTvPresentation → persist OFF) is pinned in
// TvExitButton.test.jsx — its only production caller.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    setTvModeActive, subscribeTvModeActive, getTvModeActive,
    getTvPref, subscribeTvPref, saveTvPref,
} from './tvModeStore.js';

describe('tvModeStore active flag', () => {
    afterEach(() => {
        setTvModeActive(false);
    });

    it('defaults inactive; set/clear tracks and notifies listeners only on actual changes', () => {
        expect(getTvModeActive()).toBe(false);
        const listener = vi.fn();
        const unsubscribe = subscribeTvModeActive(listener);

        setTvModeActive(true);
        expect(getTvModeActive()).toBe(true);
        expect(listener).toHaveBeenCalledTimes(1);

        setTvModeActive(true); // no-op repeat must not re-notify
        expect(listener).toHaveBeenCalledTimes(1);

        setTvModeActive(false);
        expect(getTvModeActive()).toBe(false);
        expect(listener).toHaveBeenCalledTimes(2);

        unsubscribe();
        setTvModeActive(true);
        expect(getTvModeActive()).toBe(true);
        expect(listener).toHaveBeenCalledTimes(2); // delivery stopped
        setTvModeActive(false);
    });
});

describe('tvModeStore pref slot', () => {
    afterEach(() => {
        saveTvPref(false);
        localStorage.clear();
    });

    it('reads the persisted pref straight from localStorage (no stale copy)', () => {
        expect(getTvPref()).toBe(false);
        localStorage.setItem('initiative-tv', '1');
        expect(getTvPref()).toBe(true);
        localStorage.setItem('initiative-tv', '0');
        expect(getTvPref()).toBe(false);
    });

    it('saveTvPref persists the pref and notifies only on actual flips', () => {
        const listener = vi.fn();
        const unsubscribe = subscribeTvPref(listener);

        saveTvPref(true);
        expect(localStorage.getItem('initiative-tv')).toBe('1');
        expect(getTvPref()).toBe(true);
        expect(listener).toHaveBeenCalledTimes(1);

        saveTvPref(true); // no-op repeat must not re-notify
        expect(listener).toHaveBeenCalledTimes(1);

        saveTvPref(false);
        expect(localStorage.getItem('initiative-tv')).toBe('0');
        expect(listener).toHaveBeenCalledTimes(2);

        unsubscribe();
        saveTvPref(true);
        expect(listener).toHaveBeenCalledTimes(2); // delivery stopped
        saveTvPref(false);
    });
});